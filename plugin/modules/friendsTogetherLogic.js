// Social Panel Tweaks, the rules: which friends are together, and whom a folder's invitation reaches.
import { lobbyOf } from './friendStatusLogic.js';

export const COLOURS = 6;

/**
 * What somebody is in together with others, '' for nothing. In a game only the game counts: its
 * number stays in a status long after it. Other people's lobbies show only while they are open.
 */
function groupOf({ puuid, lol }, myLobby) {
  if (lol && lol.gameStatus === 'inGame') return Number(lol.gameId) > 0 ? `game ${lol.gameId}` : '';
  if (myLobby.includes(puuid)) return 'my lobby';
  const { partyId } = lobbyOf(lol);
  return partyId ? `lobby ${partyId}` : '';
}

/**
 * Returns a function: (people, myLobby) → Map(puuid → colour, 0 to 5) of everybody who is together
 * with somebody else. A group keeps its colour from one call to the next.
 * people: [{ puuid, lol }], you included; myLobby: the puuids in your own lobby.
 */
export function createLobbyColours() {
  let colours = new Map(); // group → colour
  return (people, myLobby = []) => {
    const groups = new Map();
    for (const one of people) {
      const group = groupOf(one, myLobby);
      if (group) groups.set(group, [...(groups.get(group) || []), one.puuid]);
    }
    const together = [...groups].filter(([, members]) => members.length > 1);

    const next = new Map(together.filter(([group]) => colours.has(group)).map(([group]) => [group, colours.get(group)]));
    const taken = new Set(next.values());
    const free = [...Array(COLOURS).keys()].filter((colour) => !taken.has(colour));
    for (const [group] of together) if (!next.has(group)) next.set(group, free.length ? free.shift() : next.size % COLOURS);
    colours = next;
    return new Map(together.flatMap(([group, members]) => members.map((puuid) => [puuid, colours.get(group)])));
  };
}

/**
 * The folder behind a header that says `label`, null if that is not certain. The client's own one is
 * called '**Default' and shows a name in the client's language, so there `isTheClients` has to tell.
 */
export function folderId(label, folders, isTheClients) {
  const found = folders.filter(({ name }) => (isTheClients ? name.startsWith('**') : name.trim() === label.trim()));
  return found.length === 1 ? found[0].id : null;
}

/** The summoner ids in a folder that can come to your lobby right now. */
export function freeToInvite({ friends, folder, lobby, me }) {
  if (!me || !lobby || !lobby.localMember || !lobby.localMember.allowedInviteOthers) return [];
  const here = new Set([
    ...(lobby.members || []).map(({ summonerId }) => summonerId),
    ...(lobby.invitations || []).filter(({ state }) => state === 'Pending').map(({ toSummonerId }) => toSummonerId),
  ]);
  const isFree = ({ displayGroupId, product, platformId, availability, lol, summonerId }) => displayGroupId === folder
    && product === me.product && platformId === me.platformId
    && ['chat', 'away'].includes(availability)
    && !['inQueue', 'championSelect', 'inGame', 'spectating'].includes(lol && lol.gameStatus)
    && !here.has(summonerId);
  return friends.filter(isFree).map(({ summonerId }) => summonerId);
}
