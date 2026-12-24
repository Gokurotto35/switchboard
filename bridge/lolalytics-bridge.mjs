#!/usr/bin/env node
/**
 * Lolalytics Bridge for Switchboard.
 *
 * The League client may not read lolalytics.com pages itself (the site sends no
 * cross-site header), so this small local server reads them for it. It listens on
 * 127.0.0.1 only, answers only for Lolalytics build pages, unpacks the page's JSON
 * into plain build data and keeps answers for 30 minutes.
 *
 *   GET /health
 *   GET /build?c=<champion>[&vs=<enemy>][&lane=..][&vslane=..][&tier=..][&mode=ranked|aram]
 *
 * Run: node bridge/lolalytics-bridge.mjs   (install-bridge.cmd starts it with Windows)
 */
import http from 'node:http';
import { fileURLToPath } from 'node:url';

export const PORT = 47213;
const HOST = '127.0.0.1';
const TTL_MS = 30 * 60 * 1000;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Switchboard-Bridge/1.0';

const SLUG = /^[a-z0-9]{2,24}$/;
const LANES = new Set(['top', 'jungle', 'middle', 'bottom', 'support']);
const TIERS = new Set(['all', 'iron', 'bronze', 'silver', 'gold', 'platinum', 'emerald', 'diamond', 'master', 'grandmaster', 'challenger',
  'platinum_plus', 'emerald_plus', 'diamond_plus', 'd2_plus', 'master_plus', 'grandmaster_plus', '1trick']);
const MODES = new Set(['ranked', 'aram']);

/** Qwik serialises page data as a flat object table with base-36 references; resolve it. */
export function decodeQData(raw) {
  const objs = raw._objs;
  const memo = new Map();
  const ref = (s) => {
    const i = parseInt(s, 36);
    if (memo.has(i)) return memo.get(i);
    const o = objs[i];
    if (Array.isArray(o)) {
      const out = [];
      memo.set(i, out);
      for (const v of o) out.push(typeof v === 'string' ? ref(v) : v);
      return out;
    }
    if (o && typeof o === 'object') {
      const out = {};
      memo.set(i, out);
      for (const [k, v] of Object.entries(o)) out[k] = typeof v === 'string' ? ref(v) : v;
      return out;
    }
    const v = o === '\u0001' ? null : o;
    memo.set(i, v);
    return v;
  };
  return ref(raw._entry);
}

/** The build loader, cut down to what the plugin uses. */
export function slimBuild(decoded) {
  const loaders = Object.values((decoded && decoded.loaders) || {});
  const b = loaders.find((v) => v && typeof v === 'object' && v.header && v.summary);
  if (!b) throw new Error('no build data in page');
  const pickSide = (s) => s && {
    runes: s.runes || null,
    sums: s.sums || null,
    skillpriority: s.skillpriority || null,
    items: s.items || null,
  };
  const h = b.header || {};
  return {
    header: { cid: h.cid, vs: h.vs ?? null, lane: h.lane, defaultLane: h.defaultLane, wr: h.wr, pr: h.pr, br: h.br, n: h.n, patch: h.patch, vsWinRate: h.vsWinRate ?? null },
    lanes: (b.nav && b.nav.lanes) || null,
    summary: { pick: pickSide(b.summary.pick), win: pickSide(b.summary.win) },
    spells: b.spells || [],
    skillOrder: b.skillOrder || [],
    enemy: b.enemy && h.lane && b.enemy[h.lane] ? b.enemy[h.lane] : null,
  };
}

export function lolalyticsUrl({ c, vs, lane, vslane, tier, mode = 'ranked' } = {}) {
  if (!SLUG.test(c || '')) return null;
  if (vs != null && vs !== '' && !SLUG.test(vs)) return null;
  if (lane != null && lane !== '' && !LANES.has(lane)) return null;
  if (vslane != null && vslane !== '' && !LANES.has(vslane)) return null;
  if (tier != null && tier !== '' && !TIERS.has(tier)) return null;
  if (!MODES.has(mode)) return null;
  const path = `/lol/${c}/${vs ? `vs/${vs}/` : ''}${mode === 'aram' ? 'aram/' : ''}build/q-data.json`;
  const q = new URLSearchParams();
  if (tier) q.set('tier', tier);
  if (lane) q.set('lane', lane);
  if (vs && vslane) q.set('vslane', vslane);
  const qs = q.toString();
  return `https://lolalytics.com${path}${qs ? `?${qs}` : ''}`;
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Private-Network': 'true',
};
const json = (status, data) => ({ status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(data) });

export function createBridge({ fetch = globalThis.fetch, now = Date.now, ttlMs = TTL_MS } = {}) {
  const cache = new Map(); // url -> { at, body }
  const inflight = new Map();

  async function load(url) {
    const hit = cache.get(url);
    if (hit && now() - hit.at < ttlMs) return hit.body;
    if (inflight.has(url)) return inflight.get(url);
    const p = (async () => {
      const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
      if (!res.ok) throw new Error(`lolalytics answered ${res.status}`);
      const body = JSON.stringify(slimBuild(decodeQData(JSON.parse(await res.text()))));
      cache.set(url, { at: now(), body });
      if (cache.size > 300) cache.delete(cache.keys().next().value);
      return body;
    })().finally(() => inflight.delete(url));
    inflight.set(url, p);
    return p;
  }

  async function handle(method, rawUrl) {
    const u = new URL(rawUrl, `http://${HOST}`);
    if (method === 'OPTIONS') return { status: 204, headers: { ...CORS }, body: '' };
    if (method !== 'GET') return json(405, { error: 'GET only' });
    if (u.pathname === '/health') return json(200, { ok: true, name: 'switchboard-lolalytics-bridge', version: 1 });
    if (u.pathname !== '/build') return json(404, { error: 'not found' });
    const p = Object.fromEntries(u.searchParams);
    const url = lolalyticsUrl({ ...p, mode: p.mode || 'ranked' });
    if (!url) return json(400, { error: 'bad parameters' });
    try {
      const body = await load(url);
      return { status: 200, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' }, body };
    } catch (e) {
      return json(502, { error: (e && e.message) || String(e) });
    }
  }

  return { handle };
}

export function startServer({ port = PORT, log = console.log } = {}) {
  const bridge = createBridge();
  const server = http.createServer(async (req, res) => {
    const r = await bridge.handle(req.method, req.url);
    res.writeHead(r.status, r.headers);
    res.end(r.body);
  });
  server.on('error', (e) => {
    if (e.code === 'EADDRINUSE') { log(`[bridge] port ${port} already in use (another bridge running?)`); process.exit(0); }
    throw e;
  });
  server.listen(port, HOST, () => log(`[bridge] Lolalytics Bridge on http://${HOST}:${port}`));
  return server;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) startServer();
