use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{BufWriter, Write};
use std::path::{Path, PathBuf};

use ldr_tools::{GeometrySettings, PrimitiveResolution, StudType};
use serde::Serialize;
use uuid::Uuid;

use crate::domain::{AppSettings, DiscoveredStudioPaths, ExtractedModel, RealismSettings};

/// Binary slice reference (byte offset + element count) inside the contiguous `.sbscene.bin` payload.
#[derive(Debug, Clone, Serialize)]
pub struct BinSlice {
    pub offset: u64,
    pub len: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct ExportedTextureInfo {
    pub texture_paths: Vec<String>,
    pub face_tex_indices: BinSlice, // u8[num_faces], 255 = untextured
    pub uvs: BinSlice,              // f32[num_loops * 2]
}

#[derive(Debug, Clone, Serialize)]
pub struct ExportedGeometry {
    pub id: String,
    pub vertices: BinSlice,           // f32[num_verts * 3] in LDraw units
    pub vertex_indices: BinSlice,     // u32[num_loops]
    pub face_start_indices: BinSlice, // u32[num_faces]
    pub face_sizes: BinSlice,         // u32[num_faces]
    pub face_colors: BinSlice,        // u32[1 or num_faces]
    pub is_face_stud: BinSlice,       // u8[num_faces]
    pub has_grainy_slopes: bool,
    pub texture_info: Option<ExportedTextureInfo>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ExportedInstanceGroup {
    pub geometry_id: String,
    pub color_code: u32,
    pub transforms: BinSlice, // f32[num_instances * 16] column-major Mat4 (glam)
}

#[derive(Debug, Clone, Serialize)]
pub struct SbSceneHeader {
    pub format_version: u32,
    pub main_model_name: String,
    pub scene_scale: f32,
    pub bin_path: String,
    pub geometries: Vec<ExportedGeometry>,
    pub instance_groups: Vec<ExportedInstanceGroup>,
    pub missing_parts: Vec<String>,
}

struct BinWriter {
    writer: BufWriter<File>,
    offset: u64,
}

impl BinWriter {
    fn create(path: &Path) -> Result<Self, String> {
        let f = File::create(path).map_err(|e| e.to_string())?;
        Ok(Self {
            writer: BufWriter::with_capacity(256 * 1024, f),
            offset: 0,
        })
    }

    fn align4(&mut self) -> Result<(), String> {
        let rem = (self.offset % 4) as usize;
        if rem != 0 {
            let pad = [0u8; 4];
            let n = 4 - rem;
            self.writer.write_all(&pad[..n]).map_err(|e| e.to_string())?;
            self.offset += n as u64;
        }
        Ok(())
    }

    fn write_f32_slice(&mut self, data: &[f32]) -> Result<BinSlice, String> {
        self.align4()?;
        let start = self.offset;
        for &v in data {
            self.writer
                .write_all(&v.to_le_bytes())
                .map_err(|e| e.to_string())?;
        }
        self.offset += (data.len() * 4) as u64;
        Ok(BinSlice {
            offset: start,
            len: data.len(),
        })
    }

    fn write_u32_slice(&mut self, data: &[u32]) -> Result<BinSlice, String> {
        self.align4()?;
        let start = self.offset;
        for &v in data {
            self.writer
                .write_all(&v.to_le_bytes())
                .map_err(|e| e.to_string())?;
        }
        self.offset += (data.len() * 4) as u64;
        Ok(BinSlice {
            offset: start,
            len: data.len(),
        })
    }

    fn write_u8_slice(&mut self, data: &[u8]) -> Result<BinSlice, String> {
        let start = self.offset;
        self.writer.write_all(data).map_err(|e| e.to_string())?;
        self.offset += data.len() as u64;
        Ok(BinSlice {
            offset: start,
            len: data.len(),
        })
    }

    fn finish(mut self) -> Result<(), String> {
        self.writer.flush().map_err(|e| e.to_string())
    }
}

/// Collect all ordered `additional_paths` for `ldr_tools` from our Part Library layers
/// (extracted .io custom/embedded parts, Custom Part Packs with case-insensitive `Parts/`+`p/`,
/// Studio CustomParts, incremental Studio NewParts/Updates, and standalone LDraw).
pub fn build_ldr_search_paths(
    extracted: &ExtractedModel,
    settings: &AppSettings,
    discovered: &DiscoveredStudioPaths,
) -> (String, Vec<String>) {
    let primary_ldraw = discovered
        .studio_ldraw_dir
        .clone()
        .or_else(|| discovered.standalone_ldraw_dir.clone())
        .unwrap_or_default();

    let mut extra: Vec<String> = Vec::new();
    let mut push_dir = |p: PathBuf| {
        if p.is_dir() {
            let s = p.to_string_lossy().to_string();
            if !extra.contains(&s) {
                extra.push(s);
            }
        }
    };

    // 1. Extracted .io inline / CustomParts folders
    if let Some(ref tmp) = extracted.temp_dir {
        let tmp_p = PathBuf::from(tmp);
        for sub in [
            "EmbeddedParts",
            "CustomParts",
            "CustomParts/parts",
            "CustomParts/Parts",
            "CustomParts/p",
            "CustomParts/parts/s",
        ] {
            push_dir(tmp_p.join(sub));
        }
    }

    // 2. User-registered Custom Part Packs (e.g. Fabuland with capital `Parts/` + `p/`)
    for pack in &settings.custom_part_packs {
        if !pack.enabled {
            continue;
        }
        let root = PathBuf::from(&pack.path);
        for sub in ["Parts", "parts", "Parts/s", "parts/s", "p", "P", "s", "S"] {
            push_dir(root.join(sub));
        }
        push_dir(root);
    }

    // 3. Studio CustomParts
    if let Some(ref cp) = discovered.studio_custom_parts_dir {
        let root = PathBuf::from(cp);
        for sub in ["parts", "Parts", "parts/s", "p"] {
            push_dir(root.join(sub));
        }
        push_dir(root);
    }

    // 4. Studio incremental NewParts/Updates/* (newest numeric update first)
    if let Some(ref upd) = discovered.studio_new_parts_updates_dir {
        let upd_root = PathBuf::from(upd);
        if let Ok(rd) = fs::read_dir(&upd_root) {
            let mut subdirs: Vec<PathBuf> = rd
                .flatten()
                .map(|e| e.path())
                .filter(|p| {
                    p.is_dir()
                        && !p
                            .file_name()
                            .and_then(|n| n.to_str())
                            .unwrap_or("")
                            .starts_with("__")
                })
                .collect();
            subdirs.sort_by(|a, b| {
                let an = a
                    .file_name()
                    .and_then(|s| s.to_str())
                    .and_then(|s| s.parse::<i64>().ok())
                    .unwrap_or(-1);
                let bn = b
                    .file_name()
                    .and_then(|s| s.to_str())
                    .and_then(|s| s.parse::<i64>().ok())
                    .unwrap_or(-1);
                bn.cmp(&an)
            });
            for sd in subdirs {
                for sub in ["parts", "Parts", "parts/s", "p", "UnOfficial/parts", "UnOfficial/p"] {
                    push_dir(sd.join(sub));
                }
                push_dir(sd);
            }
        }
    }

    // 5. Standalone LDraw fallback if Studio is also set
    if let Some(ref standalone) = discovered.standalone_ldraw_dir {
        if standalone != &primary_ldraw {
            let root = PathBuf::from(standalone);
            for sub in ["parts", "parts/s", "p"] {
                push_dir(root.join(sub));
            }
        }
    }

    (primary_ldraw, extra)
}

/// Detect any top-level `.dat` part references in `ldr_path` that did not resolve into `geometry_cache`.
fn find_missing_parts(ldr_path: &Path, resolved_keys: &HashSet<String>) -> Vec<String> {
    let Ok(text) = fs::read_to_string(ldr_path) else {
        return Vec::new();
    };
    let mut missing = HashSet::new();
    for raw in text.lines() {
        let line = raw.trim_start_matches('\u{feff}').trim();
        if !line.starts_with("1 ") {
            continue;
        }
        let parts: Vec<&str> = line.splitn(15, char::is_whitespace).filter(|s| !s.is_empty()).collect();
        // Safer split: first 14 whitespace tokens + rest is filename
        let mut iter = line.split_whitespace();
        let mut skipped = 0;
        while skipped < 14 && iter.next().is_some() {
            skipped += 1;
        }
        let rest: Vec<&str> = iter.collect();
        let _ = parts;
        if rest.is_empty() {
            continue;
        }
        let ref_name = rest.join(" ");
        let norm = ref_name.replace('\\', "/").to_lowercase();
        if !norm.ends_with(".dat") {
            continue;
        }
        let bare = norm.rsplit('/').next().unwrap_or(&norm).to_string();
        if !resolved_keys.contains(&norm) && !resolved_keys.contains(&bare) {
            missing.insert(ref_name);
        }
    }
    let mut out: Vec<String> = missing.into_iter().collect();
    out.sort();
    out
}

pub struct BuiltSbScene {
    pub sbscene_path: PathBuf,
    pub wireframe_path: PathBuf,
    pub wireframe_segments: usize,
}

const MAX_WIREFRAME_SEGMENTS: usize = 36_000;

/// Export grounded Blender-space 3D wireframe line segments (`[x1,y1,z1,x2,y2,z2]` f32 LE)
/// for every piece using `ldr_tools`'s LDraw Type 2 crisp architectural edges (with polygon-edge fallback).
fn write_wireframe_bin(
    scene: &ldr_tools::LDrawSceneInstanced,
    scale: f32,
    out_path: &Path,
) -> Result<usize, String> {
    // 1. Compute exact grounded Blender world bounds (matching ldr_binary_loader.py)
    let mut min_x = f32::INFINITY;
    let mut min_y = f32::INFINITY;
    let mut min_z = f32::INFINITY;
    let mut max_x = f32::NEG_INFINITY;
    let mut max_y = f32::NEG_INFINITY;
    let mut max_z = f32::NEG_INFINITY;

    let mut total_edges: usize = 0;

    for ((path_key, _color), mats) in &scene.geometry_world_transforms {
        let Some(geom) = scene.geometry_cache.get(path_key) else {
            continue;
        };
        if geom.vertices.is_empty() {
            continue;
        }
        let mut lmin = [f32::INFINITY; 3];
        let mut lmax = [f32::NEG_INFINITY; 3];
        for v in &geom.vertices {
            lmin[0] = lmin[0].min(v.x);
            lmin[1] = lmin[1].min(v.y);
            lmin[2] = lmin[2].min(v.z);
            lmax[0] = lmax[0].max(v.x);
            lmax[1] = lmax[1].max(v.y);
            lmax[2] = lmax[2].max(v.z);
        }
        let corners = [
            ldr_tools::glam::Vec3::new(lmin[0], lmin[1], lmin[2]),
            ldr_tools::glam::Vec3::new(lmax[0], lmin[1], lmin[2]),
            ldr_tools::glam::Vec3::new(lmin[0], lmax[1], lmin[2]),
            ldr_tools::glam::Vec3::new(lmax[0], lmax[1], lmin[2]),
            ldr_tools::glam::Vec3::new(lmin[0], lmin[1], lmax[2]),
            ldr_tools::glam::Vec3::new(lmax[0], lmin[1], lmax[2]),
            ldr_tools::glam::Vec3::new(lmin[0], lmax[1], lmax[2]),
            ldr_tools::glam::Vec3::new(lmax[0], lmax[1], lmax[2]),
        ];
        for m in mats {
            for c in &corners {
                let wp = m.transform_point3(*c);
                let bx = wp.x * scale;
                let by = wp.z * scale;
                let bz = -wp.y * scale;
                min_x = min_x.min(bx);
                min_y = min_y.min(by);
                min_z = min_z.min(bz);
                max_x = max_x.max(bx);
                max_y = max_y.max(by);
                max_z = max_z.max(bz);
            }
        }
        let per_part_edges = if !geom.edge_line_indices.is_empty() {
            geom.edge_line_indices.len()
        } else {
            // Fallback: 12 oriented bbox edges for parts without Type 2 edge lines
            12
        };
        total_edges += per_part_edges * mats.len();
    }

    let (off_x, off_y, off_z) = if min_z.is_finite() {
        (-(min_x + max_x) * 0.5, -(min_y + max_y) * 0.5, -min_z)
    } else {
        (0.0, 0.0, 0.0)
    };

    let stride = if total_edges > MAX_WIREFRAME_SEGMENTS {
        (total_edges + MAX_WIREFRAME_SEGMENTS - 1) / MAX_WIREFRAME_SEGMENTS
    } else {
        1
    };

    let mut f = BufWriter::with_capacity(256 * 1024, File::create(out_path).map_err(|e| e.to_string())?);
    let mut written: usize = 0;
    let mut edge_counter: usize = 0;

    let bbox_edges: [(usize, usize); 12] = [
        (0, 1), (1, 2), (2, 3), (3, 0),
        (4, 5), (5, 6), (6, 7), (7, 4),
        (0, 4), (1, 5), (2, 6), (3, 7),
    ];

    for ((path_key, _color), mats) in &scene.geometry_world_transforms {
        let Some(geom) = scene.geometry_cache.get(path_key) else {
            continue;
        };
        if geom.vertices.is_empty() {
            continue;
        }
        if !geom.edge_line_indices.is_empty() {
            for m in mats {
                for &[i0, i1] in &geom.edge_line_indices {
                    let take = edge_counter % stride == 0;
                    edge_counter += 1;
                    if !take {
                        continue;
                    }
                    let (Some(&v0), Some(&v1)) =
                        (geom.vertices.get(i0 as usize), geom.vertices.get(i1 as usize))
                    else {
                        continue;
                    };
                    let p0 = m.transform_point3(v0);
                    let p1 = m.transform_point3(v1);
                    let seg = [
                        p0.x * scale + off_x,
                        p0.z * scale + off_y,
                        -p0.y * scale + off_z,
                        p1.x * scale + off_x,
                        p1.z * scale + off_y,
                        -p1.y * scale + off_z,
                    ];
                    for val in seg {
                        f.write_all(&val.to_le_bytes()).map_err(|e| e.to_string())?;
                    }
                    written += 1;
                }
            }
        } else {
            // Oriented per-piece bounding box wireframe fallback
            let mut lmin = [f32::INFINITY; 3];
            let mut lmax = [f32::NEG_INFINITY; 3];
            for v in &geom.vertices {
                lmin[0] = lmin[0].min(v.x);
                lmin[1] = lmin[1].min(v.y);
                lmin[2] = lmin[2].min(v.z);
                lmax[0] = lmax[0].max(v.x);
                lmax[1] = lmax[1].max(v.y);
                lmax[2] = lmax[2].max(v.z);
            }
            let corners = [
                ldr_tools::glam::Vec3::new(lmin[0], lmin[1], lmin[2]),
                ldr_tools::glam::Vec3::new(lmax[0], lmin[1], lmin[2]),
                ldr_tools::glam::Vec3::new(lmax[0], lmax[1], lmin[2]),
                ldr_tools::glam::Vec3::new(lmin[0], lmax[1], lmin[2]),
                ldr_tools::glam::Vec3::new(lmin[0], lmin[1], lmax[2]),
                ldr_tools::glam::Vec3::new(lmax[0], lmin[1], lmax[2]),
                ldr_tools::glam::Vec3::new(lmax[0], lmax[1], lmax[2]),
                ldr_tools::glam::Vec3::new(lmin[0], lmax[1], lmax[2]),
            ];
            for m in mats {
                let w: Vec<[f32; 3]> = corners
                    .iter()
                    .map(|c| {
                        let p = m.transform_point3(*c);
                        [p.x * scale + off_x, p.z * scale + off_y, -p.y * scale + off_z]
                    })
                    .collect();
                for (a, b) in bbox_edges {
                    for val in [w[a][0], w[a][1], w[a][2], w[b][0], w[b][1], w[b][2]] {
                        f.write_all(&val.to_le_bytes()).map_err(|e| e.to_string())?;
                    }
                    written += 1;
                }
            }
        }
    }

    f.flush().map_err(|e| e.to_string())?;
    Ok(written)
}

/// Parse & weld an LDraw/Studio model in parallel using `ldr_tools` (Rust) and write a
/// zero-copy `.sbscene.json` + `.sbscene.bin` + `.wireframe.bin` bundle for the worker & UI.
pub fn build_sbscene_with_ldr_tools(
    extracted: &ExtractedModel,
    settings: &AppSettings,
    discovered: &DiscoveredStudioPaths,
    realism: &RealismSettings,
) -> Result<BuiltSbScene, String> {
    let (primary_ldraw, additional_paths) = build_ldr_search_paths(extracted, settings, discovered);
    if primary_ldraw.is_empty() && additional_paths.is_empty() {
        return Err("No LDraw or BrickLink Studio Part Library directory is configured".into());
    }

    let ldr_input = Path::new(&extracted.ldr_entry_path);
    if !ldr_input.is_file() {
        return Err(format!("LDraw input file not found: {}", ldr_input.display()));
    }

    let geo_settings = GeometrySettings {
        triangulate: false,
        add_gap_between_parts: realism.bevel_mode.to_lowercase() != "none",
        stud_type: if realism.stud_logos {
            StudType::Logo4
        } else {
            StudType::Normal
        },
        weld_vertices: true,
        primitive_resolution: PrimitiveResolution::Normal,
        scene_scale: 1.0,
    };

    let input_str = ldr_input.to_string_lossy().to_string();
    let ldraw_root_str = if primary_ldraw.is_empty() {
        additional_paths[0].clone()
    } else {
        primary_ldraw
    };

    // Execute Rayon-parallel LDraw parsing, vertex welding, Type 2 hard-edge splitting, and PE_TEX projection!
    let scene = std::panic::catch_unwind(|| {
        ldr_tools::load_file_instanced(&input_str, &ldraw_root_str, &additional_paths, &geo_settings)
    })
    .map_err(|_| "ldr_tools failed to parse model file".to_string())?;

    let out_dir = extracted
        .temp_dir
        .as_ref()
        .map(PathBuf::from)
        .unwrap_or_else(|| std::env::temp_dir().join(format!("studiobooth_ldr_{}", Uuid::new_v4())));
    fs::create_dir_all(&out_dir).map_err(|e| e.to_string())?;

    let stamp = Uuid::new_v4().to_string();
    let bin_path = out_dir.join(format!("scene_{}.sbscene.bin", &stamp[..8]));
    let json_path = out_dir.join(format!("scene_{}.sbscene.json", &stamp[..8]));
    let tex_dir = out_dir.join("ldr_textures");

    let mut bw = BinWriter::create(&bin_path)?;
    let mut geometries: Vec<ExportedGeometry> = Vec::with_capacity(scene.geometry_cache.len());
    let mut resolved_keys: HashSet<String> = HashSet::new();

    for (path_key, geom) in &scene.geometry_cache {
        let id = path_key.name.clone();
        let norm_id = id.replace('\\', "/").to_lowercase();
        resolved_keys.insert(norm_id.clone());
        if let Some(bare) = norm_id.rsplit('/').next() {
            resolved_keys.insert(bare.to_string());
        }

        let mut flat_verts: Vec<f32> = Vec::with_capacity(geom.vertices.len() * 3);
        for v in &geom.vertices {
            flat_verts.push(v.x);
            flat_verts.push(v.y);
            flat_verts.push(v.z);
        }
        let vertices = bw.write_f32_slice(&flat_verts)?;
        let vertex_indices = bw.write_u32_slice(&geom.vertex_indices)?;
        let face_start_indices = bw.write_u32_slice(&geom.face_start_indices)?;
        let face_sizes = bw.write_u32_slice(&geom.face_sizes)?;
        let face_colors = bw.write_u32_slice(&geom.face_colors)?;

        let stud_bytes: Vec<u8> = geom.is_face_stud.iter().map(|&b| u8::from(b)).collect();
        let is_face_stud = bw.write_u8_slice(&stud_bytes)?;

        let texture_info = if let Some(ref ti) = geom.texture_info {
            fs::create_dir_all(&tex_dir).map_err(|e| e.to_string())?;
            let mut texture_paths = Vec::with_capacity(ti.textures.len());
            let safe_id: String = norm_id
                .chars()
                .map(|c| if c.is_alphanumeric() { c } else { '_' })
                .collect();
            for (tidx, png_bytes) in ti.textures.iter().enumerate() {
                let tp = tex_dir.join(format!("{}_{}_{}.png", &stamp[..6], safe_id, tidx));
                fs::write(&tp, png_bytes).map_err(|e| e.to_string())?;
                texture_paths.push(tp.to_string_lossy().to_string());
            }
            let face_tex_indices = bw.write_u8_slice(&ti.indices)?;
            let mut flat_uvs: Vec<f32> = Vec::with_capacity(ti.uvs.len() * 2);
            for uv in &ti.uvs {
                flat_uvs.push(uv.x);
                flat_uvs.push(uv.y);
            }
            let uvs = bw.write_f32_slice(&flat_uvs)?;
            Some(ExportedTextureInfo {
                texture_paths,
                face_tex_indices,
                uvs,
            })
        } else {
            None
        };

        geometries.push(ExportedGeometry {
            id,
            vertices,
            vertex_indices,
            face_start_indices,
            face_sizes,
            face_colors,
            is_face_stud,
            has_grainy_slopes: geom.has_grainy_slopes,
            texture_info,
        });
    }

    let mut instance_groups: Vec<ExportedInstanceGroup> =
        Vec::with_capacity(scene.geometry_world_transforms.len());

    for ((path_key, color_code), mats) in &scene.geometry_world_transforms {
        let mut flat_mats: Vec<f32> = Vec::with_capacity(mats.len() * 16);
        for m in mats {
            flat_mats.extend_from_slice(&m.to_cols_array());
        }
        let transforms = bw.write_f32_slice(&flat_mats)?;
        instance_groups.push(ExportedInstanceGroup {
            geometry_id: path_key.name.clone(),
            color_code: *color_code,
            transforms,
        });
    }

    bw.finish()?;

    let missing_parts = find_missing_parts(ldr_input, &resolved_keys);

    let header = SbSceneHeader {
        format_version: 1,
        main_model_name: scene.main_model_name.clone(),
        scene_scale: 0.0004, // 1 LDU = 0.4 mm = 0.0004 m
        bin_path: bin_path.to_string_lossy().to_string(),
        geometries,
        instance_groups,
        missing_parts,
    };

    let json = serde_json::to_string(&header).map_err(|e| e.to_string())?;
    fs::write(&json_path, json).map_err(|e| e.to_string())?;

    let wireframe_path = out_dir.join(format!("scene_{}.wireframe.bin", &stamp[..8]));
    let wireframe_segments = write_wireframe_bin(&scene, 0.0004, &wireframe_path)?;

    Ok(BuiltSbScene {
        sbscene_path: json_path,
        wireframe_path,
        wireframe_segments,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::CustomPartPack;
    use crate::io_archive::prepare_model;
    use crate::part_library::discover_studio_paths;

    #[test]
    fn builds_sbscene_with_ldr_tools_for_banana_and_fabuland() {
        let banana = Path::new("/Applications/Studio 2.0/Sample/Banana.io");
        if !banana.is_file() {
            return;
        }
        let mut settings = AppSettings::default();
        let fab = PathBuf::from(std::env::var("HOME").unwrap_or_default())
            .join("Downloads/CustomParts 3");
        if fab.is_dir() {
            settings.custom_part_packs.push(CustomPartPack {
                id: "fab".into(),
                name: "Fabuland".into(),
                path: fab.to_string_lossy().to_string(),
                managed: false,
                enabled: true,
            });
        }
        let discovered = discover_studio_paths(&settings);
        let extracted = prepare_model(banana).expect("extract Banana.io");
        let built = build_sbscene_with_ldr_tools(
            &extracted,
            &settings,
            &discovered,
            &RealismSettings::default(),
        )
        .expect("ldr_tools should build Banana.io sbscene");

        assert!(built.sbscene_path.is_file());
        assert!(built.wireframe_path.is_file());
        assert!(built.wireframe_segments > 500, "Expected rich per-piece wireframe segments");
        let text = fs::read_to_string(&built.sbscene_path).unwrap();
        let parsed: serde_json::Value = serde_json::from_str(&text).unwrap();
        let geo_count = parsed["geometries"].as_array().unwrap().len();
        let grp_count = parsed["instance_groups"].as_array().unwrap().len();
        assert!(geo_count > 20, "Expected >20 welded geometries, got {}", geo_count);
        assert!(grp_count > 20, "Expected >20 instance groups, got {}", grp_count);

        if let Some(td) = extracted.temp_dir {
            let _ = fs::remove_dir_all(td);
        }
    }

    #[test]
    fn builds_sbscene_for_legacy_zipcrypto_rochester_and_baby_pe_tex() {
        let rochester = Path::new("/Users/admin/Desktop/LEGO/rochester.io");
        let baby = Path::new("/Users/admin/Desktop/Baby.io");
        let settings = AppSettings::default();
        let discovered = discover_studio_paths(&settings);

        for sample in [rochester, baby] {
            if !sample.is_file() {
                continue;
            }
            let extracted = prepare_model(sample).expect("extract sample");
            let built = build_sbscene_with_ldr_tools(
                &extracted,
                &settings,
                &discovered,
                &RealismSettings::default(),
            )
            .expect("ldr_tools should build sample sbscene");
            let parsed: serde_json::Value =
                serde_json::from_str(&fs::read_to_string(&built.sbscene_path).unwrap()).unwrap();
            assert!(
                !parsed["geometries"].as_array().unwrap().is_empty(),
                "Expected non-empty geometry for {}",
                sample.display()
            );
            if let Some(td) = extracted.temp_dir {
                let _ = fs::remove_dir_all(td);
            }
        }
    }
}
