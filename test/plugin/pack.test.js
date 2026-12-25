// The ZIP people download: one folder, ready for Pengu Loader's plugins folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pack } from '../../scripts/pack.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const filesIn = (folder) => readdirSync(folder, { recursive: true }).filter((f) => statSync(path.join(folder, f)).isFile()).map((f) => f.split(path.sep).join('/')).sort();

test('the ZIP has the plugin and the Lolalytics helper in one folder and is named after the version', () => {
  const to = mkdtempSync(path.join(tmpdir(), 'pack-'));
  const { zip, folder } = pack(to);
  const version = /@version (\S+)/.exec(readFileSync(path.join(ROOT, 'plugin/index.js'), 'utf8'))[1];
  assert.equal(path.basename(zip), `${path.basename(folder)}-${version}.zip`);
  assert.equal(readFileSync(zip).subarray(0, 2).toString(), 'PK');
  assert.deepEqual(readdirSync(to).sort(), [path.basename(folder), path.basename(zip)].sort());
  assert.deepEqual(filesIn(folder), [...filesIn(path.join(ROOT, 'plugin')), ...filesIn(path.join(ROOT, 'bridge')).map((f) => `bridge/${f}`)].sort());
  assert.ok(filesIn(folder).includes('index.js'));
});

test('install-bridge.cmd takes the helper out of the download folder and needs no path with special letters', () => {
  const cmd = readFileSync(path.join(ROOT, 'bridge/install-bridge.cmd'), 'utf8');
  assert.match(cmd, /copy \/y "%~dp0lolalytics-bridge\.mjs" "%TARGET%\\/);
  const startup = cmd.split(/\r?\n/).find((line) => line.includes('CreateObject'));
  assert.match(startup, /%%LOCALAPPDATA%%/, 'Windows fills it in at each start');
  assert.doesNotMatch(startup.split('echo')[1], /(^|[^%])%[^%]/, 'and nothing is written down that it would have to spell');
});
