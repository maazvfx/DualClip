// CPU profile of the scroll path: aggregates self time per function.
import { launchBrowser, openApp } from './lib.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 600, height: 820 }, deviceScaleFactor: 1 });
const server = await openApp(page, { clips: 500 });
await page.waitForTimeout(400);

const cdp = await page.context().newCDPSession(page);
await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
await page.mouse.move(300, 500);
await page.waitForTimeout(200);
await cdp.send('Profiler.start');
for (let i = 0; i < 25; i++) {
  await page.mouse.wheel(0, 150);
  await page.waitForTimeout(20);
}
const { profile } = await cdp.send('Profiler.stop');

// Aggregate self time per function.
const byId = new Map(profile.nodes.map((n) => [n.id, n]));
const selfTime = new Map();
const total = profile.samples.length;
const counts = new Map();
for (const id of profile.samples) counts.set(id, (counts.get(id) || 0) + 1);
const interval = profile.endTime - profile.startTime;
for (const [id, count] of counts) {
  const node = byId.get(id);
  if (!node) continue;
  const name = (node.callFrame.functionName || '(anonymous)') +
    (node.callFrame.url ? ' @ ' + node.callFrame.url.split('/').pop() + ':' + node.callFrame.lineNumber : '');
  selfTime.set(name, (selfTime.get(name) || 0) + count);
}
const ranked = [...selfTime.entries()]
  .map(([name, count]) => ({ name, ms: +((count / total) * interval / 1000).toFixed(1), pct: +((count / total) * 100).toFixed(1) }))
  .sort((a, b) => b.ms - a.ms)
  .slice(0, 25);

console.log('samples', total, 'window', (interval / 1000).toFixed(0) + 'ms');
console.log(JSON.stringify(ranked, null, 1));
await browser.close();
await server.close();
