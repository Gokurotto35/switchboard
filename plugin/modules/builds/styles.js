/** Builds & Meta: CSS for the champ-select panel, sidebar and post-game overlay. */
const ID = 'switchboard-builds-styles';

const CSS = `
.ah-bp { position: fixed; right: 18px; bottom: 66px; z-index: 2147483000; width: max-content; min-width: 372px; max-width: 560px;
  background: rgba(var(--ah-bg-rgb), min(1, calc(var(--ah-panel-alpha) + 0.2))); border: 1px solid rgba(var(--ah-accent-rgb), 0.45); border-radius: 4px;
  color: #f0e6d2; font: 12px/1.3 "Beaufort for LOL", "LoL Display", var(--font-body, "Spiegel"), sans-serif;
  box-shadow: 0 6px 18px rgba(0,0,0,.55); user-select: none; }
.ah-bp[hidden] { display: none; }
.ah-bp.dragging { opacity: .85; cursor: grabbing; }
.ah-bp-head { display: flex; align-items: center; gap: 6px; padding: 4px 6px 3px; cursor: grab; }
.ah-bp-grip { color: #5b5a56; font-size: 10px; letter-spacing: -2px; }
.ah-bp-title { flex: 1; font-weight: 700; color: var(--ah-accent); letter-spacing: .03em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ah-bp-tag { font-size: 10px; padding: 1px 5px; border-radius: 2px; background: #3c3c41; color: #a09b8c; }
.ah-bp-tag.warn { background: #5a3a10; color: #f0c674; }
.ah-bp-res { display: flex; gap: 4px; font-size: 11px; font-weight: 700; }
.ah-bp-res .ok { color: #0acbe6; }
.ah-bp-res .bad { color: #e84057; }
.ah-bp-icon { padding: 0 6px; height: 18px; cursor: pointer; background: rgba(255, 255, 255, 0.07); color: var(--ah-accent-hi);
  border: 1px solid rgba(var(--ah-accent-rgb), 0.28); border-radius: 2px; font: 11px var(--font-body, "Spiegel"), sans-serif; }
.ah-bp-icon:hover { border-color: var(--ah-accent); }
.ah-bp-icon.armed { border-color: #e84057; color: #f0e6d2; }
.ah-bp-body { display: flex; gap: 4px; padding: 0 5px 5px; }
.ah-bp-opt { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; gap: 5px; padding: 3px 5px; cursor: pointer;
  background: rgba(255, 255, 255, 0.035); border: 1px solid rgba(255, 255, 255, 0.07); border-radius: 3px; color: inherit; font: inherit; text-align: left; }
.ah-bp-opt:hover { border-color: rgba(var(--ah-accent-rgb), 0.45); }
.ah-bp-opt.sel { border-color: var(--ah-accent); background: rgba(255, 255, 255, 0.07); box-shadow: inset 0 -2px var(--ah-accent); }
.ah-bp-key { width: 24px; height: 24px; flex: none; }
.ah-bp-spell { width: 16px; height: 16px; border-radius: 2px; flex: none; }
.ah-bp-txt { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.15; }
.ah-bp-label { font-weight: 700; font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ah-bp-stat { color: #a09b8c; font-size: 10px; white-space: nowrap; }
.ah-bp-vs { display: flex; align-items: center; gap: 3px; padding: 0 6px 4px; }
.ah-bp-vslabel { color: #5b5a56; font-size: 10px; margin-right: 2px; }
.ah-bp-enemy { width: 22px; height: 22px; padding: 0; border: 1px solid rgba(255, 255, 255, 0.07); border-radius: 2px; background: rgba(255, 255, 255, 0.035); cursor: pointer; overflow: hidden; opacity: .55; color: #a09b8c; font-size: 9px; }
.ah-bp-enemy img { width: 100%; height: 100%; display: block; }
.ah-bp-enemy:hover { opacity: .85; }
.ah-bp-enemy.on { opacity: 1; border-color: #e84057; }
.ah-bp-opt.small { opacity: .7; border-style: dashed; }
.ah-bp-msg { flex: 1; padding: 3px 2px; color: #a09b8c; }
.ah-bp-msg.err { color: #e84057; }

`;

export function injectStyles() {
  if (document.getElementById(ID)) return;
  const el = document.createElement('style');
  el.id = ID;
  el.textContent = CSS + SIDEBAR_CSS + THEME_CSS;
  document.head.appendChild(el);
}

export function removeStyles() {
  const el = document.getElementById(ID);
  if (el) el.remove();
}

const SIDEBAR_CSS = `
.ah-sb-edge { position: fixed; right: 0; top: 46%; z-index: 2147483001; writing-mode: vertical-rl; padding: 10px 4px;
  background: rgba(255, 255, 255, 0.07); color: var(--ah-accent); border: 1px solid rgba(var(--ah-accent-rgb), 0.45); border-right: 0; border-radius: 3px 0 0 3px;
  font: 700 10px/1 var(--font-body, "Spiegel"), sans-serif; letter-spacing: .12em; cursor: pointer; }
.ah-sb-edge[hidden], .ah-sb[hidden] { display: none; }
.ah-sb { position: fixed; top: 0; right: 0; bottom: 0; z-index: 2147483001; width: 360px; display: flex; flex-direction: column;
  background: rgba(var(--ah-bg-rgb), min(1, calc(var(--ah-panel-alpha) + 0.2))); border-left: 1px solid rgba(var(--ah-accent-rgb), 0.45); color: #f0e6d2; font: 12px/1.35 var(--font-body, "Spiegel"), sans-serif; }
.ah-sb-tabs { display: flex; border-bottom: 1px solid #3c3c41; }
.ah-sb-tab { flex: 1; padding: 9px; background: none; border: 0; color: #a09b8c; font: 700 12px var(--font-body, "Spiegel"), sans-serif; cursor: pointer; letter-spacing: .05em; }
.ah-sb-tab.on { color: var(--ah-accent); box-shadow: inset 0 -2px var(--ah-accent); }
.ah-sb-x { flex: 0 0 36px; font-size: 16px; }
.ah-sb-body { flex: 1; overflow-y: auto; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
.ah-sb-lanes { display: flex; gap: 3px; }
.ah-sb-lane { flex: 1; padding: 5px 0; background: rgba(255, 255, 255, 0.035); border: 1px solid rgba(255, 255, 255, 0.07); color: #a09b8c; border-radius: 2px; cursor: pointer; font: 11px var(--font-body, "Spiegel"), sans-serif; }
.ah-sb-lane.on { border-color: var(--ah-accent); color: #f0e6d2; }
.ah-sb-search { padding: 6px 8px; background: #010a13; border: 1px solid #3c3c41; color: #f0e6d2; border-radius: 2px; outline: none; }
.ah-sb-search:focus { border-color: rgba(var(--ah-accent-rgb), 0.45); }
.ah-sb-msg { color: #a09b8c; padding: 6px 2px; }
.ah-sb-msg.err { color: #e84057; }
.ah-sb-tr { display: grid; grid-template-columns: 20px 24px 26px 1fr 46px 42px 42px; align-items: center; gap: 4px;
  padding: 3px 2px; border-bottom: 1px solid #0f1a24; cursor: pointer; font-size: 11px; }
.ah-sb-tr:hover { background: rgba(255, 255, 255, 0.035); }
.ah-sb-th { color: #5b5a56; cursor: default; font-size: 10px; }
.ah-sb-th:hover { background: none; }
.ah-sb-star { background: none; border: 0; color: #3c3c41; cursor: pointer; font-size: 13px; padding: 0; }
.ah-sb-star.on { color: #f0c674; }
.ah-sb-rank { color: #5b5a56; text-align: right; }
.ah-sb-letter { font-weight: 700; text-align: center; }
.ah-sb-letter.l-Sp, .ah-sb-letter.l-S { color: #f0c674; } .ah-sb-letter.l-Ap, .ah-sb-letter.l-A { color: #0acbe6; }
.ah-sb-letter.l-B { color: #a09b8c; } .ah-sb-letter.l-C, .ah-sb-letter.l-D { color: #5b5a56; }
.ah-sb-champ { display: flex; align-items: center; gap: 5px; overflow: hidden; white-space: nowrap; }
.ah-sb-champ img, .ah-sb-crow img { width: 20px; height: 20px; border-radius: 2px; }
.ah-sb-chead { display: flex; align-items: center; gap: 8px; }
.ah-sb-cicon { width: 36px; height: 36px; border: 1px solid rgba(var(--ah-accent-rgb), 0.45); border-radius: 2px; }
.ah-sb-cname { flex: 1; font-weight: 700; color: var(--ah-accent); font-size: 14px; }
.ah-sb-mini { padding: 3px 8px; background: rgba(255, 255, 255, 0.07); border: 1px solid rgba(var(--ah-accent-rgb), 0.45); color: var(--ah-accent-hi); border-radius: 2px; cursor: pointer; font: 11px var(--font-body, "Spiegel"), sans-serif; }
.ah-sb-stats { display: flex; gap: 4px; }
.ah-sb-stat { flex: 1; display: flex; flex-direction: column; align-items: center; padding: 5px; background: rgba(255, 255, 255, 0.035); border-radius: 2px; }
.ah-sb-stat b { font-size: 14px; } .ah-sb-stat span { color: #a09b8c; font-size: 10px; }
.ah-sb-card { padding: 6px; background: rgba(255, 255, 255, 0.035); border: 1px solid rgba(255, 255, 255, 0.07); border-radius: 3px; display: flex; flex-direction: column; gap: 4px; }
.ah-sb-card.sel { border-color: var(--ah-accent); }
.ah-sb-ctop { display: flex; align-items: center; gap: 6px; }
.ah-sb-olabel { flex: 1; font-weight: 700; }
.ah-sb-icons { display: flex; align-items: center; gap: 3px; flex-wrap: wrap; }
.ah-sb-icons img { width: 22px; height: 22px; border-radius: 2px; }
.ah-sb-icons img.key { width: 28px; height: 28px; }
.ah-sb-icons img.st { opacity: .8; }
.ah-sb-skill { margin-left: 6px; color: var(--ah-accent-hi); font-weight: 700; }
.ah-sb-dim { color: #a09b8c; font-size: 11px; }
.ah-sb-sub { color: var(--ah-accent); font-weight: 700; margin-bottom: 3px; }
.ah-sb-counters { display: flex; gap: 8px; }
.ah-sb-ccol { flex: 1; }
.ah-sb-crow { display: flex; align-items: center; gap: 5px; padding: 2px 0; }
.ah-sb-crow span:nth-child(2) { flex: 1; }
.ah-sb-click { cursor: pointer; border-radius: 2px; }
.ah-sb-dhead { display: flex; align-items: center; gap: 6px; }
.ah-sb-dhead .ah-sb-sub { flex: 1; margin-bottom: 0; }
.ah-sb-lanesel { background: #010a13; color: var(--ah-accent-hi); border: 1px solid rgba(var(--ah-accent-rgb), 0.28); border-radius: 2px; font: 11px var(--font-body, "Spiegel"), sans-serif; padding: 1px 2px; }
body.ah-sb-open .ah-bp { right: 378px; }
.ah-sb-click:hover { background: rgba(255, 255, 255, 0.035); }
.ah-sb-dbox { padding: 6px; background: rgba(10, 20, 40, .6); border: 1px solid rgba(255, 255, 255, 0.07); border-radius: 3px; }
.ah-sb-dim.pos, .ah-sb-score.pos, .ah-sb-chip.pos { color: #0acbe6; }
.ah-sb-dim.neg, .ah-sb-score.neg, .ah-sb-chip.neg { color: #e84057; }
.ah-sb-sugg { padding: 2px 0 4px; border-bottom: 1px solid #0f1a24; }
.ah-sb-sugg:last-child { border-bottom: 0; }
.ah-sb-score { font-size: 12px; }
.ah-sb-reasons { display: flex; flex-wrap: wrap; gap: 3px; padding-left: 25px; }
.ah-sb-chip { font-size: 10px; padding: 1px 4px; background: #010a13; border: 1px solid rgba(255, 255, 255, 0.07); border-radius: 2px; }
.ah-sb-edge.dot::after { content: ''; position: absolute; top: -3px; left: -3px; width: 8px; height: 8px; border-radius: 50%; background: #0acbe6; box-shadow: 0 0 6px #0acbe6; }
.ah-pg { position: fixed; left: 50%; top: 70px; transform: translateX(-50%); z-index: 2147483002; width: 760px;
  background: rgba(var(--ah-bg-rgb), min(1, calc(var(--ah-panel-alpha) + 0.2))); border: 1px solid rgba(var(--ah-accent-rgb), 0.45); border-radius: 4px; color: #f0e6d2; font: 12px var(--font-body, "Spiegel"), sans-serif; }
.ah-pg-head { display: flex; align-items: center; padding: 8px 10px; border-bottom: 1px solid #3c3c41; color: var(--ah-accent); font-weight: 700; }
.ah-pg-head span { flex: 1; }
.ah-pg-close { background: none; border: 0; color: #a09b8c; font-size: 18px; cursor: pointer; }
.ah-pg-teams { display: flex; gap: 10px; padding: 8px; }
.ah-pg-team { flex: 1; display: flex; flex-direction: column; gap: 3px; }
.ah-pg-row { display: flex; align-items: center; gap: 6px; padding: 3px 4px; background: rgba(255, 255, 255, 0.035); border-radius: 2px; }
.ah-pg-row.me { box-shadow: inset 2px 0 var(--ah-accent); }
.ah-pg-row img { width: 24px; height: 24px; border-radius: 2px; }
.ah-pg-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ah-pg-kda { color: #a09b8c; }
.ah-pg-opgg { padding: 2px 6px; background: rgba(255, 255, 255, 0.07); border: 1px solid rgba(var(--ah-accent-rgb), 0.45); color: var(--ah-accent-hi); border-radius: 2px; cursor: pointer; font-size: 10px; }
`;

// Loaded last so it wins over the panel and sidebar rules above.
const THEME_CSS = `
/* ---- theme layer ---- */
.ah-bp, .ah-sb, .ah-sb-edge, .ah-pg { zoom: var(--ah-scale); }
.ah-bp { border-radius: 2px; border-color: rgba(var(--ah-accent-rgb), 0.35);
  background: radial-gradient(80% 120% at 0% 0%, rgba(var(--ah-accent-rgb), 0.12), transparent 60%), rgba(var(--ah-bg-rgb), min(1, calc(var(--ah-panel-alpha) + 0.2)));
  box-shadow: 0 8px 24px rgba(0,0,0,.6), 0 0 22px rgba(var(--ah-accent-rgb), 0.1); }
.ah-bp::before { content: ''; position: absolute; left: 10px; right: 10px; top: -1px; height: 1px; pointer-events: none;
  background: linear-gradient(90deg, transparent, var(--ah-accent-hi), transparent); box-shadow: 0 0 8px rgba(var(--ah-accent-rgb), 0.6); }
.ah-bp::after { content: ''; position: absolute; inset: 2px; pointer-events: none;
  background: linear-gradient(var(--ah-accent), var(--ah-accent)) top left / 10px 1px no-repeat, linear-gradient(var(--ah-accent), var(--ah-accent)) top left / 1px 10px no-repeat,
    linear-gradient(var(--ah-accent), var(--ah-accent)) bottom right / 10px 1px no-repeat, linear-gradient(var(--ah-accent), var(--ah-accent)) bottom right / 1px 10px no-repeat; }
.ah-bp-title { color: var(--ah-accent-hi); letter-spacing: .06em; }
.ah-bp-opt { border-radius: 1px; }
.ah-bp-opt.sel { background: linear-gradient(180deg, rgba(var(--ah-accent-rgb), 0.16), rgba(var(--ah-accent-rgb), 0.04)); box-shadow: inset 0 -2px var(--ah-accent), 0 0 10px rgba(var(--ah-accent-rgb), 0.2); }
.ah-sb { border-left-color: rgba(var(--ah-accent-rgb), 0.4);
  background: radial-gradient(100% 35% at 100% 0%, rgba(var(--ah-accent-rgb), 0.12), transparent 70%), rgba(var(--ah-bg-rgb), min(1, calc(var(--ah-panel-alpha) + 0.22)));
  box-shadow: -10px 0 30px rgba(0,0,0,.5), -1px 0 12px rgba(var(--ah-accent-rgb), 0.15); }
.ah-sb-tab { font-family: "Beaufort for LOL", var(--font-display, serif); letter-spacing: .08em; }
.ah-sb-tab.on { color: var(--ah-accent-hi); background: linear-gradient(0deg, rgba(var(--ah-accent-rgb), 0.14), transparent); }
.ah-sb-edge { background: linear-gradient(270deg, rgba(var(--ah-accent-rgb), 0.18), rgba(var(--ah-bg-rgb), 0.95)); color: var(--ah-accent-hi);
  box-shadow: 0 0 14px rgba(var(--ah-accent-rgb), 0.25); font-family: "Beaufort for LOL", var(--font-display, serif); }
.ah-sb-rest { border: 1px dashed rgba(var(--ah-accent-rgb), 0.25); padding: 2px 8px 6px; display: flex; flex-direction: column; gap: 6px; }
.ah-sb-rest > summary { cursor: pointer; list-style: none; padding: 6px 0 2px; }
.ah-sb-rest > summary::-webkit-details-marker { display: none; }
.ah-sb-rest > summary::before { content: '▸'; display: inline-block; width: 12px; color: var(--ah-accent); transition: transform .15s; }
.ah-sb-rest[open] > summary::before { transform: rotate(90deg); }
.ah-sb-hint { font-size: 10.5px; margin: -2px 0 4px; font-style: italic; }
.ah-sb-check { border-left: 3px solid #a09b8c; background: linear-gradient(90deg, rgba(160, 155, 140, 0.08), transparent 70%); }
.ah-sb-check.pos { border-left-color: #0acbe6; background: linear-gradient(90deg, rgba(10, 203, 230, 0.12), transparent 70%); }
.ah-sb-check.neg { border-left-color: #e84057; background: linear-gradient(90deg, rgba(232, 64, 87, 0.16), transparent 70%); }
.ah-sb-check .ah-sb-cicon { width: 26px; height: 26px; }
.ah-sb-checkrow { display: grid; grid-template-columns: 22px 1fr auto; align-items: center; gap: 6px; padding: 4px 0; font-size: 12px; }
.ah-sb-checkrow img { width: 22px; height: 22px; }
.ah-sb-vcol { display: flex; flex-direction: column; align-items: flex-end; line-height: 1.25; }
.ah-sb-vcol .ah-sb-dim { font-size: 10.5px; }
.ah-sb-verdict { font-weight: 700; font-size: 11.5px; white-space: nowrap; }
.ah-sb-verdict.pos { color: #0acbe6; }
.ah-sb-verdict.neg { color: #e84057; }
.ah-sb-verdict.even { color: #cdbe91; }
.ah-sb-alt { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; margin-top: 6px; padding-top: 6px; border-top: 1px solid rgba(255, 255, 255, 0.06); }
.ah-sb-alt .ah-sb-chip { cursor: pointer; border: 0; font: inherit; font-size: 11px; }
.ah-sb-score.strong { color: #0acbe6; } .ah-sb-score.good { color: #7fd6e5; } .ah-sb-score.fine { color: #cdbe91; } .ah-sb-score.risky { color: #e84057; }
.ah-sb-pool { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; padding: 2px 0 4px; }
.ah-sb-poolchip img { width: 20px; height: 20px; display: block; opacity: 0.85; border: 1px solid transparent; }
.ah-sb-poolchip.on img { opacity: 1; border-color: var(--ah-accent); box-shadow: 0 0 6px rgba(var(--ah-accent-rgb), 0.6); }
.ah-sb-chip.even { color: #cdbe91; }
.ah-sb-bridge { flex: 0 0 auto; align-self: center; width: 8px; height: 8px; margin: 0 6px; border-radius: 50%; }
.ah-sb-bridge.on { background: #0acf83; box-shadow: 0 0 6px rgba(10, 207, 131, 0.6); }
.ah-sb-bridge.off { background: #e84057; box-shadow: 0 0 6px rgba(232, 64, 87, 0.6); }
.ah-sb-vsrow { display: flex; align-items: center; gap: 8px; margin: 2px 0 6px; }
.ah-sb-dim.warn { color: #e8b339; }
.ah-sb-comp { margin-top: 6px; padding-top: 6px; border-top: 1px solid rgba(255, 255, 255, 0.06); font-size: 11.5px; display: flex; flex-direction: column; gap: 3px; }
.ah-sb-comp .pos { color: #0acbe6; } .ah-sb-comp .warn { color: #e8b339; }
`;
