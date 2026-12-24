import { test } from 'node:test';
import assert from 'node:assert/strict';
import { friendBehind, lobbyOf, statusText } from '../../plugin/modules/friendStatusLogic.js';
import { queueName } from '../../plugin/modules/queueNames.js';

const NOW = 1_800_000_000_000;
const QUEUES = [
  { id: 4700, gameMode: 'CLASSIC', type: 'NORMAL', category: 'PvP', name: 'Yeni Mod' },
  { id: 3110, gameMode: 'CLASSIC', type: 'NORMAL', category: 'Custom', name: 'SV Özel' },
  { id: 2400, gameMode: 'KIWI', type: 'KIWI', category: 'PvP', name: 'ARAM: Şamata' },
];
const say = (lol, more) => statusText({ product: 'league_of_legends', availability: 'chat', lol, ...more }, { queues: QUEUES, now: NOW });

test('in a game: which one and for how long', () => {
  const game = { gameStatus: 'inGame', queueId: '2400', gameMode: 'KIWI', gameQueueType: 'KIWI' };
  assert.equal(say({ ...game, timeStamp: String(NOW - 842_000) }), 'ARAM: Mayhem · 14:02');
  assert.equal(say({ ...game, timeStamp: NOW - 3_725_000 }), 'ARAM: Mayhem · 1:02:05');
  assert.equal(say({ ...game, timeStamp: String(NOW) }), 'ARAM: Mayhem · 0:00');
  for (const timeStamp of [undefined, '', '0', '1', 'abc', String(NOW + 90_000)]) assert.equal(say({ ...game, timeStamp }), 'ARAM: Mayhem', `${timeStamp}`);
  assert.equal(say({ gameStatus: 'inGame', queueId: '3270', gameMode: 'KIWI', gameQueueType: 'NONE' }), 'ARAM: Mayhem', 'a custom game, as the client reports it');
});

test('champ select, queue and lobby', () => {
  assert.equal(say({ gameStatus: 'championSelect', queueId: '420', gameMode: 'CLASSIC', gameQueueType: 'RANKED_SOLO_5x5' }), 'Champ select · Solo/Duo');
  assert.equal(say({ gameStatus: 'inQueue', queueId: '480', gameMode: 'SWIFTPLAY', gameQueueType: 'SWIFTPLAY' }), 'In queue · Swiftplay');
  const lobby = { gameStatus: 'hosting_ARAM_UNRANKED_5x5' };
  assert.equal(say({ ...lobby, pty: '{"partyId":"p","queueId":450,"summoners":[1,2],"maxPlayers":5}' }), 'Lobby 2/5 · ARAM');
  assert.equal(say({ ...lobby, pty: '{"partyId":"p","queueId":2400,"summoners":[1,2,3]}' }), 'Lobby · ARAM: Mayhem', 'the lobby knows better than the rest');
  for (const pty of ['', undefined, 'broken', 'null', '7']) assert.equal(say({ ...lobby, pty }), 'Lobby · ARAM', `${pty}`);
  assert.equal(say({ gameStatus: 'hosting_Custom' }), 'Lobby · Custom');
});

test('a lobby is somebody else\'s text: whatever stands in it, only sensible values count', () => {
  const none = { partyId: '', queueId: 0, people: 0, places: 0 };
  assert.deepEqual(lobbyOf({ pty: '{"partyId":"p","queueId":450,"summoners":[1,2],"maxPlayers":5}' }), { partyId: 'p', queueId: 450, people: 2, places: 5 });
  assert.deepEqual(lobbyOf({ pty: '{"partyId":"p","queueId":"450"}' }), { ...none, partyId: 'p', queueId: 450 }, 'a number as text');
  const trap = { toString: 1, valueOf: 1 }; // cannot be made into a text or a number
  for (const lol of [undefined, {}, { pty: '' }, { pty: 'broken' }, { pty: 'null' }, { pty: '[]' }, { pty: '7' }, { pty: '"text"' },
    { pty: JSON.stringify({ partyId: trap, queueId: trap, summoners: trap, maxPlayers: trap }) }, { pty: JSON.stringify({ partyId: 7, queueId: [450], summoners: 'abc', maxPlayers: 'many' }) }, { pty: '{"queueId":-1,"maxPlayers":2.5}' }]) assert.deepEqual(lobbyOf(lol), none, JSON.stringify(lol));
  assert.equal(say({ gameStatus: 'hosting_NORMAL', pty: JSON.stringify({ queueId: 400, summoners: [1], maxPlayers: trap }) }), 'Lobby · Draft');
  assert.equal(say({ gameStatus: 'inQueue', gameQueueType: 'CLASH', pty: JSON.stringify({ queueId: trap }) }), 'In queue · Clash');
});

test('a lobby and a search never borrow the queue of the last game, which stays in the status', () => {
  const lastGame = { queueId: '2400', gameMode: 'KIWI', gameQueueType: '' }; // as your own status looks after a game
  assert.equal(say({ ...lastGame, gameStatus: 'hosting_NORMAL' }), 'Lobby');
  assert.equal(say({ ...lastGame, gameStatus: 'inQueue' }), 'In queue');
  assert.equal(say({ ...lastGame, gameStatus: 'inQueue', pty: '{"queueId":420,"summoners":[1],"maxPlayers":2}' }), 'In queue');
  assert.equal(say({ ...lastGame, gameStatus: 'inQueue', gameQueueType: 'RANKED_SOLO_5x5' }), 'In queue · Solo/Duo');
  assert.equal(say({ gameStatus: 'inQueue', queueId: '400', gameMode: 'CLASSIC', gameQueueType: 'NORMAL' }), 'In queue · Draft');
});

test('a queue nobody has a name for: the state alone', () => {
  assert.equal(say({ gameStatus: 'inGame', timeStamp: NOW - 60_000 }), 'In game · 1:00');
  assert.deepEqual(['championSelect', 'inQueue', 'hosting_X'].map((gameStatus) => say({ gameStatus })), ['Champ select', 'In queue', 'Lobby']);
});

test('everything else stays as the client writes it', () => {
  for (const lol of [undefined, null, {}, { gameStatus: 'outOfGame', queueId: '2400', gameMode: 'KIWI' }, { gameStatus: 'spectating' }]) assert.equal(say(lol), null);
  for (const more of [{ product: 'valorant' }, { product: undefined }, { availability: 'offline' }]) assert.equal(say({ gameStatus: 'inGame', queueId: '450', gameMode: 'ARAM' }, more), null);
});

test('news about a Clash tournament stays, unless the friend is playing', () => {
  const clash = { clashTournamentState: 'BRACKET', queueId: '700', gameQueueType: 'CLASH' };
  assert.equal(say({ ...clash, gameStatus: 'hosting_CLASH' }), null);
  assert.equal(say({ ...clash, gameStatus: 'inQueue' }), null);
  assert.equal(say({ ...clash, gameStatus: 'inGame' }), 'Clash');
  assert.equal(say({ ...clash, gameStatus: 'inQueue', clashTournamentState: 'NONE' }), 'In queue · Clash');
});

test('names for queues: number and kind first, then the mode, then the client\'s own name', () => {
  const name = (queueId, gameMode, gameQueueType) => queueName({ queueId, gameMode, gameQueueType }, QUEUES);
  assert.deepEqual([name('440', 'CLASSIC', 'RANKED_FLEX_SR'), name(400, 'CLASSIC', 'NORMAL'), name('430', 'CLASSIC', 'NORMAL'), name(490, 'CLASSIC', 'NORMAL'), name(1700, 'CHERRY'), name(890, 'SWIFTPLAY', 'RIOTSCRIPT_BOT')],
    ['Flex', 'Draft', 'Blind', 'Quickplay', 'Arena', 'Co-op vs. AI']);
  assert.deepEqual([name(1100, 'TFT', 'RANKED_TFT'), name(1160, 'TFT', 'RANKED_TFT_DOUBLE_UP'), name(1090, 'TFT', 'NORMAL_TFT'), name(720, 'ARAM', 'ARAM_CLASH'), name(3140, 'PRACTICETOOL', 'NORMAL')], ['TFT Ranked', 'TFT Double Up', 'TFT', 'Clash', 'Practice Tool']);
  assert.deepEqual([name(3110, 'CLASSIC', 'NORMAL'), name(4700, 'CLASSIC', 'NORMAL'), name()], ['Custom', 'Yeni Mod', '']);
  assert.equal(queueName({ queueId: 2400 }, QUEUES), 'ARAM: Mayhem', 'the number alone is enough if the client knows the queue');
  assert.equal(queueName({ gameMode: 'constructor', gameQueueType: '__proto__' }), '', 'a status is somebody else\'s text');
});

test('the friend behind a row: by name, by picture if two share it, else nobody', () => {
  const ashe = { gameName: 'Ashe', icon: 1 }, twin = { gameName: 'Ashe', icon: 2 }, lux = { gameName: 'Lux', icon: 1 };
  const row = (name, icon) => ({ name, picture: `https://127.0.0.1:5000/lol-game-data/assets/v1/profile-icons/${icon}.jpg` });
  assert.equal(friendBehind(row('Lux', 9), [ashe, twin, lux]), lux);
  assert.equal(friendBehind(row('Ashe', 2), [ashe, twin, lux]), twin);
  assert.equal(friendBehind(row('Ashe', 9), [ashe, twin]), null);
  assert.equal(friendBehind(row('Ashe', 1), [ashe, { ...twin, icon: 1 }]), null);
  assert.equal(friendBehind(row('Nobody', 1), [ashe]), null);
  assert.equal(friendBehind({ name: '', picture: '' }, [{ gameName: '', icon: 1 }]), null);
});

test('as a real friend looked in the client (patch 26.24, 24 Dec 2026), from one game to the next', () => {
  const custom = { queueId: '3270', gameMode: 'KIWI', gameId: '1', timeStamp: String(NOW - 158_000) };
  const ranked = { queueId: '420', gameMode: 'CLASSIC', gameQueueType: 'RANKED_SOLO_5x5', gameId: '1', timeStamp: String(NOW - 3000) };
  assert.deepEqual([
    say({ ...custom, gameStatus: 'inGame', gameQueueType: 'NONE' }, { availability: 'dnd' }),
    say({ ...custom, gameStatus: 'outOfGame', gameQueueType: '' }),
    say({ ...ranked, gameStatus: 'hosting_RANKED_SOLO_5x5' }),
    say({ ...ranked, gameStatus: 'outOfGame' }),
    say({ ...ranked, gameStatus: 'inQueue' }, { availability: 'dnd' }),
    say({ ...ranked, gameStatus: 'championSelect' }, { availability: 'dnd' }),
  ], ['ARAM: Mayhem · 2:38', null, 'Lobby · Solo/Duo', null, 'In queue · Solo/Duo', 'Champ select · Solo/Duo']);
});
