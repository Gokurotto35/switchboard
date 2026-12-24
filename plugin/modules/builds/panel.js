/**
 * Builds & Meta: the champ-select panel. A compact strip (champion, results, one pill per
 * option) that sits above the bottom-right buttons by default, can be dragged anywhere,
 * and remembers where it was left (double-click the title to put it back).
 * Pure DOM; everything it shows comes from controller.status().
 */
import { optionLabel } from './controller.js';

const ROLE = { top: 'Top', jungle: 'Jungle', mid: 'Middle', adc: 'Bottom', support: 'Support', none: 'ARAM' };
const STEP = { runes: 'R', spells: 'S', items: 'I' };
const STEP_NAME = { runes: 'Runes', spells: 'Spells', items: 'Items' };

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function icon(src, cls, title) {
  if (!src) return null;
  const img = el('img', cls);
  img.src = src;
  img.alt = '';
  if (title) img.title = title;
  img.addEventListener('error', () => img.remove());
  return img;
}

/**
 * @param controller  createBuildsController(...) result
 * @param opts.t            i18n
 * @param opts.icons        { perk(id) → url|null, spell(id) → url|null }
 * @param opts.championName (id) → string
 * @param opts.position     { get() → {left, top}|null, set({left, top}|null) } — remembered spot
 * @returns unmount function
 */
export function mountPanel(controller, { t = (s) => s, icons = {}, championName = (id) => `#${id}`, position = { get: () => null, set: () => {} } } = {}) {
  const root = el('div', 'ah-bp');
  root.hidden = true;
  root.addEventListener('mousedown', (e) => e.stopPropagation());
  document.body.appendChild(root);

  let armed = null; // "championId|position" the Save button is armed for
  let armTimer = null;
  const disarm = () => { armed = null; clearTimeout(armTimer); };

  // ---------- where it sits ----------
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  function place() {
    const p = position.get();
    if (p && Number.isFinite(p.left) && Number.isFinite(p.top)) {
      const w = root.offsetWidth || 360;
      const h = root.offsetHeight || 70;
      root.style.left = `${clamp(p.left, 0, window.innerWidth - w)}px`;
      root.style.top = `${clamp(p.top, 0, window.innerHeight - h)}px`;
      root.style.right = 'auto';
      root.style.bottom = 'auto';
    } else {
      root.style.left = root.style.top = '';
      root.style.right = root.style.bottom = '';
    }
  }

  let drag = null;
  const onMove = (e) => {
    if (!drag) return;
    const left = drag.left + e.clientX - drag.x;
    const top = drag.top + e.clientY - drag.y;
    root.style.left = `${clamp(left, 0, window.innerWidth - root.offsetWidth)}px`;
    root.style.top = `${clamp(top, 0, window.innerHeight - root.offsetHeight)}px`;
    root.style.right = 'auto';
    root.style.bottom = 'auto';
  };
  const onUp = () => {
    if (!drag) return;
    drag = null;
    root.classList.remove('dragging');
    position.set({ left: parseFloat(root.style.left), top: parseFloat(root.style.top) });
  };
  window.addEventListener('mousemove', onMove, true);
  window.addEventListener('mouseup', onUp, true);

  function startDrag(e) {
    if (e.button !== 0) return;
    const r = root.getBoundingClientRect();
    drag = { x: e.clientX, y: e.clientY, left: r.left, top: r.top };
    root.classList.add('dragging');
    e.preventDefault();
  }

  // The client can take our element out of the page after load (and leave a copy behind),
  // so every render puts the live one back and drops any copy.
  function attach() {
    for (const other of document.querySelectorAll('.ah-bp')) if (other !== root) other.remove();
    if (!root.isConnected) document.body.appendChild(root);
  }

  function render(st) {
    attach();
    root.textContent = '';
    if (!st.target) { root.hidden = true; disarm(); return; }
    root.hidden = false;

    // ----- top line: grip + champion · lane, tags, results, save -----
    const head = el('div', 'ah-bp-head');
    head.title = t('Drag to move · double-click to put it back');
    head.addEventListener('mousedown', startDrag);
    head.addEventListener('dblclick', () => { position.set(null); place(); });
    head.appendChild(el('span', 'ah-bp-grip', '⋮⋮'));
    const role = st.position ? ROLE[st.position] || st.position : '';
    head.appendChild(el('span', 'ah-bp-title', `${championName(st.target.championId)}${role ? ` · ${t(role)}` : ''}`));
    if (st.source) {
      const src = el('span', 'ah-bp-tag', st.source === 'Lolalytics' ? 'LoLA' : st.source);
      src.title = st.source === 'Lolalytics' ? t('Data: Lolalytics (through the bridge)') : t('Data: op.gg (the Lolalytics bridge is not running)');
      head.appendChild(src);
    }
    if (st.stale) head.appendChild(el('span', 'ah-bp-tag warn', t('old data')));
    if (st.manual) {
      const tag = el('span', 'ah-bp-tag', t('auto paused'));
      tag.title = t('You changed it by hand, so auto-apply stops for this champion. Click an option to apply it.');
      head.appendChild(tag);
    }
    if (st.results) {
      const res = el('span', 'ah-bp-res');
      for (const [k, r] of Object.entries(st.results)) {
        const part = el('span', r.ok ? 'ok' : 'bad', `${r.ok ? '✓' : '✗'}${STEP[k] || k}`);
        part.title = r.ok ? t(STEP_NAME[k] || k) : `${t(STEP_NAME[k] || k)}: ${r.detail}`;
        res.appendChild(part);
      }
      head.appendChild(res);
    }

    if (st.position && !st.loading) {
      const hasMine = st.options.some((o) => o.id === 'mine');
      const key = `${st.target.championId}|${st.position}`;
      if (armed && (armed !== key || !hasMine)) disarm();
      const save = el('button', `ah-bp-icon${armed ? ' armed' : ''}`, armed ? t('Replace?') : '★');
      save.type = 'button';
      save.title = armed ? t('Press again to replace My page') : t('Save current runes and spells as My page');
      save.addEventListener('mousedown', (e) => e.stopPropagation());
      save.addEventListener('click', async () => {
        if (hasMine && !armed) {
          armed = key;
          armTimer = setTimeout(() => { armed = null; render(controller.status()); }, 4000);
          render(controller.status());
          return;
        }
        disarm();
        await controller.saveMyPage();
      });
      head.appendChild(save);
      if (hasMine) {
        const rm = el('button', 'ah-bp-icon', '✕');
        rm.type = 'button';
        rm.title = t('Remove My page');
        rm.addEventListener('mousedown', (e) => e.stopPropagation());
        rm.addEventListener('click', () => { disarm(); controller.removeMyPage(); });
        head.appendChild(rm);
      }
    }
    root.appendChild(head);

    // ----- lane opponent: guessed, or picked by hand from the enemy team -----
    if (st.queue === 'ranked' && st.enemies && st.enemies.length) {
      const row = el('div', 'ah-bp-vs');
      row.appendChild(el('span', 'ah-bp-vslabel', t('vs')));
      const opp = st.opponent && st.opponent.championId;
      for (const id of st.enemies) {
        const b = el('button', `ah-bp-enemy${id === opp ? ' on' : ''}`);
        b.type = 'button';
        b.title = `${championName(id)}${id === opp ? (st.opponent.guessed ? ` · ${t('guessed lane opponent')}` : ` · ${t('your choice')}`) : ''}`;
        b.addEventListener('mousedown', (e) => e.stopPropagation());
        const img = icon(`/lol-game-data/assets/v1/champion-icons/${id}.png`);
        if (img) b.appendChild(img); else b.textContent = championName(id).slice(0, 3);
        b.addEventListener('click', () => controller.setOpponent(id));
        row.appendChild(b);
      }
      if (st.opponent && !st.opponent.guessed) {
        const auto = el('button', 'ah-bp-icon', t('auto'));
        auto.type = 'button';
        auto.title = t('Guess the lane opponent again');
        auto.addEventListener('mousedown', (e) => e.stopPropagation());
        auto.addEventListener('click', () => controller.setOpponent(null));
        row.appendChild(auto);
      }
      root.appendChild(row);
    }

    // ----- option pills -----
    const body = el('div', 'ah-bp-body');
    if (st.loading) body.appendChild(el('div', 'ah-bp-msg', t('Loading op.gg…')));
    if (st.error) body.appendChild(el('div', 'ah-bp-msg err', st.error));
    for (const o of st.options) {
      const b = el('button', `ah-bp-opt${o.id === st.selectedId ? ' sel' : ''}${o.small ? ' small' : ''}`);
      b.type = 'button';
      const label = o.id === 'vs' ? `vs ${championName(o.vsChampionId)}` : t(optionLabel(o.id));
      b.title = o.winRate != null ? `${label} · ${o.winRate}% · ${o.games.toLocaleString()} ${t('games')}${o.small ? ` · ${t('small sample, not applied automatically')}` : ''}` : label;
      const key = icon(icons.perk && icons.perk(o.runes.perkIds[0]), 'ah-bp-key');
      if (key) b.appendChild(key);
      const txt = el('span', 'ah-bp-txt');
      txt.appendChild(el('span', 'ah-bp-label', label));
      if (o.winRate != null) txt.appendChild(el('span', 'ah-bp-stat', `${o.winRate}% · ${o.games >= 1000 ? `${(o.games / 1000).toFixed(1)}k` : o.games}`));
      b.appendChild(txt);
      for (const id of o.spells || []) {
        const s = icon(icons.spell && icons.spell(id), 'ah-bp-spell');
        if (s) b.appendChild(s);
      }
      b.addEventListener('click', () => controller.selectOption(o.id));
      body.appendChild(b);
    }
    root.appendChild(body);
    place();
  }

  const onResize = () => { if (!root.hidden) place(); };
  window.addEventListener('resize', onResize);
  const off = controller.subscribe(render);
  render(controller.status());

  return () => {
    off();
    disarm();
    window.removeEventListener('mousemove', onMove, true);
    window.removeEventListener('mouseup', onUp, true);
    window.removeEventListener('resize', onResize);
    root.remove();
  };
}
