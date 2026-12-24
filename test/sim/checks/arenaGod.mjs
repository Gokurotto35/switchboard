// Arena God Tracker, at work in the real hub.
import assert from 'node:assert/strict';
import { PHASE, SESSION, flip, inHub, inMode, labels, notes, openPageOf } from '../hub-page.mjs';

const CHALLENGES = '/lol-challenges/v1/challenges/local-player';
const firstPlaces = (...completedIds) => ({ 602002: { id: 602002, completedIds, thresholds: { IRON: { value: 3 }, MASTER: { value: 60 } } } });
const ARENA = { [SESSION]: inMode('CHERRY'), [CHALLENGES]: firstPlaces(1, 103) };
/** Which tiles of the champion grid carry our mark, and what the grid's header says. Builds the grid the first time. */
const gridNow = async (hub) => {
  await hub.wait(100);
  return hub.eval(() => {
    if (!document.querySelector('.champion-grid')) {
      const grid = Object.assign(document.createElement('div'), { className: 'champion-grid' });
      grid.innerHTML = `<div class="champion-grid-header"><div class="filter-icons"></div><div class="spacer"></div></div>${[1, 103, 200].map((id) => `<div class="grid-champion" data-id="${id}"><div class="grid-champion-hitbox"><div class="grid-champion-overlay"></div></div></div>`).join('')}`;
      document.body.append(grid);
    }
    const added = (element, part) => { const { content } = getComputedStyle(element, part); return content === 'none' ? null : content.replaceAll('"', ''); };
    return [[...document.querySelectorAll('.grid-champion')].filter((tile) => added(tile.querySelector('.grid-champion-overlay'), '::after') !== null).map((tile) => Number(tile.dataset.id)), added(document.querySelector('.spacer'), '::before')];
  });
};
const arenaOn = (answers, checks) => inHub({ arenaGod: { enabled: true } }, answers, checks);
export default [
  ['Arena God Tracker: Arena champ select: a mark on the champions you won with, the count in the header, fresh every time', arenaOn(ARENA, async (hub) => {
    assert.deepEqual(await gridNow(hub), [[], null], 'nothing in the lobby');
    await hub.emit(PHASE, 'ChampSelect');
    assert.deepEqual(await gridNow(hub), [[1, 103], '2/60']);
    await hub.emit(PHASE, 'InProgress');
    assert.deepEqual(await gridNow(hub), [[], null], 'and nothing after it');
    hub.answers[CHALLENGES] = firstPlaces(1, 103, 200);
    await hub.emit(PHASE, 'ChampSelect');
    assert.deepEqual(await gridNow(hub), [[1, 103, 200], '3/60']);
  })],
  ['Arena God Tracker: another mode: nothing', arenaOn({ ...ARENA, [SESSION]: inMode('ARAM') }, async (hub) => {
    await hub.emit(PHASE, 'ChampSelect');
    assert.deepEqual(await gridNow(hub), [[], null]);
  })],
  ['Arena God Tracker: the client is reloaded in the middle of champ select: the marks are back', arenaOn({ ...ARENA, [PHASE]: 'ChampSelect' }, async (hub) => {
    assert.deepEqual(await gridNow(hub), [[1, 103], '2/60']);
  })],
  ['Arena God Tracker: its switch works in the middle of champ select', inHub({}, { ...ARENA, [PHASE]: 'ChampSelect' }, async (hub) => {
    assert.deepEqual(await gridNow(hub), [[], null], 'off for new users');
    await openPageOf(hub, 'Arena God Tracker');
    const [[name, value]] = await labels(hub);
    assert.equal(value, 'false');
    await flip(hub, name);
    assert.deepEqual(await gridNow(hub), [[1, 103], '2/60']);
    await flip(hub, name);
    assert.deepEqual(await gridNow(hub), [[], null]);
    await hub.emit(PHASE, 'None'); await hub.emit(PHASE, 'ChampSelect');
    assert.deepEqual(await gridNow(hub), [[], null], 'and it stays off');
    assert.deepEqual((await hub.saved()).arenaGod, { enabled: false });
  })],
  ['Arena God Tracker: an answer that comes after champ select changes nothing any more', arenaOn(ARENA, async (hub) => {
    let answer;
    hub.answers[CHALLENGES] = new Promise((ok) => { answer = ok; });
    await hub.emit(PHASE, 'ChampSelect'); await hub.wait(100); await hub.emit(PHASE, 'None'); await hub.wait(100);
    answer(firstPlaces(1)); await hub.wait(100);
    assert.deepEqual(await gridNow(hub), [[], null]);
  })],
  ['Arena God Tracker: no first place yet: the count alone', arenaOn({ ...ARENA, [CHALLENGES]: firstPlaces(), [PHASE]: 'ChampSelect' }, async (hub) => {
    assert.deepEqual(await gridNow(hub), [[], '0/60']);
  })],
  ['Arena God Tracker: the client has no answer: no marks, no error', arenaOn({ [SESSION]: inMode('CHERRY'), [PHASE]: 'ChampSelect' }, async (hub) => {
    assert.deepEqual(await gridNow(hub), [[], null]);
    assert.deepEqual(await notes(hub), []);
  })],
];
