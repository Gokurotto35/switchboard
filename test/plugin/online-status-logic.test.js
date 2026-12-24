import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STATUSES, createStatusKeeper, statusOf } from '../../plugin/modules/onlineStatusLogic.js';

const keeper = (saved) => {
  const sent = [];
  let ms = 0;
  let timers = [];
  const rules = createStatusKeeper({
    settings: () => ({ enabled: true, ...saved }),
    send: (status) => { sent.push(status); },
    now: () => ms,
    later(run, wait) { const timer = { at: ms + wait, run }; timers.push(timer); return timer; },
    cancel(timer) { timers = timers.filter((each) => each !== timer); },
  });
  /** Time goes by, and what is due runs. */
  const pass = (wait) => {
    const end = ms + wait;
    for (;;) {
      const [next] = timers.filter(({ at }) => at <= end).sort((a, b) => a.at - b.at);
      if (!next) break;
      timers = timers.filter((each) => each !== next);
      ms = next.at;
      next.run();
    }
    ms = end;
  };
  return { sent, rules, pass };
};
const shown = (availability) => ({ availability });
const PLAYING = ['Matchmaking', 'ReadyCheck', 'ChampSelect', 'GameStart', 'InProgress', 'Reconnect'];

test('puts a chosen status back when the client has changed it', () => {
  for (const status of ['away', 'dnd', 'mobile', 'offline']) {
    const { rules, sent } = keeper({ status });
    rules.check(shown(status), 'None');
    assert.deepEqual(sent, []);
    rules.check(shown('chat'), 'EndOfGame');
    assert.deepEqual(sent, [status]);
  }
});

test('Online is what the client does anyway: nothing is put back', () => {
  const { rules, sent } = keeper({ status: 'chat' });
  rules.check(shown('away'), 'None');
  rules.check(shown('dnd'), 'InProgress');
  assert.deepEqual(sent, []);
});

test('from the queue to the end of the game only Mobile and Offline hold', () => {
  const playing = (status, phase) => { const { rules, sent } = keeper({ status }); rules.check(shown('dnd'), phase); return sent; };
  for (const phase of PLAYING) assert.deepEqual([playing('offline', phase), playing('mobile', phase), playing('away', phase)], [['offline'], ['mobile'], []], phase);
});

test('the client may say In Game before the game phase, and take it back after it: Away waits for that', () => {
  const { rules, sent } = keeper({ status: 'away' });
  rules.check(shown('dnd'), 'Lobby');
  rules.check(shown('dnd'), 'EndOfGame');
  assert.deepEqual(sent, []);
  rules.check(shown('chat'), 'EndOfGame');
  assert.deepEqual(sent, ['away']);
});

test('one change by the client costs one try, whatever else comes in before it does as told', () => {
  const { rules, sent, pass } = keeper({ status: 'offline' });
  rules.check(shown('dnd'), 'ReadyCheck');
  rules.check(shown('dnd'), 'ChampSelect'); // the phase, before the client shows Offline
  pass(200);
  rules.check(shown('offline'), 'ChampSelect');
  pass(120_000);
  assert.deepEqual(sent, ['offline']);
});

test('once it has done as told, its next change is answered at once', () => {
  const { rules, sent, pass } = keeper({ status: 'offline' });
  rules.check(shown('dnd'), 'GameStart');
  pass(50);
  rules.check(shown('offline'), 'GameStart');
  pass(50);
  rules.check(shown('dnd'), 'InProgress');
  assert.equal(sent.length, 2);
});

test('it did not do as told: one more try after a moment', () => {
  const { rules, sent, pass } = keeper({ status: 'offline' });
  rules.check(shown('dnd'), 'ReadyCheck');
  rules.check(shown('dnd'), 'ChampSelect');
  pass(900);
  assert.equal(sent.length, 1);
  pass(200);
  assert.equal(sent.length, 2);
  pass(120_000);
  assert.equal(sent.length, 2, 'and then it waits for news');
});

test('three tries a minute; the next one comes by itself when the minute is over, without any news', () => {
  const { rules, sent, pass } = keeper({ status: 'offline' });
  for (const phase of ['ReadyCheck', 'ChampSelect', 'GameStart']) { rules.check(shown('dnd'), phase); rules.check(shown('offline'), phase); pass(5000); }
  assert.equal(sent.length, 3);
  rules.check(shown('dnd'), 'InProgress');
  pass(44_000); // 59 seconds after the first
  assert.equal(sent.length, 3);
  pass(2000);
  assert.equal(sent.length, 4);
});

test('a client that insists is never answered more often than that', () => {
  const { rules, sent, pass } = keeper({ status: 'offline' });
  for (let i = 0; i < 590; i += 1) { rules.check(shown('away'), 'None'); pass(500); } // a little less than five minutes
  assert.equal(sent.length, 5 * 3);
});

test('switched off, chat not there yet, or a damaged setting: nothing is sent', () => {
  for (const [saved, me] of [[{ enabled: false, status: 'offline' }, shown('chat')], [{ status: 'offline' }, null], [{ status: 'abc' }, shown('away')], [{}, shown('away')]]) {
    const { rules, sent } = keeper(saved);
    rules.check(me, 'None');
    assert.deepEqual(sent, [], JSON.stringify(saved));
  }
});

test('your own choice goes out at once, also while a try is waiting, and the tries start again', () => {
  const { rules, sent, pass } = keeper({ status: 'offline' });
  for (let i = 0; i < 4; i += 1) { rules.check(shown('away'), 'None'); pass(1000); }
  rules.choose('mobile', 'None');
  assert.deepEqual(sent, ['offline', 'offline', 'offline', 'mobile']);
  pass(1000);
  rules.check(shown('away'), 'None');
  assert.equal(sent.length, 5);
});

test('after stop() nothing goes out any more, and a new start need not wait', () => {
  const { rules, sent, pass } = keeper({ status: 'offline' });
  rules.check(shown('dnd'), 'ReadyCheck');
  rules.check(shown('dnd'), 'ChampSelect');
  rules.stop();
  pass(120_000);
  assert.equal(sent.length, 1);
  rules.check(shown('dnd'), 'InProgress'); rules.stop(); rules.check(shown('dnd'), 'InProgress');
  assert.equal(sent.length, 3);
});

test('Online chosen in the queue or in a game is In Game, as without the hub', () => {
  for (const phase of PLAYING) { const { rules, sent } = keeper({}); rules.choose('chat', phase); assert.deepEqual(sent, ['dnd'], phase); }
  const { rules, sent } = keeper({});
  rules.choose('chat', 'Lobby');
  assert.deepEqual(sent, ['chat']);
});

test('the five statuses; anything else saved counts as Online', () => {
  assert.deepEqual(STATUSES.map(({ value, label }) => `${value}: ${label}`), ['chat: Online', 'away: Away', 'dnd: Do Not Disturb', 'mobile: Mobile', 'offline: Offline']);
  assert.deepEqual(['away', 'abc', undefined, null].map(statusOf), ['away', 'chat', 'chat', 'chat']);
});
