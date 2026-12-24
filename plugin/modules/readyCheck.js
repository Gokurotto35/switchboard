// Auto Accept: answers the ready check for you. The rules are in readyCheckLogic.js.
import { closeWindow, onElement } from '../core/client-ui.js';
import { debug } from '../core/debug.js';
import { lcu } from '../core/lcu.js';
import { store } from '../core/store.js';
import { toast } from '../core/toast.js';
import { MAX_DELAY, createReadyCheck, delayOf, leaveWhenBack } from './readyCheckLogic.js';

const ID = 'autoAccept';
const READY_CHECK = '/lol-matchmaking/v1/ready-check';

const option = (key) => store.get(ID, key);
const isOn = () => Boolean(option('enabled'));
let running = null; // { rules, stops }

// ---------- the queue pop ----------

let putPopBack = null; // while a pop is hidden
let yours = false; // the open match is left to you, so its pop has to be there

function leaveToYou() {
  yours = true;
  if (putPopBack) putPopBack();
  putPopBack = null;
}

function matchIsOver() {
  yours = false;
  putPopBack = null;
}

// ---------- what it does in the client ----------

async function accept() {
  try {
    await lcu.post('/lol-matchmaking/v1/ready-check/accept');
  } catch (error) {
    debug.warn('Auto Accept was refused:', error);
    const { state, playerResponse } = (await lcu.get(READY_CHECK).catch(() => null)) || {};
    if (state !== 'InProgress' || playerResponse !== 'None') return;
    leaveToYou();
    toast.error('Auto Accept could not accept the match.');
  }
}

async function leaveQueue(setting) {
  const mine = running;
  const result = await leaveWhenBack({
    phase: () => lcu.get('/lol-gameflow/v1/gameflow-phase').catch(() => null),
    leave: () => lcu.delete('/lol-lobby/v2/lobby/matchmaking/search'),
    wanted: () => running === mine && Boolean(option(setting)),
    sleep: (ms) => new Promise((ok) => setTimeout(ok, ms)),
  });
  debug.log('Auto Accept leaves the queue:', result);
  if (result === 'refused') toast.error('Auto Accept could not leave the queue.');
}

// ---------- the panic key ----------

const keyName = (event) => (event.key === ' ' ? 'Space' : event.key);
const panicKey = () => String(store.get('global', 'panicKey', 'F2'));
const isPanicKey = (event) => keyName(event).toLowerCase() === panicKey().toLowerCase(); // Caps Lock makes an X of an x
const inTextBox = (event) => {
  const node = event.composedPath()[0];
  return node instanceof HTMLElement && (node.isContentEditable || node.matches('input, textarea'));
};

function onKeydown(event) {
  if (!isPanicKey(event) || (event.key.length === 1 && inTextBox(event)) || !running.rules.cancel()) return;
  event.preventDefault();
  leaveToYou();
  toast.info('Auto Accept leaves this match to you.');
}

// ---------- start and stop ----------

function start() {
  if (running) return;
  matchIsOver(); // whatever is left from before counts no more
  const rules = createReadyCheck({
    settings: () => ({ enabled: isOn(), delay: option('delay'), exitOnDecline: option('exitOnDecline'), exitOnDodge: option('exitOnDodge') }),
    accept,
    leaveQueue,
    after(ms, run) {
      const timer = setTimeout(run, ms);
      return () => clearTimeout(timer);
    },
  });
  window.addEventListener('keydown', onKeydown, true);
  running = {
    rules,
    stops: [
      lcu.observe(READY_CHECK, ({ data, eventType }) => {
        const check = eventType === 'Delete' ? null : data;
        if (!check || check.state !== 'InProgress') matchIsOver();
        rules.check(check);
      }),
      lcu.observe('/lol-lobby/v2/notifications', ({ data }) => rules.notices(data)),
      onElement('.ready-check-root-element', (pop) => { if (option('hideReadyCheck') && !yours) putPopBack = closeWindow(pop); }),
      () => window.removeEventListener('keydown', onKeydown, true),
      rules.cancel,
    ],
  };
}

function stop() {
  if (!running) return;
  if (putPopBack) leaveToYou();
  running.stops.forEach((each) => each());
  running = null;
}

// ---------- its page ----------

const choice = (key, label) => ({ type: 'toggle', label, value: Boolean(option(key)), onChange: (on) => store.set(ID, key, on) });

export function init() {
  window.Switchboard.registerModule({
    id: ID,
    name: 'Auto Accept',
    description: 'Accepts the match for you when your queue pops. If you answer first, it does nothing.',
    settings: [
      { type: 'toggle', primary: true, label: 'Enable Auto Accept', value: isOn(), onChange: (on) => { store.set(ID, 'enabled', on); if (on) start(); else stop(); } },
      { type: 'number', label: `Wait before accepting (seconds, at most ${MAX_DELAY})`, value: delayOf(option('delay')), min: 0, max: MAX_DELAY, step: 0.5, onChange: (seconds) => store.set(ID, 'delay', seconds) },
      choice('exitOnDecline', 'Leave the queue when someone does not accept'),
      choice('exitOnDodge', 'Leave the queue when someone dodges'),
      choice('hideReadyCheck', 'Hide the queue pop'),
      {
        type: 'key',
        label: 'Panic key (press it in the client during the wait, and the match is left to you)',
        value: panicKey(),
        choose(event) {
          if (['Alt', 'AltGraph', 'Control', 'Meta', 'Shift'].includes(event.key)) return null; // held for a key still to come
          store.set('global', 'panicKey', keyName(event));
          return keyName(event);
        },
      },
    ],
  });
}

export function load() { if (isOn()) start(); }
export const unload = stop;
