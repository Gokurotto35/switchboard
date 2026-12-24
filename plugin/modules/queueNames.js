// English names for the client's queues, short enough for a row of the friends list.

const BY_NUMBER = { 400: 'Draft', 430: 'Blind', 490: 'Quickplay' }; // their kind is just "NORMAL"
const BY_KIND_OR_MODE = {
  RANKED_SOLO_5x5: 'Solo/Duo',
  RANKED_FLEX_SR: 'Flex',
  RIOTSCRIPT_BOT: 'Co-op vs. AI',
  CLASH: 'Clash',
  ARAM_CLASH: 'Clash',
  URF_CLASH: 'Clash',
  RANKED_TFT: 'TFT Ranked',
  RANKED_TFT_DOUBLE_UP: 'TFT Double Up',
  Custom: 'Custom',
  ARAM_UNRANKED_5x5: 'ARAM',
  ARAM: 'ARAM',
  KIWI: 'ARAM: Mayhem',
  CHERRY: 'Arena',
  SWIFTPLAY: 'Swiftplay',
  URF: 'URF',
  ONEFORALL: 'One for All',
  ULTBOOK: 'Ultimate Spellbook',
  NEXUSBLITZ: 'Nexus Blitz',
  BRAWL: 'Brawl',
  STRAWBERRY: 'Swarm',
  JADE: 'Classic',
  PRACTICETOOL: 'Practice Tool',
  TFT: 'TFT',
};
const lookUp = (names, key) => (Object.hasOwn(names, key) ? names[key] : ''); // the key comes from somebody else's status

/**
 * The name of a queue, '' if nobody knows it. Any of the three is enough. `queues` is the client's
 * own list, for queues we have no word for: { id, gameMode, type, category, name in its language }.
 */
export function queueName({ queueId, gameMode, gameQueueType }, queues = []) {
  const known = queues.find(({ id }) => id === Number(queueId)) || {};
  return lookUp(BY_NUMBER, queueId)
    || lookUp(BY_KIND_OR_MODE, gameQueueType || known.type)
    || lookUp(BY_KIND_OR_MODE, gameMode || known.gameMode)
    || (known.category === 'Custom' ? 'Custom' : known.name || '');
}
