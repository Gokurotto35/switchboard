// Starts the real hub (plugin/index.js) in headless Chrome with a made-up client:
// node test/sim/run-hub.mjs [folder for pictures]
import assert from 'node:assert/strict';
import path from 'node:path';
import { runChecks } from './browser.mjs';
import { openHub } from './hub-page.mjs';

const page = await openHub();
const shot = (name) => (process.argv[2] ? page.shot(path.join(process.argv[2], `hub-${name}.png`)) : null);
const tabs = () => page.eval(() => [...document.querySelectorAll('.ah-m-list > *')].map((e) => (e.classList.contains('ah-m-group') ? `# ${e.textContent}` : e.textContent)));
const pageText = () => page.eval(() => document.querySelector('.ah-m-page:not([hidden])').innerText);

const failed = await runChecks([
  ['the hub starts: init and load finish', () => page.ready()],
  ['the hub asks to change no part of the client, and leaves one name behind on its page', async () => {
    assert.deepEqual(await page.eval(() => window.sim.hooks), []);
    assert.deepEqual(await page.eval(() => ['Switchboard', 'Utils'].filter((name) => name in window)), ['Switchboard']);
  }],
  ['saved settings are read as they are: nothing reset or lost', async () => {
    const { before, after } = await page.eval(() => ({ before: window.sim.START, after: window.sim.saved() }));
    for (const [module, values] of Object.entries(before)) for (const [key, value] of Object.entries(values)) assert.deepEqual(after[module][key], value, `${module}.${key}`);
    assert.equal(await page.eval(() => getComputedStyle(document.documentElement).getPropertyValue('--ah-accent').trim()), '#9b5de5', 'the saved colour is on');
  }],
  ['Alt+F1 opens the menu: every module in its place, minus the hidden and the switched-off one', async () => {
    await page.key('F1', ['Alt']);
    await page.until(() => document.activeElement.className === 'ah-m-search');
    assert.deepEqual(await tabs(), ['# Champ select', 'ARAM No Cooldown', 'Ban Blocker', 'Builds & Meta', '# Lobby & queue', 'Auto Accept',
      '# After the game', 'Auto Claimer', 'Penalty UI Suppression', '# Client & profile', 'Custom Online Status', 'Profile Tweaks', 'Settings Profiles', 'Social Panel Tweaks']);
    await shot('open');
  }],
  ['the list fits a 1280×720 client without scrolling, also with every module shown', async () => {
    const { needs, has } = await page.eval(() => {
      const list = document.querySelector('.ah-m-list');
      const tabs = [...list.querySelectorAll('.ah-m-tab')];
      const last = list.lastElementChild.getBoundingClientRect().bottom - list.getBoundingClientRect().top;
      return { needs: Math.ceil(last + (window.sim.hub.MODULES.length - tabs.length) * tabs[0].getBoundingClientRect().height), has: list.clientHeight };
    });
    assert.ok(needs <= has, `needs ${needs}, has ${has}`);
  }],
  ['every page opens in full', async () => {
    for (const name of (await tabs()).filter((x) => !x.startsWith('#'))) {
      await page.click('.ah-m-tab', name);
      const text = await pageText();
      assert.ok(text.startsWith(name), name);
      assert.doesNotMatch(text, /could not be shown|undefined|\[object|\{\{/, name);
      assert.ok(await page.eval(() => document.querySelectorAll('.ah-m-page:not([hidden]) [role=switch]').length > 0), `${name} has a switch`);
      await shot(name.replace(/\W+/g, '-'));
    }
  }],
  ['pages show your saved values', async () => {
    await page.click('.ah-m-tab', 'Auto Claimer');
    assert.match(await pageText(), /claimed 1 reward/);
    await page.click('.ah-m-tab', 'Settings Profiles');
    assert.match(await pageText(), /Used for: Ranked/);
    await page.click('.ah-m-tab', 'Builds & Meta');
    assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.ah-m-page:not([hidden]) select')].map((s) => s.selectedOptions[0].textContent)), ['Highest win rate', 'D', 'Lolalytics (needs the bridge, falls back to op.gg)', 'Emerald+']);
    await page.click('.ah-m-tab', 'Custom Online Status');
    assert.equal(await page.eval(() => document.querySelector('.ah-m-page:not([hidden]) textarea').value), 'brb');
  }],
  ['switches on several pages are all saved, none undoes another', async () => {
    await page.click('.ah-m-tab', 'Social Panel Tweaks');
    await page.click('.ah-row', 'Friends\' status');
    await page.click('.ah-m-tab', 'Auto Claimer');
    await page.click('.ah-row', 'Open chests');
    await page.click('.ah-m-tab', 'Penalty UI Suppression');
    await page.click('.ah-row', 'Hide the restriction icon');
    const s = await page.eval(() => window.sim.saved());
    assert.deepEqual(s.socialPanelTweaks, { enabled: false, collapseMethod: 'slide' });
    assert.equal(s.autoClaimer.openChests, false);
    assert.equal(s.lowPrioWarningSuppress.restrictionInfoEnabled, false);
    assert.equal(s.builds.tier, 'emerald_plus');
  }],
  ['the modules listen to the client', async () => {
    const uris = await page.eval(() => window.sim.live());
    for (const uri of ['/lol-champ-select/v1/session', '/lol-gameflow/v1/gameflow-phase', '/lol-gameflow/v1/session']) assert.ok(uris.includes(uri), uri);
  }],
  ['Settings: the switched-off module is listed by name, the shortcut is yours', async () => {
    await page.click('.ah-m-nav > .ah-m-tab', 'Settings');
    const text = await pageText();
    assert.match(text, /Alt \+ F1/); assert.match(text, /Arena God Tracker/); assert.match(text, /Version 0\.\d+\.\d+/);
    assert.equal(await page.eval(() => document.querySelector('[aria-label="Run Arena God Tracker"]').getAttribute('aria-checked')), 'false');
    await shot('Settings');
  }],
  ['Escape closes it; Ctrl+Shift+M still opens the Builds sidebar', async () => {
    await page.key('Escape');
    assert.equal(await page.isOpen(), false);
    assert.equal(await page.eval(() => document.body.classList.contains('ah-sb-open')), false);
    await page.key('m', ['Control', 'Shift']);
    await page.until(() => document.body.classList.contains('ah-sb-open'));
    await shot('sidebar');
  }],
  ['unload stops everything it started', async () => {
    await page.eval(() => window.sim.hub.unload());
    assert.deepEqual(await page.eval(() => window.sim.live()), []);
    assert.equal(await page.eval(() => window.Switchboard), undefined);
    await page.key('F1', ['Alt']);
    assert.equal(await page.eval(() => document.getElementById('ah-menu')), null);
  }],
  ['nothing threw', async () => assert.deepEqual(page.errors, [])],
]);
await page.close();

// ---------- other starts ----------
const failedStarts = await runChecks([
  ['a copy from before 0.2.0 that never chose a shortcut: Alt+F1 and the old F1 both open it, until one is chosen', async () => {
    const hub = await openHub({ schemaVersion: 1, builds: { enabled: true }, global: { panicKey: 'F2' } });
    await hub.ready();
    await hub.key('F1');
    assert.equal(await hub.isOpen(), true, 'F1 opens it');
    await hub.key('F1', ['Alt']);
    assert.equal(await hub.isOpen(), false, 'Alt+F1 closes it');
    await hub.key('F1', ['Alt']);
    assert.equal(await hub.isOpen(), true, 'and opens it');
    assert.equal(await hub.eval(() => window.sim.saved().core), undefined, 'nothing written for it');
    await hub.click('.ah-m-nav > .ah-m-tab', 'Settings');
    await hub.click('.ah-m-page:not([hidden]) .ah-key', 'Alt+F1');
    await hub.key('F6');
    await hub.key('F6'); // the new one works,
    assert.equal(await hub.isOpen(), false);
    await hub.key('F1'); // the old one no longer
    assert.equal(await hub.isOpen(), false);
    await hub.close();
  }],
  ['a new install says how to open the menu, at every start until it was opened once', async () => {
    const hub = await openHub(null);
    const hint = () => hub.eval(() => [...document.querySelectorAll('.ah-toast')].map((e) => e.textContent));
    try {
      await hub.ready();
      await hub.until(() => document.querySelector('.ah-toast'));
      assert.deepEqual(await hint(), ['Press Alt+F1 or click here to open Switchboard.']);
      await hub.wait(300); // it has slid in
      const [left, right, top, width, height] = await hub.eval(() => { const r = document.querySelector('.ah-toast').getBoundingClientRect(); return [r.left, r.right, r.top, innerWidth, innerHeight]; });
      assert.ok(top > height * 0.8 && Math.abs(left - (width - right)) < 2, 'at the bottom in the middle: top left is where the client has its PLAY button');
      await hub.click('.ah-toast', 'click here');
      assert.equal(await hub.isOpen(), true, 'a click opens it');
      await hub.until(() => !document.querySelector('.ah-toast'));
      assert.equal('newHere' in ((await hub.saved()).core || {}), false);
    } finally { await hub.close(); }
    const known = await openHub({ core: { newHere: true, hotkeyObj: { ctrlKey: true, code: 'KeyM', display: 'Ctrl+M' } } });
    try { // it was not opened the first time, and the shortcut is another one
      await known.ready();
      await known.until(() => document.querySelector('.ah-toast'));
      assert.match(await known.eval(() => document.querySelector('.ah-toast').textContent), /Press Ctrl\+M or/);
      await known.key('m', ['Control']);
      assert.equal(await known.isOpen(), true);
      await known.until(() => !document.querySelector('.ah-toast'));
    } finally { await known.close(); }
    const old = await openHub({ builds: { enabled: true } });
    try { // somebody who has used the hub before
      await old.ready();
      await old.wait(300);
      assert.equal(await old.eval(() => document.querySelectorAll('.ah-toast').length), 0);
    } finally { await old.close(); }
  }],
  ['a new install: no saved data, opens with Alt+F1, every module listed', async () => {
    const hub = await openHub(null);
    await hub.ready();
    await hub.key('F1');
    assert.equal(await hub.isOpen(), false);
    await hub.key('F1', ['Alt']);
    assert.equal(await hub.isOpen(), true);
    assert.equal(await hub.eval(() => document.querySelectorAll('.ah-m-list .ah-m-tab').length === window.sim.hub.MODULES.length), true);
    assert.deepEqual(hub.errors, []);
    await hub.close();
  }],
  ['damaged lists of hidden and switched-off modules count as empty', async () => {
    const hub = await openHub({ core: { disabledModules: {}, hiddenModules: null } });
    await hub.ready();
    await hub.key('F1', ['Alt']);
    assert.equal(await hub.eval(() => document.querySelectorAll('.ah-m-list .ah-m-tab').length === window.sim.hub.MODULES.length), true);
    await hub.click('.ah-m-nav > .ah-m-tab', 'Settings');
    assert.equal(await hub.eval(() => document.querySelectorAll('.ah-m-page:not([hidden]) h3').length), 5);
    assert.deepEqual(hub.errors, []);
    await hub.close();
  }],
  ['cold start: modules wait until the client has its game data; the menu opens meanwhile', async () => {
    const hub = await openHub(undefined, { '/lol-game-queues/v1/queues': [] }); // it is not logged in yet
    await hub.until(() => window.sim && window.Switchboard);
    await hub.wait(700);
    assert.equal(await hub.eval(() => window.sim.live().includes('/lol-champ-select/v1/session')), false, 'not started yet');
    await hub.key('F1', ['Alt']);
    assert.equal(await hub.isOpen(), true);
    hub.answers['/lol-game-queues/v1/queues'] = [{ id: 420, name: 'Ranked Solo/Duo' }];
    for (let i = 0; i < 100 && !(await hub.eval(() => Boolean(window.sim.ready))); i += 1) await hub.wait(200);
    assert.equal(await hub.eval(() => window.sim.live().includes('/lol-champ-select/v1/session')), true, 'started');
    await hub.close();
  }],
]);
process.exit(failed + failedStarts ? 1 : 0);
