import { launchBrowser, openApp, cdpMetrics, diffMetrics } from './lib.mjs';
const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 600, height: 820 }, deviceScaleFactor: 1 });
const server = await openApp(page, { clips: 500 });
const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');
await page.waitForTimeout(500);

async function measure(kind) {
  await page.evaluate(() => { document.getElementById('listContainer').scrollTop = 0; });
  await page.waitForTimeout(150);
  if (kind === 'wheel') await page.mouse.move(300, 460);
  else await page.mouse.move(5, 5);
  const before = await cdpMetrics(cdp);
  if (kind === 'wheel') {
    for (let i = 0; i < 100; i++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(16); }
  } else {
    for (let i = 0; i < 100; i++) {
      await page.evaluate(() => { document.getElementById('listContainer').scrollTop += 120; });
      await page.waitForTimeout(16);
    }
  }
  await page.waitForTimeout(200);
  const after = await cdpMetrics(cdp);
  const d = diffMetrics(before, after);
  return { kind, styleMs: +(d.RecalcStyleDuration * 1000).toFixed(0), layoutMs: +(d.LayoutDuration * 1000).toFixed(0), styleCount: d.RecalcStyleCount, layoutCount: d.LayoutCount, scriptMs: +(d.ScriptDuration * 1000).toFixed(0) };
}
console.log(JSON.stringify([await measure('wheel'), await measure('programmatic')], null, 1));
await browser.close();
await server.close();
