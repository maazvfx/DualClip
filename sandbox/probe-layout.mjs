// Where do the missing milliseconds go? Times forced layout readers and the
// DOM writes inside a pass.
import { launchBrowser, openApp } from './lib.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 600, height: 820 }, deviceScaleFactor: 1 });
const server = await openApp(page, { clips: 500 });
await page.waitForTimeout(400);

await page.evaluate(() => {
  const acc = window.__acc = {
    scrollHeightMs: 0, scrollHeightCalls: 0, scrollHeightMax: 0,
    clientHeightMs: 0, styleWriteMs: 0, passMs: 0, passes: 0, updateMs: 0
  };
  const desc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
    configurable: true,
    get() {
      const t = performance.now();
      const v = desc.get.call(this);
      const d = performance.now() - t;
      acc.scrollHeightMs += d;
      acc.scrollHeightCalls++;
      if (d > acc.scrollHeightMax) acc.scrollHeightMax = d;
      return v;
    }
  });
  const origClient = window.getEffectiveClientHeight;
  window.getEffectiveClientHeight = function () {
    const t = performance.now();
    try { return origClient.apply(this, arguments); } finally { acc.clientHeightMs += performance.now() - t; }
  };
  const origPass = window.renderVirtualWindow;
  window.renderVirtualWindow = function () {
    const t = performance.now();
    try { return origPass.apply(this, arguments); } finally { acc.passMs += performance.now() - t; acc.passes++; }
  };
  const origUpd = window.updateRowElement;
  window.updateRowElement = function () {
    const t = performance.now();
    try { return origUpd.apply(this, arguments); } finally { acc.updateMs += performance.now() - t; }
  };
});

await page.mouse.move(300, 500);
await page.waitForTimeout(200);
await page.evaluate(() => { Object.assign(window.__acc, { passMs: 0, passes: 0, updateMs: 0, scrollHeightMs: 0, scrollHeightCalls: 0, scrollHeightMax: 0, clientHeightMs: 0 }); });
for (let i = 0; i < 25; i++) {
  await page.mouse.wheel(0, 150);
  await page.waitForTimeout(20);
}
await page.waitForTimeout(200);

const acc = await page.evaluate(() => {
  const a = window.__acc;
  return {
    passes: a.passes,
    passAvg: +(a.passMs / Math.max(1, a.passes)).toFixed(2),
    updateAvg: +(a.updateMs / Math.max(1, a.passes)).toFixed(2),
    forcedLayoutAvg: +(a.scrollHeightMs / Math.max(1, a.passes)).toFixed(2),
    forcedLayoutCalls: a.scrollHeightCalls,
    forcedLayoutMax: +a.scrollHeightMax.toFixed(2),
    clientHeightAvg: +(a.clientHeightMs / Math.max(1, a.passes)).toFixed(2),
    poolChildren: document.getElementById('virtualPool').children.length,
    measured: typeof _measuredClipHeights !== 'undefined' ? _measuredClipHeights.size : -1
  };
});
console.log(JSON.stringify(acc, null, 2));
await browser.close();
await server.close();
