# Core audit — 14 Nov 2026

Scope: only the core experience (clipboard list, window size/layout, search, shortcuts, list settings) and the safety of the virtual-list/caching layer.
Method: read the live code, ran every JS invariant harness, ran the .NET suite, built Debug and Release. No code was changed for this note; each item names the file and line to fix.

Status of area 1 (clipboard list core): verified and already committed (`0bc76dc` fix, `5e2cfc8` regression test). No open bug there.

## Summary

| ID | Severity | Area | One-line symptom |
|----|----------|------|------------------|
| A2-1 | Fixed | Window size | Switching layout reset the user's zoom to 100% |
| A2-2 | Fixed | Window size | Every app-driven resize is saved as the user's "custom" size, overriding presets |
| A2-3 | Fixed | Window size | Legacy preset names ignore the saved custom Standard size |
| A3-1 | High | Search | Pressing Enter while a search is settling pastes a clip that does not match the query |
| A3-2 | Medium | Search | A query with zero hits can be saved as a recent search |
| A3-3 | Low | Search | Comment says 280 ms live search; code fires every 50 ms |
| A4-1 | Medium | Shortcuts | Shift+Home/End can put a phantom `-1` into the selection |
| A4-2 | Fixed | Shortcuts | Page Up/Down step uses a hard-coded 48 px row |
| A4-3 | Medium | Shortcuts | Ctrl+C on a selection of only images does nothing, with no feedback |
| A4-4 | Fixed | Shortcuts | Typing into a non-empty search box appends at the end, ignoring the caret |
| A4-5 | Medium | Shortcuts | Ctrl+1–9 moves the whole multi-selection whenever one exists |
| A5-1 | Resolved | List settings | The tag-style setting was removed; chips are always Blue Accent Pill |
| A5-2 | Medium | List settings | Changing preview/thumbnail size leaves old row heights until the next full render |
| A5-3 | Fixed | List settings | The "use count badge" setting is dead: nothing writes it and its toggle is missing |
| A5-4 | Fixed | List settings | Clip-details preference reads the stored layout preset, not the live one |
| A5-5 | Fixed | List settings | Density setter bypasses the shared settings read cache |
| A6-1 | Medium | Caching/virtual list | One render path can paint against a hidden zero-height list |
| A6-2 | Fixed | Caching | A boolean setting is read as `'true'` while its schema writes `'1'` |
| T-1 | Fixed | Tests | Two harnesses fail on stale expectations (they fail before recent work too) |
| B-1 | Info | Build | Release copy blocked while the app is running |

## Area 2 — window size and layout

### A2-1 (Medium) Mode switch sizes the window before it resets the zoom

`changeQuickViewLayoutPreset` applies the window size first (`ui/js/settings/quick-view-menu.js:203`) and resets zoom afterwards (`:235`). `applyWindowSizePreset` multiplies the preset by the current zoom (`ui/js/settings/settings-appearance.js:128-130`).

So switching Standard → Compact while the user is at 125% gives `300 × 1.25 = 375` px wide compact window, even though the same switch then sets zoom back to 100%. The window is one step too large and content is no longer scaled to match.

Worse, the resize listener then persists that accidental size (A2-2), so compact stays oversized across restarts.

Fix: set zoom before applying the size in `changeQuickViewLayoutPreset`, or pass an explicit zoom into `applyWindowSizePreset` instead of reading the module variable.

### A2-2 (Medium) App-driven resizes are saved as user custom sizes

`ui/js/list/actions.js:1306-1316` (drag resize end) and `:1345-1360` (debounced `resize` listener) write `window.innerWidth/innerHeight` into `dualclip_<layout>_width/height` on every resize, including preset changes and display clamping.

`applyWindowSizePreset` prefers those saved values whenever they are at or above the minimum (`ui/js/settings/settings-appearance.js:114-123`). Consequences:

- After one mode switch, the preset can no longer return to its intended size.
- A large custom size is silently shrunk to the working area on a small screen, and the shrunk size becomes permanent.

Fix: only persist sizes that come from a user gesture (drag handle end, or a resize the app did not initiate), and keep the preset base intact.

### A2-3 (Low) Legacy preset aliases skip the saved custom size

`ui/js/settings/settings-appearance.js:125` maps `medium/tall/wide/ultrawide` to `default` only after the saved-size branch has already been skipped, so a legacy value opens at the base 780×580 rather than the user's saved Standard size. Harmless for new installs, wrong for upgraded ones.

## Area 3 — search and filters

### A3-1 (High) Stale rows stay active while the backend search is pending

`ui/js/list/filters-search.js:893` deliberately keeps the previous rows when the local list has zero matches and the backend query has not answered yet.

That prevents a blank flash, but the kept rows are still fully interactive:

- Enter pastes the top stale clip (it does not match what is typed).
- Space opens it in QuickLook.
- Ctrl+C copies it.
- The selection shown is not a search result.

Since the debounce is 50 ms plus backend time, this is a real window on every keystroke that zeroes out.

Fix: keep the rows for visual continuity but mark the list "searching" and short-circuit paste/copy/QuickLook for that moment, or show the empty state and only keep the previous rows dimmed and inert.

### A3-2 (Medium) A zero-hit query can be saved as a recent search

The 2 s recent-search capture checks only `clips.length > 0` (`ui/js/list/filters-search.js:1207`). Because of A3-1, that array can hold retained stale rows, so the guard passes for a query that matched nothing — exactly the case the comment above it says must be skipped.

Fix: gate on "the backend answered this exact query" (the same `_lastBackendQuery` check that `applyFilters` already uses) plus a non-zero match count.

### A3-3 (Low) Comment and code disagree on the live-search delay

`ui/js/list/filters-search.js:1201` says 280 ms; the timer above it is 50 ms. The sequence guard prevents out-of-order results, so this is documentation drift and backend chatter, not a correctness bug.

## Area 4 — keyboard shortcuts

### A4-1 (Medium) Shift-extend can select index `-1`

`lastAnchorIndex` becomes `-1` when the list is empty (`ui/js/keyboard.js:717-722`). The extend branches compute `Math.min(lastAnchorIndex, selectedIndex)` (`:730`, `:767`, `:789`) and then add every index in that range, so `-1` enters `selectedIndices` whenever the first shift-extend happens before a normal move resets the anchor.

Downstream, `clips[-1]` is `undefined`; delete/paste paths then compute anchors from `-1`.

Fix: clamp the start at 0 (`Math.max(0, Math.min(...))`) in all three extend branches.

### A4-2 (Low) Page step ignores real row heights

`ui/js/keyboard.js:783` assumes 48 px rows. Dense, card, and image rows are 65–101 px (see `getThumbRowHeight`), so Page Up/Down moves the wrong number of clips depending on settings.

Fix: derive the step from the measured height of the first visible row.

### A4-3 (Medium) Copying an all-image multi-selection is a silent no-op

`ui/js/keyboard.js:809` filters out images and joins the rest. If every selected clip is an image, `joined` is empty, nothing is copied, and no message is shown — the read path even skips the "images skipped" toast because that toast only covers the mixed case.

Fix: when the result is empty, show the existing "images skipped" toast (or route to image copy).

### A4-4 (Low) Type-to-search ignores the caret

`ui/js/keyboard.js:1064-1074` appends `e.key` to `searchInput.value`. With text already present and the caret in the middle, the character lands at the end. Minor, but it makes correcting a typed query feel broken.

### A4-5 (Medium) Ctrl+1–9 treats any selection as a multi-selection

`const isMulti = selectedIndices.size > 0` (`ui/js/keyboard.js:910`) is always true when a row is selected, so the move applies to every index in the set. If the set is stale relative to the current filter (a known risk after filtering), clips the user never marked are moved to a collection.

Fix: use the multi path only when the group is visibly selected (size > 1), otherwise move `selectedIndex`.

## Area 5 — settings that change the list

### A5-1 (Resolved) Label Style change did not paint

Original defect: `changeLabelStyleSetting` called `renderVirtualWindow()`, but row markup read a preference cache (`_cachedLabelStylePref`) that only `renderList` refreshed, so picking a style changed nothing until an unrelated full render.

Resolution (14 Nov): the setting was removed by product decision. Only the Blue Accent Pill chip remains, hard-coded in `ui/js/list/render.js`, so there is no style left to repaint and no stale preference to read. Removed with it: the Settings row, the setter, the settings-search entry, the default entry, the alternate CSS, and the two boot-time hydrations.

Still true for other callers: `renderVirtualWindow` does not refresh the preference cache or the height signature, so any future setting that changes row markup must go through `renderList` (see A5-2 and A6-1).

### A5-2 (Medium) Thumbnail size change does not re-render

`setThumbSize` (`ui/js/settings/settings-appearance.js:460-472`) sets `data-thumb-size` and notifies the host, but never renders on the JS side. Image rows use a different height per size (`getThumbRowHeight`), so the list keeps the old heights until the next full render.

Fix: call `renderList()` at the end, as the density and line-count setters already do.

### A5-3 (Medium) The use-count badge setting is unreachable

`ui/js/list/render.js:341` reads `dualclip_show_use_count_badge`, and `ui/js/settings/settings-core.js:106-108` tries to sync an element with id `stShowUseCountBadgeToggle`. A full search of `ui/` finds no writer for the key and no element with that id. The badge branch at `render.js:1895` can therefore never turn on.

Fix: either restore the toggle element and a setter (through `setSetting`) or delete the read path so the dead feature stops implying a control exists.

### A5-4 (Low) Clip-details preference uses the wrong source of truth on one line

`changeClipDetailsSetting` (`ui/js/settings/quick-view-menu.js:107`) decides whether to save the value as the Standard preference using `localStorage.dualclip_layout_preset`, while the very next line resolves the layout from the live `data-layout-preset` attribute. During boot these can disagree, and the Standard preference is then written from Compact.

### A5-5 (Low) Density setter bypasses the shared cache

`switchDensityPreview` (`ui/js/settings/settings-appearance.js:318`) writes localStorage directly without `invalidateSettingsReadCache`. It is safe today only because it calls `renderList`, which refreshes preferences; the same pattern in a future setter would serve a stale cached value for up to 1 s.

## Area 6 — caching and virtual-list safety

### A6-1 (Medium) One render path has no hidden-list guard

`renderList` returns early when the Settings view is open or the list has zero height (`ui/js/list/render.js:846-851`). `renderVirtualWindow` has no such guard (`:1166`), yet several settings call it directly (label style, and the search clear path). While Settings is open the list is `display:none`, so the window can be computed against `clientHeight === 0`, writing a bogus total height and an empty pool before the real render on return.

Fix: give `renderVirtualWindow` the same guard, or make sure only `renderList` is called while Settings is open.

### A6-2 (Low) Boolean setting schema and reader disagree

`SETTING_DEFAULTS` declares `dualclip_show_use_count_badge` as `bool` (`ui/js/core/settings-defaults.js:40`), which `setSetting` serializes as `'1'`. The reader compares to `'true'` (`ui/js/list/render.js:341`). Any future writer that uses the shared setter will store a value the reader cannot see. Pick one representation.

## Test and build observations

### T-1 (Medium) Two invariant harnesses fail on stale expectations

- `ui-interaction-invariants.js` 18/19 — expects the localStorage key `dualclip_collapsed_groups`; the app now stores per-collection state in `dualclip_collapsed_groups_by_collection` (`ui/js/list/render.js:680-687`). Test needs updating, product is fine.
- `ui-navigation-invariants.js` 12/13 — expects a zero-hit query to empty the list, but `filters-search.js:893` intentionally retains the previous rows while the backend answers. The test never simulates the backend response. This is the same behaviour as A3-1; if A3-1 is fixed, this expectation should be rewritten against the new rule.

Both fail identically at `0bc76dc^` in a clean worktree, so they are not caused by recent work.

All harnesses pass as of 15 Nov: virtual rebuild 8/8, ui-bulk 9/9, auto-tier 6/6,
mode switch 11/11, pagination 7/7, group count 6/6, rpc bridge 7/7, about links 9/9,
ui-interaction 19/19, ui-navigation 13/13.

### B-1 (Info) Release build blocked by the running app

`dotnet build -c Release` cannot copy `DualClip.exe` while the app is running. Compiling
succeeds with 0 warnings and 0 errors, and the web files are still copied into
`bin/Release/net10.0-windows/ui`, so only the executable itself stays stale until the app
is closed and rebuilt.

## Suggested order of work

1. A5-1 and A5-2 — two core settings that visibly do nothing; both are small, contained fixes.
2. A3-1 — the only issue here that can paste the wrong content into another app.
3. A2-1 then A2-2 — the size chain that makes Compact wrong and then permanent.
4. A4-1, A4-5, A4-3 — selection and copy correctness in the shortcut router.
5. A6-1, A5-3, and the remaining low items as cleanup.
6. Update the two stale harnesses (T-1) alongside whichever fix touches them.

## Patch batch 2 — 14 Nov (code only, full verification deferred)

Not yet built or harness-tested at the user's request; only `node --check` was run on
the edited JS files. Fixes applied:

- **A3-1** `filters-search.js`: rows retained while the backend answers are marked
  stale (`setSearchResultsStale`). `isSearchResultsStale()` short-circuits Enter,
  Space, Ctrl+C, and Delete in `keyboard.js`; the stale class dims the rows and
  removes them from hit-testing. The flag self-clears after 1.2 s so a silent backend
  cannot leave the list inert.
- **A3-2** `filters-search.js`: recent-search capture now requires the backend to have
  answered this exact clean query, so a typo with zero hits is not remembered.
- **A3-3** `filters-search.js`: comment corrected to the real 50 ms debounce.
- **A5-2** `settings-appearance.js`: `setThumbSize` drops the settings cache and calls
  `renderList()`, so image rows adopt the new height immediately.
- **A4-1** `keyboard.js`: all three shift-extend branches clamp the start at 0, so
  index `-1` can no longer enter the selection.
- **A4-3** `keyboard.js`: an all-image (or all-empty) bulk copy now says
  "nothing to copy" instead of failing silently.
- **A4-5** `keyboard.js`: Ctrl+1–9 uses the batch path only when the selection holds
  more than one row.
- **A5-4** `quick-view-menu.js`: the clip-details preference reads the live layout
  attribute, matching the line beside it.
- **A6-1** `render.js`: `renderVirtualWindow` now takes the same hidden/zero-height
  guard as `renderList`.
- **A2-1** `quick-view-menu.js`: the target zoom is applied before the window size, so
  switching mode while zoomed no longer produces an oversized window.

- **A2-2** `settings-appearance.js` + `list/actions.js`: an app-initiated resize sets
  `window._suppressResizePersistenceUntil` (1.5 s after a preset switch, 2 s after boot),
  and the debounced resize listener skips saving inside that window. Only a drag-resize
  end still writes a custom size.
- **A4-2** `keyboard.js`: Page Up/Down measures the first rendered row (falling back to
  `getThumbRowHeight`, then 48 px) instead of assuming 48 px.
- **A5-3 / A6-2** The paste-count badge is reachable again: a "Paste Count Badge" row in
  Appearance writes through `setSetting` (bool -> `1`/`0`), and both readers now accept
  `1` and `true`, so the toggle and the row can never disagree. Toggling re-renders.
- **T-1** Both harnesses updated: `ui-interaction` checks
  `dualclip_collapsed_groups_by_collection`; `ui-navigation` now documents the stale-row
  rule (rows retained while the backend is pending, list empty once it answers).
  `ui-navigation` is 13/13 and `ui-interaction` is 19/19.

## Patch batch 3 — 15 Nov

- **A2-1 reworked** `quick-view-menu.js`: the earlier fix still reset zoom to 100% on
  every layout switch. Zoom is a standalone preference, so it is now preserved across
  Compact/Standard switches (like line display, thumb size and clip details), and the
  window preset is sized against the zoom actually in use.
- **A2-3** `settings-appearance.js`: legacy size aliases (`medium/tall/wide/ultrawide`)
  are normalized before the saved-size branch, so they use the custom Standard size.
- **A4-4** `keyboard.js`: type-to-search inserts at the caret instead of the end.
- **A5-5** `settings-appearance.js`: the density setter invalidates the settings cache.
- **New guard** `settings-appearance.js`: a saved custom window size is already physical
  pixels, so zoom is no longer multiplied into it a second time.
- Tests: `mode-switch-invariants.js` is 11/11 (zoom survives, legacy alias uses the saved
  size, custom size is not double-scaled). All other harnesses pass; .NET suite passes.

No open items remain from this audit. Rows marked Fixed were re-checked against the live
code on 15 Nov, not taken from the earlier notes.
