// A new install changes nothing you would notice. This says how to open the menu, at every start
// until it was opened once.
import { formatHotkey, readHotkey } from './menu-logic.js';
import { toast } from './toast.js';

const KEY = 'newHere';
const SHOWN_MS = 20000; // long enough that it must not lie on the client's PLAY button, top left

/** Has to run before anything is saved: only then a new install can be told from an old one. */
export function noteNewInstall(store) {
  if (store.isEmpty()) store.set('core', KEY, true);
}

/** @param open opens the menu */
export function createHint({ store, open }) {
  let takeAway = () => {};
  return {
    show() {
      if (!store.get('core', KEY)) return;
      const keys = formatHotkey(readHotkey(store.get('core', 'hotkeyObj'), store.get('core', 'hotkey')));
      takeAway = toast.info(`Press ${keys} or click here to open Switchboard.`, { duration: SHOWN_MS, onClick: open, bottom: true });
    },
    /** The menu was opened: never again. */
    done() {
      if (!store.get('core', KEY)) return;
      store.remove('core', KEY);
      takeAway();
    },
  };
}
