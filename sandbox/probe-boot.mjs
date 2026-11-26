// Diagnostics: boot timeline and any missing resources.
import { launchBrowser, startServer, UI_DIR } from './lib.mjs';
import fs from 'node:fs';
import path from 'node:path';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 600, height: 820 }, deviceScaleFactor: 1 });
const bad = [];
page.on('response', (r) => {
  if (r.status() >= 400) bad.push(r.status() + ' ' + r.url());
});
page.on('requestfailed', (r) => bad.push('failed ' + r.url()));
const mock = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname.slice(1)), 'mock-bridge.js'), 'utf8');
await page.addInitScript(`window.__MOCK_CONFIG = {clips:500};\n` + mock);
const server = await startServer();
const t0 = Date.now();
await page.goto(server.url + '/index.html', { waitUntil: 'load' });
const loadMs = Date.now() - t0;
await page.waitForSelector('#virtualPool .clip-row', { timeout: 20000 });
await page.waitForTimeout(1500);
const timing = await page.evaluate(() => {
  const nav = performance.getEntriesByType('navigation')[0] || {};
  const paints = performance.getEntriesByType('paint').map(p => ({ name: p.name, t: +p.startTime.toFixed(1) }));
  const res = performance.getEntriesByType('resource')
    .map(r => ({ url: r.name.split('/').pop(), dur: +r.duration.toFixed(1), size: r.transferSize }))
    .sort((a, b) => b.dur - a.dur).slice(0, 8);
  return {
    domContentLoaded: +(nav.domContentLoadedEventEnd || 0).toFixed(1),
    loadEvent: +(nav.loadEventEnd || 0).toFixed(1),
    responseEnd: +(nav.responseEnd || 0).toFixed(1),
    paints,
    firstRowAt: +(window.__firstRowAt || 0).toFixed(1),
    firstRowPainted: +(window.__firstRowPainted || 0).toFixed(1),
    slowestResources: res,
    rows: document.querySelectorAll('#virtualPool .clip-row').length
  };
});
console.log(JSON.stringify({ loadMs, timing, bad: bad.slice(0, 12) }, null, 2));
await browser.close();
await server.close();
