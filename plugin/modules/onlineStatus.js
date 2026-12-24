// Custom Online Status: friends see the status you choose, until you choose another one. The
// rules are in onlineStatusLogic.js.
import { openMenu } from '../core/client-ui.js';
import { debug } from '../core/debug.js';
import { el } from '../core/dom.js';
import { lcu } from '../core/lcu.js';
import { store } from '../core/store.js';
import { toast } from '../core/toast.js';
import { STATUSES, createStatusKeeper, statusOf } from './onlineStatusLogic.js';

const ID = 'customOnlineStatus';
const ME = '/lol-chat/v1/me';
const CHAT = '/lol-chat/v1/session';
const PHASE = '/lol-gameflow/v1/gameflow-phase';
const ICON = '.lol-social-identity .availability-hitbox'; // your own; a click there switches between Online and Away

const isOn = () => Boolean(store.get(ID, 'enabled'));
const chosen = () => statusOf(store.get(ID, 'status'));
const message = () => String(store.get(ID, 'statusMsg') ?? '').trim();

let running = null; // { stops, leaveChat: a function while chat is there }
let me = null; // what the client shows for you, null while that is unknown
let phase = null;

// ---------- to the client ----------

/** False if the client refused. */
async function send(status) {
  try {
    await lcu.put(ME, { availability: status });
    return true;
  } catch (error) {
    debug.warn(`the status "${status}" was refused:`, error);
    return false;
  }
}

async function sendMessage() {
  if (!message() || (me && me.statusMessage === message())) return;
  try {
    await lcu.put(ME, { statusMessage: message() });
  } catch (error) {
    debug.warn('the status message was refused:', error);
    toast.error(error.status === 451 ? 'The client does not allow this message.' : 'Your message could not be saved.');
  }
}

const keeper = createStatusKeeper({ settings: () => ({ enabled: isOn(), status: chosen() }), send });

// ---------- start and stop ----------

/** Chat is there: your status and message go out, if the client shows something else. */
function enterChat() {
  let first = true;
  running.leaveChat = lcu.follow(ME, (data) => {
    if (!data) return; // no answer yet: the next news about you is enough
    me = data;
    keeper.check(me, phase);
    if (first) sendMessage();
    first = false;
  });
}

function leaveChat() {
  if (running.leaveChat) running.leaveChat();
  running.leaveChat = null;
  me = null;
  keeper.stop();
}

function onSession(session) {
  const chat = Boolean(session) && session.sessionState === 'loaded';
  if (chat === Boolean(running.leaveChat)) return;
  if (chat) enterChat(); else leaveChat();
}

function onIconClick(event) {
  if (!(event.target instanceof Element) || !event.target.closest(ICON)) return;
  const entries = STATUSES.map(({ value, label }) => ({ label: value === chosen() ? `✓ ${label}` : label, action: () => choose(value) }));
  if (!openMenu(event, entries)) return; // then the icon does what it always does
  event.preventDefault();
  event.stopImmediatePropagation();
}

function start() {
  if (running) return;
  running = { stops: [], leaveChat: null };
  window.addEventListener('click', onIconClick, true);
  running.stops = [
    () => window.removeEventListener('click', onIconClick, true),
    lcu.follow(PHASE, (now) => { phase = now; keeper.check(me, phase); }),
    lcu.follow(CHAT, onSession),
  ];
}

function stop() {
  if (!running) return;
  leaveChat();
  running.stops.forEach((each) => each());
  running = null;
}

// ---------- its page ----------

const statusRow = { type: 'select', label: 'Status', options: STATUSES, onChange: choose };

async function choose(status) {
  statusRow.value = status;
  store.set(ID, 'status', status);
  if (isOn() && !(await keeper.choose(status, phase))) toast.error('Your status could not be changed.');
}

function switchTo(on) {
  store.set(ID, 'enabled', on);
  if (on) start();
  else {
    if (me && chosen() !== 'chat') keeper.choose('chat', phase); // friends see you as usual again
    stop();
  }
}

export function init() {
  statusRow.value = chosen();
  window.Switchboard.registerModule({
    id: ID,
    name: 'Custom Online Status',
    description: 'Friends see the status you choose, also after a game or a break. You can choose it here or with a click on the status icon next to your name.',
    settings: [
      { type: 'toggle', primary: true, label: 'Enable Custom Online Status', value: isOn(), onChange: switchTo },
      statusRow,
      {
        type: 'textarea',
        label: 'Status message',
        placeholder: 'Your status message. Empty: the one you have in the client stays.',
        value: message(),
        onChange(text) { store.set(ID, 'statusMsg', text); if (isOn()) sendMessage(); },
      },
      {
        type: 'custom',
        label: 'Online leaves everything to the client. Friends see Do Not Disturb as In Game.',
        render(row) { row.append(el('p.ah-m-about', {}, this.label)); },
      },
    ],
  });
}

export function load() { if (isOn()) start(); }
export const unload = stop;
