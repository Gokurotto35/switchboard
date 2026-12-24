import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLobbyColours, folderId, freeToInvite } from '../../plugin/modules/friendsTogetherLogic.js';

// ---------- who is together ----------
const somebody = (puuid, lol) => ({ puuid, lol });
const open = (partyId) => ({ gameStatus: 'hosting_NORMAL', pty: JSON.stringify({ partyId }) });
const inGame = (gameId) => ({ gameStatus: 'inGame', gameId });

test('people in the same open lobby or the same game share a colour, nobody else has one', () => {
  const people = [somebody('a', open('p1')), somebody('b', open('p1')), somebody('c', inGame('77')), somebody('d', inGame(77)),
    somebody('e', open('p2')), somebody('f', inGame('0')), somebody('g', inGame('0')), somebody('h', { gameStatus: 'hosting_NORMAL', pty: 'broken' }), somebody('i'),
    somebody('j', { gameStatus: 'outOfGame', gameId: '88' }), somebody('k', { gameStatus: 'outOfGame', gameId: '88' })]; // j and k: their last game is over
  const colours = createLobbyColours()(people);
  assert.deepEqual([...colours.keys()].sort(), ['a', 'b', 'c', 'd']);
  assert.equal(colours.get('a'), colours.get('b'));
  assert.equal(colours.get('c'), colours.get('d'));
  assert.notEqual(colours.get('a'), colours.get('c'));
});

test('a game counts more than the lobby before it: two lobbies that met in one game are together', () => {
  const colours = createLobbyColours()([somebody('a', { ...open('p1'), ...inGame('5') }), somebody('b', { ...open('p2'), ...inGame('5') }), somebody('c', open('p1'))]);
  assert.deepEqual([...colours.keys()].sort(), ['a', 'b']);
});

test('one odd lobby does not take the lines from the others', () => {
  const odd = { gameStatus: 'hosting_NORMAL', pty: '{"partyId":{"toString":1,"valueOf":1}}' };
  assert.deepEqual([...createLobbyColours()([somebody('x', odd), somebody('y', odd), somebody('a', open('p1')), somebody('b', open('p1'))]).keys()], ['a', 'b']);
});

test('your own lobby counts even when it is closed', () => {
  const closed = { gameStatus: 'hosting_NORMAL', pty: '' };
  const colours = createLobbyColours()([somebody('me', closed), somebody('a', closed), somebody('b', closed)], ['me', 'a', 'a stranger']);
  assert.deepEqual([...colours.keys()].sort(), ['a', 'me']);
  assert.deepEqual([...createLobbyColours()([somebody('me', closed), somebody('b', closed)], ['me'])], [], 'alone in it');
});

test('a group keeps its colour while others come and go; six of them are all different', () => {
  const together = createLobbyColours();
  const pair = (id) => [somebody(`${id}1`, open(id)), somebody(`${id}2`, open(id))];
  const first = together([...pair('x'), ...pair('y')]);
  const second = together([...pair('z'), ...pair('y')]);
  assert.equal(second.get('y1'), first.get('y1'));
  assert.notEqual(second.get('z1'), second.get('y1'));
  const six = together(['z', 'y', 'q', 'r', 's', 't'].flatMap(pair));
  assert.deepEqual([...new Set(six.values())].sort(), [0, 1, 2, 3, 4, 5]);
  assert.equal(together(['z', 'y', 'q', 'r', 's', 't', 'u'].flatMap(pair)).size, 14, 'a seventh group shares a colour, but it has one');
});

// ---------- inviting a folder ----------
test('the folder behind a header: your own ones by their name, the client\'s own one because it says so; no guessing', () => {
  const folders = [{ id: 1, name: 'Ekip' }, { id: 2, name: 'Duo ' }, { id: 0, name: '**Default' }];
  const yours = (label) => folderId(label, folders, false), theirs = (label, list = folders) => folderId(label, list, true);
  assert.deepEqual([yours('Ekip'), yours('Duo '), yours('Duo'), yours('\n Ekip ')], [1, 2, 2, 1], 'the page may have spaces around a name, and so may the name');
  assert.deepEqual([yours('Genel'), yours('')], [null, null]);
  assert.equal(folderId('Duo', [...folders, { id: 3, name: ' Duo' }], false), null, 'could be either');
  assert.deepEqual([theirs('Genel'), theirs('Ekip')], [0, 0], 'its name is in the client\'s language');
  assert.deepEqual([theirs('Genel', [...folders, { id: 9, name: '**Other' }]), theirs('Genel', [])], [null, null]);
});

test('invites whoever is free: online or away, in this client, on my server, not busy, not here yet', () => {
  const me = { product: 'league_of_legends', platformId: 'TR1' };
  const f = (summonerId, more) => ({ ...me, summonerId, displayGroupId: 1, availability: 'chat', lol: { gameStatus: 'outOfGame' }, ...more });
  const friends = [f(1), f(2, { availability: 'away' }), f(3, { availability: 'dnd' }), f(4, { availability: 'mobile' }), f(5, { product: 'valorant' }), f(6, { platformId: 'EUW1' }), f(7, { lol: { gameStatus: 'inQueue' } }),
    f(8), f(9), f(10, { displayGroupId: 2 }), f(11, { lol: { gameStatus: 'hosting_NORMAL' } }), f(12)];
  const lobby = { localMember: { allowedInviteOthers: true }, members: [{ summonerId: 8 }], invitations: [{ toSummonerId: 9, state: 'Pending' }, { toSummonerId: 12, state: 'Declined' }] };
  assert.deepEqual(freeToInvite({ friends, folder: 1, lobby, me }), [1, 2, 11, 12]);
  for (const none of [null, { ...lobby, localMember: { allowedInviteOthers: false } }]) assert.deepEqual(freeToInvite({ friends, folder: 1, lobby: none, me }), []);
  assert.deepEqual(freeToInvite({ friends, folder: 1, lobby: { localMember: { allowedInviteOthers: true } }, me }), [1, 2, 8, 9, 11, 12], 'a lobby without lists');
});
