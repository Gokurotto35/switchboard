// The hub menu: a framed window over the client with a search box, the modules in groups, a
// page per module, and Settings. The hotkey opens and closes it.
import { debug } from './debug.js';
import { el, ensureStyle } from './dom.js';
import { groupModules, hotkeyMatches, matches, OLD_HOTKEY, openedWithF1, readHotkey } from './menu-logic.js';
import { SETTINGS_WORDS, settingsPage } from './menu-settings.js';
import { MENU_CSS } from './menu-style.js';
import { createKeyRow, createNumberRow, createSelectRow, createToggleRow, keyChoice } from './settings-ui.js';

const SETTINGS = 'settings'; // tab id of the hub's own page
const NOT_TEXT = ['button', 'checkbox', 'color', 'radio', 'range'].map((type) => `[type=${type}]`).join();

const isTextBox = (node) => node instanceof HTMLElement && (node.isContentEditable || node.matches(`textarea, input:not(${NOT_TEXT})`));
const isOpen = () => Boolean(document.querySelector('#ah-menu:not([hidden])'));

/**
 * @param registry the hub's modules (registry.js)
 * @param groups   [{ title, ids }] in menu order
 * @param modules  [{ id, name }] of every module, also the ones that are switched off
 * @param onShow   called each time the menu opens
 */
export function createMenu({ registry, store, groups, modules, version, onShow = () => {} }) {
  let view = null; // { root, search, list, body, page }: built the first time the menu opens
  let tab = null; // the page shown last; the menu opens there again
  const typedIn = new Map(); // tab → its page, once someone typed into it: it stays as they left it

  const hidden = () => store.list('core', 'hiddenModules');
  const hotkey = () => readHotkey(store.get('core', 'hotkeyObj'), store.get('core', 'hotkey'));
  const visible = () => registry.list().filter((m) => !hidden().includes(m.id));

  // ---------- tabs ----------

  const tabButton = (id, name) => {
    const button = el('button.ah-m-tab', { type: 'button', onclick: () => openTab(id) }, name);
    button.dataset.id = id;
    return button;
  };

  function markTabs() {
    const on = new Set(registry.list().filter(registry.isEnabled).map((m) => m.id));
    for (const button of view.root.querySelectorAll('.ah-m-tab')) {
      button.classList.toggle('active', button.dataset.id === tab);
      button.classList.toggle('on', on.has(button.dataset.id));
      button.title = on.has(button.dataset.id) ? 'On' : '';
    }
  }

  const settingsHas = (query) => matches({ name: 'Settings', description: SETTINGS_WORDS }, query);

  function drawTabs() {
    const query = view.search.value;
    const found = groupModules(visible().filter((m) => matches(m, query)), groups);
    view.list.replaceChildren(...found.flatMap((g) => [el('div.ah-m-group', {}, g.title), ...g.items.map((m) => tabButton(m.id, m.name))]));
    if (!found.length) view.list.append(el('p.ah-m-none', {}, settingsHas(query) ? 'No module has that, but Settings does. Press Enter to open it.' : 'No module has that.'));
    markTabs();
  }

  function openFirstMatch() {
    const first = view.list.querySelector('.ah-m-tab');
    if (first) openTab(first.dataset.id);
    else if (settingsHas(view.search.value)) openTab(SETTINGS);
  }

  // ---------- pages ----------

  function openTab(id) {
    keyChoice.cancel();
    const page = typedIn.get(id) || drawPage(id); // fresh, unless a half-filled form is waiting there
    if (page !== view.page) {
      if (typedIn.get(tab) === view.page) view.page.hidden = true; else view.page.remove();
      page.hidden = false;
      if (!view.body.contains(page)) view.body.append(page);
    }
    view.page = page;
    tab = id;
    markTabs();
  }

  function drawPage(id) {
    const module = registry.list().find((m) => m.id === id);
    const page = el('main.ah-m-page', {}, ...(module ? modulePage(module) : settingsPage({ store, modules, version, hotkey, onVisibility: drawTabs })));
    page.addEventListener('input', (event) => { if (isTextBox(event.target)) typedIn.set(id, page); });
    return page;
  }

  function modulePage(module) {
    return [
      el('header.ah-m-title', {}, el('h2', {}, module.name), el('p.ah-m-about', {}, module.description || '')),
      ...(module.settings || []).map((setting) => {
        try { return settingRow(module, setting); } catch (error) {
          debug.error(`${module.id}: a part of its page failed:`, error);
          return el('p.ah-m-failed', {}, 'This part could not be shown.');
        }
      }),
    ];
  }

  function settingRow(module, setting) {
    const change = (value) => {
      setting.value = value;
      markTabs();
      setting.onChange(value);
    };
    if (setting.type === 'toggle') return createToggleRow(setting.label, setting.value, change);
    if (setting.type === 'select') return createSelectRow(setting.label || '', setting.options, setting.value, change);
    if (setting.type === 'number') return createNumberRow(setting.label, setting.value, setting, change); // with min, max and step
    if (setting.type === 'key') {
      return createKeyRow(setting.label, setting.value, (event) => { // choose(event): see createKeyRow
        const name = setting.choose(event);
        if (name !== null) setting.value = name;
        return name;
      });
    }
    if (setting.type === 'textarea') {
      const save = () => {
        typedIn.delete(module.id); // nothing half-filled any more, so the next visit draws the page fresh
        change(box.value);
      };
      const box = el('textarea.ah-m-text', { value: setting.value ?? '', placeholder: setting.placeholder || '', 'aria-label': setting.label || module.name, onchange: save });
      return box;
    }
    const row = el('div.ah-m-custom');
    setting.render(row);
    return row;
  }

  // ---------- the window ----------

  function build() {
    ensureStyle('ah-menu-style', MENU_CSS);
    const search = el('input.ah-m-search', {
      type: 'search',
      placeholder: 'Search the hub',
      'aria-label': 'Search modules and settings',
      oninput: drawTabs,
      onkeydown: (event) => { if (event.key === 'Enter') openFirstMatch(); },
    });
    const list = el('div.ah-m-list');
    const page = el('main.ah-m-page');
    const body = el('div.ah-m-body', {}, el('nav.ah-m-nav', { 'aria-label': 'Modules' }, search, list, tabButton(SETTINGS, 'Settings')), page);
    const root = el('div', { id: 'ah-menu', hidden: true },
      el('div.ah-m-window', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Switchboard' },
        el('header.ah-m-head', {}, el('h1', {}, 'Switchboard'), el('button.ah-m-close', { type: 'button', 'aria-label': 'Close', onclick: hide }, '×')),
        body));

    // A press and release outside the window closes the menu; dragging a selection out does not.
    let pressedOutside = false;
    root.onpointerdown = (event) => { pressedOutside = event.target === root; };
    root.onclick = (event) => { if (pressedOutside && event.target === root) hide(); };
    for (const type of ['keydown', 'keypress', 'keyup']) root.addEventListener(type, keepTyping);
    return { root, search, list, body, page };
  }

  // What you type into the hub must not reach the client's own keys. F-keys and Ctrl/Alt
  // shortcuts still do: Pengu and our own modules use some.
  function keepTyping(event) {
    const shortcut = event.ctrlKey || event.altKey || event.metaKey || /^F\d+$/.test(event.key);
    if (isTextBox(event.composedPath()[0]) && !shortcut) event.stopPropagation();
  }

  // The client can take our elements out of its page and leave a dead copy behind (seen with
  // the Builds strip). Nobody could close a copy of the menu, so it never stays.
  function dropCopies() {
    for (const other of document.querySelectorAll('#ah-menu')) if (other !== view.root) other.remove();
  }

  function show() {
    if (isOpen()) return;
    view = view || build();
    dropCopies();
    if (!view.root.isConnected) document.body.append(view.root);
    view.root.hidden = false;
    view.search.value = '';
    drawTabs();
    const known = tab === SETTINGS || visible().some((m) => m.id === tab);
    openTab(known ? tab : view.list.querySelector('.ah-m-tab')?.dataset.id || SETTINGS);
    view.search.focus();
    onShow();
    setTimeout(() => { if (isOpen() && !view.root.contains(document.activeElement)) view.search.focus(); }, 0); // in case the client took it
  }

  function hide() {
    if (!view) return;
    keyChoice.cancel();
    if (view.root.contains(document.activeElement)) document.activeElement.blur(); // saves a text box being edited
    view.root.hidden = true;
    dropCopies();
  }

  const toggle = () => (isOpen() ? hide() : show());

  // ---------- keys ----------

  // On window in the capture phase: first to hear every key, wherever the focus is.
  function onKeydown(event) {
    if (keyChoice.press(event)) return; // a key row is waiting for its new key
    const take = () => { event.preventDefault(); event.stopImmediatePropagation(); };
    const where = { inInput: isTextBox(event.composedPath()[0]) };
    if (hotkeyMatches(event, hotkey(), where) || (hotkeyMatches(event, OLD_HOTKEY, where) && openedWithF1(store.all()))) {
      take();
      toggle();
    } else if (event.key === 'Escape' && isOpen()) {
      take();
      if (!view.search.value) return hide();
      view.search.value = '';
      drawTabs();
    }
  }
  window.addEventListener('keydown', onKeydown, true);

  return {
    show,
    hide,
    toggle,
    isOpen,
    destroy() {
      hide();
      if (view) view.root.remove();
      window.removeEventListener('keydown', onKeydown, true);
    },
  };
}
