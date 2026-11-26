// A/B the scroll-idle render gate in one page with identical workloads.
import { launchBrowser, openApp, installProbes, cdpMetrics, diffMetrics } from './lib.mjs';
const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 600, height: 820 }, deviceScaleFactor: 1 });
const server = await openApp(page, { clips: 500 });
const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');
await installProbes(page);
await page.waitForTimeout(400);

async function run(label) {
  await page.evaluate(() => { document.getElementById('listContainer').scrollTop = 0; });
  await page.waitForTimeout(250);
  await page.mouse.move(300, 460);
  await page.evaluate(() => window.__perf.reset());
  const before = await cdpMetrics(cdp);
  for (let i = 0; i < 120; i++) {
    await page.mouse.wheel(0, 120);
    if (i % 20 === 10) await page.evaluate((n) => {
      window.onClipAdded({ id: 'live-' + n, text_content: 'live clip ' + n, preview: 'live clip ' + n, ts: Date.now(), collection: 'all' });
    }, i);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(400);
  const after = await cdpMetrics(cdp);
  const perf = await page.evaluate(() => ({
    passes: window.__perf.renderPasses.slice(),
    scrollTop: document.getElementById('listContainer').scrollTop
  }));
  const d = diffMetrics(before, after);
  const p = perf.passes.length || 1;
  const sorted = perf.passes.slice().sort((a, b) => a - b);
  console.log(label.padEnd(14), 'passes', p, 'p50', sorted[Math.floor(sorted.length / 2)].toFixed(1),
    'max', sorted[sorted.length - 1].toFixed(1),
    'style/pass', (d.RecalcStyleDuration * 1000 / p).toFixed(2),
    'layout/pass', (d.LayoutDuration * 1000 / p).toFixed(2),
    'scrollTop', perf.scrollTop);
}
await run('gate-on');
await page.evaluate(() => { window.__dcIsScrolling = () => false; });
await run('gate-off');
await page.evaluate(() => { window.__dcIsScrolling = () => false; });
await run('gate-off-2');
await browser.close();
await server.close();
