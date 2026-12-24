// The plugin only runs inside the League client, so this checks the next best thing:
// every relative import / dynamic import in plugin/ points at a file that exists.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'plugin');
const IMPORT_RE = /(?:import\s[^'"]*?from\s*|import\s*\(\s*|import\s+)['"](\.{1,2}\/[^'"]+)['"]/g;

function jsFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return jsFiles(full);
    return name.endsWith('.js') ? [full] : [];
  });
}

test('every relative import in plugin/ resolves', () => {
  const missing = [];
  for (const file of jsFiles(PLUGIN)) {
    const src = readFileSync(file, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    for (const m of src.matchAll(IMPORT_RE)) {
      const spec = m[1].replace(/\?.*$/, '');
      const target = path.resolve(path.dirname(file), spec);
      if (!existsSync(target)) missing.push(`${path.relative(PLUGIN, file)} → ${m[1]}`);
    }
  }
  assert.deepEqual(missing, []);
});
