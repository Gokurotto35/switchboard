// How the parts of the hub fit together: the modules, the core, and what none of them may do.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'plugin');
const read = (file) => readFileSync(path.join(PLUGIN, file), 'utf8');

// Just enough of a browser to import the plugin's files.
globalThis.window = globalThis;
globalThis.document = { documentElement: {} };
globalThis.MutationObserver = class { observe() {} disconnect() {} };

const code = (file) => read(file).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''); // without comments
const jsFiles = () => readdirSync(PLUGIN, { recursive: true }).map((f) => String(f).replaceAll('\\', '/')).filter((f) => f.endsWith('.js'));

test('nobody else opens the saved settings: no second store, no direct DataStore use', () => {
  const users = jsFiles().filter((f) => /createStore|MAIN_KEY|Switchboard-Store|DataStore/.test(code(f)));
  assert.deepEqual(users, ['core/store.js']);
});

test('our modules get everything they use from the core', async () => {
  const hub = (await import('../../plugin/modules/generalUtils.js')).default;
  const files = readdirSync(path.join(PLUGIN, 'modules'), { recursive: true }).map(String).filter((f) => f.endsWith('.js'));
  const missing = [];
  for (const file of files) {
    for (const [, used] of read(path.join('modules', file)).matchAll(/\bUtils\.([A-Z]\w*(?:\.\w+)?)/g)) {
      if (used.split('.').reduce((o, k) => o && o[k], hub) === undefined) missing.push(`${file}: Utils.${used}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('nothing reaches into the parts of the client: no component hooks, no patched requests', () => {
  const PATCHES = /installEmberHook|rcp-fe-ember-libs|preInit|postInit|\.reopen\(|\.(?:fetch|XMLHttpRequest)\s*=[^=]|XMLHttpRequest\.prototype/;
  assert.deepEqual(jsFiles().filter((f) => PATCHES.test(code(f))), []);
});

test('the hub runs exactly the kept modules, each in a menu group', async () => {
  const { GROUPS, MODULES } = await import('../../plugin/index.js');
  assert.deepEqual(MODULES.map((m) => m.id).sort(), [
    'aramNocd', 'arenaGod', 'autoAccept', 'autoClaimer', 'balanceTooltip', 'banGuard', 'builds',
    'customOnlineStatus', 'lowPrioWarningSuppress', 'profileTweaks', 'settingsProfiles', 'socialPanelTweaks',
  ]);
  for (const m of MODULES) {
    assert.ok(GROUPS.includes(m.group), `${m.id} is in a group`);
    assert.equal(typeof m.module.init, 'function', `${m.id} has an init`);
  }
});

test('the version is the same in the plugin header and on the About page', async () => {
  const { VERSION } = await import('../../plugin/index.js');
  assert.equal(read('index.js').match(/@version\s+(\S+)/)[1], VERSION);
});
