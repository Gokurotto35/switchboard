// Profile Tweaks, the rules: what a save has to carry, and finding skins and tokens by name.
import { isClassic } from '../core/champions.js';

export const TOKEN_SLOTS = [0, 1, 2];
const EMPTY = -1;

/** The ids of the chosen tokens as text, '' for an empty place. */
export function chosenTokens(summary) {
  const ids = String(summary.selectedChallengesString || '').split(',');
  return TOKEN_SLOTS.map((slot) => (Number(ids[slot]) > 0 ? ids[slot] : ''));
}

/**
 * The body of a save. The client takes it as the whole truth, so everything the profile has now
 * goes along. On top of that: `bannerAccent`, and `picks`: place → id of its new token, '' for none.
 */
export function preferences(summary, { bannerAccent, picks = new Map() } = {}) {
  const { title, bannerId, crestId, prestigeCrestBorderLevel } = summary;
  const body = {};
  if (title && title.itemId > 0) body.title = String(title.itemId);
  if (bannerAccent || bannerId) body.bannerAccent = bannerAccent || bannerId;
  if (crestId) body.crestBorder = crestId;
  if (prestigeCrestBorderLevel) body.prestigeCrestBorderLevel = prestigeCrestBorderLevel;
  const tokens = chosenTokens(summary);
  body.challengeIds = TOKEN_SLOTS.map((slot) => Number(picks.has(slot) ? picks.get(slot) : tokens[slot]) || EMPTY);
  return body;
}

/** Does the profile show what was saved with `body`? */
export const showsSave = (summary, body) => Boolean(summary) && JSON.stringify(preferences(summary)) === JSON.stringify(body);

// ---------- lists to choose from ----------
// An item: { id, name, note, picture } for the screen, and in `also` other names it can be found by.

/**
 * The client's list of skins; `english`: id → name; `all`: also the ones that are not owned. Without
 * those of League Classic: with one of them the profile shows your top champion instead.
 */
export function skinChoices(skins, { all, english }) {
  const nameOf = ({ id, name }) => english.get(id) || name;
  const champions = new Map(skins.filter(({ id }) => id % 1000 === 0).map((base) => [base.id / 1000, nameOf(base)]));
  const isOwned = ({ ownership }) => Boolean(ownership && ownership.owned);
  return skins.filter((skin) => !isClassic(Math.floor(skin.id / 1000)) && (all || isOwned(skin))).map((skin) => ({
    id: skin.id,
    name: nameOf(skin),
    note: isOwned(skin) ? '' : 'not owned',
    picture: skin.tilePath,
    also: [skin.name, champions.get(Math.floor(skin.id / 1000)) || ''],
  }));
}

/** The client's challenges (by id): the ones you have a level in. */
export function tokenChoices(challenges, english) {
  return Object.values(challenges).filter(({ currentLevel }) => currentLevel && currentLevel !== 'NONE').map((token) => ({
    id: token.id,
    name: english.get(token.id) || token.name,
    note: token.currentLevel[0] + token.currentLevel.slice(1).toLowerCase(),
    picture: (token.levelToIconPath || {})[token.currentLevel],
    also: [token.name],
  }));
}

// Small letters without accents and signs, so "KİNG" finds King, "kaisa" Kai'Sa and "kda" K/DA.
const plain = (text) => String(text).normalize('NFKD').toLowerCase().replaceAll('ı', 'i').replace(/[^\p{L}\p{N}\s]/gu, '').trim();

/** Every word has to be in one of the names. What starts with the query comes first. */
export function findByName(items, query, limit = 8) {
  const wanted = plain(query);
  if (!wanted) return [];
  const words = wanted.split(/\s+/);
  const found = items.filter((item) => [item.name, ...item.also].map(plain).some((name) => words.every((word) => name.includes(word))));
  const startsWith = (item) => plain(item.name).startsWith(wanted);
  return [...found.filter(startsWith), ...found.filter((item) => !startsWith(item))].slice(0, limit);
}
