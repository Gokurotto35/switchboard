/**
 * Builds & Meta: after a game, an overlay with both teams and an op.gg button
 * per player, if the client says which server you are on. Removed on the next gameflow phase change.
 */
import { summonerUrl } from './opgg.js';

const OVERLAY = 'ah-postgame';
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export function playersFromEog(block) {
  const me = block && block.localPlayer && block.localPlayer.puuid;
  return ((block && block.teams) || []).map((team) => ({
    teamId: team.teamId,
    players: (team.players || []).map((p) => {
      const s = p.stats || {};
      return {
        gameName: p.gameName || p.riotIdGameName || p.summonerName || '',
        tagLine: p.tagLine || p.riotIdTagLine || '',
        championId: p.championId,
        kills: num(s.CHAMPIONS_KILLED),
        deaths: num(s.NUM_DEATHS),
        assists: num(s.ASSISTS),
        isMe: Boolean(me && p.puuid === me),
      };
    }),
  }));
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function remove() {
  const old = document.getElementById(OVERLAY);
  if (old) old.remove();
}

function show(teams, region, t, championName) {
  remove();
  const box = el('div', 'ah-pg');
  box.id = OVERLAY;
  const head = el('div', 'ah-pg-head');
  head.appendChild(el('span', null, t('Players on op.gg')));
  const close = el('button', 'ah-pg-close', '×');
  close.type = 'button';
  close.title = t('Close');
  close.addEventListener('click', remove);
  head.appendChild(close);
  box.appendChild(head);

  const wrap = el('div', 'ah-pg-teams');
  for (const team of teams) {
    const col = el('div', 'ah-pg-team');
    for (const p of team.players) {
      const row = el('div', `ah-pg-row${p.isMe ? ' me' : ''}`);
      const img = el('img');
      img.src = `/lol-game-data/assets/v1/champion-icons/${p.championId}.png`;
      img.alt = '';
      img.title = championName(p.championId);
      img.addEventListener('error', () => { img.style.visibility = 'hidden'; });
      row.appendChild(img);
      row.appendChild(el('span', 'ah-pg-name', p.tagLine ? `${p.gameName}#${p.tagLine}` : p.gameName));
      row.appendChild(el('span', 'ah-pg-kda', `${p.kills}/${p.deaths}/${p.assists}`));
      if (region && p.gameName && p.tagLine) {
        const b = el('button', 'ah-pg-opgg', 'op.gg');
        b.type = 'button';
        b.addEventListener('click', () => window.open(summonerUrl(region, p.gameName, p.tagLine), '_blank'));
        row.appendChild(b);
      }
      col.appendChild(row);
    }
    wrap.appendChild(col);
  }
  box.appendChild(wrap);
  document.body.appendChild(box);
}

/**
 * @param lcu       {get}
 * @param observe   (uri, cb) → unsubscribe (Utils.LCU.observe)
 * @returns stop function
 */
export function startPostgame({ lcu, observe, t = (s) => s, championName = (id) => `#${id}`, log = () => {} }) {
  let region = null;
  let token = 0;

  async function onPhase(phase) {
    const mine = ++token;
    remove();
    if (phase !== 'EndOfGame') return;
    try {
      if (!region) {
        const r = await lcu.get('/riotclient/region-locale');
        region = r && (r.region || r.webRegion);
      }
      const teams = playersFromEog(await lcu.get('/lol-end-of-game/v1/eog-stats-block'));
      if (mine !== token || !teams.length) return;
      show(teams, region, t, championName);
    } catch (e) {
      log('post-game overlay failed', e);
    }
  }

  const off = observe('/lol-gameflow/v1/gameflow-phase', (e) => onPhase(e && e.data));
  return () => {
    token++;
    try { off && off(); } catch (_) { /* ignore */ }
    remove();
  };
}
