use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use chrono::Utc;
use serde::Serialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, State};
use uuid::Uuid;

use crate::blender_manager;
use crate::domain::{
    AppSettings, BlenderInfo, CustomPartPack, DiscoveredStudioPaths, ExtractedModel,
    LightingEnvironmentItem, RealismSettings, RenderHistoryItem, RenderJob, RenderJobStatus,
    RenderQueueState, Stage, StagePreset,
};
use crate::file_watcher::ModelFileWatcher;
use crate::io_archive;
use crate::ldr_geometry;
use crate::part_library;
use crate::queue_store;
use crate::worker_bridge::{preview_protocol_url, GpuSlotOwner, WorkerBridge};

pub struct AppState {
    pub settings: Mutex<AppSettings>,
    pub discovered: Mutex<DiscoveredStudioPaths>,
    pub blender: Mutex<Option<BlenderInfo>>,
    pub manifest_path: Mutex<Option<PathBuf>>,
    pub open_model: Mutex<Option<ExtractedModel>>,
    pub queue: Mutex<RenderQueueState>,
    pub presets: Mutex<Vec<StagePreset>>,
    pub history: Mutex<Vec<RenderHistoryItem>>,
    pub worker: Mutex<WorkerBridge>,
    pub watcher: Mutex<ModelFileWatcher>,
    pub preview_files: Arc<Mutex<HashMap<String, PathBuf>>>,
}

impl AppState {
    pub fn new() -> Self {
        let settings = queue_store::load_settings();
        let discovered = part_library::discover_studio_paths(&settings);
        let blender = blender_manager::detect_blender(&settings);
        let manifest_path = part_library::write_part_library_manifest(&settings, &discovered)
            .ok()
            .map(|(p, _)| p);
        let queue = queue_store::load_queue();
        let presets = queue_store::load_presets();
        let preview_files = Arc::new(Mutex::new(HashMap::new()));
        let worker = WorkerBridge::new(Arc::clone(&preview_files));

        Self {
            settings: Mutex::new(settings),
            discovered: Mutex::new(discovered),
            blender: Mutex::new(blender),
            manifest_path: Mutex::new(manifest_path),
            open_model: Mutex::new(None),
            queue: Mutex::new(queue),
            presets: Mutex::new(presets),
            history: Mutex::new(Vec::new()),
            worker: Mutex::new(worker),
            watcher: Mutex::new(ModelFileWatcher::default()),
            preview_files,
        }
    }

    pub fn resolve_worker_cli(&self, app: &AppHandle) -> Result<PathBuf, String> {
        // 1. Bundled resource path (production builds)
        if let Ok(res_dir) = app.path().resource_dir() {
            let bundled = res_dir.join("studiobooth_worker").join("cli.py");
            if bundled.is_file() {
                return Ok(bundled);
            }
            let alt = res_dir.join("_up_/worker/studiobooth_worker/cli.py");
            if alt.is_file() {
                return Ok(alt);
            }
        }
        // 2. Development workspace path
        let dev = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap_or(Path::new("."))
            .join("worker/studiobooth_worker/cli.py");
        if dev.is_file() {
            return Ok(dev);
        }
        Err("Could not locate studiobooth_worker/cli.py".into())
    }

    pub fn library_payload(&self) -> Value {
        let discovered = self.discovered.lock().unwrap().clone();
        let manifest = self
            .manifest_path
            .lock()
            .unwrap()
            .as_ref()
            .map(|p| p.to_string_lossy().to_string());

        let mut ldconfig_paths: Vec<String> = Vec::new();
        for root in [&discovered.studio_ldraw_dir, &discovered.standalone_ldraw_dir] {
            if let Some(r) = root {
                let p = PathBuf::from(r).join("LDConfig.ldr");
                if p.is_file() {
                    ldconfig_paths.push(p.to_string_lossy().to_string());
                }
            }
        }

        json!({
            "manifest_path": manifest,
            "ldconfig_paths": ldconfig_paths,
            "studio_color_definition": discovered.studio_color_definition,
        })
    }

    pub fn rebuild_manifest(&self) -> Result<usize, String> {
        let settings = self.settings.lock().unwrap().clone();
        let discovered = part_library::discover_studio_paths(&settings);
        let (path, count) = part_library::write_part_library_manifest(&settings, &discovered)?;
        *self.discovered.lock().unwrap() = discovered;
        *self.manifest_path.lock().unwrap() = Some(path);
        Ok(count)
    }
}

#[derive(Serialize)]
pub struct BootstrapState {
    pub settings: AppSettings,
    pub discovered: DiscoveredStudioPaths,
    pub blender: Option<BlenderInfo>,
    pub lighting_environments: Vec<LightingEnvironmentItem>,
    pub queue: RenderQueueState,
    pub presets: Vec<StagePreset>,
    pub history: Vec<RenderHistoryItem>,
    pub default_stage: Stage,
}

#[tauri::command]
pub fn get_bootstrap_state(state: State<'_, AppState>) -> Result<BootstrapState, String> {
    let settings = state.settings.lock().unwrap().clone();
    let discovered = state.discovered.lock().unwrap().clone();
    let blender = state.blender.lock().unwrap().clone();
    let mut lighting_environments = part_library::builtin_lighting_environments();
    lighting_environments.extend(discovered.studio_hdris.clone());
    let queue = state.queue.lock().unwrap().clone();
    let presets = state.presets.lock().unwrap().clone();
    let history = state.history.lock().unwrap().clone();
    let mut default_stage = Stage::default();
    default_stage.output.output_dir = settings.default_output_dir.clone();

    Ok(BootstrapState {
        settings,
        discovered,
        blender,
        lighting_environments,
        queue,
        presets,
        history,
        default_stage,
    })
}

#[tauri::command]
pub async fn probe_compute_devices(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Value, String> {
    let blender = state
        .blender
        .lock()
        .unwrap()
        .clone()
        .ok_or_else(|| "Blender is not configured yet".to_string())?;
    let cli = state.resolve_worker_cli(&app)?;

    let rx = {
        let mut worker = state.worker.lock().unwrap();
        worker.ensure_started(Path::new(&blender.path), &cli, app.clone())?;
        worker.send_command_with_reply("probe_devices", json!({}))?
    };

    rx.await.map_err(|_| "Worker closed".to_string())?
}

#[tauri::command]
pub async fn open_model(
    path: String,
    realism: Value,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Value, String> {
    let blender = state
        .blender
        .lock()
        .unwrap()
        .clone()
        .ok_or_else(|| "Blender not found. Install Blender or download it in Setup.".to_string())?;
    let cli = state.resolve_worker_cli(&app)?;

    let src_path = PathBuf::from(&path);
    let extracted = io_archive::prepare_model(&src_path).map_err(|e| e.to_string())?;

    // Register thumbnail in preview:// map for immediate display while geometry builds
    let thumb_url = extracted.thumbnail_path.as_ref().map(|tp| {
        let key = format!("thumb_{}", Uuid::new_v4());
        state
            .preview_files
            .lock()
            .unwrap()
            .insert(key.clone(), PathBuf::from(tp));
        format!("{}", preview_protocol_url(&key))
    });

    // Clean up previous temp extraction dir & switch file watcher
    if let Some(prev) = state.open_model.lock().unwrap().replace(extracted.clone()) {
        if let Some(old_tmp) = prev.temp_dir {
            let _ = std::fs::remove_dir_all(old_tmp);
        }
    }
    state.watcher.lock().unwrap().watch(app.clone(), src_path);

    let settings = state.settings.lock().unwrap().clone();
    let discovered = state.discovered.lock().unwrap().clone();
    let lib_payload = state.library_payload();

    let realism_parsed: RealismSettings =
        serde_json::from_value(realism.clone()).unwrap_or_default();
    let built_scene = ldr_geometry::build_sbscene_with_ldr_tools(
        &extracted,
        &settings,
        &discovered,
        &realism_parsed,
    )
    .ok();

    let sbscene_path = built_scene
        .as_ref()
        .map(|b| b.sbscene_path.to_string_lossy().to_string());

    let wireframe_url = built_scene.as_ref().map(|b| {
        let key = format!("wf_{}", Uuid::new_v4());
        state
            .preview_files
            .lock()
            .unwrap()
            .insert(key.clone(), b.wireframe_path.clone());
        format!("{}", preview_protocol_url(&key))
    });

    let rx = {
        let mut worker = state.worker.lock().unwrap();
        worker.ensure_started(Path::new(&blender.path), &cli, app.clone())?;
        worker.send_command_with_reply(
            "load_model",
            json!({
                "model_path": extracted.ldr_entry_path,
                "sbscene_path": sbscene_path,
                "library": lib_payload,
                "realism": realism,
                "compute_backend": settings.compute_backend,
                "denoiser": settings.denoiser,
            }),
        )?
    };

    let worker_res = rx.await.map_err(|_| "Worker exited during model load".to_string())??;

    Ok(json!({
        "extracted": extracted,
        "thumbnail_url": thumb_url,
        "wireframe_url": wireframe_url,
        "worker": worker_res,
    }))
}

#[tauri::command]
pub fn update_stage_preview(
    stage: Stage,
    viewport_width: u32,
    viewport_height: u32,
    interactive: bool,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let mut worker = state.worker.lock().unwrap();
    if worker.gpu_owner == GpuSlotOwner::Queue {
        // ADR-0005: exclusive GPU slot belongs to active Render Queue
        return Ok(());
    }
    let blender = state
        .blender
        .lock()
        .unwrap()
        .clone()
        .ok_or_else(|| "Blender not configured".to_string())?;
    let cli = state.resolve_worker_cli(&app)?;
    worker.ensure_started(Path::new(&blender.path), &cli, app)?;
    worker.send_fire_and_forget(
        "render_preview",
        json!({
            "stage": stage,
            "viewport_width": viewport_width,
            "viewport_height": viewport_height,
            "interactive": interactive,
        }),
    )
}

#[tauri::command]
pub async fn raycast_focus(
    u: f64,
    v: f64,
    state: State<'_, AppState>,
) -> Result<Value, String> {
    let rx = {
        let mut worker = state.worker.lock().unwrap();
        if worker.gpu_owner == GpuSlotOwner::Queue {
            return Err("Pause the Render Queue to use click-to-focus".into());
        }
        worker.send_command_with_reply("raycast_focus", json!({ "u": u, "v": v }))?
    };
    rx.await.map_err(|_| "Worker closed".to_string())?
}

#[tauri::command]
pub fn enqueue_render(
    stage: Stage,
    state: State<'_, AppState>,
    app: AppHandle,
) -> Result<RenderJob, String> {
    let open = state
        .open_model
        .lock()
        .unwrap()
        .clone()
        .ok_or_else(|| "Open a Model before queueing a Render".to_string())?;

    let mut q = state.queue.lock().unwrap();
    let reserved: Vec<String> = q.jobs.iter().map(|j| j.output_path.clone()).collect();
    let out_dir = PathBuf::from(&stage.output.output_dir);
    let _ = std::fs::create_dir_all(&out_dir);
    let out_path = queue_store::allocate_non_overwriting_path(
        &out_dir,
        &open.model_name,
        &stage.output.format,
        &reserved,
    );

    let job = RenderJob {
        id: Uuid::new_v4().to_string(),
        model_path: open.source_path,
        model_name: open.model_name,
        stage,
        output_path: out_path.to_string_lossy().to_string(),
        status: RenderJobStatus::Pending,
        created_at: Utc::now().to_rfc3339(),
        completed_at: None,
        outputs: Vec::new(),
        elapsed_seconds: None,
        error: None,
    };
    q.jobs.push(job.clone());
    queue_store::save_queue(&q)?;
    let _ = app.emit("queue_updated", q.clone());
    Ok(job)
}

#[tauri::command]
pub async fn start_queue(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    {
        let mut q = state.queue.lock().unwrap();
        q.paused = false;
        if q.active_job_id.is_some() {
            return Ok(());
        }
        queue_store::save_queue(&q)?;
        let _ = app.emit("queue_updated", q.clone());
    }

    loop {
        let next_job = {
            let mut q = state.queue.lock().unwrap();
            if q.paused {
                q.active_job_id = None;
                let _ = queue_store::save_queue(&q);
                let _ = app.emit("queue_updated", q.clone());
                break;
            }
            match queue_store::next_pending_job(&q) {
                Some(job) => {
                    q.active_job_id = Some(job.id.clone());
                    if let Some(slot) = q.jobs.iter_mut().find(|j| j.id == job.id) {
                        slot.status = RenderJobStatus::Running;
                    }
                    let _ = queue_store::save_queue(&q);
                    let _ = app.emit("queue_updated", q.clone());
                    job
                }
                None => {
                    q.active_job_id = None;
                    let _ = queue_store::save_queue(&q);
                    let _ = app.emit("queue_updated", q.clone());
                    break;
                }
            }
        };

        // Acquire exclusive GPU slot (ADR-0005)
        let blender = state
            .blender
            .lock()
            .unwrap()
            .clone()
            .ok_or_else(|| "Blender not configured".to_string())?;
        let cli = state.resolve_worker_cli(&app)?;
        let extracted = io_archive::prepare_model(Path::new(&next_job.model_path))
            .map_err(|e| e.to_string())?;
        let settings = state.settings.lock().unwrap().clone();
        let discovered = state.discovered.lock().unwrap().clone();
        let lib_payload = state.library_payload();
        let sbscene_path = ldr_geometry::build_sbscene_with_ldr_tools(
            &extracted,
            &settings,
            &discovered,
            &next_job.stage.realism,
        )
        .ok()
        .map(|b| b.sbscene_path.to_string_lossy().to_string());

        let rx = {
            let mut worker = state.worker.lock().unwrap();
            worker.gpu_owner = GpuSlotOwner::Queue;
            worker.ensure_started(Path::new(&blender.path), &cli, app.clone())?;
            worker.send_command_with_reply(
                "render_final",
                json!({
                    "model_path": extracted.ldr_entry_path,
                    "sbscene_path": sbscene_path,
                    "library": lib_payload,
                    "stage": next_job.stage,
                    "output_path": next_job.output_path,
                    "compute_backend": settings.compute_backend,
                    "denoiser": settings.denoiser,
                }),
            )?
        };

        let result = rx.await.map_err(|_| "Render cancelled".to_string());
        if let Some(tmp) = extracted.temp_dir {
            let _ = std::fs::remove_dir_all(tmp);
        }

        // Release GPU slot if paused or failed, update job status & session history
        let mut q = state.queue.lock().unwrap();
        match result {
            Ok(Ok(val)) => {
                let outputs: Vec<String> = val
                    .get("outputs")
                    .and_then(|v| v.as_array())
                    .map(|arr| {
                        arr.iter()
                            .filter_map(|x| x.as_str().map(|s| s.to_string()))
                            .collect()
                    })
                    .unwrap_or_else(|| vec![next_job.output_path.clone()]);
                let elapsed = val
                    .get("elapsed_seconds")
                    .and_then(|v| v.as_f64())
                    .unwrap_or(0.0);

                if let Some(slot) = q.jobs.iter_mut().find(|j| j.id == next_job.id) {
                    slot.status = RenderJobStatus::Completed;
                    slot.completed_at = Some(Utc::now().to_rfc3339());
                    slot.outputs = outputs.clone();
                    slot.elapsed_seconds = Some(elapsed);
                }

                // Pick a browser-displayable preview image (beauty PNG layer if EXR, else primary output)
                let preview_src = outputs
                    .iter()
                    .find(|p| p.ends_with(".png") || p.ends_with(".jpg"))
                    .cloned()
                    .unwrap_or_else(|| next_job.output_path.clone());
                let hist_key = format!("hist_{}", Uuid::new_v4());
                state
                    .preview_files
                    .lock()
                    .unwrap()
                    .insert(hist_key.clone(), PathBuf::from(&preview_src));

                let hist_item = RenderHistoryItem {
                    id: next_job.id.clone(),
                    model_name: next_job.model_name.clone(),
                    output_path: next_job.output_path.clone(),
                    preview_image_path: format!("preview://localhost/{}", hist_key),
                    format: next_job.stage.output.format.clone(),
                    width: next_job.stage.output.width,
                    height: next_job.stage.output.height,
                    samples: next_job.stage.output.samples,
                    elapsed_seconds: elapsed,
                    created_at: Utc::now().to_rfc3339(),
                };
                let mut hist = state.history.lock().unwrap();
                hist.insert(0, hist_item);
                let _ = app.emit("history_updated", hist.clone());
            }
            Ok(Err(err_msg)) | Err(err_msg) => {
                let was_cancel = err_msg.to_lowercase().contains("cancel");
                if let Some(slot) = q.jobs.iter_mut().find(|j| j.id == next_job.id) {
                    slot.status = if was_cancel {
                        RenderJobStatus::Cancelled
                    } else {
                        RenderJobStatus::Failed
                    };
                    slot.error = Some(err_msg.clone());
                }
                if was_cancel {
                    q.paused = true;
                } else {
                    let _ = app.emit("worker_error", json!({ "message": err_msg }));
                }
                let _ = app.emit(
                    "worker_progress",
                    json!({ "phase": if was_cancel { "Cancelled" } else { "Failed" }, "percent": 100 }),
                );
            }
        }
        q.active_job_id = None;
        let _ = queue_store::save_queue(&q);
        let _ = app.emit("queue_updated", q.clone());
    }

    state.worker.lock().unwrap().gpu_owner = GpuSlotOwner::Preview;
    Ok(())
}

#[tauri::command]
pub fn pause_queue(state: State<'_, AppState>, app: AppHandle) -> Result<(), String> {
    let mut q = state.queue.lock().unwrap();
    q.paused = true;
    queue_store::save_queue(&q)?;
    let _ = app.emit("queue_updated", q.clone());
    Ok(())
}

#[tauri::command]
pub fn cancel_active_render(state: State<'_, AppState>, app: AppHandle) -> Result<(), String> {
    {
        let mut q = state.queue.lock().unwrap();
        q.paused = true;
        if let Some(active_id) = q.active_job_id.take() {
            if let Some(slot) = q.jobs.iter_mut().find(|j| j.id == active_id) {
                slot.status = RenderJobStatus::Cancelled;
            }
        }
        let _ = queue_store::save_queue(&q);
        let _ = app.emit("queue_updated", q.clone());
    }
    let mut worker = state.worker.lock().unwrap();
    worker.kill_immediately();
    worker.gpu_owner = GpuSlotOwner::Preview;
    let _ = app.emit("worker_progress", json!({ "phase": "Cancelled", "percent": 100 }));
    Ok(())
}

#[tauri::command]
pub fn remove_queue_job(
    job_id: String,
    state: State<'_, AppState>,
    app: AppHandle,
) -> Result<(), String> {
    let mut q = state.queue.lock().unwrap();
    q.jobs.retain(|j| j.id != job_id || j.status == RenderJobStatus::Running);
    queue_store::save_queue(&q)?;
    let _ = app.emit("queue_updated", q.clone());
    Ok(())
}

#[tauri::command]
pub fn clear_completed_jobs(state: State<'_, AppState>, app: AppHandle) -> Result<(), String> {
    let mut q = state.queue.lock().unwrap();
    q.jobs
        .retain(|j| matches!(j.status, RenderJobStatus::Pending | RenderJobStatus::Running));
    queue_store::save_queue(&q)?;
    let _ = app.emit("queue_updated", q.clone());
    Ok(())
}

#[tauri::command]
pub fn save_stage_preset(
    name: String,
    stage: Stage,
    state: State<'_, AppState>,
) -> Result<Vec<StagePreset>, String> {
    let mut presets = state.presets.lock().unwrap();
    presets.push(StagePreset {
        id: Uuid::new_v4().to_string(),
        name,
        lighting: stage.lighting,
        background: stage.background,
        realism: stage.realism,
        output: stage.output,
    });
    queue_store::save_presets(&presets)?;
    Ok(presets.clone())
}

#[tauri::command]
pub fn delete_stage_preset(
    preset_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<StagePreset>, String> {
    let mut presets = state.presets.lock().unwrap();
    presets.retain(|p| p.id != preset_id);
    queue_store::save_presets(&presets)?;
    Ok(presets.clone())
}

#[tauri::command]
pub fn import_custom_pack_zip(
    zip_path: String,
    state: State<'_, AppState>,
) -> Result<CustomPartPack, String> {
    let pack = part_library::import_custom_pack_zip(Path::new(&zip_path))?;
    {
        let mut settings = state.settings.lock().unwrap();
        settings.custom_part_packs.push(pack.clone());
        queue_store::save_settings(&settings)?;
    }
    let _ = state.rebuild_manifest()?;
    Ok(pack)
}

#[tauri::command]
pub fn link_custom_pack_folder(
    folder_path: String,
    state: State<'_, AppState>,
) -> Result<CustomPartPack, String> {
    let pack = part_library::link_custom_pack_folder(Path::new(&folder_path))?;
    {
        let mut settings = state.settings.lock().unwrap();
        settings.custom_part_packs.push(pack.clone());
        queue_store::save_settings(&settings)?;
    }
    let _ = state.rebuild_manifest()?;
    Ok(pack)
}

#[tauri::command]
pub fn remove_custom_pack(
    pack_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<CustomPartPack>, String> {
    let removed = {
        let mut settings = state.settings.lock().unwrap();
        let pos = settings.custom_part_packs.iter().position(|p| p.id == pack_id);
        let r = pos.map(|i| settings.custom_part_packs.remove(i));
        queue_store::save_settings(&settings)?;
        (r, settings.custom_part_packs.clone())
    };
    if let Some(pack) = removed.0 {
        if pack.managed {
            let managed_parent = part_library::app_data_dir()
                .join("CustomPartPacks")
                .join(&pack.id);
            let _ = std::fs::remove_dir_all(managed_parent);
        }
    }
    let _ = state.rebuild_manifest()?;
    Ok(removed.1)
}

#[tauri::command]
pub fn update_settings(
    new_settings: AppSettings,
    state: State<'_, AppState>,
) -> Result<Value, String> {
    let blender = blender_manager::detect_blender(&new_settings);
    {
        let mut s = state.settings.lock().unwrap();
        *s = new_settings.clone();
        queue_store::save_settings(&s)?;
    }
    *state.blender.lock().unwrap() = blender.clone();
    let indexed_parts = state.rebuild_manifest()?;
    let discovered = state.discovered.lock().unwrap().clone();
    Ok(json!({
        "blender": blender,
        "discovered": discovered,
        "indexed_parts": indexed_parts,
    }))
}

#[tauri::command]
pub async fn download_managed_blender(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<BlenderInfo, String> {
    let app_clone = app.clone();
    let info = blender_manager::download_managed_blender(move |phase, dl, total| {
        let _ = app_clone.emit(
            "download_progress",
            json!({ "target": "blender", "phase": phase, "downloaded": dl, "total": total }),
        );
    })
    .await?;
    *state.blender.lock().unwrap() = Some(info.clone());
    Ok(info)
}

#[tauri::command]
pub async fn download_ldraw_complete(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let app_clone = app.clone();
    let dir = part_library::download_official_ldraw_library(move |dl, total| {
        let _ = app_clone.emit(
            "download_progress",
            json!({ "target": "ldraw", "phase": "Downloading LDraw complete.zip...", "downloaded": dl, "total": total }),
        );
    })
    .await?;
    {
        let mut settings = state.settings.lock().unwrap();
        settings.standalone_ldraw_dir = Some(dir.clone());
        queue_store::save_settings(&settings)?;
    }
    let _ = state.rebuild_manifest()?;
    Ok(dir)
}
