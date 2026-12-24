/**
 * Ban Blocker: a champion you are holding (hovering) can't be banned by your team. When a
 * blocked teammate hovers a ban, hold that champion until the threat passes.
 */
const flat = (session) => ((session && session.actions) || []).flat();

/** Your teammates (not you), from the champ select session. */
export function allies(session) {
  const me = session && session.localPlayerCellId;
  return ((session && session.myTeam) || []).filter((p) => p.cellId !== me);
}

/** Your pick action that is not completed yet, or null. */
export function myPickAction(session) {
  const me = session && session.localPlayerCellId;
  return flat(session).find((a) => a.type === 'pick' && a.actorCellId === me && !a.completed) || null;
}

/** Uncompleted bans hovered by blocked teammates. blocked: Set of cellIds, or 'all'. */
export function banThreats(session, blocked) {
  const allyCells = new Set(allies(session).map((p) => p.cellId));
  return flat(session)
    .filter((a) => a.type === 'ban' && !a.completed && a.championId > 0 && allyCells.has(a.actorCellId))
    .filter((a) => blocked === 'all' || (blocked && blocked.has(a.actorCellId)))
    .map((a) => ({ actionId: a.id, actorCellId: a.actorCellId, championId: a.championId, isInProgress: !!a.isInProgress }));
}

/**
 * The threat to hold against. Skips champions an ally already has, champions you can't pick
 * and champions the client refused a moment ago (refused: Map championId → until-time).
 * Prefers the ban being made right now, then the champion you already hold, then the hover
 * seen first (since: Map 'actionId:championId' → first-seen time).
 */
export function chooseThreat(threats, { allyChampions, pickable, refused, now, mine, since }) {
  const ok = (threats || []).filter((t) => !allyChampions.has(t.championId)
    && (!pickable || pickable.has(t.championId))
    && !((refused.get(t.championId) || 0) > now));
  if (!ok.length) return null;
  const seen = (t) => since.get(`${t.actionId}:${t.championId}`) ?? now;
  return [...ok].sort((a, b) => (b.isInProgress - a.isInProgress)
    || ((b.championId === mine) - (a.championId === mine))
    || (seen(a) - seen(b)))[0];
}
