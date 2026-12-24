import { test } from 'node:test';
import assert from 'node:assert/strict';
import { foldLook } from '../../plugin/modules/sidebarFold.js';

test('each way of folding: how wide the window gets, and what the page does', () => {
  assert.deepEqual(['crop', 'stretch', 'slide'].map((method) => foldLook(method).width), [1057, 1280, 1280]);
  assert.match(foldLook('crop').css, /#rcp-fe-viewport-root \{ width: 1057px/);
  assert.match(foldLook('stretch').css, /scaleX\(1\.21/);
  assert.match(foldLook('slide').css, /translateX\(100%\)/);
  assert.doesNotMatch(foldLook('crop').css, /scaleX|translateX/);
  for (const damaged of ['abc', undefined, null, 'constructor']) assert.deepEqual(foldLook(damaged), foldLook('crop'), `${damaged}`);
});
