// Penalty UI Suppression, at work in the real hub.
import assert from 'node:assert/strict';
import { flip, inHub, labels, openPageOf } from '../hub-page.mjs';

const PENALTIES = ['low-priority-dialog', 'leaver-buster-lockout-error-dialog', 'queue-dodge-error-dialog', 'ready-check-failer-error-dialog', 'disruptive-gameplay-lockout-error-dialog', 'lol-ready-check-notification-dodge-warning', 'lol-ready-check-notification-dodge-penalty'];
/** The client opens a window with one part in it. Its button says `name`; pressing it lands in window.pressed. */
const openWindow = (hub, className, name = className) => hub.eval((part, okText) => {
  const contents = document.createElement('div');
  contents.innerHTML = `<div class="${part}">Text</div>`;
  window.pressed = window.pressed || [];
  window.sim.windows.add({ data: { contents, okText, onOk: () => window.pressed.push(okText) } });
}, className, name);
/** The window on the page, and the buttons pressed so far. */
const windowsNow = async (hub) => { await hub.wait(50); return hub.eval(() => [[...document.querySelectorAll('.modal .button-ok')].map((b) => b.textContent), window.pressed]); };
const iconShows = (hub) => hub.eval(() => {
  let icon = document.querySelector('.player-restriction-info-component');
  if (!icon) { icon = Object.assign(document.createElement('div'), { className: 'player-restriction-info-component', textContent: '!' }); document.body.append(icon); }
  return icon.getClientRects().length > 0;
});
export default [
  ['Penalty windows: every one of them disappears without a button pressed, also from further back in the line', inHub({}, {}, async (hub) => {
    await openWindow(hub, 'news', 'first');
    for (const part of PENALTIES) await openWindow(hub, part);
    await openWindow(hub, 'news', 'last');
    assert.deepEqual(await windowsNow(hub), [['first'], []]);
    await hub.click('.modal .button-ok');
    assert.deepEqual(await windowsNow(hub), [['last'], ['first']]);
    for (const part of PENALTIES) {
      await openWindow(hub, part); await hub.click('.modal .button-ok');
      assert.deepEqual((await windowsNow(hub))[0], [], part);
      await openWindow(hub, 'news', 'last');
    }
    assert.deepEqual(hub.writes, [], 'above all, the queue goes on');
  })],
  ['Penalty windows: a window that fills in late disappears as well', inHub({}, {}, async (hub) => {
    await openWindow(hub, 'parties-queue-error-dialog', 'late');
    assert.deepEqual((await windowsNow(hub))[0], ['late']);
    await hub.eval(() => { document.querySelector('.parties-queue-error-dialog').innerHTML = '<div class="queue-dodge-error-dialog">You dodged</div>'; });
    assert.deepEqual(await windowsNow(hub), [[], []]);
  })],
  ['Penalty windows: other windows about the queue stay', inHub({}, {}, async (hub) => {
    for (const [part, name] of [['parties-queue-error-dialog', 'level too low'], ['lol-ready-check-notification-connection-warning', 'bad connection']]) {
      await openWindow(hub, part, name);
      assert.deepEqual((await windowsNow(hub))[0], [name]);
      await hub.click('.modal .button-ok');
    }
  })],
  ['Penalty windows: two switches, both work at once and on their own', inHub({ lowPrioWarningSuppress: { enabled: false } }, {}, async (hub) => {
    await openWindow(hub, 'low-priority-dialog');
    assert.deepEqual((await windowsNow(hub))[0], ['low-priority-dialog']);
    assert.equal(await iconShows(hub), false);
    await hub.eval(() => { document.querySelector('.modal').style.zIndex = -1; });
    await openPageOf(hub, 'Penalty UI Suppression');
    const [[windows, windowsHidden], [icon, iconHidden]] = await labels(hub);
    assert.deepEqual([windowsHidden, iconHidden], ['false', 'true']);
    await flip(hub, icon);
    assert.equal(await iconShows(hub), true);
    await flip(hub, windows);
    assert.deepEqual(await windowsNow(hub), [[], []]);
    assert.deepEqual((await hub.saved()).lowPrioWarningSuppress, { enabled: true, restrictionInfoEnabled: false });
    await flip(hub, windows); await openWindow(hub, 'queue-dodge-error-dialog', 'dodge');
    assert.deepEqual((await windowsNow(hub))[0], ['dodge']);
  })],
];
