import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extractRoutes, generate } from '../../scripts/gen-routes.mjs';

test('extractRoutes finds client routes and normalises ${...} parts', () => {
  const src = "Utils.LCU.get('/lol-loot/v1/player-loot'); lcu.patch(`/lol-champ-select/v1/session/actions/${a.id}`, x); fetch('/lol-x/v1/y?z=1')";
  assert.deepEqual(extractRoutes(src), ['/lol-champ-select/v1/session/actions/{x}', '/lol-loot/v1/player-loot', '/lol-x/v1/y']);
});

test('a route that only starts a longer route in the same file is left to the longer one', () => {
  const src = "const P = ['/lol-match-history/v1/products/lol']; // full: /lol-match-history/v1/products/lol/{puuid}/matches";
  assert.deepEqual(extractRoutes(src), ['/lol-match-history/v1/products/lol/{puuid}/matches']);
});

test('the committed route list is up to date with the plugin', () => {
  const committed = readFileSync(new URL('../../plugin/modules/routes.gen.js', import.meta.url), 'utf8');
  assert.equal(committed, generate(new URL('../../plugin/', import.meta.url)), 'run: node scripts/gen-routes.mjs');
});

test('the list also covers what the hub itself waits for: without the queues list no module starts', async () => {
  const { ROUTES } = await import('../../plugin/modules/routes.gen.js');
  assert.ok(Object.values(ROUTES).flat().includes('/lol-game-queues/v1/queues'));
  assert.ok('builds/module.js' in ROUTES, 'modules keep their short names');
});
