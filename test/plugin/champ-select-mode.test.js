// Which mode is champ select open for? With a made-up client API behind it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lcu } from '../../plugin/core/lcu.js';
import { watchChampSelect } from '../../plugin/modules/champSelectMode.js';

const soon = () => new Promise((ok) => setTimeout(ok, 5));

/** Watches a client in `phase`; `session()` is what it answers about the current game. `heard` fills up with the modes. */
async function watch(t, phase, session) {
  const listeners = new Set();
  globalThis.fetch = async (url) => new Response(JSON.stringify(url.endsWith('/session') ? await session() : phase));
  lcu.bind({ observe: (_, listener) => { listeners.add(listener); return { disconnect: () => listeners.delete(listener) }; } });
  const heard = [];
  const stop = watchChampSelect((mode) => heard.push(mode));
  t.after(stop);
  await soon();
  return { heard, listeners, stop, say: (data) => [...listeners].forEach((listener) => listener({ data })) };
}
const playing = (gameMode) => async () => ({ gameData: { queue: { id: 1, gameMode } } });

test('champ select opens and is over', async (t) => {
  const { heard, say } = await watch(t, 'Lobby', playing('CHERRY'));
  say('Matchmaking'); say('ReadyCheck'); say('ChampSelect'); await soon();
  assert.deepEqual(heard, ['CHERRY']);
  say('InProgress'); say('EndOfGame'); await soon();
  assert.deepEqual(heard, ['CHERRY', null]);
});

test('champ select is open already', async (t) => {
  const { heard } = await watch(t, 'ChampSelect', playing('ARAM'));
  assert.deepEqual(heard, ['ARAM']);
});

test('the mode of the queue counts, not the one of the map it is played on', async (t) => {
  const { heard } = await watch(t, 'ChampSelect', async () => ({ gameData: { queue: { id: 2400, gameMode: 'KIWI' } }, map: { gameMode: 'ARAM' } }));
  assert.deepEqual(heard, ['KIWI']);
});

test('a custom game has its mode on the map', async (t) => {
  const { heard } = await watch(t, 'ChampSelect', async () => ({ gameData: { queue: { id: -1, gameMode: '' } }, map: { gameMode: 'ARAM' } }));
  assert.deepEqual(heard, ['ARAM']);
});

test('an answer that comes too late counts no more: champ select is over, or nobody listens', async (t) => {
  let answer;
  const { heard, listeners, say, stop } = await watch(t, 'Lobby', () => new Promise((ok) => { answer = () => ok({ map: { gameMode: 'ARAM' } }); }));
  say('ChampSelect'); await soon(); say('Lobby'); answer(); await soon();
  assert.deepEqual(heard, []);
  say('ChampSelect'); await soon(); stop(); answer(); await soon();
  assert.deepEqual([heard, listeners.size], [[], 0]);
});

test('no answer about the game: nothing happens', async (t) => {
  const { heard } = await watch(t, 'ChampSelect', () => { throw new Error('made to fail'); });
  assert.deepEqual(heard, []);
});
