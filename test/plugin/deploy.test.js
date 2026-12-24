import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { deployPlugin } from '../../scripts/deploy-plugin.mjs';

function setup() {
  const root = mkdtempSync(path.join(tmpdir(), 'switchboard-deploy-'));
  const src = path.join(root, 'src');
  const plugins = path.join(root, 'plugins');
  mkdirSync(src, { recursive: true });
  writeFileSync(path.join(src, 'index.js'), 'export {}');
  writeFileSync(path.join(src, 'old.js'), 'export {}');
  mkdirSync(path.join(plugins, 'another-plugin'), { recursive: true });
  writeFileSync(path.join(plugins, 'another-plugin', 'index.js'), 'x');
  return { root, src, plugins };
}

test('copies the plugin; every other plugin stays where it is', () => {
  const { root, src, plugins } = setup();
  assert.equal(deployPlugin({ src, penguPluginsDir: plugins }), path.join(plugins, 'switchboard'));
  assert.ok(existsSync(path.join(plugins, 'switchboard', 'index.js')));
  assert.ok(existsSync(path.join(plugins, 'another-plugin', 'index.js')));
  assert.deepEqual([readdirSync(plugins).sort(), readdirSync(root).sort()], [['another-plugin', 'switchboard'], ['plugins', 'src']], 'nothing else is left behind');
});

test('a second time: files that are gone from the plugin are gone there too', () => {
  const { src, plugins } = setup();
  deployPlugin({ src, penguPluginsDir: plugins });
  rmSync(path.join(src, 'old.js'));
  deployPlugin({ src, penguPluginsDir: plugins });
  assert.ok(!existsSync(path.join(plugins, 'switchboard', 'old.js')));
  assert.ok(existsSync(path.join(plugins, 'switchboard', 'index.js')));
});
