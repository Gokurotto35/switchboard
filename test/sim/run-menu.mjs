// Checks the hub menu in headless Chrome with made-up modules: node test/sim/run-menu.mjs [folder for pictures]
import assert from 'node:assert/strict';
import path from 'node:path';
import { openPage, runChecks } from './browser.mjs';

const gone = new Set(); // client addresses that "disappeared" (for the self-test)
const page = await openPage('/test/sim/menu.html', {
  api: (p) => (/^\/(lol-|process-control|riotclient|player-notifications)/.test(p)
    ? (gone.has(p) ? { status: 404, body: { errorCode: 'RESOURCE_NOT_FOUND', message: 'Invalid URI format' } } : { status: 200, body: {} })
    : null),
});
const shot = (name) => (process.argv[2] ? page.shot(path.join(process.argv[2], `${name}.png`)) : null);
const got = () => page.eval(() => window.sim.got.splice(0));
const saved = () => page.eval(() => window.sim.saved());
const isOpen = () => page.eval(() => window.sim.menu.isOpen() && !!document.getElementById('ah-menu'));
const tabs = () => page.eval(() => [...document.querySelectorAll('.ah-m-list > *')].map((e) => (e.classList.contains('ah-m-group') ? `# ${e.textContent}` : e.textContent)));
const dots = () => page.eval(() => [...document.querySelectorAll('.ah-m-list .ah-m-tab.on')].map((e) => e.textContent));
const pageText = () => page.eval(() => document.querySelector('.ah-m-page:not([hidden])').innerText);
const focused = () => page.eval(() => document.activeElement.className || document.activeElement.id || document.activeElement.tagName);
const openTab = (name) => page.click('.ah-m-tab', name);
const toasts = () => page.eval(() => [...document.querySelectorAll('.ah-toast')].map((e) => e.textContent));
const ALL = ['# Champ select', 'Builds & Meta', '# After the game', 'Auto Claimer', '# Client & profile', 'Broken Page', 'Custom Online Status', 'Form Page', '# Other', 'Newcomer'];
const altF1 = () => page.key('F1', ['Alt']);
const openMenu = async () => { await altF1(); await page.until(() => document.activeElement.className === 'ah-m-search'); };
const noToasts = () => page.until(() => !document.querySelector('.ah-toast'));

const failed = await runChecks([
  // ---------- opening and closing ----------
  ['Alt+F1 opens the menu, ready to type in the search box', async () => {
    assert.equal(await isOpen(), false);
    await altF1();
    assert.equal(await isOpen(), true);
    assert.equal(await focused(), 'ah-m-search');
  }],
  ['titles are bigger than the text, whatever fonts there are; nothing in the search box is cut off', async () => {
    const size = (q) => page.eval((x) => parseFloat(getComputedStyle(document.querySelector(x)).fontSize), q);
    assert.ok(await size('.ah-m-head h1') > await size('.ah-m-page:not([hidden]) h2') && await size('.ah-m-page:not([hidden]) h2') > await size('.ah-m-page'));
    assert.ok(await page.eval(() => { const s = document.querySelector('.ah-m-search'); const c = document.createElement('canvas').getContext('2d'); c.font = getComputedStyle(s).font; return c.measureText(s.placeholder).width < s.clientWidth - 40; }));
  }],
  ['tabs: groups in order, the hidden module is not there, one without a group is under Other', async () => assert.deepEqual(await tabs(), ALL)],
  ['a green dot on the modules that are on', async () => { assert.deepEqual(await dots(), ['Builds & Meta']); await shot('menu'); }],
  ['Alt+F1 closes it again, also while the search box has the focus', async () => { await altF1(); assert.equal(await isOpen(), false); }],
  ['Escape closes it', async () => { await openMenu(); await page.key('Escape'); assert.equal(await isOpen(), false); }],
  ['Escape closes it even when the client took the focus', async () => {
    await openMenu();
    await page.eval(() => document.getElementById('client-chat').focus());
    await page.key('Escape');
    assert.equal(await isOpen(), false);
  }],
  ['a click outside closes it, a click inside does not', async () => {
    await altF1();
    await page.click('.ah-m-page');
    assert.equal(await isOpen(), true);
    await page.clickAt(8, 8);
    assert.equal(await isOpen(), false);
  }],
  ['the × closes it', async () => { await altF1(); await page.click('.ah-m-close'); assert.equal(await isOpen(), false); }],
  ['the hotkey also works while you type in the client\'s chat', async () => {
    await page.eval(() => document.getElementById('client-chat').focus());
    await openMenu();
    assert.equal(await isOpen(), true);
  }],

  // ---------- search ----------
  ['typing "chest" leaves the module that has it, and drops empty group titles', async () => {
    await page.eval(() => { window.sim.clientKeys.length = 0; });
    await page.type('chest');
    assert.deepEqual(await tabs(), ['# After the game', 'Auto Claimer']);
  }],
  ['the client does not hear what you type in the hub', async () => assert.deepEqual(await page.eval(() => window.sim.clientKeys), [])],
  ['...but Ctrl shortcuts and F-keys still get through (Pengu and our own modules use some)', async () => {
    await page.key('k', ['Control']);
    await page.key('F2');
    assert.deepEqual(await page.eval(() => window.sim.clientKeys.splice(0)), ['k', 'F2']);
  }],
  ['Enter opens the first match', async () => { await page.key('Enter'); assert.match(await pageText(), /^Auto Claimer\n/); }],
  ['Escape first clears the search, then closes', async () => {
    await page.key('Escape');
    assert.equal(await isOpen(), true);
    assert.deepEqual(await tabs(), ALL);
    await page.key('Escape');
    assert.equal(await isOpen(), false);
  }],
  ['nothing found says so; Enter then opens Settings when that has it', async () => {
    await openMenu();
    await page.type('zzz');
    assert.match((await tabs()).join(), /No module/);
    await page.key('Escape');
    await page.type('self-test');
    await page.key('Enter');
    assert.match(await pageText(), /Appearance/);
    await page.key('Escape'); await page.key('Escape');
  }],

  // ---------- module pages ----------
  ['a module page shows its name, what it does and its settings', async () => {
    await altF1(); await openTab('Auto Claimer');
    const text = await pageText();
    for (const s of ['Auto Claimer', 'Claims free rewards', 'Enable Auto Claimer', 'Open chests (uses keys)']) assert.ok(text.includes(s), s);
    await shot('module');
  }],
  ['switching a module on tells the module and lights its dot', async () => {
    await page.click('.ah-row', 'Enable Auto Claimer');
    assert.deepEqual(await got(), [['enabled', true]]);
    assert.deepEqual(await dots(), ['Builds & Meta', 'Auto Claimer']);
  }],
  ['the switch is still on after leaving the page and after reopening the menu', async () => {
    const state = () => page.eval(() => [...document.querySelectorAll('.ah-m-page:not([hidden]) [role=switch]')].map((e) => e.getAttribute('aria-checked')).join());
    await openTab('Builds & Meta'); await openTab('Auto Claimer');
    assert.equal(await state(), 'true,true');
    await page.key('Escape'); await altF1();
    assert.match(await pageText(), /^Auto Claimer\n/, 'opens where you left it');
    assert.equal(await state(), 'true,true');
  }],
  ['a module\'s own rows work inside the page', async () => {
    await openTab('Builds & Meta');
    const edges = (selector) => page.eval((q) => [...new Set([...document.querySelectorAll(q)].map((e) => { const b = e.getBoundingClientRect(); return `${Math.round(b.left)}-${Math.round(b.right)}`; }))], selector);
    assert.equal((await edges('.ah-m-page:not([hidden]) .ah-row')).length, 1, 'they line up with the page\'s own rows');
    await page.click('.ah-row', 'Auto lock-in');
    assert.deepEqual(await got(), [['lock', true]]);
  }],
  ['drop-down and custom content without labels', async () => {
    await openTab('Custom Online Status');
    await page.eval(() => document.querySelector('.ah-m-page:not([hidden]) select').focus());
    await page.key('ArrowUp');
    assert.deepEqual(await got(), [['availability', 'chat']]);
    assert.equal(await page.eval(() => { const a = document.querySelector('.mine').getBoundingClientRect(); const b = document.querySelector('.mine-btn').getBoundingClientRect(); return b.left > a.right && Math.abs(a.top + a.height / 2 - b.top - b.height / 2) < 3; }), true, 'text left, control right');
    assert.doesNotMatch(await pageText(), /undefined/);
  }],
  ['a text box is saved when you leave it', async () => {
    await page.click('.ah-m-page:not([hidden]) textarea');
    await page.type(' there');
    assert.deepEqual(await got(), [], 'not on every letter');
    await page.click('.ah-m-page:not([hidden]) h2');
    assert.deepEqual(await got(), [['message', 'hello there']]);
    await shot('status');
  }],
  ['...and also when Escape closes the menu while you are in it', async () => {
    await page.click('.ah-m-page:not([hidden]) textarea');
    await page.type('!');
    await page.key('Escape');
    assert.equal(await isOpen(), false);
    assert.deepEqual(await got(), [['message', 'hello there!']]);
    await altF1();
    assert.equal(await page.eval(() => document.querySelector('.ah-m-page:not([hidden]) textarea').value), 'hello there!');
  }],
  ['keys pressed while no text box has the focus are not held back', async () => {
    await page.eval(() => { document.querySelector('.ah-m-page:not([hidden]) [role=switch], .ah-m-page:not([hidden]) button').focus(); window.sim.clientKeys.length = 0; });
    await page.key('j');
    assert.deepEqual(await page.eval(() => window.sim.clientKeys.splice(0)), ['j']);
  }],
  ['a page is drawn fresh on every visit...', async () => {
    const drawn = () => page.eval(() => document.querySelector('.ah-m-page:not([hidden]) .drawn').textContent);
    await openTab('Form Page');
    const first = await drawn();
    await openTab('Auto Claimer'); await openTab('Form Page');
    assert.notEqual(await drawn(), first);
  }],
  ['...until you type into it: a half-filled form waits for you, over closing the menu and over other tabs', async () => {
    const draft = () => page.eval(() => document.querySelector('.ah-m-page:not([hidden]) .draft').value);
    await page.click('.ah-m-page:not([hidden]) .draft');
    await page.type('Yasuo binds');
    await page.key('Escape');
    await openMenu();
    assert.equal(await draft(), 'Yasuo binds');
    await openTab('Auto Claimer');
    assert.equal(await page.eval(() => document.querySelectorAll('.ah-m-page:not([hidden])').length), 1, 'one page at a time');
    assert.match(await pageText(), /^Auto Claimer/);
    await openTab('Form Page');
    assert.equal(await draft(), 'Yasuo binds');
  }],
  ['one broken part does not take the page down', async () => {
    await openTab('Broken Page');
    const text = await pageText();
    for (const s of ['Still here', 'After it', 'could not be shown']) assert.ok(text.includes(s), s);
    assert.match(page.errors.splice(0).join(), /render went wrong/, 'and it is logged');
  }],

  // ---------- Settings ----------
  ['Settings has its five parts', async () => {
    await openTab('Settings');
    assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.ah-m-page:not([hidden]) h3')].map((e) => e.textContent)), ['General', 'Appearance', 'Tools', 'Module visibility', 'About']);
    await shot('settings');
  }],
  ['appearance: the current choices are marked as soon as the page opens', async () => {
    assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.ah-m-page:not([hidden]) [aria-pressed=true]')].map((e) => e.textContent || e.title)), ['Gold', 'Hextech navy', 'Normal']);
    assert.match(await pageText(), /25%/);
  }],
  ['shortcut: Escape keeps the old one and the menu stays open', async () => {
    await page.click('.ah-key', 'Alt+F1');
    assert.match(await pageText(), /Press the new/);
    await page.key('Escape');
    assert.equal(await isOpen(), true);
    assert.match(await pageText(), /Alt\+F1/);
    assert.equal((await saved()).core.hotkeyObj, undefined);
  }],
  ['shortcut: clicking away also keeps the old one', async () => {
    await page.click('.ah-key', 'Alt+F1');
    await page.click('.ah-m-page:not([hidden]) h3', 'General');
    assert.match(await pageText(), /Alt\+F1/);
    await altF1();
    assert.equal(await isOpen(), false);
    await altF1();
  }],
  ['shortcut: a new one is saved and works at once, the old one stops', async () => {
    await page.click('.ah-key', 'Alt+F1');
    await page.key('Control', ['Control'], 'ControlLeft');
    assert.match(await pageText(), /Press the new/, 'Ctrl alone is not enough');
    await page.key('m', ['Control']);
    assert.deepEqual((await saved()).core.hotkeyObj, { ctrlKey: true, shiftKey: false, altKey: false, metaKey: false, code: 'KeyM', display: 'Ctrl+M' });
    assert.equal(await isOpen(), true, 'setting it does not close the menu');
    await altF1();
    assert.equal(await isOpen(), true);
    await page.key('m', ['Control']);
    assert.equal(await isOpen(), false);
    await page.key('m', ['Control']);
    await page.click('.ah-key', 'Ctrl+M');
    await altF1();
    assert.equal((await saved()).core.hotkeyObj.display, 'Alt+F1');
  }],
  ['a plain letter as the shortcut opens the menu, but not while you type', async () => {
    await page.click('.ah-key', 'Alt+F1');
    await page.key('h');
    assert.equal((await saved()).core.hotkeyObj.display, 'H');
    await page.click('.ah-m-search');
    await page.type('hh');
    assert.equal(await isOpen(), true, 'typing h in the search box');
    assert.equal(await page.eval(() => document.querySelector('.ah-m-search').value), 'hh');
    await page.key('Escape'); await page.key('Escape');
    await page.eval(() => document.getElementById('client-chat').focus());
    await page.type('h');
    assert.equal(await isOpen(), false, 'typing h in the client chat');
    await page.eval(() => document.activeElement.blur());
    await page.key('h');
    assert.equal(await isOpen(), true);
    await openTab('Settings');
    await page.click('.ah-key', 'H');
    await altF1();
    assert.equal((await saved()).core.hotkeyObj.display, 'Alt+F1');
  }],
  ['debug logs switch is saved', async () => {
    await page.click('.ah-row', 'Debug logs');
    assert.equal((await saved()).core.debugLogs, true);
    await page.click('.ah-row', 'Debug logs');
    assert.equal((await saved()).core.debugLogs, false);
  }],
  ['appearance: colour, background and size change at once and are saved; reset brings gold back', async () => {
    const accent = () => page.eval(() => getComputedStyle(document.documentElement).getPropertyValue('--ah-accent').trim());
    await page.click('[aria-label="Void violet"]');
    assert.equal(await accent(), '#9b5de5');
    await page.click('.ah-m-seg button', 'Void purple');
    await page.click('.ah-m-seg button', 'Large');
    await page.eval(() => { const r = document.querySelector('input[type=range]'); r.value = 40; r.dispatchEvent(new Event('input', { bubbles: true })); });
    assert.deepEqual((await saved()).core.appearance, { accent: '#9b5de5', background: 'void', transparency: 40, size: 'large' });
    assert.match(await pageText(), /40%/);
    await shot('violet');
    await page.click('.ah-m-btn', 'Reset');
    assert.equal(await accent(), '#c8aa6e');
    assert.equal((await saved()).core.appearance.size, 'normal');
  }],
  ['self-test: all good, with the number of addresses', async () => {
    await page.click('.ah-m-btn', 'Run self-test');
    await page.until(() => document.querySelector('.ah-m-result p'));
    assert.match(await pageText(), /All good: \d+ client addresses used by \d+ module files all found\./);
  }],
  ['self-test: names the module whose address is gone', async () => {
    gone.add('/lol-game-settings/v1/input-settings');
    gone.add('/lol-game-settings/v1/input-settings/0');
    await page.click('.ah-m-btn', 'Run self-test');
    await page.until(() => document.querySelector('.ah-m-bad'));
    const text = await pageText();
    assert.match(text, /settingsProfiles\.js: \/lol-game-settings\/v1\/input-settings/);
    assert.doesNotMatch(text, /All good/);
  }],
  ['copy settings puts all of them on the clipboard', async () => {
    await page.click('.ah-m-btn', 'Copy settings');
    await page.until(() => window.sim.copied.length > 0);
    assert.deepEqual(JSON.parse(await page.eval(() => window.sim.copied.pop())), await saved());
    assert.match((await toasts()).join(), /copied/i);
  }],
  ['import: something else than hub settings is refused and changes nothing', async () => {
    const before = await saved();
    for (const text of ['hello', '[1]', '', '{}', '{"files":[{"name":"Game.cfg"}],"description":"League settings"}']) {
      await page.eval((v) => { document.querySelector('.ah-m-page:not([hidden]) textarea').value = v; }, text);
      await page.click('.ah-m-btn', 'Import settings');
      assert.equal(await page.eval(() => [...document.querySelectorAll('.ah-m-btn')].some((b) => b.textContent.startsWith('Click again'))), false, `offered to import ${text}`);
    }
    assert.deepEqual(await saved(), before);
    assert.match((await toasts()).join(), /not a settings copy/);
    await page.eval(() => document.querySelectorAll('.ah-toast').forEach((e) => e.click())); // four of them would be in the way
    await noToasts();
  }],
  ['module visibility: hiding takes the tab away at once, showing brings it back', async () => {
    const row = (name) => `[aria-label="Show ${name} in the menu"]`;
    await page.click(row('Custom Online Status'));
    assert.deepEqual((await saved()).core.hiddenModules.sort(), ['quiet', 'status']);
    assert.ok(!(await tabs()).includes('Custom Online Status'));
    await page.click(row('Custom Online Status'));
    await page.click(row('Quiet One'));
    assert.deepEqual((await saved()).core.hiddenModules, []);
    assert.ok((await tabs()).includes('Quiet One'));
  }],
  ['module visibility: a module that is switched off is listed by name and can be switched on', async () => {
    const run = '[aria-label="Run Arena God Tracker"]';
    assert.equal(await page.eval((s) => document.querySelector(s).getAttribute('aria-checked'), run), 'false');
    await page.click(run);
    assert.deepEqual((await saved()).core.disabledModules, []);
    await page.click('[aria-label="Run Newcomer"]');
    assert.deepEqual((await saved()).core.disabledModules, ['newcomer']);
    assert.match(await pageText(), /restart|reload/i);
    await shot('visibility');
  }],
  ['about names the hub, its author and the version', async () => {
    const text = await pageText();
    assert.match(text, /Switchboard/); assert.match(text, /by Gokurotto35/); assert.match(text, /9\.9\.9/); assert.match(text, /not endorsed by Riot Games/);
  }],
  ['import: a settings copy needs a second click, then replaces everything and reloads', async () => {
    const next = { core: { hiddenModules: [] }, builds: { tier: 'all' } };
    await page.eval((v) => { document.querySelector('.ah-m-page:not([hidden]) textarea').value = JSON.stringify(v); window.notReloaded = true; }, next);
    await page.click('.ah-m-btn', 'Import settings');
    assert.notDeepEqual(await saved(), next, 'one click is not enough');
    await page.click('.ah-m-btn', 'Click again');
    await page.wait(300);
    await page.until(() => window.sim && !window.notReloaded);
    assert.deepEqual(await saved(), next);
  }],

  // ---------- sizes, clean-up ----------
  ['the client swaps its page while the menu is open: the copy left behind can be closed, the menu works again', async () => {
    await page.eval(() => window.sim.menu.show());
    await page.eval(() => { document.body.innerHTML = document.body.innerHTML; }); // ours is out, a dead copy stays
    await page.key('Escape');
    assert.equal(await page.eval(() => document.querySelectorAll('#ah-menu:not([hidden])').length), 0);
    await altF1();
    assert.equal(await isOpen(), true);
    assert.equal(await page.eval(() => document.querySelectorAll('#ah-menu').length), 1);
    await openTab('Auto Claimer');
    assert.match(await pageText(), /^Auto Claimer/);
    await altF1();
    assert.equal(await isOpen(), false);
  }],
  ['destroy takes the menu and its hotkey away', async () => {
    await altF1();
    assert.equal(await isOpen(), true);
    await page.eval(() => window.sim.menu.destroy());
    assert.equal(await isOpen(), false);
    await altF1();
    assert.equal(await isOpen(), false);
  }],
  ['nothing threw', async () => assert.deepEqual(page.errors, [])],
]);
await page.close();

// The smallest client window, with the largest hub size: everything has to stay inside.
const small = await openPage('/test/sim/menu.html', { width: 1024, height: 576 });
const failedSmall = await runChecks([
  ['fits a 1024×576 client window at size Large', async () => {
    await small.eval(() => { document.documentElement.style.setProperty('--ah-scale', '1.12'); window.sim.menu.show(); });
    await small.wait(250);
    const b = await small.eval(() => { const r = document.querySelector('.ah-m-window').getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; });
    assert.ok(b.l >= 0 && b.t >= 0 && b.r <= 1024 && b.b <= 576, JSON.stringify(b));
    if (process.argv[2]) await small.shot(path.join(process.argv[2], 'small.png'));
  }],
]);
await small.close();
process.exit(failed + failedSmall ? 1 : 0);
