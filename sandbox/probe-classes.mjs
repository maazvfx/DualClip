// Structural check: the class the CSS now relies on is actually present.
import { launchBrowser, openApp } from './lib.mjs';
const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 600, height: 820 }, deviceScaleFactor: 1 });
const server = await openApp(page, { clips: 300 });
await page.waitForTimeout(500);
const res = await page.evaluate(() => {
  const rows = Array.from(document.querySelectorAll('#virtualPool .clip-row'));
  const imgRows = rows.filter((r) => r.querySelector('.direct-thumbnail, .direct-thumbnail-placeholder'));
  const tierRows = rows.filter((r) => r.querySelector('.row-text.auto-tier-1, .row-text.auto-tier-2, .row-text.auto-tier-3'));
  const missingThumb = imgRows.filter((r) => !r.classList.contains('has-thumb')).length;
  const missingTier = tierRows.filter((r) => !/has-tier-[123]/.test(r.className)).length;
  const header = document.querySelector('.search-wrapper') || document.querySelector('#titlebar');
  const hcs = header ? getComputedStyle(header) : null;
  return {
    rows: rows.length,
    imgRows: imgRows.length,
    missingThumb,
    tierRows: tierRows.length,
    missingTier,
    headerBackdrop: hcs ? (hcs.backdropFilter || hcs.webkitBackdropFilter) : 'n/a',
    hasRules: Array.from(document.styleSheets).some((s) => {
      try { return Array.from(s.cssRules).some((r) => r.cssText && r.cssText.includes(':has()')); } catch { return false; }
    })
  };
});
console.log(JSON.stringify(res, null, 2));
await browser.close();
await server.close();
