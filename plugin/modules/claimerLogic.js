/**
 * Auto Claimer: works out what to claim, craft or buy from what the client reports.
 * It never makes a real choice for you, never disenchants, and only ever spends
 * Blue Essence on items that cost exactly 1.
 */
export const CRAFT_CAP = 25; // repeats per recipe in one sweep
const ALLOWED_CRAFTS = new Set(['OPEN', 'FORGE']); // never DISENCHANT, REROLL or UPGRADE

/** Event reward tracks with rewards waiting. */
export function eventClaims(events) {
  return (events || [])
    .filter((e) => e && e.eventId && e.eventInfo && e.eventInfo.unclaimedRewardCount > 0)
    .map((e) => ({ method: 'POST', path: `/lol-event-hub/v1/events/${e.eventId}/reward-track/claim-all`, body: null, label: e.eventInfo.eventName || e.eventId }));
}

/**
 * Rewards waiting for a selection. Claimed only when there is no real choice: the number
 * of rewards equals both the minimum and the maximum you must pick. Others are listed in
 * needsChoice so the hub can tell you about them.
 */
export function grantClaims(grants) {
  const claims = [];
  const needsChoice = [];
  for (const g of grants || []) {
    const info = (g && g.info) || {};
    const group = (g && g.rewardGroup) || {};
    if (info.status !== 'PENDING_SELECTION') continue;
    const rewards = group.rewards || [];
    const cfg = group.selectionStrategyConfig || {};
    const n = rewards.length;
    if (n > 0 && cfg.minSelectionsAllowed === n && cfg.maxSelectionsAllowed === n) {
      claims.push({
        method: 'POST',
        path: `/lol-rewards/v1/grants/${info.id}/select`,
        body: { grantId: info.id, rewardGroupId: info.rewardGroupId, selections: rewards.map((r) => r.id) },
        label: rewards.map((r) => (r.localizations && r.localizations.title) || r.id).join(', '),
      });
    } else {
      needsChoice.push(info.id);
    }
  }
  return { claims, needsChoice };
}

/** One recipe, repeated as often as every ingredient allows (owned: Map lootId → count). */
function ingredients(lootId, recipe) {
  const ids = (recipe.slots || []).map((s) => (s.lootIds && s.lootIds[0]) || lootId);
  const need = new Map();
  (recipe.slots || []).forEach((s, i) => need.set(ids[i], (need.get(ids[i]) || 0) + (s.quantity || 1)));
  return { ids, need };
}

export function craftPlan(lootId, recipe, owned) {
  if (!recipe || !ALLOWED_CRAFTS.has(recipe.type)) return null;
  const { ids, need } = ingredients(lootId, recipe);
  let repeat = CRAFT_CAP;
  for (const [id, q] of need) repeat = Math.min(repeat, Math.floor((owned.get(id) || 0) / q));
  if (!ids.length || repeat < 1) return null;
  return { method: 'POST', path: `/lol-loot/v1/recipes/${recipe.recipeName}/craft?repeat=${repeat}`, body: ids, repeat, label: recipe.recipeName };
}

const isChest = (item) => /CHEST/i.test(`${item.type || ''} ${item.lootId || ''}`);

/**
 * Loot crafts to run, in order: forge key fragments, open chests, open mystery items.
 * Counts are updated as plans are made, so keys forged first can open chests later.
 * options: { forgeKeys, openChests, openMystery }; recipesById: lootId → recipes.
 */
export function lootPlans(loot, recipesById, options = {}) {
  const owned = new Map((loot || []).map((l) => [l.lootId, l.count || 0]));
  const recipeOf = (id, type) => ((recipesById && recipesById[id]) || []).find((r) => r.type === type);
  const plans = [];
  const take = (item, type) => {
    const recipe = recipeOf(item.lootId, type);
    const p = craftPlan(item.lootId, recipe, owned);
    if (!p) return;
    for (const [id, q] of ingredients(item.lootId, recipe).need) owned.set(id, (owned.get(id) || 0) - q * p.repeat);
    if (p.label === 'MATERIAL_key_fragment_forge') owned.set('MATERIAL_key', (owned.get('MATERIAL_key') || 0) + p.repeat);
    plans.push(p);
  };
  const items = loot || [];
  if (options.forgeKeys) items.filter((l) => l.lootId === 'MATERIAL_key_fragment').forEach((l) => take(l, 'FORGE'));
  if (options.openChests) items.filter(isChest).forEach((l) => take(l, 'OPEN'));
  if (options.openMystery) items.filter((l) => !isChest(l)).forEach((l) => take(l, 'OPEN'));
  return plans;
}

/** Store items costing exactly 1 Blue Essence that you don't own yet. RP prices are ignored. */
export function shopPlan(catalog, ownedKeys = new Set()) {
  return (catalog || [])
    .filter((it) => it && it.active && (it.prices || []).some((p) => p.currency === 'IP' && p.cost === 1))
    .filter((it) => !ownedKeys.has(`${it.inventoryType}:${it.itemId}`))
    .map((it) => ({
      method: 'POST',
      path: '/lol-purchase-widget/v2/purchaseItems',
      body: { items: [{ itemKey: { inventoryType: it.inventoryType, itemId: it.itemId }, purchaseCurrencyInfo: { currencyType: 'IP', price: 1, purchasableQuantity: 1 }, quantity: 1, source: 'cdp' }] },
      label: `${it.inventoryType} ${it.itemId}`,
    }));
}

export const LOG_MAX = 20;
/** The claimer's history, newest first, at most LOG_MAX entries. */
export function addLog(log, text, at = Date.now()) {
  return [{ at, text }, ...(Array.isArray(log) ? log : [])].slice(0, LOG_MAX);
}
