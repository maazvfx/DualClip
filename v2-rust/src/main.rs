#![allow(dead_code)]

mod action;
mod clipboard;
mod model;
mod search;
mod storage;
mod window;

use clipboard::ClipboardReader;
use model::Clip;
use search::SearchEngine;
use storage::StorageManager;
use window::{AppState, MainWindow};
use std::path::PathBuf;

fn main() {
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

    println!("=====================================================");
    println!("  ALL HEADLESS VERIFICATION TESTS PASSED (100% OK)");
    println!("=====================================================");
}

fn dirs_fallback() -> PathBuf {
    if let Ok(appdata) = std::env::var("LOCALAPPDATA") {
        PathBuf::from(appdata).join("DualClipV2")
    } else {
        PathBuf::from(".dualclip_v2")
    }
}
