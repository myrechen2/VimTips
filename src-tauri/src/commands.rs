//! 前端调用的 Tauri command。

use crate::hotkey::{self, HotkeyCheck, HotkeyError, HotkeyStatus};
use crate::settings::{self, Settings};
use crate::state::AppState;
use crate::{i18n, tray, window};
use serde::Serialize;
use std::sync::atomic::Ordering;
use tauri::{AppHandle, Emitter, Manager, Runtime, State};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_opener::OpenerExt;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Bootstrap {
    pub settings: Settings,
    /// 实际使用的语言（已解析「跟随系统」）
    pub locale: String,
    /// `windows` | `macos` | `linux`
    pub platform: String,
    pub hotkey: HotkeyStatus,
    pub pinned: bool,
    pub first_run: bool,
    pub autostart: bool,
    pub data_dir: String,
    pub version: String,
}

#[tauri::command]
pub fn get_settings<R: Runtime>(app: AppHandle<R>, state: State<'_, AppState>) -> Bootstrap {
    Bootstrap {
        settings: state.settings.lock().unwrap().clone(),
        locale: state.locale.lock().unwrap().clone(),
        platform: std::env::consts::OS.to_string(),
        hotkey: state.hotkey.lock().unwrap().clone(),
        pinned: state.pinned.load(Ordering::SeqCst),
        first_run: state.first_run.load(Ordering::SeqCst),
        autostart: app.autolaunch().is_enabled().unwrap_or(false),
        data_dir: state.data_dir.to_string_lossy().into_owned(),
        version: app.package_info().version.to_string(),
    }
}

/// 保存前端可改的设置项。快捷键和语言有各自的 command，这里不覆盖它们。
#[tauri::command]
pub fn save_settings(state: State<'_, AppState>, settings: Settings) -> Settings {
    let mut s = state.settings.lock().unwrap();
    let hotkey = s.hotkey.clone();
    let language = s.language.clone();
    let last_popup = s.last_popup.clone();
    let pinned_bounds = s.pinned_bounds.clone();
    *s = settings;
    s.hotkey = hotkey;
    s.language = language;
    s.last_popup = last_popup;
    s.pinned_bounds = pinned_bounds;
    s.sanitize();
    let out = s.clone();
    drop(s);
    state.save_settings();
    out
}

/// 首次启动的提示看过后调用，之后不再弹出。
#[tauri::command]
pub fn finish_first_run(state: State<'_, AppState>) {
    state.first_run.store(false, Ordering::SeqCst);
    state.save_settings();
}

/// 设置新的全局快捷键；`accelerator` 为空表示恢复平台默认。
#[tauri::command]
pub fn set_hotkey<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, AppState>,
    accelerator: Option<String>,
) -> Result<HotkeyStatus, HotkeyError> {
    let target = accelerator
        .clone()
        .filter(|a| !a.trim().is_empty())
        .unwrap_or_else(|| hotkey::DEFAULT.to_string());
    let status = hotkey::change(&app, &target)?;
    {
        let mut s = state.settings.lock().unwrap();
        s.hotkey = accelerator.filter(|a| !a.trim().is_empty());
    }
    state.save_settings();
    tray::refresh(&app);
    Ok(status)
}

#[tauri::command]
pub fn check_hotkey<R: Runtime>(app: AppHandle<R>, state: State<'_, AppState>, accelerator: String) -> HotkeyCheck {
    let locale = state.locale.lock().unwrap().clone();
    hotkey::check(&app, &accelerator, &locale)
}

/// 开始 10 秒实测：期间按下当前快捷键会收到 `hotkey-test-hit` 事件。
#[tauri::command]
pub fn test_hotkey<R: Runtime>(app: AppHandle<R>) -> u64 {
    hotkey::start_test(&app);
    hotkey::TEST_WINDOW.as_secs()
}

#[tauri::command]
pub fn get_hotkey_status(state: State<'_, AppState>) -> HotkeyStatus {
    state.hotkey.lock().unwrap().clone()
}

#[tauri::command]
pub fn set_pinned<R: Runtime>(app: AppHandle<R>, pinned: bool) {
    window::set_pinned(&app, pinned);
}

#[tauri::command]
pub fn set_compact<R: Runtime>(app: AppHandle<R>, compact: bool) {
    window::set_compact(&app, compact);
}

/// 收起状态下按内容调整窗口高度；`height` 为空表示恢复正常高度。
#[tauri::command]
pub fn fit_height<R: Runtime>(app: AppHandle<R>, height: Option<f64>) {
    window::fit_height(&app, height);
}

#[tauri::command]
pub fn restore_previous_focus<R: Runtime>(app: AppHandle<R>) {
    window::restore_previous_focus(&app);
}

#[tauri::command]
pub fn hide_panel<R: Runtime>(app: AppHandle<R>) {
    window::hide(&app, true);
}

pub fn apply_language<R: Runtime>(app: &AppHandle<R>, locale: &str) {
    if !i18n::SUPPORTED.contains(&locale) {
        return;
    }
    let state = app.state::<AppState>();
    *state.locale.lock().unwrap() = locale.to_string();
    state.settings.lock().unwrap().language = Some(locale.to_string());
    state.save_settings();
    tray::refresh(app);
    let _ = app.emit_to(window::LABEL, "language-changed", locale);
}

#[tauri::command]
pub fn set_language<R: Runtime>(app: AppHandle<R>, locale: String) {
    apply_language(&app, &locale);
}

#[tauri::command]
pub fn set_autostart<R: Runtime>(app: AppHandle<R>, state: State<'_, AppState>, enabled: bool) -> Result<bool, String> {
    let al = app.autolaunch();
    let r = if enabled { al.enable() } else { al.disable() };
    r.map_err(|e| e.to_string())?;
    state.settings.lock().unwrap().autostart_asked = true;
    state.save_settings();
    tray::refresh(&app);
    Ok(al.is_enabled().unwrap_or(enabled))
}

/// 读取收藏 / 最近使用。
#[tauri::command]
pub fn load_data(state: State<'_, AppState>, name: String) -> Option<serde_json::Value> {
    let file = settings::allowed_data_file(&name)?;
    settings::read_json(&state.data_dir, file)
}

#[tauri::command]
pub fn save_data(state: State<'_, AppState>, name: String, value: serde_json::Value) -> Result<(), String> {
    let file = settings::allowed_data_file(&name).ok_or("unknown data file")?;
    settings::write_json(&state.data_dir, file, &value)
}

fn user_entries_path(state: &AppState) -> std::path::PathBuf {
    state.data_dir.join(settings::USER_ENTRIES_FILE)
}

/// 用系统默认程序打开自定义条目文件；不存在时先写入模板。
#[tauri::command]
pub fn open_user_entries_file<R: Runtime>(app: AppHandle<R>, state: State<'_, AppState>) -> Result<String, String> {
    let path = user_entries_path(&state);
    if !path.exists() {
        std::fs::create_dir_all(&state.data_dir).map_err(|e| e.to_string())?;
        std::fs::write(&path, settings::USER_ENTRIES_TEMPLATE).map_err(|e| e.to_string())?;
    }
    let p = path.to_string_lossy().into_owned();
    app.opener()
        .open_path(p.clone(), None::<&str>)
        .map_err(|e| e.to_string())?;
    Ok(p)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UserEntriesFile {
    pub path: String,
    /// 文件不存在时为 None
    pub content: Option<String>,
}

/// 读取自定义条目文件原文；解析与校验在前端完成（这样能给出行号）。
#[tauri::command]
pub fn load_user_entries(state: State<'_, AppState>) -> UserEntriesFile {
    let path = user_entries_path(&state);
    UserEntriesFile {
        path: path.to_string_lossy().into_owned(),
        content: std::fs::read_to_string(&path).ok(),
    }
}

#[tauri::command]
pub fn quit_app<R: Runtime>(app: AppHandle<R>) {
    window::persist_bounds(&app);
    app.exit(0);
}
