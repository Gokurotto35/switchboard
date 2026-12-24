import test from 'node:test';
import assert from 'node:assert/strict';
import { routeVerdict, probePath, runSelfTest } from '../../plugin/modules/selfTest.js';

test('routeVerdict: only the client\'s "Invalid URI format" 404 means the route is gone', () => {
  assert.equal(routeVerdict(404, { errorCode: 'RESOURCE_NOT_FOUND', message: 'Invalid URI format' }), 'missing');
  assert.equal(routeVerdict(404, { errorCode: 'RPC_ERROR', message: 'No champ select session in progress.' }), 'ok');
  assert.equal(routeVerdict(405, null), 'ok');
  assert.equal(routeVerdict(200, {}), 'ok');
  assert.equal(routeVerdict(0, null), 'unknown');
});

test('probePath fills placeholders', () => {
  assert.equal(probePath('/lol-loot/v1/recipes/initial-item/{x}'), '/lol-loot/v1/recipes/initial-item/0');
});

test('runSelfTest groups results per module file, each route checked once (a missing one twice)', async () => {
  const seen = [];
  const get = async (p) => { seen.push(p); return p.includes('gone') ? { status: 404, body: { errorCode: 'RESOURCE_NOT_FOUND', message: 'Invalid URI format' } } : { status: 405, body: null }; };
  const res = await runSelfTest({ 'a.js': ['/lol-a/v1/x', '/lol-gone/v1/y'], 'b.js': ['/lol-a/v1/x'] }, get);
  assert.deepEqual(res, [{ file: 'a.js', ok: 1, missing: ['/lol-gone/v1/y'], unknown: [] }, { file: 'b.js', ok: 1, missing: [], unknown: [] }]);
  assert.deepEqual(seen, ['/lol-a/v1/x', '/lol-gone/v1/y', '/lol-gone/v1/y/0']);
});

test('a route the code completes at run time (prefix + id) is not reported as gone', async () => {
  const missing = { status: 404, body: { errorCode: 'RESOURCE_NOT_FOUND', message: 'Invalid URI format' } };
  const get = async (p) => (p === '/lol-ranked/v1/ranked-stats' ? missing : p === '/lol-ranked/v1/ranked-stats/0' ? { status: 404, body: { errorCode: 'RPC_ERROR' } } : missing);
  const res = await runSelfTest({ 'g.js': ['/lol-ranked/v1/ranked-stats', '/lol-gone/v1/x'] }, get);
  assert.deepEqual(res[0].missing, ['/lol-gone/v1/x']);
  assert.equal(res[0].ok, 1);
});
