// The hub's modules: what they registered for the menu, and running their init/load/unload.

export function createRegistry({ store, debug }) {
  const modules = new Map();
  let off = null; // ids switched off in Settings, read once: a change counts from the next start

  return {
    /** config: { id, name, description, settings: [{ type, label, value, onChange, … }] }; types: toggle, select, number, key, textarea, custom (menu.js) */
    register(config) {
      if (config && config.id) modules.set(config.id, config);
    },
    list: () => [...modules.values()],

    /** On = its primary toggle is on; without one, any toggle that is on. */
    isEnabled(config) {
      const toggles = (config.settings || []).filter((s) => s.type === 'toggle');
      const primary = toggles.find((s) => s.primary);
      return primary ? Boolean(primary.value) : toggles.some((s) => s.value);
    },

    /**
     * Runs one step ('init', 'load' or 'unload') of every module in `managed` ([[id, module]…]),
     * except the ones switched off in Settings. Each starts right away, so a slow one (waiting
     * for the internet, say) does not hold up the rest, and a failing one only gets logged.
     */
    async run(step, managed, args = []) {
      off = off || new Set(store.list('core', 'disabledModules'));
      const failed = (id) => (error) => debug.error(`${id}: ${step} failed:`, error);
      const running = managed.filter(([id, module]) => !off.has(id) && typeof module[step] === 'function').map(([id, module]) => {
        try { return Promise.resolve(module[step](...args)).catch(failed(id)); } catch (error) { return failed(id)(error); }
      });
      await Promise.all(running);
    },
  };
}
