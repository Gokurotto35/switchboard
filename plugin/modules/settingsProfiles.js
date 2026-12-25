/**
 * @name Switchboard-SettingsProfiles
 * @version 1.0.0
 * @author Gokurotto35 and Claude
 * @description Switches game settings (audio, interface, keybinds) by queue type and champion
 *              before each game, then puts your own settings back after it.
 *
 * How it works
 *  - A profile is a saved copy of some of your settings: Audio, Interface & game, Keybinds.
 *  - Rules pick a profile for Ranked, Normal (Summoner's Rift) and Fun modes (everything else),
 *    and a champion override (e.g. Yasuo -> "Yasuo binds") is applied on top.
 *  - It applies near the end of champ select (and again at game start as a fallback), through the
 *    client's own settings requests, so the client writes PersistedSettings.json itself.
 *  - Before the first change it keeps a backup of exactly what it is about to change, and restores
 *    that backup after the game (also after a dodge, or on the next client start if it was closed).
 */
import Utils, { t } from './generalUtils.js';
import { clone, pick, deepMerge, fromPersisted, isEmpty, subsetLike, countMismatches, categoryOf, championNames } from './settingsProfilesLogic.js';

const M = 'settingsProfiles';
const GAME_URL = '/lol-game-settings/v1/game-settings';
const INPUT_URL = '/lol-game-settings/v1/input-settings';

const GROUPS = [
    { id: 'audio', label: 'Audio' },
    { id: 'game', label: 'Interface & game' },
    { id: 'keys', label: 'Keybinds' }
];
const CATEGORIES = [
    { id: 'ranked', label: 'Ranked (Solo/Duo, Flex)' },
    { id: 'normal', label: "Normal Summoner's Rift (Draft, Blind, Swiftplay)" },
    { id: 'fun', label: 'Fun modes (ARAM, Arena, Mayhem, URF, others)' }
];
const RESTORE_PHASES = new Set(['WaitingForStats', 'PreEndOfGame', 'EndOfGame', 'Lobby', 'None', 'Matchmaking', 'ReadyCheck']);
const BUSY_PHASES = new Set(['ChampSelect', 'GameStart', 'InProgress', 'Reconnect']);

// ---------- storage ----------
const S = {
    get: (k, d) => { const v = Utils.Store.get(M, k); return v === undefined ? d : v; },
    set: (k, v) => Utils.Store.set(M, k, v)
};
const profiles = () => S.get('profiles', {});
const rules = () => S.get('rules', { ranked: '', normal: '', fun: '' });
const champRules = () => S.get('champs', {}); // { championId: profileName }

// ---------- reading ----------
async function readAll() {
    const [game, input] = await Promise.all([Utils.LCU.get(GAME_URL), Utils.LCU.get(INPUT_URL)]);
    return { game: game || {}, input: input || {} };
}

// ---------- writing ----------
async function writeSettings(data) {
    if (Object.keys(data.game || {}).length) await Utils.LCU.patch(GAME_URL, data.game);
    if (Object.keys(data.input || {}).length) await Utils.LCU.patch(INPUT_URL, data.input);
    const now = await readAll();
    return countMismatches(data.game, now.game) + countMismatches(data.input, now.input);
}

function toast(msg, ok = true) {
    try { ok ? Utils.Toast.success(msg) : Utils.Toast.error(msg); } catch (_) { /* no toast */ }
    Utils.Debug.log(`[SettingsProfiles] ${msg}`);
}

// ---------- match logic ----------
let champNames = {}; // id -> name
let match = { applied: false, champId: 0, appliedChamp: -1, category: '' };
let lastPhase = '';

async function applyForMatch(reason) {
    if (!S.get('enabled', false)) return;
    if (match.applied && match.appliedChamp === match.champId) return;

    let queue = null;
    try { queue = (await Utils.LCU.get('/lol-gameflow/v1/session'))?.gameData?.queue || null; } catch (_) { /* ignore */ }
    const cat = categoryOf(queue);
    const all = profiles();
    const layerNames = [rules()[cat], champRules()[match.champId]].filter(n => n && all[n]);
    match.applied = true;
    match.appliedChamp = match.champId;
    match.category = cat;
    if (!layerNames.length) return;

    const merged = { game: {}, input: {} };
    for (const n of layerNames) {
        deepMerge(merged.game, all[n].data.game);
        deepMerge(merged.input, all[n].data.input);
    }
    if (isEmpty(merged)) return;

    try {
        const current = await readAll();
        const pending = S.get('backup', null);
        // Keep the first backup of the match; widen it if a later layer (champion swap) changes more.
        const backup = pending ? clone(pending.data) : { game: {}, input: {} };
        deepMerge(backup.game, subsetLike(current.game, merged.game));
        deepMerge(backup.input, subsetLike(current.input, merged.input));
        if (pending) deepMerge(backup, pending.data); // pre-match values always win
        S.set('backup', { data: backup, takenAt: Date.now() });

        const bad = await writeSettings(merged);
        const champName = champNames[match.champId] || '';
        const champ = champName && !layerNames.includes(champName) ? ` · ${champName}` : '';
        toast(bad
            ? t('Settings applied with {{n}} values not taken', { n: bad })
            : `${t('Settings')}: ${layerNames.join(' + ')}${champ}`, !bad);
        Utils.Debug.log(`[SettingsProfiles] applied (${reason}) category=${cat}`);
    } catch (e) {
        toast(t('Could not apply settings profile') + `: ${e.message || e}`, false);
    }
}

let restoring = null; // a game ends in several steps within a second, and the client needs longer to take the settings
function restoreBackup(reason) {
    if (!restoring) restoring = putBack(reason).finally(() => { restoring = null; });
    return restoring;
}

async function putBack(reason) {
    const pending = S.get('backup', null);
    if (!pending || !S.get('restoreAfter', true)) { if (pending && !S.get('restoreAfter', true)) S.set('backup', null); return; }
    try {
        const bad = await writeSettings(pending.data);
        S.set('backup', null);
        toast(bad ? t('Settings restored with {{n}} values not taken', { n: bad }) : t('Your settings were restored'), !bad);
        Utils.Debug.log(`[SettingsProfiles] restored (${reason})`);
    } catch (e) {
        toast(t('Could not restore your settings') + `: ${e.message || e}`, false);
    }
}

function onPhase(phase) {
    const prev = lastPhase;
    lastPhase = phase;
    if (phase === 'ChampSelect' && prev !== 'ChampSelect') {
        match = { applied: false, champId: 0, appliedChamp: -1, category: '' };
    } else if (phase === 'GameStart') {
        applyForMatch('game start');
    } else if (RESTORE_PHASES.has(phase) && S.get('backup', null)) {
        restoreBackup(phase);
    }
}

function onChampSelect(session) {
    if (!session) return;
    const me = (session.myTeam || []).find(p => p.cellId === session.localPlayerCellId);
    if (me && me.championId) match.champId = me.championId;
    if (session.timer && session.timer.phase === 'FINALIZATION' && match.champId) {
        applyForMatch('finalization');
    }
}

// ---------- UI ----------
const C = { green: '#3fd17a', gold: '#c8aa6e', text: '#f0e6d2', muted: '#a09b8c', line: '#3e2e13', bg: '#0a0a0c', blue: '#0acbe6', red: '#e84057' };
const css = {
    h: `color:${C.gold};font-weight:bold;font-size:13px;margin:18px 0 4px;letter-spacing:.5px`,
    sub: `color:${C.muted};font-size:11px;margin-bottom:8px;line-height:1.45`,
    card: `border:1px solid ${C.line};padding:10px 12px;margin:6px 0;background:${C.bg}`,
    btn: `background:#1e2328;color:#cdbe91;border:1px solid ${C.gold};padding:4px 10px;cursor:pointer;font-size:12px;margin-left:6px`,
    btnMain: `background:${C.gold};color:#010a13;border:1px solid ${C.gold};padding:5px 14px;cursor:pointer;font-size:12px;font-weight:bold`,
    input: `background:#111;color:${C.text};border:1px solid ${C.line};padding:5px 8px;font-size:13px;outline:none`,
    muted: `color:${C.muted};font-size:11px`
};
const GROUP_INFO = {
    audio: { label: 'Audio', hint: 'volumes and mutes' },
    game: { label: 'Interface & game', hint: 'HUD, camera, floating text and other game options' },
    keys: { label: 'Keybinds', hint: 'hotkeys and quick cast. Best for champion profiles' }
};
const CAT_INFO = {
    ranked: { label: 'Ranked', hint: 'Solo/Duo and Flex' },
    normal: { label: 'Normal', hint: "Draft, Blind and Swiftplay on Summoner's Rift" },
    fun: { label: 'Fun modes', hint: 'ARAM, Arena, Mayhem, URF, Practice Tool and the rest' }
};

function el(tag, style, text) {
    const e = document.createElement(tag);
    if (style) e.style.cssText = style;
    if (text != null) e.textContent = text;
    e.addEventListener('click', ev => ev.stopPropagation());
    if (tag === 'input' || tag === 'textarea') e.addEventListener('keydown', ev => ev.stopPropagation());
    return e;
}

function button(label, onClick, style = css.btn) {
    const b = el('button', style, label);
    b.addEventListener('click', async () => { b.disabled = true; try { await onClick(b); } finally { b.disabled = false; } });
    return b;
}

// Delete etc.: first click arms, second click within 3 s confirms.
function confirmButton(label, onConfirm) {
    let armed = 0;
    return button(label, async b => {
        if (Date.now() - armed < 3000) { armed = 0; await onConfirm(); return; }
        armed = Date.now(); b.textContent = t('Sure?'); b.style.borderColor = C.red; b.style.color = C.red;
        setTimeout(() => { if (b.isConnected) { b.textContent = label; b.style.borderColor = C.gold; b.style.color = '#cdbe91'; } }, 3000);
    });
}

function chip(label, on) {
    return el('span', `display:inline-block;margin:2px 4px 2px 0;padding:1px 7px;border-radius:9px;font-size:10px;` +
        `border:1px solid ${on ? C.gold : C.line};color:${on ? C.gold : '#5b5a56'}`, label);
}

function chipToggle(groupId, checked, onChange) {
    const g = GROUP_INFO[groupId];
    const wrap = el('label', `display:flex;gap:8px;align-items:flex-start;cursor:pointer;margin:4px 0`);
    const cb = el('input'); cb.type = 'checkbox'; cb.checked = checked; cb.style.marginTop = '2px';
    cb.addEventListener('change', () => onChange(cb.checked));
    const txt = el('div');
    txt.appendChild(el('div', `color:${C.text};font-size:12px`, t(g.label)));
    txt.appendChild(el('div', css.muted, t(g.hint)));
    wrap.appendChild(cb); wrap.appendChild(txt);
    return wrap;
}

const pct = v => `${Math.round((Number(v) || 0) * 100)}%`;
function summary(p) {
    const parts = [];
    const vol = p.data.game.Volume;
    if (vol) {
        const one = (name, key, mute) => vol[key] === undefined ? null : `${name} ${vol[mute] ? t('off') : pct(vol[key])}`;
        parts.push([one(t('Master'), 'MasterVolume', 'MasterMute'), one(t('Music'), 'MusicVolume', 'MusicMute'), one(t('Effects'), 'SfxVolume', 'SfxMute')].filter(Boolean).join(' · '));
    }
    const count = obj => Object.values(obj || {}).reduce((n, s) => n + (s && typeof s === 'object' ? Object.keys(s).length : 0), 0);
    const nGame = count(Object.fromEntries(Object.entries(p.data.game).filter(([k]) => k !== 'Volume')));
    if (nGame) parts.push(t('{{n}} interface & game options', { n: nGame }));
    const nKeys = count(p.data.input);
    if (nKeys) parts.push(t('{{n}} keybind settings', { n: nKeys }));
    return parts.join('  |  ');
}

function usedBy(name) {
    const out = [];
    const r = rules();
    for (const c of Object.keys(CAT_INFO)) if (r[c] === name) out.push(t(CAT_INFO[c].label));
    for (const [id, pn] of Object.entries(champRules())) if (pn === name) out.push(champNames[id] || '#' + id);
    return out;
}

let addMode = 'current'; // 'current' | 'file'
let addGroups = { audio: true, game: false, keys: false };

function render(container) {
    container.innerHTML = '';
    container.style.flexDirection = 'column';
    container.style.alignItems = 'stretch';
    const rerender = () => render(container);
    const all = profiles();
    const names = Object.keys(all).sort((a, b) => a.localeCompare(b));

    // ----- status -----
    const pending = S.get('backup', null);
    const undo = S.get('undo', null);
    if (pending || undo) {
        const st = el('div', css.card + `;border-color:${C.gold};display:flex;align-items:center;justify-content:space-between`);
        st.appendChild(el('span', `color:${C.text};font-size:12px`, pending
            ? t('Your settings are changed for the current game. They come back automatically after it.')
            : t('"{{n}}" is applied. Your previous settings are saved.', { n: undo.name })));
        st.appendChild(pending
            ? button(t('Restore now'), async () => { await restoreBackup('manual'); rerender(); })
            : button(t('Undo'), async () => {
                const bad = await writeSettings(undo.data); S.set('undo', null);
                toast(bad ? t('Undone with {{n}} values not taken', { n: bad }) : t('Back to your previous settings'), !bad); rerender();
            }));
        container.appendChild(st);
    }

    // ----- 1. profiles -----
    container.appendChild(el('div', css.h, t('1 · YOUR PROFILES')));
    container.appendChild(el('div', css.sub, t('A profile is a saved copy of some of your settings. It only changes the parts it holds.')));
    if (!names.length) {
        container.appendChild(el('div', css.card + `;color:${C.muted};font-size:12px;line-height:1.6`,
            t('No profiles yet. Quick start: set your sound the way you want it for ranked in the normal Settings screen, then save it below as "Ranked" with only Audio ticked.')));
    }
    for (const n of names) {
        const p = all[n];
        const card = el('div', css.card);
        card.dataset.spCard = n;
        const top = el('div', 'display:flex;align-items:center;justify-content:space-between');
        const left = el('div');
        left.appendChild(el('span', `color:${C.text};font-size:14px;font-weight:bold;margin-right:8px`, n));
        const active = el('span', `display:none;color:${C.green};font-size:11px;font-weight:bold;margin-right:8px`, '● ' + t('Active'));
        active.dataset.spActive = n;
        left.appendChild(active);
        for (const g of GROUPS) left.appendChild(chip(t(GROUP_INFO[g.id].label), p.groups.includes(g.id)));
        const acts = el('div', 'white-space:nowrap');
        acts.appendChild(button(t('Apply'), async () => {
            const cur = await readAll();
            S.set('undo', { name: n, data: { game: subsetLike(cur.game, p.data.game), input: subsetLike(cur.input, p.data.input) } });
            const bad = await writeSettings(profiles()[n].data);
            toast(bad ? t('Applied with {{n}} values not taken', { n: bad }) : t('"{{n}}" applied. Use Undo to go back.', { n }), !bad);
            rerender();
        }));
        acts.appendChild(confirmButton(t('Re-save'), async () => {
            const cur = await readAll();
            const next = profiles();
            next[n] = { groups: p.groups, data: pick(cur, p.groups), savedAt: Date.now() };
            S.set('profiles', next); toast(t('"{{n}}" now holds your current settings', { n })); rerender();
        }));
        acts.appendChild(confirmButton(t('Delete'), async () => {
            const next = profiles(); delete next[n]; S.set('profiles', next);
            const r = rules(); for (const k of Object.keys(r)) if (r[k] === n) r[k] = ''; S.set('rules', r);
            const c = champRules(); for (const k of Object.keys(c)) if (c[k] === n) delete c[k]; S.set('champs', c);
            toast(t('"{{n}}" deleted', { n })); rerender();
        }));
        top.appendChild(left); top.appendChild(acts);
        card.appendChild(top);
        const sm = summary(p);
        if (sm) card.appendChild(el('div', `color:${C.text};font-size:12px;margin-top:6px`, sm));
        const used = usedBy(n);
        card.appendChild(el('div', css.muted + ';margin-top:3px',
            (used.length ? t('Used for: {{u}}', { u: used.join(', ') }) : t('Not used yet. Pick it in step 3.')) +
            ` · ${t('saved')} ${new Date(p.savedAt).toLocaleDateString()}`));
        container.appendChild(card);
    }

    // ----- 2. add -----
    container.appendChild(el('div', css.h, t('2 · ADD A PROFILE')));
    const add = el('div', css.card);
    const modeRow = el('div', 'display:flex;gap:6px;margin-bottom:10px');
    for (const [id, label] of [['current', t('From my current settings')], ['file', t('From a PersistedSettings.json file')]]) {
        const on = addMode === id;
        const b = el('button', `flex:1;padding:6px;cursor:pointer;font-size:12px;background:${on ? '#1e2328' : 'transparent'};` +
            `color:${on ? C.gold : C.muted};border:1px solid ${on ? C.gold : C.line}`, label);
        b.addEventListener('click', () => { addMode = id; rerender(); });
        modeRow.appendChild(b);
    }
    add.appendChild(modeRow);
    add.appendChild(el('div', css.sub, addMode === 'current'
        ? t('Change your settings in the normal Settings screen first, then save them here.')
        : t('Turns a saved copy of the file (for example a backup) into a profile.')));

    add.appendChild(el('div', `color:${C.text};font-size:12px;margin-bottom:2px`, t('What should it hold?')));
    for (const g of GROUPS) add.appendChild(chipToggle(g.id, addGroups[g.id], v => { addGroups[g.id] = v; }));

    let fileIn = null, paste = null;
    if (addMode === 'file') {
        fileIn = el('input', `display:block;margin-top:8px;color:${C.muted};font-size:12px`); fileIn.type = 'file'; fileIn.accept = '.json';
        paste = el('textarea', css.input + ';display:block;width:100%;box-sizing:border-box;height:42px;margin-top:6px;font-size:11px');
        paste.placeholder = t("If the file picker doesn't open: paste the file's contents here");
        add.appendChild(fileIn); add.appendChild(paste);
    }

    const saveRow = el('div', 'display:flex;gap:8px;align-items:center;margin-top:10px');
    const nameIn = el('input', css.input + ';flex:1'); nameIn.placeholder = t('Profile name, e.g. Ranked, Fun, Yasuo Binds');
    saveRow.appendChild(nameIn);
    saveRow.appendChild(button(t('Save profile'), async () => {
        const name = nameIn.value.trim();
        const groups = GROUPS.map(g => g.id).filter(id => addGroups[id]);
        if (!name) return toast(t('Give the profile a name'), false);
        if (!groups.length) return toast(t('Tick at least one thing for it to hold'), false);
        if (profiles()[name] && !confirm_overwrite(name, nameIn)) return;
        let data, note = '';
        if (addMode === 'current') {
            data = pick(await readAll(), groups);
        } else {
            let text = paste.value.trim();
            if (!text && fileIn.files && fileIn.files[0]) text = await fileIn.files[0].text();
            if (!text) return toast(t('Choose the file or paste its contents'), false);
            let json;
            try { json = JSON.parse(text.replace(/^﻿/, '')); } catch (_) { return toast(t('That is not a valid PersistedSettings.json'), false); }
            const conv = fromPersisted(json, await readAll());
            data = pick(conv.data, groups);
            note = ' ' + t('({{u}} settings taken)', { u: conv.used });
        }
        if (isEmpty(data)) return toast(t('Nothing to save for what you ticked'), false);
        const next = profiles();
        next[name] = { groups, data, savedAt: Date.now() };
        S.set('profiles', next);
        toast(t('"{{n}}" saved', { n: name }) + note);
        rerender();
    }, css.btnMain));
    add.appendChild(saveRow);
    container.appendChild(add);

    // ----- 3. when -----
    container.appendChild(el('div', css.h, t('3 · WHEN TO USE THEM')));
    container.appendChild(el('div', css.sub, t('Applied near the end of champ select. Your own settings come back after the game.')));
    const opts = [{ value: '', label: t('Keep my settings') }, ...names.map(n => ({ value: n, label: n }))];
    const modes = el('div', css.card);
    for (const [id, info] of Object.entries(CAT_INFO)) {
        const row = el('div', 'display:flex;align-items:center;justify-content:space-between;margin:4px 0');
        const lbl = el('div');
        lbl.appendChild(el('div', `color:${C.text};font-size:13px`, t(info.label)));
        lbl.appendChild(el('div', css.muted, t(info.hint)));
        const sel = el('select', css.input + ';min-width:170px');
        for (const o of opts) { const op = el('option', null, o.label); op.value = o.value; if ((rules()[id] || '') === o.value) op.selected = true; sel.appendChild(op); }
        sel.addEventListener('change', () => { const r = rules(); r[id] = sel.value; S.set('rules', r); rerender(); });
        row.appendChild(lbl); row.appendChild(sel);
        modes.appendChild(row);
    }
    container.appendChild(modes);

    // champions
    const champs = el('div', css.card);
    champs.appendChild(el('div', `color:${C.text};font-size:13px`, t('Champion extras')));
    champs.appendChild(el('div', css.sub, t('Added on top of the mode, only when you play that champion. Use a Keybinds-only profile so the mode keeps its sound.')));
    for (const [id, pn] of Object.entries(champRules())) {
        const row = el('div', 'display:flex;align-items:center;justify-content:space-between;margin:3px 0');
        const p = all[pn];
        const warn = p && p.groups.includes('audio') ? ` ⚠ ${t('also changes Audio')}` : '';
        row.appendChild(el('span', `color:${C.text};font-size:12px`, `${champNames[id] || '#' + id}  →  ${pn}${warn}`));
        row.appendChild(button(t('Remove'), async () => { const c = champRules(); delete c[id]; S.set('champs', c); rerender(); }));
        champs.appendChild(row);
    }
    const addRow = el('div', 'display:flex;gap:6px;align-items:center;margin-top:6px');
    const champSel = el('select', css.input + ';flex:1');
    const fillChamps = () => {
        champSel.innerHTML = '';
        const ph = el('option', null, Object.keys(champNames).length ? t('Pick a champion…') : t('Loading champions…')); ph.value = ''; champSel.appendChild(ph);
        for (const [id, nm] of Object.entries(champNames).sort((a, b) => a[1].localeCompare(b[1]))) {
            const o = el('option', null, nm); o.value = id; champSel.appendChild(o);
        }
    };
    fillChamps();
    if (!Object.keys(champNames).length) ensureChampNames().then(fillChamps);
    const profSel = el('select', css.input + ';flex:1');
    const ph2 = el('option', null, names.length ? t('…uses profile') : t('Save a profile first')); ph2.value = ''; profSel.appendChild(ph2);
    for (const n of names) { const o = el('option', null, all[n].groups.length === 1 && all[n].groups[0] === 'keys' ? `${n}  (${t('Keybinds')})` : n); o.value = n; profSel.appendChild(o); }
    addRow.appendChild(champSel); addRow.appendChild(profSel);
    addRow.appendChild(button(t('Add'), async () => {
        if (!champSel.value) return toast(t('Pick a champion first'), false);
        if (!profSel.value) return toast(t('Pick a profile'), false);
        const c = champRules(); c[champSel.value] = profSel.value; S.set('champs', c);
        toast(t('{{c}} → {{p}} added', { c: champNames[champSel.value], p: profSel.value })); rerender();
    }));
    champs.appendChild(addRow);
    container.appendChild(champs);

    // ----- advanced -----
    const adv = el('details', 'margin-top:14px');
    adv.appendChild(el('summary', `color:${C.muted};font-size:12px;cursor:pointer`, t('Advanced')));
    adv.appendChild(Utils.Settings.createToggleRow(t('Restore my settings after each game (recommended)'), S.get('restoreAfter', true), v => S.set('restoreAfter', v)));
    container.appendChild(adv);
    refreshActive(container);
}

// A profile is "Active" when every setting it holds matches what the client uses right now.
let _refreshTimer = null;
async function refreshActive(root = document) {
    let cur;
    try { cur = await readAll(); } catch (_) { return; }
    // look the markers up only now: the panel may have been added to the page while we waited
    const badges = root.querySelectorAll('[data-sp-active]');
    if (!badges.length) return;
    const all = profiles();
    for (const b of badges) {
        const p = all[b.dataset.spActive];
        const on = !!p && !isEmpty(p.data) &&
            countMismatches(p.data.game, cur.game) + countMismatches(p.data.input, cur.input) === 0;
        b.style.display = on ? 'inline' : 'none';
        const card = root.querySelector(`[data-sp-card="${CSS.escape(b.dataset.spActive)}"]`);
        if (card) card.style.borderColor = on ? C.green : C.line;
    }
}
function refreshActiveSoon() {
    clearTimeout(_refreshTimer);
    _refreshTimer = setTimeout(refreshActive, 300);
}

// Saving over an existing name: the name box turns red; pressing Save again overwrites.
function confirm_overwrite(name, input) {
    if (input.dataset.overwrite === name) { delete input.dataset.overwrite; return true; }
    input.dataset.overwrite = name;
    input.style.borderColor = C.red;
    toast(t('"{{n}}" already exists. Press Save again to replace it.', { n: name }), false);
    return false;
}

async function ensureChampNames() {
    if (Object.keys(champNames).length) return true;
    try {
        champNames = championNames(await Utils.LCU.get('/lol-game-data/assets/v1/champion-summary.json'));
    } catch (e) { Utils.Debug.log('[SettingsProfiles] champion names failed: ' + (e.message || e)); }
    return Object.keys(champNames).length > 0;
}

// ---------- lifecycle ----------
let unsubs = [];

export function init() {
    if (!window.Switchboard || !window.Switchboard.registerModule) return;
    window.Switchboard.registerModule({
        id: M,
        name: t('Settings Profiles'),
        description: t('Different sound, interface or keybinds for ranked, fun modes or one champion. Applied before each game, undone after it.'),
        settings: [
            { type: 'toggle', id: 'enabled', label: t('Enable Settings Profiles'), value: S.get('enabled', false), onChange: v => S.set('enabled', v) },
            { type: 'custom', render: row => render(row) }
        ]
    });
}

export async function load() {
    await ensureChampNames();

    unsubs.push(Utils.LCU.observe('/lol-gameflow/v1/gameflow-phase', e => onPhase(e.data)));
    unsubs.push(Utils.LCU.observe('/lol-champ-select/v1/session', e => onChampSelect(e.data)));
    unsubs.push(Utils.LCU.observe(GAME_URL, () => refreshActiveSoon()));
    unsubs.push(Utils.LCU.observe(INPUT_URL, () => refreshActiveSoon()));

    // A backup left from a closed client: restore it once we are not in a game.
    try {
        const phase = await Utils.LCU.get('/lol-gameflow/v1/gameflow-phase');
        lastPhase = phase || '';
        if (S.get('backup', null) && !BUSY_PHASES.has(lastPhase)) restoreBackup('client start');
    } catch (_) { /* ignore */ }
}

export function unload() {
    for (const u of unsubs) { try { u && u(); } catch (_) { /* ignore */ } }
    unsubs = [];
}

// for testing
export const _internal = { onPhase, onChampSelect, applyForMatch, restoreBackup, get match() { return match; } };
