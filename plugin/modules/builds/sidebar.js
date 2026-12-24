/**
 * Builds & Meta: the sidebar. Champion tab (builds, rates, counters) and Meta tab
 * (lane tier list with favourites). Ctrl+Shift+M or the edge tab opens it.
 */
import { buildOptions, metaRows, opponents, strongWeak } from './logic.js';
import { opggSlug, opggPosition } from './opgg.js';
import { optionLabel } from './controller.js';
import { scoreLabel } from './draft.js';
import { BRIDGE } from './lolalytics.js';

const LANES = [
  { id: 'top', label: 'Top' }, { id: 'jungle', label: 'Jungle' }, { id: 'middle', label: 'Middle' },
  { id: 'bottom', label: 'Bottom' }, { id: 'utility', label: 'Support' },
];
const FROM_OPGG_POS = { top: 'top', jungle: 'jungle', mid: 'middle', adc: 'bottom', support: 'utility' };

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function img(src, cls, title) {
  const i = el('img', cls);
  if (src) i.src = src;
  i.alt = '';
  if (title) i.title = title;
  i.addEventListener('error', () => { i.style.visibility = 'hidden'; });
  return i;
}
const pct = (v) => (v == null ? '–' : `${v.toFixed(1)}%`);

/**
 * @param opts.controller  champ-select controller
 * @param opts.opgg        op.gg client (tier list)
 * @param opts.source      build source (Lolalytics, else op.gg); defaults to op.gg alone
 * @param opts.settings    () → settings
 * @param opts.assets      { champions: Map, perks: Map, spells: Map, items: Map id → {name, icon}, boots: Set }
 * @param opts.favorites   createFavorites(...) result
 * @param opts.toast       (msg, ok)
 * @returns unmount function
 */
export function mountSidebar({ controller, opgg, source = null, draft = null, settings, setSetting = () => {}, assets, favorites, toast = () => {}, t = (s) => s }) {
  const builds = source || {
    overall: async (a) => ({ ...(await opgg.champion(a)), source: 'op.gg' }),
    matchup: async (a) => ({ ...(await opgg.champion({ ...a, target: a.vsSlug })), source: 'op.gg' }),
  };
  const state = { open: false, tab: 'meta', lane: 'jungle', query: '', metaChamp: null, rows: [], tierError: null, champ: null, champKey: null, champError: null };

  const edge = el('button', 'ah-sb-edge', 'BUILDS');
  edge.type = 'button';
  edge.title = 'Ctrl+Shift+M';
  edge.hidden = true;
  const root = el('div', 'ah-sb');
  root.hidden = true;
  root.addEventListener('mousedown', (e) => e.stopPropagation());
  document.body.appendChild(edge);
  document.body.appendChild(root);

  const championName = (id) => (assets.champions.get(id) || {}).name || `#${id}`;
  const champIcon = (id) => `/lol-game-data/assets/v1/champion-icons/${id}.png`;

  // Is the Lolalytics bridge up? Checked when the sidebar opens, at most once a minute.
  let bridgeAt = 0;
  function checkBridge() {
    if (Date.now() - bridgeAt < 60000) return;
    bridgeAt = Date.now();
    fetch(`${BRIDGE}/health`).then((r) => r.json()).then((j) => { state.bridge = Boolean(j && j.ok); })
      .catch(() => { state.bridge = false; }).then(render);
  }

  function setOpen(open) {
    state.open = open;
    if (open) {
      edge.classList.remove('dot');
      if (draft) seenDraft = draft.status().version;
      if (draft && draft.status().myLane && !draft.status().locked && !state.metaChamp) state.tab = 'draft';
      const picking = draft && draft.status().myLane && !draft.status().locked;
      if (controller.status().target && !state.metaChamp && !picking) state.tab = 'champion';
      refreshMeta();
      checkBridge();
      favorites.load().then(render);
    }
    render();
  }
  edge.addEventListener('click', () => setOpen(!state.open));

  const onKey = (e) => {
    if (e.ctrlKey && e.shiftKey && !e.altKey && e.code === 'KeyM') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(!state.open);
    }
  };
  window.addEventListener('keydown', onKey, true);

  async function refreshMeta() {
    try {
      const { data, source: from } = source && source.tierList
        ? await source.tierList({ tier: settings().tier })
        : { ...(await opgg.tierList({ tier: settings().tier })), source: 'op.gg' };
      state.rows = data;
      state.metaSource = from;
      state.tierError = null;
    } catch (e) {
      state.tierError = (e && e.message) || String(e);
    }
    render();
  }

  // Which champion the Champion tab shows, and where its data comes from.
  function champTarget() {
    const st = controller.status();
    if (state.metaChamp) return { ...state.metaChamp, live: Boolean(st.target && st.target.championId === state.metaChamp.championId && st.options.length) };
    if (st.target) return { championId: st.target.championId, lane: FROM_OPGG_POS[st.position] || null, live: st.options.length > 0 };
    return null;
  }

  async function loadChamp(target) {
    const position = target.lane ? opggPosition(target.lane) : 'none';
    const vs = state.vsChamp || null;
    const key = `${target.championId}|${position}|${settings().tier}|${vs || ''}`;
    if (state.champKey === key) return;
    state.champKey = key;
    state.champ = null;
    state.champError = null;
    render();
    try {
      const alias = (assets.champions.get(target.championId) || {}).alias || String(target.championId);
      const queue = position === 'none' ? 'aram' : 'ranked';
      const vsAlias = vs ? ((assets.champions.get(vs) || {}).alias || String(vs)) : null;
      const { data, source: from } = vs
        ? await builds.matchup({ queue, slug: opggSlug(alias), position, tier: settings().tier, vsSlug: opggSlug(vsAlias), vsPosition: position })
        : await builds.overall({ queue, slug: opggSlug(alias), position, tier: settings().tier });
      state.champSource = from || null;
      if (state.champKey !== key) return;
      state.champ = data;
    } catch (e) {
      if (state.champKey !== key) return;
      state.champError = (e && e.message) || String(e);
    }
    render();
  }

  // ---------- rendering ----------
  // Same as the panel: put our elements back if the client took them out of the page.
  function attach() {
    for (const [el, cls] of [[edge, '.ah-sb-edge'], [root, '.ah-sb']]) {
      for (const other of document.querySelectorAll(cls)) if (other !== el) other.remove();
      if (!el.isConnected) document.body.appendChild(el);
    }
  }

  function render() {
    attach();
    const inChampSelect = Boolean(controller.status().target) || Boolean(draft && draft.status().myLane);
    document.body.classList.toggle('ah-sb-open', state.open);
    edge.hidden = !inChampSelect || state.open; // the sidebar has its own × while open
    root.hidden = !state.open;
    root.textContent = ''; // closed: keep nothing of it in the page
    if (!state.open) return;

    const tabs = el('div', 'ah-sb-tabs');
    for (const [id, label] of [['draft', 'Draft'], ['champion', 'Champion'], ['meta', 'Meta']].filter(([id]) => id !== 'draft' || draft)) {
      const b = el('button', `ah-sb-tab${state.tab === id ? ' on' : ''}`, t(label));
      b.type = 'button';
      b.addEventListener('click', () => { state.tab = id; render(); });
      tabs.appendChild(b);
    }
    if (state.bridge !== undefined) {
      const dot = el('span', `ah-sb-bridge ${state.bridge ? 'on' : 'off'}`);
      dot.title = state.bridge ? t('Lolalytics bridge running: full builds and matchups')
        : t('Lolalytics bridge not running: builds come from op.gg. Run bridge\\install-bridge.cmd once.');
      tabs.appendChild(dot);
    }
    const close = el('button', 'ah-sb-tab ah-sb-x', '×');
    close.type = 'button';
    close.addEventListener('click', () => setOpen(false));
    tabs.appendChild(close);
    root.appendChild(tabs);

    const body = el('div', 'ah-sb-body');
    if (state.tab === 'meta') renderMeta(body); else if (state.tab === 'draft' && draft) renderDraft(body); else renderChampion(body);
    root.appendChild(body);
  }

  let searchTimer = null;
  function renderMeta(body) {
    const lanes = el('div', 'ah-sb-lanes');
    for (const l of LANES) {
      const b = el('button', `ah-sb-lane${state.lane === l.id ? ' on' : ''}`, t(l.label));
      b.type = 'button';
      b.addEventListener('click', () => { state.lane = l.id; render(); });
      lanes.appendChild(b);
    }
    body.appendChild(lanes);

    const search = el('input', 'ah-sb-search');
    search.placeholder = t('Search champion');
    search.value = state.query;
    search.addEventListener('keydown', (e) => e.stopPropagation());
    search.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.query = search.value;
        const pos = search.selectionStart;
        render();
        const again = root.querySelector('.ah-sb-search');
        if (again) { again.focus(); again.setSelectionRange(pos, pos); }
      }, 80);
    });
    body.appendChild(search);

    if (state.tierError) body.appendChild(el('div', 'ah-sb-msg err', state.tierError));
    if (!state.rows.length && !state.tierError) { body.appendChild(el('div', 'ah-sb-msg', t('Loading the tier list…'))); return; }
    if (state.metaSource) body.appendChild(el('div', 'ah-sb-dim', `${t('Data')}: ${state.metaSource} · ${t('your rank range')}`));

    const table = el('div', 'ah-sb-table');
    const head = el('div', 'ah-sb-tr ah-sb-th');
    for (const h of ['', '#', '', t('Champion'), 'WR', 'PR', 'BR']) head.appendChild(el('span', null, h));
    table.appendChild(head);
    for (const r of metaRows(state.rows, state.lane, state.query, new Map([...assets.champions].map(([id, c]) => [id, c.name])))) {
      const tr = el('div', 'ah-sb-tr');
      const star = el('button', `ah-sb-star${favorites.has(r.championId, state.lane) ? ' on' : ''}`, '★');
      star.type = 'button';
      star.title = t('Favourite in champ select');
      star.addEventListener('click', async (e) => {
        e.stopPropagation();
        const res = await favorites.toggle(r.championId, state.lane);
        if (res.queued) toast(t('Saved here; the client takes it next time you are in champ select'), true);
        render();
      });
      tr.appendChild(star);
      tr.appendChild(el('span', 'ah-sb-rank', String(r.rank)));
      tr.appendChild(el('span', `ah-sb-letter l-${r.letter.replace('+', 'p')}`, r.letter));
      const nm = el('span', 'ah-sb-champ');
      nm.appendChild(img(champIcon(r.championId)));
      nm.appendChild(el('span', null, r.name));
      tr.appendChild(nm);
      tr.appendChild(el('span', null, pct(r.winRate)));
      tr.appendChild(el('span', null, pct(r.pickRate)));
      tr.appendChild(el('span', null, pct(r.banRate)));
      tr.addEventListener('click', () => {
        state.metaChamp = { championId: r.championId, lane: state.lane };
        state.tab = 'champion';
        render();
      });
      table.appendChild(tr);
    }
    body.appendChild(table);
  }

  function renderChampion(body) {
    const target = champTarget();
    if (!target) { body.appendChild(el('div', 'ah-sb-msg', t('Pick a champion in Meta, or enter champ select.'))); return; }

    const st = controller.status();
    const head = el('div', 'ah-sb-chead');
    head.appendChild(img(champIcon(target.championId), 'ah-sb-cicon'));
    const lane = LANES.find((l) => l.id === target.lane);
    head.appendChild(el('span', 'ah-sb-dim', t('Viewing')));
    head.appendChild(el('span', 'ah-sb-cname', `${championName(target.championId)}${lane ? ` · ${t(lane.label)}` : ''}`));
    if (state.metaChamp && st.target) {
      const back = el('button', 'ah-sb-mini', t('Back to my pick'));
      back.type = 'button';
      back.addEventListener('click', () => { state.metaChamp = null; state.champKey = null; render(); });
      head.appendChild(back);
    }
    body.appendChild(head);

    // Matchup build against any champion, not only your lane opponent.
    const vsRow = el('div', 'ah-sb-vsrow');
    vsRow.appendChild(el('span', 'ah-sb-dim', t('Build against')));
    const vsSel = el('select', 'ah-sb-lanesel');
    const all = el('option', null, t('Everyone (overall)'));
    all.value = '';
    vsSel.appendChild(all);
    for (const [id, name] of opponents(assets.champions, target.championId)) {
      const o = el('option', null, name);
      o.value = String(id);
      if (state.vsChamp === id) o.selected = true;
      vsSel.appendChild(o);
    }
    vsSel.addEventListener('keydown', (ev) => ev.stopPropagation());
    vsSel.addEventListener('change', () => { state.vsChamp = Number(vsSel.value) || null; state.champKey = null; render(); });
    vsRow.appendChild(vsSel);
    body.appendChild(vsRow);
    const viewingVs = Boolean(state.vsChamp);

    loadChamp(target);
    if (state.champError) { body.appendChild(el('div', 'ah-sb-msg err', state.champError)); return; }
    if (!state.champ) { body.appendChild(el('div', 'ah-sb-msg', t('Loading…'))); return; }
    const champ = state.champ;

    const sum = champ.summary || {};
    const stats = el('div', 'ah-sb-stats');
    for (const [k, v] of [['Win', sum.winRate], ['Pick', sum.pickRate], ['Ban', sum.banRate]]) {
      const s = el('div', 'ah-sb-stat');
      s.appendChild(el('b', null, pct(v)));
      s.appendChild(el('span', null, t(k)));
      stats.appendChild(s);
    }
    body.appendChild(stats);
    if (state.champSource) body.appendChild(el('div', 'ah-sb-dim', `${t('Data')}: ${state.champSource}`));

    const live = target.live && !viewingVs; // a matchup you are only looking at is not applied
    if (viewingVs) {
      const games = (champ.summary && champ.summary.games) || 0;
      body.appendChild(el('div', `ah-sb-dim${games && games < 300 ? ' warn' : ''}`, `${t('Matchup build against')} ${championName(state.vsChamp)}${games ? ` · ${games.toLocaleString()} ${t('games')}` : ''}${games && games < 300 ? ` · ${t('small sample')}` : ''}`));
    }
    const options = live ? st.options : buildOptions(champ, null, assets.boots);
    for (const o of options) body.appendChild(optionCard(o, live, o.id === st.selectedId && live));

    const { strong, weak } = strongWeak(champ.counters, 5);
    if (strong.length || weak.length) {
      const c = el('div', 'ah-sb-counters');
      const who = championName(target.championId);
      body.appendChild(el('div', 'ah-sb-dim ah-sb-hint', `${t('Numbers are')} ${who}${t("'s win rate against each champion.")}`));
      for (const [title, list] of [[`${who} ${t('beats')}`, strong], [`${who} ${t('loses to')}`, weak]]) {
        const col = el('div', 'ah-sb-ccol');
        col.appendChild(el('div', 'ah-sb-sub', title));
        for (const r of list) {
          const row = el('div', 'ah-sb-crow');
          row.title = `${who} ${t('wins')} ${pct(r.vsWr)} ${t('against')} ${championName(r.championId)} · ${r.games.toLocaleString()} ${t('games')}`;
          row.appendChild(img(champIcon(r.championId)));
          row.appendChild(el('span', null, championName(r.championId)));
          row.appendChild(el('span', `ah-sb-dim ${r.vsWr >= 50 ? 'pos' : 'neg'}`, pct(r.vsWr)));
          col.appendChild(row);
        }
        c.appendChild(col);
      }
      body.appendChild(c);
    }
  }

  function optionCard(o, live, selected) {
    const card = el('div', `ah-sb-card${selected ? ' sel' : ''}`);
    const top = el('div', 'ah-sb-ctop');
    top.appendChild(el('span', 'ah-sb-olabel', o.id === 'vs' ? `vs ${championName(o.vsChampionId)}${o.small ? ` (${t('small sample')})` : ''}` : t(optionLabel(o.id))));
    if (o.winRate != null) top.appendChild(el('span', 'ah-sb-dim', `${o.winRate}% · ${o.games.toLocaleString()}`));
    if (live) {
      const apply = el('button', 'ah-sb-mini', selected ? t('Applied') : t('Apply'));
      apply.type = 'button';
      apply.addEventListener('click', () => controller.selectOption(o.id));
      top.appendChild(apply);
    }
    card.appendChild(top);

    const runes = el('div', 'ah-sb-icons');
    o.runes.perkIds.forEach((id, i) => runes.appendChild(img(assets.perks.get(id), i === 0 ? 'key' : null)));
    card.appendChild(runes);

    const line = el('div', 'ah-sb-icons');
    for (const id of o.spells || []) line.appendChild(img(assets.spells.get(id)));
    if (o.skillOrder && o.skillOrder.length) line.appendChild(el('span', 'ah-sb-skill', o.skillOrder.join(' › ')));
    card.appendChild(line);

    const items = el('div', 'ah-sb-icons');
    const item = (id) => (assets.items && assets.items.get(id)) || {};
    const group = (ids, cls) => ids.forEach((id) => items.appendChild(img(item(id).icon, cls, item(id).name || String(id))));
    group(o.items.starters, 'st');
    if (o.items.core.length) items.appendChild(el('span', 'ah-sb-dim', '›'));
    group(o.items.core, null);
    card.appendChild(items);
    return card;
  }

  // ---------- Draft tab ----------
  const LCU_LANE = { top: 'top', jungle: 'jungle', middle: 'middle', bottom: 'bottom', support: 'utility' };
  const LANE_LABEL = { top: 'Top', jungle: 'Jungle', middle: 'Middle', bottom: 'Bottom', support: 'Support' };
  const signed = (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}%`;
  const pts = (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`;

  function champRow(r, lane, extra, tip = '') {
    const row = el('div', 'ah-sb-crow ah-sb-click');
    row.appendChild(img(champIcon(r.championId)));
    row.appendChild(el('span', null, championName(r.championId)));
    if (extra) row.appendChild(extra);
    row.title = `${tip ? tip + ' · ' : ''}${t('click to open in the Champion tab')}`;
    row.addEventListener('click', () => {
      state.metaChamp = { championId: r.championId, lane: LCU_LANE[lane] || null };
      state.champKey = null;
      state.tab = 'champion';
      render();
    });
    return row;
  }

  function lists(title, sub, lane, fmt, extra = null, hint = '', tip = null) {
    const box = el('div', 'ah-sb-dbox');
    const head = el('div', 'ah-sb-dhead');
    head.appendChild(el('div', 'ah-sb-sub', title));
    if (extra) head.appendChild(extra);
    box.appendChild(head);
    if (hint) box.appendChild(el('div', 'ah-sb-dim ah-sb-hint', hint));
    const cols = el('div', 'ah-sb-counters');
    for (const [label, list] of sub) {
      const col = el('div', 'ah-sb-ccol');
      col.appendChild(el('div', 'ah-sb-dim', label));
      if (!list.length) col.appendChild(el('div', 'ah-sb-dim', t('Nothing stands out')));
      for (const r of list) col.appendChild(champRow(r, lane, el('span', `ah-sb-dim ${r.edge >= 0 ? 'pos' : 'neg'}`, fmt(r)), tip ? tip(r) : ''));
      cols.appendChild(col);
    }
    box.appendChild(cols);
    return box;
  }

  const COMP_TEXT = {
    allPhysical: 'almost all physical damage (easy to itemise armour against)',
    allMagic: 'almost all magic damage (easy to itemise magic resist against)',
    noFrontline: 'no frontline (nobody built to take damage)',
    lowCc: 'little crowd control',
  };
  const SCORE_WORDS = { strong: 'Strong pick', good: 'Good pick', fine: 'Fine pick', risky: 'Risky pick' };

  const VERDICT = {
    good: ['pos', 'Good matchup'], bad: ['neg', 'Bad matchup'], even: ['even', 'Even matchup'],
    few: ['even', 'Too few games to tell'], none: ['even', 'No data for this matchup'],
  };

  /** Your hovered or picked champion against your lane, said in plain words, before you lock in. */
  function pickCheckCard(d) {
    const me = championName(d.myChampionId);
    const checks = d.pickCheck || [];
    const worst = checks.some((c) => c.verdict === 'bad') ? 'bad' : (checks.some((c) => c.verdict === 'good') ? 'good' : 'even');
    const box = el('div', `ah-sb-dbox ah-sb-check ${VERDICT[worst][0]}`);
    const head = el('div', 'ah-sb-dhead');
    head.appendChild(img(champIcon(d.myChampionId), 'ah-sb-cicon'));
    head.appendChild(el('div', 'ah-sb-sub', `${d.locked ? t('Your pick') : t('You are showing')}: ${me}`));
    const inPool = favorites.list(LCU_LANE[d.myLane] || d.myLane);
    if (inPool.length && !inPool.includes(d.myChampionId)) head.appendChild(el('span', 'ah-sb-chip even', t('outside your pool')));
    box.appendChild(head);
    if (!checks.length) {
      box.appendChild(el('div', 'ah-sb-dim', d.loading ? t('Checking…') : t('Your lane opponent is not picked yet.')));
    }
    for (const c of checks) {
      const foe = championName(c.championId);
      const row = el('div', 'ah-sb-checkrow');
      row.appendChild(img(champIcon(c.championId)));
      row.appendChild(el('span', null, `${me} ${t('vs')} ${foe}${c.opponent ? ` (${t('your lane opponent')})` : ''}`));
      const [cls, label] = VERDICT[c.verdict];
      const right = el('span', 'ah-sb-vcol');
      right.appendChild(el('span', `ah-sb-verdict ${cls}`, t(label)));
      if (c.winRate !== undefined) {
        right.appendChild(el('span', 'ah-sb-dim', `${t('you win')} ${c.winRate.toFixed(1)}% · ${t('normal')} ${(c.winRate - c.edge).toFixed(1)}%`));
        right.title = `${t('Champions in your lane usually win')} ${(c.winRate - c.edge).toFixed(1)}% ${t('against')} ${foe}. ${c.games.toLocaleString()} ${t('games')}.`;
      }
      row.appendChild(right);
      box.appendChild(row);
    }
    const comp = d.comp || { warnings: [], fixes: [] };
    if (comp.fixes.length || comp.warnings.length) {
      const cbox = el('div', 'ah-sb-comp');
      for (const f of comp.fixes) cbox.appendChild(el('div', 'pos', `✓ ${me} ${t('fixes')}: ${t(COMP_TEXT[f])}`));
      for (const w of comp.warnings) cbox.appendChild(el('div', 'warn', `⚠ ${t('Your team')}: ${t(COMP_TEXT[w])}`));
      box.appendChild(cbox);
    }
    const badVs = checks.filter((c) => c.verdict === 'bad');
    const better = (d.suggestions || []).filter((s) => s.championId !== d.myChampionId).slice(0, 3);
    if (badVs.length && !d.locked && better.length) {
      const alt = el('div', 'ah-sb-alt');
      alt.appendChild(el('span', 'ah-sb-dim', `${t('Better picks here')}:`));
      for (const b of better) {
        const chip = el('button', 'ah-sb-chip pos ah-sb-click', championName(b.championId));
        chip.type = 'button';
        chip.title = `${t('Top suggested pick for this draft')} (${signed(b.score)}) · ${t('click to open in the Champion tab')}`;
        chip.addEventListener('click', () => {
          state.metaChamp = { championId: b.championId, lane: LCU_LANE[d.myLane] || null };
          state.champKey = null;
          state.tab = 'champion';
          render();
        });
        alt.appendChild(chip);
      }
      box.appendChild(alt);
    }
    return box;
  }

  function renderDraft(body) {
    const d = draft.status();
    if (!d.myLane) { body.appendChild(el('div', 'ah-sb-msg', t('Shows counters and duos once champ select starts.'))); return; }
    const head = el('div', 'ah-sb-chead');
    head.appendChild(el('span', 'ah-sb-cname', `${t('Your lane')}: ${t(LANE_LABEL[d.myLane] || d.myLane)}`));
    const poolBtn = el('button', 'ah-sb-mini', settings().draftPool === 'favorites' ? t('Favourites only') : t('All my champions'));
    poolBtn.type = 'button';
    poolBtn.title = t('Suggest only from your starred champions, or from every champion you can pick');
    poolBtn.addEventListener('click', () => setSetting('draftPool', settings().draftPool === 'favorites' ? 'owned' : 'favorites'));
    head.appendChild(poolBtn);
    body.appendChild(head);
    const poolIds = favorites.list(LCU_LANE[d.myLane] || d.myLane);
    const pool = el('div', 'ah-sb-pool');
    pool.appendChild(el('span', 'ah-sb-dim', `${t('Your')} ${t(LANE_LABEL[d.myLane] || d.myLane)} ${t('pool')}:`));
    if (!poolIds.length) pool.appendChild(el('span', 'ah-sb-dim', t('none yet. Star champions in the Meta tab or the client to build it.')));
    for (const id of poolIds) {
      const chip = el('span', `ah-sb-poolchip${id === d.myChampionId ? ' on' : ''}`);
      chip.appendChild(img(champIcon(id)));
      chip.title = championName(id);
      pool.appendChild(chip);
    }
    body.appendChild(pool);
    if (d.loading) body.appendChild(el('div', 'ah-sb-msg', t('Loading Lolalytics…')));
    if (d.error) body.appendChild(el('div', 'ah-sb-msg err', d.error));
    if (d.myChampionId) body.appendChild(pickCheckCard(d));

    if (!d.banDone) {
      const box = el('div', 'ah-sb-dbox');
      if (!d.myChampionId) {
        box.appendChild(el('div', 'ah-sb-sub', t('Ban suggestions')));
        box.appendChild(el('div', 'ah-sb-dim', t('Show (hover) the champion you want to play to see which champions to ban.')));
      } else {
        box.appendChild(el('div', 'ah-sb-sub', `${t('Champions that beat')} ${championName(d.myChampionId)} · ${t('ban one')}`));
        box.appendChild(el('div', 'ah-sb-dim ah-sb-hint', `${t('Your win rate with')} ${championName(d.myChampionId)} ${t('against them, how far below your normal that is, and how often they show up.')}`));
        if (!d.bans.length && !d.loading) box.appendChild(el('div', 'ah-sb-dim', t('No strong counter with enough games.')));
        for (const b of d.bans) {
          const chip = el('span', 'ah-sb-chip neg', `${t('you win')} ${b.winRate.toFixed(1)}% (${pts(-b.edge)}) · ${t('in')} ${b.share.toFixed(1)}% ${t('of games')}`);
          chip.title = `${championName(b.championId)}: ${t('you win')} ${b.winRate.toFixed(1)}% · ${b.games.toLocaleString()} ${t('games')}`;
          box.appendChild(champRow(b, d.myLane, chip));
        }
      }
      body.appendChild(box);
    }

    if (!d.locked) {
      const box = el('div', 'ah-sb-dbox');
      box.appendChild(el('div', 'ah-sb-sub', t('Suggested picks')));
      if (!d.suggestions.length && !d.loading) box.appendChild(el('div', 'ah-sb-dim', d.enemies.length || d.allies.length ? t('No champion with enough games for these picks.') : t('Waiting for picks…')));
      for (const c of d.suggestions) {
        const reasons = el('span', 'ah-sb-reasons');
        for (const r of c.reasons.slice(0, 3)) {
          reasons.appendChild(el('span', `ah-sb-chip ${r.edge >= 0 ? 'pos' : 'neg'}`, `${signed(r.edge)} ${r.kind === 'vs' ? t('vs') : t('with')} ${championName(r.championId)}${r.weight > 1 ? ' ×2' : ''}`));
        }
        const label = scoreLabel(c.score);
        const score = el('b', `ah-sb-score ${label}`, t(SCORE_WORDS[label]));
        score.title = `${t('Total edge across this draft')}: ${signed(c.score)}`;
        const row = champRow(c, d.myLane, score);
        const wrap = el('div', 'ah-sb-sugg');
        wrap.appendChild(row);
        wrap.appendChild(reasons);
        box.appendChild(wrap);
      }
      body.appendChild(box);
    }

    const enemyBox = (e) => {
      // Lane picker: the guess is marked "auto"; choosing a lane corrects it for the draft and the matchup.
      const sel = el('select', 'ah-sb-lanesel');
      sel.title = e.guessed ? t('Guessed lane. Pick the right one if it is wrong.') : t('Lane set by you');
      const auto = el('option', null, e.guessed ? `${t('Auto')}: ${t(LANE_LABEL[e.lane] || '?')}` : t('Auto (guess)'));
      auto.value = '';
      sel.appendChild(auto);
      for (const l of ['top', 'jungle', 'middle', 'bottom', 'support']) {
        const o = el('option', null, t(LANE_LABEL[l]));
        o.value = l;
        if (!e.guessed && e.lane === l) o.selected = true;
        sel.appendChild(o);
      }
      sel.addEventListener('keydown', (ev) => ev.stopPropagation());
      sel.addEventListener('change', () => draft.setEnemyLane(e.championId, sel.value || null));
      const tag = e.opponent ? ` · ${t('your lane opponent')}` : (e.inLane ? ` · ${t('in your lane')}` : '');
      const foe = championName(e.championId);
      return lists(`${foe}${tag}`,
        [[`${t('Beats')} ${foe}`, e.good], [`${t('Loses to')} ${foe}`, e.bad]], d.myLane, (r) => `${r.winRate.toFixed(1)}% (${pts(r.edge)})`, sel,
        `${t('Your win rate against')} ${foe}, ${t('and in brackets how far that is above or below what')} ${foe} ${t('usually allows.')}`,
        (r) => `${t('As')} ${championName(r.championId)} ${t('you win')} ${r.winRate.toFixed(1)}% ${t('against')} ${foe}; ${t('normal is')} ${(r.winRate - r.edge).toFixed(1)}% · ${r.games.toLocaleString()} ${t('games')}`);
    };
    const allyBox = (a) => {
      const mate = championName(a.championId);
      return lists(`${t('Your')} ${mate} · ${t(LANE_LABEL[a.lane] || a.lane)}`,
        [[`${t('Good with')} ${mate}`, a.good], [`${t('Bad with')} ${mate}`, a.bad]], d.myLane, (r) => signed(r.edge), null,
        `${t('Picks for you, and how much more they win alongside')} ${mate}.`,
        (r) => `${championName(r.championId)} ${t('with')} ${mate}: ${signed(r.edge)} · ${r.games.toLocaleString()} ${t('games')}`);
    };

    // Your lane first: these are the fights you actually take. The rest only shifts the whole game a little.
    for (const e of d.enemies.filter((x) => x.inLane)) body.appendChild(enemyBox(e));
    for (const a of d.allies.filter((x) => x.inLane)) body.appendChild(allyBox(a));
    const restE = d.enemies.filter((x) => !x.inLane);
    const restA = d.allies.filter((x) => !x.inLane);
    if (restE.length || restA.length) {
      const rest = el('details', 'ah-sb-rest');
      rest.open = Boolean(state.restOpen);
      rest.addEventListener('toggle', () => { state.restOpen = rest.open; });
      const sum = el('summary', null);
      sum.appendChild(el('span', 'ah-sb-sub', t('Rest of the draft')));
      sum.appendChild(el('span', 'ah-sb-dim', ` · ${restE.length + restA.length} ${t('champions')} · ${t('whole-game effect, weaker than lane matchups')}`));
      rest.appendChild(sum);
      for (const e of restE) rest.appendChild(enemyBox(e));
      for (const a of restA) rest.appendChild(allyBox(a));
      body.appendChild(rest);
    }
    if (d.enemies.length || d.allies.length) body.appendChild(el('div', 'ah-sb-dim', t('Lolalytics, your rank range, matchups and duos with at least 200 games.')));
  }

  let seenDraft = 0;
  const offDraft = draft ? draft.subscribe((d) => {
    if (state.open && state.tab === 'draft') { seenDraft = d.version; render(); return; }
    edge.classList.toggle('dot', d.version !== seenDraft && (d.suggestions.length > 0 || d.bans.length > 0) && !state.open);
    if (!state.open) render();
  }) : () => {};

  const off = controller.subscribe(() => {
    if (!controller.status().target && state.metaChamp == null) state.champKey = null;
    render();
  });
  render();

  return () => {
    off();
    offDraft();
    document.body.classList.remove('ah-sb-open');
    window.removeEventListener('keydown', onKey, true);
    clearTimeout(searchTimer);
    edge.remove();
    root.remove();
  };
}
