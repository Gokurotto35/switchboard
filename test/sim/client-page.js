// A stand-in for the client's page around everything (its viewport, patch 26.24), with its sizes:
// the main part, the sidebar, the layers on top, and the chat, which remembers how wide the window
// was when it first opened. window.riotInvoke really resizes the window.
export function createClientPage({ sidebar: content = '<button id="friend">Friend</button>', loading = false } = {}) {
  const style = document.createElement('style');
  style.textContent = `body { overflow: hidden; }
    #rcp-fe-viewport-root { border: 1px solid #1e282d; border-top: 0; box-sizing: border-box; display: flex; height: 720px; overflow: hidden; position: relative; width: 1280px; }
    #rcp-fe-viewport-root > section { margin: 0; padding: 0; }
    #rcp-fe-viewport-root > .rcp-fe-viewport-main { box-sizing: border-box; height: 100%; width: 1055px; background: #123; }
    #rcp-fe-viewport-root > .rcp-fe-viewport-sidebar { height: 100%; width: 223px; background: #321; }
    #rcp-fe-viewport-root > .rcp-fe-viewport-overlay, #rcp-fe-viewport-root > .rcp-fe-viewport-full-screen { height: 100%; left: 0; pointer-events: none; position: absolute; top: 0; width: 100%; }
    #rcp-fe-viewport-root > .rcp-fe-viewport-persistent { left: 0; position: absolute; top: 0; pointer-events: none; }
    .rcp-fe-viewport-persistent > .screen-root.active { height: 80px; width: 1055px; background: rgba(200, 170, 110, 0.3); }
    .window-controls { position: absolute; right: 10px; top: 6px; width: 117px; height: 18px; background: #c8aa6e; pointer-events: auto; }
    lol-social-chat-window { position: absolute; width: 550px; height: 366px; pointer-events: none; right: 0; bottom: 0; }
    .lol-loading-screen-container { position: fixed; left: 0; top: 0; width: 1280px; height: 720px; z-index: 9999; background: #010a13; }`;
  const root = document.createElement('section');
  root.id = 'rcp-fe-viewport-root';
  root.innerHTML = `<section class="rcp-fe-viewport-main"><button id="under" style="position: absolute; left: 1000px; top: 220px; width: 50px; height: 60px">Play</button></section>
    <section class="rcp-fe-viewport-persistent"><div class="screen-root active"></div></section>
    <section class="rcp-fe-viewport-sidebar">${content}</section>
    <section class="rcp-fe-viewport-full-screen"></section>
    <section class="rcp-fe-viewport-overlay"><div class="window-controls"></div></section>`;
  const chat = document.createElement('lol-social-chat-window');
  document.head.append(style);
  document.body.prepend(root, chat);
  const loadingScreen = document.createElement('div');
  loadingScreen.className = 'lol-loading-screen-container';
  if (loading) document.body.append(loadingScreen);

  const [main, sidebar, persistent, fullScreen] = ['main', 'sidebar', 'persistent', 'full-screen'].map((part) => root.querySelector(`.rcp-fe-viewport-${part}`));
  const resized = []; // every size the window was asked for
  window.riotInvoke = ({ request }) => {
    const { name, params } = JSON.parse(request);
    if (name !== 'Window.ResizeTo') return;
    resized.push(params);
    window.simResize(JSON.stringify(params));
  };
  let widthForChat = 0;
  const box = (node) => { const { left, top, width, height } = node.getBoundingClientRect(); return [left, top, width, height].map(Math.round); };
  return {
    resized,
    /** Champ select or anything else that needs the whole window: the client takes the main part and the sidebar out of the page. */
    openFullScreen() {
      main.remove();
      sidebar.remove();
      persistent.style.opacity = 0;
      fullScreen.innerHTML = '<div class="screen-root" style="width: 100%; height: 100%; background: #010a13"></div>';
    },
    closeFullScreen() {
      fullScreen.replaceChildren();
      root.insertBefore(sidebar, root.firstChild);
      root.insertBefore(main, sidebar);
      persistent.style.opacity = 1;
    },
    /** At the start, and again after a game or while the login waits in a queue. */
    openLoadingScreen: () => document.body.append(loadingScreen),
    closeLoadingScreen: () => loadingScreen.remove(),
    /** The chat opens at the left of its button, which is at 1056 in the sidebar and at 1242 in champ select. */
    openChat(button = 1056) {
      widthForChat ||= window.innerWidth;
      chat.style.right = `${widthForChat - button}px`;
    },
    /** How far the chat is from the window's right border. */
    chatGap: () => Math.round(window.innerWidth - chat.getBoundingClientRect().right),
    fillSidebar: () => { sidebar.innerHTML = '<button id="friend">Friend</button>'; },
    look: () => ({ window: window.innerWidth, root: box(root), main: box(main), bar: box(persistent.firstChild), sidebar: box(sidebar), sidebarShows: sidebar.isConnected && getComputedStyle(sidebar).visibility === 'visible', buttons: box(root.querySelector('.window-controls')) }),
  };
}
