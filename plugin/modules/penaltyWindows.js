// Penalty UI Suppression: the client's windows about queue penalties go away as soon as they open.
import { closeWindow, onElement } from '../core/client-ui.js';
import { setStyle } from '../core/dom.js';
import { store } from '../core/store.js';

const ID = 'lowPrioWarningSuppress';
const STYLE_ID = 'ah-no-restriction-icon';
// What these windows have inside. Other reasons why a queue does not start (level too low, for example) have none of it.
const PENALTIES = [
  '.low-priority-dialog',
  '.leaver-buster-lockout-error-dialog',
  '.queue-dodge-error-dialog',
  '.ready-check-failer-error-dialog',
  '.disruptive-gameplay-lockout-error-dialog',
  '.lol-ready-check-notification-dodge-warning',
  '.lol-ready-check-notification-dodge-penalty',
].join(', ');

const isOn = (key) => Boolean(store.get(ID, key, true));
let stopWatching = null;

function hideWindows(on) {
  if (stopWatching) stopWatching();
  stopWatching = on ? onElement(PENALTIES, closeWindow) : null;
}

const hideIcon = (on) => setStyle(STYLE_ID, on ? '.player-restriction-info-component { display: none !important; }' : '');

const choice = (key, label, apply) => ({ type: 'toggle', label, value: isOn(key), onChange: (on) => { store.set(ID, key, on); apply(on); } });

export function init() {
  window.Switchboard.registerModule({
    id: ID,
    name: 'Penalty UI Suppression',
    description: 'Hides what the client says about your penalties. The penalties themselves stay: a low priority queue still makes you wait.',
    settings: [
      choice('enabled', 'Hide penalty windows (low priority queue, leaving, dodging, not accepting)', hideWindows),
      choice('restrictionInfoEnabled', 'Hide the restriction icon on your lobby banner', hideIcon),
    ],
  });
}

export function load() {
  hideWindows(isOn('enabled'));
  hideIcon(isOn('restrictionInfoEnabled'));
}

export function unload() {
  hideWindows(false);
  hideIcon(false);
}
