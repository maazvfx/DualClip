// Shared sandbox plumbing: static server, Chromium launch, mock bridge boot.
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

export const SANDBOX_DIR = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(SANDBOX_DIR, '..');
export const UI_DIR = path.join(REPO_ROOT, 'ui');
const MOCK_SRC = fs.readFileSync(path.join(SANDBOX_DIR, 'mock-bridge.js'), 'utf8');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.ico': 'image/x-icon'
};

export function startServer() {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      let rel = decodeURIComponent(url.pathname);
      if (rel === '/' || rel === '') rel = '/index.html';
      if (rel === '/favicon.ico') {
        res.writeHead(204).end();
        return;
      }
      // Keep everything inside ui/ — no path traversal out of the sandbox root.
      const target = path.resolve(UI_DIR, '.' + rel);
      if (!target.startsWith(UI_DIR)) {
        res.writeHead(403).end('forbidden');
        return;
      }
      let body = await fsp.readFile(target);
      // Experiment hook: STRIP_HAS=1 removes every rule containing :has( so the
      // harness can measure what those selectors cost on DOM insertion.
      if (process.env.STRIP_HAS && target.endsWith('.css')) {
        const txt = body.toString('utf8');
        const kept = txt.split('}').filter((chunk) => !chunk.includes(':has('));
        body = Buffer.from(kept.join('}'));
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(target).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-store',
        'Content-Length': body.length
      });
      res.end(body);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found');
    }
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise((r) => server.close(r))
      });
    });
  });
}

export async function launchBrowser(opts = {}) {
  return chromium.launch({
    channel: 'chrome',
    headless: opts.headless !== false,
    args: [
      '--force-device-scale-factor=1',
      '--disable-gpu-vsync',
      '--disable-frame-rate-limit',
      '--autoplay-policy=no-user-gesture-required'
    ]
  });
}

// Runs before ui/ scripts: config, mock host, and a first-row paint probe that
// disconnects itself immediately so it costs nothing during the scroll tests.
const BOOT_PROBE = `
(() => {
  const obs = new MutationObserver(() => {
    if (window.__firstRowAt) return;
    const row = document.querySelector('#virtualPool .clip-row');
    if (!row) return;
    window.__firstRowAt = performance.now();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      window.__firstRowPainted = performance.now();
      obs.disconnect();
    }));
  });
  // document (not documentElement) exists at init-script time.
  obs.observe(document, { childList: true, subtree: true });
  window.addEventListener('error', (e) => {
    (window.__consoleErrors = window.__consoleErrors || []).push(String(e.message || e));
  });
  window.addEventListener('unhandledrejection', (e) => {
    (window.__consoleErrors = window.__consoleErrors || []).push('unhandled: ' + String(e.reason));
  });
})();
`;

export async function openApp(page, cfg = {}) {
  const config = Object.assign(
    { clips: 500, seed: 7, rpcLatency: 0, searchLatency: 18 },
    cfg
  );
  const server = await startServer();
  await page.addInitScript(BOOT_PROBE);
  await page.addInitScript(`window.__MOCK_CONFIG = ${JSON.stringify(config)};\n` + MOCK_SRC);
  const t0 = Date.now();
  await page.goto(server.url + '/index.html', { waitUntil: 'load' });
  await page.waitForSelector('#virtualPool .clip-row', { timeout: 20000 });
  const bootMs = Date.now() - t0;
  await page.waitForFunction(() => window.__firstRowPainted > 0, null, { timeout: 5000 }).catch(() => {});
  server.bootMs = bootMs;
  return server;
}

// Wrap the list's own render entry points and count node creation, so the
// numbers say *why* a frame was slow, not just that it was.
export async function installProbes(page) {
  await page.evaluate(() => {
    const perf = window.__perf = {
      renderPasses: [],
      nodeCreates: 0,
      frames: [],
      frameLoop: null,
      reset() {
        this.renderPasses.length = 0;
        this.nodeCreates = 0;
        this.frames.length = 0;
      },
      startFrames() {
        this.frames.length = 0;
        let last = performance.now();
        const loop = (t) => {
          this.frames.push(t - last);
          last = t;
          this.frameLoop = requestAnimationFrame(loop);
        };
        this.frameLoop = requestAnimationFrame(loop);
      },
      stopFrames() {
        if (this.frameLoop) cancelAnimationFrame(this.frameLoop);
        this.frameLoop = null;
      }
    };

    const wrap = (name) => {
      const orig = window[name];
      if (typeof orig !== 'function' || orig.__wrapped) return;
      const wrapped = function () {
        const t = performance.now();
        try {
          return orig.apply(this, arguments);
        } finally {
          perf.renderPasses.push(performance.now() - t);
        }
      };
      wrapped.__wrapped = true;
      window[name] = wrapped;
    };
    wrap('renderVirtualWindow');
    wrap('renderList');

    if (!Document.prototype.createElement.__counted) {
      const origCreate = Document.prototype.createElement;
      Document.prototype.createElement = function () {
        perf.nodeCreates++;
        return origCreate.apply(this, arguments);
      };
      Document.prototype.createElement.__counted = true;
    }
  });
}

export function stats(samples) {
  const arr = samples.filter((n) => typeof n === 'number' && isFinite(n)).sort((a, b) => a - b);
  if (!arr.length) return { n: 0 };
  const at = (p) => arr[Math.min(arr.length - 1, Math.floor(p * (arr.length - 1)))];
  return {
    n: arr.length,
    p50: +at(0.5).toFixed(2),
    p95: +at(0.95).toFixed(2),
    p99: +at(0.99).toFixed(2),
    max: +arr[arr.length - 1].toFixed(2),
    mean: +(arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2)
  };
}

export function framesOver(samples, budgetMs) {
  if (!samples.length) return 0;
  return +((samples.filter((s) => s > budgetMs).length / samples.length) * 100).toFixed(1);
}

export async function cdpMetrics(cdp) {
  const { metrics } = await cdp.send('Performance.getMetrics');
  const out = {};
  for (const m of metrics) out[m.name] = m.value;
  return out;
}

export function diffMetrics(before, after) {
  const keys = ['Nodes', 'LayoutCount', 'RecalcStyleCount', 'LayoutDuration', 'RecalcStyleDuration', 'ScriptDuration', 'TaskDuration', 'JSHeapUsedSize'];
  const out = {};
  for (const k of keys) {
    if (before[k] === undefined || after[k] === undefined) continue;
    out[k] = +(after[k] - before[k]).toFixed(4);
  }
  return out;
}

export function report(label, payload) {
  const dir = path.join(SANDBOX_DIR, 'results');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, label + '.json');
  fs.writeFileSync(file, JSON.stringify(payload, null, 2));
  return file;
}
