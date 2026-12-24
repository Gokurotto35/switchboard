// The rows pages are built from: a switch, a drop-down, a number, a key to choose and a box to find
// something by its name.
import { debug } from './debug.js';
import { el, ensureStyle } from './dom.js';

const CSS = `
.ah-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 38px; padding: 5px 12px; box-sizing: border-box;
  border-left: 2px solid transparent; color: #cdbe91; font-size: 13px; line-height: 1.4; cursor: pointer; }
.ah-row:hover { border-left-color: var(--ah-accent); background: linear-gradient(90deg, rgba(var(--ah-accent-rgb), 0.07), rgba(255, 255, 255, 0.015)); }
.ah-row-label { flex: 1; min-width: 0; }
.ah-row-label:empty { display: none; }
.ah-row-label:empty + .ah-select { flex: 1; max-width: none; }
.ah-switch { flex: none; position: relative; width: 38px; height: 20px; padding: 0; border: 1px solid #5b5a56; border-radius: 10px; background: #1e2328; cursor: pointer;
  transition: background 0.15s, border-color 0.15s, box-shadow 0.15s; }
.ah-switch::after { content: ''; position: absolute; left: 3px; top: 3px; width: 12px; height: 12px; border-radius: 50%; background: #a09b8c; transition: transform 0.15s, background 0.15s; }
.ah-switch[aria-checked="true"] { background: var(--ah-accent); border-color: var(--ah-accent-hi); box-shadow: 0 0 10px rgba(var(--ah-accent-rgb), 0.4); }
.ah-switch[aria-checked="true"]::after { transform: translateX(18px); background: #010a13; }
.ah-select { flex: none; max-width: 58%; padding: 5px 8px; border: 1px solid rgba(var(--ah-accent-rgb), 0.35); border-radius: 1px; background: #111; color: #f0e6d2; font: inherit; font-size: 12.5px; cursor: pointer; }
.ah-number { flex: none; width: 72px; box-sizing: border-box; padding: 5px 8px; border: 1px solid rgba(var(--ah-accent-rgb), 0.35); border-radius: 1px; background: #111; color: #f0e6d2; font: inherit; }
.ah-key { flex: none; min-width: 64px; padding: 6px 14px; border: 1px solid rgba(var(--ah-accent-rgb), 0.55); border-radius: 1px; background: #1e2328; color: var(--ah-accent-hi); font: inherit; cursor: pointer; }
.ah-search { flex: none; width: 58%; box-sizing: border-box; padding: 5px 8px; border: 1px solid rgba(var(--ah-accent-rgb), 0.35); border-radius: 1px; background: #111; color: #f0e6d2; font: inherit; }
.ah-search::placeholder { color: #7d7869; }
.ah-clear { flex: none; padding: 5px 10px; border: 1px solid #5b5a56; border-radius: 1px; background: #1e2328; color: #a09b8c; font: inherit; cursor: pointer; }
.ah-clear:hover { color: #f0e6d2; border-color: #a09b8c; }
.ah-finding .ah-clear { visibility: hidden; }
.ah-matches { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; margin: 2px 12px 10px 14px; color: #a09b8c; font-size: 13px; }
.ah-match { display: flex; align-items: center; gap: 10px; min-width: 0; height: 40px; padding: 3px 8px 3px 4px; border: 1px solid #3c3c41; border-radius: 1px; background: #1e2328; color: #f0e6d2; font: inherit; text-align: left; cursor: pointer; }
.ah-match:hover { border-color: var(--ah-accent-hi); }
.ah-match img { flex: none; width: 32px; height: 32px; object-fit: cover; }
.ah-match span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ah-match span + span { flex: none; margin-left: auto; color: #a09b8c; font-size: 12px; }
.ah-key:hover { border-color: var(--ah-accent-hi); box-shadow: 0 0 12px rgba(var(--ah-accent-rgb), 0.25); }
.ah-switch:focus-visible, .ah-select:focus-visible, .ah-number:focus-visible, .ah-key:focus-visible, .ah-search:focus-visible, .ah-clear:focus-visible, .ah-match:focus-visible { outline: 2px solid var(--ah-accent-hi); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) { .ah-switch, .ah-switch::after { transition: none; } }
`;

/** The bare switch. onChange(on) runs on every flip. */
export function createSwitch(label, checked, onChange) {
  ensureStyle('ah-row-style', CSS);
  let on = Boolean(checked);
  const button = el('button.ah-switch', {
    type: 'button',
    role: 'switch',
    'aria-label': label,
    'aria-checked': String(on),
    onclick() {
      on = !on;
      button.setAttribute('aria-checked', String(on));
      onChange(on);
    },
  });
  return button;
}

// A <label>: a click on the text reaches the control by itself.
const row = (label, control) => el('label.ah-row', {}, el('span.ah-row-label', {}, label), control);

/** A labelled switch. */
export const createToggleRow = (label, checked, onChange) => row(label, createSwitch(label, checked, onChange));

/** A labelled drop-down. options: [{ value, label }]; onChange(value) gets the option's own value. */
export function createSelectRow(label, options, value, onChange) {
  ensureStyle('ah-row-style', CSS);
  const select = el('select.ah-select', { 'aria-label': label }, ...options.map((o) => el('option', { value: o.value }, o.label)));
  select.selectedIndex = Math.max(0, options.findIndex((o) => o.value === value));
  select.onchange = () => onChange(options[select.selectedIndex].value);
  return row(label, select);
}

/** A labelled number box. What you type is put on its steps between min and max; onChange(number) runs when it is a new one. */
export function createNumberRow(label, value, { min, max, step }, onChange) {
  ensureStyle('ah-row-style', CSS);
  let current = value;
  const input = el('input.ah-number', { type: 'text', inputMode: 'decimal', 'aria-label': label, value }); // a number box of Chrome's own makes 25 of "2,5"
  input.onchange = () => {
    const typed = Number.parseFloat(input.value.replace(',', '.')); // NaN for an empty box
    const next = Number.isNaN(typed) ? current : Math.min(max, Math.max(min, Math.round(typed / step) * step));
    input.value = next;
    if (next === current) return;
    current = next;
    onChange(next);
  };
  return row(label, input);
}

// ---------- rows that want a key before anyone else ----------

let waiting = null; // the row in the middle of something: { press(event) → did it take the key?, cancel() }

/** The menu hears every key first and offers it here. */
export const keyChoice = {
  /** False when no row wants it. */
  press(event) {
    if (!waiting || !waiting.press(event)) return false;
    event.preventDefault();
    event.stopImmediatePropagation();
    return true;
  },
  cancel() { if (waiting) waiting.cancel(); },
};

// ---------- a key to choose ----------

/**
 * A button that shows a key. Click it and press the new one; Esc, a click anywhere or closing
 * the page keeps the old one.
 * @param choose (event) → the new key's name once it is saved, or null to keep waiting
 */
export function createKeyRow(label, name, choose) {
  ensureStyle('ah-row-style', CSS);
  let current = name;
  const button = el('button.ah-key', { type: 'button', onclick: start }, current);

  function start() {
    keyChoice.cancel();
    button.textContent = 'Press the new key (Esc keeps the old one)';
    waiting = {
      cancel: end,
      press(event) {
        const chosen = event.key === 'Escape' ? current : choose(event);
        if (chosen !== null) {
          current = chosen;
          end();
        }
        return true;
      },
    };
    window.addEventListener('pointerdown', end, true);
  }
  function end() {
    waiting = null;
    window.removeEventListener('pointerdown', end, true);
    button.textContent = current;
  }
  return row(label, button);
}

// ---------- something to find by its name ----------

/**
 * A text box with the current choice. While you type, the matches show below it: a click on one, or
 * Enter for the first, takes it; Esc or a click elsewhere keeps the choice there was.
 * @param find    (query) → [{ id, name, note, picture }], or a promise of it
 * @param onClear with it there is a Clear button
 */
export function createSearchRow(label, { value = '', placeholder = '', find, onChoose, onClear }) {
  ensureStyle('ah-row-style', CSS);
  let current = value;
  let list = null; // the open list below the box
  let matches = [];
  let questions = 0; // only the answer to the last one counts

  const input = el('input.ah-search', { type: 'text', value, placeholder, spellcheck: false, autocomplete: 'off', 'aria-label': label });
  const line = row(label, input);
  if (onClear) line.append(el('button.ah-clear', { type: 'button', onclick: () => { current = ''; input.value = ''; onClear(); } }, 'Clear'));
  const box = el('div', {}, line);

  function close(text = current) {
    if (list) {
      const open = list;
      list = null; // first: taking a focused match off the page calls this again
      matches = [];
      questions += 1;
      waiting = null;
      open.remove();
      box.classList.remove('ah-finding');
    }
    input.value = text;
  }

  function choose(item) {
    current = item.name;
    close();
    onChoose(item);
  }

  const matchButton = (item) => el('button.ah-match', { type: 'button', onclick: () => choose(item) },
    ...(item.picture ? [el('img', { src: item.picture, alt: '', onerror: (event) => event.target.remove() })] : []),
    el('span', {}, item.name), el('span', {}, item.note || ''));

  async function search() {
    questions += 1;
    const mine = questions;
    if (!list) {
      list = el('div.ah-matches', { role: 'group', 'aria-label': `${label}: matches` });
      box.append(list);
      box.classList.add('ah-finding');
      waiting = {
        cancel: () => close(),
        press(event) {
          if (event.key !== 'Escape') return false;
          close();
          return true;
        },
      };
    }
    matches = [];
    list.replaceChildren('Searching…');
    let answer = null;
    try { answer = await find(input.value); } catch (error) { debug.warn(`${label}: the search failed:`, error); }
    if (mine !== questions) return;
    matches = answer || [];
    list.replaceChildren(...(matches.length ? matches.map(matchButton) : [answer ? 'Nothing found.' : 'No answer. Try again in a moment.']));
  }

  input.oninput = (event) => {
    event.stopPropagation(); // a search is no half-filled form for the menu to keep
    if (input.value.trim()) search(); else close(input.value);
  };
  input.onkeydown = (event) => { if (event.key === 'Enter' && matches.length) choose(matches[0]); };
  box.addEventListener('focusout', (event) => { if (!box.contains(event.relatedTarget)) close(); });
  return box;
}
