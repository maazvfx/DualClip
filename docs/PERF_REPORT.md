# DualClip scroll performance report

Date: 2026-11-26
Author: Buffy (Freebuff)
Scope: clipboard list scroll smoothness, measured in an isolated sandbox — no user data, no live app instance.

---

## 1. TL;DR

The list rebuilt **every visible row on every scroll pass**. A one-row scroll shift threw away ~28 row subtrees and parsed 28 new ones. That was 28 row builds per pass.

Rows that are still on screen are now **kept and re-ordered**; only the rows entering the viewport are built (≈4 per pass).

| Metric (per scroll pass, 500 clips, 600×820) | Before | After | Change |
| --- | --- | --- | --- |
| Render pass p50 | 21.0 ms | 11.5 ms (8.3–11.5 across runs) | **-45%** |
| Render pass p95 | 47.7 ms | 22.4 ms (10.1–22.4 across runs) | **-53%** |
| Script time per pass | 12.8 ms | 3.3 ms | **-74%** |
| Style recalc per pass | 10.7 ms | 8.6 ms | -20% |
| Layout per pass | 5.5 ms | 4.1 ms | -25% |
| Rows built per pass | 28 | 4 | **-85%** |
| JS heap | 4.6 MB | 4.2 MB | -9% |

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
