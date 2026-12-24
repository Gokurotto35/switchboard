// ARAM No Cooldown, at work in the real hub.
import assert from 'node:assert/strict';
import { flip, icon, inHub, labels, notes, openPageOf } from '../hub-page.mjs';

const swap = (id) => `POST /lol-champ-select/v1/session/bench/swap/${id}`;
/** A bench like the client's: [champion id, extra classes]. The client answers clicks on a slot itself, unless the slot waits; after a swap it waits. */
const showBench = (hub, ...slots) => hub.eval((list) => {
  document.getElementById('bench')?.remove();
  const bench = Object.assign(document.createElement('div'), { id: 'bench', className: 'champion-bench' });
  bench.innerHTML = `<style>.champion-bench-item { display: inline-block; width: 48px; height: 48px; } .bench-champion-icon, .bench-champion-background { width: 100%; height: 100%; }
    .cooldown-mask { visibility: hidden; } .bench-container .champion-bench-item:is(.on-cooldown1, .on-cooldown2, .on-cooldown3) .cooldown-mask { visibility: visible; }</style>
    <div class="bench-container">${list.map(([id, classes]) => `<div class="champion-bench-item ${classes}" id="slot-${id}"><div class="bench-champion-icon"><div class="bench-champion-background" style="background-image: url('/lol-game-data/assets/v1/champion-icons/${id}.png');"></div><div class="cooldown-mask"></div></div></div>`).join('')}</div>`;
  window.byClient = [];
  bench.addEventListener('click', (e) => { const slot = e.target.closest('.champion-bench-item'); if (/on-cooldown/.test(slot.className)) return; window.byClient.push(slot.id); slot.classList.add('on-cooldown1'); });
  document.body.append(bench);
}, slots);
const cover = (hub, id) => hub.eval((slot) => getComputedStyle(document.querySelector(`#slot-${slot} .cooldown-mask`)).visibility, id);
const benchOn = (checks) => inHub({ aramNocd: { enabled: true } }, {}, checks);
export default [
  ['ARAM No Cooldown: a click during the wait swaps to exactly that champion', benchOn(async (hub) => {
    await showBench(hub, [103, 'on-cooldown2'], [1, 'on-cooldown1'], [200, 'on-cooldown3']);
    await hub.click('#slot-1'); await hub.click('#slot-200'); await hub.wait(150);
    assert.deepEqual(hub.writes, [swap(1), swap(200)]);
  })],
  ['ARAM No Cooldown: without the wait the client handles the click, we send nothing', benchOn(async (hub) => {
    await showBench(hub, [103, '']);
    await hub.click('#slot-103'); await hub.wait(150);
    assert.deepEqual([hub.writes, await hub.eval(() => window.byClient)], [[], ['slot-103']]);
  })],
  ['ARAM No Cooldown: a double click counts once, so it never swaps you back', benchOn(async (hub) => {
    await showBench(hub, [103, 'on-cooldown1'], [1, '']);
    await hub.click('#slot-103', undefined, 2); await hub.click('#slot-1', undefined, 2); await hub.wait(150);
    assert.deepEqual([hub.writes, await hub.eval(() => window.byClient)], [[swap(103)], ['slot-1']]);
  })],
  ['ARAM No Cooldown: you keep clicking an empty slot: the first click that meets a champion counts', benchOn(async (hub) => {
    await showBench(hub, [103, 'on-cooldown2 empty-bench-item']);
    await hub.click('#slot-103', undefined, 2);
    await hub.eval(() => document.querySelector('#slot-103').classList.remove('empty-bench-item'));
    const at = await hub.find('#slot-103');
    await hub.clickAt(...at, 3); await hub.clickAt(...at, 4); await hub.wait(150);
    assert.deepEqual(hub.writes, [swap(103)]);
  })],
  ['ARAM No Cooldown: empty, locked and not yet available slots do nothing', benchOn(async (hub) => {
    await showBench(hub, [103, 'on-cooldown1 empty-bench-item'], [1, 'on-cooldown1 locked-out'], [200, 'on-cooldown1 waiting-on-finalization']);
    for (const id of [103, 1, 200]) await hub.click(`#slot-${id}`);
    await hub.eval(() => { document.dispatchEvent(new MouseEvent('click')); }); // sent by a script, to nothing in particular
    await hub.wait(150);
    assert.deepEqual(hub.writes, []);
  })],
  ['ARAM No Cooldown: a refused swap says nothing, and the next click works, also a quick one', benchOn(async (hub) => {
    hub.refused.add(swap(103));
    await showBench(hub, [103, 'on-cooldown1'], [1, 'on-cooldown1']);
    await hub.click('#slot-103'); await hub.wait(100); await hub.clickAt(...await hub.find('#slot-103'), 2); await hub.wait(100);
    await hub.click('#slot-1'); await hub.wait(100);
    assert.deepEqual(hub.writes, [swap(103), swap(103), swap(1)]);
    assert.deepEqual(await notes(hub), []);
  })],
  ['ARAM No Cooldown: a double click on a champion that somebody else just took does not get you another one', benchOn(async (hub) => {
    hub.refused.add(swap(103));
    await showBench(hub, [103, 'on-cooldown1']);
    await hub.click('#slot-103'); await hub.wait(100);
    await hub.eval((theirs) => { document.querySelector('#slot-103 .bench-champion-background').setAttribute('style', theirs); }, icon(1));
    const at = await hub.find('#slot-103');
    await hub.clickAt(...at, 2); await hub.wait(150);
    assert.deepEqual(hub.writes, [swap(103)]);
    await hub.clickAt(...at, 1); await hub.wait(150);
    assert.deepEqual(hub.writes, [swap(103), swap(1)], 'a new click is a new wish');
  })],
  ['ARAM No Cooldown: no dark cover while it is on; switched off, everything is as it was', benchOn(async (hub) => {
    await showBench(hub, [103, 'on-cooldown1']);
    assert.equal(await cover(hub, 103), 'hidden');
    await openPageOf(hub, 'ARAM No Cooldown');
    assert.deepEqual(await labels(hub), [['Enable ARAM No Cooldown', 'true']]);
    await flip(hub, 'Enable ARAM No Cooldown'); await hub.key('Escape');
    assert.equal(await cover(hub, 103), 'visible');
    await hub.click('#slot-103'); await hub.wait(150);
    assert.deepEqual(hub.writes, []);
    assert.equal((await hub.saved()).aramNocd.enabled, false);
  })],
];
