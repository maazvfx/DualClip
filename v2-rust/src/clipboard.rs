use windows_sys::Win32::Foundation::HANDLE;
use windows_sys::Win32::System::DataExchange::{
    AddClipboardFormatListener, CloseClipboard, EmptyClipboard, GetClipboardData,
    IsClipboardFormatAvailable, OpenClipboard, RemoveClipboardFormatListener, SetClipboardData,
};
use windows_sys::Win32::System::Memory::{
    GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock, GMEM_MOVEABLE,
};

pub const CF_UNICODETEXT: u32 = 13;
pub const CF_DIB: u32 = 8;

pub struct ClipboardReader;

fn open_clipboard_with_retry() -> bool {
    for _ in 0..15 {
        if unsafe { OpenClipboard(std::ptr::null_mut()) != 0 } {
            return true;
        }
        std::thread::sleep(std::time::Duration::from_millis(5));
    }
    false
}

impl ClipboardReader {
    /// Read current text from the Windows clipboard safely
    pub fn get_text() -> Option<String> {
        for _ in 0..10 {
            unsafe {
                if !open_clipboard_with_retry() {
                    std::thread::sleep(std::time::Duration::from_millis(10));
                    continue;
                }

                let handle = GetClipboardData(CF_UNICODETEXT);
                if handle.is_null() {
                    CloseClipboard();
                    std::thread::sleep(std::time::Duration::from_millis(10));
                    continue;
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
                    return None;
                } else {
                    return Some(text);
                }
            }
        }
        None
    }

    /// Check if image format is present on clipboard
    pub fn has_image() -> bool {
        unsafe { IsClipboardFormatAvailable(CF_DIB) != 0 }
    }

    /// Read raw image as BMP bytes from the Windows clipboard safely
    pub fn get_image_bmp() -> Option<Vec<u8>> {
        for _ in 0..10 {
            unsafe {
                if !open_clipboard_with_retry() {
                    std::thread::sleep(std::time::Duration::from_millis(10));
                    continue;
                }

                let handle = GetClipboardData(CF_DIB);
                if handle.is_null() {
                    CloseClipboard();
                    std::thread::sleep(std::time::Duration::from_millis(10));
                    continue;
                }

                let size = GlobalSize(handle) as usize;
                if size < 40 {
                    CloseClipboard();
                    return None;
                }

                let ptr = GlobalLock(handle) as *const u8;
                if ptr.is_null() {
                    CloseClipboard();
                    return None;
                }

                let dib_bytes = std::slice::from_raw_parts(ptr, size);

                // Read BITMAPINFOHEADER to compute palette and bitmap file header
                let header_size = u32::from_le_bytes(dib_bytes[0..4].try_into().unwrap_or([40, 0, 0, 0]));
                let bit_count = u16::from_le_bytes(dib_bytes[14..16].try_into().unwrap_or([24, 0]));
                let clr_used = u32::from_le_bytes(dib_bytes[32..36].try_into().unwrap_or([0, 0, 0, 0]));

                let palette_size = if bit_count <= 8 {
                    let colors = if clr_used == 0 { 1usize << bit_count } else { clr_used as usize };
                    colors * 4
                } else if dib_bytes.len() > 20 && u32::from_le_bytes(dib_bytes[16..20].try_into().unwrap_or([0; 4])) == 3 {
                    // BI_BITFIELDS
                    12
                } else {
                    0
                };

                let off_bits = 14 + header_size as usize + palette_size;
                let file_size = 14 + size;

                let mut bmp = Vec::with_capacity(file_size);
                // BITMAPFILEHEADER (14 bytes)
                bmp.extend_from_slice(b"BM");
                bmp.extend_from_slice(&(file_size as u32).to_le_bytes());
                bmp.extend_from_slice(&0u32.to_le_bytes()); // bfReserved1 & 2
                bmp.extend_from_slice(&(off_bits as u32).to_le_bytes());
                // Raw DIB bytes
                bmp.extend_from_slice(dib_bytes);

                GlobalUnlock(handle);
                CloseClipboard();

                return Some(bmp);
            }
        }
        None
    }

    /// Write text to the Windows clipboard safely
    pub fn set_text(text: &str) -> bool {
        unsafe {
            if !open_clipboard_with_retry() {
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

    /// Write BMP image to the Windows clipboard safely
    pub fn set_image_bmp(bmp_bytes: &[u8]) -> bool {
        if bmp_bytes.len() < 54 || &bmp_bytes[0..2] != b"BM" {
            return false;
        }
        let dib_bytes = &bmp_bytes[14..];
        unsafe {
            if !open_clipboard_with_retry() {
                return false;
            }
            EmptyClipboard();

            let handle = GlobalAlloc(GMEM_MOVEABLE, dib_bytes.len());
            if handle.is_null() {
                CloseClipboard();
                return false;
            }

            let ptr = GlobalLock(handle) as *mut u8;
            if ptr.is_null() {
                CloseClipboard();
                return false;
            }

            std::ptr::copy_nonoverlapping(dib_bytes.as_ptr(), ptr, dib_bytes.len());
            GlobalUnlock(handle);

            let res = SetClipboardData(CF_DIB, handle as HANDLE);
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
