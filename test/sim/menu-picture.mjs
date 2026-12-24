// Takes the picture of the menu for the README: node test/sim/menu-picture.mjs <file.png>
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { openHub } from './hub-page.mjs';

const [, , file] = process.argv;
if (!file) throw new Error('Usage: node test/sim/menu-picture.mjs <file.png>');
const to = path.resolve(file);
mkdirSync(path.dirname(to), { recursive: true });

const on = { enabled: true };
const hub = await openHub({ builds: on, arenaGod: on, autoClaimer: on, settingsProfiles: on, socialPanelTweaks: { enabled: true, partyGroup: true, sidebarToggle: true } });
await hub.ready();
await hub.key('F1', ['Alt']);
await hub.click('.ah-m-list .ah-m-tab', 'Social Panel Tweaks');
await hub.moveTo(5, 5);
await hub.wait(600); // the menu has faded in and the switches stand still
await hub.shot(to, { x: 170, y: 16, width: 940, height: 688 });
await hub.close();
console.log(to);
