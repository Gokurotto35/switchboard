import { test } from 'node:test';
import assert from 'node:assert/strict';
import { t } from '../../plugin/core/i18n.js';
import { debug } from '../../plugin/core/debug.js';

test('t passes plain text through and fills {{vars}}', () => {
  assert.equal(t('Hello'), 'Hello');
  assert.equal(t('v{{version}} ready', { version: '2' }), 'v2 ready');
  assert.equal(t('{{n}} of {{n}} values, {{m}} left', { n: 0, m: 3 }), '0 of 0 values, 3 left');
});

test('t leaves a name it has no value for, and never fills from inside a value', () => {
  assert.equal(t('{{a}} {{missing}}', { a: 1 }), '1 {{missing}}');
  assert.equal(t('{{toString}}', {}), '{{toString}}');
  assert.equal(t('{{a}} {{b}}', { a: '{{b}}', b: 2 }), '{{b}} 2', 'a profile named {{b}} stays as typed');
  assert.equal(t('cost {{p}}', { p: '$& $1' }), 'cost $& $1');
  assert.equal(t('[{{a}}{{b}}]', { a: null, b: undefined }), '[]');
  assert.equal(t(undefined), '');
  assert.equal(t('x', null), 'x');
});

test('debug.log and warn are silent until enabled; error always prints', () => {
  const real = { log: console.log, warn: console.warn, error: console.error };
  const seen = [];
  for (const k of Object.keys(real)) console[k] = (...a) => seen.push([k, a.slice(1)]);
  try {
    debug.log('a');
    debug.warn('b');
    debug.error('c', 1);
    assert.deepEqual(seen, [['error', ['c', 1]]]);
    seen.length = 0;
    debug.setEnabled(true);
    debug.log('a', { x: 1 });
    debug.warn('b');
    assert.deepEqual(seen, [['log', ['a', { x: 1 }]], ['warn', ['b']]]);
    seen.length = 0;
    debug.setEnabled(false);
    debug.log('a');
    assert.deepEqual(seen, []);
  } finally {
    Object.assign(console, real);
    debug.setEnabled(false);
  }
});
