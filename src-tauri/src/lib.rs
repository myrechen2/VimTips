//! VimTips：常驻后台的 Vim 速查面板。
//!
//! Rust 侧只管系统层（全局快捷键、托盘、窗口、自启、配置读写），
//! 搜索、解析、渲染全部在前端。

mod commands;
mod hotkey;
mod i18n;
mod platform;
mod settings;
mod state;
mod tray;
mod window;

use state::AppState;
use std::sync::atomic::AtomicBool;
use std::sync::Mutex;
use tauri::Manager;
use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_global_shortcut::ShortcutState;

pub fn run() {
    let start_hidden = std::env::args().any(|a| a == "--hidden");

    tauri::Builder::default()
        // 单实例必须最先注册：重复启动时只唤出已有面板
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            window::show(app);
        }))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state == ShortcutState::Pressed {
                        hotkey::on_pressed(app);
                    }
                })
                .build(),
        )
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--hidden"]),
        ))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .setup(move |app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            let base = app.path().data_dir()?;
            let data_dir = settings::data_dir(&base);
            let (s, first_run) = settings::load(&data_dir);
            let locale = i18n::effective(&s.language);
            let custom_hotkey = s.hotkey.clone();

            app.manage(AppState {
                data_dir,
                settings: Mutex::new(s),
                locale: Mutex::new(locale.clone()),
                first_run: AtomicBool::new(first_run),
                pinned: AtomicBool::new(false),
                bounds_dirty: AtomicBool::new(false),
                auto_height: Mutex::new(None),
                hotkey: Mutex::new(Default::default()),
                test_deadline: Mutex::new(None),
                prev_focus: Mutex::new(None),
            });
            let handle = app.handle().clone();
            let state = handle.state::<AppState>();
            if first_run {
                // 先写一份默认设置，下次启动就不算首次了
                state.save_settings();
            }

            let status = hotkey::register_initial(&handle, custom_hotkey);
            let failed = status.active.is_none();
            let fell_back = status.attempts.iter().any(|a| a.error.is_some());
            *state.hotkey.lock().unwrap() = status.clone();

            if let Some(w) = window::panel(&handle) {
                let _ = w.set_skip_taskbar(true);
                #[cfg(target_os = "macos")]
                let _ = w.set_visible_on_all_workspaces(true);
                let _ = w.set_always_on_top(true);
                let _ = w.set_resizable(true);
                let _ = w.set_maximizable(false);
                window::apply_constraints(&handle, &w);
                platform::configure_panel(&w);
            }

            tray::create(&handle)?;

            if failed || fell_back {
                notify_hotkey_problem(&handle, &locale, &status);
            }

            // 首次启动弹出一次面板并提示当前快捷键；开机自启（--hidden）时不弹
            if first_run && !start_hidden {
                window::show(&handle);
            }
            Ok(())
        })
        .on_window_event(window::on_window_event)
        .invoke_handler(tauri::generate_handler![
            commands::get_settings,
            commands::save_settings,
            commands::finish_first_run,
            commands::set_hotkey,
            commands::check_hotkey,
            commands::test_hotkey,
            commands::get_hotkey_status,
            commands::set_pinned,
            commands::set_compact,
            commands::fit_height,
            commands::restore_previous_focus,
            commands::hide_panel,
            commands::set_language,
            commands::set_autostart,
            commands::load_data,
            commands::save_data,
            commands::open_user_entries_file,
            commands::load_user_entries,
            commands::quit_app,
        ])
        .build(tauri::generate_context!())
        .expect("error while building VimTips")
        .run(|app, event| {
            if let tauri::RunEvent::ExitRequested { api, code, .. } = &event {
                window::persist_bounds(app);
                // 没有可见窗口时不要自动退出；只有托盘「退出」（带退出码）才真正退出
                if code.is_none() {
                    api.prevent_exit();
                }
            }
        });
}

/// 快捷键回退或全部失败时，用系统通知说明是哪一步失败、错误原因。
fn notify_hotkey_problem<R: tauri::Runtime>(app: &tauri::AppHandle<R>, locale: &str, status: &hotkey::HotkeyStatus) {
    use tauri_plugin_notification::NotificationExt;
    let reasons: Vec<String> = status
        .attempts
        .iter()
        .filter_map(|a| {
            a.error.as_ref().map(|e| {
                i18n::t(
                    locale,
                    "notify.attemptFailed",
                    &[("hotkey", &hotkey::display(&a.accelerator)), ("reason", &e.message)],
                )
            })
        })
        .collect();
    let (title, lead) = match &status.active {
        Some(a) => (
            i18n::t(locale, "notify.fallbackTitle", &[]),
            i18n::t(locale, "notify.fallbackBody", &[("hotkey", &hotkey::display(a))]),
        ),
        None => (
            i18n::t(locale, "notify.failedTitle", &[]),
            i18n::t(locale, "notify.failedBody", &[]),
        ),
    };
    let body = format!("{lead}\n{}", reasons.join("\n"));
    let _ = app.notification().builder().title(title).body(body).show();
}
