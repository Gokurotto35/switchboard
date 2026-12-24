import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  pick, deepMerge, fromPersisted, isEmpty, subsetLike, countMismatches, categoryOf, championNames,
} from '../../plugin/modules/settingsProfilesLogic.js';

const client = () => ({
  game: {
    Volume: { MasterVolume: 0.18, MusicMute: true, SfxVolume: 0.1 },
    HUD: { ShowTimestamps: false },
  },
  input: {
    GameEvents: { evtCastSpell1: '[q]', evtPlayerAttackMoveClick: '[Shift][Button 2]' },
    Quickbinds: { evtCastSpell1smart: true },
  },
});

test('champion names by number; those of League Classic say so, they have the same names', () => {
  assert.deepEqual(championNames([{ id: -1, name: 'None' }, { id: 1, name: 'Annie' }, { id: 60001, name: 'Annie' }]), { 1: 'Annie', 60001: 'Annie (Classic)' });
  assert.deepEqual(championNames(null), {});
});

test('queues sort into ranked, normal and fun', () => {
  assert.equal(categoryOf({ type: 'RANKED_SOLO_5x5', isRanked: true, mapId: 11, gameMode: 'CLASSIC' }), 'ranked');
  assert.equal(categoryOf({ type: 'RANKED_FLEX_SR', mapId: 11, gameMode: 'CLASSIC' }), 'ranked');
  assert.equal(categoryOf({ type: 'NORMAL', mapId: 11, gameMode: 'CLASSIC' }), 'normal');
  assert.equal(categoryOf({ type: 'SWIFTPLAY', mapId: 11, gameMode: 'SWIFTPLAY' }), 'normal');
  assert.equal(categoryOf({ type: 'ARAM_UNRANKED_5x5', mapId: 12, gameMode: 'ARAM' }), 'fun');
  assert.equal(categoryOf({ type: 'CHERRY', mapId: 30, gameMode: 'CHERRY' }), 'fun');
  assert.equal(categoryOf({ type: 'URF', mapId: 11, gameMode: 'URF' }), 'fun');
  assert.equal(categoryOf(null), 'fun');
});

test('a profile holds only the groups that were ticked', () => {
  const audio = pick(client(), ['audio']);
  assert.deepEqual(Object.keys(audio.game), ['Volume']);
  assert.deepEqual(audio.input, {});

  const keys = pick(client(), ['keys']);
  assert.deepEqual(keys.game, {});
  assert.deepEqual(Object.keys(keys.input).sort(), ['GameEvents', 'Quickbinds']);

  const ui = pick(client(), ['game']);
  assert.deepEqual(Object.keys(ui.game), ['HUD'], 'Interface & game leaves the audio out');
  assert.ok(isEmpty(pick(client(), [])));
});

test('a champion layer goes on top of the mode layer and changes only what it holds', () => {
  const mode = { game: { Volume: { MasterVolume: 0.5 } }, input: {} };
  const yasuo = { game: {}, input: { GameEvents: { evtPlayerAttackMoveClick: '[a]' } } };
  const merged = { game: {}, input: {} };
  for (const layer of [mode, yasuo]) {
    deepMerge(merged.game, layer.game);
    deepMerge(merged.input, layer.input);
  }
  assert.deepEqual(merged, {
    game: { Volume: { MasterVolume: 0.5 } },
    input: { GameEvents: { evtPlayerAttackMoveClick: '[a]' } },
  });
  assert.equal(mode.game.Volume.MasterVolume, 0.5, 'layers are not changed by merging');
});

test('the backup holds the current values of exactly what will change', () => {
  const change = { game: { Volume: { MasterVolume: 0.5 } }, input: { GameEvents: { evtPlayerAttackMoveClick: '[a]' } } };
  const now = client();
  assert.deepEqual(subsetLike(now.game, change.game), { Volume: { MasterVolume: 0.18 } });
  assert.deepEqual(subsetLike(now.input, change.input), { GameEvents: { evtPlayerAttackMoveClick: '[Shift][Button 2]' } });
});

test('a profile counts as active only when every value it holds matches', () => {
  const now = client();
  assert.equal(countMismatches({ Volume: { MasterVolume: 0.18 } }, now.game), 0);
  assert.equal(countMismatches({ Volume: { MasterVolume: 0.18000000715 } }, now.game), 0, 'float noise from the client is ignored');
  assert.equal(countMismatches({ Volume: { MasterVolume: 0.5, MusicMute: true } }, now.game), 1);
  assert.equal(countMismatches({ Missing: { X: 1 } }, now.game), 1);
});

test('PersistedSettings.json imports with the client\'s value types and skips what the client does not list', () => {
  const file = {
    files: [
      { name: 'Game.cfg', sections: [
        { name: 'Volume', settings: [
          { name: 'MasterVolume', value: '0.4500' },
          { name: 'MusicMute', value: '0' },
          { name: 'AroundGameMasterVolume', value: '1.0000' },
        ] },
        { name: 'Chat', settings: [{ name: 'ChatX', value: '10' }] },
      ] },
      { name: 'Input.ini', sections: [
        { name: 'GameEvents', settings: [{ name: 'evtPlayerAttackMoveClick', value: '[a]' }] },
        { name: 'GameEvents.Gangplank', settings: [{ name: 'evtCastSpell1', value: '[e]' }] },
        { name: 'Quickbinds', settings: [{ name: 'evtCastSpell1smart', value: '0' }] },
      ] },
    ],
  };
  const { data, used, skipped } = fromPersisted(file, client());
  assert.deepEqual(data, {
    game: { Volume: { MasterVolume: 0.45, MusicMute: false } },
    input: { GameEvents: { evtPlayerAttackMoveClick: '[a]' }, Quickbinds: { evtCastSpell1smart: false } },
  });
  assert.equal(used, 4);
  assert.equal(skipped, 3);
});

test('Settings Profiles applies late in champ select and restores after', () => {
  const mod = readFileSync(new URL('../../plugin/modules/settingsProfiles.js', import.meta.url), 'utf8');
  assert.ok(mod.includes("'FINALIZATION'"), 'applies near the end of champ select');
  assert.ok(mod.includes("phase === 'GameStart'"), 'game start is the fallback');
  for (const phase of ['EndOfGame', 'Lobby']) assert.ok(mod.includes(`'${phase}'`), `restores on ${phase}`);
  assert.ok(mod.includes('/lol-game-settings/v1/game-settings') && mod.includes('/lol-game-settings/v1/input-settings'),
    'settings go through the client, which writes PersistedSettings.json itself');
});
