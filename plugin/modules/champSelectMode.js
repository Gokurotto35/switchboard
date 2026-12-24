// Is champ select open, and for which game mode?
import { debug } from '../core/debug.js';
import { lcu } from '../core/lcu.js';

const PHASE = '/lol-gameflow/v1/gameflow-phase';

/**
 * Calls changed(mode), 'ARAM' for example, when champ select opens or is open already, and
 * changed(null) when it is over. Returns stop().
 */
export function watchChampSelect(changed) {
  let news = 0; // an answer that belongs to older news comes too late
  let told = false;

  async function heard(phase) {
    news += 1;
    const mine = news;
    if (phase !== 'ChampSelect') {
      if (told) changed(null);
      told = false;
      return;
    }
    const game = await lcu.get('/lol-gameflow/v1/session').catch((error) => debug.warn('no answer about the current game:', error));
    const mode = game && ((game.gameData && game.gameData.queue && game.gameData.queue.gameMode) || (game.map && game.map.gameMode)); // a custom game may have it on the map only
    if (!mode || mine !== news) return;
    told = true;
    changed(mode);
  }

  const stopListening = lcu.observe(PHASE, ({ data }) => heard(data));
  lcu.get(PHASE).then((phase) => { if (!news) heard(phase); }, (error) => debug.warn('no answer about the game phase:', error));
  return () => {
    news += 1;
    stopListening();
  };
}
