// Opens the real hub (plugin/index.js) in headless Chrome with a made-up League client behind it.
import assert from 'node:assert/strict';
import { openPage } from './browser.mjs';

const CLIENT = /^\/(lol-|process-control|riotclient|player-notifications)/;
const ANSWERS = {
  '/lol-game-data/assets/v1/champion-summary.json': [{ id: -1, name: 'None', alias: 'None' }, { id: 1, name: 'Annie', alias: 'Annie' }, { id: 103, name: 'Ahri', alias: 'Ahri' }, { id: 200, name: "Bel'Veth", alias: 'Belveth' }],
  '/lol-game-data/assets/v1/items.json': [{ id: 1001, name: 'Boots', iconPath: '/x.png', categories: ['Boots'] }],
  '/lol-game-data/assets/v1/summoner-spells.json': [{ id: 4, name: 'Flash', iconPath: '/x.png' }],
  '/lol-game-data/assets/v1/perks.json': [{ id: 8005, name: 'Press the Attack', iconPath: '/x.png' }],
  '/lol-game-data/assets/v1/perkstyles.json': { styles: [{ id: 8000, name: 'Precision', iconPath: '/x.png' }] },
  '/lol-game-data/assets/v1/skins.json': { 1000: { id: 1000, name: 'Annie' } },
  '/lol-game-data/assets/v1/summoner-icons.json': [{ id: 1, title: 'Icon' }],
  '/lol-game-data/assets/v1/ward-skins.json': [{ id: 0, name: 'Ward' }],
  '/lol-game-queues/v1/queues': [{ id: 420, name: 'Ranked Solo/Duo' }],
  '/lol-gameflow/v1/gameflow-phase': 'Lobby',
  '/lol-game-settings/v1/game-settings': { Volume: { MasterVolume: 0.4 } },
  '/lol-game-settings/v1/input-settings': {},
  '/lol-summoner/v1/current-summoner': { summonerId: 42, puuid: 'p', accountId: 1, summonerLevel: 100, gameName: 'Somebody', tagLine: 'EUW' },
};

/** Requests that are answered with an error: add('POST /lol-…'), or with a status of its own add('POST /lol-…', 451). */
class Refused extends Map {
  add(request, status = 500) { return this.set(request, status); }
}

async function bodyOf(req) {
  let text = '';
  for await (const part of req) text += part;
  return text ? JSON.parse(text) : undefined;
}

/**
 * The hub, started with `saved` as its settings (null: a new install; left out: the ones in hub.html).
 * On top of a page from browser.mjs it has:
 *   answers  path → what the client answers, or a promise of it (a slow answer); a full address →
 *            the text found there. Change it at any time
 *   asked    the addresses on the internet that the hub wanted
 *   writes   what the hub sent, as 'POST /lol-…'
 *   sent     the same with what was in it: ['POST /lol-…', { … }]
 *   after    'POST /lol-…' → (body) => …: what the client does with it, a promise if that takes a while
 *   refused  requests in here are answered with an error
 */
export async function openHub(saved, answers = {}) {
  const client = { answers: { ...ANSWERS, ...answers }, asked: [], writes: [], sent: [], after: {}, refused: new Refused() };
  const page = await openPage(`/test/sim/hub.html${saved === undefined ? '' : `#${encodeURIComponent(JSON.stringify(saved))}`}`, {
    async api(path, req) {
      if (!CLIENT.test(path)) return null;
      const request = `${req.method} ${path}`;
      if (req.method !== 'GET') {
        client.writes.push(request);
        const body = await bodyOf(req);
        client.sent.push([request, body]);
        if (client.refused.has(request)) return { status: client.refused.get(request), body: { message: 'made to fail' } };
        if (client.after[request]) await client.after[request](body);
        return { status: 204 };
      }
      if (path in client.answers) return { status: 200, body: client.answers[path] };
      if (path.startsWith('/lol-game-data/assets/v1/')) return { status: 200, body: [] };
      return { status: 404, body: { errorCode: 'RPC_ERROR', httpStatus: 404, message: `Nothing here: ${path}` } };
    },
    web(url) { client.asked.push(url); return client.answers[url]; },
  });
  return Object.assign(page, client, {
    ready: () => page.until(() => window.sim && window.sim.ready),
    isOpen: () => page.eval(() => Boolean(document.querySelector('#ah-menu:not([hidden])'))),
    emit: (uri, data, type) => page.eval((...event) => window.sim.emit(...event), uri, data, type),
    saved: () => page.eval(() => window.sim.saved()),
  });
}

// ---------- for the checks ----------

export const PHASE = '/lol-gameflow/v1/gameflow-phase';
export const SESSION = '/lol-gameflow/v1/session';
/** The answer at SESSION in a mode like 'ARAM'. */
export const inMode = (gameMode) => ({ gameData: { queue: { id: 1, gameMode } }, map: { gameMode } });
/** How the client puts a champion's picture on an element. */
export const icon = (id) => `background-image: url('/lol-game-data/assets/v1/champion-icons/${id}.png')`;

/** Runs `checks(hub)` in a hub of its own that starts with `saved` as its settings. */
export const inHub = (saved, answers, checks) => async () => {
  const hub = await openHub(saved, answers);
  try { await hub.ready(); await checks(hub); assert.deepEqual(hub.errors, []); } finally { await hub.close(); }
};
export const openPageOf = async (hub, name) => { await hub.key('F1', ['Alt']); await hub.click('.ah-m-list .ah-m-tab', name); };
/** The rows of the open page: [[label, value]…]. */
export const labels = (hub) => hub.eval(() => [...document.querySelectorAll('.ah-m-page:not([hidden]) .ah-row')].map((row) => {
  const control = row.querySelector('[role=switch], .ah-number, .ah-key, .ah-select, .ah-search');
  return [row.querySelector('.ah-row-label').textContent, control.getAttribute('aria-checked') ?? (control.selectedOptions ? control.selectedOptions[0].textContent : control.value || control.textContent)];
}));
export const flip = (hub, label) => hub.click(`.ah-m-page:not([hidden]) [aria-label="${label}"]`);
export const notes = (hub) => hub.eval(() => [...document.querySelectorAll('.ah-toast')].map((e) => e.textContent));

/** The entries of the client's right-click menu, grey ones in brackets; null while it is closed. */
export const menuEntries = (page) => page.eval(() => window.sim.menu.isMenuOpen()
  ? [...document.querySelector('lol-uikit-context-menu').contextMenuElement.children].map((e) => (e.classList.contains('disabled') ? `(${e.textContent})` : e.textContent)) : null);
export const clickEntry = async (page, text) => page.clickAt(...await page.eval((label) => {
  const at = [...document.querySelector('lol-uikit-context-menu').contextMenuElement.children].find((e) => e.textContent.includes(label)).getBoundingClientRect();
  return [at.left + at.width / 2, at.top + at.height / 2];
}, text));
