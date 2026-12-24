// The parts of champ select that show a champion, and which one it is.

const TILES = ['.grid-champion', '.champion-bench-item', '.champion-icon-container', '.champion-card-component']; // the grid, the bench, a player, an ARAM card
const PICTURES = '.bench-champion-background, .portrait-icon, .champion-card-component-champion-layer';

/**
 * The champion in the address (or style) of a picture, 0 if there is none. Small pictures carry
 * its number, large ones its internal name; `names`: lower-case name → number.
 */
export function championInPicture(text, names = new Map()) {
  const [, id] = /\/champion-icons\/(\d+)\./.exec(text || '') || [];
  if (id) return Number(id);
  const [, name = ''] = /\/characters\/([^/]+)\//i.exec(text || '') || [];
  return names.get(name.toLowerCase()) || 0;
}

/** The tile under the mouse, null if there is none. */
export const tileUnderMouse = () => document.querySelector(TILES.map((tile) => `${tile}:hover`).join(', '));

/** The champion that a tile shows, 0 if it is empty. */
export function championOn(tile, names) {
  if (tile.matches('.grid-champion')) return Math.max(0, Number(tile.dataset.id) || 0); // below 0: random and the like
  return championInPicture(tile.querySelector(PICTURES)?.getAttribute('style'), names);
}
