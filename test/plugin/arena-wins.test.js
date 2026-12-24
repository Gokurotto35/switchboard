// Arena first places: read from the client's challenge, shown with a style sheet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gridCss, winsOf } from '../../plugin/modules/arenaWins.js';

test('first places and the goal come from the challenge', () => {
  const list = { 602001: { id: 602001, completedIds: [1, 2, 3] }, 602002: { id: 602002, completedIds: [1, 103], thresholds: { MASTER: { value: 60 }, IRON: { value: 3 } } } };
  assert.deepEqual(winsOf(list), { ids: [1, 103], goal: 60 });
  assert.equal(winsOf({}), null);
  assert.equal(winsOf(null), null);
});

test('marks exactly those champions and shows the count', () => {
  const css = gridCss({ ids: [1, 103], goal: 60 });
  assert.match(css, /\[data-id="103"\]/); assert.doesNotMatch(css, /\[data-id="2"\]/); assert.match(css, /2\/60/);
  const none = gridCss({ ids: [], goal: 60 });
  assert.match(none, /0\/60/); assert.doesNotMatch(none, /data-id/);
});
