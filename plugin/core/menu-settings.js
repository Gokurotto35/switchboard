// The hub's own Settings page: shortcut and debug logs, appearance, tools, which modules show
// and run, about.
import { ROUTES } from '../modules/routes.gen.js';
import { runSelfTest } from '../modules/selfTest.js';
import { ACCENT_PRESETS, BACKGROUNDS, MAX_TRANSPARENCY, THEME_DEFAULTS, applyTheme, normalizeTheme } from '../modules/theme.js';
import { debug } from './debug.js';
import { el } from './dom.js';
import { formatHotkey, hotkeyFromEvent, isHubSettings } from './menu-logic.js';
import { createKeyRow, createSwitch, createToggleRow } from './settings-ui.js';
import { toast } from './toast.js';

/** What the menu's search finds this page by. */
export const SETTINGS_WORDS = 'General shortcut hotkey keyboard debug logs Appearance theme accent colour color background transparency size Tools self-test copy import backup Module visibility show hide run About version';

const CONFIRM_MS = 4000;

const section = (title, about, ...rows) => el('section.ah-m-section', {}, el('h3', {}, title), el('p.ah-m-about', {}, about), ...rows);
const line = (label, ...controls) => el('div.ah-m-line', {}, el('span', {}, label), el('div.ah-m-controls', {}, ...controls));
const button = (text, onclick) => el('button.ah-m-btn', { type: 'button', onclick }, text);

export function settingsPage(hub) {
  return [el('h2', {}, 'Settings'), general(hub), appearance(hub), tools(hub), visibility(hub), about(hub)];
}

// ---------- General ----------

function general({ store, hotkey }) {
  return section('General', 'How to open the hub, and extra log lines when something needs reporting.',
    createKeyRow('Open and close the hub with', formatHotkey(hotkey()), (event) => {
      const chosen = hotkeyFromEvent(event);
      if (!chosen) return null; // only Ctrl, Alt or Shift so far
      store.set('core', 'hotkeyObj', chosen);
      return chosen.display;
    }),
    createToggleRow('Debug logs (for bug reports)', store.get('core', 'debugLogs', false), (on) => {
      store.set('core', 'debugLogs', on);
      debug.setEnabled(on);
    }));
}

// ---------- Appearance ----------

function appearance({ store }) {
  let theme = normalizeTheme(store.get('core', 'appearance'));
  const refreshers = [];
  const set = (change) => {
    theme = normalizeTheme({ ...theme, ...change });
    store.set('core', 'appearance', theme);
    applyTheme(document, theme);
    refreshers.forEach((refresh) => refresh());
  };
  /** A button that is pressed while theme[key] is `value`. */
  const choice = (spec, key, value, props, ...children) => {
    const node = el(spec, { type: 'button', onclick: () => set({ [key]: value }), ...props }, ...children);
    refreshers.push(() => node.setAttribute('aria-pressed', String(theme[key] === value)));
    return node;
  };
  const segments = (key, options) => el('div.ah-m-seg', {}, ...options.map(([value, label]) => choice('button', key, value, {}, label)));

  const swatches = ACCENT_PRESETS.map(([hex, name]) => {
    const swatch = choice('button.ah-m-swatch', 'accent', hex, { title: name, 'aria-label': name });
    swatch.style.background = hex;
    return swatch;
  });
  const anyColour = el('input.ah-m-colour', { type: 'color', title: 'Any colour', 'aria-label': 'Any colour', oninput: () => set({ accent: anyColour.value }) });
  const range = el('input', { type: 'range', min: 0, max: MAX_TRANSPARENCY, 'aria-label': 'Transparency', oninput: () => set({ transparency: Number(range.value) }) });
  const percent = el('output');
  refreshers.push(() => {
    anyColour.value = theme.accent;
    range.value = theme.transparency;
    percent.textContent = `${theme.transparency}%`;
  });

  const page = section('Appearance', 'Colours and size of the menu, the Builds panels and notifications. Changes show at once.',
    line('Accent colour', ...swatches, anyColour),
    line('Background', segments('background', Object.entries(BACKGROUNDS).map(([id, b]) => [id, b.label]))),
    line('Transparency', range, percent),
    line('Size', segments('size', [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large']])),
    line('Back to the original gold look', button('Reset', () => set(THEME_DEFAULTS))));
  refreshers.forEach((refresh) => refresh());
  return page;
}

// ---------- Tools ----------

async function probe(path) {
  const res = await fetch(path);
  return { status: res.status, body: await res.json().catch(() => null) };
}

function report(results) {
  const missing = results.filter((r) => r.missing.length);
  const unknown = results.reduce((n, r) => n + r.unknown.length, 0);
  if (missing.length) {
    return [el('p.ah-m-bad', {}, 'The client no longer has these addresses, so these modules may be broken:'),
      ...missing.map((r) => el('p', {}, `${r.file}: ${r.missing.join(', ')}`))];
  }
  if (unknown) return [el('p.ah-m-bad', {}, `${unknown} addresses gave no answer. Try again in a moment.`)];
  const addresses = new Set(Object.values(ROUTES).flat()).size;
  return [el('p.ah-m-good', {}, `All good: ${addresses} client addresses used by ${results.length} module files all found.`)];
}

function tools({ store, modules }) {
  const result = el('div.ah-m-result', { role: 'status' });
  const test = button('Run self-test', async () => {
    test.disabled = true;
    result.replaceChildren('Checking…');
    result.replaceChildren(...report(await runSelfTest(ROUTES, probe)));
    test.disabled = false;
  });

  const copy = button('Copy settings', async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(store.all()));
      toast.success('Settings copied. Paste them into a text file to keep them.');
    } catch (error) {
      debug.warn('copy failed:', error);
      toast.error('The clipboard did not take the settings. Try again.');
    }
  });

  const pasted = el('textarea.ah-m-text', { placeholder: 'Paste copied settings here', 'aria-label': 'Copied settings' });
  let sure = false;
  const load = button('Import settings', () => {
    let data = null;
    try { data = JSON.parse(pasted.value); } catch (_) { /* not JSON: refused below */ }
    if (!isHubSettings(data, modules.map((m) => m.id))) { toast.error('That is not a settings copy from the hub.'); return; }
    if (!sure) {
      sure = true;
      load.textContent = 'Click again to replace all settings';
      setTimeout(() => { sure = false; load.textContent = 'Import settings'; }, CONFIRM_MS);
      return;
    }
    store.replaceAll(data);
    location.reload();
  });

  return section('Tools', 'Check the hub after a League patch, or move your settings to another PC.',
    line('Check that the client still has everything the modules use', test), result,
    line('Copy all hub settings', copy),
    line('Replace all hub settings with copied ones', load), pasted);
}

// ---------- Module visibility ----------

function visibility({ store, modules, onVisibility }) {
  // Both saved lists hold what is off, so "on" means "not in the list".
  const notIn = (list, id, label, after = () => {}) => createSwitch(label, !store.list('core', list).includes(id), (on) => {
    const others = store.list('core', list).filter((other) => other !== id);
    store.set('core', list, on ? others : [...others, id]);
    after();
  });
  const byName = [...modules].sort((a, b) => a.name.localeCompare(b.name));
  return section('Module visibility', 'Hide a module from the menu, or stop it from running at all. "Run" takes effect after a client reload (Ctrl+Shift+R).',
    el('div.ah-m-modules', {}, el('span'), el('b', {}, 'In the menu'), el('b', {}, 'Run'),
      ...byName.flatMap(({ id, name }) => [
        el('span', {}, name),
        notIn('hiddenModules', id, `Show ${name} in the menu`, onVisibility),
        notIn('disabledModules', id, `Run ${name}`),
      ])));
}

// ---------- About ----------

const about = ({ version }) => section('About', `Switchboard by Gokurotto35 and Claude. Version ${version}. A fan project, not endorsed by Riot Games.`);
