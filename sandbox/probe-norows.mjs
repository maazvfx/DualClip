import { launchBrowser, openApp, installProbes, cdpMetrics, diffMetrics } from './lib.mjs';
const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 600, height: 820 }, deviceScaleFactor: 1 });
const server = await openApp(page, { clips: 500 });
const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');
await installProbes(page);
await page.waitForTimeout(400);

async function measure(label, step) {
  await page.waitForTimeout(200);
  await page.evaluate(() => window.__perf.reset());
  const before = await cdpMetrics(cdp);
  for (let i = 0; i < 100; i++) {
    await page.evaluate(step, i);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
  }
  await page.waitForTimeout(150);
  const after = await cdpMetrics(cdp);
  const d = diffMetrics(before, after);
  const n = 100;
  console.log(label.padEnd(24),
    'style/pass', (d.RecalcStyleDuration * 1000 / n).toFixed(2),
    'layout/pass', (d.LayoutDuration * 1000 / n).toFixed(2),
    'script/pass', (d.ScriptDuration * 1000 / n).toFixed(2),
    'nodes', await page.evaluate(() => window.__perf.nodeCreates));
}

await measure('same-position', () => { renderVirtualWindow(); });
await measure('one-row-shift', (i) => {
  const c = document.getElementById('listContainer');
  c.scrollTop = i % 2 ? 55 : 0;
  renderVirtualWindow();
});
await browser.close();
await server.close();
