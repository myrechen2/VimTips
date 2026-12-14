//! 全局状态。

use crate::hotkey::HotkeyStatus;
use crate::platform::FocusToken;
use crate::settings::Settings;
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::Mutex;
use std::time::Instant;

pub struct AppState {
    pub data_dir: PathBuf,
    pub settings: Mutex<Settings>,
    /// 当前界面语言（已解析「跟随系统」）
    pub locale: Mutex<String>,
    pub first_run: AtomicBool,
    /// 钉住状态
    pub pinned: AtomicBool,
    /// 钉住时位置、大小有改动但还没写盘
    pub bounds_dirty: AtomicBool,
    /// 收起状态下由前端决定的窗口高度（逻辑像素）；None 表示正常高度。
    /// 这时高度跟着内容走，不记入面板大小。
    pub auto_height: Mutex<Option<f64>>,
    pub hotkey: Mutex<HotkeyStatus>,
    /// 快捷键实测的截止时间
    pub test_deadline: Mutex<Option<Instant>>,
    /// 弹出前的前台窗口，用于 Esc 归还焦点
    pub prev_focus: Mutex<Option<FocusToken>>,
}

impl AppState {
    pub fn save_settings(&self) {
        let s = self.settings.lock().unwrap().clone();
        if let Err(e) = crate::settings::save(&self.data_dir, &s) {
            eprintln!("[vimtips] 保存设置失败：{e}");
        }
    }
}
