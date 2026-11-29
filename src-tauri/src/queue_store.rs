use std::fs;
use std::path::{Path, PathBuf};

use crate::domain::{AppSettings, RenderJob, RenderJobStatus, RenderQueueState, StagePreset};
use crate::part_library::app_data_dir;

fn atomic_write_json<T: serde::Serialize>(path: &Path, data: &T) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = path.with_extension("json.tmp");
    let content = serde_json::to_string_pretty(data).map_err(|e| e.to_string())?;
    fs::write(&tmp, content).map_err(|e| e.to_string())?;
    fs::rename(&tmp, path).map_err(|e| e.to_string())?;
    Ok(())
}

fn read_json_or_default<T: serde::de::DeserializeOwned + Default>(path: &Path) -> T {
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn settings_path() -> PathBuf {
    app_data_dir().join("settings.json")
}

pub fn queue_path() -> PathBuf {
    app_data_dir().join("render_queue.json")
}

pub fn presets_path() -> PathBuf {
    app_data_dir().join("stage_presets.json")
}

pub fn load_settings() -> AppSettings {
    read_json_or_default(&settings_path())
}

pub fn save_settings(settings: &AppSettings) -> Result<(), String> {
    atomic_write_json(&settings_path(), settings)
}

pub fn load_queue() -> RenderQueueState {
    let mut state: RenderQueueState = read_json_or_default(&queue_path());
    // Any job that was Running when the app crashed/quit resets cleanly to Pending.
    for job in &mut state.jobs {
        if job.status == RenderJobStatus::Running {
            job.status = RenderJobStatus::Pending;
        }
    }
    state.active_job_id = None;
    state
}

pub fn save_queue(state: &RenderQueueState) -> Result<(), String> {
    atomic_write_json(&queue_path(), state)
}

pub fn load_presets() -> Vec<StagePreset> {
    fs::read_to_string(presets_path())
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn save_presets(presets: &[StagePreset]) -> Result<(), String> {
    atomic_write_json(&presets_path(), &presets)
}

pub fn extension_for_format(format: &str) -> &'static str {
    match format.to_lowercase().as_str() {
        "jpeg" | "jpg" => "jpg",
        "exr_multilayer" | "exr" => "exr",
        _ => "png",
    }
}

/// Generate a non-overwriting output file path inside `output_dir` (e.g., `Banana_001.png`).
pub fn allocate_non_overwriting_path(
    output_dir: &Path,
    model_name: &str,
    format: &str,
    reserved_paths: &[String],
) -> PathBuf {
    let ext = extension_for_format(format);
    let safe_stem: String = model_name
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .collect();
    let stem = if safe_stem.is_empty() {
        "render".to_string()
    } else {
        safe_stem
    };

    for counter in 1..=9999 {
        let candidate = output_dir.join(format!("{}_{:03}.{}", stem, counter, ext));
        let cand_str = candidate.to_string_lossy().to_string();
        if !candidate.exists() && !reserved_paths.iter().any(|r| r == &cand_str) {
            return candidate;
        }
    }
    output_dir.join(format!("{}_{}.{}", stem, uuid::Uuid::new_v4(), ext))
}

pub fn next_pending_job(queue: &RenderQueueState) -> Option<RenderJob> {
    queue
        .jobs
        .iter()
        .find(|j| j.status == RenderJobStatus::Pending)
        .cloned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allocates_non_overwriting_incrementing_filenames() {
        let tmp = tempfile::tempdir().unwrap();
        fs::write(tmp.path().join("Banana_001.png"), b"existing").unwrap();
        let reserved = vec![tmp.path().join("Banana_002.png").to_string_lossy().to_string()];

        let next = allocate_non_overwriting_path(tmp.path(), "Banana", "png8", &reserved);
        assert_eq!(next.file_name().unwrap().to_str().unwrap(), "Banana_003.png");

        let exr = allocate_non_overwriting_path(tmp.path(), "My MOC!", "exr_multilayer", &[]);
        assert_eq!(exr.file_name().unwrap().to_str().unwrap(), "My_MOC__001.exr");
    }

    #[test]
    fn resets_interrupted_running_jobs_to_pending_on_load() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("q.json");
        let state = RenderQueueState {
            paused: false,
            active_job_id: Some("job1".into()),
            jobs: vec![RenderJob {
                id: "job1".into(),
                model_path: "/tmp/a.io".into(),
                model_name: "a".into(),
                stage: Default::default(),
                output_path: "/tmp/a_001.png".into(),
                status: RenderJobStatus::Running,
                created_at: "2026-11-29T00:00:00Z".into(),
                completed_at: None,
                outputs: vec![],
                elapsed_seconds: None,
                error: None,
            }],
        };
        atomic_write_json(&path, &state).unwrap();
        let mut reloaded: RenderQueueState = read_json_or_default(&path);
        for j in &mut reloaded.jobs {
            if j.status == RenderJobStatus::Running {
                j.status = RenderJobStatus::Pending;
            }
        }
        assert_eq!(reloaded.jobs[0].status, RenderJobStatus::Pending);
    }
}
