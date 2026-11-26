import { launchBrowser, openApp, cdpMetrics, diffMetrics } from './lib.mjs';
const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 600, height: 820 }, deviceScaleFactor: 1 });
const server = await openApp(page, { clips: 500 });
const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');
await page.waitForTimeout(500);
async function measure(fn) {
  const before = await cdpMetrics(cdp);
  await page.evaluate(fn);
  const after = await cdpMetrics(cdp);
  const d = diffMetrics(before, after);
  return { style: +(d.RecalcStyleDuration * 1000).toFixed(2), layout: +(d.LayoutDuration * 1000).toFixed(2), count: d.RecalcStyleCount };
}
const rowInsert = await measure(() => {
  const pool = document.getElementById('virtualPool');
  const it = currentFlatItems.find((x) => x.type === 'clip');
  for (let i = 0; i < 10; i++) {
    const el = createRowElement(it.clip, it.originalIdx, it.height, it.visualRowIdx);
    pool.appendChild(el);
    void document.getElementById('listContainer').scrollHeight;
    el.remove();
  }
});
const divInsert = await measure(() => {
  const pool = document.getElementById('virtualPool');
  for (let i = 0; i < 10; i++) {
    const el = document.createElement('div');
    el.className = 'clip-row';
    el.style.height = '65px';
    el.innerHTML = '<div class="row-inner"><div class="row-text">x</div></div>';
    pool.appendChild(el);
    void document.getElementById('listContainer').scrollHeight;
    el.remove();
  }
});
const transformOnly = await measure(() => {
  const pool = document.getElementById('virtualPool');
  for (let i = 0; i < 10; i++) { pool.style.transform = 'translateY(' + (i * 3) + 'px)'; }
});
const textChange = await measure(() => {
  const pool = document.getElementById('virtualPool');
  const rows = Array.from(pool.children);
  for (let i = 0; i < 10; i++) {
    for (const el of rows) { const t = el.querySelector('.row-text'); if (t) t.firstChild && (t.firstChild.textContent = 'y' + i); }
    void document.getElementById('listContainer').scrollHeight;
  }
});
console.log(JSON.stringify({ rowInsert, divInsert, transformOnly, textChange }, null, 1));
await browser.close();
await server.close();
