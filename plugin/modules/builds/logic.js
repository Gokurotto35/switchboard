/**
 * Builds & Meta: decisions that need neither the League client nor the network,
 * so test/plugin/builds-logic.test.js can run them in Node.
 */
import { isClassic } from '../../core/champions.js';

export const HUB_PAGE = 'Switchboard';
export const FLASH = 4;
export const MIN_GAMES = 100;
export const COUNTER_MIN_GAMES = 200;
export const SITUATIONAL_MAX = 6;
export const MATCHUP_MIN = 300; // games before a matchup build becomes the default

const SKIPPED_MODES = new Set([
  'KIWI', 'CHERRY', // ARAM: Mayhem and Arena: the builds depend on the augments you get
  'JADE', 'KIWI_JADE', // League Classic: nobody has builds for its champions
]);

export function isSkippedMode(gameMode) {
  return SKIPPED_MODES.has(String(gameMode || ''));
}

export function queueFor(flow) {
  if (!flow) return null;
  if (flow.mapId === 11) return 'ranked';
  if (flow.mapId === 12 && flow.gameMode === 'ARAM') return 'aram';
  return null;
}

export function composeItems(champ, bootIds) {
  const isBoot = (id) => bootIds.has(id);
  const top = (champ.cores[0] && champ.cores[0].ids) || [];
  const boot = ((champ.boots[0] && champ.boots[0].ids) || []).find(isBoot);
  const nonBoot = top.filter((id) => !isBoot(id));
  const core = boot == null ? nonBoot : [...nonBoot.slice(0, 1), boot, ...nonBoot.slice(1)];

  const weight = new Map();
  for (const entry of champ.cores.slice(1, 8)) {
    for (const id of entry.ids) {
      if (isBoot(id) || core.includes(id)) continue;
      weight.set(id, (weight.get(id) || 0) + (entry.games || 1));
    }
  }
  const situational = [...weight.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id).slice(0, SITUATIONAL_MAX);
  const starters = (champ.starters[0] && champ.starters[0].ids) || [];
  return { starters: [...starters], core, situational };
}

const rate = (p) => (p.games > 0 ? (p.wins / p.games) * 100 : null);
const runesOf = (p) => ({ primaryStyleId: p.primaryStyleId, subStyleId: p.subStyleId, perkIds: [...p.perkIds] });

const sameRunes = (a, b) => a.runes.perkIds.join() === b.runes.perkIds.join() && a.runes.primaryStyleId === b.runes.primaryStyleId && a.runes.subStyleId === b.runes.subStyleId;
const sameItems = (a, b) => JSON.stringify(a.items) === JSON.stringify(b.items) && String(a.spells) === String(b.spells);

/** Sources that hand over complete builds per side (Lolalytics). */
function prebuiltOptions(champ, myPage) {
  const [pickSide, winSide] = champ.prebuilt;
  const option = (side, id = side.id) => ({
    id, runes: { ...side.runes, perkIds: [...side.runes.perkIds] }, spells: side.spells ? [...side.spells] : null,
    items: side.items, skillOrder: [...side.skillOrder], winRate: shownRate(side), games: side.games,
  });
  const out = [];
  if (myPage) {
    const base = option(pickSide, 'mine');
    out.push({ ...base, runes: runesOf(myPage.runes), spells: myPage.spells ? [...myPage.spells] : base.spells, winRate: null, games: null });
  }
  out.push(option(pickSide));
  if (winSide && winSide.games >= MIN_GAMES && rate(winSide) > rate(pickSide) && !(sameRunes(winSide, pickSide) && sameItems(winSide, pickSide))) {
    out.push(option(winSide));
  }
  return out;
}

const shownRate = (p) => (rate(p) == null ? null : Math.round(rate(p) * 10) / 10);

export function buildOptions(champ, myPage, bootIds) {
  if (champ.prebuilt && champ.prebuilt.length) return prebuiltOptions(champ, myPage);
  const pages = champ.runePages || [];
  if (!pages.length) return [];
  const items = composeItems(champ, bootIds);
  const spells = champ.spells[0] && champ.spells[0].ids.length >= 2 ? champ.spells[0].ids.slice(0, 2) : null;
  const skillOrder = [...champ.skillOrder];

  const byGames = [...pages].sort((a, b) => b.games - a.games);
  const pick = byGames[0];
  const win = pages
    .filter((p) => p.games >= MIN_GAMES && p !== pick)
    .sort((a, b) => rate(b) - rate(a))[0];
  const better = win && rate(win) > rate(pick) ? win : null;

  const shown = (p) => (rate(p) == null ? null : Math.round(rate(p) * 10) / 10);
  const option = (id, p) => ({ id, runes: runesOf(p), spells, items, skillOrder, winRate: shown(p), games: p.games });
  const out = [];
  if (myPage) {
    out.push({ id: 'mine', runes: runesOf(myPage.runes), spells: myPage.spells ? [...myPage.spells] : spells, items, skillOrder, winRate: null, games: null });
  }
  out.push(option('pick', pick));
  if (better) out.push(option('win', better));
  return out;
}

export function defaultOptionId(options, setting) {
  const ids = options.map((o) => o.id);
  if (ids.includes('mine')) return 'mine';
  if (ids.includes(setting)) return setting;
  return ids.includes('pick') ? 'pick' : (ids[0] || null);
}

const isOwnPage = (p) => p.isEditable !== false && p.name === HUB_PAGE;

export function runePageName(championName, keystoneName) {
  const parts = [championName, keystoneName].filter(Boolean);
  return parts.length ? parts.join(' · ') : HUB_PAGE;
}

export function planRunePage({ pages, canAddCustomPage, ownId = null }) {
  const own = pages.find((p) => ownId != null && p.id === ownId && p.isEditable !== false) || pages.find(isOwnPage);
  if (own) return { action: 'put', pageId: own.id };
  if (canAddCustomPage) return { action: 'post' };
  const replaceable = pages.filter((p) => p.isEditable && p.isDeletable);
  const victim = replaceable.find((p) => !p.current) || replaceable.find((p) => p.current);
  if (victim) return { action: 'replace', pageId: victim.id, replacedName: victim.name };
  return { action: 'none' };
}

/** Which spell goes on D and which on F: Flash on its key, two others the way they come. */
export function arrangeSpells(ids, flashKey) {
  const flashIsAt = ids.indexOf(FLASH);
  const wrongWay = flashIsAt >= 0 && flashIsAt !== (flashKey === 'F' ? 1 : 0);
  const [spell1Id, spell2Id] = wrongWay ? [ids[1], ids[0]] : ids;
  return { spell1Id, spell2Id };
}

export function targetOf(session) {
  if (!session) return null;
  const me = (session.myTeam || []).find((p) => p.cellId === session.localPlayerCellId);
  let pick = null;
  for (const group of session.actions || []) {
    for (const a of group || []) {
      if (a && a.actorCellId === session.localPlayerCellId && a.type === 'pick') pick = a;
    }
  }
  const championId = (me && (me.championId || me.championPickIntent)) || (pick && pick.championId) || 0;
  if (!championId) return null;
  return {
    championId,
    position: (me && me.assignedPosition) || '',
    pickActionId: pick ? pick.id : null,
    pickInProgress: Boolean(pick && pick.isInProgress),
    pickCompleted: Boolean(pick && pick.completed),
  };
}

const sameList = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]);

export function isManualChange(written, current) {
  if (!written || !current) return false;
  if (written.perkIds && current.perkIds && !sameList(written.perkIds, current.perkIds)) return true;
  if (written.spell1Id != null && current.spell1Id != null && written.spell1Id !== current.spell1Id) return true;
  if (written.spell2Id != null && current.spell2Id != null && written.spell2Id !== current.spell2Id) return true;
  return false;
}

const entry = (id) => ({ id: String(id), count: 1 });
const newUid = () => (globalThis.crypto && globalThis.crypto.randomUUID ? globalThis.crypto.randomUUID() : `hub-${Date.now()}-${Math.random().toString(16).slice(2)}`);

export function itemSetFor({ championId, championName, roleLabel, items }) {
  const blocks = [
    { type: 'Starter', items: items.starters.map(entry) },
    { type: 'Core', items: items.core.map(entry) },
    { type: 'Situational', items: items.situational.map(entry) },
  ].filter((b) => b.items.length);
  return {
    uid: newUid(),
    title: `${HUB_PAGE} – ${championName}${roleLabel ? ` ${roleLabel}` : ''}`,
    associatedChampions: [championId],
    associatedMaps: [11, 12],
    map: 'any',
    mode: 'any',
    type: 'custom',
    sortrank: 0,
    preferredItemSlots: [],
    blocks,
  };
}

const isHubSet = (s) => typeof (s && s.title) === 'string' && s.title.startsWith(HUB_PAGE);

export function mergeItemSets(sets, next) {
  return [...(sets || []).filter((s) => !isHubSet(s)), next];
}

const LETTERS = [[0.05, 'S+'], [0.15, 'S'], [0.30, 'A+'], [0.50, 'A'], [0.70, 'B'], [0.85, 'C'], [1, 'D']];

export function withTierLetters(rows) {
  const sorted = [...rows].sort((a, b) => b.winRate - a.winRate);
  return sorted.map((r, i) => {
    const pos = (i + 1) / sorted.length;
    return { ...r, rank: i + 1, letter: LETTERS.find(([limit]) => pos <= limit)[1] };
  });
}

export function strongWeak(counters, n = 5) {
  const rows = (counters || [])
    .filter((c) => c.games >= COUNTER_MIN_GAMES)
    .map((c) => ({ ...c, vsWr: (c.wins / c.games) * 100 }))
    .sort((a, b) => b.vsWr - a.vsWr);
  return { strong: rows.slice(0, n), weak: rows.slice(-n).reverse() };
}

const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/gi, '').toLowerCase();

export function matchesSearch(name, query) {
  const q = fold(query);
  return !q || fold(name).includes(q);
}

/** Every champion you can look up a build against, by name. `champions`: number → { name }. */
export function opponents(champions, championId) {
  return [...champions].filter(([id]) => id !== championId && !isClassic(id))
    .map(([id, { name }]) => [id, name])
    .sort(([, a], [, b]) => a.localeCompare(b));
}

/** Meta table rows for one lane: ranked over the whole lane, then filtered by the search. */
export function metaRows(tierRows, lane, query, names) {
  const rows = [];
  for (const r of tierRows || []) {
    const l = r.lanes.find((x) => x.lane === lane);
    if (!l || l.winRate == null) continue;
    const name = (names && names.get(r.championId)) || `#${r.championId}`;
    rows.push({ championId: r.championId, name, winRate: l.winRate, pickRate: l.pickRate, banRate: l.banRate, games: l.games, rank: l.rank, letter: l.letter });
  }
  // Lolalytics rows carry their own rank and tier; op.gg rows get letters from win rate.
  const ranked = rows.length && rows.every((r) => r.rank != null && r.letter)
    ? [...rows].sort((a, b) => a.rank - b.rank)
    : withTierLetters(rows);
  return ranked.filter((r) => matchesSearch(r.name, query));
}

/** The matchup's most played build as the panel's "vs" option. */
export function matchupOption(champ, vsChampionId, bootIds) {
  const base = buildOptions(champ, null, bootIds).find((o) => o.id === 'pick');
  if (!base) return null;
  const games = champ.prebuilt && champ.prebuilt.length ? (champ.summary && champ.summary.games) || base.games : base.games;
  return { ...base, id: 'vs', vsChampionId, games, small: !(games >= MATCHUP_MIN) };
}

const OPP_LANES = ['top', 'jungle', 'mid', 'adc', 'support'];
const MIN_LANE_SHARE = 10; // % of a champion's games in a lane before we call it its lane

/**
 * Who is in my lane on the enemy team. Enemy lanes are hidden, so spread the known
 * enemies over the five lanes by how often each plays each lane, best fit wins.
 * rates: Map championId -> { top, jungle, mid, adc, support } in %.
 */
/** Best spread of the known enemies over the five lanes: Map championId -> lane. */
export function assignLanes({ enemies, rates, fixed = null }) {
  const all = [...new Set((enemies || []).filter((id) => id > 0))].slice(0, 5);
  const pinned = new Map(all.filter((id) => fixed && fixed.has(id)).map((id) => [id, fixed.get(id)]));
  const known = all.filter((id) => !pinned.has(id));
  const share = (id, lane) => ((rates && rates.get(id)) || {})[lane] || 0;
  let best = { score: -Infinity, lanes: [] };
  const used = new Set(pinned.values());
  const lanes = [];
  const assign = (i, score) => {
    if (i === known.length) { if (score > best.score) best = { score, lanes: [...lanes] }; return; }
    for (const lane of OPP_LANES) {
      if (used.has(lane)) continue;
      used.add(lane);
      lanes.push(lane);
      assign(i + 1, score + Math.log(share(known[i], lane) + 0.5));
      lanes.pop();
      used.delete(lane);
    }
  };
  assign(0, 0);
  const guessed = new Map(known.map((id, k) => [id, best.lanes[k]]));
  return new Map(all.map((id) => [id, pinned.has(id) ? pinned.get(id) : guessed.get(id)]));
}

export function inferOpponent({ myLane, enemies, rates, fixed = null }) {
  if (!OPP_LANES.includes(myLane)) return null;
  for (const id of enemies || []) if (fixed && fixed.get(id) === myLane) return id; // you said so
  const lanes = assignLanes({ enemies, rates, fixed });
  const share = (id, lane) => ((rates && rates.get(id)) || {})[lane] || 0;
  for (const [id, lane] of lanes) if (lane === myLane && !(fixed && fixed.has(id))) return share(id, myLane) >= MIN_LANE_SHARE ? id : null;
  return null;
}
