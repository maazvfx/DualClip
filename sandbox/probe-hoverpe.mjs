// Is the remaining style cost during wheel scroll the hover hit-test itself?
import { launchBrowser, openApp, installProbes, cdpMetrics, diffMetrics } from './lib.mjs';
const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 600, height: 820 }, deviceScaleFactor: 1 });
const server = await openApp(page, { clips: 500 });
const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');
await installProbes(page);
await page.waitForTimeout(400);

async function run(label, x, y) {
  await page.evaluate(() => { document.getElementById('listContainer').scrollTop = 0; });
  await page.waitForTimeout(250);
  await page.mouse.move(x, y);
  await page.evaluate(() => window.__perf.reset());
  const before = await cdpMetrics(cdp);
  for (let i = 0; i < 120; i++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(16); }
  await page.waitForTimeout(250);
  const after = await cdpMetrics(cdp);
  const passes = await page.evaluate(() => window.__perf.renderPasses.length) || 1;
  const d = diffMetrics(before, after);
  console.log(label.padEnd(20), 'passes', passes,
    'style/pass', (d.RecalcStyleDuration * 1000 / passes).toFixed(2),
    'layout/pass', (d.LayoutDuration * 1000 / passes).toFixed(2),
    'script/pass', (d.ScriptDuration * 1000 / passes).toFixed(2));
}
await run('current', 300, 460);
await run('pointer-at-edge', 597, 460);
await page.addStyleTag({ content: '#listContainer.is-scrolling .clip-row { pointer-events: none; }' });
await run('rows-no-hit-test', 300, 460);
await run('rows-no-hit-test-2', 300, 460);
await browser.close();
await server.close();
