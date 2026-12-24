// Who is in which row of the client's friends list. The client has rows only for the friends you
// can see, puts others into them while you scroll, and no row says who is in it.
import { onElement } from '../core/client-ui.js';
import { debug } from '../core/debug.js';
import { friendBehind } from './friendStatusLogic.js';

const LIST = '.lol-social-roster';
const ROW = '.lol-social-roster-member';

/**
 * friends() → everybody the client knows. draw(row, friend) runs for each row on the page: now,
 * on redraw(), and as soon as the client changes something in its list, before that is painted.
 * `friend` is null if it is not certain who is in the row.
 */
export function watchFriendRows({ friends, draw }) {
  function redraw() {
    const list = friends();
    for (const row of document.querySelectorAll(ROW)) {
      const name = row.querySelector('.member-name');
      const picture = row.querySelector('.lol-social-avatar .icon-image');
      const friend = friendBehind({ name: name ? name.textContent.trim() : '', picture: picture ? picture.src : '' }, list);
      try {
        draw(row, friend);
      } catch (error) { // the others still get theirs, and this row keeps nothing of the friend before
        debug.error('a friend\'s row could not be drawn:', error);
        draw(row, null);
      }
    }
  }
  const observer = new MutationObserver(redraw);
  const stopLooking = onElement(LIST, (list) => {
    observer.observe(list, { childList: true, characterData: true, attributes: true, attributeFilter: ['src'], subtree: true });
    redraw();
  });
  return {
    redraw,
    stop() {
      stopLooking();
      observer.disconnect();
    },
  };
}
