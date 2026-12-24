/**
 * Builds & Meta: favourite champions per lane, kept in the client's own champ-select
 * favourites. The client only answers in champ select, so the last good answer is
 * cached, and toggles it refuses are queued and sent again after the next good read.
 */
const GRID = '/lol-champ-select/v1/all-grid-champions';
const toggleUrl = (id, pos) => `/lol-champ-select/v1/toggle-favorite/${id}/${pos}`;

export function createFavorites({ lcu, store, log = () => {} }) {
  let map = {}; // { [championId]: [positions] }
  let queue = []; // [{ id, pos }]

  const flip = (id, pos) => {
    const cur = map[id] || [];
    map[id] = cur.includes(pos) ? cur.filter((p) => p !== pos) : [...cur, pos];
    if (!map[id].length) delete map[id];
  };

  async function read() {
    const grid = await lcu.get(GRID);
    const next = {};
    for (const c of grid || []) if (c && c.positionsFavorited && c.positionsFavorited.length) next[c.id] = [...c.positionsFavorited];
    map = next;
    store.set('favorites', next);
  }

  async function load() {
    try {
      await read();
    } catch (e) {
      map = { ...(store.get('favorites') || {}) };
      for (const q of queue) flip(q.id, q.pos);
      return { ok: false, detail: (e && e.message) || String(e) };
    }
    if (!queue.length) return { ok: true };
    const todo = queue;
    queue = [];
    for (const q of todo) {
      try { await lcu.post(toggleUrl(q.id, q.pos), {}); } catch (e) { log('favourite replay failed', e); queue.push(q); }
    }
    try { await read(); } catch (_) { /* keep what we have */ }
    for (const q of queue) flip(q.id, q.pos);
    return { ok: true };
  }

  async function toggle(id, pos) {
    flip(id, pos);
    try {
      await lcu.post(toggleUrl(id, pos), {});
      store.set('favorites', map);
      return { ok: true, queued: false };
    } catch (e) {
      const i = queue.findIndex((q) => q.id === id && q.pos === pos);
      if (i >= 0) queue.splice(i, 1); else queue.push({ id, pos });
      return { ok: false, queued: true, detail: (e && e.message) || String(e) };
    }
  }

  return {
    load,
    toggle,
    has: (id, pos) => (map[id] || []).includes(pos),
    list: (pos) => Object.keys(map).filter((id) => map[id].includes(pos)).map(Number),
    pending: () => queue.length,
  };
}
