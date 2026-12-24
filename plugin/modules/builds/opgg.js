/**
 * op.gg champion API client for Builds & Meta. Runs inside the League client and in Node tests:
 * it takes `fetch` and a clock instead of reaching for globals.
 *
 * op.gg rates arrive as fractions (0.51); everything returned here is in percent (51).
 * Positions: op.gg wants top/jungle/mid/adc/support; Summoner's Rift has no "none" (op.gg answers
 * 422), ARAM uses "none".
 */

export const OPGG_API = 'https://lol-api-champion.op.gg/api/global';

const CHAMPION_TTL = 30 * 60 * 1000;
const TIER_TTL = 60 * 60 * 1000;

/** op.gg's champion slug is the client's champion alias in lower case (checked live). */
export function opggSlug(alias) {
  return String(alias || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

const TO_OPGG = { top: 'top', jungle: 'jungle', middle: 'mid', mid: 'mid', bottom: 'adc', adc: 'adc', utility: 'support', support: 'support' };
export function opggPosition(lcuPosition) {
  return TO_OPGG[String(lcuPosition || '').toLowerCase()] || 'none';
}

const FROM_OPGG = { TOP: 'top', JUNGLE: 'jungle', MID: 'middle', ADC: 'bottom', SUPPORT: 'utility' };
export function laneOfOpgg(name) {
  return FROM_OPGG[name] || null;
}

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const pct = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v) * 100);
const list = (v) => (Array.isArray(v) ? v : []);
const counted = (e) => ({ ids: list(e && e.ids).map(Number), games: num(e && e.play), wins: num(e && e.win) });

export function normalizeChampion(json) {
  const d = (json && json.data) || {};
  const avg = (d.summary && d.summary.average_stats) || {};
  const mastery = list(d.skill_masteries)[0];
  return {
    runePages: list(d.runes).map((r) => ({
      primaryStyleId: num(r.primary_page_id),
      subStyleId: num(r.secondary_page_id),
      perkIds: [...list(r.primary_rune_ids), ...list(r.secondary_rune_ids), ...list(r.stat_mod_ids)].map(Number),
      games: num(r.play),
      wins: num(r.win),
    })),
    spells: list(d.summoner_spells).map(counted),
    starters: list(d.starter_items).map(counted),
    cores: list(d.core_items).map(counted),
    boots: list(d.boots).map(counted),
    skillOrder: list(mastery && mastery.ids).map(String),
    counters: list(d.counters).map((c) => ({ championId: num(c.champion_id), games: num(c.play), wins: num(c.win) })),
    summary: {
      winRate: pct(avg.win_rate),
      pickRate: pct(avg.pick_rate),
      banRate: pct(avg.ban_rate),
      games: avg.play == null ? null : num(avg.play),
    },
  };
}

export function normalizeTierList(json) {
  return list(json && json.data).map((c) => ({
    championId: num(c.id),
    lanes: list(c.positions)
      .map((p) => ({ lane: laneOfOpgg(p.name), s: p.stats || {} }))
      .filter((p) => p.lane)
      .map(({ lane, s }) => ({
        lane,
        winRate: pct(s.win_rate),
        pickRate: pct(s.pick_rate),
        banRate: pct(s.ban_rate),
        games: num(s.play),
        roleRate: pct(s.role_rate),
      })),
  }));
}

export function createOpggClient({ fetch, now = Date.now }) {
  const cache = new Map(); // key -> { data, at }
  const inflight = new Map(); // key -> promise

  async function getJson(url) {
    const res = await fetch(url);
    if (!res || !res.ok) throw new Error(`op.gg ${res ? res.status : 'no response'}`);
    return res.json();
  }

  function cached(key, ttl, url, normalize) {
    const hit = cache.get(key);
    if (hit && now() - hit.at < ttl) return Promise.resolve({ data: hit.data, stale: false });
    if (inflight.has(key)) return inflight.get(key);
    const p = getJson(url)
      .then((json) => {
        const data = normalize(json);
        cache.set(key, { data, at: now() });
        return { data, stale: false };
      })
      .catch(() => {
        const last = cache.get(key);
        if (last) return { data: last.data, stale: true };
        throw new Error('no build data');
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, p);
    return p;
  }

  return {
    champion({ slug, queue, position, tier, target = null }) {
      const params = [tier ? `tier=${encodeURIComponent(tier)}` : '', target ? `target_champion=${encodeURIComponent(target)}` : ''].filter(Boolean);
      const q = params.length ? `?${params.join('&')}` : '';
      const url = `${OPGG_API}/champions/${queue}/${slug}/${position}${q}`;
      return cached(`c|${slug}|${queue}|${position}|${tier || ''}|${target || ''}`, CHAMPION_TTL, url, normalizeChampion);
    },
    tierList({ tier }) {
      const url = `${OPGG_API}/champions/ranked?tier=${encodeURIComponent(tier)}`;
      return cached(`t|${tier}`, TIER_TTL, url, normalizeTierList);
    },
  };
}

export const OPGG_REGION = Object.freeze({
  TR: 'tr', EUW: 'euw', EUNE: 'eune', NA: 'na', KR: 'kr', BR: 'br', LAN: 'lan', LAS: 'las',
  OCE: 'oce', RU: 'ru', JP: 'jp', ME: 'me', SG: 'sg', TW: 'tw', VN: 'vn',
});

export function summonerUrl(region, gameName, tagLine) {
  const code = OPGG_REGION[String(region || '').toUpperCase()] || String(region || '').toLowerCase();
  return `https://op.gg/lol/summoners/${code}/${encodeURIComponent(gameName)}-${encodeURIComponent(tagLine)}`;
}
