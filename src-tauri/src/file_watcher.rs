use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use tauri::{AppHandle, Emitter};

/// Watches the currently open Model file for external saves (e.g. edits in BrickLink Studio)
/// and emits `model_file_changed` to trigger the UI's one-click Reload banner.
pub struct ModelFileWatcher {
    watcher: Option<RecommendedWatcher>,
    watched_path: Option<PathBuf>,
}

impl Default for ModelFileWatcher {
    fn default() -> Self {
        Self {
            watcher: None,
            watched_path: None,
        }
    }
}

impl ModelFileWatcher {
    pub fn watch(&mut self, app: AppHandle, path: PathBuf) {
        self.watcher = None;
        self.watched_path = Some(path.clone());

        let target = path.clone();
        let last_emit = Arc::new(Mutex::new(Instant::now() - Duration::from_secs(5)));

        let watcher_res = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
            if let Ok(event) = res {
                let is_write = matches!(
                    event.kind,
                    EventKind::Modify(_) | EventKind::Create(_)
                );
                if !is_write {
                    return;
                }
                let matches_file = event.paths.iter().any(|p| p == &target);
                if !matches_file {
                    return;
                }
                if let Ok(mut guard) = last_emit.lock() {
                    if guard.elapsed() >= Duration::from_millis(500) {
                        *guard = Instant::now();
                        let _ = app.emit(
                            "model_file_changed",
                            serde_json::json!({
                                "path": target.to_string_lossy().to_string()
                            }),
                        );
                    }
                }
            }
        });

        if let Ok(mut w) = watcher_res {
            let watch_dir = path.parent().unwrap_or(&path);
            if w.watch(watch_dir, RecursiveMode::NonRecursive).is_ok() {
                self.watcher = Some(w);
            }
        }
    }

    pub fn clear(&mut self) {
        self.watcher = None;
        self.watched_path = None;
    }
}
