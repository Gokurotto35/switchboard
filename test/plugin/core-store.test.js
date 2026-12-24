import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../../plugin/core/store.js';

// Pengu's DataStore, in memory. `saves` counts writes; values are copied on save the way
// a file would, so a test can't pass by sharing an object with the store.
function fakeDs(initial) {
  const map = new Map(Object.entries(structuredClone(initial)));
  return {
    saves: 0,
    has: (k) => map.has(k),
    get: (k, fallback) => (map.has(k) ? map.get(k) : fallback),
    set(k, v) { this.saves += 1; map.set(k, structuredClone(v)); },
    remove: (k) => map.delete(k),
  };
}

test('reads existing saved data as it is, without writing anything', () => {
  const ds = fakeDs({ 'Switchboard-Store': { builds: { tier: 'emerald_plus' }, core: { hotkeyObj: { code: 'F1', altKey: true } } } });
  const s = createStore(ds);
  assert.equal(s.get('builds', 'tier'), 'emerald_plus');
  assert.equal(s.get('builds', 'missing', 7), 7);
  assert.equal(s.get('nobody', 'missing'), undefined);
  assert.deepEqual(s.get('core', 'hotkeyObj'), { code: 'F1', altKey: true });
  assert.equal(ds.saves, 0);
});

test('a saved false, 0, empty text or null is a value, not "missing"', () => {
  const s = createStore(fakeDs({ 'Switchboard-Store': { m: { off: false, zero: 0, text: '', none: null } } }));
  assert.equal(s.get('m', 'off', true), false);
  assert.equal(s.get('m', 'zero', 5), 0);
  assert.equal(s.get('m', 'text', 'x'), '');
  assert.equal(s.get('m', 'none', 'x'), null);
});

test('set writes through to the DataStore key at once and keeps everything else', () => {
  const ds = fakeDs({ 'Switchboard-Store': { builds: { tier: 'all' } } });
  createStore(ds).set('arenaGod', 'enabled', true);
  assert.deepEqual(ds.get('Switchboard-Store'), { builds: { tier: 'all' }, arenaGod: { enabled: true } });
});

test('works on a client that has no saved data yet', () => {
  const ds = fakeDs({});
  const s = createStore(ds);
  assert.equal(s.get('arenaGod', 'enabled', false), false);
  s.set('arenaGod', 'enabled', true);
  assert.deepEqual(ds.get('Switchboard-Store'), { arenaGod: { enabled: true } });
});

test('other plugins keep their settings in the same place: nobody else\'s are read, changed or removed', () => {
  const ds = fakeDs({ 'Another-Plugin': { a: 1 } });
  const touched = new Set();
  const watched = new Proxy(ds, { get: (all, name) => (key, ...rest) => { touched.add(key); return all[name](key, ...rest); } });
  const s = createStore(watched);
  s.get('builds', 'tier'); s.set('builds', 'tier', 'all'); s.removeModule('builds'); s.replaceAll({});
  assert.deepEqual([...touched], ['Switchboard-Store']);
  assert.deepEqual(ds.get('Another-Plugin'), { a: 1 });
});

test('remove clears one key, removeModule a whole namespace; both are saved', () => {
  const ds = fakeDs({ 'Switchboard-Store': { a: { x: 1, y: 2 }, b: { z: 3 } } });
  const s = createStore(ds);
  s.remove('a', 'x');
  assert.deepEqual(ds.get('Switchboard-Store'), { a: { y: 2 }, b: { z: 3 } });
  s.removeModule('b');
  assert.deepEqual(ds.get('Switchboard-Store'), { a: { y: 2 } });
  s.remove('nobody', 'x'); // nothing to remove: no error
  assert.equal(s.get('b', 'z'), undefined);
});

test('all() is a copy of everything; replaceAll() swaps it and saves', () => {
  const ds = fakeDs({ 'Switchboard-Store': { a: { x: 1 } } });
  const s = createStore(ds);
  const copy = s.all();
  copy.a.x = 99;
  assert.equal(s.get('a', 'x'), 1, 'changing the copy does not change the settings');
  s.replaceAll({ b: { y: 2 } });
  assert.equal(s.get('a', 'x'), undefined);
  assert.deepEqual(ds.get('Switchboard-Store'), { b: { y: 2 } });
});

test('damaged data (not an object) counts as empty instead of breaking the hub', () => {
  const s = createStore(fakeDs({ 'Switchboard-Store': 'oops' }));
  assert.equal(s.get('a', 'x', 'default'), 'default');
  s.set('a', 'x', 1);
  assert.equal(s.get('a', 'x'), 1);
  const odd = createStore(fakeDs({ 'Switchboard-Store': { a: 'text' } }));
  odd.set('a', 'x', 1);
  assert.equal(odd.get('a', 'x'), 1);
});

test('list() is always a list: a missing or damaged one is empty', () => {
  const s = createStore(fakeDs({ 'Switchboard-Store': { core: { good: ['a'], object: {}, none: null, text: 'a' } } }));
  assert.deepEqual(s.list('core', 'good'), ['a']);
  for (const key of ['object', 'none', 'text', 'missing']) assert.deepEqual(s.list('core', key), [], key);
  assert.deepEqual(s.list('nobody', 'x'), []);
});
