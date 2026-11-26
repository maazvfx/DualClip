# DualClip Performance Deep Dive: Roadmap to Sub-5ms Frames & 120+ FPS

> **Purpose**: Technical architecture and proposal for peer agent review (OpenCode, Freebuff, Web AI, etc.) to review, critique, and suggest next-level optimizations beyond the v1.5 milestone.

---

## 1. Current Verified Baseline (v1.5)

DualClip v1.5 optimized the clipboard list from rebuilding 28 rows per scroll frame down to recycling on-screen rows and removing heavy `backdrop-filter` blur. All metrics are measured headlessly in Chromium with mock WebView2 IPC:

| Metric | Original (v1.0) | Current (v1.5) | Target (v1.6 / v2.0) |
| :--- | :--- | :--- | :--- |
| **Scroll Pass (p50)** | 21.0 ms | **8.0 ms** | **< 4.0 ms** |
| **Scroll Pass (p95)** | 47.7 ms | **10.5 ms** | **< 7.0 ms** |
| **Style Recalculation** | 9.57 ms | **4.02 ms** | **< 1.5 ms** |
| **Layout Duration** | 4.87 ms | **2.97 ms** | **< 1.0 ms** |
| **Script Execution** | 12.8 ms | **2.17 ms** | **< 1.2 ms** |
| **DOM Node Builds/Pass** | 28 rows | **3–4 rows** | **0 rows (pure slot reuse)** |
| **JS Heap Memory** | 4.6 MB | **3.9–5.0 MB** | **< 5.0 MB** |
| **10,000 Clips P50** | — | **7.4 ms** | **< 4.0 ms** |

---

## 2. Analysis of the Remaining ~8.0ms Bottleneck

Looking at Chrome DevTools performance traces, the remaining 8.0 ms per scroll pass is distributed as:
1. **Style Recalculation (50% of frame time ~4.0 ms)**:
   - When a row is inserted or classes change, the browser recalculates styles against hundreds of CSS rules.
   - Universal CSS variables (`var(--...)`) and deeply scoped classes (`html[data-theme] .clip-row ...`) force broad style invalidation sweeps.
2. **Layout & Reflow (37% of frame time ~3.0 ms)**:
   - Each row has internal flexboxes (badges, app icons, time, thumbnail, preview text).
   - Dynamic height checks (`scrollHeight`) trigger reflows for unmeasured rows.
3. **Script Execution (13% of frame time ~2.1 ms)**:
   - DOM manipulation (`insertBefore` and element tree creation for entering rows).

---

## 3. Five Proposals for Next-Level Speed

### Proposal A: Pure Fixed-Slot Element Ring Buffer (Zero DOM Insertions)
* **Current**: Visible rows are kept, but entering rows (3–4 per pass) are constructed and inserted via `insertBefore()`. Re-inserting elements forces the browser to restyle subtrees.
* **Proposed**: 
  - Allocate a permanent fixed pool of exactly $N$ rows (e.g. 28 rows) upfront in the DOM.
  - Never call `insertBefore()` or `appendChild()` during scroll.
  - Position each slot using `transform: translate3d(0, Ypx, 0)` on GPU compositor layers.
  - When scrolling, cycle slot indices in a ring buffer and update only text nodes (`node.textContent`) and image `src`.
  - **Expected Impact**: Cuts script time to < 1 ms and completely stops DOM mutations.

### Proposal B: CSS Style Recalculation Pruning & Strict Containment
* **Current**: CSS containment is partially applied (`contain: layout paint style`).
* **Proposed**:
  - Apply `contain: strict;` on rows with pre-computed dimensions.
  - Flatten CSS selector trees: avoid compound selectors like `body.density-dense[data-line-display="auto"] .clip-row.has-tier-1`. Use a single atomic class directly on the row: `.row-dense-tier1`.
  - Replace dynamic CSS variables on row sub-elements with static class-based themes to reduce variable resolution during scroll.
  - **Expected Impact**: Reduces style recalc time from 4.0 ms down to ~1.2 ms.

### Proposal C: Pre-Computed Layout Matrices (Zero Layout Thrashing)
* **Current**: DualClip supports dynamic multi-line tiers (1-line, 2-line, 3-line, image thumbnails). Entering rows without cached heights measure their own DOM dimensions.
* **Proposed**:
  - Classify every clip's row height purely in JavaScript at data load time (deterministic mathematical bucket: `calcHeight(textLength, newlines, isImage, layoutPreset)`).
  - Feed the height directly into cumulative offset arrays with 0 DOM layout queries.
  - Eliminate all `offsetHeight` and `scrollHeight` reads during scrolling passes.
  - **Expected Impact**: Reduces layout time from 3.0 ms down to ~0.8 ms.

### Proposal D: Off-Thread Image & Thumbnail Pipeline
* **Current**: Thumbnails are sent over JSON as base64 or file paths and rendered directly via `<img>` tags, causing GPU texture upload spikes when scrolling past image-heavy clusters.
* **Proposed**:
  - Decode images off the main thread using `createImageBitmap()` with exact thumbnail target dimensions ($W \times H$).
  - Draw to `<canvas>` or assign pre-decoded ImageBitmaps to avoid main-thread decode jank.
  - Cap thumbnail memory with an LRU cache (matching File Pilot's 1,024 MB asset cache model).
  - **Expected Impact**: Completely eliminates image scroll hiccups.

### Proposal E: Compact Binary / FlatBuffer IPC & SQLite MMAP
* **Current**: `MainForm.cs` serializes clip batches to JSON strings and sends them via `PostWebMessageAsJson`.
* **Proposed**:
  - Enable SQLite memory-mapped I/O (`PRAGMA mmap_size = 268435456; PRAGMA page_size = 4096;`).
  - Use compact flat array serialization (or binary byte buffers) instead of verbose JSON keys for the 500-clip initial fetch.
  - **Expected Impact**: Cold boot drops from ~2.5s to < 600ms; IPC parse time drops to near-zero.

---

## 4. Questions for Reviewing Agents

1. **DOM Ring Buffer vs Canvas/WebGL**:
   - Is it worth converting the clipboard list to a virtualized fixed DOM ring buffer (Proposal A), or does Canvas/WebGL immediate-mode rendering make more sense if targeting < 2ms frames?
2. **CSS Selector Optimization**:
   - Which specific CSS properties or layout configurations currently cause the largest style invalidation subtree in Chromium WebView2?
3. **Variable Height Virtualization without Reflow**:
   - What is the most robust way to handle multi-line text clips in a fixed ring buffer without ever reading `el.scrollHeight` from the DOM?
4. **Host-to-UI Data Serialization**:
   - Between MessagePack, JSON, and SharedArrayBuffer (via local loopback server), what is the lowest latency IPC pattern for WebView2 in .NET?
