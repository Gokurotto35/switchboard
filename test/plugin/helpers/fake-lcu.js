// In-memory stand-in for the League client API, for the Builds & Meta tests.
// Holds rune pages, the champ-select session, item sets; records every write.

export function createFakeLcu({ pages = [], canAddCustomPage = false, spells = { spell1Id: 7, spell2Id: 3 }, itemSets = [], refuse = {} } = {}) {
  const state = {
    pages: pages.map((p) => ({ ...p })),
    canAddCustomPage,
    currentId: (pages.find((p) => p.current) || {}).id ?? null,
    spells: { ...spells },
    itemSets: itemSets.map((s) => ({ ...s })),
    nextId: 1000,
    session: null,
  };
  const calls = [];
  const clone = (v) => JSON.parse(JSON.stringify(v));

  const lcu = {
    state,
    calls,
    async get(url) {
      calls.push(['GET', url]);
      if (refuse.get) throw new Error('lcu down');
      if (url === '/lol-perks/v1/pages') return clone(state.pages.map((p) => ({ ...p, current: p.id === state.currentId })));
      if (url === '/lol-perks/v1/inventory') return { canAddCustomPage: state.canAddCustomPage, ownedPageCount: 2 };
      if (url === '/lol-perks/v1/currentpage') return clone(state.pages.find((p) => p.id === state.currentId) || null);
      if (url === '/lol-champ-select/v1/session') {
        const s = state.session || { localPlayerCellId: 0, myTeam: [{ cellId: 0 }], actions: [] };
        const out = clone(s);
        const me = out.myTeam.find((p) => p.cellId === out.localPlayerCellId);
        Object.assign(me, state.spells);
        return out;
      }
      if (url === '/lol-summoner/v1/current-summoner') return { summonerId: 42 };
      if (url === '/lol-item-sets/v1/item-sets/42/sets') return { accountId: 1, timestamp: 0, itemSets: clone(state.itemSets) };
      throw new Error(`404 ${url}`);
    },
    async post(url, body) {
      calls.push(['POST', url, body]);
      if (url === '/lol-perks/v1/pages') {
        if (refuse.post) throw new Error('refused');
        if (refuse.nameOver && String(body.name).length > refuse.nameOver) throw new Error('name too long');
        const p = { ...clone(body), id: state.nextId++, isEditable: true, isDeletable: true };
        state.pages.push(p);
        if (body.current) state.currentId = p.id;
        return clone(p);
      }
      if (/\/lol-champ-select\/v1\/session\/actions\/\d+\/complete/.test(url)) return null;
      throw new Error(`404 ${url}`);
    },
    async put(url, body) {
      calls.push(['PUT', url, body]);
      let m = url.match(/^\/lol-perks\/v1\/pages\/(\d+)$/);
      if (m) {
        if (refuse.putPage) throw new Error('refused');
        if (refuse.nameOver && String(body.name).length > refuse.nameOver) throw new Error('name too long');
        const p = state.pages.find((x) => x.id === Number(m[1]));
        if (!p) throw new Error('404 page');
        Object.assign(p, clone(body), { id: p.id });
        if (body.current) state.currentId = p.id;
        return clone(p);
      }
      if (url === '/lol-perks/v1/currentpage') { state.currentId = Number(body); return null; }
      if (url === '/lol-item-sets/v1/item-sets/42/sets') { state.itemSets = clone(body.itemSets); return null; }
      throw new Error(`404 ${url}`);
    },
    async patch(url, body) {
      calls.push(['PATCH', url, body]);
      if (url === '/lol-champ-select/v1/session/my-selection') {
        if (!refuse.spells) Object.assign(state.spells, body);
        return null;
      }
      throw new Error(`404 ${url}`);
    },
    async delete(url) {
      calls.push(['DELETE', url]);
      const m = url.match(/^\/lol-perks\/v1\/pages\/(\d+)$/);
      if (m) { state.pages = state.pages.filter((p) => p.id !== Number(m[1])); return null; }
      throw new Error(`404 ${url}`);
    },
    writes() { return calls.filter(([m]) => m !== 'GET'); },
    currentPage() { return state.pages.find((p) => p.id === state.currentId) || null; },
  };
  return lcu;
}
