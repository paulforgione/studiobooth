use std::collections::HashMap;
use std::fs::{self, File};
use std::io;
use std::path::{Path, PathBuf};

use directories::{ProjectDirs, UserDirs};
use futures_util::StreamExt;
use serde::Serialize;
use uuid::Uuid;
use walkdir::WalkDir;
use zip::ZipArchive;

use crate::domain::{AppSettings, CustomPartPack, DiscoveredStudioPaths, LightingEnvironmentItem};

const LDRAW_COMPLETE_URL: &str = "https://library.ldraw.org/library/updates/complete.zip";

pub fn app_data_dir() -> PathBuf {
    ProjectDirs::from("org", "studiobooth", "StudioBooth")
        .map(|p| p.data_dir().to_path_buf())
        .unwrap_or_else(|| std::env::temp_dir().join("StudioBoothData"))
}

pub fn builtin_lighting_environments() -> Vec<LightingEnvironmentItem> {
    vec![
        LightingEnvironmentItem {
            id: "studio_softbox".into(),
            name: "Studio Softbox".into(),
            source: "builtin".into(),
            description: "Balanced tabletop softbox rig with crisp highlights and soft fill.".into(),
            hdri_path: None,
        },
        LightingEnvironmentItem {
            id: "warm_dawn".into(),
            name: "Warm Dawn".into(),
            source: "builtin".into(),
            description: "Golden-hour low sun with warm plastic reflections and cool sky bounce.".into(),
            hdri_path: None,
        },
        LightingEnvironmentItem {
            id: "outdoor_piazza".into(),
            name: "Outdoor Piazza".into(),
            source: "builtin".into(),
            description: "Bright natural midday daylight and open sky reflections.".into(),
            hdri_path: None,
        },
        LightingEnvironmentItem {
            id: "dramatic_rim".into(),
            name: "Dramatic Rim".into(),
            source: "builtin".into(),
            description: "High-contrast hero rim lighting ideal for dark models and metallic parts.".into(),
            hdri_path: None,
        },
    ]
}

/// Auto-discover BrickLink Studio paths (macOS, Windows, and common Linux Wine/Bottles prefixes)
/// plus standalone LDraw libraries and runtime local Studio `.hdr` panoramas.
pub fn discover_studio_paths(settings: &AppSettings) -> DiscoveredStudioPaths {
    let mut studio_ldraw_dir: Option<PathBuf> = settings
        .studio_ldraw_override
        .as_ref()
        .map(PathBuf::from)
        .filter(|p| p.is_dir());

    #[allow(unused_mut)]
    let mut studio_custom_parts_dir: Option<PathBuf> = None;
    #[allow(unused_mut)]
    let mut studio_new_parts_updates_dir: Option<PathBuf> = None;
    let mut studio_hdr_dir: Option<PathBuf> = None;
    let mut studio_color_definition: Option<PathBuf> = None;

    #[allow(unused_variables)]
    let home = UserDirs::new().map(|u| u.home_dir().to_path_buf());

    #[cfg(target_os = "macos")]
    {
        let studio_root = PathBuf::from("/Applications/Studio 2.0");
        if studio_ldraw_dir.is_none() && studio_root.join("ldraw").is_dir() {
            studio_ldraw_dir = Some(studio_root.join("ldraw"));
        }
        let hdr = studio_root.join("PhotoRealisticRenderer/mac/HDR");
        if hdr.is_dir() {
            studio_hdr_dir = Some(hdr);
        }
        let color_def = studio_root.join("data/StudioColorDefinition.txt");
        if color_def.is_file() {
            studio_color_definition = Some(color_def);
        }
        if let Some(ref h) = home {
            let custom = h.join(".local/share/Stud.io/CustomParts");
            if custom.is_dir() {
                studio_custom_parts_dir = Some(custom);
            }
            let updates = h.join(".local/share/Stud.io/NewParts/Updates");
            if updates.is_dir() {
                studio_new_parts_updates_dir = Some(updates);
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        let studio_root = PathBuf::from(r"C:\Program Files\Studio 2.0");
        if studio_ldraw_dir.is_none() && studio_root.join("ldraw").is_dir() {
            studio_ldraw_dir = Some(studio_root.join("ldraw"));
        }
        let hdr = studio_root.join(r"PhotoRealisticRenderer\win\HDR");
        if hdr.is_dir() {
            studio_hdr_dir = Some(hdr);
        }
        let color_def = studio_root.join(r"data\StudioColorDefinition.txt");
        if color_def.is_file() {
            studio_color_definition = Some(color_def);
        }
        if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
            let base = PathBuf::from(local_app).join("Stud.io");
            if base.join("CustomParts").is_dir() {
                studio_custom_parts_dir = Some(base.join("CustomParts"));
            }
            if base.join("NewParts").join("Updates").is_dir() {
                studio_new_parts_updates_dir = Some(base.join("NewParts").join("Updates"));
            }
        }
    }

    #[cfg(target_os = "linux")]
    {
        if let Some(ref h) = home {
            // Check common Wine / Bottles prefixes for BrickLink Studio
            let mut prefixes = vec![h.join(".wine/drive_c")];
            let bottles_dir = h.join(".local/share/bottles/bottles");
            if let Ok(rd) = fs::read_dir(&bottles_dir) {
                for entry in rd.flatten() {
                    let dc = entry.path().join("drive_c");
                    if dc.is_dir() {
                        prefixes.push(dc);
                    }
                }
            }
            for drive_c in prefixes {
                let studio_root = drive_c.join("Program Files/Studio 2.0");
                if studio_ldraw_dir.is_none() && studio_root.join("ldraw").is_dir() {
                    studio_ldraw_dir = Some(studio_root.join("ldraw"));
                }
                let hdr = studio_root.join("PhotoRealisticRenderer/win/HDR");
                if studio_hdr_dir.is_none() && hdr.is_dir() {
                    studio_hdr_dir = Some(hdr);
                }
                let color_def = studio_root.join("data/StudioColorDefinition.txt");
                if studio_color_definition.is_none() && color_def.is_file() {
                    studio_color_definition = Some(color_def);
                }
            }
        }
    }

    // Standalone LDraw fallback (managed download or user override)
    let managed_ldraw = app_data_dir().join("ldraw");
    let standalone_ldraw_dir = settings
        .standalone_ldraw_dir
        .as_ref()
        .map(PathBuf::from)
        .filter(|p| p.is_dir())
        .or_else(|| managed_ldraw.is_dir().then_some(managed_ldraw));

    // Discover local BrickLink Studio .hdr / .exr files at runtime without copying/redistributing them
    let mut studio_hdris = Vec::new();
    if let Some(ref hdr_dir) = studio_hdr_dir {
        if let Ok(rd) = fs::read_dir(hdr_dir) {
            let mut entries: Vec<PathBuf> = rd.flatten().map(|e| e.path()).collect();
            entries.sort();
            for p in entries {
                let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
                if ext == "hdr" || ext == "exr" {
                    let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("Studio HDRI");
                    let pretty_name = match stem {
                        "TexturesCom_Pano029" => "Studio Piazza (Local HDRI)".to_string(),
                        "TexturesCom_Pano040" => "Studio Courtyard (Local HDRI)".to_string(),
                        other => format!("Studio: {}", other.replace('_', " ")),
                    };
                    studio_hdris.push(LightingEnvironmentItem {
                        id: format!("studio_hdr_{}", stem.to_lowercase()),
                        name: pretty_name,
                        source: "studio".into(),
                        description: "Discovered locally from your BrickLink Studio installation.".into(),
                        hdri_path: Some(p.to_string_lossy().to_string()),
                    });
                }
            }
        }
    }

    DiscoveredStudioPaths {
        studio_ldraw_dir: studio_ldraw_dir.map(|p| p.to_string_lossy().to_string()),
        studio_custom_parts_dir: studio_custom_parts_dir.map(|p| p.to_string_lossy().to_string()),
        studio_new_parts_updates_dir: studio_new_parts_updates_dir
            .map(|p| p.to_string_lossy().to_string()),
        studio_hdr_dir: studio_hdr_dir.map(|p| p.to_string_lossy().to_string()),
        studio_color_definition: studio_color_definition.map(|p| p.to_string_lossy().to_string()),
        standalone_ldraw_dir: standalone_ldraw_dir.map(|p| p.to_string_lossy().to_string()),
        studio_hdris,
    }
}

/// Import a `.zip` Custom Part Pack (e.g., Fabuland) into managed app data, ignoring collider/connectivity.
pub fn import_custom_pack_zip(zip_path: &Path) -> Result<CustomPartPack, String> {
    let pack_id = Uuid::new_v4().to_string();
    let name = zip_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Custom Pack")
        .to_string();

    let dest = app_data_dir().join("CustomPartPacks").join(&pack_id);
    fs::create_dir_all(&dest).map_err(|e| e.to_string())?;

    let file = File::open(zip_path).map_err(|e| e.to_string())?;
    let mut archive = ZipArchive::new(file).map_err(|e| e.to_string())?;

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
        let raw_name = entry.name().to_string();
        let lower = raw_name.to_lowercase();
        if lower.contains("__macosx")
            || lower.contains("/collider/")
            || lower.starts_with("collider/")
            || lower.contains("/connectivity/")
            || lower.starts_with("connectivity/")
            || lower.ends_with(".col")
            || lower.ends_with(".conn")
        {
            continue;
        }
        let mut clean = PathBuf::new();
        for comp in Path::new(&raw_name).components() {
            if let std::path::Component::Normal(c) = comp {
                clean.push(c);
            }
        }
        if clean.as_os_str().is_empty() {
            continue;
        }
        let out_path = dest.join(clean);
        if raw_name.ends_with('/') {
            fs::create_dir_all(&out_path).map_err(|e| e.to_string())?;
        } else {
            if let Some(parent) = out_path.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let mut out = File::create(&out_path).map_err(|e| e.to_string())?;
            io::copy(&mut entry, &mut out).map_err(|e| e.to_string())?;
        }
    }

    // If the zip wrapped everything inside a single top-level directory (e.g. "CustomParts 3/"),
    // unwrap to that inner directory so Parts/ and p/ sit directly at pack root.
    let effective_root = unwrap_single_subdir(&dest);

    Ok(CustomPartPack {
        id: pack_id,
        name,
        path: effective_root.to_string_lossy().to_string(),
        managed: true,
        enabled: true,
    })
}

pub fn link_custom_pack_folder(folder_path: &Path) -> Result<CustomPartPack, String> {
    if !folder_path.is_dir() {
        return Err(format!("Folder does not exist: {}", folder_path.display()));
    }
    let name = folder_path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("Custom Pack")
        .to_string();
    Ok(CustomPartPack {
        id: Uuid::new_v4().to_string(),
        name,
        path: folder_path.to_string_lossy().to_string(),
        managed: false,
        enabled: true,
    })
}

fn unwrap_single_subdir(dir: &Path) -> PathBuf {
    if let Ok(rd) = fs::read_dir(dir) {
        let entries: Vec<PathBuf> = rd
            .flatten()
            .map(|e| e.path())
            .filter(|p| {
                p.file_name()
                    .and_then(|n| n.to_str())
                    .map(|n| !n.starts_with('.'))
                    .unwrap_or(false)
            })
            .collect();
        if entries.len() == 1 && entries[0].is_dir() {
            let sub = &entries[0];
            // Only unwrap if the single folder is NOT already "parts" or "p"
            let low = sub
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("")
                .to_lowercase();
            if low != "parts" && low != "p" && low != "s" {
                return sub.clone();
            }
        }
    }
    dir.to_path_buf()
}

#[derive(Serialize)]
struct PartManifest {
    entries: HashMap<String, String>,
}

/// Build the case-insensitive multi-layer Part Library manifest JSON for the Blender worker.
/// Precedence: Custom Part Packs -> Studio CustomParts -> NewParts/Updates (newest first) -> Studio ldraw / standalone LDraw.
pub fn write_part_library_manifest(
    settings: &AppSettings,
    discovered: &DiscoveredStudioPaths,
) -> Result<(PathBuf, usize), String> {
    let mut ordered_dirs: Vec<PathBuf> = Vec::new();

    // 1. User-registered Custom Part Packs
    for pack in &settings.custom_part_packs {
        if pack.enabled {
            let p = PathBuf::from(&pack.path);
            if p.is_dir() {
                ordered_dirs.push(p);
            }
        }
    }

    // 2. Studio CustomParts
    if let Some(ref cp) = discovered.studio_custom_parts_dir {
        let p = PathBuf::from(cp);
        if p.is_dir() {
            ordered_dirs.push(p);
        }
    }

    // 3. Studio NewParts/Updates/* (newest numeric update first)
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
            ordered_dirs.extend(subdirs);
        }
    }

    // 4. Studio ldraw (UnOfficial, LEGO, official) + standalone LDraw fallback
    for maybe_root in [&discovered.studio_ldraw_dir, &discovered.standalone_ldraw_dir] {
        if let Some(ref root_s) = maybe_root {
            let root = PathBuf::from(root_s);
            if root.is_dir() {
                for sub in ["UnOfficial", "LEGO"] {
                    let sp = root.join(sub);
                    if sp.is_dir() {
                        ordered_dirs.push(sp);
                    }
                }
                ordered_dirs.push(root);
            }
        }
    }

    let mut entries: HashMap<String, String> = HashMap::with_capacity(40_000);
    for layer_root in ordered_dirs {
        index_directory_into(&layer_root, &mut entries);
    }

    let manifest_dir = app_data_dir();
    fs::create_dir_all(&manifest_dir).map_err(|e| e.to_string())?;
    let manifest_path = manifest_dir.join("part_library_manifest.json");
    let count = entries.len();
    let json = serde_json::to_string(&PartManifest { entries }).map_err(|e| e.to_string())?;
    fs::write(&manifest_path, json).map_err(|e| e.to_string())?;
    Ok((manifest_path, count))
}

fn index_directory_into(root: &Path, entries: &mut HashMap<String, String>) {
    let walker = WalkDir::new(root).into_iter().filter_entry(|e| {
        if e.depth() == 0 {
            return true;
        }
        let name = e.file_name().to_str().unwrap_or("").to_lowercase();
        !matches!(name.as_str(), "collider" | "connectivity" | "__macosx" | ".git")
    });

    for entry in walker.flatten() {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
        if !matches!(ext.as_str(), "dat" | "ldr" | "mpd") {
            continue;
        }
        let Ok(rel) = path.strip_prefix(root) else {
            continue;
        };
        let parts: Vec<String> = rel
            .components()
            .filter_map(|c| c.as_os_str().to_str().map(|s| s.to_lowercase()))
            .collect();
        if parts.is_empty() {
            continue;
        }
        let full_str = path.to_string_lossy().to_string();
        let rel_key = parts.join("/");
        entries.entry(rel_key).or_insert_with(|| full_str.clone());

        if parts.len() >= 2 && (parts[0] == "parts" || parts[0] == "p") {
            let stripped = parts[1..].join("/");
            entries.entry(stripped.clone()).or_insert_with(|| full_str.clone());
            entries
                .entry(format!("{}/{}", parts[0], stripped))
                .or_insert_with(|| full_str.clone());
            if parts.len() == 2 {
                entries.entry(parts[1].clone()).or_insert_with(|| full_str.clone());
            }
        } else if parts.len() == 1 {
            entries
                .entry(format!("parts/{}", parts[0]))
                .or_insert_with(|| full_str.clone());
            entries.entry(parts[0].clone()).or_insert(full_str);
        }
    }
}

/// Optional one-click download of official LDraw `complete.zip` for Linux / Studio-less machines.
pub async fn download_official_ldraw_library<F>(mut on_progress: F) -> Result<String, String>
where
    F: FnMut(u64, Option<u64>),
{
    let dest_root = app_data_dir().join("ldraw");
    fs::create_dir_all(&dest_root).map_err(|e| e.to_string())?;
    let zip_path = app_data_dir().join("ldraw_complete.zip");

    let resp = reqwest::get(LDRAW_COMPLETE_URL)
        .await
        .map_err(|e| format!("Failed to download LDraw complete.zip: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("LDraw download failed with HTTP {}", resp.status()));
    }
    let total = resp.content_length();
    let mut downloaded: u64 = 0;
    let mut out = File::create(&zip_path).map_err(|e| e.to_string())?;
    let mut stream = resp.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| e.to_string())?;
        io::Write::write_all(&mut out, &bytes).map_err(|e| e.to_string())?;
        downloaded += bytes.len() as u64;
        on_progress(downloaded, total);
    }

    let file = File::open(&zip_path).map_err(|e| e.to_string())?;
    let mut archive = ZipArchive::new(file).map_err(|e| e.to_string())?;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
        let raw_name = entry.name().to_string();
        let trimmed = raw_name.strip_prefix("ldraw/").unwrap_or(&raw_name);
        if trimmed.is_empty() {
            continue;
        }
        let target = dest_root.join(trimmed);
        if raw_name.ends_with('/') {
            fs::create_dir_all(&target).map_err(|e| e.to_string())?;
        } else {
            if let Some(p) = target.parent() {
                fs::create_dir_all(p).map_err(|e| e.to_string())?;
            }
            let mut f = File::create(&target).map_err(|e| e.to_string())?;
            io::copy(&mut entry, &mut f).map_err(|e| e.to_string())?;
        }
    }
    let _ = fs::remove_file(&zip_path);
    Ok(dest_root.to_string_lossy().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn indexes_fabuland_pack_case_insensitively() {
        let tmp = tempfile::tempdir().unwrap();
        let pack = tmp.path().join("CustomParts 3");
        fs::create_dir_all(pack.join("Parts")).unwrap();
        fs::create_dir_all(pack.join("p")).unwrap();
        fs::create_dir_all(pack.join("collider")).unwrap();
        fs::write(pack.join("Parts").join("u9150p01c01.dat"), "0 Fabuland").unwrap();
        fs::write(pack.join("collider").join("u9150p01c01.col"), "ignored").unwrap();

        let mut map = HashMap::new();
        index_directory_into(&pack, &mut map);
        assert!(map.contains_key("u9150p01c01.dat"));
        assert!(map.contains_key("parts/u9150p01c01.dat"));
        assert!(!map.contains_key("collider/u9150p01c01.col"));
    }
}
