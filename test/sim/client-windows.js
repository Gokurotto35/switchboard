// A stand-in for the League client's window manager (rcp-fe-lol-uikit → getModalManager()), with
// the client's rules as of patch 26.24: one layer on the page; windows wait in line and only the
// first is on the page; `show: true` jumps to the front, on top of the one that is open.
export function createWindows() {
  const layer = document.createElement('div');
  layer.className = 'modal';
  layer.style.cssText = 'position: fixed; inset: 0; z-index: 1000;';
  const line = [];

  function place(entry) {
    if (!layer.isConnected) document.body.append(layer);
    if (entry.domNode.parentElement !== layer) layer.append(entry.backdrop, entry.domNode);
  }
  const next = () => (line.length ? place(line[0]) : layer.remove());

  function remove(entry) {
    const at = line.indexOf(entry);
    if (at < 0) return false;
    line.splice(at, 1);
    const from = [...layer.children].indexOf(entry.backdrop);
    if (from >= 0) [...layer.children].slice(from).forEach((node) => node.remove());
    if (!layer.children.length) next();
    return true;
  }

  function alertWindow(entry) {
    const node = document.createElement('div');
    node.className = 'dialog-alert';
    node.innerHTML = '<lol-uikit-dialog-frame class="dialog-frame"><div class="dialog-content"></div><lol-uikit-flat-button-group><lol-uikit-flat-button class="button-ok"></lol-uikit-flat-button></lol-uikit-flat-button-group></lol-uikit-dialog-frame>';
    node.querySelector('.dialog-content').append(entry.data.contents);
    const ok = node.querySelector('.button-ok');
    ok.textContent = entry.data.okText;
    ok.onclick = () => { remove(entry); if (entry.data.onOk) entry.data.onOk(); };
    return node;
  }

  return {
    /** { show, domNode } or { show, data: { contents, okText, onOk } } → the window, for remove() */
    add(window) {
      const entry = window.domNode ? window : { ...window }; // the client keeps the very object it is given, so it can be added again
      entry.backdrop = document.createElement('lol-uikit-full-page-backdrop');
      if (!entry.domNode) entry.domNode = alertWindow(entry);
      if (entry.show) { line.unshift(entry); place(entry); } else { line.push(entry); next(); }
      return entry;
    },
    remove,
    getActiveModal: () => (line.length && line[0].domNode.parentElement === layer ? line[0] : null),
  };
}

/**
 * A stand-in for the client's right-click menu (rcp-fe-lol-uikit → getContextMenuManager()): one
 * element, on the page only while the menu is open. An entry carries its item, needs a `target`
 * to do anything, and the menu closes when the focus leaves it.
 */
export function createContextMenu() {
  const host = document.createElement('lol-uikit-context-menu');
  host.style.cssText = 'position: absolute; z-index: 2000;';
  host.attachShadow({ mode: 'open' }).innerHTML = '<style>.context-menu { background: #010a13; color: #cdbe91; font: 12px Arial; outline: 1px solid #463714; } .context-menu > div { padding: 6px 12px; } .disabled { opacity: 0.4; }</style><div class="context-menu" tabindex="-1"></div>';
  const list = host.shadowRoot.lastElementChild;
  host.contextMenuElement = list;
  let focusBefore = null;
  let removed = true;
  const isOpen = () => host.isConnected && !removed;

  function close() {
    if (!isOpen()) return;
    if (focusBefore) focusBefore.focus(); // the list loses the focus, so this runs a second time in the middle
    focusBefore = null;
    removed = true;
    host.remove();
  }
  list.addEventListener('blur', close);
  list.addEventListener('click', ({ target: { item } }) => {
    if (!item || item.disabled || !item.target) return;
    if (typeof item.action === 'function') item.action.apply(item.target); else item.target[item.action]();
    setTimeout(() => list.blur());
  });

  return {
    setMenuItems(items) {
      list.replaceChildren(...items.filter((item) => !item.hidden).map((item) => {
        if (typeof item.label !== 'string' || !item.label) throw new Error('Context menu items must have an element or label for each item');
        const entry = document.createElement('div');
        entry.textContent = item.label;
        entry.classList.toggle('disabled', Boolean(item.disabled));
        return Object.assign(entry, { item });
      }));
    },
    openAtEvent(event) {
      const page = event.target.ownerDocument;
      page.body.append(host);
      removed = false;
      host.style.left = `${event.pageX}px`;
      host.style.top = `${event.pageY}px`;
      focusBefore = page.activeElement;
      list.focus();
    },
    isMenuOpen: isOpen,
    close,
  };
}
