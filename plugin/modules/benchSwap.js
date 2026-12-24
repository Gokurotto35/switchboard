// ARAM No Cooldown. After a swap the client ignores clicks on that bench slot for 3 seconds, after
// your own swap on all of them. The wait exists only on its page, so a click during it gets the
// champion from us.
import { debug } from '../core/debug.js';
import { setStyle } from '../core/dom.js';
import { lcu } from '../core/lcu.js';
import { store } from '../core/store.js';
import { championOn } from './championTiles.js';

const ID = 'aramNocd';
const STYLE_ID = 'ah-no-bench-wait';
const NOT_PLAYABLE = '.empty-bench-item, .locked-out, .waiting-on-finalization';

const isOn = () => Boolean(store.get(ID, 'enabled'));

// One series of quick clicks in the same place gets you one champion, the first one it meets. The
// second half of a double click must neither swap you back nor get you what is there by then.
let wanted = 0;
let swapped = false;

async function swapTo(champion) {
  try {
    await lcu.post(`/lol-champ-select/v1/session/bench/swap/${champion}`);
  } catch (error) { // somebody else was faster, most likely
    swapped = false; // if it is still there, the next click may try again
    debug.log('bench swap refused:', error);
  }
}

function onClick(event) {
  if (event.detail < 2) { // a new series
    wanted = 0;
    swapped = false;
  }
  const slot = event.target.closest?.('.champion-bench-item');
  if (!slot || swapped || slot.matches(NOT_PLAYABLE)) return;
  const champion = championOn(slot);
  wanted = wanted || champion;
  if (!champion || champion !== wanted) return;
  swapped = true;
  if (slot.matches('[class*="on-cooldown"]')) swapTo(champion); // without the wait the client takes this click itself
}

function start() {
  window.addEventListener('click', onClick, true);
  setStyle(STYLE_ID, '.champion-bench-item .cooldown-mask { visibility: hidden !important; }');
}

function stop() {
  window.removeEventListener('click', onClick, true);
  setStyle(STYLE_ID, '');
}

export function init() {
  window.Switchboard.registerModule({
    id: ID,
    name: 'ARAM No Cooldown',
    description: 'Lets you take a champion from the bench right away. Without it, the client makes you wait 3 seconds after every swap.',
    settings: [
      { type: 'toggle', primary: true, label: 'Enable ARAM No Cooldown', value: isOn(), onChange: (on) => { store.set(ID, 'enabled', on); if (on) start(); else stop(); } },
    ],
  });
}

export function load() { if (isOn()) start(); }
export const unload = stop;
