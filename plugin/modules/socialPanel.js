// Social Panel Tweaks: more to see and to do in the client's friends list. The rules are in
// friendStatusLogic.js and friendsTogetherLogic.js, friendRows.js knows who is in which row, and
// sidebarFold.js folds the whole list away.
import { openEntries, openMenu } from '../core/client-ui.js';
import { debug } from '../core/debug.js';
import { setStyle } from '../core/dom.js';
import { lcu } from '../core/lcu.js';
import { store } from '../core/store.js';
import { toast } from '../core/toast.js';
import { watchFriendRows } from './friendRows.js';
import { statusText } from './friendStatusLogic.js';
import { createLobbyColours, folderId, freeToInvite } from './friendsTogetherLogic.js';
import { createSidebarFold } from './sidebarFold.js';

const ID = 'socialPanelTweaks';
const FRIENDS = '/lol-chat/v1/friends';
const FOLDERS = '/lol-chat/v1/friend-groups';
const FOLDER = '.lol-social-roster-group > .group:not(.meta)'; // the others are the client's own collections, everybody offline for example
const ME = '/lol-chat/v1/me';

const STYLE_ID = 'ah-friends';
const LINES = ['#e8b339', '#c27bff', '#ff7a59', '#4fa3ff', '#f06fb4', '#8bd450']; // the client marks open lobbies in green
// What we have to say stands in attributes, and this shows it. The client's own text and elements are not touched.
const CSS = `
.member-status > .status-message[data-ah-status] { font-size: 0 !important; line-height: 0 !important; }
.member-status > .status-message[data-ah-status]::after { content: attr(data-ah-status); display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: normal; letter-spacing: 0.025em; }
[data-ah-group] .open-party-indicator::after { content: ''; display: block; width: 3px; height: 100%; margin-left: 3px; background: var(--ah-group); }
${LINES.map((colour, at) => `[data-ah-group="${at}"] { --ah-group: ${colour}; }`).join('\n')}
`;

const isOn = (key) => Boolean(store.get(ID, key));

// ---------- what the client says ----------

const friends = new Map(); // id → friend
let queues = [];
let folders = [];
let me = null;
let lobby = null; // null: you are in none
let running = null; // { rows, stops }

let reading = null; // while everything is read: the news that comes in meanwhile, [function…]

const colourOf = createLobbyColours();
let colours = new Map(); // puuid → which line

function changed() {
  const members = ((lobby && lobby.members) || []).map(({ puuid }) => puuid);
  colours = isOn('partyGroup') ? colourOf([...friends.values(), ...(me ? [me] : [])], members) : new Map();
  running.rows.redraw();
}

/** Everything that comes with chat. What the client says in the meantime is newer than its answers. */
async function readAll() {
  const mine = [];
  reading = mine;
  const read = (address) => lcu.get(address).catch(() => null); // null: not there, or not yet
  const [list, queueList, folderList, self] = await Promise.all([read(FRIENDS), read('/lol-game-queues/v1/queues'), read(FOLDERS), read(ME)]);
  if (reading !== mine) return; // stopped, or read again since
  reading = null;
  friends.clear();
  for (const friend of list || []) friends.set(friend.id, friend);
  queues = queueList || [];
  folders = folderList || [];
  me = self;
  mine.forEach((apply) => apply());
  changed();
}

function news(apply) {
  apply();
  if (reading) reading.push(apply);
  changed();
}

/** One friend at a time; of somebody who has left the list only the address is there. */
function onFriend({ uri, data, eventType }) {
  if (eventType === 'Delete') news(() => friends.delete(decodeURIComponent(uri.slice(FRIENDS.length + 1))));
  else if (data && data.id) news(() => friends.set(data.id, data));
}

// ---------- their rows ----------

let clock = 0;

/** Puts a text into a data attribute, or takes the attribute away. */
function mark(node, name, text) {
  if (!text) delete node.dataset[name];
  else if (node.dataset[name] !== text) node.dataset[name] = text;
}

function draw(row, friend) {
  mark(row, 'ahGroup', friend && colours.has(friend.puuid) && String(colours.get(friend.puuid)));
  const line = row.querySelector('.member-status > .status-message');
  if (!line) return;
  const now = Date.now();
  const text = friend && isOn('enabled') && statusText(friend, { queues, now });
  mark(line, 'ahStatus', text);
  if (text && friend.lol.gameStatus === 'inGame' && !clock) clock = setTimeout(() => { clock = 0; running.rows.redraw(); }, 1000 - (now % 1000));
}

// ---------- inviting a folder ----------

async function invite(ids) {
  try {
    await lcu.post('/lol-lobby/v2/lobby/invitations', ids.map((toSummonerId) => ({ toSummonerId })));
    toast.success(ids.length === 1 ? '1 friend invited.' : `${ids.length} friends invited.`);
  } catch (error) {
    debug.warn('the invitations were refused:', error);
    toast.error('The client refused the invitations.');
  }
}

/** Runs after the client has opened its own menu for the folder, and adds one entry to it. */
function onRightClick(event) {
  const header = isOn('folderInvite') && event.target instanceof Element && event.target.closest(FOLDER);
  const name = header && header.querySelector('.group-label-locale-direction-override');
  if (!name) return;
  const isTheClients = openEntries().every(({ disabled }) => disabled); // that one cannot be renamed or deleted
  const folder = folderId(name.textContent, folders, isTheClients);
  if (folder === null) return;
  const ids = freeToInvite({ friends: [...friends.values()], folder, lobby, me });
  const allowed = lobby && lobby.localMember && lobby.localMember.allowedInviteOthers;
  const why = !lobby ? 'open a lobby first' : !allowed ? 'this lobby does not allow it' : 'nobody is free';
  openMenu(event, [{ label: ids.length ? `Invite everyone online (${ids.length})` : `Invite everyone online: ${why}`, disabled: !ids.length, action: () => invite(ids) }], { keep: true });
}

// ---------- start and stop ----------

function start() {
  setStyle(STYLE_ID, CSS);
  window.addEventListener('contextmenu', onRightClick);
  running = {
    stops: [
      () => window.removeEventListener('contextmenu', onRightClick),
      lcu.observe(FRIENDS, onFriend),
      lcu.observe(FOLDERS, readAll),
      lcu.observe(ME, ({ data }) => news(() => { me = data; })),
      lcu.observe('/lol-chat/v1/session', ({ data }) => { if (data && data.sessionState === 'loaded') readAll(); }),
      lcu.follow('/lol-lobby/v2/lobby', (data) => { lobby = data; changed(); }),
    ],
  };
  running.rows = watchFriendRows({ friends: () => [...friends.values()], draw });
  readAll();
}

function stop() {
  if (!running) return;
  running.stops.forEach((each) => each());
  running.rows.stop();
  running = null;
  reading = null;
  clearTimeout(clock);
  clock = 0;
  setStyle(STYLE_ID);
  for (const line of document.querySelectorAll('[data-ah-status]')) mark(line, 'ahStatus');
  for (const row of document.querySelectorAll('[data-ah-group]')) mark(row, 'ahGroup');
}

/** After a switch: what is on runs, the rest does not. */
function refresh() {
  if (!['enabled', 'partyGroup', 'folderInvite'].some(isOn)) stop();
  else if (running) changed();
  else start();
}

let fold = null; // the sidebar's arrow and everything it does

function refreshFold() {
  if (isOn('sidebarToggle')) {
    if (fold) fold.apply();
    else fold = createSidebarFold({ settings: () => ({ folded: isOn('isCollapsed'), method: store.get(ID, 'collapseMethod') }), save: (folded) => store.set(ID, 'isCollapsed', folded) });
  } else if (fold) {
    fold.stop();
    fold = null;
  }
}

// ---------- its page ----------

const choice = (key, label, apply = refresh) => ({ type: 'toggle', label, value: isOn(key), onChange: (on) => { store.set(ID, key, on); apply(); } });
const FOLDS = [
  { value: 'crop', label: 'Crop: the window gets narrower' },
  { value: 'stretch', label: 'Stretch: the page gets wider' },
  { value: 'slide', label: 'Slide: an empty space stays' },
];

export function init() {
  window.Switchboard.registerModule({
    id: ID,
    name: 'Social Panel Tweaks',
    description: 'More to see and to do in the friends list, and a way to fold it away.',
    settings: [
      choice('enabled', 'Friends\' status: which queue, and how long a game has been going'),
      choice('partyGroup', 'A coloured line for friends who are together: in one game, in an open lobby, or in yours'),
      choice('folderInvite', 'Invite a whole folder: right-click its name'),
      choice('sidebarToggle', 'A button that folds the friends list away: move the mouse to its left border', refreshFold),
      { type: 'select', label: 'How it folds', options: FOLDS, value: store.get(ID, 'collapseMethod', 'crop'), onChange: (method) => { store.set(ID, 'collapseMethod', method); refreshFold(); } },
    ],
  });
}

export function load() {
  refresh();
  refreshFold();
}

export function unload() {
  stop();
  if (fold) fold.stop();
  fold = null;
}
