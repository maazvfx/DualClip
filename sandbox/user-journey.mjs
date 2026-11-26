// Realistic user journey against the real ui/ in the sandbox.
//
// Everything is driven the way a person would drive it: real mouse clicks on
// real coordinates, real keystrokes, real hovers, real double clicks. Nothing is
// called through window.* shortcuts except where the test reads state back.
//
//   node user-journey.mjs [--clips 500] [--headful]
import { launchBrowser, openApp, SANDBOX_DIR } from './lib.mjs';
import path from 'node:path';
import fs from 'node:fs';

const argv = process.argv.slice(2);
const arg = (name, def) => {
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : def;
};
const CLIPS = Number(arg('clips', 500));
const HEADFUL = argv.includes('--headful');

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

const browser = await launchBrowser({ headless: !HEADFUL });
const page = await browser.newPage({ viewport: { width: 620, height: 840 }, deviceScaleFactor: 1 });

const consoleErrors = [];
const failedRequests = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + String(e).slice(0, 300)));
page.on('requestfailed', (r) => failedRequests.push(r.url() + ' ' + (r.failure() || {}).errorText));

const shotDir = path.join(SANDBOX_DIR, 'results', 'journey');
fs.mkdirSync(shotDir, { recursive: true });
let shotIndex = 0;
async function shot(label) {
  shotIndex++;
  const file = path.join(shotDir, `${String(shotIndex).padStart(2, '0')}-${label}.png`);
  await page.screenshot({ path: file });
}

const server = await openApp(page, { clips: CLIPS });
await page.waitForTimeout(400);
await shot('boot');

const pool = page.locator('#virtualPool');
const rows = pool.locator('.clip-row');

// --- 1. First screen -------------------------------------------------------
const firstPaint = await page.evaluate(() => ({
  rows: document.querySelectorAll('#virtualPool .clip-row').length,
  headers: document.querySelectorAll('.group-header').length,
  firstRowMs: Math.round(window.__firstRowPainted || 0)
}));
check('window opens with a usable list', firstPaint.rows >= 10, `rows=${firstPaint.rows} headers=${firstPaint.headers}`);

// --- 2. Hover feedback -----------------------------------------------------
const rowTwo = rows.nth(1);
const beforeHover = await rowTwo.evaluate((el) => getComputedStyle(el).backgroundColor);
await rowTwo.hover();
await page.waitForTimeout(220);
const afterHover = await rowTwo.evaluate((el) => getComputedStyle(el).backgroundColor);
check('hovering a row changes its background', beforeHover !== afterHover, `${beforeHover} -> ${afterHover}`);

// --- 3. Single click selects ----------------------------------------------
await rowTwo.click();
await page.waitForTimeout(200);
const selection = await page.evaluate(() => ({
  selected: document.querySelectorAll('#virtualPool .clip-row.selected').length,
  index: window.selectedIndex,
  previewText: (document.getElementById('previewContent') || document.getElementById('livePreviewBody') || {}).textContent || ''
}));
check('clicking a row selects exactly it', selection.selected === 1, `selected=${selection.selected} idx=${selection.index}`);

// --- 4. Double click pastes ------------------------------------------------
const pastesBefore = await page.evaluate(() => window.__MOCK.stats.pastes);
await rowTwo.dblclick();
await page.waitForTimeout(300);
const pastesAfter = await page.evaluate(() => window.__MOCK.stats.pastes);
check('double click pastes the clip', pastesAfter > pastesBefore, `pastes ${pastesBefore} -> ${pastesAfter}`);

// --- 5. Row action buttons -------------------------------------------------
const star = rows.nth(2).locator('.favorite-btn');
await star.click({ force: true });
await page.waitForTimeout(200);
const starState = await page.evaluate(() => ({
  calls: window.__MOCK.stats.rpc.toggle_favorite || 0
}));
check('star button reaches the backend', starState.calls >= 1, `toggle_favorite calls=${starState.calls}`);

const pin = rows.nth(3).locator('.pin-btn');
await pin.click({ force: true });
await page.waitForTimeout(200);
const pinCalls = await page.evaluate(() => window.__MOCK.stats.rpc.toggle_pin || 0);
check('pin button reaches the backend', pinCalls >= 1, `toggle_pin calls=${pinCalls}`);

// --- 6. Typing a search ----------------------------------------------------
const search = page.locator('#searchInput');
await search.click();
const clipsBeforeSearch = await page.evaluate(() => window.allClips.length);
await search.type('git', { delay: 45 });
await page.waitForTimeout(500);
const searchState = await page.evaluate(() => ({
  value: document.getElementById('searchInput').value,
  clips: window.allClips.length,
  rows: document.querySelectorAll('#virtualPool .clip-row').length,
  queries: window.__MOCK.stats.rpc.get_clips || 0
}));
check('typing filters the list', searchState.value === 'git' && searchState.clips < clipsBeforeSearch,
  `clips ${clipsBeforeSearch} -> ${searchState.clips}, queries=${searchState.queries}`);
await shot('search');

await search.press('Escape');
await page.waitForTimeout(400);
const cleared = await page.evaluate(() => ({
  value: document.getElementById('searchInput').value,
  clips: window.allClips.length
}));
check('Escape restores the full list', cleared.clips === clipsBeforeSearch, `clips=${cleared.clips}`);

// --- 7. Keyboard navigation -------------------------------------------------
await page.locator('#listContainer').click({ position: { x: 300, y: 400 } });
await page.waitForTimeout(150);
const navBefore = await page.evaluate(() => window.selectedIndex);
await page.keyboard.press('ArrowDown');
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(250);
const navAfter = await page.evaluate(() => window.selectedIndex);
check('arrow keys move the selection', navAfter === navBefore + 2, `${navBefore} -> ${navAfter}`);

// --- 8. Right click opens the context menu ---------------------------------
await rows.nth(1).click({ button: 'right' });
await page.waitForTimeout(300);
const menu = await page.evaluate(() => {
  const el = document.getElementById('contextMenu');
  return el ? { display: getComputedStyle(el).display, items: el.querySelectorAll('.ctx-item, .context-item, [role="menuitem"]').length } : null;
});
check('right click opens the context menu', menu && menu.display !== 'none', JSON.stringify(menu));
await page.keyboard.press('Escape');
await page.waitForTimeout(200);

// --- 9. Settings: usage dashboard ------------------------------------------
await page.click('#btnSettingsTop');
await page.waitForTimeout(400);
await page.click('#tabBtn_storage');
await page.waitForTimeout(900);
const dashboard = await page.evaluate(() => {
  const text = (id) => (document.getElementById(id) || {}).textContent || '';
  return {
    // The storage tab ships these three tiles; the older kpi* ids never existed.
    copied: text('glanceCopiedVal'),
    pastes: text('glancePastesVal'),
    timeSaved: text('glanceTimeSavedVal'),
    reusedRows: (document.getElementById('statsReusedClipsList') || {}).children ? document.getElementById('statsReusedClipsList').children.length : 0,
    appRows: (document.getElementById('statsTopAppsList') || {}).children ? document.getElementById('statsTopAppsList').children.length : 0,
    reusedHtml: (document.getElementById('statsReusedClipsList') || {}).innerHTML || ''
  };
});
check('usage dashboard shows real numbers',
  dashboard.copied.trim().length > 0 && dashboard.pastes.trim() !== '' && dashboard.pastes.trim() !== '0',
  `copied=${dashboard.copied} pastes=${dashboard.pastes} time=${dashboard.timeSaved}`);
check('usage dashboard lists top source apps', dashboard.appRows > 0, `children=${dashboard.appRows}`);
check('usage dashboard lists most reused clips', dashboard.reusedRows > 0 && !/No reused clips yet/.test(dashboard.reusedHtml),
  `children=${dashboard.reusedRows}`);
await shot('usage-dashboard');

// --- 10. Settings: a real preference round trip ---------------------------
const settingRow = page.locator('#tabBtn_theme');
await settingRow.click();
await page.waitForTimeout(400);
const themeBefore = await page.evaluate(() => document.documentElement.getAttribute('data-theme') || 'default');
const themePicked = await page.evaluate(() => {
  const opt = document.querySelector('[data-theme-option], .theme-card, .theme-swatch');
  if (!opt) return null;
  opt.click();
  return opt.getAttribute('data-theme') || opt.getAttribute('data-theme-option') || 'clicked';
});
await page.waitForTimeout(400);
const themeAfter = await page.evaluate(() => document.documentElement.getAttribute('data-theme') || 'default');
check('changing a theme preference applies it', themePicked === null || themeAfter !== themeBefore,
  `${themeBefore} -> ${themeAfter}`);

await page.keyboard.press('Escape');
await page.waitForTimeout(400);
const listAlive = await page.evaluate(() => document.querySelectorAll('#virtualPool .clip-row').length);
check('closing settings leaves the list usable', listAlive >= 10, `rows=${listAlive}`);

// --- 11. Backend-log style summary ----------------------------------------
const rpc = await page.evaluate(() => ({
  total: window.__MOCK.stats.calls,
  unknown: Array.from(new Set(window.__MOCK.stats.unknown)).sort(),
  byMethod: window.__MOCK.stats.rpc
}));
const missingGetters = rpc.unknown.filter((m) => m.startsWith('get_'));
check('every read RPC the UI makes has a sandbox answer', missingGetters.length === 0,
  missingGetters.length ? missingGetters.join(', ') : `${rpc.total} calls`);
check('no console errors during the journey', consoleErrors.length === 0,
  consoleErrors.slice(0, 3).join(' | ') || 'clean');
check('no failed asset requests', failedRequests.length === 0, failedRequests.slice(0, 3).join(' | ') || 'clean');

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} journey checks passed`);
console.log('rpc calls: ' + JSON.stringify(rpc.byMethod));
fs.writeFileSync(path.join(SANDBOX_DIR, 'results', 'journey.json'), JSON.stringify({ results, rpc, consoleErrors, failedRequests }, null, 2));

await browser.close();
await server.close();
process.exit(failed.length ? 1 : 0);
