use windows_sys::Win32::Foundation::HWND;
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
    RegisterHotKey, SendInput, UnregisterHotKey, INPUT, INPUT_0, INPUT_KEYBOARD,
    KEYBDINPUT, KEYEVENTF_KEYUP, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT, VK_CONTROL,
};
use windows_sys::Win32::UI::WindowsAndMessaging::SetForegroundWindow;

pub const HOTKEY_SUMMON_ID: i32 = 1001;
pub const VK_V: u16 = 0x56;

pub struct ActionManager;

impl ActionManager {
    /// Register the global summon hotkey (Ctrl + Shift + V)
    pub fn register_summon_hotkey(hwnd: HWND) -> bool {
        unsafe {
            RegisterHotKey(
                hwnd,
                HOTKEY_SUMMON_ID,
                MOD_CONTROL | MOD_SHIFT | MOD_NOREPEAT,
                VK_V as u32,
            ) != 0
        }
    }

    /// Unregister the summon hotkey
    pub fn unregister_summon_hotkey(hwnd: HWND) {
        unsafe {
            UnregisterHotKey(hwnd, HOTKEY_SUMMON_ID);
        }
    }

    /// Synthesize Ctrl+V keypresses into the target active window
    pub fn simulate_paste(target_hwnd: HWND) {
        unsafe {
            if !target_hwnd.is_null() {
                SetForegroundWindow(target_hwnd);
                // Give Windows a moment to shift focus
                std::thread::sleep(std::time::Duration::from_millis(25));
            }

            let mut inputs: [INPUT; 4] = [
                // Ctrl down
                INPUT {
                    r#type: INPUT_KEYBOARD,
                    Anonymous: INPUT_0 {
                        ki: KEYBDINPUT {
                            wVk: VK_CONTROL,
                            wScan: 0,
                            dwFlags: 0,
                            time: 0,
                            dwExtraInfo: 0,
                        },
                    },
                },
                // V down
                INPUT {
                    r#type: INPUT_KEYBOARD,
                    Anonymous: INPUT_0 {
                        ki: KEYBDINPUT {
                            wVk: VK_V,
                            wScan: 0,
                            dwFlags: 0,
                            time: 0,
                            dwExtraInfo: 0,
                        },
                    },
                },
                // V up
                INPUT {
                    r#type: INPUT_KEYBOARD,
                    Anonymous: INPUT_0 {
                        ki: KEYBDINPUT {
                            wVk: VK_V,
                            wScan: 0,
                            dwFlags: KEYEVENTF_KEYUP,
                            time: 0,
                            dwExtraInfo: 0,
                        },
                    },
                },
                // Ctrl up
                INPUT {
                    r#type: INPUT_KEYBOARD,
                    Anonymous: INPUT_0 {
                        ki: KEYBDINPUT {
                            wVk: VK_CONTROL,
                            wScan: 0,
                            dwFlags: KEYEVENTF_KEYUP,
                            time: 0,
                            dwExtraInfo: 0,
                        },
                    },
                },
            ];

            SendInput(
                inputs.len() as u32,
                inputs.as_mut_ptr(),
                std::mem::size_of::<INPUT>() as i32,
            );
        }
    }
}
