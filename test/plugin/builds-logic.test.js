import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HUB_PAGE, isSkippedMode, queueFor, composeItems, buildOptions, defaultOptionId, planRunePage,
  arrangeSpells, targetOf, isManualChange, itemSetFor, mergeItemSets, withTierLetters, strongWeak,
  runePageName,
  opponents,
} from '../../plugin/modules/builds/logic.js';

const BOOTS = new Set([3047, 3006, 3111]);
const page = (games, wins, keystone = 8008) => ({ primaryStyleId: 8000, subStyleId: 8300, perkIds: [keystone, 9111, 9104, 8014, 8313, 8321, 5008, 5008, 5001], games, wins });
const champ = (pages) => ({
  runePages: pages,
  spells: [{ ids: [4, 11], games: 100, wins: 50 }],
  starters: [{ ids: [1102], games: 50, wins: 25 }],
  cores: [{ ids: [6672, 3153, 6333], games: 40, wins: 22 }, { ids: [6672, 3153, 3071], games: 20, wins: 11 }, { ids: [6672, 3074, 6333], games: 10, wins: 6 }],
  boots: [{ ids: [3047], games: 60, wins: 30 }],
  skillOrder: ['Q', 'E', 'W'],
  counters: [],
  summary: { winRate: 51, pickRate: 3, banRate: 5, games: 1000 },
});

test('ARAM: Mayhem and Arena are skipped: their builds depend on the augments', () => {
  assert.equal(isSkippedMode('KIWI'), true);
  assert.equal(isSkippedMode('CHERRY'), true);
  for (const m of ['CLASSIC', 'ARAM', 'URF', '', undefined]) assert.equal(isSkippedMode(m), false);
});

test('League Classic is skipped: nobody has builds for its champions', () => {
  for (const mode of ['JADE', 'KIWI_JADE']) assert.equal(isSkippedMode(mode), true, mode);
});

test('champions to build against: by name, without your own and without those of League Classic', () => {
  const champions = new Map([[60001, { name: 'Annie' }], [21, { name: 'Miss Fortune' }], [1, { name: 'Annie' }], [33, { name: 'Rammus' }]]);
  assert.deepEqual(opponents(champions, 33), [[1, 'Annie'], [21, 'Miss Fortune']]);
});

test('queue follows the map', () => {
  assert.equal(queueFor({ mapId: 11, gameMode: 'CLASSIC' }), 'ranked');
  assert.equal(queueFor({ mapId: 12, gameMode: 'ARAM' }), 'aram');
  assert.equal(queueFor({ mapId: 30, gameMode: 'CHERRY' }), null);
  assert.equal(queueFor(null), null);
});

test('composeItems puts boots second and keeps situational items out of the core', () => {
  const items = composeItems(champ([page(10, 5)]), BOOTS);
  assert.deepEqual(items.starters, [1102]);
  assert.deepEqual(items.core, [6672, 3047, 3153, 6333]);
  assert.deepEqual(items.situational, [3071, 3074]);
  assert.ok(items.situational.length <= 6);
});

test('buildOptions: most played, then highest win rate', () => {
  const a = page(5000, 2500, 8008);
  const b = page(300, 165, 8010);
  const opts = buildOptions(champ([a, b]), null, BOOTS);
  assert.deepEqual(opts.map((o) => o.id), ['pick', 'win']);
  assert.equal(opts[0].runes.perkIds[0], 8008);
  assert.equal(opts[1].runes.perkIds[0], 8010);
  assert.deepEqual(opts[0].spells, [4, 11]);
  assert.equal(opts[1].winRate, 55);
  assert.equal(opts[1].games, 300);
});

test('buildOptions: win rate needs 100 games and must differ from most played', () => {
  assert.deepEqual(buildOptions(champ([page(5000, 2500), page(80, 60, 8010)]), null, BOOTS).map((o) => o.id), ['pick']);
  assert.deepEqual(buildOptions(champ([page(5000, 3000)]), null, BOOTS).map((o) => o.id), ['pick']);
});

test('buildOptions: My page comes first with its own runes and spells', () => {
  const mine = { runes: { primaryStyleId: 8100, subStyleId: 8000, perkIds: [9923, 1, 2, 3, 4, 5, 6, 7, 8] }, spells: [4, 14], savedAt: 1 };
  const opts = buildOptions(champ([page(5000, 2500), page(300, 165, 8010)]), mine, BOOTS);
  assert.deepEqual(opts.map((o) => o.id), ['mine', 'pick', 'win']);
  assert.deepEqual(opts[0].spells, [4, 14]);
  assert.equal(opts[0].runes.perkIds[0], 9923);
  assert.deepEqual(opts[0].items, opts[1].items, 'My page uses the op.gg item set');
});

test('buildOptions: no rune data gives no options', () => {
  assert.deepEqual(buildOptions(champ([]), null, BOOTS), []);
});

test('defaultOptionId prefers My page, then the setting, then most played', () => {
  const ids = (...xs) => xs.map((id) => ({ id }));
  assert.equal(defaultOptionId(ids('mine', 'pick', 'win'), 'win'), 'mine');
  assert.equal(defaultOptionId(ids('pick', 'win'), 'win'), 'win');
  assert.equal(defaultOptionId(ids('pick'), 'win'), 'pick');
  assert.equal(defaultOptionId([], 'win'), null);
});

const pg = (id, o) => ({ id, name: `P${id}`, current: false, isEditable: true, isDeletable: true, ...o });

test('planRunePage reuses the hub page, and no page of another tool', () => {
  assert.deepEqual(planRunePage({ pages: [pg(1, { current: true }), pg(7, { name: HUB_PAGE })], canAddCustomPage: false }), { action: 'put', pageId: 7 });
  assert.deepEqual(planRunePage({ pages: [pg(1), pg(8, { name: 'Another Tool Most played' })], canAddCustomPage: true }), { action: 'post' });
});

test('planRunePage creates a page when a slot is free', () => {
  assert.deepEqual(planRunePage({ pages: [pg(1, { current: true })], canAddCustomPage: true }), { action: 'post' });
});

test('planRunePage overwrites a page that is not current before the current one', () => {
  const pages = [pg(1, { current: true }), pg(2, { name: 'AD' })];
  assert.deepEqual(planRunePage({ pages, canAddCustomPage: false }), { action: 'replace', pageId: 2, replacedName: 'AD' });
  assert.deepEqual(planRunePage({ pages: [pg(1, { current: true, name: 'Only' })], canAddCustomPage: false }), { action: 'replace', pageId: 1, replacedName: 'Only' });
});

test('plan returns none when no page is editable', () => {
  const pages = [pg(1, { isEditable: false, isDeletable: false, current: true }), pg(2, { isEditable: false, isDeletable: false })];
  assert.deepEqual(planRunePage({ pages, canAddCustomPage: false }), { action: 'none' });
});

test('arrangeSpells puts Flash on the chosen key', () => {
  assert.deepEqual(arrangeSpells([4, 11], 'D'), { spell1Id: 4, spell2Id: 11 });
  assert.deepEqual(arrangeSpells([11, 4], 'D'), { spell1Id: 4, spell2Id: 11 });
  assert.deepEqual(arrangeSpells([4, 11], 'F'), { spell1Id: 11, spell2Id: 4 });
  assert.deepEqual(arrangeSpells([14, 12], 'D'), { spell1Id: 14, spell2Id: 12 });
});

const session = (me, actions = []) => ({ localPlayerCellId: 2, myTeam: [{ cellId: 2, ...me }], actions: [actions] });

test('targetOf reads the hovered or picked champion', () => {
  assert.deepEqual(
    targetOf(session({ championId: 200, championPickIntent: 0, assignedPosition: 'jungle' }, [{ id: 9, actorCellId: 2, type: 'pick', isInProgress: true, completed: false, championId: 200 }])),
    { championId: 200, position: 'jungle', pickActionId: 9, pickInProgress: true, pickCompleted: false },
  );
  assert.equal(targetOf(session({ championId: 0, championPickIntent: 157, assignedPosition: 'middle' })).championId, 157);
  assert.equal(targetOf(session({ championId: 0, assignedPosition: '' }, [{ id: 3, actorCellId: 2, type: 'pick', completed: true, championId: 222 }])).championId, 222);
  assert.equal(targetOf(session({ championId: 0, assignedPosition: '' })), null);
  assert.equal(targetOf(null), null);
});

test('isManualChange spots a rune or spell changed after our write', () => {
  const written = { perkIds: [1, 2, 3], spell1Id: 4, spell2Id: 11 };
  assert.equal(isManualChange(written, { perkIds: [1, 2, 3], spell1Id: 4, spell2Id: 11 }), false);
  assert.equal(isManualChange(written, { perkIds: [1, 2, 9], spell1Id: 4, spell2Id: 11 }), true);
  assert.equal(isManualChange(written, { perkIds: [1, 2, 3], spell1Id: 4, spell2Id: 14 }), true);
  assert.equal(isManualChange({ perkIds: [1, 2, 3] }, { perkIds: [1, 2, 3], spell1Id: 7, spell2Id: 8 }), false, 'only what we wrote counts');
  assert.equal(isManualChange(null, { perkIds: [5] }), false);
});

test('item sets replace only the hub\'s own', () => {
  const next = itemSetFor({ championId: 200, championName: "Bel'Veth", roleLabel: 'Jungle', items: { starters: [1102], core: [6672, 3047, 3153], situational: [] } });
  assert.equal(next.title, "Switchboard – Bel'Veth Jungle");
  assert.deepEqual(next.associatedChampions, [200]);
  assert.deepEqual(next.associatedMaps, [11, 12]);
  assert.deepEqual(next.blocks.map((b) => b.type), ['Starter', 'Core']);
  assert.deepEqual(next.blocks[1].items.map((i) => i.id), ['6672', '3047', '3153']);
  const merged = mergeItemSets([{ title: 'My Jinx' }, { title: 'Switchboard – Jinx Bottom' }, { title: 'Another Tool Jinx' }], next);
  assert.deepEqual(merged.map((s) => s.title), ['My Jinx', 'Another Tool Jinx', next.title]);
});

test('tier letters by percentile within the lane', () => {
  const rows = withTierLetters(Array.from({ length: 20 }, (_, i) => ({ championId: i, winRate: 60 - i })));
  assert.equal(rows[0].rank, 1);
  assert.equal(rows[0].letter, 'S+');
  assert.equal(rows[2].letter, 'S');
  assert.equal(rows[5].letter, 'A+');
  assert.equal(rows[19].letter, 'D');
});

test('strongWeak keeps matchups with 200+ games', () => {
  const r = strongWeak([
    { championId: 1, games: 500, wins: 300 },
    { championId: 2, games: 150, wins: 140 },
    { championId: 3, games: 400, wins: 160 },
    { championId: 4, games: 300, wins: 165 },
  ], 2);
  assert.deepEqual(r.strong.map((x) => x.championId), [1, 4]);
  assert.deepEqual(r.weak.map((x) => x.championId), [3, 4]);
  assert.equal(r.strong[0].vsWr, 60);
});

test('runePageName is champion · keystone, or the hub name without a champion', () => {
  assert.equal(runePageName('Annie', 'Elektrik Ver'), 'Annie · Elektrik Ver');
  assert.equal(runePageName('Annie', ''), 'Annie');
  assert.equal(runePageName('', ''), 'Switchboard');
});

test('planRunePage prefers the page whose id it remembers', () => {
  const pages = [{ id: 1, name: 'Main', current: true, isEditable: true, isDeletable: true }, { id: 5, name: 'Annie · Electrocute', isEditable: true, isDeletable: true }, { id: 6, name: 'Switchboard', isEditable: true, isDeletable: true }];
  assert.deepEqual(planRunePage({ pages, canAddCustomPage: true, ownId: 5 }), { action: 'put', pageId: 5 });
  assert.deepEqual(planRunePage({ pages, canAddCustomPage: true, ownId: 99 }), { action: 'put', pageId: 6 }, 'a forgotten id falls back to the name');
});
