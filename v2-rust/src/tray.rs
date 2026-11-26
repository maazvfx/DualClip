use windows_sys::Win32::Foundation::{HWND, POINT};
use windows_sys::Win32::UI::Shell::{
    Shell_NotifyIconW, NIF_ICON, NIF_MESSAGE, NIF_TIP, NIM_ADD, NIM_DELETE, NOTIFYICONDATAW,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    AppendMenuW, CreatePopupMenu, DestroyMenu, GetCursorPos, LoadIconW, SetForegroundWindow,
    TrackPopupMenu, IDI_APPLICATION, MF_SEPARATOR, MF_STRING, TPM_RIGHTBUTTON, WM_USER,
};

pub const WM_TRAYICON: u32 = WM_USER + 100;

pub const ID_TRAY_OPEN: usize = 2001;
pub const ID_TRAY_CLEAR: usize = 2002;
pub const ID_TRAY_EXIT: usize = 2003;

pub struct TrayManager;

impl TrayManager {
    /// Add DualClip icon to the Windows notification tray
    pub fn add_icon(hwnd: HWND) -> bool {
        unsafe {
            let icon = LoadIconW(std::ptr::null_mut(), IDI_APPLICATION);
            let mut tip: [u16; 128] = [0; 128];
            let tip_str = "DualClip v2 (Ctrl+Shift+V)\0".encode_utf16().collect::<Vec<u16>>();
            let copy_len = tip_str.len().min(127);
            tip[..copy_len].copy_from_slice(&tip_str[..copy_len]);

            let mut nid: NOTIFYICONDATAW = std::mem::zeroed();
            nid.cbSize = std::mem::size_of::<NOTIFYICONDATAW>() as u32;
            nid.hWnd = hwnd;
            nid.uID = 1;
            nid.uFlags = NIF_MESSAGE | NIF_ICON | NIF_TIP;
            nid.uCallbackMessage = WM_TRAYICON;
            nid.hIcon = icon;
            nid.szTip = tip;

            Shell_NotifyIconW(NIM_ADD, &nid) != 0
        }
    }

    /// Remove tray icon on application exit
    pub fn remove_icon(hwnd: HWND) -> bool {
        unsafe {
            let mut nid: NOTIFYICONDATAW = std::mem::zeroed();
            nid.cbSize = std::mem::size_of::<NOTIFYICONDATAW>() as u32;
            nid.hWnd = hwnd;
            nid.uID = 1;
            Shell_NotifyIconW(NIM_DELETE, &nid) != 0
        }
    }

    /// Display context menu on right-click of the tray icon
    pub fn show_context_menu(hwnd: HWND) {
        unsafe {
            let mut pt: POINT = std::mem::zeroed();
            GetCursorPos(&mut pt);

            let hmenu = CreatePopupMenu();
            let open_text = wide_str("Open DualClip (Ctrl+Shift+V)");
            let clear_text = wide_str("Clear Unpinned History");
            let exit_text = wide_str("Exit DualClip");

            AppendMenuW(hmenu, MF_STRING, ID_TRAY_OPEN, open_text.as_ptr());
            AppendMenuW(hmenu, MF_SEPARATOR, 0, std::ptr::null());
            AppendMenuW(hmenu, MF_STRING, ID_TRAY_CLEAR, clear_text.as_ptr());
            AppendMenuW(hmenu, MF_SEPARATOR, 0, std::ptr::null());
            AppendMenuW(hmenu, MF_STRING, ID_TRAY_EXIT, exit_text.as_ptr());

            SetForegroundWindow(hwnd);
            TrackPopupMenu(
                hmenu,
                TPM_RIGHTBUTTON,
                pt.x,
                pt.y,
                0,
                hwnd,
                std::ptr::null(),
            );
            DestroyMenu(hmenu);
        }
    }
}

fn wide_str(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}
