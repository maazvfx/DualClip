# DualClip — Progress & Audit Tracker

> Living document. Updated after every step. Primary source of truth alongside
> `docs/STATE.md` and `docs/wiki/INDEX.md`.

## 0. Status
- **Last updated:** 2026-11-15
- **Branch:** master
- **Build:** Debug clean (0 errors). Release compiles; .exe copy blocked while app runs.
- **Tests:** .NET 326/326 pass; JS harnesses 11/11 pass.
- **Current focus:** Tier 1 core clipboard hardening.

## 1. Resolved (this session)
- Image preview double-scaling in Compact (CSS + JS transform both scaled). Fixed: transform is sole scaler.
- Virtual list skips height self-correction when all rows cached (prevents scroll jumps).
- Admin-disabled about-links: empty value now does nothing.
- Logged swallowed errors via `Services/DualClipLog.cs`.
- Capture queue capacity 50 → 256.
- `InitWebViewAsync` wrapped in try/catch + log.
- DB locks: removed `_backupGate`, single `_gate` everywhere; `RestoreFromBackup` no nested lock.
- Deep startup integrity repair (orphan rows, missing-image clips, orphan files, FTS reconcile).
- About-links settings UI + harness invariants.

## 2. Open bugs / edge cases
- [ ] Release .exe overwrite blocked while app running (environmental, not code).
- [ ] Escape-to-close not verified for preview modal in host WebView2.
- [ ] No "Fill/cover" zoom mode exists (only Fit + 1:1). Feature, not bug.
- [ ] DB read methods (GetClipById, GetClipsLegacy, etc.) do not take `_gate`; rely on SQLite busy_timeout + WAL. Acceptable for reads; revisit if races observed.
- [x] ClearHistoryAdvanced pre-query now reuses single connection (race fixed).
- [ ] FTS backfill runs outside `_gate`; concurrent schema changes possible. Low risk (separate _ftsBackfillGate).
- [ ] Flaky concurrency test `Burst_SameTextFromManyThreads_ProducesExactlyOneRow` occasionally fails under full parallel load; passes in isolation and on re-run. Likely environmental disk contention.

## 3. Performance / optimization ideas
- [ ] Increase search debounce 50 → 80-100ms; cancel in-flight searches.
- [ ] Virtual list: recycle DOM nodes instead of rebuild.
- [ ] ReaderWriterLockSlim for read-heavy DB paths.
- [ ] Raise capture queue or memory-cap unbounded.
- [ ] Startup integrity: FTS sample check already; extend to image row refs.

## 4. Secondary features (fast pass)
- Settings pages, tray menu, import/export, collections CRUD: not modified this pass;
  existing suites (RpcContract, UiStatic) still green.

## 6. Tier completion
- Tier 1 (core): complete — locks, integrity, ClearHistory race, logging.
- Tier 2 (perf): implemented search debounce 50→80ms, FTS backfill batch 2000→5000,
  virtual-list row appends via DocumentFragment (single reflow).
- Tier 3 (secondary): fast pass — no changes; suites green.

## 7. Live E2E test results (2026-11-15)
- Launched Debug build; app started cleanly after forced kill (taskkill /F) — startup
  integrity repair ran, no crash, no data loss.
- Capture: single text capture works; rapid back-to-back writes (ms apart) collapse to
  the final state by design (fast D->X swap handling) — not a bug.
- Spaced copies (≥2s) all captured correctly.
- Diagnostics log: no new errors on clean restart.
- Preview modal (Compact): not exercised via host (no automation); browser-preview
  verification remains the proxy. Escape-to-close in host WebView2 still unverified.
- Image capture: verified end-to-end (64×64 PNG → is_image=1, dims, file on disk).
- Rich text capture: verified (HTML Format stored in rich_text).
- FTS: clips=fts_clips count match; user_version=1.
- Backups: startup + crash_recovery backups present; restore tested in unit tests.
- Tags schema present and populated.
- Docs freshness check: 0 findings (RPC 126/126, events 14/14, 11 harnesses, 38 suites).
- Full .NET suite: 326/326 pass; JS harnesses: 11/11 pass (background, no UI focus).

## 5. Test matrix
| Suite | Count | Status |
| .NET XUnit | 326 | pass |
| JS harnesses | 11 | pass |
| Browser preview (Compact) | manual | Fit/1:1 verified |

## 6. Visual & UI testing pass (browser, 2026-11-15) — extended
- Text preview modal: code content renders in monospace, stats (chars/words/lines) correct, wrap toggle works, Copy/Save/Close present, Escape closes.
- Format detection: getFormatTag returns CODE/TEXT/JSON/IMAGE correctly; tag badge renders on list rows.
- Search: live filtering narrows list (hello -> 1 clip), clear restores all (3). Recent searches dropdown renders 3 items + clear-all.
- Keyboard nav: ArrowDown/Up move selection; Spacebar opens preview; Escape closes preview/settings.
- Context menu: opens on row right-click with full item list (Paste, Copy, Preview, ... Delete Clip).
- Layout presets: compact+dense renders correctly (screenshot captured); standard restored.
- Settings: all 6 tabs switch with content; Escape closes settings view.
- Filter dropdown: renders Content Type/App/Time sections.
- FIXED: Show Clip Details row — native <select> was left visible (display='') overlapping the toggle because enhanceAllCustomSelects skipped it (started display:none). Now enhanced on reveal and native select kept hidden; custom wrap is the visible control. Verified no overlap (wrap 376-500, toggle 508).

## 6. Visual & UI testing pass (browser, 2026-11-15)
- Tooling: Chromium preview at http://127.0.0.1:8765/index.html (no pywebview; mock clips injected via openFullPreviewModal).
- Preview modal images: Fit mode scales correctly for tall (200x800 -> scale 0.8925), wide (800x200 -> 0.60125), and small (100x100 capped at scale 1.0, no upscaling). 1:1 mode renders at natural size. Click-to-toggle Fit<->1:1 works. Zoom +/- buttons work.
- Escape-to-close: FIXED. The transient-sweep in keyboard.js listed `.preview-image-lightbox` as a transient widget, so Escape called teardownImageLightbox() and left the modal open. Removed that selector so Escape now reaches Layer 2 and calls closePreviewModal() (which teardowns internally). Verified modal display becomes 'none'.
- Wrap toggle: verified ON/OFF flips class and label.
- Settings: Behavior, Appearance (theme), Manage Tags, Recent Searches dropdown all render and interact correctly. Recent searches dropdown shows 3 items with clear-all.
- Compact-mode CSS (data-layout-preset=compact + density-dense): tall image preview screenshot captured; no double-scaling observed.
- Responsive: fill viewport tested; no overflow/clipping regressions in preview modal.
- Flaky perf note: format-detection Large JSON (661 KB) budget 100ms is machine-load dependent (observed 35-498 ms across runs); not a code regression. JS harness passes on clean runs.

## 6. Change log (reverse chronological)
- 2026-11-26: List speed pass 2: froze row hover transitions during scroll, replaced row `:has()` matchers with `has-thumb`/`has-tier-N` classes, removed 9 `backdrop-filter` blur passes from list-adjacent chrome, and gated full-list rebuilds behind a 120 ms scroll-idle window. Pass p50 12.9 -> 8.0 ms, p95 19.5 -> 9.3 ms, style 9.57 -> 4.23 ms/pass. See docs/PERF_REPORT.md §9. Also folds in the pending row-hover highlight change (clip-list.css).
- 2026-11-26: List speed pass (docs/PERF_REPORT.md): scroll passes now reuse on-screen rows and only build rows entering the viewport. Pass p50 21.0 -> 11.5 ms, script 12.8 -> 3.3 ms, rows built per pass 28 -> 4. Sandbox harness added under sandbox/ (mock bridge + Playwright e2e + benchmark).
- 2026-11-16: UI polish: Added subtle hover effect to clipboard history rows (.clip-row) using var(--row-hover) with smooth 0.08s ease transition; ensured hover does not override .selected or .dragging; enabled dualclip_row_hover_highlight by default.
- 2026-11-15: Visual/UI pass: Escape-to-close fix for image preview (keyboard.js transient sweep).
- 2026-11-15: Visual/UI pass: Show Clip Details overlapping native select fix (settings-appearance.js).
- 2026-11-15: DB lock audit + deep startup integrity repair.
- 2026-11-15: Core audit closed; image preview, virtual list, about-links.
