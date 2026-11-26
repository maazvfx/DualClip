// Micro-probe: where does a list render pass actually spend its time?
// Breaks the pass into row construction (JS + HTML parse), attach, and layout.
import { launchBrowser, openApp } from './lib.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 600, height: 820 }, deviceScaleFactor: 1 });
const server = await openApp(page, { clips: 500 });
await page.waitForTimeout(300);

const out = await page.evaluate(async () => {
  const pool = document.getElementById('virtualPool');
  const container = document.getElementById('listContainer');
  const items = currentFlatItems.filter((i) => i.type === 'clip').slice(5, 35);
  const time = (fn) => {
    const t = performance.now();
    fn();
    return performance.now() - t;
  };
  const timeLayout = (fn) => {
    fn();
    const t = performance.now();
    void container.scrollHeight;
    return performance.now() - t;
  };

  // 1. Build rows only, detached.
  let built = [];
  const buildMs = time(() => {
    built = items.map((it) => createRowElement(it.clip, it.originalIdx, it.height, it.visualRowIdx));
  });

  // 2. Existing rows already in the pool: re-attach them after a clear.
  const existing = Array.from(pool.children);
  const reattachMs = timeLayout(() => {
    pool.replaceChildren();
    const frag = document.createDocumentFragment();
    for (const el of existing) frag.appendChild(el);
    pool.appendChild(frag);
  });

  // 3. Build + attach fresh rows (the current behaviour).
  const freshMs = timeLayout(() => {
    pool.replaceChildren();
    const frag = document.createDocumentFragment();
    for (const it of items) frag.appendChild(createRowElement(it.clip, it.originalIdx, it.height, it.visualRowIdx));
    pool.appendChild(frag);
  });

  // 4. Separately: layout cost alone after mutating one text node in each row.
  const touchMs = timeLayout(() => {
    for (const el of pool.children) {
      const t = el.querySelector('.row-text');
      if (t) t.textContent = t.textContent;
    }
  });

  // 5. Node counts
  const counts = {
    rows: items.length,
    nodesPerRow: Math.round(Array.from(pool.children).reduce((a, el) => a + el.getElementsByTagName('*').length + 1, 0) / Math.max(1, pool.children.length)),
    totalDocumentNodes: document.getElementsByTagName('*').length
  };

  // 6. Style recalc cost of changing a class on every visible row
  const classMs = timeLayout(() => {
    for (const el of pool.children) { el.classList.toggle('selected'); }
    for (const el of pool.children) { el.classList.toggle('selected'); }
  });

  return { buildMs, reattachMs, freshMs, touchMs, classMs, counts };
});

console.log(JSON.stringify(out, null, 2));
await browser.close();
await server.close();
