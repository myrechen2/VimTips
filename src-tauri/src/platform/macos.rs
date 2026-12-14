//! macOS：记录 NSWorkspace.frontmostApplication，归还时 activate。
//! 另外把面板窗口设为可出现在所有桌面空间、可覆盖全屏应用。

use objc2_app_kit::{
    NSApplicationActivationOptions, NSRunningApplication, NSWindow, NSWindowCollectionBehavior,
    NSWorkspace,
};

#[derive(Debug, Clone, Copy)]
pub struct FocusToken(i32);

pub fn capture_foreground<R: tauri::Runtime>(_w: &tauri::WebviewWindow<R>) -> Option<FocusToken> {
    let workspace = NSWorkspace::sharedWorkspace();
    let app = workspace.frontmostApplication()?;
    let pid = app.processIdentifier();
    if pid == std::process::id() as i32 {
        None
    } else {
        Some(FocusToken(pid))
    }
}

pub fn restore_foreground(t: FocusToken) {
    if let Some(app) = NSRunningApplication::runningApplicationWithProcessIdentifier(t.0) {
        app.activateWithOptions(NSApplicationActivationOptions::empty());
    }
}

/// kCGStatusWindowLevel：高于普通置顶（NSFloatingWindowLevel = 3），可盖住全屏终端。
const STATUS_WINDOW_LEVEL: isize = 25;

pub fn configure_panel<R: tauri::Runtime>(w: &tauri::WebviewWindow<R>) {
    let Ok(ptr) = w.ns_window() else { return };
    let ptr = ptr as usize;
    let _ = w.run_on_main_thread(move || {
        // SAFETY: ns_window() 返回的是该窗口有效的 NSWindow 指针，且此处在主线程执行。
        let window: &NSWindow = unsafe { &*(ptr as *const NSWindow) };
        window.setCollectionBehavior(
            NSWindowCollectionBehavior::CanJoinAllSpaces
                | NSWindowCollectionBehavior::FullScreenAuxiliary
                | NSWindowCollectionBehavior::IgnoresCycle,
        );
        window.setLevel(STATUS_WINDOW_LEVEL);
    });
}
