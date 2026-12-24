/**
 * @name Switchboard-Builds
 * @author Gokurotto35 and Claude
 * @description Builds & Meta: op.gg runes, summoner spells and item sets applied in champ select,
 *              with a choice of Most played, Highest win rate or your own page.
 */
import { englishFile } from '../../core/english.js';
import Utils, { t } from '../generalUtils.js';
import { createOpggClient, opggPosition } from './opgg.js';
import { createLolalyticsClient, createBuildSource, BRIDGE } from './lolalytics.js';
import { createBuildsController } from './controller.js';
import { clearItemSets } from './apply.js';
import { mountPanel } from './panel.js';
import { mountSidebar } from './sidebar.js';
import { startPostgame } from './postgame.js';
import { createFavorites } from './favorites.js';
import { createDraftHelper } from './draft.js';
import { injectStyles, removeStyles } from './styles.js';

const M = 'builds';
const DEFAULTS = Object.freeze({
  enabled: true,
  autoRunes: true,
  autoSpells: true,
  autoItems: true,
  defaultOption: 'win',
  flashKey: 'D',
  autoLockIn: false,
  tier: 'diamond_plus',
  dataSource: 'lolalytics',
  draftPool: 'owned',
  postGame: true,
});
const TIERS = ['all', 'platinum_plus', 'emerald_plus', 'diamond_plus', 'master_plus', 'challenger'];
const TIER_LABEL = { all: 'All ranks', platinum_plus: 'Platinum+', emerald_plus: 'Emerald+', diamond_plus: 'Diamond+', master_plus: 'Master+', challenger: 'Challenger' };

// ---------- storage ----------
const S = {
  get: (k, d) => { const v = Utils.Store.get(M, k); return v === undefined ? d : v; },
  set: (k, v) => Utils.Store.set(M, k, v),
};

function settings() {
  const out = {};
  for (const [k, d] of Object.entries(DEFAULTS)) out[k] = S.get(k, d);
  return out;
}

const myPages = {
  get(championId, position) {
    const all = S.get('myPages', {});
    return (all[championId] && all[championId][position]) || null;
  },
  set(championId, position, page) {
    const all = S.get('myPages', {});
    all[championId] = { ...(all[championId] || {}), [position]: page };
    S.set('myPages', all);
  },
  remove(championId, position) {
    const all = S.get('myPages', {});
    if (!all[championId]) return;
    delete all[championId][position];
    if (!Object.keys(all[championId]).length) delete all[championId];
    S.set('myPages', all);
  },
};

// ---------- client access ----------
const lcu = {
  get: (u) => Utils.LCU.get(u),
  post: (u, b) => Utils.LCU.post(u, b),
  put: (u, b) => Utils.LCU.put(u, b),
  patch: (u, b) => Utils.LCU.patch(u, b),
  async delete(u) {
    const res = await fetch(u, { method: 'DELETE' });
    if (!res.ok) throw new Error(`DELETE ${u} → ${res.status}`);
    return null;
  },
};

function toast(msg, ok) {
  try { ok ? Utils.Toast.success(msg) : Utils.Toast.error(msg); } catch (_) { /* no toast */ }
}

// ---------- client assets ----------
const assets = { champions: new Map(), perks: new Map(), perkNames: new Map(), spells: new Map(), items: new Map(), boots: new Set() };

// English champion and rune names (the client's own files follow its language).
async function englishNames(file) {
  try {
    return await englishFile(file);
  } catch (e) {
    Utils.Debug.log(`[Builds] English ${file} not loaded (${e.message || e}); using the client's names`);
    return [];
  }
}

async function loadAssets() {
  const grab = (u) => Utils.LCU.get(u).catch((e) => { Utils.Debug.log(`[Builds] ${u} failed: ${e.message || e}`); return []; });
  const [champs, perks, spells, items, enChamps, enPerks] = await Promise.all([
    grab('/lol-game-data/assets/v1/champion-summary.json'),
    grab('/lol-game-data/assets/v1/perks.json'),
    grab('/lol-game-data/assets/v1/summoner-spells.json'),
    grab('/lol-game-data/assets/v1/items.json'),
    englishNames('champion-summary.json'),
    englishNames('perks.json'),
  ]);
  const enChamp = new Map((enChamps || []).map((c) => [c.id, c.name]));
  const enPerk = new Map((enPerks || []).map((p) => [p.id, p.name]));
  for (const c of champs || []) if (c.id > 0) assets.champions.set(c.id, { name: enChamp.get(c.id) || c.name, alias: c.alias });
  for (const p of perks || []) {
    if (p.iconPath) assets.perks.set(p.id, p.iconPath);
    const n = enPerk.get(p.id) || p.name;
    if (n) assets.perkNames.set(p.id, n);
  }
  for (const s of spells || []) if (s.iconPath) assets.spells.set(s.id, s.iconPath);
  for (const i of items || []) {
    assets.items.set(i.id, { name: i.name, icon: i.iconPath });
    if ((i.categories || []).includes('Boots')) assets.boots.add(i.id);
  }
}

// ---------- settings UI ----------
function render(container) {
  const s = settings();
  const set = (k) => (v) => { S.set(k, v); applyFeatures(); };
  const rows = [
    Utils.Settings.createToggleRow(t('Auto-apply runes'), s.autoRunes, set('autoRunes')),
    Utils.Settings.createToggleRow(t('Auto-apply summoner spells'), s.autoSpells, set('autoSpells')),
    Utils.Settings.createToggleRow(t('Auto-apply item set'), s.autoItems, set('autoItems')),
    Utils.Settings.createSelectRow(t('Default option'), [
      { value: 'pick', label: t('Most played') },
      { value: 'win', label: t('Highest win rate') },
    ], s.defaultOption, set('defaultOption')),
    Utils.Settings.createSelectRow(t('Flash key'), [{ value: 'D', label: 'D' }, { value: 'F', label: 'F' }], s.flashKey, set('flashKey')),
    Utils.Settings.createToggleRow(t('Auto lock-in after applying'), s.autoLockIn, set('autoLockIn')),
    Utils.Settings.createSelectRow(t('Build data'), [
      { value: 'lolalytics', label: t('Lolalytics (needs the bridge, falls back to op.gg)') },
      { value: 'opgg', label: t('op.gg only') },
    ], s.dataSource, set('dataSource')),
    Utils.Settings.createSelectRow(t('Rank range'), TIERS.map((v) => ({ value: v, label: t(TIER_LABEL[v]) })), s.tier, set('tier')),
    Utils.Settings.createToggleRow(t('Post-game op.gg buttons'), s.postGame, set('postGame')),
  ];
  const box = document.createElement('div');
  box.style.cssText = 'display:flex;flex-direction:column;gap:8px;width:100%';
  for (const r of rows) box.appendChild(r);

  const bridge = document.createElement('span');
  bridge.style.cssText = 'color:#a09b8c;font-size:11px';
  bridge.textContent = t('Lolalytics bridge: checking…');
  fetch(`${BRIDGE}/health`).then((r) => r.json()).then((j) => {
    bridge.textContent = j && j.ok ? t('Lolalytics bridge: running ✓') : t('Lolalytics bridge: not running');
    bridge.style.color = j && j.ok ? '#0acbe6' : '#e84057';
  }).catch(() => {
    bridge.textContent = t('Lolalytics bridge: not running (op.gg is used). Run bridge\\install-bridge.cmd once.');
    bridge.style.color = '#e84057';
  });
  box.appendChild(bridge);

  const clear = document.createElement('div');
  clear.style.cssText = 'display:flex;flex-direction:column;gap:4px;margin-top:6px';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = t('Clear all item sets');
  btn.style.cssText = 'align-self:flex-start;padding:5px 10px;background:#1e2328;color:#cdbe91;border:1px solid #785a28;border-radius:2px;cursor:pointer';
  const warn = document.createElement('span');
  warn.textContent = t('Removes every item set on this account, including ones you made yourself.');
  warn.style.cssText = 'color:#a09b8c;font-size:11px';
  let armed = false;
  let timer = null;
  btn.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (!armed) {
      armed = true;
      btn.textContent = t('Press again to remove them all');
      btn.style.borderColor = '#e84057';
      timer = setTimeout(() => { armed = false; btn.textContent = t('Clear all item sets'); btn.style.borderColor = '#785a28'; }, 4000);
      return;
    }
    clearTimeout(timer);
    armed = false;
    btn.textContent = t('Clear all item sets');
    btn.style.borderColor = '#785a28';
    const r = await clearItemSets(lcu);
    toast(r.ok ? t('All item sets removed') : `${t('Item sets not removed')}: ${r.detail}`, r.ok);
  });
  clear.appendChild(btn);
  clear.appendChild(warn);
  box.appendChild(clear);
  container.appendChild(box);
}

// ---------- lifecycle ----------
let controller = null;
let draft = null;
let currentFlow = null;
let lastDraftSession = null;
let feedDraft = () => {};
let unmountPanel = null;
let unmountSidebar = null;
let stopPostgame = null;
let unsubs = [];
let loaded = false;

// The post-game buttons follow their switch while the module is loaded.
function applyFeatures() {
  if (!loaded) return;
  const s = settings();
  if (s.enabled && s.postGame && !stopPostgame) {
    stopPostgame = startPostgame({
      lcu,
      observe: (u, cb) => Utils.LCU.observe(u, cb),
      t,
      championName: (id) => (assets.champions.get(id) || {}).name || `#${id}`,
      log: (...a) => Utils.Debug.log('[Builds]', ...a),
    });
  } else if ((!s.enabled || !s.postGame) && stopPostgame) {
    stopPostgame();
    stopPostgame = null;
  }
}

function flowOf(session) {
  const q = session && session.gameData && session.gameData.queue;
  return q ? { gameMode: q.gameMode, mapId: q.mapId } : null;
}

export function init() {
  if (!window.Switchboard || !window.Switchboard.registerModule) return;
  window.Switchboard.registerModule({
    id: M,
    name: t('Builds & Meta'),
    description: t('op.gg runes, summoner spells and item sets in champ select. Pick Most played, Highest win rate or your own page.'),
    settings: [
      { type: 'toggle', id: 'enabled', label: t('Enable Builds & Meta'), value: S.get('enabled', DEFAULTS.enabled), onChange: (v) => { S.set('enabled', v); applyFeatures(); } },
      { type: 'custom', render: (row) => render(row) },
    ],
  });
}

export async function load() {
  await loadAssets();
  injectStyles();

  const opgg = createOpggClient({ fetch: (u) => fetch(u) });
  const lolalytics = createLolalyticsClient({ fetch: (u, init) => fetch(u, init) });
  // Meta tab: Lolalytics' public lane lists (readable straight from the client, no bridge).
  const metaFeed = async (lane, tier) => {
    const m = String(await lcu.get('/lol-patch/v1/game-version') || '').match(/^(\d+)\.(\d+)/);
    if (!m) throw new Error('no game version');
    const q = new URLSearchParams({ ep: 'list', v: '1', patch: `${m[1]}.${m[2]}`, lane, tier: tier || 'diamond_plus', queue: 'ranked', region: 'all' });
    const res = await fetch(`https://a1.lolalytics.com/mega/?${q.toString()}`);
    if (!res.ok) throw new Error(`Lolalytics answered ${res.status}`);
    return res.json();
  };
  const source = createBuildSource({ lolalytics, opgg, feed: metaFeed, prefer: () => settings().dataSource, log: (...a) => Utils.Debug.log('[Builds]', ...a) });
  const favorites = createFavorites({
    lcu,
    store: { get: (k) => S.get(k, undefined), set: (k, v) => S.set(k, v) },
    log: (...a) => Utils.Debug.log('[Builds]', ...a),
  });
  controller = createBuildsController({
    lcu,
    opgg,
    source,
    settings,
    myPages,
    champions: () => assets.champions,
    bootIds: assets.boots,
    toast,
    log: (...a) => Utils.Debug.log('[Builds]', ...a),
    perkName: (id) => assets.perkNames.get(id) || '',
    laneOverrides: () => (draft ? draft.laneOverrides() : new Map()),
    hubPage: { get: () => S.get('hubPageId', null), set: (id) => S.set('hubPageId', id) },
  });
  unmountPanel = mountPanel(controller, {
    t,
    icons: { perk: (id) => assets.perks.get(id) || null, spell: (id) => assets.spells.get(id) || null },
    championName: (id) => (assets.champions.get(id) || {}).name || `#${id}`,
    position: { get: () => S.get('panelPos', null), set: (p) => S.set('panelPos', p) },
  });

  // Lane shares per champion (op.gg tier list) for guessing enemy lanes.
  let laneRates = null;
  const rates = async () => {
    if (laneRates) return laneRates;
    const { data: rows } = await opgg.tierList({ tier: settings().tier });
    laneRates = new Map((rows || []).map((r) => [r.championId, Object.fromEntries((r.lanes || []).map((l) => [opggPosition(l.lane), l.roleRate ?? 0]))]));
    return laneRates;
  };
  draft = createDraftHelper({
    champInfo: (id) => lcu.get(`/lol-game-data/assets/v1/champions/${id}.json`),
    fetch: (u) => fetch(u),
    lcu,
    champions: () => assets.champions,
    rates,
    settings,
    favorites,
    fallbackLane: () => (controller ? controller.status().position : null),
    onOverrides: () => { if (controller) controller.recheckOpponent(); },
    log: (...a) => Utils.Debug.log('[Builds]', ...a),
  });
  unmountSidebar = mountSidebar({ controller, opgg, source, draft, settings, setSetting: (k, v) => { S.set(k, v); feedDraft(lastDraftSession); }, assets, favorites, toast, t });
  loaded = true;
  applyFeatures();

  feedDraft = (s) => {
    lastDraftSession = s;
    // Counters and duos are Summoner's Rift data; no draft help in ARAM and other modes.
    const sr = currentFlow && currentFlow.mapId === 11;
    if (draft && settings().enabled) draft.onSession(s && sr ? s : null).catch((e) => Utils.Debug.log('[Builds] draft failed', e));
  };
  unsubs.push(Utils.LCU.observe('/lol-gameflow/v1/session', (e) => { currentFlow = flowOf(e.data); controller.onGameflow(currentFlow); }));
  unsubs.push(Utils.LCU.observe('/lol-champ-select/v1/session', (e) => { const s = e.eventType === 'Delete' ? null : e.data; controller.onSession(s); feedDraft(s); }));
  // The session's Delete event is not always seen; leaving champ select always ends it.
  unsubs.push(Utils.LCU.observe('/lol-gameflow/v1/gameflow-phase', (e) => { if (e.data !== 'ChampSelect') { controller.onSession(null); feedDraft(null); } }));

  try {
    currentFlow = flowOf(await Utils.LCU.get('/lol-gameflow/v1/session'));
    controller.onGameflow(currentFlow);
    if ((await Utils.LCU.get('/lol-gameflow/v1/gameflow-phase')) === 'ChampSelect') {
      const s = await Utils.LCU.get('/lol-champ-select/v1/session');
      controller.onSession(s);
      feedDraft(s);
    }
  } catch (_) { /* not in a game */ }
}

export function unload() {
  for (const u of unsubs) { try { u && u(); } catch (_) { /* ignore */ } }
  unsubs = [];
  loaded = false;
  if (unmountPanel) unmountPanel();
  unmountPanel = null;
  if (unmountSidebar) unmountSidebar();
  unmountSidebar = null;
  if (stopPostgame) stopPostgame();
  stopPostgame = null;
  if (controller) controller.onSession(null);
  controller = null;
  draft = null;
  feedDraft = () => {};
  lastDraftSession = null;
  removeStyles();
}
