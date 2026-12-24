import test from 'node:test';
import assert from 'node:assert/strict';
import { eventClaims, grantClaims, craftPlan, lootPlans, shopPlan, CRAFT_CAP } from '../../plugin/modules/claimerLogic.js';

test('eventClaims: only events with unclaimed rewards', () => {
  const ev = [
    { eventId: 'a', eventInfo: { eventName: 'Worlds', unclaimedRewardCount: 2 } },
    { eventId: 'b', eventInfo: { eventName: 'Road', unclaimedRewardCount: 0 } },
  ];
  assert.deepEqual(eventClaims(ev), [{ method: 'POST', path: '/lol-event-hub/v1/events/a/reward-track/claim-all', body: null, label: 'Worlds' }]);
  assert.deepEqual(eventClaims(null), []);
});

const grant = (id, status, strategy, rewards, min = 1, max = 1) => ({
  info: { id, status, rewardGroupId: 'g-' + id },
  rewardGroup: { rewardStrategy: strategy, selectionStrategyConfig: { minSelectionsAllowed: min, maxSelectionsAllowed: max }, rewards: rewards.map((r) => ({ id: r, localizations: { title: 'R' + r } })) },
});

test('grantClaims: claims a "pick 1 of 1" grant, leaves real choices to you', () => {
  const { claims, needsChoice } = grantClaims([
    grant('one', 'PENDING_SELECTION', 'SELECTION', ['x']),
    grant('two', 'PENDING_SELECTION', 'SELECTION', ['x', 'y']),
    grant('done', 'FULFILLED', 'SELECTION', ['x']),
    grant('all', 'PENDING_SELECTION', 'SELECTION', ['x', 'y'], 2, 2),
  ]);
  assert.deepEqual(claims.map((c) => c.path), ['/lol-rewards/v1/grants/one/select', '/lol-rewards/v1/grants/all/select']);
  assert.deepEqual(claims[0].body, { grantId: 'one', rewardGroupId: 'g-one', selections: ['x'] });
  assert.deepEqual(claims[1].body.selections, ['x', 'y']);
  assert.deepEqual(needsChoice, ['two']);
});

const owned = new Map([['MATERIAL_key_fragment', 7], ['MATERIAL_key', 2], ['CHEST_generic', 5]]);

test('craftPlan: repeat as often as every ingredient allows, capped', () => {
  const forge = { recipeName: 'MATERIAL_key_fragment_forge', type: 'FORGE', slots: [{ lootIds: [], quantity: 3 }] };
  assert.deepEqual(craftPlan('MATERIAL_key_fragment', forge, owned),
    { method: 'POST', path: '/lol-loot/v1/recipes/MATERIAL_key_fragment_forge/craft?repeat=2', body: ['MATERIAL_key_fragment'], repeat: 2, label: 'MATERIAL_key_fragment_forge' });
  const open = { recipeName: 'CHEST_generic_OPEN', type: 'OPEN', slots: [{ lootIds: ['CHEST_generic'], quantity: 1 }, { lootIds: ['MATERIAL_key'], quantity: 1 }] };
  assert.equal(craftPlan('CHEST_generic', open, owned).repeat, 2, 'limited by keys');
  assert.equal(craftPlan('CHEST_generic', open, new Map([['CHEST_generic', 5]])), null, 'no key, no craft');
  assert.equal(craftPlan('X', { ...forge, slots: [{ lootIds: [], quantity: 1 }] }, new Map([['X', 999]])).repeat, CRAFT_CAP);
});

test('lootPlans: forge keys, open chests and mystery items only when switched on, never disenchant', () => {
  const loot = [
    { lootId: 'MATERIAL_key_fragment', type: 'MATERIAL', count: 7 },
    { lootId: 'MATERIAL_key', type: 'MATERIAL', count: 2 },
    { lootId: 'CHEST_generic', type: 'CHEST', count: 5 },
    { lootId: 'MYSTERY_ward', type: 'WARD_SKIN', count: 1 },
    { lootId: 'CHAMPION_RENTAL_1', type: 'CHAMPION_RENTAL', count: 1 },
  ];
  const recipes = {
    MATERIAL_key_fragment: [{ recipeName: 'MATERIAL_key_fragment_forge', type: 'FORGE', slots: [{ lootIds: [], quantity: 3 }] }],
    CHEST_generic: [{ recipeName: 'CHEST_generic_OPEN', type: 'OPEN', slots: [{ lootIds: ['CHEST_generic'], quantity: 1 }, { lootIds: ['MATERIAL_key'], quantity: 1 }] }],
    MYSTERY_ward: [{ recipeName: 'MYSTERY_ward_OPEN', type: 'OPEN', slots: [{ lootIds: [], quantity: 1 }] }],
    CHAMPION_RENTAL_1: [{ recipeName: 'CHAMPION_RENTAL_disenchant', type: 'DISENCHANT', slots: [{ lootIds: [], quantity: 1 }] }],
  };
  const names = (o) => lootPlans(loot, recipes, o).map((p) => p.label);
  assert.deepEqual(names({ forgeKeys: true, openChests: true, openMystery: true }), ['MATERIAL_key_fragment_forge', 'CHEST_generic_OPEN', 'MYSTERY_ward_OPEN']);
  assert.deepEqual(names({ forgeKeys: true, openChests: false, openMystery: false }), ['MATERIAL_key_fragment_forge']);
  assert.deepEqual(names({}), []);
});

test('lootPlans: forged keys are counted before chests use them', () => {
  const loot = [{ lootId: 'MATERIAL_key', type: 'MATERIAL', count: 1 }, { lootId: 'CHEST_generic', type: 'CHEST', count: 3 }];
  const recipes = { CHEST_generic: [{ recipeName: 'CHEST_generic_OPEN', type: 'OPEN', slots: [{ lootIds: ['CHEST_generic'], quantity: 1 }, { lootIds: ['MATERIAL_key'], quantity: 1 }] }] };
  assert.equal(lootPlans(loot, recipes, { openChests: true })[0].repeat, 1);
});

test('shopPlan: exactly 1 Blue Essence, active, not owned; RP never', () => {
  const cat = [
    { itemId: 1, inventoryType: 'EMOTE', active: true, prices: [{ currency: 'IP', cost: 1 }] },
    { itemId: 2, inventoryType: 'EMOTE', active: true, prices: [{ currency: 'IP', cost: 1 }] },
    { itemId: 3, inventoryType: 'EMOTE', active: true, prices: [{ currency: 'RP', cost: 1 }] },
    { itemId: 4, inventoryType: 'EMOTE', active: false, prices: [{ currency: 'IP', cost: 1 }] },
    { itemId: 5, inventoryType: 'ICON', active: true, prices: [{ currency: 'IP', cost: 450 }] },
    { itemId: 6, inventoryType: 'ICON', active: true, prices: [{ currency: 'RP', cost: 1 }, { currency: 'IP', cost: 1 }] },
  ];
  const plans = shopPlan(cat, new Set(['EMOTE:2']));
  assert.deepEqual(plans.map((p) => p.label), ['EMOTE 1', 'ICON 6']);
  assert.deepEqual(plans[0].body, { items: [{ itemKey: { inventoryType: 'EMOTE', itemId: 1 }, purchaseCurrencyInfo: { currencyType: 'IP', price: 1, purchasableQuantity: 1 }, quantity: 1, source: 'cdp' }] });
  assert.ok(plans.every((p) => p.body.items[0].purchaseCurrencyInfo.currencyType === 'IP'));
});

import { addLog, LOG_MAX } from '../../plugin/modules/claimerLogic.js';
test('addLog keeps the newest entries first, capped', () => {
  let log = [];
  for (let i = 0; i < LOG_MAX + 3; i++) log = addLog(log, `entry ${i}`, i);
  assert.equal(log.length, LOG_MAX);
  assert.deepEqual(log[0], { at: LOG_MAX + 2, text: `entry ${LOG_MAX + 2}` });
  assert.deepEqual(addLog(null, 'x', 1), [{ at: 1, text: 'x' }]);
});
