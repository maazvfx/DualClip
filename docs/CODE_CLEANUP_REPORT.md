# DualClip Code Cleanup Report — A to Z (2026-11-09)

**Scope:** `*.cs`, `ui/js/`, `ui/css/`, `ui/index.html`, `DualClip.Tests/`, `docs/`, `scripts/`, repo clutter. Each item was checked with live search. Only true clutter is marked safe to remove.

---

## 1. Safe to remove now (checked twice) — items 1-2 removed 2026-11-09

| # | Item | Where | Proof it is clutter | Lines |
|---|---|---|---|---|
| 1 | `__dcMark` boot timing sink | `ui/js/core/namespace.js:10-41`, 14 call sites in `state.js`, `render.js`, `filters-search.js`, `bridge.js`, `keyboard.js` | `__dcFlushBootMarks()` builds a `detail` string then drops it. No `log_action` RPC exists in `bridge.js`, `rpc-contracts.js`, or `*.cs`. Data never reaches `app.log`. | ~45 + 14 call lines |
| 2 | `setDetailsLocked` / `setAppSourceLocked` no-ops | `ui/js/settings/settings-appearance.js:318-328` | No callers in `ui/` (0 hits outside the definition). Comment says permanently unlocked. Window exports are dead. | 12 |

> Keep `window.__dcBootRealDone` / `__dcBootRealInFlight` (`state.js`, read in `keyboard.js`) — live duplicate-fetch guard, not instrumentation.

## 2. Orphaned but needs test surgery (do not remove without updating tests)

| # | Item | Proof | Action needed |
|---|---|---|---|
| 3 | Backup-restore UI: `HandleRestoreBackupDialog` (`MainForm.cs:3782`), `RestoreFromBackup` + `ListBackups` + `LastRestoreError` (`Services/DatabaseService.Backup.cs`) | Dialog handler has 0 callers. `RestoreFromBackup` is called only from that handler and 5 tests in `DataLifecycleInvariantTests.cs`. No `restore_backup` RPC exists. `CreateBackup` itself is live (`pre_clear` on clear + startup safety backup) — keep it. | Delete handler + restore methods + the 5 restore tests in one commit. ~285 lines. |

## 3. Not clutter — keep (checked, live)

| Item | Why it is live |
|---|---|
| `editClipModal` / `openEditClipModal` | Called from `render.js:2073` and `actions.js:228`. Modal sizing in `modals.js` is live. |
| `GetClipsLegacy` + `SearchMode.LegacyOnly` | Live fallback: `Search.cs:91` and `SearchOptimized.cs:637`. Pinned by `SearchTokenizationTests.cs`. |
| `notifySettingSaved()` | Intentional empty per user preference (silent save). ~40 call sites use it as a hook. |
| `window.DC.*` facade | Only `DC.state.loadClipsFromBackend` and `DC.bridge` probes are read. Test harnesses stub `DC` — removal is a separate project, not this pass. |
| `pywebview` shim (`bridge.js`) | ~200 call sites. Pure C# host, no Python. Rename-only, high diff surface. Own PR. |
| `toggle_pin`, `get_tag_stats`, `import_dropped_package` | Live via computed names (`actions.js:33`) and `drop-zone.js:129`. False positives in the old audit. |
| CSS keyframes `tagPulse`, `copyFlashAnim`, `tipGlowPulse`, `bannerSlideDown` | Each has a matching `animation:` use. Only `pulsePaused` was dead — removed 2026-11-09. |
| Legacy localStorage shims (`settings-appearance.js`, `quick-view-menu.js`) and `MigrateLegacyNicknamesIfEmpty` | Backward-compat migrations for old values. Removing breaks old installs. Keep. |

## 4. Repo clutter (not code, untracked)

| Path | Size | Note |
|---|---|---|
| `backup/` (6 folders) | ~1 MB | Untracked, gitignored. Contains the only copy of `scripts/publish-release.ps1` — do not delete without saving that script first. |
| `prototypes/` | 16 KB | Untracked. `preview.html` (0 bytes) already deleted. Two mockups remain — design comps, confirm before deleting. |
| `.obsidian/` | — | Untracked. Not a vault (no `.md` notes). Move outside repo if unwanted. |
| `publish/`, `dist/`, `bin/`, `obj/` | large | Build output, gitignored. Delete freely; rebuilt by `dotnet build`. |
| `sandbox_app/` | empty dir | Empty. Safe to delete. |
| `docs/size-visualizer.html` | untracked | Local visualizer, not linked from docs. Delete or move if unwanted. |

## 5. Already removed (verify: 0 live hits)

- `Services/UrlCleaner.cs` + tests, `_needsRefetch`, 6 dead bridge events, 18 write-only globals, triplicated error handlers (1 left in `index.html`), `write_debug_log` + `logLayoutDebug`, `toggleRememberCollectionSetting` / `toggleTaskbarSetting` / `toggleSmartShortcutsSetting` / `HOTKEY_POP_GROUPS` / `renderDirectMoveSettingsList`, `center_window` / `get_autostart`, `pulsePaused`, `docs/DEAD_CODE_AUDIT.md` + duplicate guides + done phase journals.

## 6. Docs

- Duplicates removed 2026-11-09: `docs/knowledge/ARCHITECTURE.md` (old copy), `docs/knowledge/USER_GUIDE.md` (identical copy), `docs/plans/phase-*.md`, `docs/DEAD_CODE_AUDIT.md`.
- Current sets: `docs/ARCHITECTURE.md`, `docs/USER_GUIDE.md`, `docs/RULES.md`, `docs/STATE.md`, `docs/CODEMAP.md`, `docs/DECISIONS.md`, `docs/QUEUE.md`, `docs/wiki/*`, `docs/knowledge/FEATURE_STATUS.md` + policy notes, `docs/plans/IDEAS.md`.
- This report is the only new doc. Delete it after the cleanup is accepted, or keep it as the baseline.

## 7. Plan

1. Remove items 1–2 (one commit, run RPC + UI static tests, build Debug).
2. Item 3 in its own commit with the 5 test deletions.
3. Fresh `git clean -n` dry-run for local clutter (item 4) — nothing tracked is deleted.
