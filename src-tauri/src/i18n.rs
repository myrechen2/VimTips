//! 托盘菜单等 Rust 侧文字。与前端共用同一份 `src/locales/<语言>/ui.json`，构建时嵌入。

use serde_json::Value;
use std::sync::OnceLock;

pub const SUPPORTED: &[&str] = &["zh-CN", "en"];
pub const FALLBACK: &[&str] = &["en", "zh-CN"];

fn table(locale: &str) -> Option<&'static Value> {
    static ZH: OnceLock<Value> = OnceLock::new();
    static EN: OnceLock<Value> = OnceLock::new();
    match locale {
        "zh-CN" => Some(ZH.get_or_init(|| {
            serde_json::from_str(include_str!("../../src/locales/zh-CN/ui.json")).expect("zh-CN ui.json")
        })),
        "en" => Some(EN.get_or_init(|| {
            serde_json::from_str(include_str!("../../src/locales/en/ui.json")).expect("en ui.json")
        })),
        _ => None,
    }
}

fn lookup<'a>(v: &'a Value, key: &str) -> Option<&'a str> {
    let mut cur = v;
    for part in key.split('.') {
        cur = cur.get(part)?;
    }
    cur.as_str()
}

/// 取文字：当前语言 → en → zh-CN；`{{name}}` 形式的变量按 i18next 规则替换。
pub fn t(locale: &str, key: &str, vars: &[(&str, &str)]) -> String {
    let order = std::iter::once(locale).chain(FALLBACK.iter().copied());
    let mut text = None;
    for l in order {
        if let Some(s) = table(l).and_then(|v| lookup(v, key)) {
            text = Some(s.to_string());
            break;
        }
    }
    let mut text = text.unwrap_or_else(|| key.to_string());
    for (k, v) in vars {
        text = text.replace(&format!("{{{{{k}}}}}"), v);
    }
    text
}

/// 首次启动跟随系统语言：中文系统用 zh-CN，其余用 en。
pub fn system_locale() -> String {
    let sys = sys_locale::get_locale().unwrap_or_default().to_lowercase();
    if sys.starts_with("zh") {
        "zh-CN".into()
    } else {
        "en".into()
    }
}

pub fn effective(setting: &Option<String>) -> String {
    match setting {
        Some(l) if SUPPORTED.contains(&l.as_str()) => l.clone(),
        _ => system_locale(),
    }
}
