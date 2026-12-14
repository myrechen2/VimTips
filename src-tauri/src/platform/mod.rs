//! 平台差异代码：记录 / 归还前台窗口，macOS 全屏覆盖。
//! 这些调用都不需要「辅助功能」「输入监控」权限。

#[cfg(target_os = "macos")]
mod macos;
#[cfg(windows)]
mod windows;

#[cfg(target_os = "macos")]
pub use macos::*;
#[cfg(windows)]
pub use windows::*;

#[cfg(not(any(windows, target_os = "macos")))]
mod other {
    /// 其他平台（暂不支持，仅为能编译）
    #[derive(Debug, Clone, Copy)]
    pub struct FocusToken;
    pub fn capture_foreground<R: tauri::Runtime>(_w: &tauri::WebviewWindow<R>) -> Option<FocusToken> {
        None
    }
    pub fn restore_foreground(_t: FocusToken) {}
    pub fn configure_panel<R: tauri::Runtime>(_w: &tauri::WebviewWindow<R>) {}
}
#[cfg(not(any(windows, target_os = "macos")))]
pub use other::*;
