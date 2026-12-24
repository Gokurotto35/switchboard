// Mode Balance Info, the part without a screen: reads the wiki's champion file, a table in the
// language Lua, and says what a game mode changes about a champion.

// ---------- the file ----------

/** Reads a Lua file that returns one table. A value that has to be worked out, like 1 + 2, becomes null, and
 *  its text goes into the list `passed`. Throws a SyntaxError on anything else that is not a plain value. */
export function readLuaTable(text, passed = []) {
  let at = 0;
  const fail = (missing) => { throw new SyntaxError(`not a Lua table: no ${missing} at character ${at}`); };
  const take = (pattern) => {
    pattern.lastIndex = at;
    const found = pattern.exec(text);
    if (found) at = pattern.lastIndex;
    return found;
  };
  const skip = () => take(/(?:\s|--\[\[[\s\S]*?(?:\]\]|$)|--.*)*/y); // spaces and comments
  const sign = (char) => {
    skip();
    if (text[at] !== char) return false;
    at += 1;
    return true;
  };

  function readPlain() { // undefined if there is no plain value here
    skip();
    const long = take(/\[\[([\s\S]*?)\]\]/y);
    if (long) return long[1];
    const string = take(/(["'])((?:\\[\s\S]|(?!\1)[^\\\n])*)\1/y);
    if (string) return string[2].replace(/\\([\s\S])/g, '$1');
    const number = take(/-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/iy);
    if (number) return Number(number[0]);
    const word = take(/(?:true|false|nil)\b/y);
    return word ? { true: true, false: false, nil: null }[word[0]] : undefined;
  }

  function readKey() { // undefined if there is just a value
    const word = take(/([A-Za-z_]\w*)\s*=(?!=)/y);
    if (word) return word[1];
    const start = at;
    if (text[at] === '[' && text[at + 1] !== '[') {
      at += 1;
      const key = readPlain();
      if (key !== undefined && sign(']') && sign('=')) return key;
      at = start;
    }
    return undefined;
  }

  const atEnd = () => { skip(); return at === text.length || ',;)]}'.includes(text[at]); };

  function passOver(start) { // goes on to the end of a value that has to be worked out
    let open = 0; // brackets
    while (open || !atEnd()) {
      const part = take(/\[\[[\s\S]*?(?:\]\]|$)|(["'])(?:\\[\s\S]|(?!\1)[^\\\n])*\1?|--\[\[[\s\S]*?(?:\]\]|$)|--.*|[^-[\](){}"',;]+|[\s\S]/y);
      if (!part) break; // the text is over
      if ('([{'.includes(part[0])) open += 1;
      if (')]}'.includes(part[0])) open -= 1;
    }
    passed.push(text.slice(start, at).trim().slice(0, 80));
  }

  function readTable() {
    const table = Object.create(null);
    let position = 1;
    while (!sign('}')) {
      const start = at;
      const key = readKey();
      let value = sign('{') ? readTable() : readPlain();
      if (value === undefined && atEnd()) fail('value');
      if (!atEnd()) { passOver(start); value = null; }
      table[key === undefined ? position++ : key] = value;
      if (sign(',') || sign(';')) continue;
      return sign('}') ? table : fail('} or comma');
    }
    return table;
  }

  skip();
  if (!take(/return\b/y) || !sign('{')) fail('return {');
  const table = readTable();
  skip();
  return at === text.length ? table : fail('end');
}

/** Champion number → what each mode changes: { aram: { dmg_dealt: 1.05, … }, … } */
export function balanceTables(data) {
  const tables = new Map();
  for (const champion of Object.values(data)) {
    if (!champion || typeof champion.id !== 'number') continue;
    const modes = Object.fromEntries(Object.entries(champion.stats || {}).filter(([, changes]) => changes && typeof changes === 'object'));
    tables.set(champion.id, { ...modes, ...tables.get(champion.id) }); // a second form of a champion comes after the champion
  }
  if (!tables.size) throw new Error('no champions in the balance file');
  return tables;
}

/** What the file has, in one line for the debug log: each mode's changes with their smallest and largest value. */
export function contentsOf(tables) {
  const modes = new Map();
  for (const champion of tables.values()) {
    for (const [mode, changes] of Object.entries(champion)) {
      const found = modes.get(mode) || new Map();
      modes.set(mode, found);
      for (const [name, value] of Object.entries(changes)) found.set(name, [...(found.get(name) || []), value]);
    }
  }
  const range = (values) => {
    const numbers = values.filter((value) => typeof value === 'number').sort((a, b) => a - b);
    const ends = [...new Set([numbers[0], numbers.at(-1)])].join(' to ');
    return [ends, numbers.length < values.length && '?'].filter(Boolean).join(' or ');
  };
  return [...modes].map(([mode, found]) => `${mode}: ${[...found].map(([name, values]) => `${name} ${range(values)}`).join(', ')}`).join(' | ');
}

// ---------- in words ----------

const MAYHEM = 'KIWI'; // the client's name for ARAM: Mayhem
const MODES = new Map([ // the client's name → the wiki's, and ours
  ['ARAM', ['aram', 'ARAM']],
  ['URF', ['urf', 'URF']],
  ['CHERRY', ['ar', 'Arena']],
  ['ONEFORALL', ['ofa', 'One for All']],
  ['ULTBOOK', ['usb', 'Ultimate Spellbook']],
  ['NEXUSBLITZ', ['nb', 'Nexus Blitz']],
]);
const CHANGES = new Map([ // factors, 1.05 for +5%; with `points` (their unit) it is a number to add
  ['dmg_dealt', { name: 'damage dealt' }],
  ['dmg_taken', { name: 'damage taken', lessIsGood: true }],
  ['healing', { name: 'healing' }],
  ['shielding', { name: 'shielding' }],
  ['tenacity', { name: 'tenacity' }],
  ['energyregen_mod', { name: 'energy regeneration' }],
  ['total_as', { name: 'attack speed' }],
  ['ms_mod', { name: 'movement speed' }],
  ['ability_haste', { name: 'ability haste', points: '' }],
]);
const STATS = new Map([['hp', 'health'], ['mp', 'mana'], ['dam', 'attack damage'], ['as', 'attack speed'], ['arm', 'armor'], ['mr', 'magic resistance']]);

function wordsFor(key) { // undefined for a change we do not know
  const [, stat, when] = /^([a-z]+)_(base|lvl)$/.exec(key) || []; // hp_base, hp_lvl, …
  if (!STATS.has(stat)) return CHANGES.get(key);
  return { name: when === 'base' ? `base ${STATS.get(stat)}` : `${STATS.get(stat)} per level`, points: key === 'as_lvl' ? '%' : '' };
}

function inWords([key, value]) {
  const change = wordsFor(key);
  const { name, points, lessIsGood } = change || { name: key.replaceAll('_', ' ') };
  if (typeof value !== 'number') return { text: `${name} ?`, good: null }; // changed, but we cannot say by how much
  if (!change) return value === 0 || value === 1 ? null : { text: `${name} ${value}`, good: null };
  const amount = points === undefined ? Math.round((value - 1) * 1000) / 10 : value;
  if (!amount) return null;
  return { text: `${amount > 0 ? '+' : '−'}${Math.abs(amount)}${points ?? '%'} ${name}`, good: (amount > 0) !== Boolean(lessIsGood) };
}

/** Does this game mode change champions at all, as far as we know? */
export const changesChampions = (mode) => MODES.has(mode) || mode.startsWith(MAYHEM);

/** { label, rows: [{ text, good }] }, no rows if the mode changes nothing; null if we do not know. */
export function balanceFor(tables, champion, mode) {
  const modes = tables.get(champion);
  if (!modes || !changesChampions(mode)) return null;
  const answer = (label, key) => ({ label, rows: Object.entries(modes[key] || {}).map(inWords).filter(Boolean) });
  const listed = (key) => [...tables.values()].some((each) => key in each);
  if (mode.startsWith(MAYHEM)) {
    const own = Object.keys(modes).find((key) => /mayhem|kiwi/i.test(key));
    if (own) return answer('Mayhem', own);
    return listed('aram') ? answer('ARAM values', 'aram') : null;
  }
  const [key, label] = MODES.get(mode);
  return listed(key) ? answer(label, key) : null;
}
