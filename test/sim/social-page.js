// A stand-in for the client's friends list (rcp-fe-lol-social, patch 26.24): its class names and
// nesting, its own words for a friend, rows that are reused for other friends, and folders with
// their right-click menu. 'Genel' is the client's own folder, 'Çevrimdışı' its group of everybody
// who is offline: nobody can rename or delete those.

const WORDS = { inGame: 'In Game', championSelect: 'In Champ Select', inQueue: 'In Queue', chat: 'Online', away: 'Away', dnd: 'In Game', mobile: 'Mobile', offline: 'Offline' };
const make = (tag, className, ...children) => { const node = document.createElement(tag); node.className = className; node.append(...children); return node; };
const PRODUCTS = { league_of_legends: ({ icon }) => `/lol-game-data/assets/v1/profile-icons/${icon}.jpg` };

/** What stands in the status line: [tag, class, text], or a message of their own. In the client's order. */
function ownWords({ availability, lol, statusMessage }) {
  const state = (lol && lol.gameStatus) || '';
  if (['inGame', 'championSelect'].includes(state)) return ['span', `status-message game-status ${availability}`, WORDS[state]];
  if (state.startsWith('hosting') && lol.ptyType === 'open') return ['span', `status-message open-party ${availability}`, 'open lobby'];
  if (state && state !== 'outOfGame') return ['span', `status-message game-status ${availability}`, WORDS[state] || 'In Lobby'];
  return ['div', `status-message-wrapper ${availability}`, statusMessage ? `“${statusMessage}”` : WORDS[availability]];
}
function statusLine(friend) {
  const [tag, className, text] = ownWords(friend);
  return tag === 'span' ? make(tag, className, text) : make(tag, className, make('span', friend.statusMessage ? 'status-message-quoted' : `status-message ${friend.availability}`, text));
}

/** `menu`: the client's right-click menu (client-windows.js). */
export function createSocialPage(menu) {
  const style = document.createElement('style');
  style.textContent = `.lol-social-sidebar { position: fixed; right: 0; top: 80px; width: 223px; color: #a09b8c; font: 14px Arial; }
    .lol-social-roster-member .member { display: flex; align-items: center; height: 48px; width: 212px; } .icon-image { width: 32px; height: 32px; } .open-party-indicator { width: 4px; height: 90%; }
    .member-name-wrapper { display: flex; flex: 1; flex-direction: column; overflow: hidden; } .lol-social-status { display: flex; flex-direction: column; overflow: hidden; }
    .status-message { font-size: 12px; line-height: 16px; flex: 0 0 auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }`;
  const sidebar = make('div', 'lol-social-sidebar');
  let shown = [];
  document.body.append(style, sidebar);
  const chosen = []; // what was clicked in the client's own menu
  sidebar.addEventListener('contextmenu', (event) => {
    const header = event.target.closest('.lol-social-roster-group');
    if (!header) return;
    event.preventDefault();
    menu.setMenuItems(['Rename Folder', 'Delete Folder'].map((label) => ({ label, target: header, action: () => chosen.push(label), disabled: ['Genel', 'Çevrimdışı'].includes(header.dataset.name) })));
    menu.openAtEvent(event);
  });

  const picture = (friend) => (PRODUCTS[friend.product] ? PRODUCTS[friend.product](friend) : `/fe/lol-social/${friend.product}.png`);

  function row(friend) {
    const image = Object.assign(make('img', 'icon-image has-icon'), { src: picture(friend) });
    return make('div', 'lol-social-roster-member ember-view', make('div', 'member layout',
      make('div', 'open-party-indicator'), make('div', 'lol-social-avatar member-icon', make('div', '', image)),
      make('div', 'member-name-wrapper', make('div', 'member-name', friend.gameName), make('div', 'lol-social-status member-status', statusLine(friend)))));
  }

  function folder(name) {
    const label = make('div', 'group-label', make('span', '', make('span', 'group-label-locale-direction-override', name), ' (4/9)'));
    const node = make('div', 'lol-social-roster-group ember-view', make('div', name === 'Çevrimdışı' ? 'group meta' : 'group', make('div', 'group-header', make('div', 'group-name', make('div', 'group-name-text', label)))));
    node.dataset.name = name;
    return node;
  }

  const page = {
    chosen,
    /** The rows you can see, a text stands for a folder. A new list element every time, as after a reload of the client's page. */
    show(entries) {
      shown = entries;
      sidebar.replaceChildren(make('div', 'lol-social-roster', make('div', 'list-container', make('div', 'roster-scrollable', ...entries.map((entry) => (typeof entry === 'string' ? folder(entry) : row(entry)))))));
    },
    again: () => page.show(shown),
    /** Scrolling: the row gets another friend. What is the same kind of element stays and only changes its text. */
    reuse(at, friend) {
      const old = sidebar.querySelectorAll('.lol-social-roster-member')[at];
      old.querySelector('.member-name').firstChild.data = friend.gameName;
      old.querySelector('.icon-image').src = picture(friend);
      const line = old.querySelector('.member-status > *');
      const next = statusLine(friend);
      if (line.tagName === 'SPAN' && next.tagName === 'SPAN') { line.className = next.className; line.firstChild.data = next.textContent; } else line.replaceWith(next);
    },
  };
  return page;
}
