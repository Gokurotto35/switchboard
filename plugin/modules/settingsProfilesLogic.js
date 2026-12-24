/**
 * Settings Profiles: the parts that do not need the League client (no Utils, no DOM),
 * so test/plugin/settings-profiles.test.js can run them in Node.
 */
import { isClassic } from '../core/champions.js';

export const clone = o => (o == null ? o : JSON.parse(JSON.stringify(o)));

export function pick(all, groups) {
    const out = { game: {}, input: {} };
    if (groups.includes('audio') && all.game.Volume) out.game.Volume = clone(all.game.Volume);
    if (groups.includes('game')) {
        for (const [k, v] of Object.entries(all.game)) if (k !== 'Volume') out.game[k] = clone(v);
    }
    if (groups.includes('keys')) {
        for (const [k, v] of Object.entries(all.input)) out.input[k] = clone(v);
    }
    return out;
}

export function deepMerge(target, src) {
    for (const [k, v] of Object.entries(src || {})) {
        if (v && typeof v === 'object' && !Array.isArray(v)) {
            if (!target[k] || typeof target[k] !== 'object') target[k] = {};
            deepMerge(target[k], v);
        } else {
            target[k] = clone(v);
        }
    }
    return target;
}

// PersistedSettings.json -> the client's settings shape. Values in the file are all strings, so each
// one takes the type the client currently uses for that setting; settings the client doesn't list are skipped.
export function fromPersisted(json, current) {
    const out = { game: {}, input: {} };
    let used = 0, skipped = 0;
    for (const f of (json && json.files) || []) {
        const src = /game\.cfg/i.test(f.name) ? 'game' : /input\.ini/i.test(f.name) ? 'input' : null;
        for (const sec of f.sections || []) {
            const cur = src && current[src][sec.name];
            for (const st of sec.settings || []) {
                if (!cur || typeof cur !== 'object' || !(st.name in cur)) { skipped++; continue; }
                const type = typeof cur[st.name];
                let v = st.value;
                if (type === 'boolean') v = v === '1' || v === 'true';
                else if (type === 'number') { v = Number(v); if (!isFinite(v)) { skipped++; continue; } }
                else v = String(v);
                (out[src][sec.name] = out[src][sec.name] || {})[st.name] = v;
                used++;
            }
        }
    }
    return { data: out, used, skipped };
}

export const isEmpty = data => !Object.keys(data.game).length && !Object.keys(data.input).length;

// Only the parts of `current` that `data` would change: that is what the backup must hold.
export function subsetLike(current, data) {
    const out = {};
    for (const [k, v] of Object.entries(data || {})) {
        if (!(k in (current || {}))) continue;
        out[k] = (v && typeof v === 'object' && !Array.isArray(v)) ? subsetLike(current[k], v) : clone(current[k]);
    }
    return out;
}

export function countMismatches(want, have, path = '') {
    let n = 0;
    for (const [k, v] of Object.entries(want || {})) {
        const h = have ? have[k] : undefined;
        if (v && typeof v === 'object' && !Array.isArray(v)) n += countMismatches(v, h, path + k + '.');
        else if (typeof v === 'number' && typeof h === 'number') { if (Math.abs(v - h) > 1e-4) n++; }
        else if (JSON.stringify(v) !== JSON.stringify(h)) n++;
    }
    return n;
}

/** The client's list of champions as { number: name }. */
export function championNames(list) {
    const real = (list || []).filter(({ id }) => id > 0); // -1 is "None"
    return Object.fromEntries(real.map(({ id, name }) => [id, isClassic(id) ? `${name} (Classic)` : name]));
}

export function categoryOf(queue) {
    if (!queue) return 'fun';
    const type = String(queue.type || '');
    if (queue.isRanked || type.startsWith('RANKED')) return 'ranked';
    const mode = String(queue.gameMode || '');
    if (queue.mapId === 11 && (mode === 'CLASSIC' || /SWIFT/i.test(mode))) return 'normal';
    return 'fun';
}
