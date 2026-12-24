// Switchboard appearance: turns the user's Appearance choices into CSS variables
// (--ah-*) that the hub menu, the Builds strip/sidebar and the toasts all read.

export const BACKGROUNDS = {
  navy: { label: 'Hextech navy', rgb: [1, 10, 19] },
  void: { label: 'Void purple', rgb: [14, 6, 26] },
  black: { label: 'Black', rgb: [0, 0, 0] },
};
export const SIZES = { small: 0.9, normal: 1, large: 1.12 };
export const ACCENT_PRESETS = [
  ['#c8aa6e', 'Gold'], ['#0ac8b9', 'Hextech teal'], ['#9b5de5', 'Void violet'],
  ['#e84057', 'Noxus red'], ['#4fa3ff', 'Freljord blue'], ['#7ed957', 'Zaun green'],
];
export const THEME_DEFAULTS = { accent: '#c8aa6e', background: 'navy', transparency: 25, size: 'normal' };
export const MAX_TRANSPARENCY = 40;

const HEX = /^#[0-9a-f]{6}$/;

export function normalizeTheme(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const accent = typeof r.accent === 'string' && HEX.test(r.accent.toLowerCase()) ? r.accent.toLowerCase() : THEME_DEFAULTS.accent;
  const background = Object.hasOwn(BACKGROUNDS, r.background) ? r.background : THEME_DEFAULTS.background;
  const n = Number(r.transparency);
  const transparency = Number.isFinite(n) ? Math.min(MAX_TRANSPARENCY, Math.max(0, Math.round(n))) : THEME_DEFAULTS.transparency;
  const size = Object.hasOwn(SIZES, r.size) ? r.size : THEME_DEFAULTS.size;
  return { accent, background, transparency, size };
}

const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (rgb) => '#' + rgb.map((c) => c.toString(16).padStart(2, '0')).join('');

export function themeVars(raw) {
  const t = normalizeTheme(raw);
  const rgb = rgbOf(t.accent);
  return {
    '--ah-accent': t.accent,
    '--ah-accent-rgb': rgb.join(', '),
    '--ah-accent-hi': toHex(rgb.map((c) => Math.round(c + (255 - c) * 0.55))),
    '--ah-bg-rgb': BACKGROUNDS[t.background].rgb.join(', '),
    '--ah-panel-alpha': String(Math.round(100 - t.transparency) / 100),
    '--ah-scale': String(SIZES[t.size]),
  };
}

export function themeCss(raw) {
  const vars = themeVars(raw);
  return ':root {\n' + Object.entries(vars).map(([k, v]) => `  ${k}: ${v};`).join('\n') + '\n}\n';
}

export function applyTheme(doc, raw) {
  let style = doc.getElementById('ah-theme');
  if (!style) {
    style = doc.createElement('style');
    style.id = 'ah-theme';
    doc.head.appendChild(style);
  }
  style.textContent = themeCss(raw);
  return style;
}
