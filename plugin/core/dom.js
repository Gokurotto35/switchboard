// Two small helpers for the hub's own screens.

/** el('button.ah-btn', { type: 'button', onclick: fn }, 'Text', child): text is always plain text. */
export function el(spec, props = {}, ...children) {
  const [tag, ...classes] = spec.split('.');
  const node = document.createElement(tag);
  node.className = classes.join(' ');
  for (const [name, value] of Object.entries(props)) {
    if (name === 'role' || name.startsWith('aria-')) node.setAttribute(name, value);
    else node[name] = value;
  }
  node.append(...children);
  return node;
}

/** Puts a style sheet on the page under its id, replaces it, or, without `css`, takes it away. */
export function setStyle(id, css) {
  document.getElementById(id)?.remove();
  if (css) document.head.append(el('style', { id, textContent: css }));
}

/** Adds a style sheet once, under its id. */
export function ensureStyle(id, css) {
  if (document.getElementById(id)) return;
  document.head.append(el('style', { id, textContent: css }));
}
