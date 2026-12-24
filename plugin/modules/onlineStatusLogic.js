// Custom Online Status, the rules: which status goes out, and when one is put back.

export const STATUSES = [
  { value: 'chat', label: 'Online' },
  { value: 'away', label: 'Away' },
  { value: 'dnd', label: 'Do Not Disturb' },
  { value: 'mobile', label: 'Mobile' },
  { value: 'offline', label: 'Offline' },
];
const PLAYING = new Set(['Matchmaking', 'ReadyCheck', 'ChampSelect', 'GameStart', 'InProgress', 'Reconnect']); // the client shows In Game ('dnd') by itself
const HOLDS_IN_A_GAME = new Set(['mobile', 'offline']);
const TRIES = 3; // in a minute
const MINUTE = 60_000;
const MOMENT = 1000; // so long the client may take to show what it was told

/** What is saved, or Online if that makes no sense. */
export const statusOf = (saved) => (STATUSES.some(({ value }) => value === saved) ? saved : 'chat');

/** Online is the client's normal behaviour, so from the queue on it is In Game. */
const toSend = (status, phase) => (status === 'chat' && PLAYING.has(phase) ? 'dnd' : status);

/**
 * settings() → { enabled, status } as saved; send(status) tells the client.
 *   check(me, phase)       whenever the client shows something new for you ({ availability }; null: no chat yet)
 *   choose(status, phase)  you picked one yourself; returns what send returns
 *   stop()                 forgets what was still to come
 */
export function createStatusKeeper({ settings, send, now = () => performance.now(), later = (run, ms) => setTimeout(run, ms), cancel = (timer) => clearTimeout(timer) }) {
  let tries = []; // when a status went out, in the last minute
  let moment = 0; // until then the last one may still take effect
  let timer = null; // a try that has to wait

  function tell(status) {
    tries.push(now());
    moment = now() + MOMENT;
    return send(status);
  }

  /** How long the next try has to wait: the last one gets its moment, and three in a minute are enough. */
  function pause() {
    const time = now();
    tries = tries.filter((at) => time - at < MINUTE);
    return Math.max(moment, tries.length < TRIES ? 0 : tries[0] + MINUTE) - time;
  }

  function check(me, phase) {
    cancel(timer);
    const { enabled, status } = settings();
    const wanted = statusOf(status);
    if (me && me.availability === wanted) moment = 0; // done as told
    if (!enabled || !me || wanted === 'chat' || me.availability === wanted) return;
    const inGame = PLAYING.has(phase) || me.availability === 'dnd'; // the status can come before the phase, and stay a little longer
    if (inGame && !HOLDS_IN_A_GAME.has(wanted)) return;
    const wait = pause();
    if (wait > 0) {
      timer = later(() => check(me, phase), wait); // unless there is news before that
      return;
    }
    tell(wanted);
  }

  function stop() {
    cancel(timer);
    tries = [];
    moment = 0;
  }

  return {
    check,
    choose(status, phase) {
      stop();
      return tell(toSend(status, phase));
    },
    stop,
  };
}
