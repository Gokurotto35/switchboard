// Arena God Tracker: in Arena champ select, a trophy on every champion you finished first with.
import { debug } from '../core/debug.js';
import { setStyle } from '../core/dom.js';
import { lcu } from '../core/lcu.js';
import { store } from '../core/store.js';
import { watchChampSelect } from './champSelectMode.js';

const ID = 'arenaGod';
const ARENA = 'CHERRY'; // the client's name for it
const CHALLENGE = 602002; // "finish first with different champions"; its last level is the title Arena God
const STYLE_ID = 'ah-arena-wins';
const TROPHY = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="#f0c45c"><path fill-rule="evenodd" d="M4 1h8v1.500h3V5a3.500 3.500 0 0 1-3.300 3.500A4 4 0 0 1 9 10.850V13h2.500v2h-7v-2H7v-2.150A4 4 0 0 1 4.300 8.500 3.500 3.500 0 0 1 1 5V2.500h3zM4 4H2.500v1A2 2 0 0 0 4 6.930zm8 0v2.930A2 2 0 0 0 13.500 5V4z"/></svg>')}")`;

// ---------- what to show ----------

/** The champions you finished first with, and how many the title takes. */
export function winsOf(challenges) {
  const challenge = challenges && challenges[CHALLENGE];
  if (!challenge) return null;
  return { ids: challenge.completedIds || [], goal: Math.max(0, ...Object.values(challenge.thresholds || {}).map((level) => level.value)) };
}

/** Our part of the champion grid, as a style sheet: the client's own elements stay as they are. */
export function gridCss({ ids, goal }) {
  return `.champion-grid-header > .spacer::before {
    content: "${ids.length}/${goal}"; display: block; margin: 8px 12px 0; padding-left: 20px; background: ${TROPHY} left center / 15px no-repeat;
    color: #f0c45c; font: 700 13px/24px var(--font-display, serif); text-align: left; white-space: nowrap;
  }
  .champion-grid .grid-champion:is(${ids.map((id) => `[data-id="${Number(id)}"]`).join(', ')}) .grid-champion-overlay::after {
    content: ""; position: absolute; left: 7px; top: 6px; width: 21px; height: 21px; box-sizing: border-box;
    border: 1px solid #785a28; background: ${TROPHY} center / 13px no-repeat #010a13;
  }`;
}

// ---------- at work ----------

const isOn = () => Boolean(store.get(ID, 'enabled'));
let stopWatching = null;
let mode = null;

async function onChampSelect(now) {
  mode = now;
  setStyle(STYLE_ID, '');
  if (mode !== ARENA) return;
  try {
    const wins = winsOf(await lcu.get('/lol-challenges/v1/challenges/local-player'));
    if (wins && mode === ARENA) setStyle(STYLE_ID, gridCss(wins));
  } catch (error) { debug.warn('no answer about your Arena wins:', error); }
}

function start() {
  if (!stopWatching) stopWatching = watchChampSelect(onChampSelect);
}

function stop() {
  if (!stopWatching) return;
  stopWatching();
  stopWatching = null;
  onChampSelect(null);
}

export function init() {
  window.Switchboard.registerModule({
    id: ID,
    name: 'Arena God Tracker',
    description: 'In Arena champ select, a trophy marks every champion you already finished first with. The number above the champions is how many you have, out of what the title Arena God takes.',
    settings: [
      { type: 'toggle', primary: true, label: 'Enable Arena God Tracker', value: isOn(), onChange: (on) => { store.set(ID, 'enabled', on); if (on) start(); else stop(); } },
    ],
  });
}

export function load() { if (isOn()) start(); }
export const unload = stop;
