//! 面板窗口：弹出、隐藏、钉住、定位、焦点归还。
//!
//! 三种状态：隐藏、弹出（临时，失焦即隐藏）、钉住（失焦仍保持在最前）。
//!
//! 窗口任何状态下都能拖动（顶部栏）和拖边缘改大小（限制在 settings.rs 的范围内）。
//! 弹出状态改大小记为「面板大小」，钉住状态单独记忆。
//! 列表视图「收起」时，高度由前端按内容决定（`fit_height`），不记入面板大小。

use crate::platform;
use crate::settings::{Bounds, MAX_HEIGHT, MAX_WIDTH, MIN_HEIGHT, MIN_WIDTH};
use crate::state::AppState;
use serde::Serialize;
use std::sync::atomic::Ordering;
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, PhysicalSize, Runtime, Size,
    WebviewWindow, WindowEvent,
};

pub const LABEL: &str = "main";
pub const COMPACT_WIDTH: f64 = 420.0;

/// 用户拖边缘改了弹出状态的面板大小，前端据此更新设置页显示
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PopupSize {
    pub width: f64,
    pub height: f64,
}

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
    // 钉住 / 解除钉住都不移动窗口：用户在哪里切换，窗口就留在哪里。
    // 只有紧凑模式（钉住时宽 420）需要改宽度，改宽度时左上角不动。
    let compact = state.settings.lock().unwrap().compact;
    let cur = logical_bounds(&w);
    if pinned {
        if compact {
            if let Some(b) = &cur {
                resize(app, &w, LogicalSize::new(COMPACT_WIDTH, b.height).into());
            }
        } else {
            apply_constraints(app, &w);
        }
        // 钉住时的位置 / 大小从当前窗口开始记
        if let Some(b) = logical_bounds(&w) {
            let auto = state.auto_height.lock().unwrap().is_some();
            let mut s = state.settings.lock().unwrap();
            let height = if auto { s.pinned_bounds.as_ref().map(|p| p.height).unwrap_or(s.popup_height) } else { b.height };
            let width = if compact { s.pinned_bounds.as_ref().map(|p| p.width).unwrap_or(s.popup_width) } else { b.width };
            s.pinned_bounds = Some(Bounds { width, height, ..b });
            state.bounds_dirty.store(true, Ordering::SeqCst);
        }
    } else {
        if let Some(b) = &cur {
            if compact {
                let popup_w = state.settings.lock().unwrap().popup_width;
                resize(app, &w, LogicalSize::new(popup_w, b.height).into());
            } else {
                apply_constraints(app, &w);
            }
        }
        // 记下当前位置：「弹出位置」为「上次位置」时下次就在这里弹出
        remember_popup_position(app, &w);
        persist_bounds(app);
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
    let height = target_height(app, bounds.as_ref().map(|b| b.height).unwrap_or(popup_h));
    let width = if compact {
        COMPACT_WIDTH
    } else {
        bounds.as_ref().map(|b| b.width.max(MIN_WIDTH)).unwrap_or(popup_w)
    };
    resize(app, &w, LogicalSize::new(width, height).into());
}

/// 收起状态下，前端按内容（搜索框 + 下拉结果 + 底栏）请求的窗口高度；
/// `None` 表示回到正常高度（展开，或打开了详情等其他页面）。
pub fn fit_height<R: Runtime>(app: &AppHandle<R>, height: Option<f64>) {
    let state = app.state::<AppState>();
    let h = height.map(|h| h.clamp(40.0, MAX_HEIGHT).round());
    {
        let mut cur = state.auto_height.lock().unwrap();
        if *cur == h {
            return;
        }
        *cur = h;
    }
    let Some(w) = panel(app) else { return };
    let Some(b) = logical_bounds(&w) else { return };
    let height = h.unwrap_or_else(|| normal_height(app));
    resize(app, &w, LogicalSize::new(b.width, height).into());
}

/// 不收起时的窗口高度：钉住时用钉住记忆的高度，否则用面板大小。
fn normal_height<R: Runtime>(app: &AppHandle<R>) -> f64 {
    let state = app.state::<AppState>();
    let s = state.settings.lock().unwrap();
    match (is_pinned(app), &s.pinned_bounds) {
        (true, Some(b)) => b.height,
        _ => s.popup_height,
    }
}

/// 收起时用前端给的高度，否则用传入的正常高度。
fn target_height<R: Runtime>(app: &AppHandle<R>, normal: f64) -> f64 {
    app.state::<AppState>().auto_height.lock().unwrap().unwrap_or(normal)
}

/// 拖边缘改大小的范围。收起时高度固定为内容高度，只能改宽度。
pub fn apply_constraints<R: Runtime>(app: &AppHandle<R>, w: &WebviewWindow<R>) {
    let state = app.state::<AppState>();
    let compact = is_pinned(app) && state.settings.lock().unwrap().compact;
    let min_w = if compact { COMPACT_WIDTH } else { MIN_WIDTH };
    let (min_h, max_h) = match *state.auto_height.lock().unwrap() {
        Some(h) => (h, h),
        None => (MIN_HEIGHT, MAX_HEIGHT),
    };
    let _ = w.set_min_size(Some(LogicalSize::new(min_w, min_h)));
    let _ = w.set_max_size(Some(LogicalSize::new(MAX_WIDTH, max_h)));
}

/// 改窗口大小：先去掉大小限制（否则从收起切到展开时会被旧限制卡住），改完再按当前状态加回。
///
/// 改完把左上角放回原处：macOS 的 setContentSize 固定的是左下角，
/// 不放回的话高度一变（收起 / 展开、钉住切换）窗口顶部就会上下跳。
fn resize<R: Runtime>(app: &AppHandle<R>, w: &WebviewWindow<R>, size: Size) {
    let pos = w.outer_position().ok();
    let _ = w.set_min_size(None::<Size>);
    let _ = w.set_max_size(None::<Size>);
    let _ = w.set_size(size);
    if let Some(p) = pos {
        let _ = w.set_position(p);
    }
    apply_constraints(app, w);
}

/// 记住的位置是否还在某个显示器上（显示器拔掉后不要弹到屏幕外）。
fn on_screen<R: Runtime>(app: &AppHandle<R>, b: &Bounds) -> bool {
    let Ok(monitors) = app.available_monitors() else { return true };
    if monitors.is_empty() {
        return true;
    }
    monitors.iter().any(|m| {
        let scale = m.scale_factor();
        let pos = m.position().to_logical::<f64>(scale);
        let size = m.size().to_logical::<f64>(scale);
        // 顶部栏至少有一块露在这个显示器里，才能拖得回来
        b.x + 80.0 > pos.x && b.x + 80.0 < pos.x + size.width && b.y >= pos.y - 4.0 && b.y + 20.0 < pos.y + size.height
    })
}

/// 弹出位置：鼠标所在显示器，水平居中、距顶部约 20%；或上次位置。
fn position_popup<R: Runtime>(app: &AppHandle<R>, w: &WebviewWindow<R>) {
    let state = app.state::<AppState>();
    let (width, height, mode, last) = {
        let s = state.settings.lock().unwrap();
        (s.popup_width, s.popup_height, s.popup_position.clone(), s.last_popup.clone())
    };

    let height = target_height(app, height);

    if mode == "last" {
        if let Some(b) = last.filter(|b| on_screen(app, b)) {
            resize(app, w, LogicalSize::new(width, height).into());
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
            resize(app, w, size.into());
            let _ = w.set_position(PhysicalPosition::new(x, y.max(area.position.y)));
        }
        None => {
            resize(app, w, LogicalSize::new(width, height).into());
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
            let Some(ww) = panel(app) else { return };
            if !ww.is_visible().unwrap_or(false) {
                return;
            }
            let Some(b) = logical_bounds(&ww) else { return };
            if b.width < 100.0 || b.height < 30.0 {
                return; // 最小化 / 隐藏过程中的异常尺寸
            }
            let state = app.state::<AppState>();
            // 收起时高度跟着内容走，不记入面板大小
            let auto = state.auto_height.lock().unwrap().is_some();
            let mut s = state.settings.lock().unwrap();
            if is_pinned(app) {
                let prev = s.pinned_bounds.clone();
                // 紧凑模式下只记位置和高度，不覆盖正常宽度
                let width = if s.compact {
                    prev.as_ref().map(|p| p.width).unwrap_or(s.popup_width)
                } else {
                    b.width.round()
                };
                let height = if auto {
                    prev.as_ref().map(|p| p.height).unwrap_or(s.popup_height)
                } else {
                    b.height.round()
                };
                s.pinned_bounds = Some(Bounds { width, height, ..b });
                state.bounds_dirty.store(true, Ordering::SeqCst);
            } else if matches!(event, WindowEvent::Resized(_)) {
                // 弹出状态下拖边缘改大小：记为面板大小（设置页的宽度 / 高度）
                let width = b.width.round().clamp(MIN_WIDTH, MAX_WIDTH);
                let height = if auto { s.popup_height } else { b.height.round().clamp(MIN_HEIGHT, MAX_HEIGHT) };
                if width != s.popup_width || height != s.popup_height {
                    s.popup_width = width;
                    s.popup_height = height;
                    state.bounds_dirty.store(true, Ordering::SeqCst);
                    drop(s);
                    let _ = app.emit_to(LABEL, "popup-size-changed", PopupSize { width, height });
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
