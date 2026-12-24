// Which champion a part of the client's page shows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { championInPicture } from '../../plugin/modules/championTiles.js';

test('reads the champion from a picture address', () => {
  assert.equal(championInPicture("background-image: url('/lol-game-data/assets/v1/champion-icons/103.png');"), 103);
  for (const none of ['', null, undefined, "url('/lol-game-data/assets/v1/champion-icons/-1.png')", "url('/fe/lol-champ-select/images/champion-grid/random-champion.png')"]) {
    assert.equal(championInPicture(none), 0, String(none));
  }
});

test('large pictures carry a name instead of the number', () => {
  const names = new Map([['monkeyking', 62]]);
  const splash = 'background-image: url(/lol-game-data/assets/ASSETS/Characters/MonkeyKing/Skins/Base/Images/monkeyking_splash_centered_0.jpg)';
  assert.equal(championInPicture(splash, names), 62);
  assert.equal(championInPicture(splash), 0, 'nobody told us the names');
  assert.equal(championInPicture(splash.replace('MonkeyKing', 'Bravery'), names), 0);
});
