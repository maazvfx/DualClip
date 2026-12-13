# DualClip End-to-End Test Report

Date: 2026-12-13
Build tested: `bin/Release/net10.0-windows` (Release, freshly built)
Test style: shipped UI run in Chromium with the built-in demo mock + the real Release app driven through hotkeys/second-instance wake + direct SQLite checks of the live DB.

---

## Fix pass (same day)

All four items below were fixed and re-verified after this report:

1. `keyboard.js` no longer references `openCustomSelects`; it queries `.custom-dropdown-menu.open`. Escape now closes Settings and the preview modal, and no longer throws (demo console clean).
2. `actions.js` export lines removed — boot console is clean.
3. Burger menu: `menu.scrollTop = 0` on open (verified 130 → 0) and `max-height: min(210px, calc(100vh - 60px))` (at a 260 px high viewport the menu is 200 px and ends 25 px above the bottom edge, no clipping).
4. Preview footer now reads `~1 word • 1 line` for single items and stays plural otherwise.

## Verdict

**Not green.** 2 real bugs (1 high, 1 low) plus several UI polish issues. Everything else passed.

| # | Result | Area |
|---|--------|------|
| 1 | PASS | JS syntax + Release build |
| 2 | PASS | Text/image capture, thumbnails |
| 3 | PASS | Usage tracking ON / OFF |
| 4 | FAIL | **Escape key broken (high)** |
| 5 | FAIL | **Boot console error: executePasteDelete (low)** |
| 6 | PASS | Clip menu, pinning |
| 7 | WARN | Copy as Plain Text hidden behind Advanced |
| 8 | PASS | Burger menu order + hints |
| 9 | WARN | Burger menu scroll/height issues |
| 10 | PASS | Tray menu contents + dark theme (code) |
| 11 | WARN | Preview footer grammar |
| 12 | PASS | Preview padding at 660×520 |
| 13 | PASS | Settings defaults |
| 14 | WARN | Auto-Sort naming |
| 15 | NOT VERIFIED | External drag ghost, tray icon visuals, animation smoothness |

---

## 1. Build & syntax — PASS

- `node --check` on all **28** files in `ui/js/`: 0 failures.
- `dotnet build DualClip.csproj -c Release`: **0 Warning(s), 0 Error(s)**, 10.6 s.

## 2. Capture + thumbnails — PASS

- Plain text copied → new row `id 8381`, `track=manual`.
- Image copied (120×80 teal test bitmap) → row `id 8383`: `is_image=1`, `120 × 80`, `1 KB PNG`.
- Thumbnail written to `%APPDATA%\DualClip\images\thumbs\4D64…770.jpg` (1 620 bytes).
- DB now stores the short form `thumbs/<hash>.jpg`; the host rewrites it to `https://images.example/thumbs/<name>` at RPC time (`MainForm.cs:2795`) and `images.example` is mapped to the images folder (`MainForm.cs:1801`). The URL in the test script is correct, not a placeholder.
- Older clips still carry `data:image/jpeg;base64,…` thumbnails — both shapes are handled by `state.js` / `render.js`.

## 3. Usage tracking — PASS

Track Usage Stats **ON**:
- Selected top clip, pressed Enter → `use_count 0 → 1`, `last_pasted_at` set, one new `paste_events` row.

Track Usage Stats **OFF** (set `TrackStats=false` in `settings.json`, restarted):
- Pasted the same clip → `use_count` stayed `1`, `last_pasted_at` unchanged, `paste_events` count unchanged.
- `last_used_at` and `sort_rank` still moved (correct: ordering without stats).
- Setting restored to `true` afterwards.

**Reset Usage Stats: not run live** — it would wipe the real 578 lifetime pastes. Verified by code only: `UPDATE clips SET use_count = 0, last_pasted_at = NULL; DELETE FROM paste_events;` (`DatabaseService.cs:1236`), UI path `reset_usage_stats` → dashboard re-render.

## 4. FAIL (high) — Escape key is broken

`ui/js/keyboard.js:217`

```js
if (openCustomSelects.length > 0) {
```

`openCustomSelects` is referenced twice (lines 217 and 221) but is declared nowhere in the project. Every Escape that reaches this branch throws:

`Uncaught ReferenceError: openCustomSelects is not defined`

Because the throw happens mid-handler, everything after it is skipped:
- Escape no longer closes **Settings**.
- Escape no longer closes the preview modal.
- Escape no longer hides the window.

Reproduced two ways:
- Demo UI: Settings open + Esc → console error, `settingsView` stays `flex`.
- Real app: window visible + Esc → window still `vis=True` after the keypress.

Introduced by commit `6f463c6` ("Remove Recent Searches instead of leaving it toggled off"). Escape still works when a context menu / pill menu / filter dropdown is open, because those return earlier.

Fix: delete the dead `openCustomSelects` block, or declare `const openCustomSelects = [];` — the `closeAllCustomSelects()` branch already handles the real work.

## 5. FAIL (low) — Boot console error

`ui/js/list/actions.js:1359` and `:1375`

```js
window.executePasteDelete = executePasteDelete;
...
executePasteDelete,
```

The function was deleted in commit `76a334c` ("Move Copy as Plain Text into Transform & Paste submenu and remove Paste and Delete") but two exports remain, so every start throws `ReferenceError: executePasteDelete is not defined` and `window.DC.actions.executePasteDelete` is undefined.

Confirmed the shipped `bin/Release/net10.0-windows/ui/js/*` copies contain both bad lines.

Fix: delete both export lines.

## 6. Clip menu & pinning — PASS

Menu: `Paste · Copy · Preview and Edit… · Transform & Paste › · Move to Collection › · Pin to Top/Unpin · Add to Favorites · Delete Clip`.

- "Paste and Delete" is gone from the menu. It still appears once in the **Shortcuts guide** as the Ctrl+Enter key description — correct.
- Pin label flips (`Pin to Top` / `Unpin`) and works for multi-selection (`actions.js`).
- Pinned group renders at the top (`render.js:958` / `:995`); demo shows `PINNED` first.
- No pin icon on clip rows — rows only show the favourite star.

## 7. WARN — Copy as Plain Text only exists when Advanced is ON

"Copy as Plain Text" sits inside **Transform & Paste** as required, but `advanced.css` hides the whole submenu when `data-adv-transforms="off"`, and Advanced / Power Features default to OFF. So by default that menu entry is unreachable; only the plain-copy shortcut (`dualclip_plain_copy_shortcut_enabled`, default on) remains.

Verified the submenu renders correctly with Advanced → Text Transforms on: `Copy as Plain Text / Remove Extra Spaces / Join Into One Line / UPPERCASE / lowercase / Title Case / camelCase / snake_case / kebab-case / More ›`.

Decision needed: either keep plain copy inside the gated submenu (and accept it is hidden by default), or leave it gated but always visible.

## 8. Burger menu — PASS on order

Standard and compact both show, in order:
`Switch to Compact/Standard · Always on Top (Ctrl+E) · Sidebar View · Preview Sidebar (Ctrl+Q) · Refresh · Settings · PAUSE CAPTURE (Until I Resume, For 5/15/30 Minutes, For 1 Hour) · Test Deep Sleep`.

Refresh and Settings are above Pause Capture, hints render cleanly, Test Deep Sleep is present.

## 9. WARN — Burger menu sizing

- `.compact-menu-dropdown` has a fixed `max-height: 210px`. In Standard mode the content is ~338 px tall, so the menu always shows a scrollbar and the timed pause options + Test Deep Sleep sit below the fold.
- `openMenu()` never resets `menu.scrollTop`. Reopening the menu restores the last scroll position, so it can open in the middle of the list (measured `scrollTop = 130` on reopen).
- In compact mode the menu overflows the window: menu `top 270 → bottom 480` while the compact window ends at `467` (≈13 px clipped, and the compact window default in `settings.json` is 300×240). The last rows and the scrollbar bottom are cut by the window edge.

## 10. Tray menu — PASS (code), visuals not verified

`Services/TrayService.cs`: `Open DualClip · Clear History › (7d / 30d / main history / screenshots only) · Settings · Exit DualClip` — no Pause Capture. Dark styling via `TrayMenuStylingEnabled` + `TrayTheme` (`"dark"` in the user's `settings.json`). Settings opens straight into the settings view (`ShowWindow` + `onOpenSettings`). Deep sleep = hide + `MemoryUsageTargetLevel.Low` + suspend; wake verified through the second-instance show path.

Tray icon open/close and paused-icon swap could not be automated here — needs a human click.

## 11. WARN — Preview footer grammar

Text preview footer reads `32 chars • ~1 words • 1 lines`. Should be singular for 1. Cosmetic only.

## 12. Previews — PASS

- Text preview at 660×520 (the compact expand target): header, `×`, Wrap toggle, footer buttons all padded, nothing clipped.
- Image preview: zoom bar `− Fit (100%) + 1:1` bottom-left, `Copy Image / Save / Close` bottom-right, clean spacing at 1000×700 and 660×520.
- Image preview is only reachable with a real image clip; the demo data set has none, so it was tested with an injected image clip.

## 13. Settings defaults — PASS

- Max Saved Clips = **500** (`AppSettings.cs`, `settings-defaults.js`).
- Auto-Delete Old Clips = **7 Days** (`AutoExpireDays = 7`); the user's own `settings.json` has 0 = never, which is a saved user choice.
- Advanced / Power Features master = OFF (`html[data-adv="off"]`), and all four sub-features off.
- `dualclip_track_stats` defaults to ON, matching `AppSettings.TrackStats = true`.

## 14. WARN — Auto-Sort availability and naming

Auto-routing is available in **Settings → Rules & Privacy → Auto-Route Rules** with no Advanced gate — requirement met. Naming differs from the brief ("Rules & Privacy", "Auto-Route Rules"). Card shows Type + Collection dropdowns, a Browse button, free-text pattern field and "Add Rule"; no rule list is rendered when no rules exist.

Minor SSOT drift found along the way: `dualclip_animate_mode_switch` is read in 7 files but is missing from `SETTING_DEFAULTS` in `settings-defaults.js`, which that file declares as the single source of truth.

## 15. Not verified / limits

- **External drag ghost** (`Services/DragGhostForm.cs`, click-through drag to another app): needs a human mouse outside the window; not automatable here.
- **Tray icon paused-state sync**: tray UI not automatable.
- **Animate Mode Switch smoothness**: the flag does reach the host — logs show `set_window_size … animate=True` — but visual smoothness needs eyes.
- **Rich text (HTML clipboard)**: only plain text and bitmap were exercised.

## Data touched by this test

- 3 test clips added to the live history: `8381` (text), `8382` (text), `8383` (120×80 image); clip `8383` has `use_count = 1`.
- `%APPDATA%\DualClip\settings.json` was temporarily flipped to `TrackStats=false` and restored to `true`.

## Side observation (not from the brief)

`%APPDATA%\DualClip\diagnostics.log` records `removed 28 image clips with missing backing files` at `2026-12-13T09:07`, plus several batches earlier the same morning, and `backups\clips_backup_*_crash_recovery_images` folders. `RunDeepStartupIntegrityRepair` (`DatabaseService.Backup.cs:225`) hard-deletes image clips whose `image_path` file is missing, with no undo. Worth reviewing, since images live under Roaming while the DB lives under Local.

## Screenshots

- `test-artifacts/01-main-standard.png`
- `test-artifacts/02b-burger-standard-full.png`, `03-burger-scrolled.png`
- `test-artifacts/04-clip-menu-default.png`, `16-transform-submenu.png`
- `test-artifacts/05-settings-general.png`, `06-settings-storage.png`, `07-settings-limits.png`, `08-settings-rules.png`, `09-settings-appearance.png`
- `test-artifacts/10-compact-mode.png`, `11-compact-burger.png`, `12-compact-burger-top.png`
- `test-artifacts/13-text-preview-compact.png`, `14-text-preview-660x520.png`, `15-image-preview.png`

---

# Deep Sleep test (Test Deep Sleep)

Method: clean Release run with **no debugger attached** (a CDP session blocks suspension, so the first attempt was discarded). The burger menu was driven with real mouse clicks / Tab + Enter through UI Automation, memory was summed over `DualClip.exe` plus every `msedgewebview2.exe` child in its process tree.

| Point | Total working set | Total private | WebView working set |
|---|---|---|---|
| Before sleep (visible) | 406.0 MB | 215.6 MB | 300.6 MB |
| 10 s after Test Deep Sleep (hidden) | **352.5 MB (−53.5 MB, −13.2%)** | **198.0 MB (−17.6 MB, −8.2%)** | 246.2 MB (−54.4 MB) |
| After copying a clip while asleep | 360.2 MB | 220.9 MB | 259.7 MB |
| After wake | 386.3 MB | 222.8 MB | 283.1 MB |

- DualClip.exe itself stayed flat (~105 MB working set); the drop is the WebView2 renderer, which is what `TrySuspendAsync` targets.
- After waking, the WebView is still ~17 MB below the pre-sleep figure — memory is released, then partially re-allocated.
- Clips copied while asleep were captured (rows exist in the DB) and were **already in the list on the first look after wake** — UIA found the `DC-SLEEP3-…` text right after the window came back, so the dirty-flag refresh works.
- Window was visible and responsive at the first check after wake (~4 s polling granularity); no new lines in `diagnostics.log`, no freeze.
- Wake was done with the second-instance show path. Three `SendKeys` attempts at Ctrl+Shift+V never triggered the global hotkey, so **hotkey wake is still unverified by automation** — please press it once by hand.

## Two small findings from this run

1. **Only console error in the live app:** `https://appassets.example/favicon.ico` → `net::ERR_FILE_NOT_FOUND`, twice (page load + reload). Harmless, but it is the one console error present.
2. **Deleted image clips leave their thumbnail behind:** after deleting the image test clip, `images/thumbs/<hash>.jpg` stayed on disk. `delete_clip` never removes it and the startup orphan sweep only scans the `images` root, not `thumbs/`. Small disk leak over time.
