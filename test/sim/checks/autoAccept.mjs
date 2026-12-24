// Auto Accept, at work in the real hub.
import assert from 'node:assert/strict';
import { PHASE, flip, inHub, labels, notes, openPageOf } from '../hub-page.mjs';

const PANIC = { global: { panicKey: 'F2' } };
const CHECK = '/lol-matchmaking/v1/ready-check';
const ACCEPT = 'POST /lol-matchmaking/v1/ready-check/accept';
const LEAVE = 'DELETE /lol-lobby/v2/lobby/matchmaking/search';
const NOTICES = '/lol-lobby/v2/notifications';
const DODGE = [{ notificationId: 'a', notificationReason: 'StrangerDodged' }];
const OPEN = { state: 'InProgress', playerResponse: 'None' };
const auto = (values, checks) => inHub({ autoAccept: { enabled: true, delay: 0, ...values }, ...PANIC }, {}, checks);
/** The client opens its queue pop, and later closes it. */
const openPop = (hub) => hub.eval(async () => {
  const domNode = document.createElement('div');
  domNode.innerHTML = '<div><div class="ready-check-root-element">Match found</div></div>';
  window.pop = window.sim.windows.add({ show: true, domNode });
  await new Promise((ok) => setTimeout(ok, 50));
});
const closePop = (hub) => hub.eval(() => { window.sim.windows.remove(window.pop); });
const popShows = (hub) => hub.eval(() => Boolean(document.querySelector('.ready-check-root-element')));
export default [
  ['Auto Accept: its page shows the saved values and saves under the same names', inHub({ autoAccept: { enabled: true, delay: 2.5, exitOnDecline: true }, ...PANIC }, {}, async (hub) => {
    await openPageOf(hub, 'Auto Accept');
    assert.deepEqual(await labels(hub), [
      ['Enable Auto Accept', 'true'], ['Wait before accepting (seconds, at most 9)', '2.5'],
      ['Leave the queue when someone does not accept', 'true'], ['Leave the queue when someone dodges', 'false'],
      ['Hide the queue pop', 'false'], ['Panic key (press it in the client during the wait, and the match is left to you)', 'F2'],
    ]);
    await flip(hub, 'Hide the queue pop'); await flip(hub, 'Leave the queue when someone dodges'); await flip(hub, 'Leave the queue when someone does not accept');
    await hub.eval(() => document.querySelector('.ah-number').select());
    await hub.type('4'); await hub.key('Enter');
    await hub.click('.ah-key'); await hub.key('Shift'); await hub.key('F7');
    const { autoAccept: saved, global } = await hub.saved();
    assert.deepEqual(saved, { enabled: true, delay: 4, exitOnDecline: false, exitOnDodge: true, hideReadyCheck: true });
    assert.deepEqual(global, { panicKey: 'F7' });
    await hub.click('.ah-m-list .ah-m-tab', 'Arena God Tracker'); await hub.click('.ah-m-list .ah-m-tab', 'Auto Accept');
    assert.deepEqual((await labels(hub)).map(([, value]) => value), ['true', '4', 'false', 'true', 'true', 'F7'], 'and shows them when you come back');
  })],
  ['Auto Accept: a new panic key is saved; Escape, a click elsewhere and closing the hub keep the old one', auto({}, async (hub) => {
    const panicKey = () => hub.eval(() => window.sim.saved().global.panicKey);
    const button = () => hub.eval(() => document.querySelector('.ah-m-page:not([hidden]) .ah-key').textContent);
    await openPageOf(hub, 'Auto Accept');
    assert.equal(await button(), 'F2');
    await hub.click('.ah-key');
    await hub.key('F4');
    assert.equal(await panicKey(), 'F4');
    assert.equal(await button(), 'F4');
    await hub.click('.ah-key');
    await hub.key('Escape');
    assert.equal(await hub.isOpen(), true, 'Escape only ends the choosing');
    assert.equal(await button(), 'F4');
    await hub.click('.ah-key');
    await hub.click('.ah-m-page:not([hidden]) h2');
    await hub.click('.ah-key');
    await hub.clickAt(8, 8); // outside: closes the hub
    assert.equal(await hub.isOpen(), false);
    await hub.eval(() => { const chat = document.createElement('input'); chat.id = 'chat'; document.body.append(chat); chat.focus(); });
    await hub.type('hey');
    assert.equal(await hub.eval(() => document.getElementById('chat').value), 'hey', 'nothing is swallowed afterwards');
    assert.equal(await panicKey(), 'F4');
  })],
  ['Auto Accept: accepts a ready check, once', auto({}, async (hub) => {
    await hub.emit(CHECK, OPEN); await hub.emit(CHECK, OPEN); await hub.wait(200);
    assert.deepEqual(hub.writes, [ACCEPT]);
    assert.deepEqual(await notes(hub), []);
  })],
  ['Auto Accept: accepts after the delay; the panic key stops that and says so; it does nothing else', auto({ delay: 0.5 }, async (hub) => {
    await hub.emit(CHECK, OPEN); await hub.wait(250);
    assert.deepEqual(hub.writes, []);
    await hub.key('F2'); await hub.wait(500);
    assert.deepEqual(hub.writes, []);
    assert.deepEqual(await notes(hub), ['Auto Accept leaves this match to you.']);
    await hub.key('F2');
    assert.equal((await notes(hub)).length, 1, 'no countdown, no message');
    await hub.emit(CHECK, null, 'Delete'); await hub.emit(CHECK, OPEN); await hub.wait(800);
    assert.deepEqual(hub.writes, [ACCEPT], 'the next match');
  })],
  ['Auto Accept: you decline by hand during the delay: nothing is sent', auto({ delay: 0.5 }, async (hub) => {
    await hub.emit(CHECK, OPEN); await hub.wait(100);
    await hub.emit(CHECK, { ...OPEN, playerResponse: 'Declined' }); await hub.wait(700);
    assert.deepEqual(hub.writes, []);
  })],
  ['Auto Accept: switched off during the delay: nothing is sent; switched on again: it works', auto({ delay: 0.5 }, async (hub) => {
    await openPageOf(hub, 'Auto Accept');
    await hub.emit(CHECK, OPEN); await hub.wait(50);
    await flip(hub, 'Enable Auto Accept'); await hub.wait(700);
    assert.deepEqual(hub.writes, []);
    await flip(hub, 'Enable Auto Accept'); await hub.emit(CHECK, OPEN); await hub.wait(700);
    assert.deepEqual(hub.writes, [ACCEPT]);
  })],
  ['Auto Accept: a one-letter panic key types in a text box and stops the countdown anywhere else, also with Caps Lock on', inHub({ autoAccept: { enabled: true, delay: 0.5 }, global: { panicKey: 'x' } }, {}, async (hub) => {
    await hub.eval(() => { const chat = document.createElement('input'); chat.id = 'chat'; document.body.append(chat); chat.focus(); });
    await hub.emit(CHECK, OPEN); await hub.wait(50); await hub.type('x'); await hub.wait(700);
    assert.equal(await hub.eval(() => document.getElementById('chat').value), 'x');
    assert.deepEqual(hub.writes, [ACCEPT]);
    await hub.eval(() => document.getElementById('chat').blur());
    await hub.emit(CHECK, null, 'Delete'); await hub.emit(CHECK, OPEN); await hub.wait(50); await hub.key('X', ['Shift']); await hub.wait(700);
    assert.deepEqual(hub.writes, [ACCEPT]);
  })],
  ['Auto Accept: the client refuses: it says so, but only while the match still waits for you', auto({}, async (hub) => {
    hub.refused.add(ACCEPT); hub.answers[CHECK] = OPEN;
    await hub.emit(CHECK, OPEN); await hub.wait(200);
    assert.deepEqual(await notes(hub), ['Auto Accept could not accept the match.']);
    hub.answers[CHECK] = { ...OPEN, playerResponse: 'Accepted' };
    await hub.emit(CHECK, null, 'Delete'); await hub.emit(CHECK, OPEN); await hub.wait(200);
    assert.equal((await notes(hub)).length, 1);
  })],
  ['Auto Accept: hides the queue pop only if you chose that and it is on', async () => {
    for (const [values, shows] of [[{ hideReadyCheck: true }, false], [{}, true], [{ enabled: false, hideReadyCheck: true }, true]]) {
      await auto(values, async (hub) => { await openPop(hub); assert.equal(await popShows(hub), shows, JSON.stringify(values)); })();
    }
  }],
  ['Auto Accept: a hidden queue pop comes back when the panic key leaves the match to you; the next one is hidden again', auto({ delay: 5, hideReadyCheck: true }, async (hub) => {
    await hub.emit(CHECK, OPEN); await openPop(hub);
    assert.equal(await popShows(hub), false);
    await hub.key('F2'); await hub.wait(50);
    assert.equal(await popShows(hub), true);
    await hub.emit(CHECK, { ...OPEN, playerResponse: 'Accepted' }); await hub.wait(50);
    assert.equal(await popShows(hub), true, 'it stays until the client closes it');
    await closePop(hub); await hub.emit(CHECK, null, 'Delete'); await hub.wait(50);
    assert.equal(await popShows(hub), false);
    await hub.emit(CHECK, OPEN); await openPop(hub);
    assert.equal(await popShows(hub), false);
    assert.deepEqual(hub.writes, []);
  })],
  ['Auto Accept: a hidden queue pop comes back when the client refuses', auto({ hideReadyCheck: true }, async (hub) => {
    hub.refused.add(ACCEPT); hub.answers[CHECK] = OPEN;
    await openPop(hub);
    assert.equal(await popShows(hub), false);
    await hub.emit(CHECK, OPEN); await hub.wait(200);
    assert.equal(await popShows(hub), true);
  })],
  ['Auto Accept: a hidden queue pop comes back when you switch Auto Accept off during the wait', auto({ delay: 5, hideReadyCheck: true }, async (hub) => {
    await openPageOf(hub, 'Auto Accept');
    await openPop(hub); await hub.emit(CHECK, OPEN); await hub.wait(50);
    assert.equal(await popShows(hub), false);
    await flip(hub, 'Enable Auto Accept'); await hub.wait(50);
    assert.equal(await popShows(hub), true);
  })],
  ['Auto Accept: someone does not accept: leaves the queue as soon as you are back in it', auto({ exitOnDecline: true }, async (hub) => {
    hub.answers[PHASE] = 'ReadyCheck';
    await hub.emit(CHECK, { state: 'StrangerNotReady', playerResponse: 'Accepted' }); await hub.wait(600);
    assert.deepEqual(hub.writes, [], 'there is no queue to leave yet');
    hub.answers[PHASE] = 'Matchmaking'; await hub.wait(600);
    assert.deepEqual(hub.writes, [LEAVE]);
  })],
  ['Auto Accept: a dodge: leaves the queue, and tries again when the client refuses', auto({ exitOnDodge: true }, async (hub) => {
    hub.answers[PHASE] = 'Matchmaking'; hub.refused.add(LEAVE);
    await hub.emit(NOTICES, DODGE); await hub.wait(600);
    const refused = hub.writes.length;
    assert.ok(refused > 1, `${refused} tries`);
    hub.refused.clear(); await hub.wait(600);
    assert.deepEqual(hub.writes, Array(refused + 1).fill(LEAVE), 'and then it is done');
  })],
  ['Auto Accept: you change your mind before the queue is back: you stay in it', async () => {
    for (const name of ['Leave the queue when someone dodges', 'Enable Auto Accept']) {
      await auto({ exitOnDodge: true }, async (hub) => {
        hub.answers[PHASE] = 'ChampSelect';
        await openPageOf(hub, 'Auto Accept');
        await hub.emit(NOTICES, DODGE); await hub.wait(100); await flip(hub, name);
        hub.answers[PHASE] = 'Matchmaking'; await hub.wait(700);
        assert.deepEqual(hub.writes, [], name);
      })();
    }
  }],
];
