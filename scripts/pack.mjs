// Makes the ZIP people download: node scripts/pack.mjs [folder, else dist]
// It holds one folder that goes into the plugins folder of Pengu Loader as it is, with the Lolalytics helper inside.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN_NAME = 'switchboard';

export function pack(to = path.join(ROOT, 'dist')) {
  const version = /@version (\S+)/.exec(readFileSync(path.join(ROOT, 'plugin/index.js'), 'utf8'))[1];
  const folder = path.join(to, PLUGIN_NAME);
  const zip = path.join(to, `${PLUGIN_NAME}-${version}.zip`);
  for (const old of [folder, zip]) rmSync(old, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  cpSync(path.join(ROOT, 'plugin'), folder, { recursive: true });
  cpSync(path.join(ROOT, 'bridge'), path.join(folder, 'bridge'), { recursive: true });
  // The tar of Windows writes ZIPs; the one that comes with Git does not.
  const [tool, args] = process.platform === 'win32'
    ? [path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-a', '-c', '-f', path.basename(zip), PLUGIN_NAME]]
    : ['zip', ['-q', '-r', path.basename(zip), PLUGIN_NAME]];
  execFileSync(tool, args, { cwd: to });
  return { folder, zip };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(pack(process.argv[2] ? path.resolve(process.argv[2]) : undefined).zip);
}
