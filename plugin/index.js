/**
 * @name Switchboard
 * @version 0.4.1
 * @author Gokurotto35 and Claude
 * @description One menu for the League client: Builds & Meta, Settings Profiles and quality-of-life modules.
 */
import { bindClientUi } from './core/client-ui.js';
import { debug } from './core/debug.js';
import { waitForGameData } from './core/game-data.js';
import { createHint, noteNewInstall } from './core/hint.js';
import { lcu } from './core/lcu.js';
import { createMenu } from './core/menu.js';
import { createRegistry } from './core/registry.js';
import { store } from './core/store.js';
import { applyTheme } from './modules/theme.js';

import * as arenaWins from './modules/arenaWins.js';
import * as autoAccept from './modules/readyCheck.js';
import * as autoClaimer from './modules/autoClaimer.js';
import * as banGuard from './modules/banGuard.js';
import * as benchSwap from './modules/benchSwap.js';
import * as builds from './modules/builds/module.js';
import * as onlineStatus from './modules/onlineStatus.js';
import * as modeBalance from './modules/modeBalance.js';
import * as penaltyWindows from './modules/penaltyWindows.js';
import * as profileLook from './modules/profileLook.js';
import * as settingsProfiles from './modules/settingsProfiles.js';
import * as socialPanel from './modules/socialPanel.js';

export const VERSION = '0.4.1';

/** The menu's sections, in order. */
export const GROUPS = ['Champ select', 'Lobby & queue', 'After the game', 'Client & profile'];

/** Every module. The id is also its name in the saved settings, so it never changes. */
export const MODULES = [
  { id: 'builds', name: 'Builds & Meta', group: 'Champ select', module: builds },
  { id: 'banGuard', name: 'Ban Blocker', group: 'Champ select', module: banGuard },
  { id: 'aramNocd', name: 'ARAM No Cooldown', group: 'Champ select', module: benchSwap },
  { id: 'arenaGod', name: 'Arena God Tracker', group: 'Champ select', module: arenaWins },
  { id: 'balanceTooltip', name: 'Mode Balance Info', group: 'Champ select', module: modeBalance },
  { id: 'autoAccept', name: 'Auto Accept', group: 'Lobby & queue', module: autoAccept },
  { id: 'autoClaimer', name: 'Auto Claimer', group: 'After the game', module: autoClaimer },
  { id: 'lowPrioWarningSuppress', name: 'Penalty UI Suppression', group: 'After the game', module: penaltyWindows },
  { id: 'settingsProfiles', name: 'Settings Profiles', group: 'Client & profile', module: settingsProfiles },
  { id: 'customOnlineStatus', name: 'Custom Online Status', group: 'Client & profile', module: onlineStatus },
  { id: 'profileTweaks', name: 'Profile Tweaks', group: 'Client & profile', module: profileLook },
  { id: 'socialPanelTweaks', name: 'Social Panel Tweaks', group: 'Client & profile', module: socialPanel },
];

const managed = MODULES.map(({ id, module }) => [id, module]);
const registry = createRegistry({ store, debug });
const hint = createHint({ store, open: () => menu.show() });
let menu = null;

/** Pengu calls this first, before the client builds its own screens. */
export async function init(context) {
  noteNewInstall(store);
  debug.setEnabled(store.get('core', 'debugLogs', false));
  lcu.bind(context.socket);
  bindClientUi(context.rcp);
  window.Switchboard = {
    registerModule: registry.register,
    show: () => menu && menu.show(),
    hide: () => menu && menu.hide(),
    toggle: () => menu && menu.toggle(),
  };
  await registry.run('init', managed, [context]);
}

/** Pengu calls this once the client's page is loaded. */
export async function load() {
  applyTheme(document, store.get('core', 'appearance'));
  menu = createMenu({
    registry,
    store,
    groups: GROUPS.map((title) => ({ title, ids: MODULES.filter((m) => m.group === title).map((m) => m.id) })),
    modules: MODULES,
    version: VERSION,
    onShow: hint.done,
  });
  if (!await waitForGameData()) debug.warn('the client still has no game data, starting without it');
  hint.show();
  await registry.run('load', managed);
}

export async function unload() {
  await registry.run('unload', managed);
  if (menu) menu.destroy();
  lcu.unbind();
  document.getElementById('ah-theme')?.remove();
  delete window.Switchboard;
}
