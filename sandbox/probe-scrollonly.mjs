import { launchBrowser, openApp, cdpMetrics, diffMetrics } from './lib.mjs';
const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 600, height: 820 }, deviceScaleFactor: 1 });
const server = await openApp(page, { clips: 500 });
const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');
await page.waitForTimeout(400);
async function run(disableRender) {
  await page.evaluate((d) => {
    const c = document.getElementById('listContainer');
    c.scrollTop = 0;
    if (d) { window.__origRVW = window.renderVirtualWindow; window.renderVirtualWindow = function () {}; }
    else if (window.__origRVW) { window.renderVirtualWindow = window.__origRVW; }
  }, disableRender);
  await page.waitForTimeout(120);
  await page.mouse.move(300, 460);
  const before = await cdpMetrics(cdp);
  for (let i = 0; i < 120; i++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(16); }
  await page.waitForTimeout(200);
  const after = await cdpMetrics(cdp);
  const d = diffMetrics(before, after);
  return { styleMs: +(d.RecalcStyleDuration * 1000).toFixed(0), layoutMs: +(d.LayoutDuration * 1000).toFixed(0), scriptMs: +(d.ScriptDuration * 1000).toFixed(0), taskMs: +(d.TaskDuration * 1000).toFixed(0) };
}
console.log('no render:', JSON.stringify(await run(true)));
await page.reload();
await page.waitForSelector('#virtualPool .clip-row');
await page.waitForTimeout(600);
await cdp.send('Performance.enable');
console.log('with render:', JSON.stringify(await run(false)));
await browser.close();
await server.close();
