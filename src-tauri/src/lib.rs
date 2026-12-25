pub mod colour_profile;
mod commands;
pub mod comparison;
pub mod completeness;
pub mod domain;
pub mod engine;
pub mod engine_bundle;
mod engine_probe;
mod engine_process;
pub mod execution;
pub mod image_engine;
mod jobs;
pub mod outcome;
pub mod output;
pub mod planner;
pub mod preview;
pub mod probe;
mod process_tree;
pub mod progress;
pub mod size_limit;
mod state;
mod webp_encoder;

#[cfg(any(target_os = "macos", windows, target_os = "linux"))]
use std::path::Path;

#[cfg(any(target_os = "macos", windows, target_os = "linux"))]
use serde::Serialize;
#[cfg(any(target_os = "macos", windows, target_os = "linux"))]
use tauri::Emitter;
use tauri::Manager;

#[cfg(any(target_os = "macos", windows, target_os = "linux"))]
const EXTERNAL_FILES_EVENT: &str = "morflo://external-files";

#[cfg(any(target_os = "macos", windows, target_os = "linux"))]
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ExternalFilesAvailable {
    count: usize,
}

#[cfg(any(target_os = "macos", windows, target_os = "linux"))]
fn receive_external_files(app: &tauri::AppHandle, arguments: Vec<String>, cwd: String) {
    let accepted = app
        .state::<state::AppState>()
        .enqueue_file_arguments(arguments, Path::new(&cwd))
        .unwrap_or(0);

    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        if accepted > 0 {
            let _ = window.emit(
                EXTERNAL_FILES_EVENT,
                ExternalFilesAvailable { count: accepted },
            );
        }
    }
}

/// Hold a normal exit until no encoder runs and no unfinished file is left.
///
/// Ending the process runs no destructors. The job objects would end the
/// encoders even so, but an unfinished file would stay beside the original until
/// the next start. The one task that waits also leaves, within a limit, so the
/// app never lives on without a window.
fn leave_nothing_behind(app: &tauri::AppHandle, api: &tauri::ExitRequestApi, code: Option<i32>) {
    match app.state::<state::AppState>().request_exit() {
        state::Exit::Now => {}
        state::Exit::Hold => api.prevent_exit(),
        state::Exit::AfterWaiting => {
            api.prevent_exit();
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                app.state::<state::AppState>()
                    .wait_to_leave(state::CLOSING_LIMIT)
                    .await;
                app.exit(code.unwrap_or(0));
            });
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(any(target_os = "macos", windows, target_os = "linux"))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, arguments, cwd| {
        receive_external_files(app, arguments, cwd)
    }));

    let app = builder
        .plugin(tauri_plugin_dialog::init())
        .manage(state::AppState::default())
        .invoke_handler(tauri::generate_handler![
            commands::runtime_ready,
            commands::startup_report,
            commands::pending_files,
            commands::get_capabilities,
            commands::refresh_capabilities,
            commands::select_engine_directory,
            commands::inspect_files,
            commands::retry_inspection,
            commands::start_job,
            commands::cancel_job,
            commands::job_endings,
            commands::reveal_output,
            commands::open_maker_page,
            commands::forget_source,
            commands::clear_session,
            commands::image_thumbnail,
            commands::poster_frame,
            commands::video_storyboard,
            commands::preview_clip,
            commands::output_preview,
            commands::preview_outcome,
            commands::cancel_outcome_preview,
        ])
        .build(tauri::generate_context!());
    match app {
        Ok(app) => app.run(|app, event| {
            if let tauri::RunEvent::ExitRequested { api, code, .. } = event {
                leave_nothing_behind(app, &api, code);
            }
        }),
        Err(error) => eprintln!("Morflo failed to start: {error}"),
    }
}
