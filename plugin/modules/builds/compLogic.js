/**
 * Team-comp check from the client's own champion data (/lol-game-data/assets/v1/champions/{id}.json):
 * damage type, and 1–3 ratings for durability and crowd control.
 */
const MIN_KNOWN = 4;
const MAGIC = { kMagic: 1, kMixed: 0.5, kPhysical: 0 };

/** Gaps in a team: 'allPhysical', 'allMagic', 'noFrontline', 'lowCc' (needs 4+ known champions). */
export function compWarnings(champs, minKnown = MIN_KNOWN) {
  const list = (champs || []).filter(Boolean);
  if (list.length < minKnown) return [];
  const magic = list.reduce((s, c) => s + (MAGIC[(c.tacticalInfo || {}).damageType] ?? 0.5), 0);
  const physical = list.length - magic;
  const out = [];
  if (magic <= 0.5) out.push('allPhysical');
  if (physical <= 0.5) out.push('allMagic');
  if (!list.some((c) => ((c.playstyleInfo || {}).durability || 0) >= 3)) out.push('noFrontline');
  if (!list.some((c) => ((c.playstyleInfo || {}).crowdControl || 0) >= 3)) out.push('lowCc');
  return out;
}

/** Your team with your pick: what is still missing, and what your pick fixes. */
export function teamComp(teammates, mine) {
  const warnings = compWarnings([...(teammates || []), mine]);
  if (!mine) return { warnings, fixes: [] };
  // Before your pick there is one champion fewer, so judge it with one fewer needed.
  const before = compWarnings(teammates, MIN_KNOWN - 1);
  return { warnings, fixes: before.filter((w) => !warnings.includes(w)) };
}
