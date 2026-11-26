// Probe 3: attribute the 20+ ms render pass to its sub-steps.
import { launchBrowser, openApp } from './lib.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 600, height: 820 }, deviceScaleFactor: 1 });
const server = await openApp(page, { clips: 500 });
await page.waitForTimeout(400);

await page.evaluate(() => {
  const acc = window.__sub = { renderVirtualWindow: [], createRowElement: [], createHeaderElement: [], getEffectiveClientHeight: [], getRowHeight: [], scrollHeightReads: 0 };
  const wrap = (name) => {
    const orig = window[name];
    if (typeof orig !== 'function') return;
    window[name] = function () {
      const t = performance.now();
      try { return orig.apply(this, arguments); } finally { acc[name].push(performance.now() - t); }
    };
  };
  ['renderVirtualWindow', 'createRowElement', 'createHeaderElement', 'getEffectiveClientHeight', 'getRowHeight'].forEach(wrap);

  // Count how many times the pass forces a synchronous layout.
  const desc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
    configurable: true,
    get() { acc.scrollHeightReads++; return desc.get.call(this); }
  });
});

await page.mouse.move(300, 500);
for (let i = 0; i < 20; i++) {
  await page.mouse.wheel(0, 160);
  await page.waitForTimeout(20);
}
await page.waitForTimeout(200);

const out = await page.evaluate(() => {
  const sum = (a) => +a.reduce((x, y) => x + y, 0).toFixed(1);
  const avg = (a) => a.length ? +(sum(a) / a.length).toFixed(2) : 0;
  const s = window.__sub;
  return {
    passes: s.renderVirtualWindow.length,
    passAvg: avg(s.renderVirtualWindow),
    passTotal: sum(s.renderVirtualWindow),
    createRowAvg: avg(s.createRowElement),
    createRowCount: s.createRowElement.length,
    createRowTotal: sum(s.createRowElement),
    headerAvg: avg(s.createHeaderElement),
    headerCount: s.createHeaderElement.length,
    clientHeightAvg: avg(s.getEffectiveClientHeight),
    clientHeightCalls: s.getEffectiveClientHeight.length,
    rowHeightAvg: avg(s.getRowHeight),
    rowHeightCalls: s.getRowHeight.length,
    scrollHeightReads: s.scrollHeightReads,
    measuredKeys: typeof _measuredClipHeights !== 'undefined' ? _measuredClipHeights.size : -1,
    heightSig: typeof _heightSig !== 'undefined' ? _heightSig : '',
    poolRows: document.querySelectorAll('#virtualPool .clip-row').length
  };
});

console.log(JSON.stringify(out, null, 2));
await browser.close();
await server.close();
