// Stable scroll benchmark. Render-pass wall time varies between runs, so this
// reports CDP counters (style recalc, layout, script, total task time) per pass
// as well, and repeats the workload to report a median.
//
//   node bench.mjs --label opt1 --clips 500 --repeat 3
import { launchBrowser, openApp, installProbes, stats, cdpMetrics, diffMetrics, report } from './lib.mjs';

const argv = process.argv.slice(2);
const arg = (name, def) => {
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : def;
};
const LABEL = arg('label', 'bench');
const CLIPS = Number(arg('clips', 500));
const REPEAT = Number(arg('repeat', 3));
const STEPS = Number(arg('steps', 120));
const DELTA = Number(arg('delta', 120));

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 600, height: 820 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
const server = await openApp(page, { clips: CLIPS });
const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');
await installProbes(page);
await page.waitForTimeout(400);

async function scrollOnce() {
  // Reset to the top so every repetition covers the same distance.
  await page.evaluate(() => {
    const c = document.getElementById('listContainer');
    c.scrollTop = 0;
    window.__perf.reset();
  });
  await page.waitForTimeout(150);
  await page.mouse.move(300, 460);
  const before = await cdpMetrics(cdp);
  await page.evaluate(() => window.__perf.reset());
  for (let i = 0; i < STEPS; i++) {
    await page.mouse.wheel(0, DELTA);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(200);
  const after = await cdpMetrics(cdp);
  const perf = await page.evaluate(() => ({
    passes: window.__perf.renderPasses.slice(),
    nodeCreates: window.__perf.nodeCreates,
    rows: document.querySelectorAll('#virtualPool .clip-row').length,
    clips: window.allClips.length
  }));
  const d = diffMetrics(before, after);
  const passes = perf.passes.length || 1;
  return {
    passes: perf.passes.length,
    passP50: stats(perf.passes).p50,
    passP95: stats(perf.passes).p95,
    styleMsPerPass: +((d.RecalcStyleDuration * 1000) / passes).toFixed(2),
    layoutMsPerPass: +((d.LayoutDuration * 1000) / passes).toFixed(2),
    scriptMsPerPass: +((d.ScriptDuration * 1000) / passes).toFixed(2),
    taskMsPerPass: +((d.TaskDuration * 1000) / passes).toFixed(2),
    nodesPerPass: Math.round(perf.nodeCreates / passes),
    rows: perf.rows,
    clips: perf.clips,
    heapMB: +(after.JSHeapUsedSize / 1048576).toFixed(1)
  };
}

const runs = [];
for (let r = 0; r < REPEAT; r++) {
  runs.push(await scrollOnce());
}
const med = (key) => {
  const vals = runs.map((x) => x[key]).sort((a, b) => a - b);
  return vals[Math.floor(vals.length / 2)];
};
const summary = {
  label: LABEL,
  clips: CLIPS,
  repeat: REPEAT,
  steps: STEPS,
  passP50: med('passP50'),
  passP95: med('passP95'),
  styleMsPerPass: med('styleMsPerPass'),
  layoutMsPerPass: med('layoutMsPerPass'),
  scriptMsPerPass: med('scriptMsPerPass'),
  taskMsPerPass: med('taskMsPerPass'),
  nodesPerPass: med('nodesPerPass'),
  heapMB: med('heapMB'),
  runs,
  errors
};
report('bench-' + LABEL, summary);
console.log(JSON.stringify(summary, null, 2));
await browser.close();
await server.close();
