import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyRunes, applySpells, applyItemSet, clearItemSets } from '../../plugin/modules/builds/apply.js';
import { HUB_PAGE, itemSetFor } from '../../plugin/modules/builds/logic.js';
import { createFakeLcu } from './helpers/fake-lcu.js';

const RUNES = { primaryStyleId: 8000, subStyleId: 8300, perkIds: [8008, 9111, 9104, 8014, 8313, 8321, 5008, 5008, 5001] };
const page = (id, o) => ({ id, name: `P${id}`, isEditable: true, isDeletable: true, primaryStyleId: 8100, subStyleId: 8200, selectedPerkIds: [1, 2, 3], ...o });

test('applyRunes uses the hub page in place', async () => {
  const lcu = createFakeLcu({ pages: [page(1, { current: true }), page(7, { name: HUB_PAGE })] });
  const r = await applyRunes(lcu, RUNES);
  assert.equal(r.ok, true);
  assert.equal(lcu.currentPage().id, 7);
  assert.deepEqual(lcu.currentPage().selectedPerkIds, RUNES.perkIds);
  assert.equal(lcu.writes().filter(([m]) => m === 'DELETE' || m === 'POST').length, 0);
  assert.deepEqual(r.written, { perkIds: RUNES.perkIds });
});

test('applyRunes creates a page when a slot is free', async () => {
  const lcu = createFakeLcu({ pages: [page(1, { current: true })], canAddCustomPage: true });
  const r = await applyRunes(lcu, RUNES);
  assert.equal(r.ok, true);
  assert.ok(lcu.writes().some(([m, u]) => m === 'POST' && u === '/lol-perks/v1/pages'));
  assert.equal(lcu.currentPage().name, HUB_PAGE);
  assert.equal(lcu.state.pages.length, 2, 'nothing deleted');
});

test('applyRunes replaces a non-current page when full', async () => {
  const lcu = createFakeLcu({ pages: [page(1, { current: true, name: 'Main' }), page(2, { name: 'AD' })] });
  const r = await applyRunes(lcu, RUNES);
  assert.equal(r.ok, true);
  assert.match(r.detail, /AD/);
  assert.equal(lcu.state.pages.find((p) => p.id === 2).name, HUB_PAGE);
  assert.equal(lcu.state.pages.find((p) => p.id === 1).name, 'Main');
  assert.equal(lcu.currentPage().id, 2);
});

test('applyRunes falls back to delete+create when PUT is refused', async () => {
  const lcu = createFakeLcu({ pages: [page(1, { current: true }), page(2, { name: 'AD' })], refuse: { putPage: true } });
  const r = await applyRunes(lcu, RUNES);
  assert.equal(r.ok, true);
  const kinds = lcu.writes().map(([m]) => m);
  assert.ok(kinds.indexOf('DELETE') >= 0 && kinds.indexOf('DELETE') < kinds.indexOf('POST'));
  assert.equal(lcu.currentPage().name, HUB_PAGE);
});

test('applyRunes reports no editable page', async () => {
  const lcu = createFakeLcu({ pages: [page(1, { current: true, isEditable: false, isDeletable: false })] });
  const r = await applyRunes(lcu, RUNES);
  assert.deepEqual({ ok: r.ok, detail: r.detail }, { ok: false, detail: 'no editable rune page' });
  assert.equal(lcu.writes().length, 0);
});

test('applyRunes reports when the read-back differs', async () => {
  const lcu = createFakeLcu({ pages: [page(7, { name: HUB_PAGE, current: true })] });
  const realPut = lcu.put;
  lcu.put = async (url, body) => (url.startsWith('/lol-perks/v1/pages/') ? realPut(url, { ...body, selectedPerkIds: [9, 9, 9] }) : realPut(url, body));
  const r = await applyRunes(lcu, RUNES);
  assert.equal(r.ok, false);
  assert.match(r.detail, /not taken/);
});

test('applySpells puts Flash on D', async () => {
  const lcu = createFakeLcu();
  const r = await applySpells(lcu, [11, 4], 'D');
  assert.equal(r.ok, true);
  assert.deepEqual(lcu.state.spells, { spell1Id: 4, spell2Id: 11 });
  assert.deepEqual(r.written, { spell1Id: 4, spell2Id: 11 });
});

test('applySpells reports a refusal', async () => {
  const lcu = createFakeLcu({ refuse: { spells: true } });
  const r = await applySpells(lcu, [4, 11], 'D');
  assert.deepEqual({ ok: r.ok, detail: r.detail }, { ok: false, detail: 'client refused spells' });
});

test('applyItemSet keeps the player\'s own sets', async () => {
  const lcu = createFakeLcu({ itemSets: [{ title: 'My Jinx' }, { title: 'Another Tool Jinx' }, { title: `${HUB_PAGE} – Jinx Bottom` }] });
  const set = itemSetFor({ championId: 222, championName: 'Jinx', roleLabel: 'Bottom', items: { starters: [1055], core: [6672, 3006], situational: [] } });
  const r = await applyItemSet(lcu, set);
  assert.equal(r.ok, true);
  assert.deepEqual(lcu.state.itemSets.map((s) => s.title), ['My Jinx', 'Another Tool Jinx', set.title]);
});

test('clearItemSets removes every set', async () => {
  const lcu = createFakeLcu({ itemSets: [{ title: 'My Jinx' }, { title: 'x' }] });
  const r = await clearItemSets(lcu);
  assert.equal(r.ok, true);
  assert.deepEqual(lcu.state.itemSets, []);
});

test('nothing throws when the client throws', async () => {
  const lcu = createFakeLcu({ refuse: { get: true } });
  for (const r of [await applyRunes(lcu, RUNES), await applySpells(lcu, [4, 11], 'D'), await applyItemSet(lcu, { title: 't' }), await clearItemSets(lcu)]) {
    assert.equal(r.ok, false);
    assert.match(r.detail, /lcu down/);
  }
});

test('applyRunes names the page and reports its id', async () => {
  const lcu = createFakeLcu({ pages: [page(1, { current: true })], canAddCustomPage: true });
  const r = await applyRunes(lcu, RUNES, { name: 'Annie · Electrocute' });
  assert.equal(r.ok, true);
  assert.equal(lcu.currentPage().name, 'Annie · Electrocute');
  assert.equal(r.pageId, lcu.currentPage().id);
});

test('applyRunes finds its own page by id after a rename', async () => {
  const lcu = createFakeLcu({ pages: [page(1, { current: true }), page(7, { name: 'Annie · Electrocute' }), page(8, { name: 'AD' })] });
  const r = await applyRunes(lcu, RUNES, { name: "Bel'Veth · Lethal Tempo", ownId: 7 });
  assert.equal(r.ok, true);
  assert.equal(r.pageId, 7);
  assert.equal(lcu.state.pages.find((p) => p.id === 7).name, "Bel'Veth · Lethal Tempo");
  assert.equal(lcu.state.pages.find((p) => p.id === 8).name, 'AD', 'other pages untouched');
  assert.equal(r.detail, '');
});

test('applyRunes falls back to the plain hub name when the client refuses a long name', async () => {
  const lcu = createFakeLcu({ pages: [page(1, { current: true })], canAddCustomPage: true, refuse: { nameOver: 12 } });
  const r = await applyRunes(lcu, RUNES, { name: 'Nunu & Willump · Phase Rush' });
  assert.equal(r.ok, true);
  assert.equal(lcu.currentPage().name, HUB_PAGE);
});
