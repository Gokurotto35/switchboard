// Social Panel Tweaks: folds the client's sidebar with the friends list away, in one of three ways,
// and has the arrow for it at the sidebar's border.
import { onElement } from '../core/client-ui.js';
import { debug } from '../core/debug.js';
import { el, setStyle } from '../core/dom.js';

// The client's page: 1280 × 720 with a thin border, a main part of 1055 and the sidebar of 223.
// Full-screen views (champ select) take both out of the page until they are done.
const ROOT = '#rcp-fe-viewport-root';
const SIDEBAR = `${ROOT} > .rcp-fe-viewport-sidebar`;
const FULL = 1280;
const HEIGHT = 720;
const NARROW = 1057; // the main part and its border
const STRETCH = 1278 / 1055;
// Lies over everything at the start and sometimes after a game, made for the full window.
const LOADING = 'body > .lol-loading-screen-container';

// The chat opens beside the sidebar, 224 px from the right. For that the client uses the width its
// window had when the chat first opened: if that was the narrow one, it comes out at 1 px for good.
const CHAT = 'lol-social-chat-window';
const CHAT_BACK = `${CHAT} { margin-right: ${FULL - NARROW}px; }`;

const STYLE_ID = 'ah-fold-style';
const ARROW_CSS = `
#ah-fold { position: fixed; left: 1015px; top: 345px; z-index: 900; width: 30px; height: 30px; padding: 0; border: 1px solid rgba(var(--ah-accent-rgb), 0.6); border-radius: 50%; background: rgba(var(--ah-bg-rgb), 0.92);
  color: var(--ah-accent-hi); font: 18px/23px Arial, sans-serif; text-align: center; opacity: 0; pointer-events: none; cursor: pointer; transition: opacity 0.15s; }
html:hover #ah-fold.near, #ah-fold:focus-visible { opacity: 1; pointer-events: auto; }
#ah-fold:hover, #ah-fold:focus-visible { border-color: var(--ah-accent-hi); box-shadow: 0 0 10px rgba(var(--ah-accent-rgb), 0.4); outline: none; }
#ah-fold.far { left: 1238px; }
@media (prefers-reduced-motion: reduce) { #ah-fold { transition: none; } }`;
// Out of the way but as large as before: the client need not build the list anew when it comes back.
const ASIDE = `${SIDEBAR} { position: absolute; left: 100%; visibility: hidden; }`;
const LOOKS = {
  crop: { width: NARROW, css: `${ROOT} { width: ${NARROW}px !important; } ${ASIDE} ${CHAT} { right: 1px !important; }` },
  stretch: { width: FULL, css: `${ASIDE} ${ROOT} > .rcp-fe-viewport-main, ${ROOT} > .rcp-fe-viewport-persistent { transform: scaleX(${STRETCH.toFixed(4)}); transform-origin: 0 0; }` },
  slide: {
    width: FULL,
    css: `${SIDEBAR} { transform: translateX(100%); visibility: hidden; transition: transform 0.25s ease, visibility 0s 0.25s; }
@media (prefers-reduced-motion: reduce) { ${SIDEBAR} { transition: none; } }`,
  },
};

/** How the page looks while the sidebar is folded, and how wide the window is then. */
export const foldLook = (method) => (Object.hasOwn(LOOKS, method) ? LOOKS[method] : LOOKS.crop);

/**
 * settings() → { folded, method } as saved; save(folded) keeps what the arrow did.
 * apply() after a setting has changed; stop() gives the client its page and window back.
 */
export function createSidebarFold({ settings, save }) {
  let width = FULL; // what the window should have: the client starts with this one
  let chatIsOff = false;

  const arrow = el('button', { id: 'ah-fold', type: 'button', onclick: () => { save(!settings().folded); apply(); } });
  const page = new MutationObserver(apply); // full-screen views and the loading screen come and go

  function resizeTo(next) {
    if (next === width) return;
    width = next;
    try {
      window.riotInvoke({ request: JSON.stringify({ name: 'Window.ResizeTo', params: [next, HEIGHT] }) });
    } catch (error) {
      debug.warn('the client\'s window cannot be resized:', error);
    }
  }

  function apply() {
    const { folded, method } = settings();
    const sidebar = document.querySelector(SIDEBAR);
    const look = folded && sidebar && !document.querySelector(LOADING) ? foldLook(method) : null;
    chatIsOff ||= document.querySelector(CHAT)?.style.right === '1px';
    setStyle(STYLE_ID, [ARROW_CSS, look ? look.css : '', chatIsOff && look !== LOOKS.crop ? CHAT_BACK : ''].join('\n'));
    resizeTo(look ? look.width : FULL);
    arrow.hidden = !sidebar;
    arrow.textContent = folded ? '‹' : '›';
    arrow.classList.toggle('far', look === LOOKS.stretch);
    arrow.setAttribute('aria-label', folded ? 'Show the friends list' : 'Fold the friends list away');
  }

  /** The arrow shows while the mouse is near the border, and covers nothing before that. */
  function onMove({ clientX, clientY }) {
    const { left, top } = arrow.getBoundingClientRect();
    arrow.classList.toggle('near', Math.abs(clientX - left - 15) < 30 && Math.abs(clientY - top - 15) < 150);
  }

  /** The client gives its window the full size again, for example with a new zoom. */
  function onResize() {
    if (width === FULL || Math.abs(window.innerWidth - FULL) > 20) return;
    width = FULL;
    apply();
  }

  window.addEventListener('pointermove', onMove);
  window.addEventListener('resize', onResize);
  const stopWaiting = onElement(`${SIDEBAR} > *`, () => {
    document.body.append(arrow);
    for (const node of [document.querySelector(ROOT), document.body]) page.observe(node, { childList: true });
    apply();
  });

  return {
    apply,
    stop() {
      stopWaiting();
      page.disconnect();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('resize', onResize);
      arrow.remove();
      setStyle(STYLE_ID);
      resizeTo(FULL);
    },
  };
}
