//! Windows：GetForegroundWindow 记录、SetForegroundWindow 归还。

use windows_sys::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, IsWindow, SetForegroundWindow};

#[derive(Debug, Clone, Copy)]
pub struct FocusToken(isize);

pub fn capture_foreground<R: tauri::Runtime>(w: &tauri::WebviewWindow<R>) -> Option<FocusToken> {
    let own = w.hwnd().map(|h| h.0 as isize).unwrap_or(0);
    let fg = unsafe { GetForegroundWindow() } as isize;
    if fg == 0 || fg == own {
        None
    } else {
        Some(FocusToken(fg))
    }
}

pub fn restore_foreground(t: FocusToken) {
    unsafe {
        let hwnd = t.0 as windows_sys::Win32::Foundation::HWND;
        if IsWindow(hwnd) != 0 {
            SetForegroundWindow(hwnd);
        }
    }
}

pub fn configure_panel<R: tauri::Runtime>(_w: &tauri::WebviewWindow<R>) {}
