#![windows_subsystem = "windows"]
#![allow(dead_code)]

mod action;
mod clipboard;
mod model;
mod search;
mod storage;
mod tray;
mod window;

use clipboard::ClipboardReader;
use model::Clip;
use search::SearchEngine;
use storage::StorageManager;
use window::{AppState, MainWindow};
use std::path::PathBuf;

fn main() {
    // Attach to parent console if run from CLI/tests so output prints normally
    unsafe {
        windows_sys::Win32::System::Console::AttachConsole(0xFFFFFFFF);
    }

    let args: Vec<String> = std::env::args().collect();
    let is_headless_test = args.iter().any(|a| a == "--headless-test" || a == "--smoke" || a == "--test");

    let app_dir = dirs_fallback();
    let storage = StorageManager::new(app_dir.clone());

    if is_headless_test {
        run_headless_verification(storage);
        return;
    }

    println!("=====================================================");
    println!("   DUALCLIP v2.0 (NATIVE RUST ENGINE)");
    println!("   Shortcut: Ctrl + Shift + V (Summon & Quick-Cycle)");
    println!("=====================================================");
    println!("[INIT] Data directory: {:?}", app_dir);

    let mut state = AppState::new(storage);
    println!("[STORAGE] Loaded {} clips from history", state.clips.len());

    // Check if initial clipboard text exists
    if let Some(text) = ClipboardReader::get_text() {
        println!("[CLIPBOARD] Initial Windows clipboard: {:?}", text.trim().chars().take(40).collect::<String>());
        state.add_clipboard_text(text);
    }

    match MainWindow::create(state) {
        Ok(win) => {
            println!("[UI] Native window and message loop initialized. Listening for hotkeys...");
            win.run_message_loop();
        }
        Err(err) => {
            eprintln!("[ERROR] Failed to create native window: {}", err);
            std::process::exit(1);
        }
    }
}

fn run_headless_verification(storage: StorageManager) {
    println!("[TEST] Running DualClip v2 Headless Verification Suite...");

    // 1. Model & Search verification
    let mut clips = vec![
        Clip::new_text(1, "https://github.com/rust-lang/rust".to_string(), "1000".to_string()),
        Clip::new_text(2, "SELECT * FROM users WHERE active = 1;".to_string(), "1001".to_string()),
        Clip::new_text(3, "cargo build --release".to_string(), "1002".to_string()),
    ];
    clips[1].pinned = true;

    // Search query "users"
    let res = SearchEngine::filter_clips(&clips, "users");
    assert_eq!(res.len(), 1);
    assert_eq!(res[0].id, 2);
    println!("  [PASS] SearchEngine query filtering");

    // Pin priority check
    let res_all = SearchEngine::filter_clips(&clips, "");
    assert_eq!(res_all.len(), 3);
    assert_eq!(res_all[0].id, 2, "Pinned clip must be ranked first");
    println!("  [PASS] Pin prioritization over recency");

    // 2. Storage roundtrip
    storage.save_clips(&clips).expect("Storage save failed");
    let loaded = storage.load_clips();
    assert_eq!(loaded.len(), 3);
    assert_eq!(loaded[0].text_content, clips[0].text_content);
    println!("  [PASS] StorageManager serialization and atomic load");

    // 3. State management & deduplication
    let mut state = AppState::new(storage);
    let initial_count = state.clips.len();
    state.add_clipboard_text("Duplicate Test String".to_string());
    assert_eq!(state.clips.len(), initial_count + 1);
    // Add identical string again -> should deduplicate
    state.add_clipboard_text("Duplicate Test String".to_string());
    assert_eq!(state.clips.len(), initial_count + 1, "Duplicate clipboard copy must be ignored");
    println!("  [PASS] Clipboard deduplication logic");

    // 4. Clipboard API check (read/write roundtrip)
    let test_token = format!("__DUALCLIP_TEST_TOKEN_{}__", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos());
    assert!(ClipboardReader::set_text(&test_token), "SetClipboardData failed");
    let read_back = ClipboardReader::get_text();
    assert_eq!(read_back, Some(test_token), "Clipboard roundtrip text did not match");
    println!("  [PASS] Win32 SetClipboardData / GetClipboardData roundtrip");

    // 5. Pin toggle and search re-indexing check
    assert_eq!(state.clips[0].pinned, false);
    state.toggle_pin(0);
    assert_eq!(state.clips[0].pinned, true, "Pin toggle failed to update state");
    state.toggle_pin(0);
    assert_eq!(state.clips[0].pinned, false, "Pin un-toggle failed");
    println!("  [PASS] Pin/unpin toggle and persistent re-indexing");

    // 6. Image BMP capture and storage check
    let bmp = make_minimal_bmp();
    assert!(ClipboardReader::set_image_bmp(&bmp), "SetClipboardData CF_DIB failed");
    std::thread::sleep(std::time::Duration::from_millis(25));
    let read_image = ClipboardReader::get_image_bmp();
    assert!(read_image.is_some(), "GetClipboardData CF_DIB returned None");
    assert_eq!(&read_image.unwrap()[0..2], b"BM", "Read image is not valid BMP");

    let count_before_img = state.clips.len();
    state.add_clipboard_image(bmp);
    assert_eq!(state.clips.len(), count_before_img + 1);
    assert!(state.clips[0].is_image);
    assert!(state.clips[0].image_path.is_some());
    let img_path = state.clips[0].image_path.clone().unwrap();
    assert!(std::path::Path::new(&img_path).exists(), "Saved image file must exist on disk");
    println!("  [PASS] Win32 CF_DIB image capture, thumbnail storage, and clip integration");

    // 7. Clip deletion and image file cleanup check
    assert!(state.delete_clip(0), "delete_clip returned false");
    assert!(!std::path::Path::new(&img_path).exists(), "Deleted clip's image file must be removed from disk");
    println!("  [PASS] Single clip deletion and disk file cleanup");

    // 8. History pruning / retention limit check
    for i in 1..=10 {
        state.add_clipboard_text(format!("Retention Clip #{}", i));
    }
    state.clips[0].pinned = true; // Pin top clip
    state.prune_history(3); // Keep 3 unpinned + all pinned
    let unpinned_remaining = state.clips.iter().filter(|c| !c.pinned).count();
    assert!(unpinned_remaining <= 3, "unpinned clips exceeded retention limit");
    assert!(state.clips.iter().any(|c| c.pinned), "Pinned clips must never be pruned");
    println!("  [PASS] History pruning and retention capping (pinned protection)");

    // 9. Clear unpinned clips check
    state.clear_unpinned();
    assert!(state.clips.iter().all(|c| c.pinned), "Only pinned clips may remain after clear_unpinned");
    println!("  [PASS] Clear unpinned history");

    // 10. Empty search & bounds check
    state.search_query = "non_existent_query_token_12345".to_string();
    state.update_search();
    assert_eq!(state.filtered_indices.len(), 0);
    assert_eq!(state.selected_index, 0);
    println!("  [PASS] Search boundary safety and empty state handling");

    println!("=====================================================");
    println!("  ALL 10 HEADLESS VERIFICATION TESTS PASSED (100% OK)");
    println!("=====================================================");
}

fn make_minimal_bmp() -> Vec<u8> {
    // 2x2 24bpp BMP (70 bytes total)
    let mut bmp = Vec::with_capacity(70);
    bmp.extend_from_slice(b"BM");
    bmp.extend_from_slice(&70u32.to_le_bytes()); // file size
    bmp.extend_from_slice(&0u32.to_le_bytes()); // reserved
    bmp.extend_from_slice(&54u32.to_le_bytes()); // off bits = 14 + 40 = 54
    // BITMAPINFOHEADER (40 bytes)
    bmp.extend_from_slice(&40u32.to_le_bytes()); // biSize
    bmp.extend_from_slice(&2i32.to_le_bytes()); // biWidth
    bmp.extend_from_slice(&2i32.to_le_bytes()); // biHeight
    bmp.extend_from_slice(&1u16.to_le_bytes()); // biPlanes
    bmp.extend_from_slice(&24u16.to_le_bytes()); // biBitCount
    bmp.extend_from_slice(&0u32.to_le_bytes()); // biCompression
    bmp.extend_from_slice(&16u32.to_le_bytes()); // biSizeImage
    bmp.extend_from_slice(&2835i32.to_le_bytes()); // biXPelsPerMeter
    bmp.extend_from_slice(&2835i32.to_le_bytes()); // biYPelsPerMeter
    bmp.extend_from_slice(&0u32.to_le_bytes()); // biClrUsed
    bmp.extend_from_slice(&0u32.to_le_bytes()); // biClrImportant
    // Pixel data (16 bytes)
    bmp.resize(70, 0xFF);
    bmp
}

fn dirs_fallback() -> PathBuf {
    if let Ok(appdata) = std::env::var("LOCALAPPDATA") {
        PathBuf::from(appdata).join("DualClipV2")
    } else {
        PathBuf::from(".dualclip_v2")
    }
}
