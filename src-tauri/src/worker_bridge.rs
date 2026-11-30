use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;

use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};
use tokio::sync::oneshot;
use uuid::Uuid;

const IPC_PREFIX: &str = "[STUDIOBOOTH_IPC] ";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GpuSlotOwner {
    Preview,
    Queue,
}

/// Manages the persistent headless Blender Cycles worker process, NDJSON control plane,
/// preview frame lookup table, and ADR-0005 exclusive GPU render slot.
pub struct WorkerBridge {
    child: Option<Child>,
    stdin: Option<ChildStdin>,
    pending: Arc<Mutex<HashMap<String, oneshot::Sender<Result<Value, String>>>>>,
    latest_frames: Arc<Mutex<HashMap<String, PathBuf>>>,
    preview_dir: PathBuf,
    pub gpu_owner: GpuSlotOwner,
}

impl WorkerBridge {
    pub fn new(latest_frames: Arc<Mutex<HashMap<String, PathBuf>>>) -> Self {
        let preview_dir = std::env::temp_dir().join(format!("studiobooth_frames_{}", Uuid::new_v4()));
        let _ = std::fs::create_dir_all(&preview_dir);
        Self {
            child: None,
            stdin: None,
            pending: Arc::new(Mutex::new(HashMap::new())),
            latest_frames,
            preview_dir,
            gpu_owner: GpuSlotOwner::Preview,
        }
    }

    pub fn is_running(&mut self) -> bool {
        if let Some(ref mut c) = self.child {
            match c.try_wait() {
                Ok(None) => return true,
                _ => {
                    self.child = None;
                    self.stdin = None;
                }
            }
        }
        false
    }

    pub fn ensure_started(
        &mut self,
        blender_path: &Path,
        worker_cli_py: &Path,
        app: AppHandle,
    ) -> Result<(), String> {
        if self.is_running() {
            return Ok(());
        }

        let mut cmd = Command::new(blender_path);
        cmd.args(["--background", "--python"])
            .arg(worker_cli_py)
            .args(["--", "--worker", "--preview-dir"])
            .arg(&self.preview_dir)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());

        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Failed to launch Blender worker: {e}"))?;

        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| "Failed to open stdin pipe to Blender worker".to_string())?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| "Failed to open stdout pipe from Blender worker".to_string())?;

        let pending = Arc::clone(&self.pending);
        let frames = Arc::clone(&self.latest_frames);

        thread::spawn(move || {
            let reader = BufReader::new(stdout);
            for line_res in reader.lines() {
                let Ok(line) = line_res else {
                    break;
                };
                if let Some(json_str) = line.strip_prefix(IPC_PREFIX) {
                    if let Ok(msg) = serde_json::from_str::<Value>(json_str) {
                        handle_worker_event(&app, &pending, &frames, msg);
                    }
                } else if let Some(progress) = parse_blender_sample_progress(&line) {
                    let _ = app.emit("worker_progress", progress);
                }
            }
            // Fail any in-flight waiters if worker exits unexpectedly
            if let Ok(mut map) = pending.lock() {
                for (_, tx) in map.drain() {
                    let _ = tx.send(Err("Blender worker process exited".into()));
                }
            }
        });

        self.child = Some(child);
        self.stdin = Some(stdin);
        Ok(())
    }

    pub fn send_command_with_reply(
        &mut self,
        cmd_name: &str,
        params: Value,
    ) -> Result<oneshot::Receiver<Result<Value, String>>, String> {
        let req_id = Uuid::new_v4().to_string();
        let (tx, rx) = oneshot::channel();
        if let Ok(mut map) = self.pending.lock() {
            map.insert(req_id.clone(), tx);
        }
        let payload = json!({
            "cmd": cmd_name,
            "req_id": req_id,
            "params": params,
        });
        self.write_line(&payload)?;
        Ok(rx)
    }

    pub fn send_fire_and_forget(&mut self, cmd_name: &str, params: Value) -> Result<(), String> {
        let payload = json!({
            "cmd": cmd_name,
            "params": params,
        });
        self.write_line(&payload)
    }

    fn write_line(&mut self, value: &Value) -> Result<(), String> {
        let stdin = self
            .stdin
            .as_mut()
            .ok_or_else(|| "Blender worker is not running".to_string())?;
        let line = serde_json::to_string(value).map_err(|e| e.to_string())?;
        writeln!(stdin, "{line}").map_err(|e| format!("IPC write error: {e}"))?;
        stdin.flush().map_err(|e| format!("IPC flush error: {e}"))?;
        Ok(())
    }

    /// Immediately terminate the running Blender worker (used for hard Cancel during Cycles render).
    pub fn kill_immediately(&mut self) {
        self.stdin = None;
        if let Some(mut c) = self.child.take() {
            let _ = c.kill();
            let _ = c.wait();
        }
        if let Ok(mut map) = self.pending.lock() {
            for (_, tx) in map.drain() {
                let _ = tx.send(Err("Render cancelled".into()));
            }
        }
    }
}

impl Drop for WorkerBridge {
    fn drop(&mut self) {
        self.kill_immediately();
        let _ = std::fs::remove_dir_all(&self.preview_dir);
    }
}

fn handle_worker_event(
    app: &AppHandle,
    pending: &Arc<Mutex<HashMap<String, oneshot::Sender<Result<Value, String>>>>>,
    frames: &Arc<Mutex<HashMap<String, PathBuf>>>,
    msg: Value,
) {
    let event = msg.get("event").and_then(|v| v.as_str()).unwrap_or("");
    let req_id = msg.get("req_id").and_then(|v| v.as_str()).map(|s| s.to_string());
    let payload = msg.get("payload").cloned().unwrap_or(Value::Null);

    match event {
        "ready" => {
            let _ = app.emit("worker_ready", payload);
        }
        "preview_frame" => {
            if let (Some(seq), Some(path)) = (
                payload.get("seq").and_then(|v| v.as_u64()),
                payload.get("frame_path").and_then(|v| v.as_str()),
            ) {
                let key = format!("frame_{}", seq);
                if let Ok(mut map) = frames.lock() {
                    map.insert(key.clone(), PathBuf::from(path));
                    prune_old_preview_frames(&mut map, seq, 16);
                }
                let mut enriched = payload.clone();
                if let Some(obj) = enriched.as_object_mut() {
                    obj.insert("preview_url".into(), json!(preview_protocol_url(&key)));
                }
                let _ = app.emit("preview_frame", enriched);
            }
        }
        "progress" => {
            let _ = app.emit("worker_progress", payload);
        }
        "error" => {
            let err_msg = payload
                .get("message")
                .and_then(|v| v.as_str())
                .unwrap_or("Worker error")
                .to_string();
            if let Some(rid) = req_id {
                if let Ok(mut map) = pending.lock() {
                    if let Some(tx) = map.remove(&rid) {
                        let _ = tx.send(Err(err_msg.clone()));
                        return;
                    }
                }
            }
            let _ = app.emit("worker_error", json!({ "message": err_msg }));
        }
        _ => {
            if let Some(rid) = req_id {
                if let Ok(mut map) = pending.lock() {
                    if let Some(tx) = map.remove(&rid) {
                        let _ = tx.send(Ok(payload));
                    }
                }
            }
        }
    }
}

pub fn preview_protocol_url(key: &str) -> String {
    #[cfg(target_os = "windows")]
    {
        format!("http://preview.localhost/{}", key)
    }
    #[cfg(not(target_os = "windows"))]
    {
        format!("preview://localhost/{}", key)
    }
}

/// Evict only older `frame_<seq>` entries, never touching the active frame, wireframes (`wf_*`),
/// thumbnails (`thumb_*`), or session render history (`hist_*`).
fn prune_old_preview_frames(map: &mut HashMap<String, PathBuf>, latest_seq: u64, keep: u64) {
    let min_keep = latest_seq.saturating_sub(keep);
    map.retain(|k, _| {
        if let Some(rest) = k.strip_prefix("frame_") {
            if let Ok(s) = rest.parse::<u64>() {
                return s >= min_keep;
            }
        }
        true
    });
}

/// Parse Blender Cycles stdout sample lines (both single-tile and tiled renders), e.g.:
/// `Fra:1 Mem:90M | Time:00:05.1 | Remaining:00:12.4 | ... | Sample 32/128`
/// `Fra:1 Mem:90M | Time:00:05.1 | Remaining:00:12.4 | ... | Rendered 2/12 Tiles, Sample 64/256`
fn parse_blender_sample_progress(line: &str) -> Option<Value> {
    if !line.contains("Sample ") {
        return None;
    }
    let sample_part = line.split("Sample ").nth(1)?;
    let frac = sample_part.split_whitespace().next()?;
    let mut nums = frac.split('/');
    let cur = nums.next()?.parse::<u32>().ok()?;
    let total = nums.next()?.parse::<u32>().ok()?;
    if total == 0 {
        return None;
    }
    let remaining = line
        .split("Remaining:")
        .nth(1)
        .and_then(|s| s.split('|').next())
        .map(|s| s.trim().to_string());

    // When Cycles tiles a high-res render (e.g. 512px tiles on Apple Metal), combine tile index
    // and sample index into one smooth monotonic percentage across the whole frame.
    let mut tile_label: Option<String> = None;
    let progress_ratio = if let Some(tile_part) = line.split("Rendered ").nth(1) {
        let tile_frac = tile_part.split_whitespace().next().unwrap_or("");
        let mut tnums = tile_frac.split('/');
        match (
            tnums.next().and_then(|s| s.parse::<u32>().ok()),
            tnums.next().and_then(|s| s.parse::<u32>().ok()),
        ) {
            (Some(done_tiles), Some(total_tiles)) if total_tiles > 0 => {
                let active_tile = (done_tiles + 1).min(total_tiles);
                tile_label = Some(format!("Tile {}/{} · ", active_tile, total_tiles));
                ((done_tiles as f64 + (cur as f64 / total as f64)) / total_tiles as f64).min(1.0)
            }
            _ => cur as f64 / total as f64,
        }
    } else {
        cur as f64 / total as f64
    };

    let percent = (progress_ratio * 86.0 + 10.0).min(98.0) as u32;
    Some(json!({
        "phase": format!("{}Sample {} of {}...", tile_label.unwrap_or_default(), cur, total),
        "sample": cur,
        "total_samples": total,
        "percent": percent,
        "remaining": remaining,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prunes_only_old_preview_frames_and_preserves_wireframes_and_history() {
        let mut map = HashMap::new();
        map.insert("wf_abc".into(), PathBuf::from("/tmp/wf.bin"));
        map.insert("hist_1".into(), PathBuf::from("/tmp/hist.png"));
        for s in 1..=40u64 {
            map.insert(format!("frame_{}", s), PathBuf::from(format!("/tmp/f_{}.jpg", s)));
            prune_old_preview_frames(&mut map, s, 16);
            assert!(map.contains_key(&format!("frame_{}", s)), "latest frame must never be evicted");
            assert!(map.contains_key("wf_abc"), "wireframe must never be evicted");
            assert!(map.contains_key("hist_1"), "history render must never be evicted");
        }
        assert!(!map.contains_key("frame_1"));
        assert!(map.contains_key("frame_40"));
    }

    #[test]
    fn parses_cycles_sample_stdout() {
        let line = "Fra:1 Mem:85M | Time:00:03.2 | Remaining:00:09.6 | Scene | Sample 32/128 (Using optimized kernels)";
        let parsed = parse_blender_sample_progress(line).expect("should parse sample line");
        assert_eq!(parsed["sample"], 32);
        assert_eq!(parsed["total_samples"], 128);
        assert_eq!(parsed["remaining"], "00:09.6");

        let tiled = "Fra:1 Mem:85M | Time:00:06.2 | Remaining:00:14.0 | Scene | Rendered 3/12 Tiles, Sample 128/256";
        let parsed_t = parse_blender_sample_progress(tiled).expect("should parse tiled sample line");
        assert_eq!(parsed_t["sample"], 128);
        assert_eq!(parsed_t["total_samples"], 256);
        assert!(parsed_t["phase"].as_str().unwrap().contains("Tile 4/12"));
        assert!(parsed_t["percent"].as_u64().unwrap() >= 30 && parsed_t["percent"].as_u64().unwrap() <= 40);
    }
}
