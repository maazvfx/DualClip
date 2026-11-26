// Virtual-window rebuild invariants — pins the rebuild rule of ui/js/list/render.js.
//
// Contract:
//   1. A selection move that does not change scrollTop patches the visible rows in place:
//      zero renderVirtualWindow() calls, and .selected follows selectedIndices.
//   2. A selection move that has to move the viewport rebuilds exactly once.
//   3. Either way the window (visible row indices, pool transform, spacer height,
//      .selected rows) is identical to a fresh rebuild from the same state.
//   4. A real scroll still rebuilds once, and the scroll listener does not rebuild again
//      for a position that was already painted.
//
// Why: the renderer used to rebuild every visible row for a selection-only keystroke, and
// separately rebuilt twice per programmatic scroll. Both were invisible in the DOM, so only
// a counted test keeps them from creeping back.
//
// Run:  node DualClip.Tests/js-harness/virtual-rebuild-invariants.js
// Exit: 0 = contract holds, 1 = a rebuild rule regressed.

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const REPO = path.resolve(__dirname, '..', '..');
const ROW_H = 65;
const VIEWPORT = 520;
const CLIP_COUNT = 30;

// ---------------------------------------------------------------------------
// Minimal Element. Just enough for renderVirtualWindow() / createRowElement():
// class lists, data attributes, children, ids and event recording.
// ---------------------------------------------------------------------------
const registry = new Map();

class El {
  constructor(tag) {
    this.tagName = String(tag || 'div').toUpperCase();
    this.parentElement = null;
    this.children = [];
    this._classes = new Set();
    this._attrs = Object.create(null);
    this._listeners = Object.create(null);
    this.style = {};
    this.value = '';
    this.scrollTop = 0;
    this.scrollHeight = 0;
    this.clientHeight = 0;
    this.clientWidth = 0;
  }

  get className() { return Array.from(this._classes).join(' '); }
  set className(v) { this._classes = new Set(String(v || '').split(/\s+/).filter(Boolean)); }

  get classList() {
    const set = this._classes;
    return {
      add: (...c) => { c.forEach((x) => set.add(x)); },
      remove: (...c) => { c.forEach((x) => set.delete(x)); },
      toggle: (c, force) => {
        if (force === undefined) { if (set.has(c)) set.delete(c); else set.add(c); }
        else if (force) set.add(c);
        else set.delete(c);
      },
      contains: (c) => set.has(c)
    };
  }

  get id() { return this._id; }
  set id(v) { this._id = v; if (v) registry.set(v, this); }

  get innerHTML() { return this._innerHTML || ''; }
  set innerHTML(v) { this._innerHTML = String(v); this.children.length = 0; }

  setAttribute(n, v) { this._attrs[n] = String(v); }
  getAttribute(n) { return n in this._attrs ? this._attrs[n] : null; }
  removeAttribute(n) { delete this._attrs[n]; }
  hasAttribute(n) { return n in this._attrs; }

  appendChild(child) {
    // Mirror the DOM: appending a DocumentFragment inserts its children.
    if (child && child.tagName === 'FRAGMENT') {
      for (const c of child.children) {
        this.children.push(c);
        if (c && typeof c === 'object') c.parentElement = this;
      }
      return child;
    }
    this.children.push(child);
    if (child && typeof child === 'object') child.parentElement = this;
    return child;
  }

  // Minimal DOM traversal/mutation surface. The virtual list re-orders existing
  // rows with insertBefore instead of re-inserting them (a re-insert forces a
  // restyle of the subtree), so the shim has to model these too.
  get firstChild() { return this.children.length > 0 ? this.children[0] : null; }
  get nextSibling() {
    const parent = this.parentElement;
    if (!parent || !Array.isArray(parent.children)) return null;
    const i = parent.children.indexOf(this);
    return i >= 0 && i + 1 < parent.children.length ? parent.children[i + 1] : null;
  }

  insertBefore(child, ref) {
    if (child && child.tagName === 'FRAGMENT') {
      const kids = child.children.slice();
      kids.forEach((c) => this.insertBefore(c, ref));
      return child;
    }
    // Mirror the DOM: inserting a node that already has a parent moves it.
    if (child && child.parentElement && Array.isArray(child.parentElement.children)) {
      const old = child.parentElement.children.indexOf(child);
      if (old >= 0) child.parentElement.children.splice(old, 1);
    }
    const i = ref ? this.children.indexOf(ref) : -1;
    if (i === -1) this.children.push(child);
    else this.children.splice(i, 0, child);
    if (child && typeof child === 'object') child.parentElement = this;
    return child;
  }

  remove() {
    const parent = this.parentElement;
    if (parent && Array.isArray(parent.children)) {
      const i = parent.children.indexOf(this);
      if (i >= 0) parent.children.splice(i, 1);
    }
    this.parentElement = null;
  }

  _descendants(out) {
    for (const c of this.children) {
      out.push(c);
      if (c && c._descendants) c._descendants(out);
    }
    return out;
  }
  querySelector(sel) {
    if (String(sel)[0] !== '.') return null;
    const cls = String(sel).slice(1);
    return this._descendants([]).find((el) => el.classList && el.classList.contains(cls)) || null;
  }
  querySelectorAll(sel) {
    const classes = String(sel).split(',').map((s) => s.trim())
      .filter((s) => s[0] === '.').map((s) => s.slice(1));
    if (classes.length === 0) return [];
    return this._descendants([]).filter((el) => classes.some((c) => el.classList && el.classList.contains(c)));
  }

  addEventListener(type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); }
  removeEventListener(type, fn) {
    const list = this._listeners[type] || [];
    const i = list.indexOf(fn);
    if (i >= 0) list.splice(i, 1);
  }
  closest() { return null; }
  contains() { return false; }
  focus() {}
  blur() {}
  click() {}
}

// ---------------------------------------------------------------------------
// document / window shim
// ---------------------------------------------------------------------------
const htmlAttrs = { 'data-line-display': '1', 'data-clip-details': 'app-time' };
const documentElement = new El('html');
documentElement.getAttribute = (n) => (n in htmlAttrs ? htmlAttrs[n] : null);
documentElement.setAttribute = (n, v) => { htmlAttrs[n] = String(v); };

const body = new El('body');
const container = new El('div');
container.clientHeight = VIEWPORT;
container.id = 'listContainer';

const storage = new Map();
const rafQueue = [];

global.document = {
  body,
  documentElement,
  getElementById: (id) => registry.get(id) || null,
  createElement: (tag) => new El(tag),
  createTextNode: (text) => ({ nodeType: 3, textContent: String(text) }),
  createDocumentFragment: () => new El('fragment'),
  querySelector: () => null,
  querySelectorAll: () => [],
  elementFromPoint: () => null,
  addEventListener() {},
  removeEventListener() {},
  activeElement: null,
  readyState: 'complete'
};
global.localStorage = {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => { storage.set(k, String(v)); },
  removeItem: (k) => { storage.delete(k); }
};
global.window = {
  addEventListener() {}, removeEventListener() {},
  getComputedStyle: () => ({ getPropertyValue: () => '' }),
  getSelection: () => ({ removeAllRanges() {} }),
  innerWidth: 960, innerHeight: 720,
  pywebview: {}, DC: { state: {} },
  SAMPLE_THUMBNAIL_SVG: ''
};
global.window.localStorage = global.localStorage;
global.navigator = { userAgent: 'node' };
global.CSS = { escape: (s) => String(s) };
global.requestAnimationFrame = (fn) => { rafQueue.push(fn); return rafQueue.length; };
// Ramps / feature gates resolve to "off": no drag, no collection DnD.
global.isFeatureEnabled = () => false;

// Helpers render.js calls that live in sibling modules.
['formatClipForUI', 'sortAllClips', 'applyFilters', 'formatAppDisplayName', 'getFormatTag',
  'updateViewModeButton', 'getEffectiveViewMode', 'changeQuickViewLayoutPreset', 'toggleLivePreview',
  'syncLivePreview', 'notifySettingSaved', 'getZoomScale', 'syncSelectedIds', 'loadNextClipPage'
].forEach((n) => { if (typeof global[n] === 'undefined') global[n] = (...a) => a[0]; });

// Virtual-list state modules normally own; the harness seeds it directly.
global.clips = [];
global.allClips = [];
global.currentFlatItems = [];
global.selectedIndices = new Set();
global.selectedIndex = -1;
global.lastAnchorIndex = 0;
global.expandedIndex = -1;
global.contextTargetIndex = -1;
global.groupingMode = 'none';
global.currentCollection = 'all';
global.collapsedGroups = {};
global.hasMoreClips = false;

vm.runInThisContext(fs.readFileSync(path.join(REPO, 'ui', 'js', 'core', 'namespace.js'), 'utf8'),
  { filename: 'namespace.js' });
vm.runInThisContext(fs.readFileSync(path.join(REPO, 'ui', 'js', 'list', 'render.js'), 'utf8'),
  { filename: 'render.js' });

// ---------------------------------------------------------------------------
// Fixture + instrumentation
// ---------------------------------------------------------------------------
const realRender = global.renderVirtualWindow;
const calls = { render: 0, patch: 0 };
global.renderVirtualWindow = function () { calls.render++; return realRender.apply(this, arguments); };
const realPatch = global.syncSelectionDom;
global.syncSelectionDom = function () { calls.patch++; return realPatch.apply(this, arguments); };

function resetCounters() { calls.render = 0; calls.patch = 0; }

function seed() {
  registry.clear();
  registry.set('listContainer', container);
  container.children.length = 0;
  container.scrollTop = 0;
  rafQueue.length = 0;
  clips = Array.from({ length: CLIP_COUNT }, (_, i) => ({
    id: 1000 - i, text_content: 'clip ' + i, preview: 'clip ' + i,
    is_image: false, pinned: false, favorite: false, use_count: 0
  }));
  currentFlatItems = clips.map((clip, i) => ({ type: 'clip', clip, originalIdx: i }));
  setSelection(0);
  // Real layout pass: computes item.top/height and paints the pool once.
  invalidateHeights();
  resetCounters();
}

function setSelection(idx) {
  selectedIndex = idx;
  selectedIndices.clear();
  selectedIndices.add(idx);
  lastAnchorIndex = idx;
}

const pool = () => registry.get('virtualPool');
const spacer = () => registry.get('virtualSpacer');

function snapshot() {
  const rows = pool() ? pool().children : [];
  const rowIdx = rows.map((r) => r.getAttribute('data-idx'));
  return {
    rows: rowIdx.join(','),
    selected: rowIdx.filter((_, i) => rows[i].classList.contains('selected')).join(','),
    transform: pool() ? pool().style.transform : null,
    spacer: spacer() ? spacer().style.height : null
  };
}

function flushFrame() {
  const listeners = container._listeners['scroll'] || [];
  listeners.slice().forEach((fn) => fn({ type: 'scroll', target: container }));
  const queued = rafQueue.splice(0, rafQueue.length);
  queued.forEach((fn) => fn());
}

// ---------------------------------------------------------------------------
// Cases
// ---------------------------------------------------------------------------
const results = [];
function check(name, fn) {
  try { fn(); results.push({ name, ok: true }); console.log('PASS ' + name); }
  catch (e) { results.push({ name, ok: false, msg: e.message }); console.log('FAIL ' + name + ': ' + e.message); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }
function assertEq(actual, expected, what) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(what + ': expected ' + b + ', got ' + a);
}

// [from, to, expected rebuilds, expect viewport to move]
const MOVES = [
  { from: 0, to: 3, rebuilds: 0, scrolls: false },   // inside the window
  { from: 0, to: 20, rebuilds: 1, scrolls: true },  // below the window
  { from: 20, to: 0, rebuilds: 1, scrolls: true }   // back to the top
];

MOVES.forEach(({ from, to, rebuilds, scrolls }) => {
  check(`selection_move_${from}_to_${to}_${scrolls ? 'rebuilds_once' : 'patches_in_place'}`, () => {
    seed();
    if (from !== 0) scrollIndexIntoView(from);   // put the viewport at the start position
    const before = snapshot();
    const scrollTopBefore = container.scrollTop;
    resetCounters();

    setSelection(to);
    scrollIndexIntoView(to);          // the exact call the arrow/Home/End handlers make
    const afterMove = snapshot();

    assertEq(calls.render, rebuilds, 'rebuilds during the selection move');
    if (scrolls) {
      assert(calls.patch === 0, 'a scrolling move must rebuild, not patch (' + calls.patch + ' patches)');
      assert(
        container.scrollTop !== scrollTopBefore,
        'viewport must move (scrollTop stayed at ' + scrollTopBefore + ')'
      );
    } else {
      assert(calls.patch > 0, 'an in-place move must patch the rows');
      assertEq(container.scrollTop, scrollTopBefore, 'scrollTop for an in-place move');
    }
    assert(
      afterMove.selected === String(to),
      'selected rows after the move: expected "' + to + '", got "' + afterMove.selected + '"'
    );

    // Rule 3: whatever ran above must equal a fresh rebuild from the same state.
    resetCounters();
    global.renderVirtualWindow();
    assertEq(snapshot(), afterMove, 'patched window vs rebuilt window');
    assert(calls.render === 1, 'the forced rebuild ran once');
    if (!scrolls) {
      assert(before.rows === afterMove.rows, 'row set must not change for an in-window move');
    }
  });
});

check('programmatic_scroll_does_not_rebuild_again_on_the_next_frame', () => {
  seed();
  resetCounters();
  scrollIndexIntoView(20);
  const afterSync = calls.render;
  flushFrame();
  assertEq(afterSync, 1, 'synchronous rebuild for the scroll');
  assertEq(calls.render, 1, 'rebuilds after flushing the scroll frame');
});

check('real_scroll_rebuilds_once_for_the_new_viewport', () => {
  seed();
  resetCounters();
  container.scrollTop = ROW_H * 12;
  flushFrame();
  assertEq(calls.render, 1, 'rebuilds for a user scroll');
  const rows = pool().children;
  assert(
    parseInt(rows[0].getAttribute('data-idx'), 10) > 0,
    'window must follow the new scroll position (first row was ' + rows[0].getAttribute('data-idx') + ')'
  );
  // Idempotent: the same position flushed twice must not rebuild again.
  flushFrame();
  assertEq(calls.render, 1, 'rebuilds after a second flush at the same position');
});

check('same_length_rename_invalidates_the_measured_height_key', () => {
  // A measured row height is keyed by the clip's rendered content. Keying on title
  // LENGTHS made "Build log" and "Deploy!!!" share a key, so the second title kept
  // the first one's row height and could clip its text.
  seed();
  const renamedA = { id: 7, custom_title: 'Build log', text_content: 'x', is_image: false };
  const renamedB = { id: 7, custom_title: 'Deploy!!!', text_content: 'x', is_image: false };
  assertEq(String(renamedA.custom_title).length, String(renamedB.custom_title).length,
    'fixture titles must have equal length');
  assert(
    clipHeightFingerprint(renamedA) !== clipHeightFingerprint(renamedB),
    'same-length rename must produce a different height key'
  );
  assert(
    clipHeightFingerprint({ id: 8, tags: ['alpha'] }) !== clipHeightFingerprint({ id: 8, tags: ['beta!'] }),
    'same-length tag change must produce a different height key'
  );
});

check('empty_list_needs_no_rebuild_for_selection', () => {
  seed();
  clips = [];
  currentFlatItems = [];
  selectedIndices.clear();
  resetCounters();
  scrollIndexIntoView(0);           // no flat items -> nothing to scroll to
  assertEq(calls.render, 0, 'rebuilds on an empty list');
  assertEq(calls.patch, 0, 'patches on an empty list');
});

check('click_on_selected_row_keeps_multi_selection_for_drag', () => {
  // Batch drag reads selectedIndices on pointerdown. If a plain click on a row
  // that is already part of the group collapses the selection to that row, the
  // drag can only ever carry one clip.
  seed();
  selectedIndices.clear();
  selectedIndices.add(0);
  selectedIndices.add(2);
  global.renderVirtualWindow();
  const row = pool().children.find((r) => r.getAttribute('data-idx') === '2');
  assert(row, 'row 2 must be rendered');
  row.onclick({ target: { closest: () => null }, ctrlKey: false, shiftKey: false, altKey: false });
  assertEq(Array.from(selectedIndices).sort((a, b) => a - b), [0, 2], 'selection after clicking a selected row');
  assertEq(selectedIndex, 2, 'selectedIndex follows the clicked row');

  // A click on an unselected row still resets to that single row.
  const other = pool().children.find((r) => r.getAttribute('data-idx') === '1');
  other.onclick({ target: { closest: () => null }, ctrlKey: false, shiftKey: false, altKey: false });
  assertEq(Array.from(selectedIndices), [1], 'selection after clicking an unselected row');
});

const failed = results.filter((r) => !r.ok).length;
console.log('');
console.log('SUMMARY ' + (results.length - failed) + '/' + results.length + ' invariants hold');
process.exit(failed === 0 ? 0 : 1);
