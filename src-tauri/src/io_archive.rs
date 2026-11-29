use std::fs::{self, File};
use std::io;
use std::path::{Path, PathBuf};

use quick_xml::events::Event;
use quick_xml::Reader;
use thiserror::Error;
use uuid::Uuid;
use zip::ZipArchive;

use crate::domain::{ExtractedModel, StudioCamera};

/// Legacy BrickLink Studio .io archives (pre-2022) encrypt ZIP entries with ZipCrypto.
const LEGACY_STUDIO_ZIP_PASSWORD: &[u8] = b"soho0909";

#[derive(Debug, Error)]
pub enum ArchiveError {
    #[error("I/O error: {0}")]
    Io(#[from] io::Error),
    #[error("ZIP archive error: {0}")]
    Zip(#[from] zip::result::ZipError),
    #[error("Unsupported model file extension: {0}")]
    UnsupportedExtension(String),
    #[error("No LDraw model entry (model2.ldr / modelv2.ldr / model.ldr) found in .io archive")]
    MissingLdrEntry,
}

/// Extract a `.io` archive (handling both unencrypted and legacy ZipCrypto entries)
/// or wrap a standalone `.ldr` / `.mpd` Model directly.
pub fn prepare_model(source_path: &Path) -> Result<ExtractedModel, ArchiveError> {
    let ext = source_path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();

    let model_name = source_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Untitled")
        .to_string();

    if ext == "ldr" || ext == "mpd" {
        return Ok(ExtractedModel {
            source_path: source_path.to_string_lossy().to_string(),
            model_name,
            temp_dir: None,
            ldr_entry_path: source_path.to_string_lossy().to_string(),
            thumbnail_path: None,
            cameras: Vec::new(),
            was_encrypted: false,
        });
    }

    if ext != "io" {
        return Err(ArchiveError::UnsupportedExtension(ext));
    }

    let temp_dir = std::env::temp_dir().join(format!("studiobooth_{}", Uuid::new_v4()));
    fs::create_dir_all(&temp_dir)?;

    let file = File::open(source_path)?;
    let mut archive = ZipArchive::new(file)?;
    let mut was_encrypted = false;

    for i in 0..archive.len() {
        let entry_name = {
            let mut plain_attempt = archive.by_index(i);
            match &mut plain_attempt {
                Ok(entry) => {
                    let name = entry.name().to_string();
                    extract_entry_safe(entry, &temp_dir, &name)?;
                    Some(name)
                }
                Err(zip::result::ZipError::UnsupportedArchive(_)) => {
                    // Encrypted entry: fall through to ZipCrypto password attempt
                    None
                }
                Err(e) => return Err(ArchiveError::Zip(zip::result::ZipError::Io(io::Error::new(
                    io::ErrorKind::InvalidData,
                    e.to_string(),
                )))),
            }
        };

        if entry_name.is_none() {
            was_encrypted = true;
            let mut decrypted = archive.by_index_decrypt(i, LEGACY_STUDIO_ZIP_PASSWORD)?;
            let name = decrypted.name().to_string();
            extract_entry_safe(&mut decrypted, &temp_dir, &name)?;
        }
    }

    // Prefer model2.ldr (full inline custom/flex parts + PE_TEX decals), falling back cleanly.
    let ldr_entry = pick_primary_ldr(&temp_dir).ok_or(ArchiveError::MissingLdrEntry)?;

    let thumb = temp_dir.join("thumbnail.png");
    let thumbnail_path = if thumb.is_file() {
        Some(thumb.to_string_lossy().to_string())
    } else {
        None
    };

    let lxfml_path = temp_dir.join("model.lxfml");
    let cameras = if lxfml_path.is_file() {
        parse_lxfml_cameras(&lxfml_path).unwrap_or_default()
    } else {
        Vec::new()
    };

    Ok(ExtractedModel {
        source_path: source_path.to_string_lossy().to_string(),
        model_name,
        temp_dir: Some(temp_dir.to_string_lossy().to_string()),
        ldr_entry_path: ldr_entry.to_string_lossy().to_string(),
        thumbnail_path,
        cameras,
        was_encrypted,
    })
}

fn extract_entry_safe<R: io::Read>(
    reader: &mut R,
    dest_root: &Path,
    raw_name: &str,
) -> Result<(), ArchiveError> {
    let rel = Path::new(raw_name);
    // Reject path traversal components
    let mut clean = PathBuf::new();
    for comp in rel.components() {
        if let std::path::Component::Normal(c) = comp {
            clean.push(c);
        }
    }
    if clean.as_os_str().is_empty() {
        return Ok(());
    }
    let out_path = dest_root.join(clean);
    if raw_name.ends_with('/') {
        fs::create_dir_all(&out_path)?;
        return Ok(());
    }
    if let Some(parent) = out_path.parent() {
        fs::create_dir_all(parent)?;
    }
    let mut out_file = File::create(&out_path)?;
    io::copy(reader, &mut out_file)?;
    Ok(())
}

fn pick_primary_ldr(dir: &Path) -> Option<PathBuf> {
    for candidate in ["model2.ldr", "modelv2.ldr", "model.ldr", "modelv1.ldr"] {
        let p = dir.join(candidate);
        if p.is_file() {
            return Some(p);
        }
    }
    None
}

/// Parse `<Cameras><Camera .../></Cameras>` from BrickLink Studio's `model.lxfml`.
pub fn parse_lxfml_cameras(lxfml_path: &Path) -> Result<Vec<StudioCamera>, ArchiveError> {
    let xml = fs::read_to_string(lxfml_path)?;
    let mut reader = Reader::from_str(&xml);
    reader.config_mut().trim_text(true);

    let mut cameras = Vec::new();
    let mut buf = Vec::new();

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Empty(ref e)) | Ok(Event::Start(ref e))
                if e.name().as_ref().eq_ignore_ascii_case(b"Camera") =>
            {
                let mut ref_id = String::new();
                let mut orthographic = false;
                let mut fov = 35.0_f64;
                let mut distance = 50.0_f64;
                let mut transformation = Vec::new();

                for attr in e.attributes().flatten() {
                    let key = String::from_utf8_lossy(attr.key.as_ref()).to_lowercase();
                    let val = String::from_utf8_lossy(&attr.value).to_string();
                    match key.as_str() {
                        "refid" => ref_id = val,
                        "orthographic" => orthographic = val.eq_ignore_ascii_case("true"),
                        "fieldofview" => {
                            if let Ok(v) = val.parse::<f64>() {
                                fov = v;
                            }
                        }
                        "distance" => {
                            if let Ok(v) = val.parse::<f64>() {
                                distance = v;
                            }
                        }
                        "transformation" => {
                            transformation = val
                                .split(',')
                                .filter_map(|s| s.trim().parse::<f64>().ok())
                                .collect();
                        }
                        _ => {}
                    }
                }

                if transformation.len() == 12 {
                    let idx_num = cameras.len() + 1;
                    let id = if ref_id.is_empty() {
                        format!("cam_{}", idx_num)
                    } else {
                        ref_id
                    };
                    cameras.push(StudioCamera {
                        id: id.clone(),
                        name: format!("Studio Camera {}", idx_num),
                        orthographic,
                        field_of_view: fov,
                        distance_cm: distance,
                        transformation,
                    });
                }
            }
            Ok(Event::Eof) => break,
            Err(_) => break,
            _ => {}
        }
        buf.clear();
    }

    Ok(cameras)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_real_unencrypted_banana_io_and_cameras() {
        let banana = Path::new("/Applications/Studio 2.0/Sample/Banana.io");
        if !banana.is_file() {
            return;
        }
        let extracted = prepare_model(banana).expect("Banana.io should extract");
        assert!(!extracted.was_encrypted);
        assert!(extracted.ldr_entry_path.ends_with("model2.ldr"));
        assert!(!extracted.cameras.is_empty(), "Banana.io should expose saved cameras");
        assert_eq!(extracted.cameras[0].transformation.len(), 12);
        if let Some(td) = extracted.temp_dir {
            let _ = fs::remove_dir_all(td);
        }
    }

    #[test]
    fn parses_real_legacy_zipcrypto_rochester_io() {
        let rochester = Path::new("/Users/admin/Desktop/LEGO/rochester.io");
        if !rochester.is_file() {
            return;
        }
        let extracted = prepare_model(rochester).expect("Legacy ZipCrypto rochester.io should decrypt");
        assert!(extracted.was_encrypted);
        assert!(Path::new(&extracted.ldr_entry_path).is_file());
        if let Some(td) = extracted.temp_dir {
            let _ = fs::remove_dir_all(td);
        }
    }
}
