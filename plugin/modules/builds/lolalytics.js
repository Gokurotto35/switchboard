/**
 * Builds & Meta: Lolalytics data through the local Lolalytics Bridge
 * (bridge/lolalytics-bridge.mjs), with op.gg as the fallback.
 *
 * The bridge hands over Lolalytics' own most-picked and highest-win builds, each
 * complete (runes, spells, skill order, items), for a champion or for a matchup.
 */
export const BRIDGE = 'http://127.0.0.1:47213';
export const STYLE_BY_INDEX = [8000, 8100, 8200, 8400, 8300]; // Precision, Domination, Sorcery, Resolve, Inspiration
const TTL_MS = 30 * 60 * 1000;
const DOWN_MS = 60 * 1000;
const TIMEOUT_MS = 6000;
const AGAIN_MS = 500;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const SITUATIONAL_MAX = 6;

const LANE = { top: 'top', jungle: 'jungle', mid: 'middle', adc: 'bottom', support: 'support' };
export const lolalyticsLane = (position) => LANE[position] || '';

// Lolalytics names pages after the champion; only Wukong differs from the client's alias.
const SLUG_FIX = { monkeyking: 'wukong' };
export const lolalyticsSlug = (slug) => SLUG_FIX[slug] || slug;

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const wins = (n, wr) => Math.round((num(n) * num(wr)) / 100);

function itemsOf(it) {
  if (!it) return { starters: [], core: [], situational: [] };
  const starters = ((it.start && it.start.set) || []).map(Number);
  const core = it.core && Array.isArray(it.core.set)
    ? it.core.set.map(Number)
    : ['item1', 'item2', 'item3'].map((k) => it[k] && it[k].id).filter((id) => id != null).map(Number);
  const situational = [];
  for (const k of ['item4', 'item5', 'item6']) {
    for (const e of Array.isArray(it[k]) ? it[k] : []) {
      const id = Number(e.id);
      if (!core.includes(id) && !situational.includes(id)) situational.push(id);
    }
  }
  return { starters, core, situational: situational.slice(0, SITUATIONAL_MAX) };
}

function sideOf(id, s) {
  if (!s || !s.runes || !s.runes.set || !s.runes.page) return null;
  const { page, set } = s.runes;
  const perkIds = [...(set.pri || []), ...(set.sec || []), ...(set.mod || [])].map(Number);
  if (perkIds.length !== 9) return null;
  return {
    id,
    runes: { primaryStyleId: STYLE_BY_INDEX[page.pri], subStyleId: STYLE_BY_INDEX[page.sec], perkIds },
    spells: s.sums && Array.isArray(s.sums.ids) && s.sums.ids.length >= 2 ? s.sums.ids.slice(0, 2).map(Number) : null,
    skillOrder: s.skillpriority && s.skillpriority.id ? String(s.skillpriority.id).split('') : [],
    items: itemsOf(s.items),
    games: num(s.runes.n),
    wins: wins(s.runes.n, s.runes.wr),
  };
}

/** Bridge answer → the champion shape buildOptions/strongWeak use (plus `prebuilt`). */
export function toChampion(b) {
  const h = (b && b.header) || {};
  const prebuilt = [sideOf('pick', b.summary && b.summary.pick), sideOf('win', b.summary && b.summary.win)].filter(Boolean);
  const counters = (b.enemy || []).map((r) => ({ championId: num(r[0]), games: num(r[5]), wins: wins(r[5], r[1]) }));
  return {
    prebuilt,
    runePages: prebuilt.map((p) => ({ ...p.runes, games: p.games, wins: p.wins })),
    spells: prebuilt[0] && prebuilt[0].spells ? [{ ids: prebuilt[0].spells, games: 0, wins: 0 }] : [],
    starters: [],
    cores: [],
    boots: [],
    skillOrder: prebuilt[0] ? prebuilt[0].skillOrder : [],
    counters,
    lanes: b.lanes || null,
    vsChampionId: h.vs != null ? num(h.vs) : null,
    summary: { winRate: h.wr ?? null, pickRate: h.pr ?? null, banRate: h.br ?? null, games: h.n == null ? null : num(h.n) },
  };
}

export function createLolalyticsClient({ fetch, now = Date.now, base = BRIDGE, wait = sleep }) {
  const cache = new Map();
  const inflight = new Map();

  async function ask(url) {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), TIMEOUT_MS) : null;
    try {
      const res = await fetch(url, ctl ? { signal: ctl.signal } : undefined);
      if (!res.ok) throw Object.assign(new Error(`bridge answered ${res.status}`), { status: res.status });
      return await res.json();
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /** One failed answer may be a hiccup of the site: it gets a second try. */
  async function get(url) {
    try {
      return await ask(url);
    } catch (e) {
      if (!(e.status >= 500)) throw e; // no bridge at all, or a wrong question
      await wait(AGAIN_MS);
      return ask(url);
    }
  }

  return {
    async champion({ slug, position, tier, queue, vsSlug = null, vsPosition = null }) {
      const q = new URLSearchParams({ c: lolalyticsSlug(slug), mode: queue === 'aram' ? 'aram' : 'ranked' });
      if (tier) q.set('tier', tier);
      const lane = queue === 'aram' ? '' : lolalyticsLane(position);
      if (lane) q.set('lane', lane);
      if (vsSlug) {
        q.set('vs', lolalyticsSlug(vsSlug));
        const vl = lolalyticsLane(vsPosition);
        if (vl) q.set('vslane', vl);
      }
      const url = `${base}/build?${q.toString()}`;
      const hit = cache.get(url);
      if (hit && now() - hit.at < TTL_MS) return { data: hit.data, stale: false };
      if (inflight.has(url)) return inflight.get(url);
      const p = get(url)
        .then((json) => {
          const data = toChampion(json);
          if (!data.prebuilt.length) throw new Error('no build data');
          cache.set(url, { at: now(), data });
          return { data, stale: false };
        })
        .finally(() => inflight.delete(url));
      inflight.set(url, p);
      return p;
    },
  };
}

/**
 * Lolalytics first, op.gg when the bridge is not running or has nothing.
 * `prefer()` returns 'lolalytics' (default) or 'opgg'.
 */
// ---------- Meta tab: Lolalytics lane lists (public feed, no bridge needed) ----------
const LOLA_TO_LCU = { top: 'top', jungle: 'jungle', middle: 'middle', bottom: 'bottom', support: 'utility' };
const META_LANES = Object.keys(LOLA_TO_LCU);

/** Lolalytics tier number (1 = best) as one of the hub's letters. */
export function tierLetter(n) {
  if (n <= 1) return 'S+';
  if (n <= 3) return 'S';
  if (n <= 4) return 'A+';
  if (n <= 6) return 'A';
  if (n <= 9) return 'B';
  if (n <= 12) return 'C';
  return 'D';
}

/** One lane of the feed's `list` view → rows with Lolalytics' own rank and tier. */
export function normalizeLolaList(json, lolaLane) {
  const lane = LOLA_TO_LCU[lolaLane];
  return Object.entries((json && json.cid) || {}).map(([id, r]) => ({
    championId: num(id), lane, rank: num(r.rank), letter: tierLetter(num(r.tier)),
    winRate: num(r.wr), pickRate: num(r.pr), banRate: num(r.br), games: num(r.games), roleRate: num(r.pctLane),
  })).filter((r) => r.championId > 0 && r.rank > 0);
}

/** { lcuLane: rows } → the Meta tab's rows (one entry per champion, its lanes listed). */
export function mergeLanes(byLane) {
  const out = new Map();
  for (const rows of Object.values(byLane || {})) {
    for (const r of rows || []) {
      if (!out.has(r.championId)) out.set(r.championId, { championId: r.championId, lanes: [] });
      const { championId, ...lane } = r;
      out.get(r.championId).lanes.push(lane);
    }
  }
  return [...out.values()];
}

export function createBuildSource({ lolalytics, opgg, feed = null, now = Date.now, prefer = () => 'lolalytics', log = () => {} }) {
  let downUntil = 0;
  let misses = 0; // pages in a row without an answer

  async function tryLolalytics(args) {
    if (prefer() === 'opgg' || now() < downUntil) return null;
    try {
      const r = await lolalytics.champion(args);
      misses = 0;
      return { ...r, source: 'Lolalytics' };
    } catch (e) {
      log('No answer from Lolalytics, using op.gg', e);
      misses += 1;
      // One page that fails says nothing about the next champion. No bridge, or two pages in a row, does.
      if (!e.status || misses > 1) downUntil = now() + DOWN_MS;
      return null;
    }
  }

  return {
    async overall({ queue, slug, position, tier }) {
      const ll = await tryLolalytics({ queue, slug, position, tier });
      if (ll) return ll;
      const r = await opgg.champion({ queue, slug, position, tier });
      return { ...r, source: 'op.gg' };
    },
    async matchup({ queue, slug, position, tier, vsSlug, vsPosition }) {
      const ll = await tryLolalytics({ queue, slug, position, tier, vsSlug, vsPosition });
      if (ll) return ll;
      const r = await opgg.champion({ queue, slug, position, tier, target: vsSlug });
      return { ...r, source: 'op.gg' };
    },
    /** Meta tab rows: Lolalytics' lane lists, or op.gg's tier list when that fails. */
    async tierList({ tier }) {
      if (feed && prefer() !== 'opgg') {
        try {
          const lists = await Promise.all(META_LANES.map((l) => feed(l, tier)));
          const byLane = {};
          META_LANES.forEach((l, i) => { byLane[LOLA_TO_LCU[l]] = normalizeLolaList(lists[i], l); });
          const data = mergeLanes(byLane);
          if (data.length) return { data, source: 'Lolalytics' };
        } catch (e) {
          log('Lolalytics lane lists unavailable, using op.gg', e);
        }
      }
      const r = await opgg.tierList({ tier });
      return { data: r.data, source: 'op.gg' };
    },
  };
}
