import test from 'node:test';
import assert from 'node:assert/strict';
import { THEME_DEFAULTS, normalizeTheme, themeVars, themeCss, applyTheme } from '../../plugin/modules/theme.js';

test('defaults reproduce today\'s gold-on-navy look', () => {
  const v = themeVars(THEME_DEFAULTS);
  assert.equal(v['--ah-accent'], '#c8aa6e');
  assert.equal(v['--ah-accent-rgb'], '200, 170, 110');
  assert.equal(v['--ah-bg-rgb'], '1, 10, 19');
  assert.equal(v['--ah-panel-alpha'], '0.75');
  assert.equal(v['--ah-scale'], '1');
});

test('a custom accent gives its rgb and a lighter highlight', () => {
  const v = themeVars({ ...THEME_DEFAULTS, accent: '#0AC8B9' });
  assert.equal(v['--ah-accent'], '#0ac8b9');
  assert.equal(v['--ah-accent-rgb'], '10, 200, 185');
  assert.equal(v['--ah-accent-hi'], '#91e6e0');
});

test('bad values fall back or are clamped', () => {
  const t = normalizeTheme({ accent: 'red', background: 'pink', transparency: 99, size: 'huge' });
  assert.deepEqual(t, { ...THEME_DEFAULTS, transparency: 40 });
  assert.equal(themeVars(t)['--ah-panel-alpha'], '0.6');
  assert.deepEqual(normalizeTheme(undefined), THEME_DEFAULTS);
});

test('void background and large size', () => {
  const v = themeVars({ ...THEME_DEFAULTS, background: 'void', size: 'large' });
  assert.equal(v['--ah-bg-rgb'], '14, 6, 26');
  assert.equal(v['--ah-scale'], '1.12');
});

test('themeCss writes the variables on :root', () => {
  const css = themeCss(THEME_DEFAULTS);
  assert.match(css, /^:root \{/);
  assert.match(css, /--ah-accent: #c8aa6e;/);
});

test('applyTheme adds one style tag and updates it in place', () => {
  const els = {};
  const head = { children: [], appendChild(e) { this.children.push(e); els[e.id] = e; } };
  const doc = { head, getElementById: (id) => els[id] || null, createElement: () => ({ id: '', textContent: '' }) };
  applyTheme(doc, THEME_DEFAULTS);
  applyTheme(doc, { ...THEME_DEFAULTS, accent: '#ff0000' });
  assert.equal(head.children.length, 1);
  assert.equal(head.children[0].id, 'ah-theme');
  assert.match(head.children[0].textContent, /--ah-accent: #ff0000;/);
});
