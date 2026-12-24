/**
 * Builds & Meta: writes to the League client, each checked by reading it back.
 * Takes an `lcu` object ({get, post, put, patch, delete}) so Node tests can pass a fake.
 * Every function returns {ok, detail, written?} and never throws.
 */
import { HUB_PAGE, planRunePage, arrangeSpells, mergeItemSets } from './logic.js';

const message = (e) => (e && e.message) || String(e);
const sameList = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]);

function pageBody(runes, name, base = {}) {
  return {
    ...base,
    name,
    primaryStyleId: runes.primaryStyleId,
    subStyleId: runes.subStyleId,
    selectedPerkIds: [...runes.perkIds],
    current: true,
  };
}

/**
 * @param opts.name   page name (falls back to the plain hub name if the client refuses it)
 * @param opts.ownId  id of the page this hub wrote last time
 */
export async function applyRunes(lcu, runes, { name = HUB_PAGE, ownId = null } = {}) {
  try {
    const [pages, inventory] = await Promise.all([lcu.get('/lol-perks/v1/pages'), lcu.get('/lol-perks/v1/inventory')]);
    const plan = planRunePage({ pages: pages || [], canAddCustomPage: Boolean(inventory && inventory.canAddCustomPage), ownId });
    // Try the full name first; a client that refuses it (too long) gets the plain hub name.
    const names = name === HUB_PAGE ? [HUB_PAGE] : [name, HUB_PAGE];
    const create = async () => {
      let last;
      for (const n of names) {
        try { return (await lcu.post('/lol-perks/v1/pages', pageBody(runes, n))).id; } catch (e) { last = e; }
      }
      throw last;
    };
    if (plan.action === 'none') return { ok: false, detail: 'no editable rune page' };

    let pageId = plan.pageId;
    if (plan.action === 'post') {
      pageId = await create();
    } else {
      const base = pages.find((p) => p.id === plan.pageId) || {};
      let put = false;
      for (const n of names) {
        try { await lcu.put(`/lol-perks/v1/pages/${plan.pageId}`, pageBody(runes, n, base)); put = true; break; } catch (e) { /* next name */ }
      }
      if (!put) {
        // Some pages refuse an in-place edit: free the slot and create ours there.
        await lcu.delete(`/lol-perks/v1/pages/${plan.pageId}`);
        pageId = await create();
      }
    }
    await lcu.put('/lol-perks/v1/currentpage', pageId);

    const current = await lcu.get('/lol-perks/v1/currentpage');
    if (!current || !sameList(current.selectedPerkIds, runes.perkIds)) return { ok: false, detail: 'runes not taken by the client' };
    const detail = plan.action === 'replace' ? `replaced ${plan.replacedName}` : '';
    return { ok: true, detail, pageId, written: { perkIds: [...runes.perkIds] } };
  } catch (e) {
    return { ok: false, detail: message(e) };
  }
}

export async function applySpells(lcu, ids, flashKey) {
  try {
    const wanted = arrangeSpells(ids, flashKey);
    await lcu.patch('/lol-champ-select/v1/session/my-selection', wanted);
    const session = await lcu.get('/lol-champ-select/v1/session');
    const me = ((session && session.myTeam) || []).find((p) => p.cellId === session.localPlayerCellId);
    if (!me || me.spell1Id !== wanted.spell1Id || me.spell2Id !== wanted.spell2Id) return { ok: false, detail: 'client refused spells' };
    return { ok: true, detail: '', written: { ...wanted } };
  } catch (e) {
    return { ok: false, detail: message(e) };
  }
}

async function itemSetUrl(lcu) {
  const me = await lcu.get('/lol-summoner/v1/current-summoner');
  if (!me || !me.summonerId) throw new Error('no summoner');
  return `/lol-item-sets/v1/item-sets/${me.summonerId}/sets`;
}

export async function applyItemSet(lcu, set) {
  try {
    const url = await itemSetUrl(lcu);
    const wrapper = (await lcu.get(url)) || {};
    await lcu.put(url, { ...wrapper, itemSets: mergeItemSets(wrapper.itemSets, set) });
    return { ok: true, detail: '' };
  } catch (e) {
    return { ok: false, detail: message(e) };
  }
}

export async function clearItemSets(lcu) {
  try {
    const url = await itemSetUrl(lcu);
    const wrapper = (await lcu.get(url)) || {};
    await lcu.put(url, { ...wrapper, itemSets: [] });
    return { ok: true, detail: '' };
  } catch (e) {
    return { ok: false, detail: message(e) };
  }
}
