// Checks the modules for champ select, the lobby and the queue at work in the real hub, with a
// made-up client (the ones for the client's own corner and its friends list: run-client-modules.mjs):
// node test/sim/run-modules.mjs [part of a check's name: only these]
// Each file in checks/ is about one module and has its id as its name.
import { readdirSync } from 'node:fs';
import { runChecks } from './browser.mjs';

const folder = new URL('./checks/', import.meta.url);
const checks = [];
for (const file of readdirSync(folder).sort()) checks.push(...(await import(new URL(file, folder))).default);

const only = process.argv[2] || '';
const failed = await runChecks(checks.filter(([name]) => name.includes(only)));
process.exit(failed ? 1 : 0);
