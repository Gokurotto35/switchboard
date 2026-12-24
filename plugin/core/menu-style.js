// Looks of the hub menu: a hextech frame with corner brackets, a glowing line under the title,
// and a diamond on the open tab. Colours come from the Appearance settings (--ah-*).
const DISPLAY = 'var(--font-display, "Beaufort for LOL"), "Beaufort for LOL", serif';
const LINE = (a) => `rgba(var(--ah-accent-rgb), ${a})`;
const corner = (at) => `linear-gradient(var(--ah-accent), var(--ah-accent)) ${at} / 22px 2px no-repeat, linear-gradient(var(--ah-accent), var(--ah-accent)) ${at} / 2px 22px no-repeat`;

export const MENU_CSS = `
#ah-menu { position: fixed; inset: 0; z-index: 2147483100; display: flex; align-items: center; justify-content: center; color: #cdbe91; font: 13px/1.45 var(--font-body, Arial), sans-serif;
  background: radial-gradient(ellipse at center, rgba(var(--ah-bg-rgb), 0.35), rgba(0, 0, 0, 0.7)); animation: ah-m-in 0.12s ease-out; }
#ah-menu[hidden] { display: none; }
#ah-menu * { box-sizing: border-box; }
#ah-menu button, #ah-menu input, #ah-menu textarea { margin: 0; font: inherit; }
#ah-menu h1, #ah-menu h2, #ah-menu h3, #ah-menu p { margin: 0; }
@keyframes ah-m-in { from { opacity: 0; } }

.ah-m-window { position: relative; display: flex; flex-direction: column; zoom: var(--ah-scale); overflow: hidden;
  width: min(900px, calc(94vw / var(--ah-scale))); height: min(660px, calc(90vh / var(--ah-scale)));
  border: 1px solid ${LINE(0.3)}; border-radius: 3px;
  background: radial-gradient(90% 55% at 0% 0%, ${LINE(0.13)}, transparent 60%), radial-gradient(70% 50% at 100% 100%, ${LINE(0.06)}, transparent 60%), rgba(var(--ah-bg-rgb), var(--ah-panel-alpha));
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.75), 0 0 0 1px rgba(0, 0, 0, 0.6), 0 0 40px ${LINE(0.08)}; }
.ah-m-window::after { content: ''; position: absolute; inset: 3px; pointer-events: none; background: ${['top left', 'top right', 'bottom left', 'bottom right'].map(corner).join(', ')}; }

.ah-m-head { position: relative; flex: none; display: flex; align-items: center; justify-content: space-between; padding: 14px 18px 14px 24px; background: linear-gradient(180deg, ${LINE(0.07)}, transparent); }
.ah-m-head::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 1px; box-shadow: 0 0 10px 1px ${LINE(0.45)};
  background: linear-gradient(90deg, transparent, ${LINE(0.5)} 15%, var(--ah-accent-hi) 50%, ${LINE(0.5)} 85%, transparent); }
.ah-m-head h1 { font: 700 22px/1.2 ${DISPLAY}; letter-spacing: 0.1em; color: transparent; background: linear-gradient(180deg, #fff, var(--ah-accent-hi) 45%, var(--ah-accent)); -webkit-background-clip: text; background-clip: text;
  filter: drop-shadow(0 0 8px ${LINE(0.35)}); }
.ah-m-close { width: 32px; height: 32px; padding: 0; border: 0; background: none; color: #a09b8c; cursor: pointer; }
#ah-menu .ah-m-close { font-size: 22px; line-height: 1; }
.ah-m-close:hover { color: var(--ah-accent-hi); }

.ah-m-body { flex: 1; display: flex; min-height: 0; }
.ah-m-nav { flex: none; display: flex; flex-direction: column; width: 226px; padding: 12px 0 10px; border-right: 1px solid ${LINE(0.12)}; background: linear-gradient(90deg, rgba(0, 0, 0, 0.25), rgba(0, 0, 0, 0.08)); }
.ah-m-search { margin: 0 12px; padding: 7px 10px; border: 1px solid ${LINE(0.25)}; border-radius: 1px; outline: none; background: rgba(0, 0, 0, 0.35); color: #f0e6d2; }
#ah-menu .ah-m-search { margin: 0 12px 4px; }
.ah-m-search:focus { border-color: var(--ah-accent); }
.ah-m-search::placeholder, .ah-m-text::placeholder { color: #7d7869; }
.ah-m-list { flex: 1; overflow-y: auto; padding-bottom: 4px; }
.ah-m-group { display: flex; align-items: center; gap: 8px; padding: 11px 14px 4px; color: ${LINE(0.8)}; font: 11.5px/1.3 ${DISPLAY}; letter-spacing: 0.02em; }
.ah-m-group::after { content: ''; flex: 1; height: 1px; background: linear-gradient(90deg, ${LINE(0.3)}, transparent); }
.ah-m-tab { position: relative; display: block; width: 100%; padding: 5px 30px 5px 26px; border: 0; background: none; color: #b5ae9b; text-align: left; cursor: pointer; }
.ah-m-tab:hover { background: linear-gradient(90deg, ${LINE(0.1)}, transparent 85%); color: #f0e6d2; }
.ah-m-tab.active { background: linear-gradient(90deg, ${LINE(0.2)}, transparent 90%); color: var(--ah-accent-hi); }
.ah-m-tab.active::before { content: ''; position: absolute; left: 11px; top: 50%; width: 6px; height: 6px; margin-top: -3px; transform: rotate(45deg); background: var(--ah-accent); box-shadow: 0 0 8px var(--ah-accent); }
.ah-m-tab.on::after { content: ''; position: absolute; right: 14px; top: 50%; width: 7px; height: 7px; margin-top: -3px; border-radius: 50%; background: #0acf83; box-shadow: 0 0 6px rgba(10, 207, 131, 0.6); }
.ah-m-nav > .ah-m-tab { flex: none; padding-top: 10px; padding-bottom: 10px; border-top: 1px solid ${LINE(0.15)}; }
.ah-m-none { padding: 14px 16px; color: #a09b8c; }

.ah-m-page { flex: 1; min-width: 0; overflow-y: auto; padding: 20px 26px 28px; }
.ah-m-page h2 { font: 700 20px/1.25 ${DISPLAY}; letter-spacing: 0.04em; color: var(--ah-accent-hi); }
.ah-m-about { max-width: 66ch; color: #a09b8c; }
.ah-m-title { margin-bottom: 12px; padding-bottom: 14px; border-bottom: 1px solid ${LINE(0.15)}; }
#ah-menu .ah-m-title p { margin-top: 4px; }
.ah-m-custom { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 10px; padding: 0 12px 0 14px; }
.ah-m-custom .ah-row { margin: 0 -12px 0 -14px; } /* a module's own rows line up with the page's */
.ah-m-failed { padding: 8px 12px 8px 14px; color: #e8b339; }
.ah-m-text { display: block; width: calc(100% - 26px); min-height: 62px; padding: 8px 10px; border: 1px solid ${LINE(0.3)}; border-radius: 1px; outline: none; background: #111; color: #f0e6d2; resize: vertical; }
#ah-menu .ah-m-text { margin: 8px 12px 8px 14px; }
.ah-m-text:focus { border-color: var(--ah-accent); }

.ah-m-section { padding: 18px 0 14px; border-bottom: 1px solid ${LINE(0.15)}; }
.ah-m-section:last-child { border-bottom: 0; }
.ah-m-section h3 { font: 700 15px/1.3 ${DISPLAY}; letter-spacing: 0.03em; color: var(--ah-accent-hi); }
#ah-menu .ah-m-section > .ah-m-about { margin: 2px 0 8px; }
.ah-m-line { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 40px; padding: 4px 12px 4px 14px; }
.ah-m-controls { flex: none; display: flex; align-items: center; justify-content: flex-end; gap: 8px; }
.ah-m-btn { padding: 6px 14px; border: 1px solid ${LINE(0.55)}; border-radius: 1px; background: #1e2328; color: var(--ah-accent-hi); cursor: pointer; }
.ah-m-btn:hover { border-color: var(--ah-accent-hi); box-shadow: 0 0 12px ${LINE(0.25)}; }
.ah-m-btn:disabled { opacity: 0.5; cursor: default; }
.ah-m-swatch { width: 22px; height: 22px; padding: 0; border: 1px solid rgba(255, 255, 255, 0.15); transform: rotate(45deg) scale(0.78); cursor: pointer; }
.ah-m-swatch:hover { transform: rotate(45deg) scale(0.92); }
.ah-m-swatch[aria-pressed="true"] { transform: rotate(45deg) scale(0.92); box-shadow: 0 0 0 2px #010a13, 0 0 0 3px #f0e6d2; }
.ah-m-colour { width: 32px; height: 24px; padding: 0; border: 1px solid ${LINE(0.4)}; background: none; cursor: pointer; }
.ah-m-seg { display: flex; border: 1px solid ${LINE(0.3)}; }
.ah-m-seg button { padding: 6px 12px; border: 0; background: none; color: #a09b8c; cursor: pointer; }
.ah-m-seg button + button { border-left: 1px solid ${LINE(0.2)}; }
.ah-m-seg button:hover { color: #f0e6d2; }
.ah-m-seg button[aria-pressed="true"] { background: ${LINE(0.2)}; color: var(--ah-accent-hi); }
.ah-m-controls input[type="range"] { width: 150px; accent-color: var(--ah-accent); }
.ah-m-controls output { min-width: 36px; text-align: right; color: #f0e6d2; }
.ah-m-result { padding: 0 12px 0 14px; overflow-wrap: anywhere; }
.ah-m-good { color: #0acf83; }
.ah-m-bad { color: #ff6b7d; }
.ah-m-modules { display: grid; grid-template-columns: 1fr auto auto; align-items: center; gap: 9px 26px; padding: 6px 12px 0 14px; }
.ah-m-modules b { color: #a09b8c; font-weight: 400; }
.ah-m-modules > :not(span) { justify-self: center; }

#ah-menu ::-webkit-scrollbar { width: 6px; }
#ah-menu ::-webkit-scrollbar-track { background: transparent; }
#ah-menu ::-webkit-scrollbar-thumb { background: ${LINE(0.3)}; border-radius: 3px; }
#ah-menu button:focus-visible, #ah-menu input[type="range"]:focus-visible, #ah-menu input[type="color"]:focus-visible { outline: 2px solid var(--ah-accent-hi); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) { #ah-menu { animation: none; } }
`;
