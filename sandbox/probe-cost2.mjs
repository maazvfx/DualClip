// Probe 2: how much of the per-pass cost is the row's own DOM size, and does
// CSS containment change layout/style cost? Also reports the 404 resource.
import { launchBrowser, openApp } from './lib.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 600, height: 820 }, deviceScaleFactor: 1 });
const bad = [];
page.on('response', (r) => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url()); });
const server = await openApp(page, { clips: 500 });
await page.waitForTimeout(300);

const out = await page.evaluate(async () => {
  const cdp = null;
  const pool = document.getElementById('virtualPool');
  const container = document.getElementById('listContainer');
  const items = currentFlatItems.filter((i) => i.type === 'clip').slice(5, 35);
  const layoutTime = (fn) => {
    fn();
    const t = performance.now();
    void container.scrollHeight;
    return +(performance.now() - t).toFixed(2);
  };

  const base = layoutTime(() => {
    pool.replaceChildren();
    const frag = document.createDocumentFragment();
    for (const it of items) frag.appendChild(createRowElement(it.clip, it.originalIdx, it.height, it.visualRowIdx));
    pool.appendChild(frag);
  });

  // Same pass with containment on the rows.
  const style = document.createElement('style');
  style.textContent = '.clip-row { contain: content; }';
  document.head.appendChild(style);
  const contained = layoutTime(() => {
    pool.replaceChildren();
    const frag = document.createDocumentFragment();
    for (const it of items) frag.appendChild(createRowElement(it.clip, it.originalIdx, it.height, it.visualRowIdx));
    pool.appendChild(frag);
  });
  style.remove();

  // Minimal rows: same text, 6 nodes instead of 25.
  const minimal = layoutTime(() => {
    pool.replaceChildren();
    const frag = document.createDocumentFragment();
    for (const it of items) {
      const d = document.createElement('div');
      d.className = 'clip-row';
      d.style.height = it.height + 'px';
      d.innerHTML = '<div class="row-inner"><div class="row-text">' +
        (it.clip.text_content || '').slice(0, 120) + '</div><div class="meta-app">Code</div></div>';
      frag.appendChild(d);
    }
    pool.appendChild(frag);
  });

  // Reattach existing rows untouched.
  const keep = Array.from(pool.children);
  const reattach = layoutTime(() => {
    pool.replaceChildren();
    const frag = document.createDocumentFragment();
    for (const el of keep) frag.appendChild(el);
    pool.appendChild(frag);
  });

  // Text update on all rows (what a recycled pass must do).
  const textUpdate = layoutTime(() => {
    for (const el of pool.children) {
      const t = el.querySelector('.row-text');
      if (t && t.firstChild) t.firstChild.textContent = 'updated text for this row';
    }
  });

  return { base, contained, minimal, reattach, textUpdate, nodes: document.getElementsByTagName('*').length };
});

console.log(JSON.stringify(out, null, 2));
console.log('bad responses:', bad.slice(0, 5));
await browser.close();
await server.close();
