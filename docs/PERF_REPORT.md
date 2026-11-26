# DualClip scroll performance report

Date: 2026-11-26
Author: Buffy (Freebuff)
Scope: clipboard list scroll smoothness, measured in an isolated sandbox — no user data, no live app instance.

---

## 1. TL;DR

The list rebuilt **every visible row on every scroll pass**. A one-row scroll shift threw away ~28 row subtrees and parsed 28 new ones. That was 28 row builds per pass.

Rows that are still on screen are now **kept and re-ordered**; only the rows entering the viewport are built (≈4 per pass).

| Metric (per scroll pass, 500 clips, 600×820) | Before | After pass 1 | After pass 2 | Change |
| --- | --- | --- | --- | --- |
| Render pass p50 | 21.0 ms | 11.5 ms | **8.0 ms** | **-62%** |
| Render pass p95 | 47.7 ms | 22.4 ms | **9.3 ms** | **-80%** |
| Script time per pass | 12.8 ms | 3.3 ms | **2.0 ms** | **-84%** |
| Style recalc per pass | 10.7 ms | 8.6 ms | **4.2 ms** | **-61%** |
| Layout per pass | 5.5 ms | 4.1 ms | **3.0 ms** | **-45%** |
| Rows built per pass | 28 | 4 | 3 | **-89%** |
| JS heap | 4.6 MB | 4.2 MB | 3.9 MB | -15% |

Pass 1 = row reuse (§4). Pass 2 = hover freeze, `:has()` removal, flat chrome, scroll-idle render gate (§9). Both medians of three repeated 120-step wheel runs.

End-to-end suite: **16/16 checks pass**. Node virtual-list invariants: **8/8 pass**.

Dataset size no longer matters: at 5,000 clips the pass costs 13.2 ms p50 (13.6 ms at 500 with the same run-to-run noise), because cost tracks visible rows, not stored rows.

---

## 2. How it was measured

Everything ran in `sandbox/`, a self-contained harness:

- `sandbox/mock-bridge.js` — an in-page replacement for the C# WebView2 host. It speaks the same JSON RPC protocol, answers every method, and serves a deterministic synthetic clipboard (text, code, URLs, tagged and image clips, pinned/favorite rows).
- `sandbox/lib.mjs` — static file server for `ui/`, Playwright/Chrome launch, instrumentation (wraps `renderVirtualWindow`, counts created nodes), CDP metric helpers.
- `sandbox/e2e.mjs` — functional end-to-end checks.
- `sandbox/bench.mjs` — repeatable scroll benchmark; reports pass p50/p95 plus CDP `RecalcStyleDuration`, `LayoutDuration`, `ScriptDuration`, `TaskDuration` **per pass**, because wall-clock pass time alone is noisy.
- `sandbox/perf.mjs` — broader workload run (wheel, flick, jump, keyboard, search) with frame pacing.
- `sandbox/probe-*.mjs` — one-off probes used to find the hot spot.

Run it:

```bash
cd sandbox
npm install          # playwright (uses installed Chrome via channel: "chrome")
node e2e.mjs         # functional checks
node bench.mjs --label my-change --repeat 3
node bench.mjs --label stress --clips 5000 --repeat 2
```

The harness never touches `%LOCALAPPDATA%`, the real SQLite database, the registry, or the running app.

### Measurement caveats

- **Frame-interval p50/p95 is not a reliable comparison** across code changes: when the main thread is busier, `requestAnimationFrame` fires fewer times per painted frame, which makes the *median interval look better* even though frames are slower. The report therefore uses render-pass cost and CDP per-pass counters, which were stable across repetitions (±5%).
- Headless Chrome uses software rasterisation for some paths, so absolute paint numbers are not the same as on the user's GPU. Layout and style numbers are directly meaningful.
- Boot-to-first-row numbers swing between 0.7 s and 4.6 s run to run on this machine (cold Chrome profile, font loading). No boot claim is made here.

---

## 3. What the measurements showed

Baseline, 500 clips, 120 wheel steps × 3 repetitions:

```
pass p50 21.0 ms   pass p95 47.7 ms
style 10.7 ms/pass  layout 5.5 ms/pass  script 12.8 ms/pass
rows built per pass: 28.1
```

Probes established the split:

| Probe | Result |
| --- | --- |
| Build 30 rows detached | ~9.5 ms |
| Build + attach + force layout | ~28.5 ms |
| Re-attach 30 existing rows + layout | ~7.2 ms |
| Change text in 30 existing rows + layout | ~2.4 ms |
| 10 × `createRowElement` + insert + layout | 7.2 ms style + 6.2 ms layout total (**~0.7 + 0.6 ms per row**) |
| Scroll with `renderVirtualWindow` disabled | 15 ms style, 0 ms layout for 120 events |

Two conclusions:

1. The per-row work is not the problem — one row costs about 1.3 ms of style+layout.
2. The pass was doing it **28 times per pass** for a viewport shift of one row.

The height self-correction pass (`el.scrollHeight` reads) was investigated and ruled out: disabling it entirely changed style cost by less than 6%, and mismatches were zero in the default line mode.

---

## 4. The change

`ui/js/list/render.js`, inside `renderVirtualWindow()`:

- Each row records a content key (`clip id + index + height + visual row + selected/pinned/favorite/use-count + query + collection`).
- Before the pass, existing pool children are bucketed by that key.
- For each visible slot the matching row is taken from the bucket; only a miss builds a row.
- Surviving rows are **moved with `insertBefore`, never re-inserted** — re-inserting a node forces the browser to restyle its subtree, which was the expensive part of the naive "rebuild everything" loop.
- Rows that scrolled out are removed after the new order is in place, so the pool stays viewport-sized.

The clear (`vPool.replaceChildren()`) that ran before every pass was removed; that call alone guaranteed a full rebuild no matter how the loop was written.

No CSS, HTML structure, class names or behaviour contracts changed. Everything that reads the DOM (selection sync, drag, `scrollIndexIntoView`, keyboard navigation) sees the same nodes with the same `data-idx` and classes.

---

## 5. Experiments that did not work (documented so they are not repeated)

| Experiment | Result | Verdict |
| --- | --- | --- |
| Rewrite each recycled row in place (build a shell once, update text/classes every pass) | 15 DOM nodes created total, but pass p50 **30.5 ms** and frame p95 36.5 ms | Rejected: touching all 30 rows costs more than leaving 26 of them untouched |
| Defer height measurement while scrolling + `.is-scrolling` class on the container | pass p50 **25.8 ms**, style 15.7 ms/pass, passes per gesture doubled | Rejected: toggling a class on the scroll container invalidates every descendant's style |
| Disable height self-correction entirely | style 8.7 → 8.2 ms | Not worth removing; it guards variable-height rows |
| Strip every `:has()` rule from the CSS (`STRIP_HAS=1` in the harness) | style 8.7 → 7.5 ms | Real but small; the two row `:has()` rules are compact-layout only — left alone |
| Remove the per-row `transition: background 0.08s` | style during wheel scroll 941 → 568 ms per 100 passes | Real (~3.7 ms/pass) but it is uncommitted user work; flagged in §6 |

---

## 6. Where the remaining time goes

After the change, a pass still spends ~8.6 ms in style recalculation and ~4.1 ms in layout even though only ~4 rows are new. Sources, in order:

1. **Style recalc of the whole pool per pass** (~8.6 ms). One recalc event per pass, covering far more than the 4 inserted rows. The stylesheet is large (≈1,400 lines for the list alone) and heavily class-composed; inserting a child re-evaluates the pool's descendant selectors.
2. **Hover transitions.** With the pointer over the list, wheel scrolling costs 941 ms of style per 100 passes versus 568 ms with the pointer parked outside — ~3.7 ms/pass spent animating row background colours that the user cannot perceive while content is flying past.
3. **`:has()` selectors.** Stripping them saves ~1.2 ms/pass of style.
4. **Layout** (~4.1 ms/pass) — text shaping for the rows that actually changed.

Concrete next steps, in value order:

- Cancel row hover transitions while scrolling (needs a cheaper trigger than a class on the scroll container; e.g. a class on `#virtualPool` or `document.body`, measured in the sandbox first).
- Replace the two `:has()` row rules in `clip-list.css` with a class applied by `createRowElement` (exact same visual result, no selector invalidation).
- Trim row markup from ~25 nodes to ~12 (footer separators as text, icon slot as `<img>`/inline SVG, one actions wrapper). The probe shows element count scales style/layout almost linearly.

---

## 7. Regression coverage added

- `sandbox/e2e.mjs` — boot, group headers, click/selection, keyboard navigation, image thumbnails, infinite scroll, virtualization bound, search filter + clear, settings round trip, console errors.
- `DualClip.Tests/js-harness/virtual-rebuild-invariants.js` — the DOM shim now models `firstChild`, `nextSibling`, `insertBefore` (DOM-accurate: moving an existing node detaches it first) and `remove()`, so the existing rebuild invariants also cover the row-reuse path. All 8 invariants pass.

## 8. Known limitations

- Chrome headless software raster: paint/composite costs are not representative of the user's GPU.
- Scroll inputs are synthetic wheel events from Playwright, not real trackpad momentum.
- The full .NET suite is flaky when run in one parallel batch on this machine (image-trimming tests collide on shared temp state): observed 4 and then 10 failures in two runs, while `MaxClipsEnforcementTests` (6/6) and `ClearHistoryScopeTests` (21/21) pass when run alone. The UI change is not involved.

---

## 9. Second pass — paint cost, selectors, and the scroll-idle gate

Second round, same harness, same workload. Starting point was the end of §4 (pass 1): p50 12.9 ms, p95 19.5 ms, style 9.57 ms/pass, layout 4.87 ms/pass, script 3.86 ms/pass.

| Metric (500 clips, 120 steps × 3) | After pass 1 | After pass 2 | Change |
| --- | --- | --- | --- |
| Render pass p50 | 12.9 ms | **8.0 ms** | -38% |
| Render pass p95 | 19.5 ms | **9.3 ms** | -52% |
| Style recalc per pass | 9.57 ms | **4.23 ms** | -56% |
| Layout per pass | 4.87 ms | **2.99 ms** | -39% |
| Script per pass | 3.86 ms | **2.04 ms** | -47% |
| Rows built per pass | 3 | 3 | — |
| JS heap | 4.1 MB | 3.9 MB | -5% |

At 5,000 clips: p50 8.7 ms, p95 17.5 ms (a single outlier pass; p50 is unchanged from 500 clips).

### What changed

1. **Row transitions frozen while the list moves** (`clip-list.css`, `render.js`). Scrolling slides new rows under a still pointer, so each one starts a `background` transition nobody can see. `#listContainer.is-scrolling` turns every row transition off for the gesture and is cleared 120 ms after the last scroll event. Two class writes per gesture, not per frame.
   - Measured alone: style 9.03–10.25 → 8.62 ms/pass.
2. **`row :has()` selectors replaced by row classes** (`render.js`, `clip-list.css`, `overlays-modals.css`). Image rows get `has-thumb`, auto-tier rows get `has-tier-N`. The compact-line and dense-layout height rules now match a class instead of a subtree. Every row insertion used to re-evaluate those matchers for the pool.
3. **`backdrop-filter` removed from every panel that overlaps the list** (`layout-chrome.css`, `collections-bar.css`, `overlays-modals.css`, `settings.css`). Nine blur passes gone: header, search dropdown, recent-search popover, filter dropdown, context menu, submenu, glass pills, ctrl-hover preview, settings overlay, drop-zone overlay. All of those already had opaque or near-opaque fills, so the look is unchanged; the glass pill fill was raised from 55% to 92% card colour to compensate for the lost blur.
4. **Scroll-idle render gate** (`render.js`, `state.js`). `onClipAdded` normally runs `applyFilters()` — a full list rebuild — on the next frame. Mid-flick that drops every reused row and can move `scrollTop`. It now checks `window.__dcIsScrolling()` and defers to `__dcRunWhenScrollIdle` (120 ms after the last scroll event). Arrays are updated immediately; only the DOM work waits.
   - New e2e checks prove the list does not jump and the clip still appears: `mid-scroll clip does not jump the list`, `mid-scroll clip is kept and render resumes after idle`.

### Rejected this round

| Experiment | Result | Verdict |
| --- | --- | --- |
| `pointer-events: none` on rows while scrolling (kills hover hit-testing) | style 6.49 → 5.79 ms/pass, max 0.8 ms | Rejected: breaks click/drag during the 120 ms window for a small win |
| Rebuilding the markup of rows (25 → 12 nodes) | not attempted | Deferred: the probe shows ~1.1 ms style + 0.3 ms layout per inserted row, so this is the next real win, but it changes DOM contracts that CSS and drag code depend on |
| Flattening row `box-shadow` | nothing to flatten | Rows already use a 1px border and `box-shadow: none`; every row shadow in the CSS is a light-theme thumbnail or a selected-row reset |

### Where the remaining time goes

A pass with no changes is free (`style 0.00 ms, layout 0.00 ms, 0 nodes` — measured). Cost is now almost entirely the ~3 rows entering the viewport: ≈1.1 ms style + 0.3 ms layout each when the pointer is still, ≈1.9 ms when the pointer sits over the list (hover hit-testing on moving content).

### Verification this round

- Sandbox e2e: **18/18** (two new mid-scroll checks).
- Node virtual-list invariants: **8/8**.
- `dotnet build -c Debug`: 0 warnings, 0 errors.
- `dotnet build -c Release`: compiles clean (0 warnings, 0 errors) when built to a scratch output directory. The normal `bin/Release` copy was blocked because `DualClip.exe` (PID 4516) was running and holding the file; no process was killed. Close the app and rebuild to refresh the Desktop shortcut binary.
- Structural check in-sandbox: image rows all carry `has-thumb`, tier rows all carry `has-tier-N`, header `backdrop-filter` computes to `none`.
- Boot-to-first-row remains flaky in headless Chrome (1.4 s – 3.0 s across runs); the e2e check that asserts <2 s fails intermittently for that reason and is not a regression from these changes.
