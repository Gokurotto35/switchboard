import test from 'node:test';
import assert from 'node:assert/strict';
import { compWarnings, teamComp } from '../../plugin/modules/builds/compLogic.js';

const c = (damageType, durability, crowdControl) => ({ tacticalInfo: { damageType }, playstyleInfo: { durability, crowdControl } });
const belveth = c('kPhysical', 1, 2), jhin = c('kPhysical', 1, 2), malphite = c('kMagic', 3, 3), ahri = c('kMagic', 1, 2), mixed = c('kMixed', 2, 2);

test('no warnings with fewer than 4 known champions', () => {
  assert.deepEqual(compWarnings([belveth, jhin, jhin]), []);
});

test('all physical, no frontline, little crowd control', () => {
  assert.deepEqual(compWarnings([belveth, jhin, belveth, jhin]), ['allPhysical', 'noFrontline', 'lowCc']);
});

test('all magic', () => {
  assert.deepEqual(compWarnings([ahri, ahri, malphite, ahri]), ['allMagic']);
});

test('mixed damage counts half', () => {
  assert.deepEqual(compWarnings([belveth, jhin, belveth, mixed, malphite]), []);
  assert.ok(compWarnings([belveth, jhin, belveth, mixed]).includes('allPhysical'), 'one mixed is only half a magic source');
});

test('teamComp says what your pick fixes and what is still missing', () => {
  const team = [belveth, jhin, belveth, jhin];
  const r = teamComp(team, malphite);
  assert.deepEqual(r.fixes, ['allPhysical', 'noFrontline', 'lowCc']);
  assert.deepEqual(r.warnings, []);
  const r2 = teamComp(team, ahri);
  assert.deepEqual(r2.fixes, ['allPhysical']);
  assert.deepEqual(r2.warnings, ['noFrontline', 'lowCc']);
  assert.deepEqual(teamComp([belveth, jhin], null), { warnings: [], fixes: [] });
});
