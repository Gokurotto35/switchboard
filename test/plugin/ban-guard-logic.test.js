import test from 'node:test';
import assert from 'node:assert/strict';
import { allies, myPickAction, banThreats, chooseThreat } from '../../plugin/modules/banGuardLogic.js';

const session = ({ bans = [], myPick = { id: 10, championId: 0, isInProgress: false }, allyIntents = {} } = {}) => ({
  localPlayerCellId: 0,
  myTeam: [0, 1, 2, 3, 4].map((c) => ({ cellId: c, assignedPosition: ['bottom', 'utility', 'middle', 'jungle', 'top'][c], championId: 0, championPickIntent: allyIntents[c] || 0 })),
  actions: [
    bans.map((b, i) => ({ id: 100 + i, actorCellId: b.cell, type: 'ban', championId: b.champ, completed: !!b.done, isInProgress: b.inProgress !== false, isAllyAction: b.cell < 5 })),
    [{ id: myPick.id, actorCellId: 0, type: 'pick', championId: myPick.championId, completed: false, isInProgress: myPick.isInProgress }],
  ],
});

test('allies lists teammates, not you', () => {
  assert.deepEqual(allies(session()).map((a) => a.cellId), [1, 2, 3, 4]);
});

test('myPickAction finds your uncompleted pick', () => {
  assert.equal(myPickAction(session()).id, 10);
  const s = session();
  s.actions[1][0].completed = true;
  assert.equal(myPickAction(s), null);
});

test('banThreats: hovered bans by blocked teammates only (or every teammate)', () => {
  const s = session({ bans: [{ cell: 1, champ: 157 }, { cell: 2, champ: 103 }, { cell: 7, champ: 64 }, { cell: 3, champ: 0 }, { cell: 4, champ: 11, done: true }] });
  assert.deepEqual(banThreats(s, new Set([1])).map((t) => t.championId), [157]);
  assert.deepEqual(banThreats(s, 'all').map((t) => t.championId), [157, 103], 'enemies, empty hovers and finished bans never count');
});

test('chooseThreat skips taken, unpickable and recently refused champions', () => {
  const threats = [{ actionId: 1, championId: 157, isInProgress: true }, { actionId: 2, championId: 103, isInProgress: true }];
  const base = { allyChampions: new Set(), pickable: null, refused: new Map(), now: 1000, mine: 0, since: new Map() };
  assert.equal(chooseThreat(threats, base).championId, 157);
  assert.equal(chooseThreat(threats, { ...base, allyChampions: new Set([157]) }).championId, 103);
  assert.equal(chooseThreat(threats, { ...base, pickable: new Set([103]) }).championId, 103);
  assert.equal(chooseThreat(threats, { ...base, refused: new Map([[157, 2000]]) }).championId, 103, 'refused until t=2000');
  assert.equal(chooseThreat(threats, { ...base, refused: new Map([[157, 500]]) }).championId, 157, 'refusal expired');
  assert.equal(chooseThreat([], base), null);
});

test('chooseThreat prefers the live ban, then the one you already hold, then the oldest hover', () => {
  const base = { allyChampions: new Set(), pickable: null, refused: new Map(), now: 1000, mine: 0, since: new Map([['1:157', 500], ['2:103', 100]]) };
  const both = [{ actionId: 1, championId: 157, isInProgress: false }, { actionId: 2, championId: 103, isInProgress: false }];
  assert.equal(chooseThreat(both, base).championId, 103, 'held longest');
  assert.equal(chooseThreat(both, { ...base, mine: 157 }).championId, 157, 'already holding it');
  assert.equal(chooseThreat([{ ...both[0], isInProgress: true }, both[1]], { ...base, mine: 103 }).championId, 157, 'the ban being made right now wins');
});
