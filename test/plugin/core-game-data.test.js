import { test } from 'node:test';
import assert from 'node:assert/strict';
import { waitForGameData } from '../../plugin/core/game-data.js';

const CHAMPIONS = '/lol-game-data/assets/v1/champion-summary.json';
const QUEUES = '/lol-game-queues/v1/queues';

/** A client that gives these answers, { address: [first, second, …] }; the last one stays. An Error is a failed request. */
function client(answers) {
  const seen = { asked: [], pauses: 0 };
  return {
    seen,
    async get(address) {
      seen.asked.push(address);
      const answer = answers[address].length > 1 ? answers[address].shift() : answers[address][0];
      if (answer instanceof Error) throw answer;
      return answer;
    },
    async pause() { seen.pauses += 1; },
  };
}

test('it asks again until the client has both its champions and its queues', async () => {
  const { seen, get, pause } = client({ [CHAMPIONS]: [new Error('404'), {}, [{ id: 1 }]], [QUEUES]: [new Error('404'), [], [], null, [{ id: 420 }]] });
  assert.equal(await waitForGameData({ get, pause }), true);
  assert.equal(seen.pauses, 4);
  assert.deepEqual([...new Set(seen.asked)], [CHAMPIONS, QUEUES]);
});

test('it goes on at once when everything is there', async () => {
  const { seen, get, pause } = client({ [CHAMPIONS]: [[{ id: 1 }]], [QUEUES]: [[{ id: 420 }]] });
  assert.equal(await waitForGameData({ get, pause }), true);
  assert.deepEqual(seen, { asked: [CHAMPIONS, QUEUES], pauses: 0 });
});

test('it gives up after so many tries', async () => {
  const { seen, get, pause } = client({ [CHAMPIONS]: [[{ id: 1 }]], [QUEUES]: [[]] });
  assert.equal(await waitForGameData({ get, pause, tries: 3 }), false);
  assert.equal(seen.asked.filter((address) => address === QUEUES).length, 3);
});
