use log::{debug, warn};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

pub const OPENUI_OVERLAY_LABEL: &str = "openui_overlay";
const OPENUI_OVERLAY_WIDTH: f64 = 740.0;
const OPENUI_OVERLAY_HEIGHT: f64 = 620.0;

#[derive(Clone, Serialize)]
struct OpenUiTranscriptPayload {
    transcript: String,
}

#[derive(Clone, Serialize)]
struct OpenUiRecordingStatePayload {
    recording: bool,
}

/// Builds the floating interactive OpenUI Voice Canvas window (hidden by default).
/// Works across Windows 10 (WebView2), macOS, and Linux.
fn build_openui_window(app_handle: &AppHandle) -> Result<WebviewWindow, String> {
    if let Some(existing) = app_handle.get_webview_window(OPENUI_OVERLAY_LABEL) {
        return Ok(existing);
    }

    let mut builder = WebviewWindowBuilder::new(
        app_handle,
        OPENUI_OVERLAY_LABEL,
        WebviewUrl::App("src/openui-overlay/index.html".into()),
    )
    .title("Handy OpenUI Voice Canvas")
    .inner_size(OPENUI_OVERLAY_WIDTH, OPENUI_OVERLAY_HEIGHT)
    .min_inner_size(460.0, 380.0)
    .resizable(true)
    .decorations(false)
    .transparent(true)
    .shadow(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .center()
    .visible(false);

    if let Some(data_dir) = crate::portable::data_dir() {
        builder = builder.data_directory(data_dir.join("webview"));
    }

    let window = builder
        .build()
        .map_err(|e| format!("Failed to create OpenUI overlay window: {e}"))?;

    // Keep the overlay warm when closed so the next hotkey opens instantaneously.
    let window_for_close = window.clone();
    window.on_window_event(move |event| {
        if let tauri::WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            let _ = window_for_close.hide();
        }
    });

    debug!("OpenUI Voice Canvas overlay window created (hidden)");
    Ok(window)
}

/// Creates the floating OpenUI overlay window at startup (hidden until summoned).
pub fn create_openui_overlay(app_handle: &AppHandle) {
    if let Err(err) = build_openui_window(app_handle) {
        warn!("Could not pre-create OpenUI overlay window: {}", err);
    }
}

/// Shows and focuses the floating OpenUI Voice Canvas window.
pub fn show_openui_overlay(app_handle: &AppHandle) -> Result<(), String> {
    let window = build_openui_window(app_handle)?;
    window
        .show()
        .map_err(|e| format!("Failed to show OpenUI overlay: {e}"))?;
    let _ = window.unminimize();
    let _ = window.set_focus();
    Ok(())
}

/// Hides the floating OpenUI Voice Canvas window so the previous OS app regains focus.
pub fn hide_openui_overlay(app_handle: &AppHandle) -> Result<(), String> {
    if let Some(window) = app_handle.get_webview_window(OPENUI_OVERLAY_LABEL) {
        window
            .hide()
            .map_err(|e| format!("Failed to hide OpenUI overlay: {e}"))?;
    }
    Ok(())
}

/// Toggles visibility of the floating OpenUI Voice Canvas window.
/// Returns `true` if the window is now visible.
pub fn toggle_openui_overlay(app_handle: &AppHandle) -> Result<bool, String> {
    if let Some(window) = app_handle.get_webview_window(OPENUI_OVERLAY_LABEL) {
        if window.is_visible().unwrap_or(false) {
            hide_openui_overlay(app_handle)?;
            return Ok(false);
        }
    }
    show_openui_overlay(app_handle)?;
    Ok(true)
}

/// Reveals the floating OpenUI Voice Canvas and streams a finished STT transcript to it.
pub fn emit_openui_transcript(app_handle: &AppHandle, transcript: String) -> Result<(), String> {
    show_openui_overlay(app_handle)?;
    app_handle
        .emit_to(
            OPENUI_OVERLAY_LABEL,
            "openui-transcript",
            OpenUiTranscriptPayload { transcript },
        )
        .map_err(|e| format!("Failed to emit OpenUI transcript event: {e}"))
}

/// Notifies the floating OpenUI Voice Canvas when local voice capture starts or stops.
pub fn emit_openui_recording_state(app_handle: &AppHandle, recording: bool) {
    if app_handle.get_webview_window(OPENUI_OVERLAY_LABEL).is_some() {
        let _ = app_handle.emit_to(
            OPENUI_OVERLAY_LABEL,
            "openui-recording-state",
            OpenUiRecordingStatePayload { recording },
        );
    }
}
