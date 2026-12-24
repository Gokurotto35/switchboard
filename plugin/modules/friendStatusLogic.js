// Social Panel Tweaks, the rules: what a friend is doing, in words, and who is in a row of the list.
import { queueName } from './queueNames.js';

const DAY = 86_400;
const inWords = (...parts) => parts.filter(Boolean).join(' · ');

/** '14:02' or '1:02:05' since `timeStamp` (ms, as text), '' if that makes no sense. */
function timeSince(timeStamp, now) {
  const seconds = Math.floor((now - Number(timeStamp || NaN)) / 1000);
  if (!(seconds >= 0 && seconds < DAY)) return '';
  const two = (n) => String(n).padStart(2, '0');
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** 5 for 5 and '5'; 0 for everything that is no number to count or look up with. */
function wholeNumber(value) {
  const n = ['number', 'string'].includes(typeof value) ? Number(value) : 0;
  return Number.isInteger(n) && n > 0 ? n : 0;
}

/**
 * The lobby in a status: { partyId, queueId, people, places }; '' and 0 without one, or if it is
 * closed. Somebody else's client has written it, so anything can stand there.
 */
export function lobbyOf(lol) {
  let lobby = null;
  try { lobby = JSON.parse(lol.pty); } catch (_) { /* none */ }
  const { partyId, queueId, summoners, maxPlayers } = lobby || {};
  return {
    partyId: typeof partyId === 'string' ? partyId : '',
    queueId: wholeNumber(queueId),
    people: Array.isArray(summoners) ? summoners.length : 0,
    places: wholeNumber(maxPlayers),
  };
}

// Before a game the queue in a status can still be the one of the last game. The lobby knows the
// real one; without it, a search counts if the status names its kind ('' after a game), and a
// lobby has its kind in the state itself.

function searchInWords(lol, queues) {
  const queue = queueName({ queueId: lobbyOf(lol).queueId }, queues) || (lol.gameQueueType ? queueName(lol, queues) : '');
  return inWords('In queue', queue);
}

function lobbyInWords(lol, queues) {
  const { queueId, people, places } = lobbyOf(lol);
  const size = people && places ? ` ${people}/${places}` : '';
  const queue = queueName({ queueId }, queues) || queueName({ gameQueueType: lol.gameStatus.replace(/^hosting_?/, '') });
  return inWords(`Lobby${size}`, queue);
}

/**
 * What a friend is doing, or null where the client's own text stays: other games, offline, a
 * message of their own, news about a Clash tournament.
 */
export function statusText({ product, availability, lol }, { queues, now }) {
  if (product !== 'league_of_legends' || availability === 'offline' || !lol) return null;
  const state = String(lol.gameStatus || '');
  if (state === 'inGame') return inWords(queueName(lol, queues) || 'In game', timeSince(lol.timeStamp, now));
  if (state === 'championSelect') return inWords('Champ select', queueName(lol, queues));
  if (lol.clashTournamentState && lol.clashTournamentState !== 'NONE') return null;
  if (state === 'inQueue') return searchInWords(lol, queues);
  if (state.startsWith('hosting')) return lobbyInWords(lol, queues);
  return null;
}

/** row: { name, picture (its address) } as the client shows it → the friend, null if that is not certain. */
export function friendBehind({ name, picture }, friends) {
  const namesakes = name ? friends.filter(({ gameName }) => gameName === name) : [];
  if (namesakes.length < 2) return namesakes[0] || null;
  const [, icon] = picture.match(/\/profile-icons\/(\d+)\./) || [];
  const lookalikes = namesakes.filter((friend) => String(friend.icon) === icon);
  return lookalikes.length === 1 ? lookalikes[0] : null;
}
