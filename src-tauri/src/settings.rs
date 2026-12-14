//! 设置与本地数据文件（settings.json / favorites.json / recent.json / user-entries.yaml）。
//!
//! 存储位置：Windows 为 `%APPDATA%\VimTips\`，macOS 为 `~/Library/Application Support/VimTips/`。

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

/// 面板（展开时）的尺寸范围，逻辑像素。拖边缘改大小、设置页滑块都限制在这个范围内。
pub const MIN_WIDTH: f64 = 480.0;
pub const MAX_WIDTH: f64 = 1600.0;
pub const MIN_HEIGHT: f64 = 320.0;
pub const MAX_HEIGHT: f64 = 1200.0;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Bounds {
    /// 逻辑像素
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// 用户自定义的全局快捷键（Tauri accelerator 写法，如 `Alt+V`）。None 表示使用平台默认。
    pub hotkey: Option<String>,
    /// 界面语言，None 表示跟随系统。
    pub language: Option<String>,
    /// 是否已经询问过「开机自启」
    pub autostart_asked: bool,
    /// 弹出位置：`center`（鼠标所在屏幕居中偏上）或 `last`（上次位置）
    pub popup_position: String,
    pub popup_width: f64,
    pub popup_height: f64,
    /// 弹出状态上次的位置（逻辑像素）
    pub last_popup: Option<Bounds>,
    /// 钉住状态单独记忆的位置与大小
    pub pinned_bounds: Option<Bounds>,
    /// 钉住时的紧凑模式
    pub compact: bool,
    /// 列表视图收起主区域（分类、列表、预览），只留搜索框和底栏
    pub collapsed: bool,
    /// 钉住时的不透明度，0.6 ~ 1.0
    pub pinned_opacity: f64,
    /// `system` | `light` | `dark`
    pub theme: String,
    pub font_size: u32,
    /// 是否显示「进阶」条目
    pub show_advanced: bool,
    /// 是否记录最近使用
    pub recent_enabled: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            hotkey: None,
            language: None,
            autostart_asked: false,
            popup_position: "center".into(),
            popup_width: 760.0,
            popup_height: 520.0,
            last_popup: None,
            pinned_bounds: None,
            compact: false,
            collapsed: false,
            pinned_opacity: 1.0,
            theme: "system".into(),
            font_size: 14,
            show_advanced: true,
            recent_enabled: true,
        }
    }
}

impl Settings {
    /// 把用户可能手改出来的非法值拉回合理范围。
    pub fn sanitize(&mut self) {
        self.popup_width = self.popup_width.clamp(MIN_WIDTH, MAX_WIDTH);
        self.popup_height = self.popup_height.clamp(MIN_HEIGHT, MAX_HEIGHT);
        self.pinned_opacity = self.pinned_opacity.clamp(0.6, 1.0);
        self.font_size = self.font_size.clamp(12, 18);
        if !matches!(self.popup_position.as_str(), "center" | "last") {
            self.popup_position = "center".into();
        }
        if !matches!(self.theme.as_str(), "system" | "light" | "dark") {
            self.theme = "system".into();
        }
        if let Some(lang) = &self.language {
            if !crate::i18n::SUPPORTED.contains(&lang.as_str()) {
                self.language = None;
            }
        }
    }
}

pub fn data_dir(base: &Path) -> PathBuf {
    base.join("VimTips")
}

/// 读取设置；返回 (设置, 是否首次启动)。
pub fn load(dir: &Path) -> (Settings, bool) {
    let path = dir.join("settings.json");
    match fs::read_to_string(&path) {
        Ok(text) => {
            let mut s: Settings = serde_json::from_str(&text).unwrap_or_else(|e| {
                eprintln!("[vimtips] settings.json 解析失败，使用默认设置：{e}");
                Settings::default()
            });
            s.sanitize();
            (s, false)
        }
        Err(_) => (Settings::default(), true),
    }
}

pub fn save(dir: &Path, settings: &Settings) -> Result<(), String> {
    write_json(dir, "settings.json", &serde_json::to_value(settings).map_err(|e| e.to_string())?)
}

/// 只允许读写这几个数据文件，避免前端传入任意路径。
pub fn allowed_data_file(name: &str) -> Option<&'static str> {
    match name {
        "favorites" => Some("favorites.json"),
        "recent" => Some("recent.json"),
        _ => None,
    }
}

pub fn read_json(dir: &Path, file: &str) -> Option<serde_json::Value> {
    let text = fs::read_to_string(dir.join(file)).ok()?;
    serde_json::from_str(&text).ok()
}

pub fn write_json(dir: &Path, file: &str, value: &serde_json::Value) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let text = serde_json::to_string_pretty(value).map_err(|e| e.to_string())?;
    // 先写临时文件再改名，避免写到一半断电留下坏文件。
    let tmp = dir.join(format!("{file}.tmp"));
    fs::write(&tmp, text).map_err(|e| e.to_string())?;
    fs::rename(&tmp, dir.join(file)).map_err(|e| e.to_string())
}

pub const USER_ENTRIES_FILE: &str = "user-entries.yaml";

pub const USER_ENTRIES_TEMPLATE: &str = r#"# VimTips 自定义条目 / custom entries
#
# 按内置内容同样的结构写条目，保存后在设置页点「重新加载」。
# Write entries with the same structure as the built-in content, then press "Reload" in Settings.
#
# - id 必须以 user. 开头 / id must start with "user."
# - 文字可以直接写字符串（只有一种语言），也可以写成 {zh-CN: ..., en: ...}
#   Text can be a plain string (one language) or {zh-CN: ..., en: ...}
#
# 示例 / example（删掉行首的 # 即可启用）:
#
# - id: user.sort-lines
#   categories: [change]
#   mode: cmdline
#   level: common
#   keys: [":sort"]
#   variants:
#     - id: unique
#       keys: ":sort u"
#       text: {zh-CN: 排序并去掉重复行, en: Sort and remove duplicate lines}
#   title: {zh-CN: 对行排序, en: Sort lines}
#   summary: {zh-CN: 按字母顺序排序全部行或选中的行。, en: Sort all lines or the selected lines alphabetically.}
#   keywords: {zh-CN: [排序, 排列], en: [sort, order]}
"#;
