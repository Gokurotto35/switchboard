// Checks the hub's settings rows and notifications in headless Chrome: node test/sim/run-parts.mjs [picture.png]
import assert from 'node:assert/strict';
import { openPage, runChecks } from './browser.mjs';
import { clickEntry, menuEntries } from './hub-page.mjs';

const page = await openPage('/test/sim/parts.html');
const got = () => page.eval(() => window.sim.got.splice(0));
const switchState = () => page.eval(() => document.querySelector('[role=switch]').getAttribute('aria-checked'));
const toasts = () => page.eval(() => [...document.querySelectorAll('.ah-toast')].map((e) => e.textContent));
const searchText = () => page.eval(() => document.querySelector('.ah-search').value);
const searchFor = async (text) => { await page.eval(() => document.querySelector('.ah-search').select()); await page.type(text); await page.wait(30); };
/** The matches on the page, or the line that stands in their place; null while the list is closed. */
const found = () => page.eval(() => {
  const list = document.querySelector('.ah-matches');
  if (!list) return null;
  const matches = [...list.querySelectorAll('.ah-match')].map((e) => [...e.querySelectorAll('span')].map((part) => part.textContent).filter(Boolean).map((text, at) => (at ? `(${text})` : text)).join(' '));
  return matches.length ? matches : list.textContent;
});
const rightClick = async () => page.clickAt(...await page.find('#spot'), 1, 'right');

const failed = await runChecks([
  ['toggle row: a click on the switch turns it on', async () => {
    assert.equal(await switchState(), 'false');
    await page.click('[role=switch]');
    assert.deepEqual(await got(), [['toggle', true]]);
    assert.equal(await switchState(), 'true');
  }],
  ['toggle row: the text is clickable too', async () => {
    await page.click('.ah-row-label', 'Auto-apply runes');
    assert.deepEqual(await got(), [['toggle', false]]);
    assert.equal(await switchState(), 'false');
  }],
  ['toggle row: Space on the focused switch flips it once', async () => {
    await page.eval(() => document.querySelector('[role=switch]').focus());
    await page.key(' ');
    assert.deepEqual(await got(), [['toggle', true]]);
  }],
  ['toggle row: the switch says what it is to a screen reader', async () => {
    assert.equal(await page.eval(() => document.querySelector('[role=switch]').getAttribute('aria-label')), 'Auto-apply runes');
  }],
  ['select row: starts on the saved value and hands back the option\'s own value', async () => {
    assert.equal(await page.eval(() => document.querySelector('select').selectedOptions[0].textContent), 'Diamond+');
    await page.eval(() => document.querySelector('select').focus());
    await page.key('ArrowUp');
    assert.deepEqual(await got(), [['select', 10]], 'a number stays a number');
  }],
  ['number row: saves what you type, on its steps', async () => {
    await page.eval(() => document.querySelector('.ah-number').select());
    await page.type('3.4');
    await page.key('Enter');
    assert.deepEqual(await got(), [['number', 3.5]]);
    assert.equal(await page.eval(() => document.querySelector('.ah-number').value), '3.5');
  }],
  ['number row: a comma is a decimal point, letters keep the old number', async () => {
    const type = async (text) => { await page.eval(() => document.querySelector('.ah-number').select()); await page.type(text); await page.key('Enter'); return page.eval(() => document.querySelector('.ah-number').value); };
    assert.equal(await type('2,5'), '2.5');
    assert.deepEqual(await got(), [['number', 2.5]]);
    assert.equal(await type('abc'), '2.5');
    assert.deepEqual(await got(), []);
  }],
  ['number row: too much becomes the most, an empty box keeps the old number', async () => {
    await page.eval(() => document.querySelector('.ah-number').select());
    await page.type('99');
    await page.key('Enter');
    assert.deepEqual(await got(), [['number', 10]]);
    await page.eval(() => document.querySelector('.ah-number').select());
    await page.key('Backspace');
    await page.key('Enter');
    assert.deepEqual(await got(), []);
    assert.equal(await page.eval(() => document.querySelector('.ah-number').value), '10');
  }],
  ['search row: shows the current choice; typing offers matches; Enter takes the first one', async () => {
    await page.eval(() => document.getElementById('box').append(window.sim.search));
    assert.deepEqual([await found(), await searchText()], [null, 'Lux']);
    await searchFor('an');
    assert.deepEqual(await found(), ['Annie (not owned)', 'Anivia']);
    await page.key('Enter');
    assert.deepEqual([await got(), await found(), await searchText()], [[['chosen', 'Annie']], null, 'Annie']);
  }],
  ['search row: a click on a match takes that one; nothing found is said', async () => {
    await searchFor('zed');
    assert.deepEqual(await found(), 'Nothing found.');
    await page.key('Enter');
    assert.deepEqual(await got(), []);
    await searchFor('a');
    assert.equal((await found()).length, 8);
    await page.click('.ah-match', 'Ashe');
    assert.deepEqual([await got(), await found(), await searchText()], [[['chosen', 'Ashe']], null, 'Ashe']);
  }],
  ['search row: Escape closes the matches and nothing else; the next one reaches the menu', async () => {
    await searchFor('ah');
    await page.key('Escape');
    assert.deepEqual([await got(), await found(), await searchText()], [[], null, 'Ashe'], 'the choice stays');
    await page.key('Escape');
    assert.deepEqual(await got(), [['escape reached the menu']]);
  }],
  ['search row: a click elsewhere closes the matches, Tab goes into them', async () => {
    await searchFor('ah');
    await page.key('Tab');
    assert.equal(await page.eval(() => document.activeElement.textContent), 'Ahri');
    assert.deepEqual(await found(), ['Ahri']);
    await page.clickAt(900, 600);
    assert.deepEqual([await got(), await found(), await searchText()], [[], null, 'Ashe']);
  }],
  ['search row: a slow answer to what you typed before changes nothing any more', async () => {
    await page.eval(() => { window.sim.slow.a = new Promise((ok) => { window.sim.answer = ok; }); });
    await searchFor('ah');
    assert.deepEqual(await found(), ['Ahri']);
    await page.eval(() => { window.sim.answer(); }); await page.wait(50);
    assert.deepEqual(await found(), ['Ahri']);
    await page.key('Escape');
    await page.eval(() => { window.sim.slow.lux = new Promise((ok) => { window.sim.answer = ok; }); });
    await searchFor('lux');
    assert.equal(await found(), 'Searching…');
    await page.key('Escape');
    await page.eval(() => { window.sim.answer(); }); await page.wait(50);
    assert.equal(await found(), null, 'closed stays closed');
  }],
  ['search row: no answer is not the same as nothing found; an emptied box asks nothing and gets its choice back', async () => {
    await page.eval(() => { window.sim.slow.x = Promise.reject(new Error('made to fail')); window.sim.slow.x.catch(() => {}); });
    await searchFor('x');
    assert.equal(await found(), 'No answer. Try again in a moment.');
    await page.key('Backspace'); await page.wait(30);
    assert.deepEqual([await found(), await searchText()], [null, '']);
    await page.clickAt(900, 600);
    assert.deepEqual([await got(), await searchText()], [[], 'Ashe']);
  }],
  ['search row: Clear empties it', async () => {
    await page.click('.ah-clear');
    assert.deepEqual([await got(), await searchText()], [[['cleared']], '']);
    await page.eval(() => window.sim.search.remove());
  }],
  ['onElement finds what is there, what comes later (also inside other parts) and what comes back, until stopped', async () => {
    const seen = await page.eval(async () => {
      const list = [];
      const later = () => new Promise((ok) => setTimeout(ok, 0));
      const add = (html) => { const box = document.createElement('div'); box.innerHTML = html; document.body.append(box); return box; };
      add('<i class="probe" id="there"></i>');
      const stop = window.sim.onElement('.probe', (e) => list.push(e.id));
      const inside = add('<b><i class="probe" id="inside"></i></b>');
      document.body.append(Object.assign(document.createElement('i'), { className: 'probe', id: 'itself' }));
      await later();
      inside.remove();
      document.body.append(inside);
      await later();
      stop();
      add('<i class="probe" id="too-late"></i>');
      await later();
      document.querySelectorAll('.probe').forEach((e) => e.remove());
      return list;
    });
    assert.deepEqual(seen, ['there', 'inside', 'itself', 'inside']);
  }],
  ['onElement: one failing callback is logged and does not stop the others', async () => {
    const seen = await page.eval(async () => {
      const list = [];
      const stops = [window.sim.onElement('.probe', () => { throw new Error('made to fail'); }), window.sim.onElement('.probe', (e) => list.push(e.id))];
      document.body.append(Object.assign(document.createElement('i'), { className: 'probe', id: 'one' }));
      await new Promise((ok) => setTimeout(ok, 0));
      stops.forEach((stop) => stop());
      document.querySelector('.probe').remove();
      return list;
    });
    assert.deepEqual(seen, ['one']);
    assert.equal(page.errors.length, 1);
    assert.match(page.errors.splice(0)[0], /made to fail/);
  }],
  ['closeWindow takes out the window with that part, presses nothing, and the next in line shows; it can be put back', async () => {
    const r = await page.eval(() => {
      const { windows, closeWindow } = window.sim;
      const pressed = [];
      const open = (name) => windows.add({ data: { contents: Object.assign(document.createElement('p'), { className: name, textContent: name }), okText: 'Leave the queue', onOk: () => pressed.push(name) } });
      const there = () => ['first', 'second'].filter((name) => document.querySelector(`.${name}`));
      open('first'); open('second');
      const before = there();
      const putBack = closeWindow(document.querySelector('.first'));
      const after = there();
      putBack(); // to the end of the line
      const stillAfter = there();
      windows.remove(windows.getActiveModal());
      const back = there();
      windows.remove(windows.getActiveModal());
      return { before, after, stillAfter, back, empty: there(), pressed };
    });
    assert.deepEqual(r, { before: ['first'], after: ['second'], stillAfter: ['second'], back: ['first'], empty: [], pressed: [] });
  }],
  ['closeWindow leaves every other window alone, and is harmless before the client is ready', async () => {
    const r = await page.eval(() => {
      const { windows, closeWindow, beforeTheClient } = window.sim;
      const other = windows.add({ data: { contents: Object.assign(document.createElement('p'), { className: 'other' }), okText: 'OK' } });
      const outside = closeWindow(document.getElementById('box'));
      const still = Boolean(document.querySelector('.other'));
      windows.remove(other);
      return { beforeTheClient: beforeTheClient[0], outside, still, none: closeWindow(document.getElementById('box')) };
    });
    assert.deepEqual(r, { beforeTheClient: null, outside: null, still: true, none: null });
  }],
  ['openMenu: the client\'s own right-click menu with our entries; a click runs one and closes it, a grey one does nothing', async () => {
    await page.eval(() => {
      const spot = Object.assign(document.createElement('button'), { id: 'spot', textContent: 'Right here' });
      spot.style.cssText = 'position: fixed; left: 600px; top: 300px;';
      spot.oncontextmenu = (event) => {
        event.preventDefault();
        window.sim.opened = window.sim.openMenu(event, [{ label: 'First', action: () => window.sim.got.push('first') }, { label: 'Not now', disabled: true, action: () => window.sim.got.push('grey') }]);
      };
      document.body.append(spot);
      spot.focus();
    });
    await rightClick();
    assert.deepEqual(await menuEntries(page), ['First', '(Not now)']);
    assert.equal(await page.eval(() => window.sim.opened), true);
    await clickEntry(page, 'Not now');
    assert.deepEqual([await got(), (await menuEntries(page)).length], [[], 2], 'still open');
    await clickEntry(page, 'First');
    await page.until(() => !window.sim.menu.isMenuOpen());
    assert.deepEqual(await got(), ['first']);
    assert.equal(await page.eval(() => document.activeElement.id), 'spot', 'the focus is back where it was');
  }],
  ['openMenu with keep: the client\'s entries stay on top and still work, and the focus goes back as before', async () => {
    await page.eval(() => {
      const { menu, openMenu, got } = window.sim;
      const spot = document.getElementById('spot');
      spot.oncontextmenu = (event) => {
        event.preventDefault();
        menu.setMenuItems([{ label: 'Rename', target: { name: 'folder', rename() { got.push(`rename ${this.name}`); } }, action: 'rename' }, { label: 'Hidden', hidden: true }]);
        menu.openAtEvent(event);
      };
      window.addEventListener('contextmenu', (event) => { window.sim.opened = openMenu(event, [{ label: 'Ours', action: () => got.push('ours') }], { keep: true }); }, { once: true });
      spot.focus();
    });
    await rightClick();
    assert.deepEqual([await menuEntries(page), await page.eval(() => window.sim.opened)], [['Rename', 'Ours'], true]);
    await clickEntry(page, 'Rename');
    await page.until(() => !window.sim.menu.isMenuOpen());
    assert.deepEqual([await got(), await page.eval(() => document.activeElement.id)], [['rename folder'], 'spot']);
  }],
  ['openMenu: nothing to open it with: it says so and leaves everything alone', async () => {
    const r = await page.eval(() => {
      const { menu, openMenu, beforeTheClient } = window.sim;
      const event = new MouseEvent('contextmenu');
      document.getElementById('spot').dispatchEvent(event);
      menu.close();
      const withoutAMenu = openMenu(event, [{ label: 'Ours', action() {} }], { keep: true });
      document.getElementById('spot').remove();
      return [beforeTheClient[1], withoutAMenu, menu.isMenuOpen()];
    });
    assert.deepEqual(r, [false, false, false]);
  }],
  ['notifications stack, show text as text, and carry their type', async () => {
    await page.eval(() => { window.sim.toast.success('Profile "<b>Ranked</b>" saved'); window.sim.toast.error('Not saved'); });
    assert.deepEqual(await toasts(), ['Profile "<b>Ranked</b>" saved', 'Not saved']);
    assert.equal(await page.eval(() => document.querySelectorAll('.ah-toast b').length), 0);
    assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.ah-toast')].map((e) => e.classList.contains('success') + ' ' + e.classList.contains('error'))), ['true false', 'false true']);
    if (process.argv[2]) await page.shot(process.argv[2]);
  }],
  ['they use the client\'s text font (the client\'s page itself has none)', async () => {
    assert.match(await page.eval(() => getComputedStyle(document.querySelector('.ah-toast')).fontFamily), /^Arial/);
  }],
  ['they sit in the top-left corner, newest below', async () => {
    const at = await page.eval(() => [...document.querySelectorAll('.ah-toast')].map((e) => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top)]; }));
    await page.wait(250); // after sliding in
    const [first, second] = await page.eval(() => [...document.querySelectorAll('.ah-toast')].map((e) => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top)]; }));
    assert.equal(at.length, 2);
    assert.deepEqual(first, [24, 24]);
    assert.ok(second[0] === 24 && second[1] > first[1]);
  }],
  ['a click dismisses a notification', async () => {
    await page.click('.ah-toast', 'Not saved');
    await page.until(() => document.querySelectorAll('.ah-toast').length === 1);
    assert.deepEqual(await toasts(), ['Profile "<b>Ranked</b>" saved']);
  }],
  ['a notification leaves by itself after its time', async () => {
    await page.eval(() => { document.querySelectorAll('.ah-toast').forEach((e) => e.click()); });
    await page.until(() => !document.querySelector('.ah-toast'));
    await page.eval(() => window.sim.toast.show('Short', 'info', { duration: 600 }));
    assert.deepEqual(await toasts(), ['Short']);
    await page.until(() => !document.querySelector('.ah-toast'));
  }],
  ['nothing threw', async () => assert.deepEqual(page.errors, [])],
]);
await page.close();
process.exit(failed ? 1 : 0);
