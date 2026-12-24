/**
 * Builds & Meta: draft helper. For the picks visible in champ select it reads
 * Lolalytics' counter and duo data (the public feed the client may read directly)
 * and works out who is good or bad against each enemy, who is good or bad with each
 * ally, and which champions suit your lane best before you lock in.
 *
 * All numbers come from the asked-about champion's side: for an enemy E, a row says
 * how often E wins against a champion. A champion's edge against E is therefore
 * E's usual win rate minus E's win rate against it.
 */
import { assignLanes } from './logic.js';
import { opggSlug } from './opgg.js';
import { lolalyticsSlug } from './lolalytics.js';
import { teamComp } from './compLogic.js';

export const DRAFT_MIN_GAMES = 200;
export const LANE_MIN_SHARE = 5; // % of a champion's games in your lane before it is suggested or listed
const FEED = 'https://a1.lolalytics.com/mega/';
const TTL_MS = 30 * 60 * 1000;
const LIST = 5;
const SUGGESTIONS = 8;

const r2 = (v) => Math.round(v * 100) / 100;
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

// lane names: LCU (assignedPosition), op.gg positions (lane guesses), Lolalytics
const FROM_LCU = { top: 'top', jungle: 'jungle', middle: 'middle', bottom: 'bottom', utility: 'support' };
const FROM_OPGG = { top: 'top', jungle: 'jungle', mid: 'middle', adc: 'bottom', support: 'support' };
const TO_LCU = { top: 'top', jungle: 'jungle', middle: 'middle', bottom: 'bottom', support: 'utility' };
const TO_OPGG = { top: 'top', jungle: 'jungle', middle: 'mid', bottom: 'adc', support: 'support' };
const BANS = 5;
/** Lists hide entries closer than this to average (points of win rate): they are noise, not counters. */
export const LIST_MIN_EDGE = 2;
const DUO_MIN_EDGE = 1; // duo effects are smaller than matchups

/** How a matchup reads from your side: 'good', 'bad' or 'even' (within LIST_MIN_EDGE of average). */
export function verdict(edge) {
  if (edge >= LIST_MIN_EDGE) return 'good';
  if (edge <= -LIST_MIN_EDGE) return 'bad';
  return 'even';
}

/** Your hovered or picked champion against each enemy in your lane, from your side. */
export function pickCheck(myChampionId, enemies, minGames = DRAFT_MIN_GAMES) {
  if (!myChampionId) return [];
  return enemies.filter((e) => e.inLane).map((e) => {
    const r = (e.rows || []).find((x) => x.championId === myChampionId);
    if (!r || !r.games) return { championId: e.championId, opponent: e.opponent, verdict: 'none' };
    const v = r.games < minGames ? 'few' : verdict(r.edge);
    return { championId: e.championId, opponent: e.opponent, winRate: r.winRate, edge: r.edge, games: r.games, verdict: v };
  });
}

/** A suggestion's total score in words: 'strong' (15+), 'good' (6+), 'fine' (0+) or 'risky'. */
export function scoreLabel(score) {
  if (score >= 15) return 'strong';
  if (score >= 6) return 'good';
  if (score >= 0) return 'fine';
  return 'risky';
}

/** The lanes you actually play against in lane: bot lane is a 2v2, every other lane a 1v1. */
export function laneGroup(myLane) {
  if (myLane === 'bottom' || myLane === 'support') return ['bottom', 'support'];
  return myLane ? [myLane] : [];
}

/** Enemy E's counter rows → each champion's edge against E (positive = good against E). */
export function parseCounters(json) {
  const avg = num(json && json.stats && json.stats.wr);
  return ((json && json.counters) || []).map((c) => ({
    championId: num(c.cid),
    edge: r2(avg - num(c.vsWr)),
    winRate: r2(100 - num(c.vsWr)),
    games: num(c.n),
  }));
}

/** Ally A's duo rows for one lane: how much A wins above its expectation with each teammate. */
export function parseTeam(json, lane) {
  const rows = (json && json.team && json.team[lane]) || [];
  return rows.map((r) => ({ championId: num(r[0]), edge: num(r[2]), winRate: num(r[1]), games: num(r[5]) }));
}

export function goodBad(rows, n = LIST, minGames = DRAFT_MIN_GAMES, fits = () => true, minEdge = 0) {
  const ok = (rows || []).filter((r) => r.games >= minGames && fits(r.championId));
  return {
    good: ok.filter((r) => r.edge >= minEdge).sort((a, b) => b.edge - a.edge).slice(0, n),
    bad: ok.filter((r) => r.edge <= -minEdge).sort((a, b) => a.edge - b.edge).slice(0, n),
  };
}

/**
 * Sum of edges for each champion: against each enemy (lane opponent ×2) and with each ally.
 * available: Set of champion ids you may pick now (null = any); pool: Set to limit to (null = any).
 */
export function scoreCandidates({ enemies, allies, available, pool, minGames = DRAFT_MIN_GAMES, fits = () => true }) {
  const scores = new Map();
  const add = (id, reason) => {
    if (!fits(id)) return;
    if (available && !available.has(id)) return;
    if (pool && !pool.has(id)) return;
    const e = scores.get(id) || { championId: id, score: 0, reasons: [] };
    e.score = r2(e.score + reason.edge * reason.weight);
    e.reasons.push(reason);
    scores.set(id, e);
  };
  for (const en of enemies || []) {
    for (const r of en.rows || []) if (r.games >= minGames) add(r.championId, { kind: 'vs', championId: en.championId, edge: r.edge, weight: en.opponent ? 2 : 1, games: r.games });
  }
  for (const al of allies || []) {
    for (const r of al.rows || []) if (r.games >= minGames) add(r.championId, { kind: 'with', championId: al.championId, edge: r.edge, weight: 1, games: r.games });
  }
  for (const e of scores.values()) e.reasons.sort((a, b) => Math.abs(b.edge * b.weight) - Math.abs(a.edge * a.weight));
  return [...scores.values()].sort((a, b) => b.score - a.score);
}

/**
 * Bans: champions that beat yours in your lane, ranked by how much they beat it
 * times how often your champion meets them (edge × share of its games).
 */
export function banSuggestions(json, { unavailable = new Set(), fits = () => true, n = BANS, minGames = DRAFT_MIN_GAMES } = {}) {
  const rows = parseCounters(json);
  const total = rows.reduce((s, r) => s + r.games, 0) || 1;
  return rows
    .filter((r) => r.edge >= LIST_MIN_EDGE && r.games >= minGames && !unavailable.has(r.championId) && fits(r.championId))
    .map((r) => {
      const share = r2((r.games / total) * 100);
      return { championId: r.championId, edge: r.edge, share, value: r2(r.edge * share), games: r.games, winRate: r2(100 - r.winRate) };
    })
    .sort((a, b) => b.value - a.value)
    .slice(0, n);
}

/** What the champ-select session says: your lane, allies with lanes, enemies with guessed lanes. */
export function draftContext(session, { rates, fallbackLane = null, fixed = null }) {
  const me = (session.myTeam || []).find((p) => p.cellId === session.localPlayerCellId) || {};
  const myLane = FROM_LCU[me.assignedPosition] || FROM_OPGG[fallbackLane] || null;
  const allies = (session.myTeam || [])
    .filter((p) => p.cellId !== session.localPlayerCellId)
    .map((p) => ({ championId: num(p.championId || p.championPickIntent), lane: FROM_LCU[p.assignedPosition] || null }))
    .filter((a) => a.championId > 0 && a.lane)
    .map((a) => ({ ...a, inLane: laneGroup(myLane).includes(a.lane) }));
  const enemyIds = [...new Set((session.theirTeam || []).map((p) => num(p.championId)).filter((id) => id > 0))];
  const lanes = assignLanes({ enemies: enemyIds, rates, fixed });
  const enemies = enemyIds.map((id) => {
    const lane = FROM_OPGG[lanes.get(id)] || null;
    return { championId: id, lane, opponent: Boolean(lane && lane === myLane), inLane: Boolean(lane && laneGroup(myLane).includes(lane)), guessed: !(fixed && fixed.has(id)) };
  });
  let locked = false;
  let myBan = null;
  const unavailable = new Set();
  for (const p of [...(session.myTeam || []), ...(session.theirTeam || [])]) if (num(p.championId) > 0) unavailable.add(num(p.championId));
  for (const group of session.actions || []) {
    for (const a of group || []) {
      if (!a) continue;
      if (a.actorCellId === session.localPlayerCellId && a.type === 'pick' && a.completed) locked = true;
      if (a.actorCellId === session.localPlayerCellId && a.type === 'ban') myBan = a;
      if (a.type === 'ban' && a.completed && num(a.championId) > 0) unavailable.add(num(a.championId));
    }
  }
  for (const b of [...((session.bans && session.bans.myTeamBans) || []), ...((session.bans && session.bans.theirTeamBans) || [])]) if (num(b) > 0) unavailable.add(num(b));
  const myChampionId = num(me.championId || me.championPickIntent) || null;
  return { myLane, myChampionId, allies, enemies, locked, banDone: !myBan || Boolean(myBan.completed), unavailable };
}

export function createDraftHelper({ fetch, lcu, champions, rates, settings, favorites = { has: () => false }, champInfo = null, now = Date.now, log = () => {}, fallbackLane = () => null, onOverrides = () => {} }) {
  const cache = new Map();
  const listeners = new Set();
  let patch = null;
  let key = null;
  let lastSession = null;
  const overrides = new Map(); // championId -> op.gg lane, set by you
  let token = 0;
  let state = blank();
  const infoCache = new Map(); // championId -> promise of the client's champion data
  const info = (id) => {
    if (!infoCache.has(id)) infoCache.set(id, Promise.resolve(champInfo(id)).catch(() => null));
    return infoCache.get(id);
  };

  function blank() {
    return { myLane: null, myChampionId: null, locked: false, banDone: true, bans: [], enemies: [], allies: [], suggestions: [], pickCheck: [], comp: { warnings: [], fixes: [] }, loading: false, error: null, version: 0 };
  }
  const status = () => ({ ...state });
  function notify() {
    for (const fn of listeners) { try { fn(status()); } catch (e) { log('draft subscriber failed', e); } }
  }

  async function currentPatch() {
    if (patch) return patch;
    const v = String(await lcu.get('/lol-patch/v1/game-version') || '');
    const m = v.match(/^(\d+)\.(\d+)/);
    if (!m) throw new Error('no game version');
    patch = `${m[1]}.${m[2]}`;
    return patch;
  }

  const slugOf = (id) => lolalyticsSlug(opggSlug((champions().get(id) || {}).alias || String(id)));

  async function feed(params) {
    const q = new URLSearchParams({ ep: params.ep, v: '1', patch: await currentPatch(), c: params.c, lane: params.lane });
    if (params.vslane) q.set('vslane', params.vslane);
    q.set('tier', settings().tier || 'diamond_plus');
    q.set('queue', 'ranked');
    q.set('region', 'all');
    const url = `${FEED}?${q.toString()}`;
    const hit = cache.get(url);
    if (hit && now() - hit.at < TTL_MS) return hit.json;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Lolalytics answered ${res.status}`);
    const json = await res.json();
    cache.set(url, { at: now(), json });
    return json;
  }

  async function onSession(session) {
    lastSession = session;
    if (!session) {
      key = null;
      token += 1;
      overrides.clear();
      if (state.myLane || state.enemies.length || state.allies.length) { state = blank(); notify(); }
      return;
    }
    let laneRates;
    try { laneRates = await rates(); } catch (e) { laneRates = new Map(); }
    const ctx = draftContext(session, { rates: laneRates, fallbackLane: fallbackLane(), fixed: overrides });
    const k = JSON.stringify([{ ...ctx, unavailable: [...ctx.unavailable].sort() }, settings().draftPool, settings().tier]);
    if (k === key) return;
    key = k;
    const mine = ++token;
    // Only champions that really play your lane (when lane shares are known).
    const opggLane = { top: 'top', jungle: 'jungle', middle: 'mid', bottom: 'adc', support: 'support' }[ctx.myLane];
    const fits = laneRates.size ? (id) => (((laneRates.get(id) || {})[opggLane]) || 0) >= LANE_MIN_SHARE : () => true;
    if (!ctx.myLane) { state = { ...blank(), version: state.version + 1 }; notify(); return; }
    state = { ...state, myLane: ctx.myLane, myChampionId: ctx.myChampionId, locked: ctx.locked, banDone: ctx.banDone, loading: true, error: null };
    notify();
    try {
      const enemies = await Promise.all(ctx.enemies.filter((e) => e.lane).map(async (e) => {
        const rows = parseCounters(await feed({ ep: 'counter', c: slugOf(e.championId), lane: e.lane, vslane: ctx.myLane }));
        return { ...e, rows, ...goodBad(rows, LIST, DRAFT_MIN_GAMES, fits, LIST_MIN_EDGE) };
      }));
      const allies = await Promise.all(ctx.allies.map(async (a) => {
        const rows = parseTeam(await feed({ ep: 'build-team', c: slugOf(a.championId), lane: a.lane }), ctx.myLane);
        return { ...a, rows, ...goodBad(rows, LIST, DRAFT_MIN_GAMES, fits, DUO_MIN_EDGE) };
      }));
      let bans = [];
      if (ctx.myChampionId && !ctx.banDone) {
        bans = banSuggestions(await feed({ ep: 'counter', c: slugOf(ctx.myChampionId), lane: ctx.myLane, vslane: ctx.myLane }), { unavailable: ctx.unavailable, fits });
      }
      let suggestions = [];
      if (!ctx.locked && (enemies.length || allies.length)) {
        let available = null;
        try { available = new Set((await lcu.get('/lol-champ-select/v1/pickable-champion-ids')) || []); } catch (e) { available = null; }
        const pool = settings().draftPool === 'favorites'
          ? new Set([...(available || [])].filter((id) => favorites.has(id, TO_LCU[ctx.myLane])))
          : null;
        suggestions = scoreCandidates({ enemies, allies, available, pool, fits }).slice(0, SUGGESTIONS);
      }
      let comp = { warnings: [], fixes: [] };
      if (champInfo) {
        const mates = await Promise.all(ctx.allies.map((a) => info(a.championId)));
        comp = teamComp(mates, ctx.myChampionId ? await info(ctx.myChampionId) : null);
      }
      if (mine !== token) return;
      const strip = (x) => { const { rows, ...rest } = x; return rest; };
      state = { myLane: ctx.myLane, myChampionId: ctx.myChampionId, locked: ctx.locked, banDone: ctx.banDone, bans, enemies: enemies.map(strip), allies: allies.map(strip), suggestions, pickCheck: pickCheck(ctx.myChampionId, enemies), comp, loading: false, error: null, version: state.version + 1 };
    } catch (e) {
      if (mine !== token) return;
      state = { ...state, loading: false, error: (e && e.message) || String(e) };
    }
    notify();
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  /** Correct an enemy's lane (Lolalytics lane name), or null to go back to the guess. */
  async function setEnemyLane(championId, lane) {
    const id = Number(championId);
    if (lane && TO_OPGG[lane]) {
      for (const [other, l] of overrides) if (l === TO_OPGG[lane] && other !== id) overrides.delete(other); // one per lane
      overrides.set(id, TO_OPGG[lane]);
    } else {
      overrides.delete(id);
    }
    key = null;
    await onSession(lastSession);
    onOverrides();
  }

  return { onSession, status, subscribe, setEnemyLane, laneOverrides: () => new Map(overrides) };
}
