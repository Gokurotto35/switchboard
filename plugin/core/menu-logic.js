// The hub menu's rules without any screen: order and search of the tabs, and the hotkey.

// ---------- tabs ----------

/** configs + [{ title, ids }] → [{ title, items }]: only groups with something to show. */
export function groupModules(configs, groups, { hidden = [] } = {}) {
  const shown = configs.filter((c) => !hidden.includes(c.id));
  const known = new Set(groups.flatMap((g) => g.ids));
  const byName = (a, b) => a.name.localeCompare(b.name);
  return [
    ...groups.map((g) => ({ title: g.title, items: shown.filter((c) => g.ids.includes(c.id)).sort(byName) })),
    { title: 'Other', items: shown.filter((c) => !known.has(c.id)).sort(byName) },
  ].filter((g) => g.items.length);
}

export function searchText(config) {
  return [config.name, config.description, ...(config.settings || []).map((s) => s.label)].filter(Boolean).join('\n').toLowerCase();
}

/** Every word of the query has to appear somewhere. An empty query matches everything. */
export function matches(config, query) {
  const text = searchText(config);
  return query.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

// ---------- hotkey ----------

const MODIFIERS = [['ctrlKey', 'Ctrl'], ['altKey', 'Alt'], ['shiftKey', 'Shift'], ['metaKey', 'Win']];
const MODIFIER_KEYS = new Set(['Control', 'Alt', 'AltGraph', 'Shift', 'Meta']);
const label = (hotkey, key) => [...MODIFIERS.filter(([flag]) => hotkey[flag]).map(([, name]) => name), key].join('+');

export const DEFAULT_HOTKEY = Object.freeze({ ctrlKey: false, shiftKey: false, altKey: true, metaKey: false, code: 'F1', display: 'Alt+F1' });
/** The default until 0.2.0. */
export const OLD_HOTKEY = Object.freeze({ ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, code: 'F1', display: 'F1' });

/** The saved hotkey, else the oldest format (just a key name, like 'F2'), else Alt+F1. */
export function readHotkey(saved, oldKeyName) {
  if (saved && typeof saved.code === 'string') return saved;
  if (typeof oldKeyName === 'string') return { ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, code: oldKeyName, display: oldKeyName };
  return DEFAULT_HOTKEY;
}

export const formatHotkey = (hotkey) => hotkey.display || label(hotkey, hotkey.code.replace(/^(Key|Digit)/, ''));

/** A copy from before 0.2.0 (only that hub wrote a `schemaVersion`) whose owner never chose a shortcut: F1 keeps working there too. */
export const openedWithF1 = (saved) => 'schemaVersion' in saved && !(saved.core && (saved.core.hotkeyObj || saved.core.hotkey));

/** The hotkey a key press stands for, or null while only modifiers are held. */
export function hotkeyFromEvent(event) {
  if (MODIFIER_KEYS.has(event.key)) return null;
  if (event.getModifierState && event.getModifierState('AltGraph')) return null; // AltGr+E types €; as a hotkey it would be a plain E
  const hotkey = { ctrlKey: event.ctrlKey, shiftKey: event.shiftKey, altKey: event.altKey, metaKey: event.metaKey, code: event.code };
  // Keyboards differ (Turkish Q, for one): show the letter printed on this one.
  const typed = event.key.length === 1 && event.key !== ' ';
  return { ...hotkey, display: typed ? label(hotkey, event.key.toUpperCase()) : formatHotkey(hotkey) };
}

export function hotkeyMatches(event, hotkey, { inInput }) {
  if (!hotkey || event.repeat || event.code !== hotkey.code) return false;
  if (MODIFIERS.some(([flag]) => Boolean(event[flag]) !== Boolean(hotkey[flag]))) return false;
  const typesText = !hotkey.ctrlKey && !hotkey.altKey && !hotkey.metaKey && !/^F\d+$/.test(hotkey.code);
  return !(inInput && typesText);
}

// ---------- settings copies ----------

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** True for a copy of the hub's settings: it has something saved for the hub or one of its modules. */
export const isHubSettings = (data, moduleIds) => isObject(data) && ['core', ...moduleIds].some((id) => isObject(data[id]));
