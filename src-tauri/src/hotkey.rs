//! 全局快捷键：注册、注销、按顺序回退、冲突检测、实测。
//!
//! 启动时依次尝试：用户自定义 → 平台默认 → 平台备选。
//! Windows 上被别的程序占用时，RegisterHotKey 会报「already registered」；
//! macOS 上只能拿到笼统的注册失败，所以另有「已知冲突」清单和「按一下试试」实测。

use crate::state::AppState;
use serde::{Deserialize, Serialize};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, Runtime};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};

#[cfg(target_os = "macos")]
pub const DEFAULT: &str = "Control+Alt+V";
#[cfg(target_os = "macos")]
pub const FALLBACK: &str = "Control+Alt+Shift+V";
#[cfg(not(target_os = "macos"))]
pub const DEFAULT: &str = "Alt+V";
#[cfg(not(target_os = "macos"))]
pub const FALLBACK: &str = "Alt+Shift+V";

/// 实测窗口：录入新快捷键后 10 秒内按下即视为「已验证」。
pub const TEST_WINDOW: Duration = Duration::from_secs(10);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Attempt {
    pub accelerator: String,
    /// `custom` | `default` | `fallback`
    pub source: String,
    /// None 表示成功
    pub error: Option<HotkeyError>,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct HotkeyStatus {
    /// 当前生效的组合；None 表示全部注册失败
    pub active: Option<String>,
    pub attempts: Vec<Attempt>,
    pub default: String,
    pub fallback: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HotkeyError {
    /// `invalid`（写法错误）| `already`（已被其他程序注册）| `failed`（系统拒绝，原因不明）
    pub kind: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HotkeyCheck {
    pub valid: bool,
    /// 命中「已知冲突」清单时的说明（按当前语言）
    pub known_conflict: Option<String>,
    /// 试注册的结果：None 表示可用（或就是当前生效的组合）
    pub error: Option<HotkeyError>,
}

#[derive(Deserialize)]
struct KnownConflict {
    accelerator: String,
    label: std::collections::HashMap<String, String>,
}

#[derive(Deserialize)]
struct KnownConflicts {
    windows: Vec<KnownConflict>,
    macos: Vec<KnownConflict>,
}

fn known_conflicts() -> &'static KnownConflicts {
    static DATA: std::sync::OnceLock<KnownConflicts> = std::sync::OnceLock::new();
    DATA.get_or_init(|| {
        serde_json::from_str(include_str!("../resources/known-conflicts.json"))
            .expect("known-conflicts.json")
    })
}

pub fn parse(accelerator: &str) -> Result<Shortcut, HotkeyError> {
    accelerator.parse::<Shortcut>().map_err(|e| HotkeyError {
        kind: "invalid".into(),
        message: e.to_string(),
    })
}

fn classify(message: String) -> HotkeyError {
    let lower = message.to_lowercase();
    let kind = if lower.contains("already registered") {
        "already"
    } else {
        "failed"
    };
    HotkeyError { kind: kind.into(), message }
}

fn same(a: &Shortcut, b: &Shortcut) -> bool {
    a.mods == b.mods && a.key == b.key
}

/// 查「已知冲突」清单。
pub fn known_conflict(shortcut: &Shortcut, locale: &str) -> Option<String> {
    let list = if cfg!(target_os = "macos") {
        &known_conflicts().macos
    } else {
        &known_conflicts().windows
    };
    list.iter().find_map(|c| {
        let other = c.accelerator.parse::<Shortcut>().ok()?;
        if same(shortcut, &other) {
            c.label
                .get(locale)
                .or_else(|| c.label.get("en"))
                .cloned()
        } else {
            None
        }
    })
}

fn register<R: Runtime>(app: &AppHandle<R>, accelerator: &str) -> Result<(), HotkeyError> {
    let shortcut = parse(accelerator)?;
    app.global_shortcut()
        .register(shortcut)
        .map_err(|e| classify(e.to_string()))
}

fn unregister<R: Runtime>(app: &AppHandle<R>, accelerator: &str) {
    if let Ok(shortcut) = parse(accelerator) {
        let _ = app.global_shortcut().unregister(shortcut);
    }
}

/// 启动时注册：用户自定义 → 平台默认 → 平台备选。
pub fn register_initial<R: Runtime>(app: &AppHandle<R>, custom: Option<String>) -> HotkeyStatus {
    let mut chain: Vec<(String, &str)> = Vec::new();
    if let Some(c) = custom.filter(|c| !c.trim().is_empty()) {
        chain.push((c, "custom"));
    }
    chain.push((DEFAULT.into(), "default"));
    chain.push((FALLBACK.into(), "fallback"));
    // 去重（用户自定义的可能正好等于默认值）
    let mut seen: Vec<String> = Vec::new();
    chain.retain(|(a, _)| {
        let key = a.to_lowercase();
        if seen.contains(&key) {
            false
        } else {
            seen.push(key);
            true
        }
    });

    let mut status = HotkeyStatus {
        default: DEFAULT.into(),
        fallback: FALLBACK.into(),
        ..Default::default()
    };
    for (accelerator, source) in chain {
        let result = register(app, &accelerator);
        let ok = result.is_ok();
        status.attempts.push(Attempt {
            accelerator: accelerator.clone(),
            source: source.into(),
            error: result.err(),
        });
        if ok {
            status.active = Some(accelerator);
            break;
        }
    }
    status
}

/// 换快捷键：先注销旧组合，再注册新组合；失败则回滚到旧组合。
pub fn change<R: Runtime>(app: &AppHandle<R>, accelerator: &str) -> Result<HotkeyStatus, HotkeyError> {
    let new = parse(accelerator)?;
    let state = app.state::<AppState>();
    let old = state.hotkey.lock().unwrap().active.clone();

    if let Some(old) = &old {
        if let Ok(old_sc) = parse(old) {
            if same(&old_sc, &new) {
                return Ok(state.hotkey.lock().unwrap().clone());
            }
        }
        unregister(app, old);
    }

    match app
        .global_shortcut()
        .register(new)
        .map_err(|e| classify(e.to_string()))
    {
        Ok(()) => {
            let mut status = state.hotkey.lock().unwrap();
            status.active = Some(accelerator.to_string());
            status.attempts = vec![Attempt {
                accelerator: accelerator.to_string(),
                source: "custom".into(),
                error: None,
            }];
            Ok(status.clone())
        }
        Err(err) => {
            // 回滚
            if let Some(old) = &old {
                if register(app, old).is_err() {
                    state.hotkey.lock().unwrap().active = None;
                }
            }
            Err(err)
        }
    }
}

/// 冲突检测：写法是否有效、是否命中已知冲突、试注册是否成功（成功后立即注销）。
pub fn check<R: Runtime>(app: &AppHandle<R>, accelerator: &str, locale: &str) -> HotkeyCheck {
    let shortcut = match parse(accelerator) {
        Ok(s) => s,
        Err(e) => {
            return HotkeyCheck {
                valid: false,
                known_conflict: None,
                error: Some(e),
            }
        }
    };
    let known_conflict = known_conflict(&shortcut, locale);

    let state = app.state::<AppState>();
    let active = state.hotkey.lock().unwrap().active.clone();
    let is_active = active
        .as_deref()
        .and_then(|a| parse(a).ok())
        .map(|a| same(&a, &shortcut))
        .unwrap_or(false);

    let error = if is_active {
        None
    } else {
        match app.global_shortcut().register(shortcut) {
            Ok(()) => {
                let _ = app.global_shortcut().unregister(shortcut);
                None
            }
            Err(e) => Some(classify(e.to_string())),
        }
    };

    HotkeyCheck {
        valid: true,
        known_conflict,
        error,
    }
}

pub fn start_test<R: Runtime>(app: &AppHandle<R>) {
    let state = app.state::<AppState>();
    *state.test_deadline.lock().unwrap() = Some(Instant::now() + TEST_WINDOW);
}

/// 全局快捷键回调。只处理「按下」事件。
pub fn on_pressed<R: Runtime>(app: &AppHandle<R>) {
    let state = app.state::<AppState>();
    let testing = {
        let mut deadline = state.test_deadline.lock().unwrap();
        match *deadline {
            Some(d) if Instant::now() <= d => {
                *deadline = None;
                true
            }
            _ => {
                *deadline = None;
                false
            }
        }
    };
    if testing {
        crate::window::show(app);
        let _ = app.emit("hotkey-test-hit", ());
        return;
    }
    crate::window::toggle_from_hotkey(app);
}

/// 把 accelerator 写成适合给人看的样子（托盘菜单用）。
pub fn display(accelerator: &str) -> String {
    let parts: Vec<String> = accelerator
        .split('+')
        .map(|p| {
            let p = p.trim();
            let key = p.strip_prefix("Key").filter(|k| k.len() == 1).unwrap_or(p);
            let key = key.strip_prefix("Digit").filter(|k| k.len() == 1).unwrap_or(key);
            if cfg!(target_os = "macos") {
                match p.to_lowercase().as_str() {
                    "control" | "ctrl" => "⌃".into(),
                    "alt" | "option" => "⌥".into(),
                    "shift" => "⇧".into(),
                    "super" | "cmd" | "command" | "commandorcontrol" | "cmdorctrl" => "⌘".into(),
                    _ => key.to_uppercase(),
                }
            } else {
                match p.to_lowercase().as_str() {
                    "control" | "ctrl" | "commandorcontrol" | "cmdorctrl" => "Ctrl".into(),
                    "alt" | "option" => "Alt".into(),
                    "shift" => "Shift".into(),
                    "super" | "cmd" | "command" => "Win".into(),
                    _ => {
                        if key.len() == 1 {
                            key.to_uppercase()
                        } else {
                            key.to_string()
                        }
                    }
                }
            }
        })
        .collect();
    if cfg!(target_os = "macos") {
        parts.concat()
    } else {
        parts.join("+")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_parse() {
        assert!(parse(DEFAULT).is_ok());
        assert!(parse(FALLBACK).is_ok());
    }

    #[test]
    fn known_conflicts_parse() {
        for c in known_conflicts().windows.iter().chain(known_conflicts().macos.iter()) {
            assert!(parse(&c.accelerator).is_ok(), "{}", c.accelerator);
            assert!(c.label.contains_key("zh-CN") && c.label.contains_key("en"));
        }
    }

    #[test]
    fn detects_known_conflict() {
        let sc = if cfg!(target_os = "macos") {
            parse("Super+Space").unwrap()
        } else {
            parse("Super+L").unwrap()
        };
        assert!(known_conflict(&sc, "zh-CN").is_some());
        assert!(known_conflict(&parse("Alt+V").unwrap(), "zh-CN").is_none());
    }

    #[test]
    fn classify_already() {
        assert_eq!(classify("HotKey already registered: x".into()).kind, "already");
        assert_eq!(classify("Unable to register hotkey: x".into()).kind, "failed");
    }
}
