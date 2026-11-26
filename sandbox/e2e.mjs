// End-to-end checks for the clipboard list, run against the real ui/ in an
// isolated Chromium page with the mock host bridge. No user data is touched.
//
//   node e2e.mjs --clips 500
import { launchBrowser, openApp } from './lib.mjs';

function readArgs() {
  const out = { clips: 500, width: 600, height: 820 };
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const key = argv[i].slice(2);
    const val = argv[i + 1];
    out[key] = typeof val === 'string' && !val.startsWith('--') ? val : 'true';
    if (out[key] !== 'true') i++;
  }
  out.clips = Number(out.clips) || 500;
  return out;
}

const ARGS = readArgs();
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

async function main() {
  const browser = await launchBrowser();
  const page = await browser.newPage({
    viewport: { width: ARGS.width, height: ARGS.height },
    deviceScaleFactor: 1
  });
  const consoleErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + String(e).slice(0, 300)));

  const server = await openApp(page, { clips: ARGS.clips });
  await page.waitForTimeout(300);

  // 1. Boot
  const boot = await page.evaluate(() => ({
    rows: document.querySelectorAll('#virtualPool .clip-row').length,
    clips: window.allClips ? window.allClips.length : 0,
    firstRowPainted: window.__firstRowPainted
  }));
  check('boot renders rows', boot.rows > 5, `rows=${boot.rows} clips=${boot.clips}`);
  check('boot paints first row under 2s', boot.firstRowPainted > 0 && boot.firstRowPainted < 2000,
    `${Math.round(boot.firstRowPainted)}ms`);

  // 2. Group headers
  const headers = await page.evaluate(() =>
    document.querySelectorAll('#virtualPool [class*="group-header"], #virtualPool .clip-group-header').length);
  check('group headers render', headers > 0, `headers=${headers}`);

  // 3. Click selection
  const rows = page.locator('#virtualPool .clip-row');
  await rows.nth(2).click();
  await page.waitForTimeout(120);
  const clickSel = await page.evaluate(() => {
    const el = document.querySelectorAll('#virtualPool .clip-row')[2];
    return { selected: el ? el.classList.contains('selected') : false, idx: window.selectedIndex };
  });
  check('click selects row', clickSel.selected, `selectedIndex=${clickSel.idx}`);

  // 4. Keyboard navigation
  const before = await page.evaluate(() => window.selectedIndex);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(120);
  const after = await page.evaluate(() => window.selectedIndex);
  const domSel = await page.evaluate(() => {
    const el = document.querySelector('.clip-row.selected');
    return el ? el.getAttribute('data-idx') : null;
  });
  check('arrow down moves selection', after === before + 1, `${before} -> ${after} (dom idx ${domSel})`);
  check('selection class follows state', domSel !== null && String(after) === domSel, `dom idx ${domSel}`);

  // 5. Image rows
  const images = await page.evaluate(() => ({
    rows: document.querySelectorAll('#virtualPool .clip-row img').length,
    dataUriThumbs: Array.from(document.querySelectorAll('#virtualPool .clip-row img'))
      .filter((i) => (i.getAttribute('src') || '').startsWith('data:')).length
  }));
  check('image rows render thumbnails', images.dataUriThumbs > 0, `img=${images.rows} dataUri=${images.dataUriThumbs}`);

  // 6. Infinite scroll
  await page.mouse.move(ARGS.width / 2, ARGS.height * 0.6);
  for (let i = 0; i < 25; i++) {
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(24);
  }
  await page.waitForTimeout(400);
  const deep = await page.evaluate(() => ({
    clips: window.allClips.length,
    scrollTop: document.getElementById('listContainer').scrollTop,
    rows: document.querySelectorAll('#virtualPool .clip-row').length,
    spacer: parseInt(document.getElementById('virtualSpacer').style.height || '0', 10)
  }));
  check('infinite scroll loads more clips', deep.clips > 100, `clips=${deep.clips}`);
  check('scrolled deep without blank list', deep.rows > 5 && deep.scrollTop > 0,
    `rows=${deep.rows} scrollTop=${Math.round(deep.scrollTop)} spacer=${deep.spacer}`);
  check('pool stays small (virtualized)', deep.rows < 80, `rows=${deep.rows}`);

  // 7. Search filters and clears
  await page.evaluate(() => { document.getElementById('listContainer').scrollTop = 0; });
  const search = page.locator('#searchInput');
  await search.click();
  await search.fill('clipboard');
  await page.waitForTimeout(400);
  const filtered = await page.evaluate(() => ({
    rows: document.querySelectorAll('#virtualPool .clip-row').length,
    clips: window.allClips.length,
    query: document.getElementById('searchInput').value
  }));
  check('search narrows the list', filtered.query === 'clipboard' && filtered.clips < ARGS.clips,
    `clips=${filtered.clips} rows=${filtered.rows}`);
  await search.fill('');
  await page.waitForTimeout(400);
  const cleared = await page.evaluate(() => ({
    clips: window.allClips.length,
    rows: document.querySelectorAll('#virtualPool .clip-row').length
  }));
  check('clearing search restores rows', cleared.rows > 5, `clips=${cleared.clips} rows=${cleared.rows}`);

  // 8. Settings open / close
  await page.click('#btnSettingsTop');
  await page.waitForTimeout(300);
  const settingsOpen = await page.evaluate(() => {
    const v = document.getElementById('settingsView');
    return { visible: v && getComputedStyle(v).display !== 'none', body: document.body.classList.contains('in-settings') };
  });
  check('settings opens', settingsOpen.visible || settingsOpen.body, JSON.stringify(settingsOpen));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  const settingsClosed = await page.evaluate(() => {
    const v = document.getElementById('settingsView');
    return !v || getComputedStyle(v).display === 'none';
  });
  check('escape closes settings', settingsClosed);

  // 9. Rows still work after settings round trip
  const alive = await page.evaluate(() => document.querySelectorAll('#virtualPool .clip-row').length);
  check('list alive after settings round trip', alive > 5, `rows=${alive}`);

  // 10. A clip that arrives mid-scroll waits for the gesture instead of
  //     rebuilding the list under the user's finger (scroll-idle gate).
  const midScroll = await page.evaluate(async () => {
    // The visible-window path is the one that coalesces per new clip; the
    // hidden path uses its own 50 ms debounce.
    if (typeof window.setWindowVisibility === 'function') window.setWindowVisibility(true);
    const c = document.getElementById('listContainer');
    c.scrollTop = 900;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const scrolling = c.classList.contains('is-scrolling');
    window.onClipAdded({
      id: 'e2e-live-clip', text_content: 'arrived during scroll',
      preview: 'arrived during scroll', ts: Date.now(), collection: 'all'
    });
    await new Promise((r) => setTimeout(r, 60));
    return {
      scrolling,
      scrollTopDuring: c.scrollTop,
      stillHasClip: window.allClips.some((x) => x && x.id === 'e2e-live-clip')
    };
  });
  await page.waitForTimeout(500);
  const afterIdle = await page.evaluate(() => {
    const first = document.querySelector('#virtualPool .clip-row');
    return {
      containsNewClip: window.allClips.some((x) => x && x.id === 'e2e-live-clip'),
      rows: document.querySelectorAll('#virtualPool .clip-row').length,
      firstRowText: first ? first.textContent.replace(/\s+/g, ' ').trim().slice(0, 40) : '',
      scrollingClass: document.getElementById('listContainer').classList.contains('is-scrolling')
    };
  });
  check('mid-scroll clip does not jump the list',
    midScroll.scrolling && midScroll.scrollTopDuring > 800 && midScroll.stillHasClip,
    `scrolling=${midScroll.scrolling} scrollTop=${Math.round(midScroll.scrollTopDuring)}`);
  check('mid-scroll clip is kept and render resumes after idle',
    !afterIdle.scrollingClass && afterIdle.containsNewClip,
    JSON.stringify(afterIdle));

  // 11. No silent errors
  check('no console errors', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);

  await browser.close();
  await server.close();
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
