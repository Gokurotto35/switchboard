// What a game mode changes about a champion: read from the wiki's Lua file, put into words.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balanceFor, balanceTables, changesChampions, contentsOf, readLuaTable } from '../../plugin/modules/modeBalanceLogic.js';

const SAMPLE = `-- <pre>
return {
  ["Annie"] = { ["id"] = 1, ["title"] = "the \\"Dark\\" Child", ["stats"] = { ["hp_base"] = 560,
    ["aram"] = { ["dmg_dealt"] = 1.05, ["dmg_taken"] = 0.95, ["ability_haste"] = 10, ["healing"] = 1, ["new_thing"] = 1.2, }, }, },
  ["Ahri"] = { ["id"] = 103, ["stats"] = { ["aram"] = { ["dmg_dealt"] = 1 }, ["mayhem"] = { ["dmg_taken"] = 1.1 } } },
  ["Kled"] = { ["id"] = 240, ["stats"] = { ["aram"] = { ["dmg_taken"] = 0.925 }, ["ar"] = { ["ability_haste"] = -20 } } },
  ["Kled & Skaarl"] = { ["id"] = 240, ["stats"] = { ["aram"] = { ["dmg_taken"] = 1 } } },
  ["Zoe"] = { ["id"] = 142, ["stats"] = { ["hp_base"] = 630 } },
}`;
const tables = balanceTables(readLuaTable(SAMPLE));

test('reads the wiki format, refuses anything else', () => {
  assert.equal(readLuaTable(SAMPLE).Annie.stats.aram.dmg_dealt, 1.05);
  assert.equal(readLuaTable(SAMPLE).Annie.title, 'the "Dark" Child');
  for (const bad of ['', '<html></html>', '<!doctype html><p>return { }', 'return { ["a"] = ', 'return { ["a"] = "open }', 'return { a = 1 + ', 'return { a = 1 ) }', 'return { a = , b = 1 }', 'return { } { }', 'return print("x")', 'return 5']) {
    assert.throws(() => readLuaTable(bad), SyntaxError, bad);
  }
  assert.throws(() => readLuaTable('return { a = 1 ) }'), { message: 'not a Lua table: no } or comma at character 15' });
});

test('reads every way the format has to write something down', () => {
  const text = `--[[ two
    lines ]] return { plain = -1.5e1; ['single'] = 'it\\'s', long = [[a "b" -- c]], list = { "x", 2, true, false, nil, }, [7] = .5, -- the end
  }`;
  assert.deepEqual(JSON.parse(JSON.stringify(readLuaTable(text))), { 7: 0.5, plain: -15, single: "it's", long: 'a "b" -- c', list: { 1: 'x', 2: 2, 3: true, 4: false, 5: null } });
});

test('a value that has to be worked out is passed over and named; the rest is read', () => {
  const passed = [];
  const table = readLuaTable('return { a = 1 + 2, b = f("x, }", { 1, 2 }) .. [[y, }]] -- , }\n, c = 3, d = { e = -g(1 -- )\n), h = 4 }, i = mw.j(--[[ ) ]] \'\\\')\') }', passed);
  assert.deepEqual(JSON.parse(JSON.stringify(table)), { a: null, b: null, c: 3, d: { e: null, h: 4 }, i: null });
  assert.deepEqual(passed, ['a = 1 + 2', 'b = f("x, }", { 1, 2 }) .. [[y, }]] -- , }', 'e = -g(1 -- )\n)', 'i = mw.j(--[[ ) ]] \'\\\')\')']);
});

test('a name that has to be worked out does no harm either, and long texts are cut', () => {
  const passed = [];
  assert.deepEqual({ ...readLuaTable('return { [g(1)] = 2, [ "b" ] = 3, ["c" .. "d"] = { 4 } }', passed) }, { 1: null, 2: null, b: 3 });
  readLuaTable(`return { f(${'x'.repeat(200)}) }`, passed);
  assert.deepEqual(passed, ['[g(1)] = 2', '["c" .. "d"] = { 4 }', `f(${'x'.repeat(78)}`]);
});

test('a page made to be slow is refused fast', () => {
  const start = performance.now();
  for (const slow of ['return {' + '--[[ x\n'.repeat(60000), 'return { ' + '[['.repeat(100000), 'return { "' + 'x'.repeat(400000), `return { ${'"a" '.repeat(50000)}`, `return { ${'f(['.repeat(100000)}`, `return { ${'{ 1 '.repeat(3000)}${'x } '.repeat(2999)}`]) assert.throws(() => readLuaTable(slow));
  assert.ok(performance.now() - start < 1000, `${Math.round(performance.now() - start)} ms`);
});

test('says what a mode changes, good or bad for that champion', () => {
  assert.deepEqual(balanceFor(tables, 1, 'ARAM'), { label: 'ARAM', rows: [
    { text: '+5% damage dealt', good: true }, { text: '−5% damage taken', good: true }, { text: '+10 ability haste', good: true }, { text: 'new thing 1.2', good: null }] });
  assert.deepEqual(balanceFor(tables, 240, 'ARAM').rows, [{ text: '−7.5% damage taken', good: true }], 'two entries for one champion: the first counts');
  assert.deepEqual(balanceFor(tables, 240, 'CHERRY'), { label: 'Arena', rows: [{ text: '−20 ability haste', good: false }] });
});

test('every change in the wiki file has words and the right kind of number, a new one shows as it is', () => {
  const file = balanceTables(readLuaTable(`return { A = { id = 7, stats = { ofa = { ms_mod = 1.05 }, nb = { dmg_dealt = 0.9 },
    aram = { total_as = 1.025, tenacity = 1.2, energyregen_mod = 1.2, shielding = 0.8 },
    ar = { hp_base = -50, hp_lvl = 1, dam_lvl = 1.2, as_lvl = -0.5, arm_lvl = -1, mr_base = 0, crit_base = 30 } } } }`));
  const says = (mode) => balanceFor(file, 7, mode).rows.map(({ text, good }) => `${text}${good === false ? ' (bad)' : ''}`);
  assert.deepEqual(says('ARAM'), ['+2.5% attack speed', '+20% tenacity', '+20% energy regeneration', '−20% shielding (bad)']);
  assert.deepEqual(says('CHERRY'), ['−50 base health (bad)', '+1 health per level', '+1.2 attack damage per level', '−0.5% attack speed per level (bad)', '−1 armor per level (bad)', 'crit base 30']);
  assert.deepEqual(says('ONEFORALL'), ['+5% movement speed']);
  assert.deepEqual(balanceFor(file, 7, 'NEXUSBLITZ'), { label: 'Nexus Blitz', rows: [{ text: '−10% damage dealt', good: false }] });
});

test('nothing changed is an answer, not knowing is none', () => {
  assert.deepEqual(balanceFor(tables, 103, 'ARAM'), { label: 'ARAM', rows: [] });
  assert.deepEqual(balanceFor(tables, 142, 'ARAM'), { label: 'ARAM', rows: [] });
  assert.equal(balanceFor(tables, 999, 'ARAM'), null, 'a champion the wiki does not have');
  assert.equal(balanceFor(tables, 1, 'URF'), null, 'a mode the wiki has no numbers for');
  assert.equal(balanceFor(tables, 1, 'CLASSIC'), null);
});

test('Mayhem: its own numbers if there are any, else the ARAM ones, labelled', () => {
  assert.deepEqual(balanceFor(tables, 103, 'KIWI'), { label: 'Mayhem', rows: [{ text: '+10% damage taken', good: false }] });
  assert.equal(balanceFor(tables, 1, 'KIWI').label, 'ARAM values');
  assert.equal(balanceFor(tables, 1, 'KIWI').rows.length, 4);
});

test('knows the modes that are worth asking the wiki for', () => {
  assert.deepEqual(['ARAM', 'KIWI', 'KIWI_JADE', 'URF', 'CHERRY', 'CLASSIC', 'SWIFTPLAY', ''].map(changesChampions), [true, true, true, true, true, false, false, false]);
});

test('says in one line what the file has, for the debug log', () => {
  assert.equal(contentsOf(tables), 'aram: dmg_dealt 1 to 1.05, dmg_taken 0.925 to 0.95, ability_haste 10, healing 1, new_thing 1.2 | mayhem: dmg_taken 1.1 | ar: ability_haste -20');
});

test('a change whose number has to be worked out is shown without a number, not left out', () => {
  const worked = balanceTables(readLuaTable('return { A = { id = 5, stats = { aram = { dmg_dealt = 1 - 0.1, healing = 1.1 } } }, B = { id = 6, stats = { aram = { healing = f(2) } } } }'));
  assert.deepEqual(balanceFor(worked, 5, 'ARAM').rows, [{ text: 'damage dealt ?', good: null }, { text: '+10% healing', good: true }]);
  assert.equal(contentsOf(worked), 'aram: dmg_dealt ?, healing 1.1 or ?');
});

test('odd entries do no harm, a file without champions is refused', () => {
  const odd = balanceTables(readLuaTable('return { ["__proto__"] = { ["id"] = 5, ["stats"] = { ["aram"] = { ["constructor"] = 2, ["healing"] = "much" } } }, "text", ["None"] = { }, }'));
  assert.deepEqual(balanceFor(odd, 5, 'ARAM').rows, [{ text: 'constructor 2', good: null }, { text: 'healing ?', good: null }]);
  assert.throws(() => balanceTables(readLuaTable('return { }')));
});
