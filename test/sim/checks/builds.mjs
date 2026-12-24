// Builds & Meta, at work in the real hub: the players after a game.
import assert from 'node:assert/strict';
import { PHASE, inHub } from '../hub-page.mjs';

const REGION = '/riotclient/region-locale';
const RESULT = '/lol-end-of-game/v1/eog-stats-block';
const player = (gameName, championId, kills) => ({ gameName, tagLine: 'ABC', puuid: gameName, championId, stats: { CHAMPIONS_KILLED: kills, NUM_DEATHS: 2, ASSISTS: 3 } });
const PLAYED = { localPlayer: { puuid: 'Somebody' }, teams: [{ teamId: 100, players: [player('Somebody', 1, 7)] }, { teamId: 200, players: [player('Lux', 103, 4)] }] };
const afterGame = (region, checks) => inHub({ builds: { enabled: true, postGame: true } }, { [REGION]: region, [RESULT]: PLAYED }, async (hub) => {
  await hub.eval(() => { window.opened = []; window.open = (url) => { window.opened.push(url); }; });
  await hub.emit(PHASE, 'EndOfGame');
  await hub.until(() => document.getElementById('ah-postgame'));
  await checks(hub);
});
const rows = (hub) => hub.eval(() => [...document.querySelectorAll('#ah-postgame .ah-pg-row')].map((row) => [...row.children].map((part) => part.textContent).filter(Boolean)));

export default [
  ['Builds & Meta: after a game every player has a button to op.gg on your server; all of it goes with the next screen', afterGame({ region: 'EUNE' }, async (hub) => {
    assert.deepEqual(await rows(hub), [['Somebody#ABC', '7/2/3', 'op.gg'], ['Lux#ABC', '4/2/3', 'op.gg']]);
    await hub.click('#ah-postgame .ah-pg-team:last-child .ah-pg-opgg');
    assert.deepEqual(await hub.eval(() => window.opened), ['https://op.gg/lol/summoners/eune/Lux-ABC']);
    await hub.emit(PHASE, 'Lobby');
    await hub.until(() => !document.getElementById('ah-postgame'));
  })],
  ['Builds & Meta: the client does not say your server: the players without buttons, instead of links to another one', afterGame({}, async (hub) => {
    assert.deepEqual(await rows(hub), [['Somebody#ABC', '7/2/3'], ['Lux#ABC', '4/2/3']]);
  })],
];
