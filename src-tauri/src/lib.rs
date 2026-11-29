pub mod blender_manager;
pub mod commands;
pub mod domain;
pub mod file_watcher;
pub mod io_archive;
pub mod ldr_geometry;
pub mod part_library;
pub mod queue_store;
pub mod worker_bridge;

use std::fs;
use std::sync::Arc;

use tauri::http::{header::CONTENT_TYPE, Response, StatusCode};
use tauri::Manager;

use commands::AppState;

pub fn run() {
    let app_state = AppState::new();
    let preview_files = Arc::clone(&app_state.preview_files);

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(app_state)
        .register_uri_scheme_protocol("preview", move |_ctx, request| {
            let key = request.uri().path().trim_start_matches('/');
            let maybe_path = preview_files
                .lock()
                .ok()
                .and_then(|m| m.get(key).cloned());

            if let Some(path) = maybe_path {
                if let Ok(bytes) = fs::read(&path) {
                    let mime = match path
                        .extension()
                        .and_then(|e| e.to_str())
                        .unwrap_or("")
                        .to_lowercase()
                        .as_str()
                    {
                        "jpg" | "jpeg" => "image/jpeg",
                        "png" => "image/png",
                        _ => "application/octet-stream",
                    };
                    return Response::builder()
                        .status(StatusCode::OK)
                        .header(CONTENT_TYPE, mime)
                        .header("Cache-Control", "no-store")
                        .header("Access-Control-Allow-Origin", "*")
                        .body(bytes)
                        .unwrap();
                }
            }
            Response::builder()
                .status(StatusCode::NOT_FOUND)
                .body(Vec::new())
                .unwrap()
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_bootstrap_state,
            commands::probe_compute_devices,
            commands::open_model,
            commands::update_stage_preview,
            commands::raycast_focus,
            commands::enqueue_render,
            commands::start_queue,
            commands::pause_queue,
            commands::cancel_active_render,
            commands::remove_queue_job,
            commands::clear_completed_jobs,
            commands::save_stage_preset,
            commands::delete_stage_preset,
            commands::import_custom_pack_zip,
            commands::link_custom_pack_folder,
            commands::remove_custom_pack,
            commands::update_settings,
            commands::download_managed_blender,
            commands::download_ldraw_complete,
        ])
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Destroyed = event {
                let state = window.state::<AppState>();
                state.worker.lock().unwrap().kill_immediately();
                state.watcher.lock().unwrap().clear();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Studio Booth");
}
