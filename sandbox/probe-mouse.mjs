// Does the pointer position still change style cost while scrolling?
// Pointer in the list = hover target keeps changing; pointer outside = no hover.
import { launchBrowser, openApp, installProbes, cdpMetrics, diffMetrics } from './lib.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 600, height: 820 }, deviceScaleFactor: 1 });
const server = await openApp(page, { clips: 500 });
const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');
await installProbes(page);
await page.waitForTimeout(400);

async function run(x, y, label) {
  await page.evaluate(() => { const c = document.getElementById('listContainer'); c.scrollTop = 0; });
  await page.waitForTimeout(200);
  await page.mouse.move(x, y);
  await page.evaluate(() => window.__perf.reset());
  const before = await cdpMetrics(cdp);
  for (let i = 0; i < 120; i++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(16); }
  await page.waitForTimeout(250);
  const after = await cdpMetrics(cdp);
  const passes = await page.evaluate(() => window.__perf.renderPasses.length) || 1;
  const d = diffMetrics(before, after);
  console.log(label.padEnd(18), 'passes', passes,
    'style/pass', (d.RecalcStyleDuration * 1000 / passes).toFixed(2),
    'layout/pass', (d.LayoutDuration * 1000 / passes).toFixed(2),
    'paint/pass', ((d.TaskDuration - d.ScriptDuration - d.LayoutDuration - d.RecalcStyleDuration) * 1000 / passes).toFixed(2));
}
await run(300, 460, 'pointer-in-list');
await run(5, 5, 'pointer-outside');
await run(300, 460, 'pointer-in-again');
await browser.close();
await server.close();
