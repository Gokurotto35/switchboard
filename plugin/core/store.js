// All hub settings: one object saved under one DataStore key, with a namespace per module.
// Everything in the hub must share this one store. A second copy would save its own old
// version over newer changes. Other plugins keep theirs in the same DataStore, under other keys.
const MAIN_KEY = 'Switchboard-Store';

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** @param dataStore Pengu's DataStore, or a function returning it (read on first use). */
export function createStore(dataStore) {
  const ds = () => (typeof dataStore === 'function' ? dataStore() : dataStore);
  let data = null;

  function load() {
    if (!data) {
      const saved = ds().get(MAIN_KEY);
      data = isObject(saved) ? saved : {};
    }
    return data;
  }

  const save = () => ds().set(MAIN_KEY, data);

  function get(module, key, fallback) {
    const values = load()[module];
    const value = isObject(values) ? values[key] : undefined;
    return value === undefined ? fallback : value;
  }

  return {
    get,
    /** A saved list; a missing or damaged one is empty. */
    list(module, key) {
      const value = get(module, key);
      return Array.isArray(value) ? value : [];
    },
    set(module, key, value) {
      const all = load();
      if (!isObject(all[module])) all[module] = {};
      all[module][key] = value;
      save();
    },
    remove(module, key) {
      if (!isObject(load()[module])) return;
      delete data[module][key];
      save();
    },
    removeModule(module) {
      delete load()[module];
      save();
    },
    /** Nothing saved at all: a new install. */
    isEmpty: () => Object.keys(load()).length === 0,
    /** A copy of everything, for "Copy settings". */
    all: () => JSON.parse(JSON.stringify(load())),
    /** Swaps everything for `next`, for "Import settings". */
    replaceAll(next) {
      data = isObject(next) ? next : {};
      save();
    },
  };
}

export const store = createStore(() => globalThis.DataStore);
