use windows_sys::Win32::Foundation::HANDLE;
use windows_sys::Win32::System::DataExchange::{
    AddClipboardFormatListener, CloseClipboard, EmptyClipboard, GetClipboardData, OpenClipboard,
    RemoveClipboardFormatListener, SetClipboardData,
};
use windows_sys::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};

pub const CF_UNICODETEXT: u32 = 13;

pub struct ClipboardReader;

impl ClipboardReader {
    /// Read current text from the Windows clipboard safely
    pub fn get_text() -> Option<String> {
        unsafe {
            if OpenClipboard(std::ptr::null_mut()) == 0 {
                return None;
            }

            let handle = GetClipboardData(CF_UNICODETEXT);
            if handle.is_null() {
                CloseClipboard();
                return None;
            }

            let ptr = GlobalLock(handle) as *const u16;
            if ptr.is_null() {
                CloseClipboard();
                return None;
            }

            // Find null terminator for wide string
            let mut len = 0;
            while *ptr.add(len) != 0 {
                len += 1;
            }

            let slice = std::slice::from_raw_parts(ptr, len);
            let text = String::from_utf16_lossy(slice);

            GlobalUnlock(handle);
            CloseClipboard();

            if text.trim().is_empty() {
                None
            } else {
                Some(text)
            }
        }
    }

    /// Write text to the Windows clipboard safely
    pub fn set_text(text: &str) -> bool {
        unsafe {
            if OpenClipboard(std::ptr::null_mut()) == 0 {
                return false;
            }
            EmptyClipboard();

            let utf16: Vec<u16> = text.encode_utf16().chain(std::iter::once(0)).collect();
            let byte_count = utf16.len() * std::mem::size_of::<u16>();

            let handle = GlobalAlloc(GMEM_MOVEABLE, byte_count);
            if handle.is_null() {
                CloseClipboard();
                return false;
            }

            let ptr = GlobalLock(handle) as *mut u16;
            if ptr.is_null() {
                CloseClipboard();
                return false;
            }

            std::ptr::copy_nonoverlapping(utf16.as_ptr(), ptr, utf16.len());
            GlobalUnlock(handle);

            let res = SetClipboardData(CF_UNICODETEXT, handle as HANDLE);
            CloseClipboard();
            !res.is_null()
        }
    }

    /// Start listening for clipboard updates on the given window HWND
    pub fn start_listener(hwnd: windows_sys::Win32::Foundation::HWND) -> bool {
        unsafe { AddClipboardFormatListener(hwnd) != 0 }
    }

    /// Stop listening for clipboard updates on the given window HWND
    pub fn stop_listener(hwnd: windows_sys::Win32::Foundation::HWND) -> bool {
        unsafe { RemoveClipboardFormatListener(hwnd) != 0 }
    }
}
