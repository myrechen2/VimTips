//! 托盘（macOS 菜单栏）图标与菜单。菜单文字来自 ui.json，切换语言时重建。

use crate::i18n::{self, t};
use crate::state::AppState;
use crate::{hotkey, window};
use std::sync::atomic::Ordering;
use tauri::image::Image;
use tauri::menu::{CheckMenuItem, Menu, MenuEvent, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, Runtime};
use tauri_plugin_autostart::ManagerExt;

const TRAY_ID: &str = "main";

fn normal_icon() -> Image<'static> {
    #[cfg(target_os = "macos")]
    {
        Image::from_bytes(include_bytes!("../icons/tray-template.png")).expect("tray icon")
    }
    #[cfg(not(target_os = "macos"))]
    {
        Image::from_bytes(include_bytes!("../icons/tray.png")).expect("tray icon")
    }
}

fn warning_icon() -> Image<'static> {
    Image::from_bytes(include_bytes!("../icons/tray-warning.png")).expect("tray warning icon")
}

fn build_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let state = app.state::<AppState>();
    let locale = state.locale.lock().unwrap().clone();
    let pinned = state.pinned.load(Ordering::SeqCst);
    let active = state.hotkey.lock().unwrap().active.clone();
    let autostart = app.autolaunch().is_enabled().unwrap_or(false);

    let show_label = match &active {
        Some(a) => t(&locale, "tray.showWithHotkey", &[("hotkey", &hotkey::display(a))]),
        None => t(&locale, "tray.showNoHotkey", &[]),
    };
    let show = MenuItem::with_id(app, "show", show_label, true, None::<&str>)?;
    let pin = CheckMenuItem::with_id(app, "pin", t(&locale, "tray.pin", &[]), true, pinned, None::<&str>)?;

    let mut lang_items = Vec::new();
    for l in i18n::SUPPORTED {
        lang_items.push(CheckMenuItem::with_id(
            app,
            format!("lang:{l}"),
            t(l, "language.name", &[]),
            true,
            *l == locale,
            None::<&str>,
        )?);
    }
    let lang_refs: Vec<&dyn tauri::menu::IsMenuItem<R>> =
        lang_items.iter().map(|i| i as &dyn tauri::menu::IsMenuItem<R>).collect();
    let language = Submenu::with_items(app, t(&locale, "tray.language", &[]), true, &lang_refs)?;

    let settings = MenuItem::with_id(app, "settings", t(&locale, "tray.settings", &[]), true, None::<&str>)?;
    let auto = CheckMenuItem::with_id(
        app,
        "autostart",
        t(&locale, "tray.autostart", &[]),
        true,
        autostart,
        None::<&str>,
    )?;
    let about = MenuItem::with_id(app, "about", t(&locale, "tray.about", &[]), true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", t(&locale, "tray.quit", &[]), true, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let sep2 = PredefinedMenuItem::separator(app)?;

    let mut items: Vec<&dyn tauri::menu::IsMenuItem<R>> = Vec::new();
    let warn_item;
    if active.is_none() {
        warn_item = MenuItem::with_id(app, "hotkey-failed", t(&locale, "tray.hotkeyFailed", &[]), true, None::<&str>)?;
        items.push(&warn_item);
    }
    items.extend([
        &show as &dyn tauri::menu::IsMenuItem<R>,
        &pin,
        &sep1,
        &language,
        &settings,
        &auto,
        &about,
        &sep2,
        &quit,
    ]);
    Menu::with_items(app, &items)
}

fn tooltip<R: Runtime>(app: &AppHandle<R>) -> String {
    let state = app.state::<AppState>();
    let locale = state.locale.lock().unwrap().clone();
    let active = state.hotkey.lock().unwrap().active.clone();
    match active {
        Some(a) => t(&locale, "tray.tooltip", &[("hotkey", &hotkey::display(&a))]),
        None => t(&locale, "tray.tooltipFailed", &[]),
    }
}

pub fn create<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let failed = app.state::<AppState>().hotkey.lock().unwrap().active.is_none();
    let mut builder = TrayIconBuilder::with_id(TRAY_ID);
    builder = if failed {
        builder.icon(warning_icon())
    } else if cfg!(target_os = "macos") {
        // macOS 菜单栏用模板图，自动适配深浅色
        builder.icon_templated(normal_icon())
    } else {
        builder.icon(normal_icon())
    };
    let builder = builder
        .tooltip(tooltip(app))
        .menu(&build_menu(app)?)
        .show_menu_on_left_click(cfg!(target_os = "macos"))
        .on_menu_event(on_menu_event)
        .on_tray_icon_event(|tray, event| {
            // Windows：单击托盘图标直接弹出面板
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                if !cfg!(target_os = "macos") {
                    window::show(tray.app_handle());
                }
            }
        });
    builder.build(app)?;
    Ok(())
}

/// 语言、钉住、快捷键、开机自启变化后刷新菜单、提示文字和图标。
pub fn refresh<R: Runtime>(app: &AppHandle<R>) {
    let Some(tray) = app.tray_by_id(TRAY_ID) else { return };
    if let Ok(menu) = build_menu(app) {
        let _ = tray.set_menu(Some(menu));
    }
    let _ = tray.set_tooltip(Some(tooltip(app)));
    let failed = app.state::<AppState>().hotkey.lock().unwrap().active.is_none();
    let _ = if failed {
        tray.set_icon(Some(warning_icon()))
    } else if cfg!(target_os = "macos") {
        tray.set_icon_templated(Some(normal_icon()))
    } else {
        tray.set_icon(Some(normal_icon()))
    };
}

fn open_view<R: Runtime>(app: &AppHandle<R>, view: &str) {
    window::show(app);
    let _ = app.emit_to(window::LABEL, "open-view", view);
}

fn on_menu_event<R: Runtime>(app: &AppHandle<R>, event: MenuEvent) {
    let id = event.id().as_ref();
    match id {
        "show" => window::show(app),
        "pin" => {
            let pinned = app.state::<AppState>().pinned.load(Ordering::SeqCst);
            window::set_pinned(app, !pinned);
            if !pinned {
                window::show(app);
            }
        }
        "settings" | "hotkey-failed" => open_view(app, "settings"),
        "about" => open_view(app, "about"),
        "autostart" => {
            let al = app.autolaunch();
            let enabled = al.is_enabled().unwrap_or(false);
            let _ = if enabled { al.disable() } else { al.enable() };
            let _ = app.emit_to(window::LABEL, "autostart-changed", !enabled);
            refresh(app);
        }
        "quit" => {
            window::persist_bounds(app);
            app.exit(0);
        }
        other => {
            if let Some(locale) = other.strip_prefix("lang:") {
                crate::commands::apply_language(app, locale);
            }
        }
    }
}
