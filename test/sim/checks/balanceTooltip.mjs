// Mode Balance Info, at work in the real hub.
import assert from 'node:assert/strict';
import { PHASE, SESSION, flip, icon, inHub, inMode, labels, notes, openPageOf } from '../hub-page.mjs';

const WIKI = 'https://wiki.leagueoflegends.com/en-us/Module:ChampionData/data?action=raw';
const BALANCE = `-- <pre>
return {
  ["Ahri"] = { ["id"] = 103, ["stats"] = { ["aram"] = { ["dmg_dealt"] = 0.9, ["healing"] = 1.05 } } },
  ["Annie"] = { ["id"] = 1, ["stats"] = { ["as_ratio"] = 0.6 + 0.025, ["aram"] = { ["dmg_dealt"] = 1 } } },
  ["Bel'Veth"] = { ["id"] = 200, ["stats"] = { ["aram"] = { ["dmg_taken"] = 1.1 } } },
}`;
const ARAM = { [SESSION]: inMode('ARAM'), [WIKI]: BALANCE };
/** Champ select as the client builds it, one of each: grid tile (Annie), bench slot (Ahri), empty slot, player (Bel'Veth), ARAM card (Ahri). */
const showTiles = (hub) => hub.eval((ahri, belveth) => {
  const page = document.createElement('div');
  page.innerHTML = `<style>#tiles > div { position: fixed; } .grid-champion, .portrait-icon { width: 62px; height: 62px; } .champion-bench-item, .bench-champion-background { width: 48px; height: 48px; } .champion-card-component { width: 200px; height: 300px; } .champion-card-component-click-target { position: absolute; inset: 0; }</style>
    <div id="tiles">
      <div class="grid-champion" data-id="1" style="left: 400px; top: 300px"><div class="grid-champion-hitbox"></div></div>
      <div class="champion-bench-item" id="bench" style="left: 500px; top: 20px"><div class="bench-champion-icon"><div class="bench-champion-background" style="${ahri}"></div></div></div>
      <div class="champion-bench-item empty-bench-item" id="empty" style="left: 600px; top: 20px"><div class="bench-champion-icon"><div class="bench-champion-background" style="background-image: url('')"></div></div></div>
      <div class="champion-icon-container" style="left: 0; top: 200px"><div class="champion-icons"><div class="portrait-icon fit-icon" style="${belveth}"></div></div></div>
      <div class="champion-card-component" style="left: 800px; top: 420px"><div class="champion-card-component-champion-layer champion-card-component-champion-layer-1" style="background-image: url(/lol-game-data/assets/ASSETS/Characters/Ahri/Skins/Base/Images/ahri_splash_centered_0.jpg)"></div><div class="champion-card-component-click-target"></div></div>
    </div>`;
  document.body.append(page);
}, icon(103), icon(200));
/** What our line says, null while there is none. */
const lineNow = async (hub) => { await hub.wait(300); return hub.eval(() => { const line = document.getElementById('ah-balance'); return line && [...line.children].map((part) => part.textContent); }); };
const balanceOn = (answers, checks) => inHub({ balanceTooltip: { enabled: true } }, answers, async (hub) => { await showTiles(hub); await checks(hub); });
const AHRI = ['ARAM', '−10% damage dealt', '+5% healing'];
export default [
  ['Mode Balance Info: point at a champion in the grid, on the bench, with a player or on an ARAM card, and its line is there; look away, and it is gone', balanceOn(ARAM, async (hub) => {
    await hub.hover('#bench');
    assert.equal(await lineNow(hub), null, 'not in the lobby');
    await hub.emit(PHASE, 'ChampSelect');
    for (const [tile, line] of [['#bench', AHRI], ['.grid-champion', ['ARAM', 'no changes']], ['.champion-icon-container', ['ARAM', '+10% damage taken']], ['.champion-card-component', AHRI], ['#empty', null]]) {
      await hub.hover(tile);
      assert.deepEqual(await lineNow(hub), line, tile);
    }
    await hub.hover('#bench'); await hub.wait(200); await hub.moveTo(5, 700);
    assert.equal(await lineNow(hub), null);
    await hub.hover('#bench'); await hub.wait(200); await hub.emit(PHASE, 'InProgress');
    assert.equal(await lineNow(hub), null, 'champ select is over');
  })],
  ['Mode Balance Info: good news is green, bad news red', balanceOn({ ...ARAM, [PHASE]: 'ChampSelect' }, async (hub) => {
    await hub.hover('#bench');
    await lineNow(hub);
    assert.deepEqual(await hub.eval(() => [...document.getElementById('ah-balance').children].map((part) => part.className)), ['', 'bad', 'good']);
  })],
  ['Mode Balance Info: the champion under a resting mouse changes, and so does the line', balanceOn({ ...ARAM, [PHASE]: 'ChampSelect' }, async (hub) => {
    await hub.hover('#bench');
    assert.deepEqual(await lineNow(hub), AHRI);
    await hub.eval((style) => document.querySelector('#bench .bench-champion-background').setAttribute('style', style), icon(200));
    assert.deepEqual(await lineNow(hub), ['ARAM', '+10% damage taken']);
    await hub.eval(() => document.querySelector('#bench').remove());
    assert.equal(await lineNow(hub), null);
  })],
  ['Mode Balance Info: ARAM: Mayhem without numbers of its own shows the ARAM ones and says so', balanceOn({ ...ARAM, [SESSION]: inMode('KIWI'), [PHASE]: 'ChampSelect' }, async (hub) => {
    await hub.hover('#bench');
    assert.deepEqual(await lineNow(hub), ['ARAM values', ...AHRI.slice(1)]);
  })],
  ['Mode Balance Info: a normal game: no line, and the wiki is not even asked', balanceOn({ ...ARAM, [SESSION]: inMode('CLASSIC') }, async (hub) => {
    await hub.emit(PHASE, 'ChampSelect'); await hub.hover('#bench');
    assert.equal(await lineNow(hub), null);
    assert.ok(!hub.asked.includes(WIKI));
  })],
  ['Mode Balance Info: the wiki is down or sends a web page: no line, no notice, asked again next time, and only until it answers', balanceOn({ [SESSION]: inMode('ARAM') }, async (hub) => {
    const wikiAsked = () => hub.asked.filter((url) => url === WIKI).length;
    const again = async () => { await hub.emit(PHASE, 'None'); await hub.emit(PHASE, 'ChampSelect'); return lineNow(hub); };
    await hub.hover('#bench');
    assert.equal(await again(), null);
    hub.answers[WIKI] = '<!doctype html><title>Just a moment…</title>';
    assert.equal(await again(), null);
    assert.deepEqual([wikiAsked(), await notes(hub)], [2, []]);
    hub.answers[WIKI] = BALANCE;
    assert.deepEqual(await again(), AHRI);
    assert.deepEqual(await again(), AHRI);
    assert.equal(wikiAsked(), 3);
  })],
  ['Mode Balance Info: the client is reloaded in the middle of champ select: it works', balanceOn({ ...ARAM, [PHASE]: 'ChampSelect' }, async (hub) => {
    await hub.hover('.champion-card-component');
    assert.deepEqual(await lineNow(hub), AHRI);
  })],
  ['Mode Balance Info: the line stays inside the window, off the tile, and lets every click through', balanceOn({ ...ARAM, [PHASE]: 'ChampSelect' }, async (hub) => {
    for (const [tile, side] of [['#bench', 'below'], ['.champion-icon-container', 'below'], ['.champion-card-component', 'above']]) {
      await hub.hover(tile); await lineNow(hub);
      const { line, box, catches } = await hub.eval((selector) => {
        const element = document.getElementById('ah-balance');
        const { left, top, right, bottom } = element.getBoundingClientRect(); const at = document.querySelector(selector).getBoundingClientRect();
        return { line: { left, top, right, bottom }, box: { top: at.top, bottom: at.bottom }, catches: element.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2)) };
      }, tile);
      assert.ok(line.left >= 0 && line.right <= 1280 && line.bottom <= 720, `${tile}: ${JSON.stringify(line)}`);
      assert.ok(side === 'below' ? line.top >= box.bottom : line.bottom <= box.top, `${tile} ${side}: ${JSON.stringify([line, box])}`);
      assert.equal(catches, false);
    }
  })],
  ['Mode Balance Info: its switch works in the middle of champ select', inHub({}, { ...ARAM, [PHASE]: 'ChampSelect' }, async (hub) => {
    await showTiles(hub); await hub.hover('#bench');
    assert.equal(await lineNow(hub), null, 'off for new users');
    await openPageOf(hub, 'Mode Balance Info');
    const [[name, value]] = await labels(hub);
    assert.equal(value, 'false');
    await flip(hub, name); await hub.key('Escape'); await hub.hover('#bench');
    assert.deepEqual(await lineNow(hub), AHRI);
    await openPageOf(hub, 'Mode Balance Info'); await flip(hub, name); await hub.key('Escape'); await hub.hover('#bench');
    assert.equal(await lineNow(hub), null);
    assert.deepEqual((await hub.saved()).balanceTooltip, { enabled: false });
  })],
];
