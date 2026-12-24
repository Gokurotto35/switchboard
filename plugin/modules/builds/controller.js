/**
 * Builds & Meta: the champ select loop. Watches the session, waits for the pick
 * to settle, fetches the build (Lolalytics through the bridge, else op.gg), applies
 * runes → spells → item set, and reports. Once the lane opponent is known it offers
 * (and, when the sample is big enough, applies) the matchup build.
 * Everything outside (client, data sources, storage, timers, toasts) comes in as an
 * argument, so test/plugin/builds-controller.test.js runs it in Node.
 */
import {
  isSkippedMode, queueFor, buildOptions, defaultOptionId, targetOf, isManualChange, itemSetFor, runePageName,
  matchupOption, inferOpponent,
} from './logic.js';
import { opggSlug, opggPosition } from './opgg.js';
import { applyRunes, applySpells, applyItemSet } from './apply.js';

const OPTION_LABEL = { mine: 'My page', pick: 'Most played', win: 'Highest win rate' };
const ROLE_LABEL = { top: 'Top', jungle: 'Jungle', mid: 'Middle', adc: 'Bottom', support: 'Support', none: 'ARAM' };

export function optionLabel(id) {
  return OPTION_LABEL[id] || id;
}

export function createBuildsController({
  lcu, opgg, settings, myPages, champions, bootIds, toast, log = () => {},
  timers = globalThis, debounceMs = 800, lockDelayMs = 250,
  perkName = () => '', hubPage = { get: () => null, set: () => {} },
  source = null,
  laneOverrides = () => new Map(),
}) {
  // Without a source, op.gg alone (the behaviour before Lolalytics).
  const builds = source || {
    overall: async (a) => ({ ...(await opgg.champion(a)), source: 'op.gg' }),
    matchup: async (a) => ({ ...(await opgg.champion({ ...a, target: a.vsSlug })), source: 'op.gg' }),
  };
  let opponentOverride = null;
  let matchupKey = null;
  let matchupSeq = 0;
  let rates = null;
  let flow = null;
  let seq = 0;
  let pending = null;
  let lockTimer = null;
  let written = null;
  let data = null;
  const manualChampions = new Set();
  const listeners = new Set();
  let state = blank();

  function blank() {
    return { target: null, queue: null, position: null, options: [], selectedId: null, loading: false, error: null, results: null, manual: false, stale: false, enemies: [], opponent: null, source: null };
  }

  function status() {
    return { ...state, options: [...state.options], enemies: [...state.enemies] };
  }

  function notify() {
    const st = status();
    for (const fn of listeners) {
      try { fn(st); } catch (e) { log('subscriber failed', e); }
    }
  }

  function clearTimers() {
    if (pending != null) timers.clearTimeout(pending);
    if (lockTimer != null) timers.clearTimeout(lockTimer);
    pending = null;
    lockTimer = null;
  }

  function reset() {
    clearTimers();
    seq += 1;
    written = null;
    data = null;
    manualChampions.clear();
    opponentOverride = null;
    matchupKey = null;
    matchupSeq += 1;
    state = blank();
    notify();
  }

  function champInfo(id) {
    const c = champions().get(id);
    return c || { name: `#${id}`, alias: String(id) };
  }

  async function laneFor(target, tier) {
    const own = opggPosition(target.position);
    if (own !== 'none') return own;
    try {
      const { data: rows } = await opgg.tierList({ tier });
      const row = rows.find((r) => r.championId === target.championId);
      const best = row && [...row.lanes].sort((a, b) => (b.roleRate ?? b.games) - (a.roleRate ?? a.games))[0];
      if (best) return opggPosition(best.lane);
    } catch (e) {
      log('tier list failed', e);
    }
    return 'top';
  }

  // ---------- lane opponent ----------
  async function laneRates() {
    if (rates) return rates;
    const { data: rows } = await opgg.tierList({ tier: settings().tier });
    const map = new Map();
    for (const r of rows || []) {
      const lanes = {};
      for (const l of r.lanes || []) lanes[opggPosition(l.lane)] = l.roleRate ?? 0;
      map.set(r.championId, lanes);
    }
    rates = map;
    return rates;
  }

  const enemiesOf = (session) => [...new Set(((session && session.theirTeam) || []).map((p) => p.championId).filter((id) => id > 0))];

  async function maybeMatchup(mySeq, { applyNow }) {
    if (state.queue !== 'ranked' || !state.position || state.loading || !state.options.length) return;
    let vsId = opponentOverride;
    if (vsId == null) {
      try { vsId = inferOpponent({ myLane: state.position, enemies: state.enemies, rates: await laneRates(), fixed: laneOverrides() }); } catch (e) { log('lane rates failed', e); vsId = null; }
      if (mySeq !== seq) return;
    }
    if (vsId == null) {
      if (state.opponent) { state = { ...state, opponent: null }; notify(); }
      return;
    }
    const key = `${state.target.championId}|${state.position}|${vsId}`;
    if (key === matchupKey) return;
    matchupKey = key;
    const mine = ++matchupSeq;
    state = { ...state, opponent: { championId: vsId, guessed: opponentOverride == null } };
    notify();
    const me = champInfo(state.target.championId);
    const vs = champInfo(vsId);
    let r;
    try {
      r = await builds.matchup({ queue: state.queue, slug: opggSlug(me.alias), position: state.position, tier: settings().tier, vsSlug: opggSlug(vs.alias), vsPosition: state.position });
    } catch (e) {
      log('matchup build failed', e);
      return;
    }
    if (mine !== matchupSeq || mySeq !== seq) return;
    const opt = matchupOption(r.data, vsId, bootIds);
    if (!opt) return;
    const autoPick = !opt.small && !state.manual && state.selectedId !== 'mine';
    state = { ...state, options: [...state.options.filter((o) => o.id !== 'vs'), opt], selectedId: autoPick ? 'vs' : state.selectedId };
    notify();
    if (autoPick && applyNow) await apply(mySeq, { lockIn: false });
  }

  /** Lanes were corrected in the draft: guess the opponent again. */
  async function recheckOpponent() {
    matchupKey = null;
    await maybeMatchup(seq, { applyNow: true });
  }

  async function setOpponent(championId) {
    opponentOverride = championId == null ? null : Number(championId);
    matchupKey = null;
    await maybeMatchup(seq, { applyNow: true });
  }

  async function checkManual() {
    if (!written || state.manual) return;
    const mySeq = seq;
    try {
      const page = written.perkIds ? await lcu.get('/lol-perks/v1/currentpage') : null;
      if (mySeq !== seq) return;
      if (isManualChange(written, { perkIds: page && page.selectedPerkIds })) {
        manualChampions.add(state.target.championId);
        state = { ...state, manual: true };
        notify();
      }
    } catch (e) {
      log('manual check failed', e);
    }
  }

  function onGameflow(next) {
    flow = next || null;
  }

  function onSession(session) {
    if (!session) {
      if (state.target || pending != null) reset();
      return;
    }
    const s = settings();
    if (!s.enabled || !flow || isSkippedMode(flow.gameMode)) return;
    const target = targetOf(session);
    if (!target) return;

    const enemies = enemiesOf(session);
    const same = state.target && state.target.championId === target.championId && state.target.position === target.position;
    if (same) {
      const changed = enemies.join() !== state.enemies.join();
      state = { ...state, target: { ...target }, enemies };
      if (changed) notify();
      checkManual().then(() => maybeMatchup(seq, { applyNow: true }));
      return;
    }

    clearTimers();
    seq += 1;
    written = null;
    data = null;
    matchupKey = null;
    matchupSeq += 1;
    opponentOverride = null;
    state = { ...blank(), target: { ...target }, enemies, loading: true, manual: manualChampions.has(target.championId) };
    notify();
    const mySeq = seq;
    pending = timers.setTimeout(() => { pending = null; run(mySeq); }, debounceMs);
  }

  async function run(mySeq) {
    const s = settings();
    const target = state.target;
    const queue = queueFor(flow) || 'ranked';
    const { name, alias } = champInfo(target.championId);
    try {
      const position = queue === 'aram' ? 'none' : await laneFor(target, s.tier);
      if (mySeq !== seq) return;
      const { data: champ, stale, source: from } = await builds.overall({ queue, slug: opggSlug(alias), position, tier: s.tier });
      if (mySeq !== seq) return;
      data = champ;
      const options = buildOptions(champ, myPages.get(target.championId, position), bootIds);
      if (!options.length) throw new Error('no build data');
      state = { ...state, queue, position, options, selectedId: defaultOptionId(options, s.defaultOption), loading: false, stale: Boolean(stale), source: from || null };
      notify();
    } catch (e) {
      if (mySeq !== seq) return;
      const msg = (e && e.message) || String(e);
      state = { ...state, loading: false, error: msg };
      notify();
      toast(`${name} — ${msg}`, false);
      return;
    }
    // A lane opponent already known (counterpick): settle the matchup first, apply once.
    await maybeMatchup(mySeq, { applyNow: false });
    if (mySeq !== seq || state.manual) return;
    await apply(mySeq, { lockIn: true });
  }

  async function apply(mySeq, { lockIn }) {
    const s = settings();
    const option = state.options.find((o) => o.id === state.selectedId);
    if (!option) return;
    const target = state.target;
    const { name } = champInfo(target.championId);
    const role = ROLE_LABEL[state.position] || '';
    const results = {};
    const parts = [];
    const next = {};
    const mark = (key, r) => {
      results[key] = r;
      parts.push(r.ok ? `${key} ✓${r.detail ? ` (${r.detail})` : ''}` : `${key} ✗ ${r.detail}`);
      if (r.ok && r.written) Object.assign(next, r.written);
    };

    if (s.autoRunes) {
      const r = await applyRunes(lcu, option.runes, { name: runePageName(name, perkName(option.runes.perkIds[0])), ownId: hubPage.get() });
      if (r.ok && r.pageId != null) hubPage.set(r.pageId);
      mark('runes', r);
      if (mySeq !== seq) return;
    }
    if (s.autoSpells && option.spells) {
      mark('spells', await applySpells(lcu, option.spells, s.flashKey));
      if (mySeq !== seq) return;
    }
    if (s.autoItems) {
      const set = itemSetFor({ championId: target.championId, championName: name, roleLabel: role, items: option.items });
      mark('items', await applyItemSet(lcu, set));
      if (mySeq !== seq) return;
    }
    if (!parts.length) return;

    written = { ...(written || {}), ...next };
    const ok = Object.values(results).every((r) => r.ok);
    state = { ...state, results };
    notify();
    const label = option.id === 'vs' ? `vs ${champInfo(option.vsChampionId).name}` : optionLabel(option.id);
    toast(`${name} · ${role} · ${label} — ${parts.join(' ')}`, ok);

    if (lockIn && ok && s.autoLockIn && target.pickActionId != null && !target.pickCompleted) {
      lockTimer = timers.setTimeout(async () => {
        lockTimer = null;
        if (mySeq !== seq) return;
        try {
          await lcu.post(`/lol-champ-select/v1/session/actions/${target.pickActionId}/complete`, {});
        } catch (e) {
          log('lock-in failed', e);
        }
      }, lockDelayMs);
    }
  }

  async function selectOption(id) {
    if (!state.options.some((o) => o.id === id)) return;
    state = { ...state, selectedId: id };
    notify();
    await apply(seq, { lockIn: false });
  }

  function rebuildOptions() {
    if (!data || !state.target) return;
    const vs = state.options.find((o) => o.id === 'vs');
    const options = [...buildOptions(data, myPages.get(state.target.championId, state.position), bootIds), ...(vs ? [vs] : [])];
    const selectedId = options.some((o) => o.id === state.selectedId) ? state.selectedId : defaultOptionId(options, settings().defaultOption);
    state = { ...state, options, selectedId };
    notify();
  }

  async function saveMyPage() {
    if (!state.target || !state.position) return { ok: false, detail: 'no champion' };
    try {
      const page = await lcu.get('/lol-perks/v1/currentpage');
      const session = await lcu.get('/lol-champ-select/v1/session');
      const me = ((session && session.myTeam) || []).find((p) => p.cellId === session.localPlayerCellId) || {};
      if (!page || !Array.isArray(page.selectedPerkIds)) return { ok: false, detail: 'no rune page' };
      const runes = { primaryStyleId: page.primaryStyleId, subStyleId: page.subStyleId, perkIds: [...page.selectedPerkIds] };
      const spells = me.spell1Id && me.spell2Id ? [me.spell1Id, me.spell2Id] : null;
      myPages.set(state.target.championId, state.position, { runes, spells });
      written = { perkIds: [...runes.perkIds], ...(spells ? { spell1Id: spells[0], spell2Id: spells[1] } : {}) };
      rebuildOptions();
      state = { ...state, selectedId: 'mine' };
      notify();
      return { ok: true, detail: '' };
    } catch (e) {
      return { ok: false, detail: (e && e.message) || String(e) };
    }
  }

  function removeMyPage() {
    if (!state.target || !state.position) return;
    myPages.remove(state.target.championId, state.position);
    rebuildOptions();
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  return { onSession, onGameflow, selectOption, saveMyPage, removeMyPage, setOpponent, recheckOpponent, status, subscribe };
}
