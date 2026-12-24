/**
 * @name Switchboard-AutoClaimer
 * @version 1.0.0
 * @author Gokurotto35 and Claude
 * @description Claims free rewards as they become claimable; optionally forges keys, opens
 * chests and mystery loot, and buys 1 Blue Essence shop items. Never disenchants, never
 * spends RP, never makes a real reward choice for you.
 */
import Utils, { t } from './generalUtils.js';
import { eventClaims, grantClaims, lootPlans, shopPlan, addLog } from './claimerLogic.js';

const M = 'autoClaimer';
const DEFAULTS = { enabled: false, forgeKeys: true, openChests: true, openMystery: true, buy1Be: true };
const CLAIM_COOLDOWN_MS = 5 * 60 * 1000;
const SHOP_COOLDOWN_MS = 30 * 60 * 1000;
const SHOP_EVERY_MS = 30 * 60 * 1000;
const DEBOUNCE_MS = 1500;
const BUSY_PHASES = new Set(['ChampSelect', 'GameStart', 'InProgress', 'Reconnect', 'ReadyCheck']);
const WATCH = ['/lol-loot/v1/player-loot', '/lol-rewards/v1/grants', '/lol-event-hub/v1/events'];

const opt = (k) => { const v = Utils.Store.get(M, k); return v === undefined ? DEFAULTS[k] : v; };
const setOpt = (k, v) => Utils.Store.set(M, k, v);

let unsubs = [];
let timer = null;
let shopTimer = null;
let running = false;
let again = false;
let lastShop = 0;
const lastTried = new Map(); // action key → time
const toldChoice = new Set();

function cooled(key, ms) {
    const at = lastTried.get(key) || 0;
    if (Date.now() - at < ms) return false;
    lastTried.set(key, Date.now());
    return true;
}

async function send(a) {
    if (a.method === 'POST') return Utils.LCU.post(a.path, a.body);
    if (a.method === 'PUT') return Utils.LCU.put(a.path, a.body);
    throw new Error('unsupported ' + a.method);
}

async function phase() {
    try { return await Utils.LCU.get('/lol-gameflow/v1/gameflow-phase'); } catch (_) { return 'None'; }
}

async function lootWork() {
    const loot = await Utils.LCU.get('/lol-loot/v1/player-loot').catch(() => []);
    const wanted = (loot || []).filter((l) => l.count > 0 && !/^CURRENCY_/.test(l.lootId || ''));
    const recipes = {};
    for (const l of wanted.slice(0, 40)) {
        recipes[l.lootId] = await Utils.LCU.get(`/lol-loot/v1/recipes/initial-item/${encodeURIComponent(l.lootId)}`).catch(() => []);
    }
    return lootPlans(loot, recipes, { forgeKeys: opt('forgeKeys'), openChests: opt('openChests'), openMystery: opt('openMystery') });
}

async function shopWork() {
    if (!opt('buy1Be') || Date.now() - lastShop < SHOP_EVERY_MS) return [];
    lastShop = Date.now();
    const catalog = await Utils.LCU.get('/lol-store/v1/catalog').catch(() => []);
    const candidates = shopPlan(catalog);
    if (!candidates.length) return [];
    const owned = new Set();
    for (const type of new Set(candidates.map((c) => c.body.items[0].itemKey.inventoryType))) {
        const inv = await Utils.LCU.get(`/lol-inventory/v2/inventory/${type}`).catch(() => null);
        if (!Array.isArray(inv)) return []; // ownership unknown: buy nothing
        for (const i of inv) if (i.owned !== false) owned.add(`${type}:${i.itemId}`);
    }
    return shopPlan(catalog, owned);
}

async function sweep() {
    if (!opt('enabled')) return;
    if (running) { again = true; return; }
    if (BUSY_PHASES.has(await phase())) return;
    running = true;
    const done = { rewards: 0, keys: 0, chests: 0, items: 0, bought: 0 };
    try {
        const events = await Utils.LCU.get('/lol-event-hub/v1/events').catch(() => []);
        const grants = await Utils.LCU.get('/lol-rewards/v1/grants').catch(() => []);
        const { claims, needsChoice } = grantClaims(grants);
        const fresh = needsChoice.filter((id) => !toldChoice.has(id));
        if (fresh.length) {
            fresh.forEach((id) => toldChoice.add(id));
            try { Utils.Toast.info(t('A reward is waiting for you to choose it. Open your rewards to pick.')); } catch (_) { /* no toast */ }
        }
        const work = [
            ...eventClaims(events).map((a) => ({ ...a, kind: 'rewards', ms: CLAIM_COOLDOWN_MS })),
            ...claims.map((a) => ({ ...a, kind: 'rewards', ms: CLAIM_COOLDOWN_MS })),
            ...(await lootWork()).map((a) => ({ ...a, kind: a.label === 'MATERIAL_key_fragment_forge' ? 'keys' : (/CHEST/i.test(a.label) ? 'chests' : 'items'), ms: CLAIM_COOLDOWN_MS })),
            ...(await shopWork()).map((a) => ({ ...a, kind: 'bought', ms: SHOP_COOLDOWN_MS })),
        ];
        for (const a of work) {
            if (!cooled(a.path + JSON.stringify(a.body || ''), a.ms)) continue;
            try {
                await send(a);
                done[a.kind] += a.repeat || 1;
                Utils.Debug.log('[Switchboard-AutoClaimer] done:', a.label);
            } catch (err) {
                Utils.Debug.warn('[Switchboard-AutoClaimer] refused:', a.label, err && err.message);
            }
        }
    } finally {
        running = false;
    }
    const parts = [];
    if (done.rewards) parts.push(`${t('claimed')} ${done.rewards} ${t(done.rewards === 1 ? 'reward' : 'rewards')}`);
    if (done.keys) parts.push(`${t('forged')} ${done.keys} ${t(done.keys === 1 ? 'key' : 'keys')}`);
    if (done.chests) parts.push(`${t('opened')} ${done.chests} ${t(done.chests === 1 ? 'chest' : 'chests')}`);
    if (done.items) parts.push(`${t('opened')} ${done.items} ${t(done.items === 1 ? 'item' : 'items')}`);
    if (done.bought) parts.push(`${t('bought')} ${done.bought} ${t(done.bought === 1 ? 'item' : 'items')} ${t('for 1 BE')}`);
    if (parts.length) {
        const msg = parts.join(' · ');
        Utils.Store.set(M, 'log', addLog(Utils.Store.get(M, 'log'), msg));
        try { Utils.Toast.success(msg.charAt(0).toUpperCase() + msg.slice(1)); } catch (_) { /* no toast */ }
    }
    if (again) { again = false; schedule(); }
}

function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => { sweep().catch((e) => Utils.Debug.warn('[Switchboard-AutoClaimer] sweep failed:', e)); }, DEBOUNCE_MS);
}

function start() {
    stop();
    for (const uri of WATCH) unsubs.push(Utils.LCU.observe(uri, schedule));
    unsubs.push(Utils.LCU.observe('/lol-gameflow/v1/gameflow-phase', (e) => { if (e && (e.data === 'None' || e.data === 'Lobby' || e.data === 'EndOfGame')) schedule(); }));
    shopTimer = setInterval(schedule, SHOP_EVERY_MS);
    setTimeout(schedule, 5000);
}

function stop() {
    for (const u of unsubs) { try { u && u(); } catch (_) { /* gone */ } }
    unsubs = [];
    clearTimeout(timer);
    clearInterval(shopTimer);
    shopTimer = null;
}

function renderLog(row) {
    const log = Utils.Store.get(M, 'log') || [];
    const box = document.createElement('div');
    box.style.cssText = 'font-size:12px;color:#a09b8c;line-height:1.6;';
    const h = document.createElement('div');
    h.style.cssText = 'color:var(--ah-accent-hi,#f0e6d2);font-weight:700;margin-bottom:4px;';
    h.textContent = t('Recent activity');
    box.appendChild(h);
    if (!log.length) box.appendChild(document.createTextNode(t('Nothing claimed yet.')));
    for (const e of log.slice(0, 10)) {
        const line = document.createElement('div');
        const when = new Date(e.at);
        line.textContent = `${when.toLocaleDateString()} ${when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · ${e.text}`;
        box.appendChild(line);
    }
    row.appendChild(box);
}

export function init() {
    if (!window.Switchboard || !window.Switchboard.registerModule) return;
    const sub = (key, label) => ({ type: 'toggle', id: `ac:${key}`, label, value: opt(key), onChange: (v) => { setOpt(key, v); if (key === 'buy1Be' && v) lastShop = 0; schedule(); } });
    window.Switchboard.registerModule({
        id: M,
        name: t('Auto Claimer'),
        description: t('Claims free rewards as soon as they are ready: event tracks, and rewards with only one possible pick. Rewards with a real choice are left for you. Never disenchants and never spends RP.'),
        settings: [
            { type: 'toggle', id: 'ac:enabled', primary: true, label: t('Enable Auto Claimer'), value: opt('enabled'), onChange: (v) => { setOpt('enabled', v); if (v) { lastShop = 0; start(); } else stop(); } },
            sub('forgeKeys', t('Forge key fragments into keys')),
            sub('openChests', t('Open chests (uses keys)')),
            sub('openMystery', t('Open mystery loot')),
            sub('buy1Be', t('Buy shop items that cost 1 Blue Essence (never RP)')),
            { type: 'custom', render: (row) => renderLog(row) },
        ],
    });
}

export function load() {
    if (opt('enabled')) start();
}

export function unload() {
    stop();
}
