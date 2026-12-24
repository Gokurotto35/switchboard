import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isClassic } from '../../plugin/core/champions.js';

test('the champions of League Classic, told apart by their number', () => {
  assert.deepEqual([60001, 60267, 60999].map(isClassic), [true, true, true]);
  assert.deepEqual([-1, 0, 1, 950, 59999, 61000].map(isClassic), [false, false, false, false, false, false]);
});
