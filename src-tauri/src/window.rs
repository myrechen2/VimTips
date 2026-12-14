//! 面板窗口：弹出、隐藏、钉住、定位、焦点归还。
//!
//! 三种状态：隐藏、弹出（临时，失焦即隐藏）、钉住（失焦仍保持在最前）。

use crate::platform;
use crate::settings::Bounds;
use crate::state::AppState;
use serde::Serialize;
use std::sync::atomic::Ordering;
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, PhysicalSize, Runtime,
    WebviewWindow, WindowEvent,
};

pub const LABEL: &str = "main";
pub const COMPACT_WIDTH: f64 = 420.0;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PanelShown {
    pub pinned: bool,
    pub first_run: bool,
}

pub fn panel<R: Runtime>(app: &AppHandle<R>) -> Option<WebviewWindow<R>> {
    app.get_webview_window(LABEL)
}

fn is_pinned<R: Runtime>(app: &AppHandle<R>) -> bool {
    app.state::<AppState>().pinned.load(Ordering::SeqCst)
}

/// 弹出（或聚焦）面板。
pub fn show<R: Runtime>(app: &AppHandle<R>) {
    let Some(w) = panel(app) else { return };
    let state = app.state::<AppState>();
    let visible = w.is_visible().unwrap_or(false);
    let focused = w.is_focused().unwrap_or(false);

    if !visible || !focused {
        // 记录弹出前的前台窗口，供 Esc 归还焦点
        if let Some(token) = platform::capture_foreground(&w) {
            *state.prev_focus.lock().unwrap() = Some(token);
        }
    }
    if !visible && !is_pinned(app) {
        position_popup(app, &w);
    }

    let _ = w.show();
    let _ = w.unminimize();
    let _ = w.set_focus();
    platform::configure_panel(&w);

    let _ = app.emit_to(
        LABEL,
        "panel-shown",
        PanelShown {
            pinned: is_pinned(app),
            first_run: state.first_run.load(Ordering::SeqCst),
        },
    );
}

/// 隐藏面板。`restore_focus` 为 true 时把焦点还给弹出前的窗口
/// （失焦导致的隐藏不归还，因为用户已经点到别处了）。
pub fn hide<R: Runtime>(app: &AppHandle<R>, restore_focus: bool) {
    let Some(w) = panel(app) else { return };
    let state = app.state::<AppState>();
    if !w.is_visible().unwrap_or(false) {
        return;
    }
    if !is_pinned(app) {
        remember_popup_position(app, &w);
    }
    let _ = w.hide();
    let token = state.prev_focus.lock().unwrap().take();
    if restore_focus {
        if let Some(t) = token {
            platform::restore_foreground(t);
        }
    }
    persist_bounds(app);
}

/// 按全局快捷键：隐藏 → 弹出；弹出 → 隐藏；钉住时没焦点 → 获取焦点，有焦点 → 隐藏。
pub fn toggle_from_hotkey<R: Runtime>(app: &AppHandle<R>) {
    let Some(w) = panel(app) else { return };
    let visible = w.is_visible().unwrap_or(false);
    let focused = w.is_focused().unwrap_or(false);
    if !visible {
        show(app);
    } else if !is_pinned(app) || focused {
        hide(app, true);
    } else {
        show(app);
    }
}

/// 钉住状态下按 Esc（搜索框为空）：焦点还给之前的窗口，面板保持显示。
pub fn restore_previous_focus<R: Runtime>(app: &AppHandle<R>) {
    let state = app.state::<AppState>();
    let token = *state.prev_focus.lock().unwrap();
    if let Some(t) = token {
        platform::restore_foreground(t);
    }
}

pub fn set_pinned<R: Runtime>(app: &AppHandle<R>, pinned: bool) {
    let Some(w) = panel(app) else { return };
    let state = app.state::<AppState>();
    let was = state.pinned.swap(pinned, Ordering::SeqCst);
    if was == pinned {
        return;
    }
    if pinned {
        let _ = w.set_resizable(true);
        let (bounds, compact, popup_h) = {
            let s = state.settings.lock().unwrap();
            (s.pinned_bounds.clone(), s.compact, s.popup_height)
        };
        if let Some(b) = bounds {
            let width = if compact { COMPACT_WIDTH } else { b.width };
            let _ = w.set_size(LogicalSize::new(width, b.height));
            let _ = w.set_position(tauri::LogicalPosition::new(b.x, b.y));
        } else if compact {
            let _ = w.set_size(LogicalSize::new(COMPACT_WIDTH, popup_h));
        }
    } else {
        persist_bounds(app);
        let _ = w.set_resizable(false);
        position_popup(app, &w);
    }
    platform::configure_panel(&w);
    let _ = app.emit_to(LABEL, "pinned-changed", pinned);
    crate::tray::refresh(app);
}

pub fn set_compact<R: Runtime>(app: &AppHandle<R>, compact: bool) {
    let state = app.state::<AppState>();
    let (bounds, popup_w, popup_h) = {
        let mut s = state.settings.lock().unwrap();
        s.compact = compact;
        (s.pinned_bounds.clone(), s.popup_width, s.popup_height)
    };
    state.save_settings();
    if !is_pinned(app) {
        return;
    }
    let Some(w) = panel(app) else { return };
    let height = bounds.as_ref().map(|b| b.height).unwrap_or(popup_h);
    let width = if compact {
        COMPACT_WIDTH
    } else {
        bounds.as_ref().map(|b| b.width.max(COMPACT_WIDTH + 1.0)).unwrap_or(popup_w)
    };
    let _ = w.set_size(LogicalSize::new(width, height));
}

/// 弹出位置：鼠标所在显示器，水平居中、距顶部约 20%；或上次位置。
fn position_popup<R: Runtime>(app: &AppHandle<R>, w: &WebviewWindow<R>) {
    let state = app.state::<AppState>();
    let (width, height, mode, last) = {
        let s = state.settings.lock().unwrap();
        (s.popup_width, s.popup_height, s.popup_position.clone(), s.last_popup.clone())
    };

    if mode == "last" {
        if let Some(b) = last {
            let _ = w.set_size(LogicalSize::new(width, height));
            let _ = w.set_position(tauri::LogicalPosition::new(b.x, b.y));
            return;
        }
    }

    let monitor = app
        .cursor_position()
        .ok()
        .and_then(|p| app.monitor_from_point(p.x, p.y).ok().flatten())
        .or_else(|| w.current_monitor().ok().flatten())
        .or_else(|| app.primary_monitor().ok().flatten());

    match monitor {
        Some(m) => {
            let scale = m.scale_factor();
            let size = PhysicalSize::new((width * scale).round() as u32, (height * scale).round() as u32);
            let area = m.work_area();
            let x = area.position.x + (area.size.width as i32 - size.width as i32) / 2;
            let y = area.position.y + (area.size.height as f64 * 0.2) as i32;
            let _ = w.set_size(size);
            let _ = w.set_position(PhysicalPosition::new(x, y.max(area.position.y)));
        }
        None => {
            let _ = w.set_size(LogicalSize::new(width, height));
            let _ = w.center();
        }
    }
}

fn logical_bounds<R: Runtime>(w: &WebviewWindow<R>) -> Option<Bounds> {
    let scale = w.scale_factor().ok()?;
    let pos = w.outer_position().ok()?.to_logical::<f64>(scale);
    let size = w.inner_size().ok()?.to_logical::<f64>(scale);
    Some(Bounds {
        x: pos.x,
        y: pos.y,
        width: size.width,
        height: size.height,
    })
}

fn remember_popup_position<R: Runtime>(app: &AppHandle<R>, w: &WebviewWindow<R>) {
    if let Some(b) = logical_bounds(w) {
        let state = app.state::<AppState>();
        let mut s = state.settings.lock().unwrap();
        if s.last_popup.as_ref() != Some(&b) {
            s.last_popup = Some(b);
            state.bounds_dirty.store(true, Ordering::SeqCst);
        }
    }
}

/// 把还没写盘的位置 / 大小写入 settings.json。
pub fn persist_bounds<R: Runtime>(app: &AppHandle<R>) {
    let state = app.state::<AppState>();
    if state.bounds_dirty.swap(false, Ordering::SeqCst) {
        state.save_settings();
    }
}

/// 窗口事件：失焦隐藏、记录钉住时的位置与大小、拦截关闭。
pub fn on_window_event<R: Runtime>(w: &tauri::Window<R>, event: &WindowEvent) {
    let app = w.app_handle();
    match event {
        WindowEvent::Focused(false) => {
            if is_pinned(app) {
                persist_bounds(app);
            } else if w.is_visible().unwrap_or(false) {
                hide(app, false);
            }
        }
        WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
            if is_pinned(app) {
                if let Some(ww) = panel(app) {
                    if let Some(b) = logical_bounds(&ww) {
                        let state = app.state::<AppState>();
                        let mut s = state.settings.lock().unwrap();
                        // 紧凑模式下只记位置和高度，不覆盖正常宽度
                        let width = if s.compact {
                            s.pinned_bounds.as_ref().map(|p| p.width).unwrap_or(s.popup_width)
                        } else {
                            b.width
                        };
                        s.pinned_bounds = Some(Bounds { width, ..b });
                        state.bounds_dirty.store(true, Ordering::SeqCst);
                    }
                }
            }
        }
        WindowEvent::CloseRequested { api, .. } => {
            // Alt+F4 / ⌘W 只隐藏，不退出；退出走托盘菜单
            api.prevent_close();
            hide(app, true);
        }
        _ => {}
    }
}
