use crate::clipboard::{self, PasteOutcome};
use crate::openui_overlay;
use std::time::Duration;
use tauri::AppHandle;

#[tauri::command]
#[specta::specta]
pub fn toggle_openui_overlay(app: AppHandle) -> Result<bool, String> {
    openui_overlay::toggle_openui_overlay(&app)
}

#[tauri::command]
#[specta::specta]
pub fn show_openui_overlay(app: AppHandle) -> Result<(), String> {
    openui_overlay::show_openui_overlay(&app)
}

#[tauri::command]
#[specta::specta]
pub fn hide_openui_overlay(app: AppHandle) -> Result<(), String> {
    openui_overlay::hide_openui_overlay(&app)
}

#[tauri::command]
#[specta::specta]
pub fn send_transcript_to_openui(app: AppHandle, transcript: String) -> Result<(), String> {
    openui_overlay::emit_openui_transcript(&app, transcript)
}

/// Pastes generated OpenUI output back into the user's previously active OS app.
/// Hides the OpenUI overlay first so focus returns to the target application,
/// then delegates to Handy's cross-platform clipboard/paste worker pipeline.
#[tauri::command]
#[specta::specta]
pub async fn paste_openui_text(app: AppHandle, text: String) -> Result<String, String> {
    if text.trim().is_empty() {
        return Err("Cannot paste empty text".to_string());
    }

    let _ = openui_overlay::hide_openui_overlay(&app);

    let app_clone = app.clone();
    let outcome = tauri::async_runtime::spawn_blocking(move || {
        // Give the OS window manager a brief moment to return focus to the active app.
        std::thread::sleep(Duration::from_millis(120));
        clipboard::paste(text, app_clone)
    })
    .await
    .map_err(|e| format!("Paste task failed: {e}"))??;

    match outcome {
        PasteOutcome::Pasted => Ok("pasted".to_string()),
        PasteOutcome::Blocked => Ok("blocked_elevated".to_string()),
    }
}
