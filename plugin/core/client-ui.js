// The League client's own page: notice its parts as they appear, close its windows and open its
// right-click menu the way it does itself. Nothing in the client is changed or patched.
import { debug } from './debug.js';

// ---------- parts of the page ----------

const watchers = new Set(); // { selector, found }
let observer = null;

function look(watcher, nodes) {
  const hits = new Set();
  for (const node of nodes) {
    if (node.matches && node.matches(watcher.selector)) hits.add(node);
    for (const inside of node.querySelectorAll(watcher.selector)) hits.add(inside);
  }
  for (const element of hits) {
    if (!element.isConnected) continue; // gone again, maybe through the callback before this one
    try { watcher.found(element); } catch (error) { debug.error(`${watcher.selector} on the client's page:`, error); }
  }
}

/**
 * Calls found(element) for everything on the page that matches `selector`: what is there now, and
 * whatever enters it later. Returns stop().
 */
export function onElement(selector, found) {
  const watcher = { selector, found };
  watchers.add(watcher);
  if (!observer) {
    observer = new MutationObserver((records) => {
      const added = new Set(records.flatMap((record) => [...record.addedNodes]).filter((node) => node.nodeType === Node.ELEMENT_NODE));
      if (added.size) for (const each of [...watchers]) look(each, added);
    });
    observer.observe(document, { childList: true, subtree: true });
  }
  look(watcher, [document]);
  return () => {
    watchers.delete(watcher);
    if (watchers.size || !observer) return;
    observer.disconnect();
    observer = null;
  };
}

// ---------- windows ----------

let windows = null; // the client's window manager: getActiveModal() → { domNode }, remove(window), add(window)
let menu = null; // its right-click menu: setMenuItems(items), openAtEvent(event), isMenuOpen(), close()

/** Once at the start. `rcp` is Pengu's access to the client's parts. */
export function bindClientUi(rcp) {
  rcp.whenReady('rcp-fe-lol-uikit')
    .then((kit) => { windows = kit.getModalManager(); menu = kit.getContextMenuManager(); })
    .catch((error) => debug.warn('no access to the client\'s windows and menus:', error));
}

/**
 * Takes the client's front window away if `element` is part of it. No button is pressed: the one
 * in the low priority window, for example, would leave the queue.
 * Returns a function that puts the window back, null if there was nothing to take.
 */
export function closeWindow(element) {
  const front = windows && windows.getActiveModal();
  if (!front || !front.domNode || !front.domNode.contains(element)) return null;
  windows.remove(front);
  return () => { windows.add(front); };
}

// ---------- right-click menu ----------

/** What the client's right-click menu offers right now: [{ label, disabled, … }], empty while it is closed. */
export const openEntries = () => (menu && menu.isMenuOpen() ? [...document.querySelector('lol-uikit-context-menu').contextMenuElement.children].map((entry) => entry.item) : []);

/**
 * Opens the client's own right-click menu at `event` with `items`: [{ label, action, disabled }].
 * With `keep`, the entries the client has just opened there stay, and ours come below them.
 * Returns false when there is no such menu, or with `keep` when none is open.
 */
export function openMenu(event, items, { keep = false } = {}) {
  if (!menu || (keep && !menu.isMenuOpen())) return false;
  const theirs = keep ? openEntries() : [];
  menu.close(); // so the focus goes back to where it was before the menu
  menu.setMenuItems([...theirs, ...items.map((item) => ({ target: event.target, ...item }))]); // without a target the client runs nothing
  menu.openAtEvent(event);
  return true;
}
