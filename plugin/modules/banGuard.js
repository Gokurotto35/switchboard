/**
 * @name Switchboard-BanBlocker
 * @version 1.0.0
 * @author Gokurotto35 and Claude
 * @description Stops teammates from banning a champion: when a blocked teammate hovers a ban,
 * you hold (hover) that champion so the ban can't land on it, and get your own hover back after.
 */
import Utils, { t } from './generalUtils.js';
import { allies, myPickAction, banThreats, chooseThreat } from './banGuardLogic.js';

const M = 'banGuard';
const DEFAULTS = { enabled: false, blockAll: false, restoreHover: true, warnUnblockable: true };
const CONFIRM_MS = 220;
const MAX_REPEATS = 4;
const REFUSED_MS = 1500;
const POLL_MS = 1000;
const LANE = { top: 'Top', jungle: 'Jungle', middle: 'Mid', bottom: 'Bot', utility: 'Support' };

const opt = (k) => { const v = Utils.Store.get(M, k); return v === undefined ? DEFAULTS[k] : v; };
const setOpt = (k, v) => Utils.Store.set(M, k, v);

let unsub = null;
let poll = null;
let names = null;
let s = fresh();

function fresh() {
    return { key: null, blocked: new Set(), userIntent: 0, ownsIntent: false, lastSent: 0, sends: new Map(), refused: new Map(), since: new Map(), pickable: null, holding: null, warning: '', session: null };
}

const keyOf = (session) => String((session && session.gameId) || ((session && session.myTeam) || []).map((p) => p.cellId).join(','));
const champName = (id) => (names && names.get(id)) || `#${id}`;

async function loadNames() {
    if (names) return;
    try {
        const list = await Utils.LCU.get('/lol-game-data/assets/v1/champion-summary.json');
        names = new Map((list || []).map((c) => [c.id, c.name]));
    } catch (_) { names = new Map(); }
}

async function send(actionId, championId) {
    const k = `${actionId}:${championId}`;
    const log = s.sends.get(k) || { at: 0, n: 0 };
    if (Date.now() - log.at < CONFIRM_MS || log.n >= MAX_REPEATS) return;
    s.sends.set(k, { at: Date.now(), n: log.n + 1 });
    try {
        await Utils.LCU.patch(`/lol-champ-select/v1/session/actions/${actionId}`, { championId });
        s.lastSent = championId;
    } catch (err) {
        s.refused.set(championId, Date.now() + REFUSED_MS);
        Utils.Debug.warn('[Switchboard-BanBlocker] hover refused:', championId, err && err.message);
    }
    setTimeout(reevaluate, CONFIRM_MS);
}

async function reevaluate() {
    try { const session = await Utils.LCU.get('/lol-champ-select/v1/session'); await onSession(session); } catch (_) { /* champ select over */ }
}

async function onSession(session) {
    if (!opt('enabled') || !session) return;
    const k = keyOf(session);
    if (k !== s.key) {
        s = fresh();
        s.key = k;
        s.pickable = new Set(await Utils.LCU.get('/lol-champ-select/v1/pickable-champion-ids').catch(() => []) || []);
        if (!s.pickable.size) s.pickable = null;
        loadNames().then(render);
    }
    s.session = session;
    const now = Date.now();
    const blocked = opt('blockAll') ? 'all' : s.blocked;
    const threats = banThreats(session, blocked);
    for (const th of threats) { const sk = `${th.actionId}:${th.championId}`; if (!s.since.has(sk)) s.since.set(sk, now); }
    const pick = myPickAction(session);
    s.warning = '';
    s.holding = null;
    if (pick && !pick.isInProgress) {
        const allyChampions = new Set(allies(session).flatMap((p) => [p.championId, p.championPickIntent]).filter((id) => id > 0));
        const th = chooseThreat(threats, { allyChampions, pickable: s.pickable, refused: s.refused, now, mine: pick.championId, since: s.since });
        if (th) {
            if (!s.ownsIntent) { s.userIntent = pick.championId; s.ownsIntent = true; }
            s.holding = th;
            if (pick.championId !== th.championId) await send(pick.id, th.championId);
        } else {
            if (threats.length && opt('warnUnblockable')) s.warning = `${t("Can't block")} ${threats.map((x) => champName(x.championId)).join(', ')}: ${t('taken by an ally or not pickable for you')}`;
            if (s.ownsIntent && !threats.length) {
                s.ownsIntent = false;
                if (opt('restoreHover') && pick.championId === s.lastSent && s.userIntent !== pick.championId) await send(pick.id, s.userIntent);
            }
        }
    }
    const banPhase = (session.actions || []).flat().some((a) => a.type === 'ban' && !a.completed);
    setPolling(banPhase && (opt('blockAll') || s.blocked.size > 0));
    render();
}

function setPolling(on) {
    if (on && !poll) poll = setInterval(reevaluate, POLL_MS);
    if (!on && poll) { clearInterval(poll); poll = null; }
}

function render() {
    let bar = document.getElementById('ah-banguard');
    const session = s.session;
    const banPhase = session && (session.actions || []).flat().some((a) => a.type === 'ban' && !a.completed);
    if (!opt('enabled') || !banPhase) { if (bar) bar.remove(); return; }
    if (!bar) {
        bar = document.createElement('div');
        bar.id = 'ah-banguard';
        document.body.appendChild(bar);
    }
    if (!document.getElementById('ah-banguard-style')) {
        const st = document.createElement('style');
        st.id = 'ah-banguard-style';
        st.textContent = `
          #ah-banguard { position: fixed; top: 92px; left: 50%; transform: translateX(-50%); z-index: 2147483000; zoom: var(--ah-scale, 1);
            display: flex; flex-direction: column; gap: 6px; padding: 8px 10px; color: #f0e6d2; font: 12px var(--font-body), sans-serif;
            background: rgba(var(--ah-bg-rgb, 1, 10, 19), 0.92); border: 1px solid rgba(var(--ah-accent-rgb, 200, 170, 110), 0.4); box-shadow: 0 6px 20px rgba(0, 0, 0, 0.55); }
          #ah-banguard .head { display: flex; align-items: center; gap: 8px; }
          #ah-banguard .title { white-space: nowrap; font: 700 12px "Beaufort for LOL", serif; letter-spacing: 0.08em; color: var(--ah-accent-hi, #f0e6d2); }
          #ah-banguard .chips { display: flex; gap: 5px; }
          #ah-banguard button { display: flex; align-items: center; gap: 5px; white-space: nowrap; padding: 3px 7px; cursor: pointer; font: 11px var(--font-body), sans-serif;
            color: #a09b8c; background: rgba(255, 255, 255, 0.04); border: 1px solid rgba(255, 255, 255, 0.1); }
          #ah-banguard button.on { color: #f0e6d2; border-color: #e84057; background: rgba(232, 64, 87, 0.18); }
          #ah-banguard button img { width: 18px; height: 18px; }
          #ah-banguard .status { color: #0acbe6; } #ah-banguard .warn { color: #e8b339; } #ah-banguard .dim { color: #a09b8c; }`;
        document.head.appendChild(st);
    }
    bar.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'head';
    const title = document.createElement('span');
    title.className = 'title';
    title.textContent = t('Ban Blocker');
    head.appendChild(title);
    if (opt('blockAll')) {
        const d = document.createElement('span');
        d.className = 'dim';
        d.textContent = t("Blocking every teammate's bans");
        head.appendChild(d);
    } else {
        const chips = document.createElement('div');
        chips.className = 'chips';
        for (const p of allies(session)) {
            const b = document.createElement('button');
            b.type = 'button';
            const on = s.blocked.has(p.cellId);
            b.className = on ? 'on' : '';
            const champ = p.championId || p.championPickIntent;
            if (champ > 0) { const im = document.createElement('img'); im.src = `/lol-game-data/assets/v1/champion-icons/${champ}.png`; im.alt = ''; b.appendChild(im); }
            const lbl = document.createElement('span');
            lbl.textContent = `${t(LANE[p.assignedPosition] || 'Ally')} · ${on ? t('Blocked') : t('Block')}`;
            b.appendChild(lbl);
            b.title = on ? t('Stop blocking this teammate') : t("Hold whatever this teammate hovers to ban, so the ban can't land");
            b.onclick = () => { if (on) s.blocked.delete(p.cellId); else s.blocked.add(p.cellId); reevaluate(); render(); };
            chips.appendChild(b);
        }
        head.appendChild(chips);
    }
    bar.appendChild(head);
    if (s.holding) {
        const st = document.createElement('div');
        st.className = 'status';
        st.textContent = `${t('Holding')} ${champName(s.holding.championId)} ${t('so it cannot be banned')}`;
        bar.appendChild(st);
    }
    if (s.warning) {
        const w = document.createElement('div');
        w.className = 'warn';
        w.textContent = s.warning;
        bar.appendChild(w);
    }
}

function start() {
    stop();
    unsub = Utils.LCU.observe('/lol-champ-select/v1/session', (e) => {
        if (!e || e.eventType === 'Delete') { s = fresh(); setPolling(false); render(); return; }
        onSession(e.data).catch((err) => Utils.Debug.warn('[Switchboard-BanBlocker] update failed:', err));
    });
    reevaluate();
}

function stop() {
    try { unsub && unsub(); } catch (_) { /* gone */ }
    unsub = null;
    setPolling(false);
    document.getElementById('ah-banguard')?.remove();
}

export function init() {
    if (!window.Switchboard || !window.Switchboard.registerModule) return;
    const sub = (key, label) => ({ type: 'toggle', id: `bg:${key}`, label, value: opt(key), onChange: (v) => { setOpt(key, v); reevaluate(); render(); } });
    window.Switchboard.registerModule({
        id: M,
        name: t('Ban Blocker'),
        description: t("In the ban phase, a bar lets you block teammates. When a blocked teammate hovers a ban, you hold that champion so the ban can't land on it. Your own hover comes back after."),
        settings: [
            { type: 'toggle', id: 'bg:enabled', primary: true, label: t('Enable Ban Blocker'), value: opt('enabled'), onChange: (v) => { setOpt('enabled', v); if (v) start(); else stop(); } },
            sub('blockAll', t('Block every teammate (no need to mark them)')),
            sub('restoreHover', t('Give my hover back after the threat passes')),
            sub('warnUnblockable', t("Warn when a ban can't be blocked")),
        ],
    });
}

export function load() { if (opt('enabled')) start(); }
export function unload() { stop(); }
