// Perf runner: drives the real UI in Chromium with the mock host and records
// frame pacing, render-pass cost, node churn and CDP layout/style counters.
//
//   node perf.mjs --label baseline --clips 500
import {
  launchBrowser, openApp, installProbes, stats, framesOver,
  cdpMetrics, diffMetrics, report
} from './lib.mjs';

function readArgs() {
  const out = { label: 'run', clips: 500, width: 600, height: 820 };
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const key = argv[i].slice(2);
    const val = argv[i + 1];
    out[key] = typeof val === 'string' && !val.startsWith('--') ? val : 'true';
    if (out[key] !== 'true') i++;
  }
  out.clips = Number(out.clips) || 500;
  out.width = Number(out.width) || 600;
  out.height = Number(out.height) || 820;
  return out;
}

const ARGS = readArgs();

async function snapshot(page, cdp) {
  const perf = await page.evaluate(() => {
    const p = window.__perf;
    return {
      frames: p.frames.slice(),
      renderPasses: p.renderPasses.slice(),
      nodeCreates: p.nodeCreates,
      totalNodes: document.getElementsByTagName('*').length,
      poolRows: document.querySelectorAll('#virtualPool .clip-row').length,
      scrollTop: document.getElementById('listContainer').scrollTop,
      clipsLoaded: window.allClips ? window.allClips.length : 0
    };
  });
  const metrics = await cdpMetrics(cdp);
  return { perf, metrics };
}

async function scrollWorkload(page, cdp, { name, steps, delta, gapMs }) {
  await page.mouse.move(ARGS.width / 2, ARGS.height * 0.55);
  const before = await cdpMetrics(cdp);
  await page.evaluate(() => {
    window.__perf.reset();
    window.__perf.startFrames();
  });
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, delta);
    if (gapMs) await page.waitForTimeout(gapMs);
  }
  // Let the last frame settle before reading.
  await page.waitForTimeout(120);
  const { perf, metrics } = await snapshot(page, cdp);
  await page.evaluate(() => window.__perf.stopFrames());
  return {
    name,
    frames: stats(perf.frames),
    framesOver16: framesOver(perf.frames, 16.7),
    framesOver33: framesOver(perf.frames, 33.4),
    renderPasses: stats(perf.renderPasses),
    renderPassCount: perf.renderPasses.length,
    nodeCreates: perf.nodeCreates,
    totalNodes: perf.totalNodes,
    poolRows: perf.poolRows,
    clipsLoaded: perf.clipsLoaded,
    cdp: diffMetrics(before, metrics)
  };
}

async function jumpWorkload(page, cdp, { name, steps }) {
  const before = await cdpMetrics(cdp);
  await page.evaluate(() => {
    window.__perf.reset();
    window.__perf.startFrames();
  });
  const max = await page.evaluate(() => {
    const c = document.getElementById('listContainer');
    return Math.max(0, c.scrollHeight - c.clientHeight);
  });
  for (let i = 0; i < steps; i++) {
    const target = Math.round((max * i) / (steps - 1));
    await page.evaluate((top) => {
      document.getElementById('listContainer').scrollTop = top;
    }, target);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
  }
  await page.waitForTimeout(120);
  const { perf, metrics } = await snapshot(page, cdp);
  await page.evaluate(() => window.__perf.stopFrames());
  return {
    name,
    frames: stats(perf.frames),
    framesOver16: framesOver(perf.frames, 16.7),
    framesOver33: framesOver(perf.frames, 33.4),
    renderPasses: stats(perf.renderPasses),
    renderPassCount: perf.renderPasses.length,
    nodeCreates: perf.nodeCreates,
    totalNodes: perf.totalNodes,
    poolRows: perf.poolRows,
    cdp: diffMetrics(before, metrics)
  };
}

async function keyboardWorkload(page, cdp, { name, presses }) {
  const before = await cdpMetrics(cdp);
  await page.evaluate(() => {
    window.__perf.reset();
    window.__perf.startFrames();
  });
  for (let i = 0; i < presses; i++) {
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(40);
  }
  await page.waitForTimeout(120);
  const { perf, metrics } = await snapshot(page, cdp);
  await page.evaluate(() => window.__perf.stopFrames());
  return {
    name,
    frames: stats(perf.frames),
    framesOver16: framesOver(perf.frames, 16.7),
    renderPasses: stats(perf.renderPasses),
    renderPassCount: perf.renderPasses.length,
    nodeCreates: perf.nodeCreates,
    cdp: diffMetrics(before, metrics)
  };
}

async function typeWorkload(page, cdp, { name, text }) {
  const input = page.locator('#searchInput');
  await input.click();
  const before = await cdpMetrics(cdp);
  await page.evaluate(() => window.__perf.reset());
  const timings = [];
  for (const ch of text) {
    const t0 = Date.now();
    await page.keyboard.type(ch);
    // Wait until the list reflects the new query, capped so a bug cannot hang the run.
    await page.waitForFunction(
      (q) => {
        const el = document.getElementById('searchInput');
        return el && el.value === q && window.allClips && window.allClips.length >= 0 &&
          window.__perf.renderPasses.length > 0;
      },
      await input.inputValue(),
      { timeout: 3000 }
    ).catch(() => {});
    timings.push(Date.now() - t0);
  }
  await page.waitForTimeout(250);
  const { perf, metrics } = await snapshot(page, cdp);
  return {
    name,
    keystrokeMs: stats(timings),
    renderPasses: stats(perf.renderPasses),
    renderPassCount: perf.renderPasses.length,
    nodeCreates: perf.nodeCreates,
    rowsAfter: perf.poolRows,
    clipsAfter: perf.clipsLoaded,
    cdp: diffMetrics(before, metrics)
  };
}

async function main() {
  const browser = await launchBrowser();
  const page = await browser.newPage({
    viewport: { width: ARGS.width, height: ARGS.height },
    deviceScaleFactor: 1
  });
  const consoleErrors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300));
  });
  page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + String(e).slice(0, 300)));

  const server = await openApp(page, { clips: ARGS.clips });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  await installProbes(page);

  const boot = await page.evaluate(() => ({
    firstRowAt: +(window.__firstRowAt || 0).toFixed(1),
    firstRowPainted: +(window.__firstRowPainted || 0).toFixed(1),
    domContentLoaded: +(performance.getEntriesByType('navigation')[0]?.domContentLoadedEventEnd || 0).toFixed(1),
    loadEvent: +(performance.getEntriesByType('navigation')[0]?.loadEventEnd || 0).toFixed(1),
    rows: document.querySelectorAll('#virtualPool .clip-row').length,
    headers: document.querySelectorAll('#virtualPool .clip-group-header, #virtualPool .group-header').length,
    clips: window.allClips ? window.allClips.length : 0
  }));
  const afterBootMetrics = await cdpMetrics(cdp);

  const workloads = [];
  workloads.push(await scrollWorkload(page, cdp, { name: 'wheel-smooth', steps: 60, delta: 140, gapMs: 16 }));
  workloads.push(await scrollWorkload(page, cdp, { name: 'wheel-flick', steps: 40, delta: 320, gapMs: 0 }));
  // Return to the top before jump tests so the pool is exercised in both directions.
  await page.evaluate(() => { document.getElementById('listContainer').scrollTop = 0; });
  await page.waitForTimeout(150);
  workloads.push(await jumpWorkload(page, cdp, { name: 'jump-40', steps: 40 }));
  await page.evaluate(() => { document.getElementById('listContainer').scrollTop = 0; });
  await page.waitForTimeout(150);
  workloads.push(await keyboardWorkload(page, cdp, { name: 'arrow-down-30', presses: 30 }));
  workloads.push(await typeWorkload(page, cdp, { name: 'type-search', text: 'git' }));

  const heap = await page.evaluate(() => performance.memory ? {
    usedMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1),
    totalMB: +(performance.memory.totalJSHeapSize / 1048576).toFixed(1)
  } : null);

  const result = {
    label: ARGS.label,
    when: new Date().toISOString(),
    env: {
      chrome: browser.version(),
      viewport: `${ARGS.width}x${ARGS.height}`,
      clips: ARGS.clips
    },
    boot,
    bootMetrics: {
      nodes: afterBootMetrics.Nodes,
      jsHeapMB: +(afterBootMetrics.JSHeapUsedSize / 1048576).toFixed(1),
      layoutCount: afterBootMetrics.LayoutCount,
      layoutDurationMs: +(afterBootMetrics.LayoutDuration * 1000).toFixed(1)
    },
    heap,
    workloads,
    consoleErrors
  };

  const file = report(ARGS.label, result);
  console.log('wrote ' + file);
  console.log(JSON.stringify({
    boot,
    heap,
    workloads: workloads.map((w) => ({
      name: w.name,
      frames: w.frames,
      over16: w.framesOver16,
      over33: w.framesOver33,
      render: w.renderPasses,
      passes: w.renderPassCount,
      nodeCreates: w.nodeCreates,
      nodes: w.totalNodes,
      poolRows: w.poolRows,
      cdp: w.cdp
    })),
    errors: consoleErrors.slice(0, 5)
  }, null, 2));

  await browser.close();
  await server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
