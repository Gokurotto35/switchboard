// Copies plugin/ into Pengu Loader as plugins/switchboard: `npm run deploy`. Safe to run again and
// again. The new copy is put together next to the old one and then takes its place; other plugins
// are left alone.
import { cpSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PLUGIN_NAME = 'switchboard';

export function deployPlugin({ src, penguPluginsDir }) {
  const target = path.join(penguPluginsDir, PLUGIN_NAME);
  const staging = path.join(penguPluginsDir, `.${PLUGIN_NAME}-staging`);
  rmSync(staging, { recursive: true, force: true });
  cpSync(src, staging, { recursive: true });
  rmSync(target, { recursive: true, force: true });
  renameSync(staging, target);
  return target;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const pengu = process.env.PENGU_DIR ?? 'C:\\Program Files\\Pengu Loader';
  const target = deployPlugin({ src: path.join(root, 'plugin'), penguPluginsDir: path.join(pengu, 'plugins') });
  console.log(`Deployed to ${target}`);
  console.log('Restart the League client to load it.');
}
