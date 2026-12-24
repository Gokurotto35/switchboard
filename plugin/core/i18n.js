// The hub is English only. t() fills {{name}} places in a text; a name without a value stays.
export function t(text, vars) {
  const values = vars || {};
  return String(text ?? '').replace(/\{\{(\w+)\}\}/g, (place, name) => (Object.hasOwn(values, name) ? String(values[name] ?? '') : place));
}
