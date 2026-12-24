import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry } from '../../plugin/core/registry.js';
import { DEFAULT_HOTKEY, formatHotkey, groupModules, hotkeyFromEvent, hotkeyMatches, isHubSettings, matches, openedWithF1, readHotkey, searchText } from '../../plugin/core/menu-logic.js';
import { createStore } from '../../plugin/core/store.js';

const memStore = (data = {}) => createStore({ has: () => true, get: () => data, set() {}, remove() {} });
const quiet = { log() {}, warn() {}, error() {} };
const flags = { ctrlKey: false, shiftKey: false, altKey: false, metaKey: false };
const press = (code, mods = {}, key = code) => ({ ...flags, ...mods, code, key, repeat: false });

// ---------- running modules ----------

test('disabled modules never run; one throwing does not stop the rest', async () => {
  const calls = [];
  const errors = [];
  const reg = createRegistry({ store: memStore({ core: { disabledModules: ['b'] } }), debug: { ...quiet, error: (...a) => errors.push(a) } });
  const managed = [
    ['a', { init: () => { calls.push('a'); throw new Error('x'); } }],
    ['b', { init: () => calls.push('b') }],
    ['c', { init: () => calls.push('c') }],
  ];
  await reg.run('init', managed);
  assert.deepEqual(calls, ['a', 'c']);
  assert.equal(errors.length, 1);
  assert.match(String(errors[0][0]), /a.*init/, 'the log line names the module and the step');
});

test('a module failing later (async) is logged and does not reject the run', async () => {
  const errors = [];
  const reg = createRegistry({ store: memStore(), debug: { ...quiet, error: (...a) => errors.push(a) } });
  const calls = [];
  await reg.run('load', [['a', { load: async () => { throw new Error('offline'); } }], ['b', { load: async () => { calls.push('b'); } }]]);
  assert.deepEqual(calls, ['b']);
  assert.equal(errors.length, 1);
});

test('a slow module does not hold up the ones after it; run waits for all of them', async () => {
  const reg = createRegistry({ store: memStore(), debug: quiet });
  const calls = [];
  let release;
  const slow = new Promise((ok) => { release = ok; });
  let done = false;
  const run = reg.run('load', [['slow', { load: () => slow }], ['next', { load: () => { calls.push('next'); } }]]).then(() => { done = true; });
  assert.deepEqual(calls, ['next'], 'started without waiting');
  await Promise.resolve();
  assert.equal(done, false);
  release();
  await run;
  assert.equal(done, true);
});

test('hidden modules still run; a module without the step is skipped; arguments are passed on', async () => {
  const reg = createRegistry({ store: memStore({ core: { hiddenModules: ['a'] } }), debug: quiet });
  const got = [];
  await reg.run('init', [['a', { init: (ctx) => got.push(ctx) }], ['b', {}]], ['ctx']);
  assert.deepEqual(got, ['ctx']);
});

test('switching a module off or on counts from the next start: what runs is still unloaded', async () => {
  const data = { core: { disabledModules: ['b'] } };
  const reg = createRegistry({ store: memStore(data), debug: quiet });
  const calls = [];
  const module = (id) => [id, { init: () => calls.push(`${id} init`), load: () => calls.push(`${id} load`), unload: () => calls.push(`${id} unload`) }];
  const managed = [module('a'), module('b')];
  await reg.run('init', managed);
  data.core.disabledModules = ['a']; // the switches in Settings, while the client runs
  await reg.run('load', managed);
  await reg.run('unload', managed);
  assert.deepEqual(calls, ['a init', 'a load', 'a unload']);
});

test('a damaged list of switched-off modules counts as empty: the hub still starts', async () => {
  for (const disabledModules of [{}, null, 'a', 5]) {
    const calls = [];
    await createRegistry({ store: memStore({ core: { disabledModules } }), debug: quiet }).run('init', [['a', { init: () => calls.push('a') }]]);
    assert.deepEqual(calls, ['a'], JSON.stringify(disabledModules));
  }
});

// ---------- what is registered ----------

test('register keeps one entry per id (the latest) and ignores one without an id', () => {
  const reg = createRegistry({ store: memStore(), debug: quiet });
  reg.register({ id: 'a', name: 'Old' });
  reg.register({ id: 'b', name: 'B' });
  reg.register({ id: 'a', name: 'New' });
  reg.register({ name: 'nameless' });
  reg.register(null);
  assert.deepEqual(reg.list().map((m) => [m.id, m.name]), [['a', 'New'], ['b', 'B']]);
});

test('isEnabled follows the primary toggle, else any toggle that is on', () => {
  const reg = createRegistry({ store: memStore(), debug: quiet });
  const toggle = (value, extra) => ({ type: 'toggle', value, ...extra });
  assert.equal(reg.isEnabled({ settings: [toggle(false, { primary: true }), toggle(true)] }), false);
  assert.equal(reg.isEnabled({ settings: [toggle(true, { primary: true }), toggle(false)] }), true);
  assert.equal(reg.isEnabled({ settings: [toggle(false), toggle(true)] }), true);
  assert.equal(reg.isEnabled({ settings: [toggle(false), { type: 'select', value: 'x' }] }), false);
  assert.equal(reg.isEnabled({}), false);
});

// ---------- menu order and search ----------

const mod = (id, name, extra) => ({ id, name, settings: [], ...extra });

test('groupModules: groups in order, alphabetical inside, hidden left out, unknown under Other', () => {
  const groups = [{ title: 'Champ select', ids: ['z', 'a', 'h'] }, { title: 'Empty', ids: ['gone'] }, { title: 'Client', ids: ['p'] }];
  const list = [mod('p', 'Profiles'), mod('new', 'Newcomer'), mod('z', 'Builds'), mod('a', 'ARAM'), mod('h', 'Hidden one')];
  assert.deepEqual(groupModules(list, groups, { hidden: ['h'] }).map((g) => [g.title, g.items.map((m) => m.id)]), [
    ['Champ select', ['a', 'z']], ['Client', ['p']], ['Other', ['new']],
  ]);
});

test('search looks in the name, the description and the setting labels', () => {
  const claimer = mod('autoClaimer', 'Auto Claimer', { description: 'Claims free rewards', settings: [{ type: 'toggle', label: 'Open chests (uses keys)' }, { type: 'custom', render() {} }] });
  assert.ok(searchText(claimer).includes('open chests'));
  for (const q of ['chest', 'CLAIMER', 'free rewards', '  chest ', 'keys open', '']) assert.equal(matches(claimer, q), true, q);
  for (const q of ['runes', 'chest runes', 'undefined']) assert.equal(matches(claimer, q), false, q);
});

// ---------- hotkey ----------

const altF1 = { ...flags, altKey: true, code: 'F1' };

test('hotkey: exact keys only, once per press', () => {
  assert.equal(hotkeyMatches(press('F1', { altKey: true }), altF1, { inInput: false }), true);
  assert.equal(hotkeyMatches(press('F1'), altF1, { inInput: false }), false, 'Alt is missing');
  assert.equal(hotkeyMatches(press('F1', { altKey: true, ctrlKey: true }), altF1, { inInput: false }), false, 'Ctrl is extra');
  assert.equal(hotkeyMatches({ ...press('F1', { altKey: true }), repeat: true }, altF1, { inInput: false }), false, 'held down');
  assert.equal(hotkeyMatches(press('F1', { altKey: true }), null, { inInput: false }), false);
});

test('hotkey: a key that types something is ignored in a text box; F-keys and Ctrl/Alt combos work there', () => {
  const plainM = { ...flags, code: 'KeyM' };
  const shiftM = { ...flags, shiftKey: true, code: 'KeyM' };
  assert.equal(hotkeyMatches(press('KeyM'), plainM, { inInput: false }), true);
  assert.equal(hotkeyMatches(press('KeyM'), plainM, { inInput: true }), false);
  assert.equal(hotkeyMatches(press('KeyM', { shiftKey: true }), shiftM, { inInput: true }), false, 'Shift+M types a capital M');
  assert.equal(hotkeyMatches(press('F1', { altKey: true }), altF1, { inInput: true }), true);
  assert.equal(hotkeyMatches(press('F2'), { ...flags, code: 'F2' }, { inInput: true }), true);
  assert.equal(hotkeyMatches(press('KeyM', { ctrlKey: true }), { ...flags, ctrlKey: true, code: 'KeyM' }, { inInput: true }), true);
});

test('a new hotkey is read from the key press; a lone modifier is not one yet', () => {
  assert.deepEqual(hotkeyFromEvent(press('KeyM', { ctrlKey: true }, 'm')), { ...flags, ctrlKey: true, code: 'KeyM', display: 'Ctrl+M' });
  assert.equal(hotkeyFromEvent(press('Comma', { ctrlKey: true }, 'ö')).display, 'Ctrl+Ö', 'shows the letter on this keyboard');
  assert.equal(hotkeyFromEvent(press('Space', { ctrlKey: true }, ' ')).display, 'Ctrl+Space');
  assert.equal(hotkeyFromEvent(press('F1', { altKey: true, shiftKey: true }, 'F1')).display, 'Alt+Shift+F1');
  for (const [code, key] of [['ControlLeft', 'Control'], ['AltRight', 'AltGraph'], ['ShiftLeft', 'Shift'], ['MetaLeft', 'Meta']]) assert.equal(hotkeyFromEvent(press(code, {}, key)), null, key);
});

test('AltGr is not a shortcut: on a Turkish keyboard AltGr+E types €, and only the plain E would be left of it', () => {
  const altGr = (code, key) => ({ ...press(code, {}, key), getModifierState: (name) => name === 'AltGraph' });
  assert.equal(hotkeyFromEvent(altGr('KeyE', '€')), null);
  assert.equal(hotkeyFromEvent({ ...press('KeyE', { ctrlKey: true }, 'e'), getModifierState: () => false }).display, 'Ctrl+E');
});

test('copies from before 0.2.0 opened with plain F1 unless their owner changed it', () => {
  assert.equal(openedWithF1({ schemaVersion: 1, builds: {} }), true);
  assert.equal(openedWithF1({ schemaVersion: 0, core: { debugLogs: false } }), true);
  assert.equal(openedWithF1({ schemaVersion: 1, core: { hotkeyObj: altF1 } }), false, 'changed');
  assert.equal(openedWithF1({ schemaVersion: 1, core: { hotkey: 'F2' } }), false, 'changed, oldest format');
  assert.equal(openedWithF1({}), false, 'a new install');
  assert.equal(openedWithF1({ builds: { tier: 'all' } }), false, 'data of the new hub');
});

test('only a copy of hub settings can be imported', () => {
  const ids = ['builds', 'autoClaimer'];
  assert.equal(isHubSettings({ core: { debugLogs: true } }, ids), true);
  assert.equal(isHubSettings({ schemaVersion: 1, builds: { tier: 'all' } }, ids), true);
  const persistedSettings = { description: 'The full set of settings', files: [{ name: 'Game.cfg', sections: [] }] };
  for (const other of [persistedSettings, {}, [], null, 5, 'core', { core: 'x' }, { somethingElse: {} }]) assert.equal(isHubSettings(other, ids), false, JSON.stringify(other));
});

test('formatHotkey and readHotkey: saved hotkeys keep working, anything damaged falls back to Alt+F1', () => {
  assert.equal(formatHotkey(altF1), 'Alt+F1');
  assert.equal(formatHotkey({ ...flags, ctrlKey: true, code: 'Digit1' }), 'Ctrl+1');
  assert.equal(formatHotkey({ ...altF1, display: 'Alt+F1' }), 'Alt+F1');
  assert.equal(formatHotkey(DEFAULT_HOTKEY), 'Alt+F1');
  const saved = { ...flags, ctrlKey: true, code: 'KeyH', display: 'Ctrl+H' };
  assert.equal(readHotkey(saved), saved);
  for (const bad of [undefined, null, 'Alt+F1', {}, { code: 5 }]) assert.equal(readHotkey(bad), DEFAULT_HOTKEY);
  assert.deepEqual(readHotkey(undefined, 'F2'), { ...flags, code: 'F2', display: 'F2' }, 'the oldest format: just a key name');
  assert.equal(readHotkey(saved, 'F2'), saved, 'the newer one wins');
  assert.equal(readHotkey(undefined, 5), DEFAULT_HOTKEY);
});
