// Short notifications in the hub's colours, stacked in the top-left corner or at the bottom in the middle.
import { el, ensureStyle } from './dom.js';

const CSS = `
#ah-toasts, #ah-toasts-bottom { position: fixed; left: 24px; top: 24px; z-index: 2147483600; display: flex; flex-direction: column; align-items: flex-start; gap: 8px; pointer-events: none; zoom: var(--ah-scale);
  font-family: var(--font-body, Arial), sans-serif; }
#ah-toasts-bottom { left: 50%; top: auto; bottom: 32px; translate: -50% 0; }
.ah-toast { --tone: var(--ah-accent); max-width: 360px; box-sizing: border-box; padding: 10px 14px; border: 1px solid rgba(var(--ah-accent-rgb), 0.35); border-left: 3px solid var(--tone);
  background: rgba(var(--ah-bg-rgb), 0.95); color: #f0e6d2; font-size: 13px; line-height: 1.4; overflow-wrap: anywhere; box-shadow: 0 6px 20px rgba(0, 0, 0, 0.6);
  pointer-events: auto; cursor: pointer; transition: opacity 0.2s, transform 0.2s; animation: ah-toast-in 0.2s ease-out; }
.ah-toast.success { --tone: #0acf83; }
.ah-toast.error { --tone: #e84057; }
.ah-toast.warning { --tone: #e8b339; }
.ah-toast.leaving { opacity: 0; transform: translateX(-12px); }
@keyframes ah-toast-in { from { opacity: 0; transform: translateX(-12px); } }
@media (prefers-reduced-motion: reduce) { .ah-toast { transition: none; animation: none; } }
`;
const LEAVE_MS = 200;

function list(id) {
  ensureStyle('ah-toast-style', CSS);
  let box = document.getElementById(id);
  if (!box) {
    box = el('div', { id, role: 'status', 'aria-live': 'polite' });
    document.body.append(box);
  }
  return box;
}

/** Returns a function that takes it away early. */
function show(message, type = 'info', { duration = 4000, onClick = () => {}, bottom = false } = {}) {
  const item = el(`div.ah-toast.${type}`, {}, String(message));
  let timer = null;
  const leave = () => {
    clearTimeout(timer);
    item.classList.add('leaving');
    setTimeout(() => item.remove(), LEAVE_MS);
  };
  item.onclick = () => { leave(); onClick(); };
  timer = setTimeout(leave, duration);
  list(bottom ? 'ah-toasts-bottom' : 'ah-toasts').append(item);
  return leave;
}

export const toast = {
  show,
  success: (message, options) => show(message, 'success', options),
  error: (message, options) => show(message, 'error', options),
  info: (message, options) => show(message, 'info', options),
  warning: (message, options) => show(message, 'warning', options),
};
