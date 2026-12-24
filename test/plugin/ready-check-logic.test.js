// Auto Accept's rules, without the client.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReadyCheck, leaveWhenBack } from '../../plugin/modules/readyCheckLogic.js';

const OPEN = { state: 'InProgress', playerResponse: 'None' };
const answered = (playerResponse) => ({ state: 'InProgress', playerResponse });

function setup(saved = {}) {
  const settings = { enabled: true, delay: 0, exitOnDecline: false, exitOnDodge: false, ...saved };
  const did = [];
  const timers = [];
  const rules = createReadyCheck({
    settings: () => settings,
    accept: () => did.push('accept'),
    leaveQueue: (option) => did.push(option),
    after(ms, run) {
      const timer = { ms, run };
      timers.push(timer);
      return () => timers.splice(timers.indexOf(timer), 1);
    },
  });
  return { rules, settings, did, timers, fire: () => timers.splice(0).forEach((timer) => timer.run()) };
}

test('accepts an open ready check once: at once, or after the delay', () => {
  const now = setup();
  now.rules.check(OPEN); now.rules.check(OPEN);
  assert.deepEqual(now.did, ['accept']);
  const later = setup({ delay: 2.5 });
  later.rules.check(OPEN); later.rules.check(OPEN);
  assert.deepEqual([later.timers.map((t) => t.ms), later.did], [[2500], []]);
  later.fire();
  assert.deepEqual(later.did, ['accept']);
});

test('a ready check that the client does not show is left alone: it answers that one by itself, in a custom game', () => {
  const { rules, did } = setup();
  rules.check({ ...OPEN, suppressUx: true });
  assert.deepEqual(did, []);
  rules.check({ ...OPEN, suppressUx: false });
  assert.deepEqual(did, ['accept'], 'shown after all');
});

test('you answer by hand or the check ends during the delay: nothing is sent', () => {
  for (const next of [answered('Declined'), answered('Accepted'), { state: 'StrangerNotReady', playerResponse: 'None' }, null]) {
    const { rules, did, fire } = setup({ delay: 3 });
    rules.check(OPEN); rules.check(next); fire();
    assert.deepEqual(did, [], JSON.stringify(next));
  }
});

test('the next ready check is accepted again, however the last one ended', () => {
  for (const between of [null, answered('Accepted'), { state: 'StrangerNotReady', playerResponse: 'Accepted' }]) {
    const { rules, did } = setup();
    rules.check(OPEN); rules.check(between); rules.check(OPEN);
    assert.deepEqual(did, ['accept', 'accept'], JSON.stringify(between));
  }
});

test('cancel stops this countdown only, and says whether there was one', () => {
  const { rules, did, fire } = setup({ delay: 3 });
  assert.equal(rules.cancel(), false);
  rules.check(OPEN);
  assert.equal(rules.cancel(), true);
  rules.check(OPEN); fire();
  assert.deepEqual(did, []);
  rules.check(null); rules.check(OPEN); fire();
  assert.deepEqual(did, ['accept']);
});

test('switched off, also during the delay: nothing is sent; switched on in time: accepted', () => {
  const off = setup({ delay: 3 });
  off.rules.check(OPEN); off.settings.enabled = false; off.fire();
  assert.deepEqual(off.did, []);
  const on = setup({ enabled: false });
  on.rules.check(OPEN);
  assert.deepEqual(on.did, []);
  on.settings.enabled = true; on.rules.check(OPEN);
  assert.deepEqual(on.did, ['accept']);
});

test('a damaged delay counts as 0, a too long one as 9 seconds', () => {
  for (const delay of ['abc', -1, undefined, null, NaN]) {
    const { rules, did } = setup({ delay });
    rules.check(OPEN);
    assert.deepEqual(did, ['accept'], String(delay));
  }
  const long = setup({ delay: 99 });
  long.rules.check(OPEN);
  assert.deepEqual(long.timers.map((t) => t.ms), [9000]);
});

test('someone else did not accept: leaves the queue once, only if you chose that', () => {
  const states = (...list) => list.map((state) => ({ state, playerResponse: 'Accepted' }));
  const run = (saved, list) => { const { rules, did } = setup(saved); for (const data of list) rules.check(data); return did; };
  assert.deepEqual(run({ exitOnDecline: true }, states('InProgress', 'StrangerNotReady', 'StrangerNotReady')), ['exitOnDecline']);
  assert.deepEqual(run({ exitOnDecline: true }, states('InProgress', 'PartyNotReady')), [], 'somebody of your party: you are out of the queue already');
  assert.deepEqual(run({ exitOnDecline: true }, states('StrangerNotReady', 'InProgress', 'StrangerNotReady')), ['exitOnDecline', 'exitOnDecline'], 'the next one counts again');
  assert.deepEqual(run({ exitOnDecline: true }, states('InProgress', 'EveryoneReady')), []);
  assert.deepEqual(run({}, states('InProgress', 'StrangerNotReady')), []);
  assert.deepEqual(run({ exitOnDecline: true, enabled: false }, states('InProgress', 'StrangerNotReady')), []);
  assert.deepEqual(run({ exitOnDecline: true }, [answered('Declined'), { state: 'StrangerNotReady', playerResponse: 'Declined' }]), [], 'you declined yourself');
});

test('a dodge: leaves the queue once per notice, only if you chose that', () => {
  const notice = (notificationReason, notificationId = 'a') => ({ notificationId, notificationReason });
  const run = (saved, ...lists) => { const { rules, did } = setup(saved); for (const list of lists) rules.notices(list); return did; };
  const dodged = [notice('StrangerDodged')];
  assert.deepEqual(run({ exitOnDodge: true }, dodged, dodged, [], null), ['exitOnDodge']);
  assert.deepEqual(run({ exitOnDodge: true }, dodged, [notice('StrangerDodged', 'b')]), ['exitOnDodge', 'exitOnDodge']);
  assert.deepEqual(run({ exitOnDodge: true }, [notice('PartyDodged')]), []);
  assert.deepEqual(run({}, dodged), []);
  assert.deepEqual(run({ exitOnDodge: true, enabled: false }, dodged), []);
});

// The client puts you back in the queue by itself; `phases` is what it says at each look.
async function leaving(phases, { refusals = 0, wantedFor = Infinity } = {}) {
  const did = [];
  let looks = 0;
  const result = await leaveWhenBack({
    phase: async () => { looks += 1; return phases[Math.min(looks, phases.length) - 1]; },
    leave: async () => { did.push(looks); if (did.length <= refusals) throw new Error('refused'); },
    wanted: () => looks < wantedFor,
    sleep: async () => {},
  });
  return { did, looks, result };
}

test('leaves the queue once you are back in it, not before', async () => {
  assert.deepEqual(await leaving(['ReadyCheck', 'ReadyCheck', 'Matchmaking']), { did: [3], looks: 3, result: 'left' });
  assert.deepEqual(await leaving(['Matchmaking']), { did: [1], looks: 1, result: 'left' });
  assert.deepEqual(await leaving(['Matchmaking'], { refusals: 2 }), { did: [1, 2, 3], looks: 3, result: 'left' });
});

test('gives up after ten seconds, and at once when you do not want it any more', async () => {
  assert.deepEqual(await leaving(['Lobby']), { did: [], looks: 40, result: 'not back' });
  assert.equal((await leaving(['Matchmaking'], { refusals: Infinity })).result, 'refused');
  assert.deepEqual(await leaving(['ReadyCheck', 'ReadyCheck', 'Matchmaking'], { wantedFor: 2 }), { did: [], looks: 2, result: 'not wanted' });
});
