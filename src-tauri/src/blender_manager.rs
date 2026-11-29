use std::fs::{self, File};
use std::io::Write;
#[cfg(target_os = "windows")]
use std::io;
use std::path::{Path, PathBuf};
use std::process::Command;

use futures_util::StreamExt;
use sha2::{Digest, Sha256};

use crate::domain::{AppSettings, BlenderInfo};
use crate::part_library::app_data_dir;

/// Pinned official Blender 4.5 LTS release specs for optional in-app headless download.
/// Users can also point to any locally installed Blender 4.2+ through 5.x.
struct PinnedBlenderRelease {
    version: &'static str,
    url: &'static str,
    sha256_url: &'static str,
    filename: &'static str,
}

fn pinned_release_for_platform() -> Option<PinnedBlenderRelease> {
    #[cfg(all(target_os = "macos", target_arch = "aarch64"))]
    {
        return Some(PinnedBlenderRelease {
            version: "4.5.0",
            url: "https://download.blender.org/release/Blender4.5/blender-4.5.0-macos-arm64.dmg",
            sha256_url: "https://download.blender.org/release/Blender4.5/blender-4.5.0.sha256",
            filename: "blender-4.5.0-macos-arm64.dmg",
        });
    }
    #[cfg(all(target_os = "windows", target_arch = "x86_64"))]
    {
        return Some(PinnedBlenderRelease {
            version: "4.5.0",
            url: "https://download.blender.org/release/Blender4.5/blender-4.5.0-windows-x64.zip",
            sha256_url: "https://download.blender.org/release/Blender4.5/blender-4.5.0.sha256",
            filename: "blender-4.5.0-windows-x64.zip",
        });
    }
    #[cfg(all(target_os = "linux", target_arch = "x86_64"))]
    {
        return Some(PinnedBlenderRelease {
            version: "4.5.0",
            url: "https://download.blender.org/release/Blender4.5/blender-4.5.0-linux-x64.tar.xz",
            sha256_url: "https://download.blender.org/release/Blender4.5/blender-4.5.0.sha256",
            filename: "blender-4.5.0-linux-x64.tar.xz",
        });
    }
    #[allow(unreachable_code)]
    None
}

pub fn probe_blender_executable(path: &Path, managed: bool) -> Option<BlenderInfo> {
    if !path.is_file() {
        return None;
    }
    let output = Command::new(path).arg("--version").output().ok()?;
    if !output.status.success() {
        return None;
    }
    let stdout = String::from_utf8_lossy(&output.stdout);
    let first_line = stdout.lines().next().unwrap_or("");
    let version = first_line.strip_prefix("Blender ")?.trim().to_string();
    let mut parts = version.split('.');
    let major = parts.next()?.parse::<u32>().ok()?;
    let minor = parts.next()?.parse::<u32>().ok()?;
    let supported = (major == 4 && minor >= 2) || major == 5;

    Some(BlenderInfo {
        path: path.to_string_lossy().to_string(),
        version,
        major,
        minor,
        supported,
        managed,
    })
}

/// Auto-detect Blender across user override, managed app-data download, standard OS install paths, and PATH.
pub fn detect_blender(settings: &AppSettings) -> Option<BlenderInfo> {
    // 1. Explicit user override
    if let Some(ref ov) = settings.blender_path_override {
        let p = resolve_blender_binary(Path::new(ov));
        if let Some(info) = probe_blender_executable(&p, false) {
            return Some(info);
        }
    }

    // 2. Managed in-app download
    for managed_candidate in managed_blender_candidates() {
        if let Some(info) = probe_blender_executable(&managed_candidate, true) {
            return Some(info);
        }
    }

    // 3. Standard OS installation paths
    for sys_candidate in system_blender_candidates() {
        if let Some(info) = probe_blender_executable(&sys_candidate, false) {
            return Some(info);
        }
    }

    // 4. PATH fallback
    if let Some(info) = probe_blender_executable(Path::new("blender"), false) {
        return Some(info);
    }

    None
}

fn resolve_blender_binary(input: &Path) -> PathBuf {
    #[cfg(target_os = "macos")]
    {
        if input.extension().and_then(|e| e.to_str()) == Some("app") {
            return input.join("Contents/MacOS/Blender");
        }
    }
    input.to_path_buf()
}

fn managed_blender_candidates() -> Vec<PathBuf> {
    let base = app_data_dir().join("Blender");
    let mut out = Vec::new();
    #[cfg(target_os = "macos")]
    out.push(base.join("Blender.app/Contents/MacOS/Blender"));
    #[cfg(target_os = "windows")]
    {
        if let Ok(rd) = fs::read_dir(&base) {
            for e in rd.flatten() {
                out.push(e.path().join("blender.exe"));
            }
        }
        out.push(base.join("blender.exe"));
    }
    #[cfg(target_os = "linux")]
    {
        if let Ok(rd) = fs::read_dir(&base) {
            for e in rd.flatten() {
                out.push(e.path().join("blender"));
            }
        }
        out.push(base.join("blender"));
    }
    out
}

fn system_blender_candidates() -> Vec<PathBuf> {
    let mut out = Vec::new();
    #[cfg(target_os = "macos")]
    {
        out.push(PathBuf::from("/Applications/Blender.app/Contents/MacOS/Blender"));
        if let Some(u) = directories::UserDirs::new() {
            out.push(u.home_dir().join("Applications/Blender.app/Contents/MacOS/Blender"));
        }
    }
    #[cfg(target_os = "windows")]
    {
        let root = PathBuf::from(r"C:\Program Files\Blender Foundation");
        if let Ok(rd) = fs::read_dir(&root) {
            let mut dirs: Vec<PathBuf> = rd.flatten().map(|e| e.path()).collect();
            dirs.sort();
            dirs.reverse();
            for d in dirs {
                out.push(d.join("blender.exe"));
            }
        }
    }
    #[cfg(target_os = "linux")]
    {
        out.push(PathBuf::from("/usr/bin/blender"));
        out.push(PathBuf::from("/usr/local/bin/blender"));
        out.push(PathBuf::from("/snap/bin/blender"));
    }
    out
}

/// Download, SHA-256 verify, and install a pinned official headless Blender build into local app data.
pub async fn download_managed_blender<F>(mut on_progress: F) -> Result<BlenderInfo, String>
where
    F: FnMut(&str, u64, Option<u64>),
{
    let rel = pinned_release_for_platform()
        .ok_or_else(|| "Unsupported platform for managed Blender download".to_string())?;

    let install_root = app_data_dir().join("Blender");
    fs::create_dir_all(&install_root).map_err(|e| e.to_string())?;

    // 1. Fetch official SHA-256 manifest from download.blender.org
    on_progress("Fetching Blender SHA-256 checksum...", 0, None);
    let sha_text = reqwest::get(rel.sha256_url)
        .await
        .map_err(|e| format!("Failed to fetch SHA-256 manifest: {e}"))?
        .text()
        .await
        .map_err(|e| e.to_string())?;

    let expected_sha = sha_text
        .lines()
        .find_map(|line| {
            let mut parts = line.split_whitespace();
            let hash = parts.next()?;
            let fname = parts.next()?;
            if fname.ends_with(rel.filename) {
                Some(hash.to_lowercase())
            } else {
                None
            }
        })
        .ok_or_else(|| format!("Checksum for {} not found in official manifest", rel.filename))?;

    // 2. Stream archive download while computing SHA-256
    let archive_path = install_root.join(rel.filename);
    let resp = reqwest::get(rel.url)
        .await
        .map_err(|e| format!("Failed to download Blender {}: {e}", rel.version))?;
    if !resp.status().is_success() {
        return Err(format!("Blender download failed with HTTP {}", resp.status()));
    }
    let total = resp.content_length();
    let mut downloaded: u64 = 0;
    let mut hasher = Sha256::new();
    let mut out = File::create(&archive_path).map_err(|e| e.to_string())?;
    let mut stream = resp.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| e.to_string())?;
        hasher.update(&bytes);
        out.write_all(&bytes).map_err(|e| e.to_string())?;
        downloaded += bytes.len() as u64;
        on_progress("Downloading Blender...", downloaded, total);
    }
    drop(out);

    let actual_sha = hex::encode(hasher.finalize());
    if actual_sha != expected_sha {
        let _ = fs::remove_file(&archive_path);
        return Err(format!(
            "SHA-256 verification failed for Blender download (expected {}, got {})",
            expected_sha, actual_sha
        ));
    }

    // 3. Extract platform archive cleanly
    on_progress("Installing Blender...", downloaded, total);
    install_downloaded_archive(&archive_path, &install_root)?;
    let _ = fs::remove_file(&archive_path);

    for cand in managed_blender_candidates() {
        if let Some(info) = probe_blender_executable(&cand, true) {
            return Ok(info);
        }
    }
    Err("Blender extracted, but executable was not found at expected location".into())
}

fn install_downloaded_archive(archive_path: &Path, install_root: &Path) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let mount_dir = install_root.join("_dmg_mount");
        let _ = fs::create_dir_all(&mount_dir);
        let attach = Command::new("hdiutil")
            .args(["attach", "-nobrowse", "-readonly", "-mountpoint"])
            .arg(&mount_dir)
            .arg(archive_path)
            .status()
            .map_err(|e| format!("Failed to mount Blender DMG: {e}"))?;
        if !attach.success() {
            return Err("hdiutil attach failed on Blender DMG".into());
        }
        let target_app = install_root.join("Blender.app");
        let _ = fs::remove_dir_all(&target_app);
        let copy_res = Command::new("ditto")
            .arg(mount_dir.join("Blender.app"))
            .arg(&target_app)
            .status();
        let _ = Command::new("hdiutil").args(["detach", "-quiet"]).arg(&mount_dir).status();
        let _ = fs::remove_dir_all(&mount_dir);
        if !copy_res.map(|s| s.success()).unwrap_or(false) {
            return Err("Failed to copy Blender.app from DMG".into());
        }
        return Ok(());
    }

    #[cfg(target_os = "windows")]
    {
        let file = File::open(archive_path).map_err(|e| e.to_string())?;
        let mut archive = zip::ZipArchive::new(file).map_err(|e| e.to_string())?;
        for i in 0..archive.len() {
            let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
            let out_path = install_root.join(entry.name());
            if entry.is_dir() {
                fs::create_dir_all(&out_path).map_err(|e| e.to_string())?;
            } else {
                if let Some(p) = out_path.parent() {
                    fs::create_dir_all(p).map_err(|e| e.to_string())?;
                }
                let mut out_f = File::create(&out_path).map_err(|e| e.to_string())?;
                io::copy(&mut entry, &mut out_f).map_err(|e| e.to_string())?;
            }
        }
        return Ok(());
    }

    #[cfg(target_os = "linux")]
    {
        let status = Command::new("tar")
            .arg("-xf")
            .arg(archive_path)
            .arg("-C")
            .arg(install_root)
            .status()
            .map_err(|e| format!("Failed to extract Blender tar.xz: {e}"))?;
        if !status.success() {
            return Err("tar extraction failed for Blender archive".into());
        }
        return Ok(());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_installed_macos_blender() {
        let info = detect_blender(&AppSettings::default());
        if Path::new("/Applications/Blender.app/Contents/MacOS/Blender").is_file() {
            let b = info.expect("Should detect /Applications/Blender.app");
            assert!(b.supported, "Detected Blender {} should be >=4.2", b.version);
        }
    }
}
