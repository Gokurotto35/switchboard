// Mode Balance Info: in champ select for ARAM and the like, a line under the champion you point at
// says what the mode changes about it. The numbers come from the League of Legends Wiki.
import { debug } from '../core/debug.js';
import { el, setStyle } from '../core/dom.js';
import { lcu } from '../core/lcu.js';
import { store } from '../core/store.js';
import { watchChampSelect } from './champSelectMode.js';
import { championOn, tileUnderMouse } from './championTiles.js';
import { balanceFor, balanceTables, changesChampions, contentsOf, readLuaTable } from './modeBalanceLogic.js';

const ID = 'balanceTooltip';
const WIKI = 'https://wiki.leagueoflegends.com/en-us/Module:ChampionData/data?action=raw';
const STYLE_ID = 'ah-balance-style';
const CSS = `
#ah-balance { position: fixed; z-index: 2147483500; display: flex; gap: 12px; padding: 4px 10px; border: 1px solid rgba(var(--ah-accent-rgb), 0.5); background: rgba(var(--ah-bg-rgb), 0.95);
  color: #f0e6d2; font: 12px/16px var(--font-body, Arial), sans-serif; white-space: nowrap; pointer-events: none; }
#ah-balance b { color: var(--ah-accent); }
#ah-balance .good { color: #0acf83; }
#ah-balance .bad { color: #ff6b7a; }
`;
const LOOK_EVERY_MS = 100;
const GAP = 4; // pixels to the tile and to the edges of the window

const isOn = () => Boolean(store.get(ID, 'enabled'));

// ---------- the numbers ----------

let known = null; // a promise of { tables, names }, once it was needed

async function read() {
  const [file, champions] = await Promise.all([
    fetch(WIKI).then((answer) => { if (!answer.ok) throw new Error(`the wiki answered ${answer.status}`); return answer.text(); }),
    lcu.get('/lol-game-data/assets/v1/champion-summary.json'),
  ]);
  const passed = [];
  const tables = balanceTables(readLuaTable(file, passed));
  // Plain text, so that it is readable in the client's log file.
  debug.log(`balance numbers for ${tables.size} champions | ${contentsOf(tables)} | values that have to be worked out: ${passed.length} ${JSON.stringify([...new Set(passed)].slice(0, 20))}`);
  return { tables, names: new Map(champions.map(({ alias, id }) => [alias.toLowerCase(), id])) };
}

function numbers() {
  known = known || read().catch((error) => {
    known = null; // asked again at the next champ select
    throw error;
  });
  return known;
}

// ---------- the line ----------

let line = null;
let said = '';

function hide() {
  if (line) line.remove();
  line = null;
  said = '';
}

function show({ label, rows }, tile) {
  if (!line) {
    line = el('div', { id: 'ah-balance', role: 'tooltip' });
    document.body.append(line);
  }
  const words = rows.length ? rows : [{ text: 'no changes', good: null }];
  if (said !== JSON.stringify([label, words])) {
    said = JSON.stringify([label, words]);
    line.replaceChildren(el('b', {}, label), ...words.map(({ text, good }) => el(good === null ? 'span' : `span.${good ? 'good' : 'bad'}`, {}, text)));
  }
  const at = tile.getBoundingClientRect();
  const { width, height } = line.getBoundingClientRect();
  const below = at.bottom + GAP; // the client's own champion card opens 30 pixels under a bench champion
  line.style.left = `${Math.max(GAP, Math.min(at.left + (at.width - width) / 2, window.innerWidth - width - GAP))}px`;
  line.style.top = `${below + height + GAP <= window.innerHeight ? below : at.top - GAP - height}px`;
}

// ---------- at work ----------

let stopWatching = null;
let looking = null; // the timer, while champ select is open in a mode with changes
let round = 0; // counts the champ selects: an answer for an older one comes too late

async function onChampSelect(mode) {
  round += 1;
  const mine = round;
  clearInterval(looking);
  hide();
  if (!mode || !changesChampions(mode)) return;
  let tables;
  let names;
  try { ({ tables, names } = await numbers()); } catch (error) { debug.warn('no balance numbers:', error); return; }
  if (mine !== round) return;
  let missed = 0;
  // Looks again and again, because the champion under a resting mouse can change as well.
  looking = setInterval(() => {
    const tile = tileUnderMouse();
    const balance = tile && balanceFor(tables, championOn(tile, names), mode);
    missed = balance ? 0 : missed + 1;
    if (balance) show(balance, tile);
    else if (missed > 1) hide(); // a single miss: the client puts a layer in between for a moment when its champion card opens
  }, LOOK_EVERY_MS);
}

function start() {
  if (stopWatching) return;
  setStyle(STYLE_ID, CSS);
  stopWatching = watchChampSelect(onChampSelect);
}

function stop() {
  if (!stopWatching) return;
  stopWatching();
  stopWatching = null;
  onChampSelect(null);
  setStyle(STYLE_ID, '');
}

export function init() {
  window.Switchboard.registerModule({
    id: ID,
    name: 'Mode Balance Info',
    description: 'In champ select for ARAM, Arena or URF, point at a champion to see what the mode changes about it. The numbers come from the League of Legends Wiki.',
    settings: [
      { type: 'toggle', primary: true, label: 'Enable Mode Balance Info', value: isOn(), onChange: (on) => { store.set(ID, 'enabled', on); if (on) start(); else stop(); } },
    ],
  });
}

export function load() { if (isOn()) start(); }
export const unload = stop;
