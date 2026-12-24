// Profile Tweaks: the background, banner, border and tokens that others see on your profile. The
// rules are in profileLookLogic.js.
import { debug } from '../core/debug.js';
import { el, ensureStyle } from '../core/dom.js';
import { englishFile } from '../core/english.js';
import { lcu } from '../core/lcu.js';
import { createSearchRow } from '../core/settings-ui.js';
import { store } from '../core/store.js';
import { toast } from '../core/toast.js';
import { TOKEN_SLOTS, chosenTokens, findByName, preferences, showsSave, skinChoices, tokenChoices } from './profileLookLogic.js';

const ID = 'profileTweaks';
const SUMMARY = '/lol-challenges/v1/summary-player-data/local-player';
const REGALIA = '/lol-regalia/v2/current-summoner/regalia';
const BACKGROUND = '/lol-summoner/v1/current-summoner/summoner-profile';
const PLAIN_BANNER = '1';
const BANNERS = { '': 'plain', [PLAIN_BANNER]: 'plain', 2: 'last season\'s rank' }; // any other number is one from your collection
const NO_BORDER = 22; // the client has pictures for 1 to 21

const CSS = `
.ah-profile { flex: 1; min-width: 0; }
.ah-profile-now { display: flex; align-items: center; gap: 16px; margin: 4px 0 10px; }
.ah-profile-now dl { flex: 1; display: grid; grid-template-columns: auto 1fr; gap: 2px 14px; margin: 0; font-size: 13px; }
.ah-profile-now dt { color: #a09b8c; }
.ah-profile-now dd { margin: 0; color: #f0e6d2; }
.ah-profile-background { width: 72px; height: 72px; object-fit: cover; border: 1px solid #463714; }
.ah-profile-token { width: 44px; height: 44px; object-fit: contain; }
.ah-profile-buttons { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin: 8px 0 14px; }
`;

const showsAllSkins = () => Boolean(store.get(ID, 'unlockProfileBackground'));

let box = null; // the page that is open, or was the last time
let profile = null; // what the client said about it: { summary, regalia, background, skins, challenges }
const picks = new Map(); // place → id of the token picked for it, '' for none, until they are saved

// ---------- names ----------

// In English once they are there. Until then, and for whatever is missing, the client's own count.
const names = { skins: new Map(), tokens: new Map(), titles: new Map() };
const FILES = {
  'skins.json': (skins) => { names.skins = new Map(Object.values(skins).map(({ id, name }) => [id, name])); },
  'challenges.json': ({ challenges, titles }) => {
    names.tokens = new Map(Object.entries(challenges).map(([id, { name }]) => [Number(id), name]));
    names.titles = new Map(Object.values(titles || {}).map(({ itemId, name }) => [itemId, name]));
  },
};
const asked = new Set(); // files that are there or on their way

/** The page does not wait for them: they are big. One that fails is asked for again at the next visit. */
function readNames() {
  for (const [file, take] of Object.entries(FILES)) {
    if (asked.has(file)) continue;
    asked.add(file);
    englishFile(file).then((data) => {
      take(data);
      if (profile && !box.contains(document.activeElement)) draw(); // somebody who types there sees them in the next search
    }).catch((error) => {
      asked.delete(file);
      debug.log(`no English names from ${file}, the client's own are used:`, error);
    });
  }
}

// ---------- reading ----------

async function readSkins() {
  const { summonerId } = await lcu.get('/lol-summoner/v1/current-summoner');
  return lcu.get(`/lol-champions/v1/inventories/${summonerId}/skins-minimal`);
}
const readChallenges = () => lcu.get('/lol-challenges/v1/challenges/local-player');

/** Throws without the profile itself; a missing list is null, and the next search asks for it again. */
async function readProfile() {
  const orNull = (answer) => answer.catch((error) => { debug.warn('Profile Tweaks: a list is missing:', error); return null; });
  const [summary, regalia, background, skins, challenges] = await Promise.all([lcu.get(SUMMARY), lcu.get(REGALIA), lcu.get(BACKGROUND), orNull(readSkins()), orNull(readChallenges())]);
  return { summary, regalia, background, skins, challenges };
}

// ---------- saving ----------

/** The client may need a moment until your profile shows what was saved: waits for that, three seconds at most. */
async function settle(address, isThere) {
  for (let left = 6; left > 0; left -= 1) {
    const now = await lcu.get(address).catch(() => null);
    if (now && isThere(now)) return;
    await new Promise((done) => { setTimeout(done, 500); });
  }
}

async function removeBorder({ preferredBannerType }) {
  await lcu.put(REGALIA, { preferredCrestType: 'prestige', preferredBannerType, selectedPrestigeCrest: NO_BORDER });
  await settle(REGALIA, ({ selectedPrestigeCrest }) => selectedPrestigeCrest === NO_BORDER);
}

/** Reads first: what was changed in the client in the meantime stays. Returns what was sent. */
async function savePreferences(change) {
  const [summary, regalia] = await Promise.all([lcu.get(SUMMARY), lcu.get(REGALIA)]);
  const body = preferences(summary, change);
  await lcu.post('/lol-challenges/v1/update-player-preferences', body);
  await settle(SUMMARY, (now) => showsSave(now, body));
  if (regalia.selectedPrestigeCrest === NO_BORDER) await removeBorder(regalia); // a save carries a border along
  return body;
}

async function saveBackground(id) {
  await lcu.post(BACKGROUND, { key: 'backgroundSkinId', value: id });
  await lcu.post(BACKGROUND, { key: 'backgroundSkinAugments', value: '' }); // those of the old skin
  await settle(BACKGROUND, ({ backgroundSkinId }) => backgroundSkinId === id);
}

async function saveTokens() {
  const saved = new Map(picks);
  const { challengeIds } = await savePreferences({ picks: saved });
  store.set(ID, 'profileTokenIds', challengeIds.map((id) => (id > 0 ? String(id) : '')));
  for (const [slot, id] of saved) if (picks.get(slot) === id) picks.delete(slot); // picked since then: waits for the next save
}

/** Runs one change, then shows what the profile really has. The page takes no clicks until then. */
async function act(work, done) {
  const page = box;
  page.inert = true;
  try {
    await work();
    toast.success(done);
  } catch (error) {
    debug.warn('Profile Tweaks: refused:', error);
    toast.error('The client refused that.');
  }
  await show();
  page.inert = false;
}

// ---------- its page ----------

const button = (text, onclick, disabled = false) => el('button.ah-m-btn', { type: 'button', onclick, disabled }, text);
const facts = (...rows) => el('dl', {}, ...rows.flatMap(([name, value]) => [el('dt', {}, name), el('dd', {}, value)]));

const skinItems = (all) => skinChoices(profile.skins, { all, english: names.skins });
const tokenItems = () => tokenChoices(profile.challenges, names.tokens);

async function findSkin(query) {
  profile.skins = profile.skins || await readSkins();
  return findByName(skinItems(showsAllSkins()), query);
}
async function findToken(query) {
  profile.challenges = profile.challenges || await readChallenges();
  return findByName(tokenItems(), query);
}

function draw() {
  const { summary, regalia, background, skins, challenges } = profile;
  const skin = (skins ? skinItems(true) : []).find(({ id }) => id === background.backgroundSkinId);
  const tokens = new Map((challenges ? tokenItems() : []).map((token) => [String(token.id), token]));
  const tokenOf = (id) => (id ? tokens.get(id) || { id, name: `Token ${id}` } : null);
  const tokensNow = chosenTokens(summary);
  const idAt = (slot) => (picks.has(slot) ? picks.get(slot) : tokensNow[slot]);

  const save = button('Save tokens', () => act(saveTokens, 'Your tokens are saved.'), !picks.size);
  const pick = (slot, id) => { picks.set(slot, id); save.disabled = false; };
  const title = summary.title && summary.title.itemId > 0 ? names.titles.get(summary.title.itemId) || summary.title.name : 'none';
  const border = regalia.preferredCrestType === 'ranked' ? 'your rank' : regalia.selectedPrestigeCrest === NO_BORDER ? 'none' : 'by level';

  box.replaceChildren(
    el('div.ah-profile-now', {},
      ...(skin ? [el('img.ah-profile-background', { src: skin.picture, alt: skin.name })] : []),
      facts(['Title', title], ['Banner', BANNERS[summary.bannerId || ''] || 'from your collection'], ['Border', border]),
      ...tokensNow.filter(Boolean).map(tokenOf).map(({ name, picture }) => el('img.ah-profile-token', { src: picture || '', alt: name, title: name }))),
    createSearchRow('Background', {
      value: skin ? skin.name : '',
      placeholder: 'Type a champion or a skin',
      find: findSkin,
      onChoose: ({ id }) => act(() => saveBackground(id), 'Your profile has a new background.'),
    }),
    el('div.ah-profile-buttons', {},
      button('Plain banner', () => act(() => savePreferences({ bannerAccent: PLAIN_BANNER }), 'Your profile has the plain banner.')),
      button('No border', () => act(async () => removeBorder(await lcu.get(REGALIA)), 'The border is gone.'))),
    ...TOKEN_SLOTS.map((slot) => createSearchRow(`Token ${slot + 1}`, {
      value: idAt(slot) ? tokenOf(idAt(slot)).name : '',
      placeholder: 'None. Type the name of a token',
      find: findToken,
      onChoose: ({ id }) => pick(slot, String(id)),
      onClear: () => pick(slot, ''),
    })),
    el('div.ah-profile-buttons', {},
      button('Token 1 in all three places', () => { const first = idAt(0); TOKEN_SLOTS.forEach((slot) => pick(slot, first)); draw(); }),
      save));
}

async function show() {
  const page = box;
  try {
    const answer = await readProfile();
    if (box !== page) return; // left and opened again since
    profile = answer;
    draw();
  } catch (error) {
    debug.warn('Profile Tweaks: no answer:', error);
    page.replaceChildren('The client has no answer yet. Open this page again in a moment.');
  }
}

export function init() {
  window.Switchboard.registerModule({
    id: ID,
    name: 'Profile Tweaks',
    description: 'What others see on your profile. Every change goes out right away, except the tokens: they wait for Save.',
    settings: [
      { type: 'toggle', label: 'Background: also offer skins you do not own', value: showsAllSkins(), onChange: (on) => store.set(ID, 'unlockProfileBackground', on) },
      {
        type: 'custom',
        label: 'title banner border tokens challenges',
        render(row) {
          ensureStyle('ah-profile-style', CSS);
          box = el('div.ah-profile', {}, 'Reading your profile…');
          profile = null;
          row.append(box);
          show();
          readNames();
        },
      },
    ],
  });
}
