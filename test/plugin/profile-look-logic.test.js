import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findByName, preferences, showsSave, skinChoices, tokenChoices } from '../../plugin/modules/profileLookLogic.js';

const SUMMARY = { title: { itemId: 10101 }, bannerId: '23', crestId: '1', prestigeCrestBorderLevel: 500, selectedChallengesString: '510008,401106,101101' };

test('a save carries everything the profile has now, with one thing changed', () => {
  const now = { title: '10101', bannerAccent: '23', crestBorder: '1', prestigeCrestBorderLevel: 500, challengeIds: [510008, 401106, 101101] };
  assert.deepEqual(preferences(SUMMARY), now);
  assert.deepEqual(preferences(SUMMARY, { bannerAccent: '1' }), { ...now, bannerAccent: '1' });
  const picks = (...places) => ({ picks: new Map(places) });
  assert.deepEqual(preferences(SUMMARY, picks([0, '401106'], [1, ''])), { ...now, challengeIds: [401106, -1, 101101] }, 'the third place was not picked, so it stays');
  assert.deepEqual(preferences(SUMMARY, picks([0, ''], [1, ''], [2, ''])), { ...now, challengeIds: [-1, -1, -1] });
});

test('whether the profile shows a save already', () => {
  const body = preferences(SUMMARY, { bannerAccent: '1', picks: new Map([[1, '']]) });
  assert.equal(showsSave(SUMMARY, body), false);
  assert.equal(showsSave({ ...SUMMARY, bannerId: '1', selectedChallengesString: '510008,-1,101101' }, body), true);
  assert.equal(showsSave({ ...SUMMARY, bannerId: '1' }, body), false);
  assert.equal(showsSave(null, body), false, 'no answer');
});

test('what the profile does not say is left out, never made up', () => {
  assert.deepEqual(preferences({ title: { itemId: -1 }, bannerId: '', selectedChallengesString: '' }), { challengeIds: [-1, -1, -1] });
  assert.deepEqual(preferences({ selectedChallengesString: '510008' }), { challengeIds: [510008, -1, -1] });
  assert.deepEqual(preferences({}), { challengeIds: [-1, -1, -1] });
});

const SKINS = [
  { id: 33000, name: 'Rammus', tilePath: '/rammus.jpg', ownership: { owned: true } },
  { id: 33001, name: 'Kral Rammus', tilePath: '/king.jpg', ownership: { owned: true } },
  { id: 33002, name: 'Krom Rammus', tilePath: '/chrome.jpg', ownership: { owned: false } },
  { id: 19000, name: 'Warwick', tilePath: '/warwick.jpg', ownership: { owned: false } },
  { id: 19003, name: 'Urfwick', tilePath: '/urfwick.jpg', ownership: { owned: true } },
  { id: 60033002, name: 'Krom Rammus', tilePath: '/classic.jpg', ownership: { owned: true } }, // League Classic
];
const ENGLISH = new Map([[33000, 'Rammus'], [33001, 'King Rammus'], [33002, 'Chrome Rammus'], [19000, 'Warwick']]);
const ids = (items) => items.map(({ id }) => id);

test('skins: the owned ones, all of them only if chosen, in English where there is a name', () => {
  assert.deepEqual(skinChoices(SKINS, { all: false, english: ENGLISH }).map((s) => s.name), ['Rammus', 'King Rammus', 'Urfwick']);
  const all = skinChoices(SKINS, { all: true, english: ENGLISH });
  assert.deepEqual(all.map((s) => s.note), ['', '', 'not owned', 'not owned', '']);
  assert.deepEqual([all[1].id, all[1].picture], [33001, '/king.jpg']);
  assert.deepEqual(skinChoices(SKINS, { all: false, english: new Map() }).map((s) => s.name), ['Rammus', 'Kral Rammus', 'Urfwick'], 'no English names: the client\'s');
});

test('skins of League Classic are not offered: a profile cannot show them', () => {
  for (const all of [true, false]) assert.equal(skinChoices(SKINS, { all, english: ENGLISH }).some(({ id }) => id === 60033002), false);
});

test('found by the English name, by the client\'s, by the champion; accents and case do not matter', () => {
  const all = skinChoices(SKINS, { all: true, english: ENGLISH });
  for (const query of ['kral', 'KİNG ram', 'king', ' King  Rammus ']) assert.deepEqual(ids(findByName(all, query)), [33001], query);
  assert.deepEqual(ids(findByName(all, 'warwick')), [19000, 19003], 'Urfwick is a Warwick skin');
  const odd = [{ id: 1, name: "Star Guardian Kai'Sa" }, { id: 2, name: 'K/DA Akali' }, { id: 3, name: 'Kızıl Ay' }].map((s) => ({ ...s, also: [] }));
  for (const [query, id] of [['kaisa', 1], ["kai'sa", 1], ['kda', 2], ['kizil', 3], ['KIZIL', 3]]) assert.deepEqual(ids(findByName(odd, query)), [id], query);
});

test('names that start with what you typed come first; at most eight; nothing typed, nothing found', () => {
  const list = ['Dark Star Lux', 'Lux', 'Elementalist Lux', 'Luxanna'].map((name, id) => ({ id, name, also: [] }));
  assert.deepEqual(ids(findByName(list, 'lux')), [1, 3, 0, 2]);
  assert.equal(findByName(Array.from({ length: 20 }, (_, id) => ({ id, name: `Skin ${id}`, also: [] })), 'skin').length, 8);
  for (const nothing of ['', '   ', "'"]) assert.deepEqual(findByName(list, nothing), []);
  assert.deepEqual(findByName(list, 'zed'), []);
});

test('tokens: only the ones you have, with their level', () => {
  const challenges = {
    510008: { id: 510008, name: 'Resmi Giyim', currentLevel: 'MASTER', levelToIconPath: { MASTER: '/formal-master.png', IRON: '/formal-iron.png' } },
    101101: { id: 101101, name: 'Yeni', currentLevel: 'NONE', levelToIconPath: { IRON: '/new.png' } },
    401106: { id: 401106, name: 'Jack', currentLevel: 'GOLD', levelToIconPath: { GOLD: '/jack.png' } },
  };
  const tokens = tokenChoices(challenges, new Map([[510008, 'Formal Attire']]));
  assert.deepEqual(tokens.map(({ id, name, note, picture }) => [id, name, note, picture]), [[510008, 'Formal Attire', 'Master', '/formal-master.png'], [401106, 'Jack', 'Gold', '/jack.png']].sort(([a], [b]) => a - b));
  assert.deepEqual(ids(findByName(tokens, 'resmi')), [510008]);
});
