// Settings Profiles, at work in the real hub: your own settings come back after a game.
import assert from 'node:assert/strict';
import { PHASE, inHub, notes } from '../hub-page.mjs';

const GAME = '/lol-game-settings/v1/game-settings';
const YOURS = { Volume: { MasterVolume: 0.9 } };
const IN_GAME = { settingsProfiles: { enabled: true, backup: { data: { game: YOURS, input: {} }, takenAt: 1 } } };

export default [
  ['Settings Profiles: a game ends in several steps within a second, your settings are put back once', inHub(IN_GAME, { [PHASE]: 'InProgress', [GAME]: YOURS }, async (hub) => {
    let written;
    hub.after[`PATCH ${GAME}`] = () => new Promise((resolve) => { written = resolve; }); // the client takes its time
    for (const phase of ['WaitingForStats', 'PreEndOfGame', 'EndOfGame']) await hub.emit(PHASE, phase);
    await hub.wait(200);
    hub.after[`PATCH ${GAME}`] = null;
    written();
    await hub.until(() => document.querySelector('.ah-toast'));
    await hub.wait(300);
    assert.deepEqual(await notes(hub), ['Your settings were restored']);
    assert.deepEqual(hub.sent, [[`PATCH ${GAME}`, YOURS]]);
    assert.equal((await hub.saved()).settingsProfiles.backup, null);
  })],
  ['Settings Profiles: the client refuses to take them back, the next step of the game tries again', inHub(IN_GAME, { [PHASE]: 'InProgress', [GAME]: YOURS }, async (hub) => {
    hub.refused.add(`PATCH ${GAME}`);
    await hub.emit(PHASE, 'WaitingForStats');
    await hub.until(() => document.querySelector('.ah-toast.error'));
    hub.refused.clear();
    await hub.emit(PHASE, 'EndOfGame');
    await hub.until(() => document.querySelector('.ah-toast.success'));
    assert.equal((await hub.saved()).settingsProfiles.backup, null);
  })],
];
