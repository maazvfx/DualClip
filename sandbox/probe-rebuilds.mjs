import { launchBrowser, openApp } from './lib.mjs';
const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 600, height: 820 }, deviceScaleFactor: 1 });
const server = await openApp(page, { clips: 500 });
await page.waitForTimeout(400);
await page.evaluate(() => {
  window.__c = { rows: 0, passes: 0, headers: 0 };
  const r = window.renderVirtualWindow;
  window.renderVirtualWindow = function () { window.__c.passes++; return r.apply(this, arguments); };
  const cr = window.createRowElement;
  window.createRowElement = function () { window.__c.rows++; return cr.apply(this, arguments); };
  const ch = window.createHeaderElement;
  window.createHeaderElement = function () { window.__c.headers++; return ch.apply(this, arguments); };
});
await page.mouse.move(300, 460);
await page.evaluate(() => { window.__c = { rows: 0, passes: 0, headers: 0 }; });
for (let i = 0; i < 100; i++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(16); }
await page.waitForTimeout(200);
const out = await page.evaluate(() => ({ ...window.__c, rowsBuiltPerPass: +(window.__c.rows / Math.max(1, window.__c.passes)).toFixed(2) }));
console.log(JSON.stringify(out));
await browser.close();
await server.close();
