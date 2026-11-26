#![allow(unsafe_op_in_unsafe_fn, dead_code)]

use std::cell::RefCell;
use windows_sys::Win32::Foundation::{COLORREF, HWND, LPARAM, LRESULT, RECT, WPARAM};
use windows_sys::Win32::Graphics::Gdi::{
    BeginPaint, BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, CreateFontW, CreateSolidBrush,
    DeleteDC, DeleteObject, DrawTextW, EndPaint, FillRect, InvalidateRect, SelectObject, SetBkMode,
    SetTextColor, CLEARTYPE_QUALITY, DEFAULT_CHARSET, DT_CALCRECT, DT_END_ELLIPSIS, DT_LEFT,
    DT_NOPREFIX, DT_SINGLELINE, DT_VCENTER, FW_BOLD, FW_NORMAL, OUT_DEFAULT_PRECIS, PAINTSTRUCT,
    SRCCOPY, TRANSPARENT,
};
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
    GetKeyState, VK_BACK, VK_CONTROL, VK_DOWN, VK_ESCAPE, VK_RETURN, VK_SHIFT, VK_UP,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DispatchMessageW, GetClientRect, GetForegroundWindow,
    GetMessageW, GetSystemMetrics, PostQuitMessage, RegisterClassW, SetForegroundWindow, ShowWindow,
    TranslateMessage, CS_HREDRAW, CS_VREDRAW, MSG, SM_CXSCREEN, SM_CYSCREEN, SW_HIDE, SW_SHOW,
    WM_CHAR, WM_CLIPBOARDUPDATE, WM_DESTROY, WM_HOTKEY, WM_KEYDOWN, WM_KEYUP, WM_KILLFOCUS,
    WM_LBUTTONDOWN, WM_PAINT, WNDCLASSW, WS_EX_TOOLWINDOW, WS_EX_TOPMOST, WS_POPUP,
};

use crate::action::{ActionManager, HOTKEY_SUMMON_ID};
use crate::clipboard::ClipboardReader;
use crate::model::Clip;
use crate::search::SearchEngine;
use crate::storage::StorageManager;

#[inline]
pub fn rgb(r: u8, g: u8, b: u8) -> COLORREF {
    (r as u32) | ((g as u32) << 8) | ((b as u32) << 16)
}

pub struct AppState {
    pub clips: Vec<Clip>,
    pub filtered_indices: Vec<usize>,
    pub search_query: String,
    pub selected_index: usize,
    pub last_active_hwnd: HWND,
    pub storage: StorageManager,
    pub is_visible: bool,
    pub quick_cycling: bool,
}

impl AppState {
    pub fn new(storage: StorageManager) -> Self {
        let clips = storage.load_clips();
        let filtered_indices = (0..clips.len()).collect();
        Self {
            clips,
            filtered_indices,
            search_query: String::new(),
            selected_index: 0,
            last_active_hwnd: std::ptr::null_mut(),
            storage,
            is_visible: false,
            quick_cycling: false,
        }
    }

    pub fn update_search(&mut self) {
        let results = SearchEngine::filter_clips(&self.clips, &self.search_query);
        self.filtered_indices = results.into_iter().map(|c| {
            self.clips.iter().position(|x| x.id == c.id).unwrap_or(0)
        }).collect();
        if self.selected_index >= self.filtered_indices.len() {
            self.selected_index = 0;
        }
    }

    pub fn add_clipboard_text(&mut self, text: String) {
        // Avoid duplicate of top clip
        if self.clips.first().map(|c| c.text_content == text).unwrap_or(false) {
            return;
        }

        let next_id = self.clips.iter().map(|c| c.id).max().unwrap_or(0) + 1;
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs();
        let new_clip = Clip::new_text(next_id, text, format!("{}", now));
        self.clips.insert(0, new_clip);
        self.storage.save_clips(&self.clips).ok();
        self.update_search();
    }

    pub fn add_clipboard_image(&mut self, bmp_bytes: Vec<u8>) {
        let next_id = self.clips.iter().map(|c| c.id).max().unwrap_or(0) + 1;
        let images_dir = self.storage.base_dir.join("images");
        std::fs::create_dir_all(&images_dir).ok();
        let image_file = images_dir.join(format!("clip_{}.bmp", next_id));
        if std::fs::write(&image_file, bmp_bytes).is_ok() {
            let now = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_secs();
            let new_clip = Clip::new_image(next_id, image_file.to_string_lossy().to_string(), format!("{}", now));
            self.clips.insert(0, new_clip);
            self.storage.save_clips(&self.clips).ok();
            self.update_search();
        }
    }

    pub fn toggle_pin(&mut self, clip_idx: usize) {
        if let Some(clip) = self.clips.get_mut(clip_idx) {
            clip.pinned = !clip.pinned;
            self.storage.save_clips(&self.clips).ok();
            self.update_search();
        }
    }
}

thread_local! {
    static GLOBAL_STATE: RefCell<Option<AppState>> = const { RefCell::new(None) };
}

pub struct MainWindow {
    pub hwnd: HWND,
}

impl MainWindow {
    pub fn create(app_state: AppState) -> Result<Self, String> {
        GLOBAL_STATE.with(|s| {
            *s.borrow_mut() = Some(app_state);
        });

        unsafe {
            let instance = GetModuleHandleW(std::ptr::null());
            let class_name = wide_str("DualClipV2WindowClass");

            let wnd_class = WNDCLASSW {
                style: CS_HREDRAW | CS_VREDRAW,
                lpfnWndProc: Some(wnd_proc),
                cbClsExtra: 0,
                cbWndExtra: 0,
                hInstance: instance,
                hIcon: std::ptr::null_mut(),
                hCursor: std::ptr::null_mut(),
                hbrBackground: std::ptr::null_mut(),
                lpszMenuName: std::ptr::null(),
                lpszClassName: class_name.as_ptr(),
            };

            RegisterClassW(&wnd_class);

            let screen_w = GetSystemMetrics(SM_CXSCREEN);
            let screen_h = GetSystemMetrics(SM_CYSCREEN);
            let win_w = 540;
            let win_h = 430;
            let win_x = (screen_w - win_w) / 2;
            let win_y = (screen_h - win_h) / 3;

            let hwnd = CreateWindowExW(
                WS_EX_TOPMOST | WS_EX_TOOLWINDOW,
                class_name.as_ptr(),
                wide_str("DualClip v2").as_ptr(),
                WS_POPUP,
                win_x,
                win_y,
                win_w,
                win_h,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                instance,
                std::ptr::null_mut(),
            );

            if hwnd.is_null() {
                return Err("Failed to create Win32 window".to_string());
            }

            // Register Hotkey and Clipboard listener
            ActionManager::register_summon_hotkey(hwnd);
            ClipboardReader::start_listener(hwnd);

            Ok(Self { hwnd })
        }
    }

    pub fn run_message_loop(&self) {
        unsafe {
            let mut msg: MSG = std::mem::zeroed();
            while GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) > 0 {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }
    }
}

unsafe extern "system" fn wnd_proc(
    hwnd: HWND,
    msg: u32,
    w_param: WPARAM,
    l_param: LPARAM,
) -> LRESULT {
    match msg {
        WM_CLIPBOARDUPDATE => {
            if let Some(text) = ClipboardReader::get_text() {
                GLOBAL_STATE.with(|s| {
                    if let Some(ref mut state) = *s.borrow_mut() {
                        state.add_clipboard_text(text);
                    }
                });
                InvalidateRect(hwnd, std::ptr::null(), 0);
            } else if let Some(bmp_bytes) = ClipboardReader::get_image_bmp() {
                GLOBAL_STATE.with(|s| {
                    if let Some(ref mut state) = *s.borrow_mut() {
                        state.add_clipboard_image(bmp_bytes);
                    }
                });
                InvalidateRect(hwnd, std::ptr::null(), 0);
            }
            0
        }
        WM_HOTKEY => {
            if w_param as i32 == HOTKEY_SUMMON_ID {
                GLOBAL_STATE.with(|s| {
                    if let Some(ref mut state) = *s.borrow_mut() {
                        if !state.is_visible {
                            state.last_active_hwnd = GetForegroundWindow();
                            state.search_query.clear();
                            state.selected_index = 0;
                            state.update_search();
                            state.is_visible = true;
                            state.quick_cycling = true;
                            ShowWindow(hwnd, SW_SHOW);
                            SetForegroundWindow(hwnd);
                        } else {
                            // Quick-cycle to next item!
                            state.quick_cycling = true;
                            if !state.filtered_indices.is_empty() {
                                state.selected_index =
                                    (state.selected_index + 1) % state.filtered_indices.len();
                            }
                        }
                    }
                });
                InvalidateRect(hwnd, std::ptr::null(), 0);
            }
            0
        }
        WM_KEYUP => {
            let key = w_param as u16;
            let mut paste_action = None;

            if key == VK_CONTROL || key == VK_SHIFT {
                GLOBAL_STATE.with(|s| {
                    if let Some(ref mut state) = *s.borrow_mut() {
                        if state.quick_cycling && state.is_visible {
                            state.quick_cycling = false;
                            if let Some(&clip_idx) = state.filtered_indices.get(state.selected_index) {
                                if let Some(clip) = state.clips.get(clip_idx) {
                                    paste_action = Some((clip.clone(), state.last_active_hwnd));
                                    state.is_visible = false;
                                    ShowWindow(hwnd, SW_HIDE);
                                }
                            }
                        }
                    }
                });
            }

            if let Some((clip, target_hwnd)) = paste_action {
                execute_paste(clip, target_hwnd);
            }
            0
        }
        WM_KEYDOWN => {
            let key = w_param as u16;
            let mut paste_action = None;

            GLOBAL_STATE.with(|s| {
                if let Some(ref mut state) = *s.borrow_mut() {
                    let is_ctrl = GetKeyState(VK_CONTROL as i32) < 0;

                    match key {
                        VK_ESCAPE => {
                            state.is_visible = false;
                            state.quick_cycling = false;
                            ShowWindow(hwnd, SW_HIDE);
                        }
                        VK_DOWN => {
                            state.quick_cycling = false;
                            if !state.filtered_indices.is_empty() {
                                state.selected_index = (state.selected_index + 1)
                                    .min(state.filtered_indices.len() - 1);
                                InvalidateRect(hwnd, std::ptr::null(), 0);
                            }
                        }
                        VK_UP => {
                            state.quick_cycling = false;
                            if !state.filtered_indices.is_empty() {
                                state.selected_index = state.selected_index.saturating_sub(1);
                                InvalidateRect(hwnd, std::ptr::null(), 0);
                            }
                        }
                        VK_RETURN => {
                            state.quick_cycling = false;
                            if let Some(&clip_idx) =
                                state.filtered_indices.get(state.selected_index)
                            {
                                if let Some(clip) = state.clips.get(clip_idx) {
                                    paste_action =
                                        Some((clip.clone(), state.last_active_hwnd));
                                    state.is_visible = false;
                                    ShowWindow(hwnd, SW_HIDE);
                                }
                            }
                        }
                        VK_BACK => {
                            state.quick_cycling = false;
                            if !state.search_query.is_empty() {
                                state.search_query.pop();
                                state.update_search();
                                InvalidateRect(hwnd, std::ptr::null(), 0);
                            }
                        }
                        // 'P' key for Toggle Pin (Ctrl+P or when query is empty)
                        0x50 => {
                            if is_ctrl || state.search_query.is_empty() {
                                if let Some(&clip_idx) = state.filtered_indices.get(state.selected_index) {
                                    state.toggle_pin(clip_idx);
                                    InvalidateRect(hwnd, std::ptr::null(), 0);
                                }
                            }
                        }
                        0x31..=0x39 => {
                            // Quick number keys 1..9 (when search query is empty)
                            if state.search_query.is_empty() {
                                let digit_idx = (key - 0x31) as usize;
                                if let Some(&clip_idx) = state.filtered_indices.get(digit_idx) {
                                    if let Some(clip) = state.clips.get(clip_idx) {
                                        paste_action =
                                            Some((clip.clone(), state.last_active_hwnd));
                                        state.is_visible = false;
                                        ShowWindow(hwnd, SW_HIDE);
                                    }
                                }
                            }
                        }
                        _ => {}
                    }
                }
            });

            if let Some((clip, target_hwnd)) = paste_action {
                execute_paste(clip, target_hwnd);
            }
            0
        }
        WM_CHAR => {
            let ch = w_param as u16;
            let is_ctrl = GetKeyState(VK_CONTROL as i32) < 0;

            // Filter printable chars (excluding backspace/esc/return/ctrl chars)
            if ch >= 32 && ch != 127 && !is_ctrl {
                if let Some(c) = char::from_u32(ch as u32) {
                    GLOBAL_STATE.with(|s| {
                        if let Some(ref mut state) = *s.borrow_mut() {
                            state.quick_cycling = false;
                            state.search_query.push(c);
                            state.update_search();
                            InvalidateRect(hwnd, std::ptr::null(), 0);
                        }
                    });
                }
            }
            0
        }
        WM_LBUTTONDOWN => {
            let x = (l_param & 0xFFFF) as i16 as i32;
            let y = (l_param >> 16) as i16 as i32;
            let mut paste_action = None;

            // Header is top 54px; rows start at y=56, each 46px
            if y >= 56 {
                let row_idx = ((y - 56) / 46) as usize;
                GLOBAL_STATE.with(|s| {
                    if let Some(ref mut state) = *s.borrow_mut() {
                        if let Some(&clip_idx) = state.filtered_indices.get(row_idx) {
                            if x <= 52 {
                                // Clicked badge/star -> toggle pin
                                state.toggle_pin(clip_idx);
                                InvalidateRect(hwnd, std::ptr::null(), 0);
                            } else if let Some(clip) = state.clips.get(clip_idx) {
                                paste_action =
                                    Some((clip.clone(), state.last_active_hwnd));
                                state.is_visible = false;
                                ShowWindow(hwnd, SW_HIDE);
                            }
                        }
                    }
                });
            }

            if let Some((clip, target_hwnd)) = paste_action {
                execute_paste(clip, target_hwnd);
            }
            0
        }
        WM_KILLFOCUS => {
            GLOBAL_STATE.with(|s| {
                if let Some(ref mut state) = *s.borrow_mut() {
                    if state.is_visible {
                        state.is_visible = false;
                        state.quick_cycling = false;
                        ShowWindow(hwnd, SW_HIDE);
                    }
                }
            });
            0
        }
        WM_PAINT => {
            let mut ps: PAINTSTRUCT = std::mem::zeroed();
            let hdc = BeginPaint(hwnd, &mut ps);

            let mut rect: RECT = std::mem::zeroed();
            GetClientRect(hwnd, &mut rect);
            let width = rect.right - rect.left;
            let height = rect.bottom - rect.top;

            // Double buffering for 0 flicker
            let mem_dc = CreateCompatibleDC(hdc);
            let mem_bmp = CreateCompatibleBitmap(hdc, width, height);
            let old_bmp = SelectObject(mem_dc, mem_bmp);

            // Background zinc-950
            let bg_brush = CreateSolidBrush(rgb(18, 18, 22));
            FillRect(mem_dc, &rect, bg_brush);
            DeleteObject(bg_brush);

            GLOBAL_STATE.with(|s| {
                if let Some(ref state) = *s.borrow() {
                    render_ui(mem_dc, width, height, state);
                }
            });

            BitBlt(hdc, 0, 0, width, height, mem_dc, 0, 0, SRCCOPY);

            SelectObject(mem_dc, old_bmp);
            DeleteObject(mem_bmp);
            DeleteDC(mem_dc);

            EndPaint(hwnd, &ps);
            0
        }
        WM_DESTROY => {
            ClipboardReader::stop_listener(hwnd);
            ActionManager::unregister_summon_hotkey(hwnd);
            PostQuitMessage(0);
            0
        }
        _ => DefWindowProcW(hwnd, msg, w_param, l_param),
    }
}

fn execute_paste(clip: Clip, target_hwnd: HWND) {
    if clip.is_image {
        if let Some(ref path) = clip.image_path {
            if let Ok(bytes) = std::fs::read(path) {
                ClipboardReader::set_image_bmp(&bytes);
            }
        }
    } else {
        ClipboardReader::set_text(&clip.text_content);
    }
    ActionManager::simulate_paste(target_hwnd);
}

unsafe fn render_ui(dc: windows_sys::Win32::Graphics::Gdi::HDC, width: i32, height: i32, state: &AppState) {
    SetBkMode(dc, TRANSPARENT as i32);

    // Font creation
    let font_name = wide_str("Segoe UI");
    let font_regular = CreateFontW(
        -14, 0, 0, 0, FW_NORMAL as i32, 0, 0, 0,
        DEFAULT_CHARSET as u32, OUT_DEFAULT_PRECIS as u32, 0, CLEARTYPE_QUALITY as u32, 0,
        font_name.as_ptr(),
    );
    let font_bold = CreateFontW(
        -14, 0, 0, 0, FW_BOLD as i32, 0, 0, 0,
        DEFAULT_CHARSET as u32, OUT_DEFAULT_PRECIS as u32, 0, CLEARTYPE_QUALITY as u32, 0,
        font_name.as_ptr(),
    );
    let font_small = CreateFontW(
        -11, 0, 0, 0, FW_NORMAL as i32, 0, 0, 0,
        DEFAULT_CHARSET as u32, OUT_DEFAULT_PRECIS as u32, 0, CLEARTYPE_QUALITY as u32, 0,
        font_name.as_ptr(),
    );

    // 1. Search Box Header
    let search_rect = RECT {
        left: 12,
        top: 10,
        right: width - 12,
        bottom: 46,
    };
    let search_bg = CreateSolidBrush(rgb(30, 30, 36));
    FillRect(dc, &search_rect, search_bg);
    DeleteObject(search_bg);

    SelectObject(dc, font_regular);
    let mut search_text_rect = RECT {
        left: 24,
        top: 10,
        right: width - 24,
        bottom: 46,
    };

    if state.search_query.is_empty() {
        SetTextColor(dc, rgb(113, 113, 122)); // zinc-500
        let placeholder = wide_str("Type to search... (Ctrl+Shift+V to cycle)");
        DrawTextW(
            dc,
            placeholder.as_ptr(),
            placeholder.len() as i32 - 1,
            &mut search_text_rect,
            DT_LEFT | DT_VCENTER | DT_SINGLELINE | DT_NOPREFIX,
        );
    } else {
        SetTextColor(dc, rgb(244, 244, 245)); // zinc-100
        let query_w = wide_str(&format!("{}|", state.search_query));
        DrawTextW(
            dc,
            query_w.as_ptr(),
            query_w.len() as i32 - 1,
            &mut search_text_rect,
            DT_LEFT | DT_VCENTER | DT_SINGLELINE | DT_NOPREFIX,
        );
    }

    // 2. Clips List
    let start_y = 54;
    let row_height = 46;
    let visible_rows = 7;

    for i in 0..visible_rows {
        if i >= state.filtered_indices.len() {
            break;
        }

        let is_selected = i == state.selected_index;
        let row_top = start_y + (i as i32 * row_height);
        let row_rect = RECT {
            left: 12,
            top: row_top,
            right: width - 12,
            bottom: row_top + row_height - 4,
        };

        // Row background
        let row_bg = if is_selected {
            CreateSolidBrush(rgb(43, 45, 66)) // Dark accent indigo-slate
        } else {
            CreateSolidBrush(rgb(24, 24, 30))
        };
        FillRect(dc, &row_rect, row_bg);
        DeleteObject(row_bg);

        let clip_idx = state.filtered_indices[i];
        let clip = &state.clips[clip_idx];

        // Badge [1]..[9], [★], or [IMG]
        SelectObject(dc, font_bold);
        SetTextColor(dc, if clip.pinned {
            rgb(251, 191, 36) // Gold star
        } else if clip.is_image {
            rgb(168, 85, 247) // Purple for images
        } else if is_selected {
            rgb(99, 102, 241)
        } else {
            rgb(161, 161, 170)
        });

        let badge_text = if clip.pinned {
            wide_str("[★]")
        } else if clip.is_image {
            wide_str("[IMG]")
        } else if i < 9 {
            wide_str(&format!("[{}]", i + 1))
        } else {
            wide_str(" • ")
        };
        let mut badge_rect = RECT {
            left: 20,
            top: row_top,
            right: 58,
            bottom: row_top + row_height - 4,
        };
        DrawTextW(
            dc,
            badge_text.as_ptr(),
            badge_text.len() as i32 - 1,
            &mut badge_rect,
            DT_LEFT | DT_VCENTER | DT_SINGLELINE,
        );

        // Content preview with keyword highlighting
        let clean_content: String = if clip.is_image {
            format!("Image Clip #{} ({})", clip.id, clip.image_path.as_deref().unwrap_or("bitmap"))
        } else {
            clip.text_content
                .lines()
                .map(|l| l.trim())
                .filter(|l| !l.is_empty())
                .collect::<Vec<&str>>()
                .join(" ")
        };

        let query = state.search_query.trim().to_lowercase();
        let lower_content = clean_content.to_lowercase();

        if !query.is_empty() && lower_content.contains(&query) {
            // Highlight matching keyword
            if let Some(match_idx) = lower_content.find(&query) {
                let prefix = &clean_content[..match_idx];
                let matched = &clean_content[match_idx..match_idx + query.len()];
                let suffix = &clean_content[match_idx + query.len()..];

                let mut current_x = 62;

                // 1. Prefix
                if !prefix.is_empty() {
                    SelectObject(dc, font_regular);
                    SetTextColor(dc, if is_selected { rgb(255, 255, 255) } else { rgb(228, 228, 231) });
                    let p_w = wide_str(prefix);
                    let mut calc_r = RECT { left: 0, top: 0, right: 0, bottom: 0 };
                    DrawTextW(dc, p_w.as_ptr(), p_w.len() as i32 - 1, &mut calc_r, DT_CALCRECT | DT_SINGLELINE | DT_NOPREFIX);
                    let seg_w = calc_r.right - calc_r.left;

                    let mut draw_r = RECT { left: current_x, top: row_top, right: current_x + seg_w, bottom: row_top + row_height - 4 };
                    DrawTextW(dc, p_w.as_ptr(), p_w.len() as i32 - 1, &mut draw_r, DT_LEFT | DT_VCENTER | DT_SINGLELINE | DT_NOPREFIX);
                    current_x += seg_w;
                }

                // 2. Matched Keyword (Highlighted in vibrant gold/amber)
                SelectObject(dc, font_bold);
                SetTextColor(dc, rgb(251, 191, 36));
                let m_w = wide_str(matched);
                let mut calc_m = RECT { left: 0, top: 0, right: 0, bottom: 0 };
                DrawTextW(dc, m_w.as_ptr(), m_w.len() as i32 - 1, &mut calc_m, DT_CALCRECT | DT_SINGLELINE | DT_NOPREFIX);
                let seg_m_w = calc_m.right - calc_m.left;

                let mut draw_m = RECT { left: current_x, top: row_top, right: current_x + seg_m_w, bottom: row_top + row_height - 4 };
                DrawTextW(dc, m_w.as_ptr(), m_w.len() as i32 - 1, &mut draw_m, DT_LEFT | DT_VCENTER | DT_SINGLELINE | DT_NOPREFIX);
                current_x += seg_m_w;

                // 3. Suffix
                if !suffix.is_empty() {
                    SelectObject(dc, font_regular);
                    SetTextColor(dc, if is_selected { rgb(255, 255, 255) } else { rgb(228, 228, 231) });
                    let s_w = wide_str(suffix);
                    let mut draw_s = RECT { left: current_x, top: row_top, right: width - 24, bottom: row_top + row_height - 4 };
                    DrawTextW(dc, s_w.as_ptr(), s_w.len() as i32 - 1, &mut draw_s, DT_LEFT | DT_VCENTER | DT_SINGLELINE | DT_END_ELLIPSIS | DT_NOPREFIX);
                }
            }
        } else {
            // Normal render
            SelectObject(dc, font_regular);
            SetTextColor(dc, if is_selected { rgb(255, 255, 255) } else { rgb(228, 228, 231) });
            let content_w = wide_str(&clean_content);
            let mut content_rect = RECT {
                left: 62,
                top: row_top,
                right: width - 24,
                bottom: row_top + row_height - 4,
            };
            DrawTextW(
                dc,
                content_w.as_ptr(),
                content_w.len() as i32 - 1,
                &mut content_rect,
                DT_LEFT | DT_VCENTER | DT_SINGLELINE | DT_END_ELLIPSIS | DT_NOPREFIX,
            );
        }
    }

    // 3. Footer Bar
    SelectObject(dc, font_small);
    SetTextColor(dc, rgb(113, 113, 122));
    let mut footer_rect = RECT {
        left: 16,
        top: height - 26,
        right: width - 16,
        bottom: height - 6,
    };
    let footer_text = wide_str("↑↓ Navigate   ↵ Enter Paste   Ctrl+P Pin   Esc Dismiss   1-9 Quick Jump");
    DrawTextW(
        dc,
        footer_text.as_ptr(),
        footer_text.len() as i32 - 1,
        &mut footer_rect,
        DT_LEFT | DT_VCENTER | DT_SINGLELINE | DT_NOPREFIX,
    );

    // Clean up fonts
    DeleteObject(font_regular);
    DeleteObject(font_bold);
    DeleteObject(font_small);
}

fn wide_str(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}
