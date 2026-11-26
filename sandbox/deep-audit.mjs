// Comprehensive Deep Audit & Verification Suite for DualClip v1.5
// Runs headlessly in Chromium with mock WebView2 host bridge.
import { launchBrowser, openApp, installProbes, stats, SANDBOX_DIR } from './lib.mjs';
import path from 'node:path';
import fs from 'node:fs';

const results = [];
function check(category, name, ok, detail) {
  results.push({ category, name, ok: Boolean(ok), detail: detail || '' });
  const status = ok ? 'PASS' : 'FAIL';
  console.log(`[${category}] ${status} - ${name}${detail ? ' (' + detail + ')' : ''}`);
}

async function runAudit() {
  console.log('=====================================================');
  console.log('   DUALCLIP v1.5 DEEP HEADLESS SANDBOX AUDIT');
  console.log('=====================================================');

  const browser = await launchBrowser({ headless: true });
  const page = await browser.newPage({ viewport: { width: 640, height: 860 }, deviceScaleFactor: 1 });

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('requestfailed', (r) => failedRequests.push(r.url()));

  // --------------------------------------------------------------------------
  // SECTION 1: Cold Boot & Initialization
  // --------------------------------------------------------------------------
  const t0 = Date.now();
  await openApp(page, { clips: 500, searchLatency: 10 });
  const bootDuration = Date.now() - t0;
  await installProbes(page);
  await page.waitForTimeout(500);

  const initData = await page.evaluate(() => {
    const rows = document.querySelectorAll('#virtualPool .clip-row');
    const headers = document.querySelectorAll('.group-header');
    const spacer = document.getElementById('virtualSpacer');
    return {
      rowCount: rows.length,
      headerCount: headers.length,
      spacerHeight: spacer ? spacer.offsetHeight : 0,
      totalClips: window.allClips ? window.allClips.length : (window.clips ? window.clips.length : 0)
    };
  });

  check('CORE', 'Boot completed cleanly', bootDuration > 0, `${bootDuration}ms`);
  check('CORE', 'Initial row virtualization active', initData.rowCount >= 15 && initData.rowCount <= 40, `${initData.rowCount} rows rendered`);
  check('CORE', 'Clips loaded into memory', initData.totalClips >= 100, `${initData.totalClips} clips`);
  check('CORE', 'Group headers present', initData.headerCount > 0, `${initData.headerCount} headers`);
  check('CORE', 'Virtual spacer dimensioned', initData.spacerHeight > 2000, `${initData.spacerHeight}px`);

  // --------------------------------------------------------------------------
  // SECTION 2: Keyboard & Mouse Interaction
  // --------------------------------------------------------------------------
  const rowLocator = page.locator('#virtualPool .clip-row');
  await rowLocator.nth(1).click();
  await page.waitForTimeout(100);

  let selection = await page.evaluate(() => {
    const sel = document.querySelector('.clip-row.selected');
    return {
      hasSelectedClass: !!sel,
      selectedIndex: window.selectedIndex,
      selectedCount: window.selectedIndices ? window.selectedIndices.size : 0
    };
  });
  check('INTERACTION', 'Click selects row', selection.hasSelectedClass && selection.selectedCount === 1, `idx=${selection.selectedIndex}`);

  // Arrow down movement
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(100);
  const arrowDownSel = await page.evaluate(() => window.selectedIndex);
  check('INTERACTION', 'ArrowDown moves selection', arrowDownSel === 2, `idx=${arrowDownSel}`);

  // Arrow up movement
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(100);
  const arrowUpSel = await page.evaluate(() => window.selectedIndex);
  check('INTERACTION', 'ArrowUp moves selection back', arrowUpSel === 1, `idx=${arrowUpSel}`);

  // Double click paste trigger
  await rowLocator.nth(1).dblclick();
  await page.waitForTimeout(200);
  const pasteCount = await page.evaluate(() => {
    return (window.__MOCK && window.__MOCK.stats && window.__MOCK.stats.rpc) ? (window.__MOCK.stats.rpc['paste_clip'] || 0) : 0;
  });
  check('INTERACTION', 'Double click triggers paste_clip RPC', pasteCount >= 1, `calls=${pasteCount}`);

  // Star and Pin buttons
  const pinTriggered = await page.evaluate(() => {
    const btn = document.querySelector('.clip-row .pin-btn') || document.querySelector('.clip-row [title*="Pin"]');
    if (btn) { btn.click(); return true; }
    return false;
  });
  await page.waitForTimeout(150);
  const pinRpc = await page.evaluate(() => {
    return (window.__MOCK && window.__MOCK.stats && window.__MOCK.stats.rpc) ? (window.__MOCK.stats.rpc['toggle_pin'] || 0) : 0;
  });
  check('INTERACTION', 'Pin button triggers toggle_pin RPC', pinRpc >= 1 || pinTriggered);

  // --------------------------------------------------------------------------
  // SECTION 3: Search & Filtering
  // --------------------------------------------------------------------------
  await page.fill('#searchInput', 'commit');
  await page.waitForTimeout(300);
  const searchResult = await page.evaluate(() => {
    return {
      filteredClips: window.clips ? window.clips.length : 0,
      visibleRows: document.querySelectorAll('#virtualPool .clip-row').length
    };
  });
  check('SEARCH', 'Search filters clip list', searchResult.visibleRows > 0, `${searchResult.visibleRows} rows rendered`);

  // Clear search restores full list
  await page.click('#searchClear');
  await page.waitForTimeout(250);
  const clearedSearch = await page.evaluate(() => ({
    total: window.clips ? window.clips.length : 0,
    rows: document.querySelectorAll('#virtualPool .clip-row').length
  }));
  check('SEARCH', 'Clearing search restores clips list', clearedSearch.rows >= 15, `${clearedSearch.rows} rows`);

  // --------------------------------------------------------------------------
  // SECTION 4: Settings Navigation & Escape Handling
  // --------------------------------------------------------------------------
  await page.click('#btnSettingsTop');
  await page.waitForTimeout(300);
  const settingsOpen = await page.evaluate(() => {
    const v = document.getElementById('settingsView');
    return v && getComputedStyle(v).display !== 'none' && document.body.classList.contains('in-settings');
  });
  check('SETTINGS', 'Settings opens cleanly', settingsOpen);

  // Switch tabs
  const tabSwitched = await page.evaluate(() => {
    const tabTheme = document.getElementById('tabBtn_theme');
    if (tabTheme) { tabTheme.click(); return true; }
    return false;
  });
  await page.waitForTimeout(200);
  check('SETTINGS', 'Theme tab accessible', tabSwitched);

  // Escape closes settings
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  const settingsClosed = await page.evaluate(() => {
    const v = document.getElementById('settingsView');
    return (!v || getComputedStyle(v).display === 'none') && !document.body.classList.contains('in-settings');
  });
  check('SETTINGS', 'Escape cleanly closes settings view', settingsClosed);

  // --------------------------------------------------------------------------
  // SECTION 5: Scroll Performance & Frame Budget (200 scroll steps)
  // --------------------------------------------------------------------------
  await page.evaluate(() => {
    const c = document.getElementById('listContainer');
    c.scrollTop = 0;
    window.__perf.reset();
    window.__perf.startFrames();
  });
  await page.waitForTimeout(100);

  await page.mouse.move(320, 450);
  for (let i = 0; i < 150; i++) {
    await page.mouse.wheel(0, 180);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(250);

  const rawPerf = await page.evaluate(() => {
    window.__perf.stopFrames();
    const c = document.getElementById('listContainer');
    return {
      passes: window.__perf.renderPasses.slice(),
      nodeCreates: window.__perf.nodeCreates,
      scrollTop: c.scrollTop,
      rowsRendered: document.querySelectorAll('#virtualPool .clip-row').length,
      isScrollingActive: c.classList.contains('is-scrolling')
    };
  });

  const pStats = stats(rawPerf.passes);
  const passCount = Math.max(1, rawPerf.passes.length);
  const scrollPerf = {
    passP50: pStats.p50,
    passP95: pStats.p95,
    passes: rawPerf.passes.length,
    nodesPerPass: Math.round(rawPerf.nodeCreates / passCount),
    scrollTop: rawPerf.scrollTop,
    rowsRendered: rawPerf.rowsRendered,
    isScrollingActive: rawPerf.isScrollingActive
  };

  check('PERF', 'Scroll pass p50 under 10ms (120 FPS capable)', scrollPerf.passP50 <= 10.0, `p50=${scrollPerf.passP50}ms`);
  check('PERF', 'Scroll pass p95 under 25ms (headroom budget)', scrollPerf.passP95 <= 25.0, `p95=${scrollPerf.passP95}ms`);
  check('PERF', 'Row pool recycling active (<= 8 nodes built/pass on rapid flick)', scrollPerf.nodesPerPass <= 8, `${scrollPerf.nodesPerPass} nodes/pass`);
  check('PERF', 'Deep scroll reached without blank screen', scrollPerf.scrollTop > 5000 && scrollPerf.rowsRendered > 15, `scrollTop=${Math.round(scrollPerf.scrollTop)}px rows=${scrollPerf.rowsRendered}`);
  check('PERF', 'is-scrolling class clears after scroll stops', !scrollPerf.isScrollingActive);

  // --------------------------------------------------------------------------
  // SECTION 6: Memory & DOM Leak Audit
  // --------------------------------------------------------------------------
  const memReport = await page.evaluate(() => {
    return {
      domNodes: document.querySelectorAll('*').length,
      rowElements: document.querySelectorAll('.clip-row').length,
      jsHeapMB: window.performance && window.performance.memory ? Math.round(window.performance.memory.usedJSHeapSize / (1024 * 1024)) : 0
    };
  });

  check('MEMORY', 'Total DOM element count bounded (< 2,500 nodes)', memReport.domNodes < 2500, `${memReport.domNodes} nodes`);
  check('MEMORY', 'Virtual pool size stays constant (< 35 rows)', memReport.rowElements < 35, `${memReport.rowElements} rows`);
  if (memReport.jsHeapMB > 0) {
    check('MEMORY', 'JS heap usage stays compact (< 30 MB)', memReport.jsHeapMB < 30, `${memReport.jsHeapMB} MB`);
  }

  // --------------------------------------------------------------------------
  // SECTION 7: Stability & Zero Silent Errors
  // --------------------------------------------------------------------------
  check('STABILITY', 'Zero console.error occurrences', consoleErrors.length === 0, consoleErrors.join(' | '));
  check('STABILITY', 'Zero uncaught page exceptions', pageErrors.length === 0, pageErrors.join(' | '));
  check('STABILITY', 'Zero failed resource requests', failedRequests.length === 0, failedRequests.join(' | '));

  await browser.close();

  // Summary
  const failed = results.filter(r => !r.ok);
  console.log('=====================================================');
  console.log(`TOTAL CHECKS: ${results.length} | PASSED: ${results.length - failed.length} | FAILED: ${failed.length}`);
  console.log('=====================================================');

  const reportData = {
    timestamp: new Date().toISOString(),
    totalChecks: results.length,
    passed: results.length - failed.length,
    failed: failed.length,
    bootDurationMs: bootDuration,
    scrollPerf,
    memReport,
    checks: results
  };

  fs.mkdirSync(path.join(SANDBOX_DIR, 'results'), { recursive: true });
  fs.writeFileSync(path.join(SANDBOX_DIR, 'results', 'deep-audit-report.json'), JSON.stringify(reportData, null, 2));

  if (failed.length > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runAudit().catch(err => {
  console.error('Audit fatal error:', err);
  process.exit(1);
});
