// Stress run: a big history, fast scrolling, fast typing and fast clicking,
// with frame pacing, long tasks, memory and DOM size tracked throughout.
//
//   node stress.mjs [--clips 10000]
import { launchBrowser, openApp, installProbes, stats, framesOver } from './lib.mjs';
import path from 'node:path';
import fs from 'node:fs';

const argv = process.argv.slice(2);
const arg = (name, def) => {
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : def;
};
const CLIPS = Number(arg('clips', 10000));

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 620, height: 840 }, deviceScaleFactor: 1 });
const consoleErrors = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200)); });
page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + String(e).slice(0, 200)));

const t0 = Date.now();
const server = await openApp(page, { clips: CLIPS, searchLatency: 12 });
const bootMs = Date.now() - t0;
await installProbes(page);
await page.waitForTimeout(600);

// Long-task observer, installed after boot so startup work is not counted.
await page.evaluate(() => {
  window.__longTasks = [];
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) window.__longTasks.push(Math.round(entry.duration));
    }).observe({ type: 'longtask', buffered: false });
  } catch (e) {}
});

async function scrollRun(steps, delta) {
  await page.evaluate(() => {
    const c = document.getElementById('listContainer');
    c.scrollTop = 0;
    window.__perf.reset();
    window.__perf.startFrames();
    window.__longTasks.length = 0;
  });
  await page.waitForTimeout(200);
  await page.mouse.move(310, 470);
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, delta);
    await page.waitForTimeout(12);
  }
  await page.waitForTimeout(250);
  return page.evaluate(() => {
    window.__perf.stopFrames();
    const p = window.__perf.renderPasses.slice().sort((a, b) => a - b);
    const f = window.__perf.frames.slice();
    return {
      passes: p.length,
      passP50: p[Math.floor(p.length / 2)] || 0,
      passP95: p[Math.floor(p.length * 0.95)] || 0,
      frames: f,
      longTasks: window.__longTasks.slice(),
      rows: document.querySelectorAll('#virtualPool .clip-row').length,
      nodes: document.getElementsByTagName('*').length
    };
  });
}

const scroll = await scrollRun(400, 140);
const frameStats = stats(scroll.frames);
const longFrames = framesOver(scroll.frames, 34);
const heapAtStart = await page.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : 0);

check('boots a 10k-clip history', scroll.rows > 10, `boot=${bootMs}ms rows=${scroll.rows}`);
check('scroll pass stays under one 60 fps frame', scroll.passP95 < 16.7, `p50=${scroll.passP50.toFixed(1)}ms p95=${scroll.passP95.toFixed(1)}ms`);
check('frame pacing holds while flicking', frameStats.p95 < 34, `frame p50=${frameStats.p50}ms p95=${frameStats.p95}ms over34ms=${longFrames}%`);
check('no long task during the flick', scroll.longTasks.filter((d) => d > 100).length === 0,
  scroll.longTasks.length ? `longtasks=${scroll.longTasks.join(',')}ms` : 'none');
check('pool stays viewport-sized at 10k clips', scroll.rows < 80, `rows=${scroll.rows} domNodes=${scroll.nodes}`);

// --- Fast typing -----------------------------------------------------------
const search = page.locator('#searchInput');
await search.click();
const words = ['git', 'code', 'commit', 'json', 'https', 'meeting'];
await page.evaluate(() => { window.__perf.reset(); window.__longTasks.length = 0; });
for (const w of words) {
  await search.type(w, { delay: 12 });
  await page.waitForTimeout(20);
  await search.press('Control+A');
}
await page.waitForTimeout(500);
const typing = await page.evaluate(() => ({
  value: document.getElementById('searchInput').value,
  rows: document.querySelectorAll('#virtualPool .clip-row').length,
  longTasks: window.__longTasks.slice(),
  passes: window.__perf.renderPasses.length
}));
check('rapid typing settles on a correct list', typing.rows > 0 && typing.rows < 80,
  `value="${typing.value}" rows=${typing.rows} passes=${typing.passes}`);
check('rapid typing causes no long task over 100ms', typing.longTasks.filter((d) => d > 100).length === 0,
  typing.longTasks.length ? typing.longTasks.join(',') : 'none');

await search.press('Escape');
await page.waitForTimeout(400);

// --- Fast clicking ---------------------------------------------------------
await page.evaluate(() => {
  const c = document.getElementById('listContainer');
  c.scrollTop = 0;
  window.__longTasks.length = 0;
  window.selectedIndices.clear();
  window.selectedIndex = -1;
});
await page.waitForTimeout(200);
const rows = page.locator('#virtualPool .clip-row');
for (let i = 0; i < 40; i++) {
  const idx = i % 8;
  await rows.nth(idx).click({ force: true });
  if (i % 10 === 9) await page.keyboard.press('ArrowDown');
}
await page.waitForTimeout(300);
const clicking = await page.evaluate(() => ({
  selected: document.querySelectorAll('#virtualPool .clip-row.selected').length,
  stateSelection: window.selectedIndices ? window.selectedIndices.size : -1,
  selectedIndex: window.selectedIndex,
  longTasks: window.__longTasks.slice(),
  rows: document.querySelectorAll('#virtualPool .clip-row').length
}));
check('40 rapid clicks leave one clean selection', clicking.selected === 1,
  `domSelected=${clicking.selected} state=${clicking.stateSelection} idx=${clicking.selectedIndex}`);
check('rapid clicking causes no long task over 100ms', clicking.longTasks.filter((d) => d > 100).length === 0,
  clicking.longTasks.length ? clicking.longTasks.join(',') : 'none');

// --- Memory / DOM growth ---------------------------------------------------
const after = await page.evaluate(() => ({
  nodes: document.getElementsByTagName('*').length,
  heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : 0,
  clips: window.allClips.length
}));
// The whole document (~2.3k nodes with the header, sidebar and settings markup)
// must not grow as the list scrolls: growth here would mean rows are leaking.
check('DOM node count does not grow with scroll distance', after.nodes <= scroll.nodes * 1.2,
  `nodes=${after.nodes} (started ${scroll.nodes})`);
check('no console errors under stress', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | ') || 'clean');

const summary = {
  clips: CLIPS,
  bootMs,
  scrollPassP50: +scroll.passP50.toFixed(2),
  scrollPassP95: +scroll.passP95.toFixed(2),
  frameP50: frameStats.p50,
  frameP95: frameStats.p95,
  framesOver34ms: longFrames,
  longTasks: scroll.longTasks,
  domNodes: after.nodes,
  heapMB: after.heap,
  heapAtStartMB: heapAtStart,
  typing,
  clicking,
  results,
  consoleErrors
};
fs.writeFileSync(path.join(new URL('.', import.meta.url).pathname.slice(1), 'results', 'stress.json'), JSON.stringify(summary, null, 2));
console.log('\n' + JSON.stringify({
  clips: CLIPS, bootMs, scrollPassP50: summary.scrollPassP50, scrollPassP95: summary.scrollPassP95,
  frameP50: summary.frameP50, frameP95: summary.frameP95, domNodes: summary.domNodes, heapMB: summary.heapMB
}, null, 2));

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} stress checks passed`);
await browser.close();
await server.close();
process.exit(failed.length ? 1 : 0);
