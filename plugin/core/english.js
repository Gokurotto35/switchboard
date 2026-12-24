// English names. The client's own files follow its language; CommunityDragon has the English ones.
const FILES = 'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1';

/** One of the client's game data files in English ('skins.json'). Throws if it cannot be reached. */
export async function englishFile(name) {
  const res = await fetch(`${FILES}/${name}`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`${name} answered ${res.status}`);
  return res.json();
}
