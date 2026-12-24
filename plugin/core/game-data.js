// At a cold start the hub is up before the client has its lists: the champions come from its own
// files, the queues only with the login.
import { lcu } from './lcu.js';

const LISTS = ['/lol-game-data/assets/v1/champion-summary.json', '/lol-game-queues/v1/queues'];
const halfASecond = () => new Promise((done) => { setTimeout(done, 500); });

/** Resolves with true once the client has both lists, or with false if it still has not after `tries` times asking. */
export async function waitForGameData({ get = lcu.get, pause = halfASecond, tries = 60 } = {}) {
  for (let left = tries; left > 0; left -= 1) {
    const lists = await Promise.all(LISTS.map((address) => get(address).catch(() => null)));
    if (lists.every((list) => Array.isArray(list) && list.length)) return true;
    await pause();
  }
  return false;
}
