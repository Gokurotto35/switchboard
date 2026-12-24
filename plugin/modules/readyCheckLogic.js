// Auto Accept's rules, without the client: when to accept, when to stop, when to leave the queue.

export const MAX_DELAY = 9; // seconds; the client's own countdown is 10.7 long, and accepting takes a moment too

/** Seconds to wait before accepting. Anything damaged counts as 0. */
export const delayOf = (saved) => (Number(saved) > 0 ? Math.min(Number(saved), MAX_DELAY) : 0);

/**
 * @param settings   () → { enabled, delay, exitOnDecline, exitOnDodge } as they are now
 * @param accept     accepts the match
 * @param leaveQueue ('exitOnDecline' | 'exitOnDodge') leaves the queue; it gets the setting that asks for it
 * @param after      (ms, run) → a function that calls it off
 */
export function createReadyCheck({ settings, accept, leaveQueue, after }) {
  let handled = false; // the open ready check: accepted, counting down, or stopped by you
  let left = false; // the queue was left because of the failed one
  let callOff = null; // ends the countdown while one is running
  const dodges = new Set(); // notices already seen: the client repeats the whole list

  function cancel() {
    if (!callOff) return false;
    callOff();
    callOff = null;
    return true;
  }

  function start() {
    handled = true;
    const delay = delayOf(settings().delay);
    if (!delay) { accept(); return; }
    callOff = after(delay * 1000, () => {
      callOff = null;
      if (settings().enabled) accept();
    });
  }

  return {
    /** Every change of the ready check: { state, playerResponse, suppressUx }, or null when there is none. */
    check(data) {
      const { state, playerResponse, suppressUx } = data || {}; // suppressUx: not shown, the client answers it by itself (custom games)
      const failed = state === 'StrangerNotReady'; // with PartyNotReady the client takes your party out of the queue by itself
      if (state === 'InProgress' && playerResponse === 'None' && !suppressUx) {
        if (!handled && settings().enabled) start();
      } else {
        cancel(); // answered or over
        handled = false;
      }
      if (failed && !left && settings().enabled && settings().exitOnDecline && playerResponse !== 'Declined') leaveQueue('exitOnDecline');
      left = failed;
    },
    /** Every change of the lobby's notices. */
    notices(list) {
      for (const { notificationId, notificationReason } of list || []) {
        if (notificationReason !== 'StrangerDodged' || dodges.has(notificationId)) continue;
        dodges.add(notificationId);
        if (settings().enabled && settings().exitOnDodge) leaveQueue('exitOnDodge');
      }
    },
    /** Stops the countdown for this match; false when none is running. */
    cancel,
  };
}

const LOOK_EVERY_MS = 250;
const LOOKS = 40; // ten seconds

/**
 * When a match falls through, the client puts you back in the queue by itself, a moment later.
 * Waits for that and leaves the queue then.
 * @param phase  () → what the client is doing; 'Matchmaking' in the queue
 * @param leave  () leaves the queue, fails if the client refuses
 * @param wanted () → false as soon as you do not want to leave any more
 * @param sleep  (ms)
 * @returns 'left', 'not back' (in the queue, so nothing to leave), 'not wanted' or 'refused'
 */
export async function leaveWhenBack({ phase, leave, wanted, sleep }) {
  let refused = false;
  for (let looks = 0; looks < LOOKS; looks += 1) {
    if (!wanted()) return 'not wanted';
    if (await phase() === 'Matchmaking') {
      try {
        await leave();
        return 'left';
      } catch (_) { refused = true; }
    }
    await sleep(LOOK_EVERY_MS);
  }
  return refused ? 'refused' : 'not back';
}
