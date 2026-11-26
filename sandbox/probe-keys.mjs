import { launchBrowser, openApp } from './lib.mjs';
const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 600, height: 820 }, deviceScaleFactor: 1 });
const server = await openApp(page, { clips: 500 });
await page.waitForTimeout(400);
await page.mouse.move(300, 460);
const before = await page.evaluate(() => Array.from(document.getElementById('virtualPool').children).map((e) => e.__dcKey || 'NONE'));
await page.mouse.wheel(0, 120);
await page.waitForTimeout(250);
const after = await page.evaluate(() => ({
  keys: Array.from(document.getElementById('virtualPool').children).map((e) => e.__dcKey || 'NONE'),
  heights: currentFlatItems.slice(0, 5).map((i) => [i.originalIdx, i.height, i.visualRowIdx]),
  pool: document.getElementById('virtualPool').children.length
}));
const overlap = after.keys.filter((k) => before.includes(k)).length;
console.log(JSON.stringify({ before: before.slice(0, 3), after: after.keys.slice(0, 3), overlap, beforeCount: before.length, afterCount: after.keys.length, heights: after.heights }, null, 1));
await browser.close();
await server.close();
