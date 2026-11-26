// A/B the scroll-freeze rule inside one page: freeze on vs freeze defeated.
import { launchBrowser, openApp, installProbes, cdpMetrics, diffMetrics } from './lib.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 600, height: 820 }, deviceScaleFactor: 1 });
const server = await openApp(page, { clips: 500 });
const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');
await installProbes(page);
await page.waitForTimeout(400);

async function run(label) {
  await page.evaluate(() => { const c = document.getElementById('listContainer'); c.scrollTop = 0; });
  await page.waitForTimeout(250);
  await page.mouse.move(300, 460);
  await page.evaluate(() => window.__perf.reset());
  const before = await cdpMetrics(cdp);
  for (let i = 0; i < 120; i++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(16); }
  await page.waitForTimeout(250);
  const after = await cdpMetrics(cdp);
  const passes = await page.evaluate(() => window.__perf.renderPasses.length) || 1;
  const d = diffMetrics(before, after);
  const scrolled = await page.evaluate(() => document.getElementById('listContainer').scrollTop);
  console.log(label.padEnd(14), 'passes', passes, 'scrollTop', scrolled,
    'style/pass', (d.RecalcStyleDuration * 1000 / passes).toFixed(2),
    'layout/pass', (d.LayoutDuration * 1000 / passes).toFixed(2),
    'script/pass', (d.ScriptDuration * 1000 / passes).toFixed(2),
    'cssPerPass', await page.evaluate(() => window.__perf.renderPasses.length));
}
await run('freeze-on');
await page.addStyleTag({ content: '#listContainer.is-scrolling .clip-row { transition: background .08s ease !important; } #listContainer.is-scrolling .clip-row * { transition: revert !important; }' });
await run('freeze-off');
await run('freeze-off-2');
await browser.close();
await server.close();
