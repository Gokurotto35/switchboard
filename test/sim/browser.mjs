// Drives a headless Chrome for the simulations: serves the repo, opens a page, and sends real
// clicks and key presses. Needs Chrome or Edge on the PC; nothing from npm. The page can reach
// this server only: every other address fails, as if the PC were offline, or gets a made-up answer.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
const MODIFIERS = { Alt: 1, Control: 2, Meta: 4, Shift: 8 };
const VK = { Escape: 27, Enter: 13, Tab: 9, Backspace: 8, ' ': 32, ArrowDown: 40, ArrowUp: 38, F1: 112, F2: 113, Control: 17, Alt: 18, Shift: 16 };

function chromePath() {
  const win = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean)
    .flatMap((d) => [path.join(d, 'Google/Chrome/Application/chrome.exe'), path.join(d, 'Microsoft/Edge/Application/msedge.exe')]);
  const found = [process.env.CHROME, ...win, '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => p && existsSync(p));
  if (!found) throw new Error('No Chrome or Edge found. Set CHROME to its path.');
  return found;
}

/** Serves the repo's files; `api(url, req)` may answer client-API paths with { status, body }, or a promise of it. */
async function serve(api) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const answer = api && await api(url.pathname, req);
    if (answer) { res.writeHead(answer.status, { 'Content-Type': 'application/json' }); res.end(answer.body === undefined ? '' : JSON.stringify(await answer.body)); return; }
    try {
      const file = path.join(ROOT, path.normalize(decodeURIComponent(url.pathname)));
      if (!file.startsWith(ROOT)) throw new Error('outside');
      const data = await readFile(file);
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
      res.end(data);
    } catch (_) { res.writeHead(404); res.end(); }
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return server;
}

for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => process.exit(1));

/** `web(url)` may answer addresses on the internet with a text, or a promise of it; without one they fail. */
export async function openPage(pathname, { api, web = () => undefined, width = 1280, height = 720 } = {}) {
  const server = await serve(api);
  const profile = await mkdtemp(path.join(os.tmpdir(), 'ah-sim-'));
  const args = ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', `--window-size=${width},${height}`, 'about:blank'];
  if (process.platform === 'linux') args.unshift('--no-sandbox');
  const chrome = spawn(chromePath(), args, { stdio: ['ignore', 'ignore', 'pipe'] });
  const stopChrome = () => chrome.kill();
  process.once('exit', stopChrome); // a run that is cut short leaves no browser behind
  const wsUrl = await new Promise((ok, fail) => {
    let log = '';
    chrome.stderr.on('data', (d) => { log += d; const m = log.match(/DevTools listening on (ws:\S+)/); if (m) ok(m[1]); });
    chrome.on('exit', () => fail(new Error(`Chrome closed early: ${log.slice(-400)}`)));
    setTimeout(() => fail(new Error('Chrome did not start in 20 s')), 20000).unref();
  });
  const targets = await (await fetch(`http://${new URL(wsUrl).host}/json/list`)).json();
  const ws = new WebSocket(targets.find((x) => x.type === 'page').webSocketDebuggerUrl);
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });

  let id = 0;
  const waiting = new Map();
  const errors = [];
  let onLoad = null;
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); if (m.error) w.fail(new Error(m.error.message)); else w.ok(m.result); return; }
    if (m.method === 'Page.loadEventFired' && onLoad) onLoad();
    if (m.method === 'Fetch.requestPaused') {
      const { requestId, request: { url } } = m.params;
      Promise.resolve(web(url)).then((text) => {
        if (text === undefined) return send('Fetch.failRequest', { requestId, errorReason: 'InternetDisconnected' });
        return send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Access-Control-Allow-Origin', value: '*' }], body: Buffer.from(text).toString('base64') });
      }).catch(() => {}); // the page is gone by now
    }
    if (m.method === 'Runtime.bindingCalled') resize(...JSON.parse(m.params.payload));
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(`console.error: ${m.params.args.map((a) => a.value ?? a.description).join(' ')}`);
  };
  const send = (method, params = {}) => new Promise((ok, fail) => { id += 1; waiting.set(id, { ok, fail }); ws.send(JSON.stringify({ id, method, params })); });

  const resize = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });

  const loadAfter = async (method, params) => {
    const loaded = new Promise((ok, fail) => { onLoad = ok; setTimeout(() => fail(new Error(`${method}: the page did not load in 20 s`)), 20000).unref(); });
    await send(method, params);
    await loaded;
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: 'https://*' }] });
  await send('Runtime.addBinding', { name: 'simResize' }); // for the page: simResize('[1057,720]')
  await resize(width, height);

  const page = {
    /** Uncaught errors and console.error lines so far. */
    errors,
    url: `http://127.0.0.1:${server.address().port}${pathname}`,
    wait: (ms) => new Promise((ok) => setTimeout(ok, ms)),
    /** Gives the window another size. */
    resize,
    /** Waits until `fn` is true in the page (up to 5 s): steadier than a fixed wait on a busy PC. */
    async until(fn, ...a) {
      for (const end = Date.now() + 5000; ;) {
        if (await page.eval(fn, ...a)) return;
        if (Date.now() > end) throw new Error(`still not true after 5 s: ${fn}`);
        await page.wait(20);
      }
    },
    async goto(url = page.url) { await loadAfter('Page.navigate', { url }); },
    async reload() { await loadAfter('Page.reload'); },
    /** Runs `fn` in the page with JSON-able arguments. */
    async eval(fn, ...a) {
      const r = await send('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(a)})`, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
    /** The middle of the first match (or of the match holding `text`), as [x, y]: for the mouse, so nothing may cover it. */
    async find(selector, text) {
      const at = await page.eval((s, x) => {
        const n = [...document.querySelectorAll(s)].find((e) => e.getClientRects().length && (!x || e.textContent.includes(x)));
        if (!n) return null;
        n.scrollIntoView({ block: 'nearest' });
        const b = n.getBoundingClientRect();
        const p = { x: b.left + b.width / 2, y: b.top + b.height / 2 };
        const top = document.elementFromPoint(p.x, p.y);
        return { ...p, covered: !(top && (n.contains(top) || top.contains(n))) };
      }, selector, text);
      if (!at) throw new Error(`nothing to point at: ${selector} ${text || ''}`);
      if (at.covered) throw new Error(`covered by something else: ${selector} ${text || ''}`);
      return [at.x, at.y];
    },
    /** A real mouse click on it; `times`: 2 for a double click. */
    async click(selector, text, times = 1) {
      const at = await page.find(selector, text);
      for (let clickCount = 1; clickCount <= times; clickCount += 1) await page.clickAt(...at, clickCount);
    },
    async clickAt(x, y, clickCount = 1, button = 'left') {
      await page.moveTo(x, y);
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button, clickCount });
    },
    async hover(selector, text) { await page.moveTo(...await page.find(selector, text)); },
    moveTo: (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' }),
    /** A real key press; `mods` like ['Alt']. `code` defaults to the physical key for letters. */
    async key(key, mods = [], code = /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : key === ' ' ? 'Space' : key) {
      const modifiers = mods.reduce((n, m) => n | MODIFIERS[m], 0);
      const vk = VK[key] ?? (/^[a-z0-9]$/i.test(key) ? key.toUpperCase().charCodeAt(0) : 0); // 0: a sign like ! has no key code of its own
      const text = modifiers & ~MODIFIERS.Shift ? undefined : key === 'Enter' ? '\r' : key.length === 1 ? key : undefined;
      await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, code, modifiers, text, windowsVirtualKeyCode: vk });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers, windowsVirtualKeyCode: vk });
    },
    async type(text) { for (const c of text) await page.key(c); },
    async shot(file, clip) {
      const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
      await writeFile(file, Buffer.from(r.data, 'base64'));
    },
    async close() {
      ws.close();
      const gone = new Promise((ok) => chrome.once('exit', ok));
      chrome.kill();
      await gone;
      process.off('exit', stopChrome);
      server.close();
      await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
    },
  };
  await page.goto();
  return page;
}

/** Runs named checks one after another; prints each and returns how many failed. */
export async function runChecks(checks) {
  let failed = 0;
  for (const [name, fn] of checks) {
    try { await fn(); console.log(`ok   ${name}`); }
    catch (e) { failed += 1; console.log(`FAIL ${name}\n     ${String(e.message || e).split('\n').slice(0, 14).join('\n     ')}`); }
  }
  console.log(`${checks.length - failed} of ${checks.length} checks passed`);
  return failed;
}
