/* The English version of dotop. The site is written in Russian; with English chosen (Settings → Language), every
   piece of interface text the page draws is looked up in I18N_EN (src/i18n-en.js) and replaced with its English
   line. Text with values inside («Компьютер «Мак» подключён») matches a line with {0}, {1}: the values are kept,
   or translated in turn when they are interface words too.

   The page is translated as it is drawn: watchTranslation() follows the document and translates every text node
   and the aria-label, title, placeholder and alt of every element added or changed, before the browser paints.
   What people write (posts, comments, messages, tasks) is left alone wherever it sits in translate="no", code or
   pre. The server uses translateFor() for e-mails and push notifications in the language of the person.

   Keys come from the code: `node scripts/i18n.mjs missing` lists Russian text without an English line, and a test
   keeps that list empty. The dictionary (i18n-en.js, ~300 KB) is loaded only when English is chosen. */

const CYRILLIC_TEXT = /[А-Яа-яЁё]/;
let uiLanguage = 'ru';
let dictionary = {};
let lookupIndex = null;
const remembered = new Map();

export const uiLang = () => uiLanguage;
export const uiLocale = () => (uiLanguage === 'en' ? 'en-US' : 'ru-RU');
export function setUiLang(lang) {
  uiLanguage = lang === 'en' ? 'en' : 'ru';
}

// The language a new visitor sees: Russian for Russian, Ukrainian, Belarusian and Kazakh browsers, English otherwise
// (and Russian when the browser says nothing).
export function guessLang(languages = []) {
  if (!languages.length) return 'ru';
  return languages.some(item => /^(ru|uk|be|kk)\b/i.test(String(item))) ? 'ru' : 'en';
}

export function useDictionary(lines) {
  dictionary = lines || {};
  lookupIndex = null;
  remembered.clear();
}
export async function loadEnglish() {
  const module = await import('./i18n-en.js');
  useDictionary(module.I18N_EN);
}

const escapeRegex = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function buildIndex() {
  const exact = new Map();
  const byStart = new Map();
  const byEnd = new Map();
  const middle = [];
  const file = (map, key, pattern) => { if (!map.has(key)) map.set(key, []); map.get(key).push(pattern); };
  const lines = Object.entries(dictionary);
  // A pattern the code joins to others («· агент {0}») is also known without its joint.
  for (const [key, value] of Object.entries(dictionary)) {
    if (!/\{\d+\}/.test(key)) continue;
    const bare = key.replace(/^(?:· |, |\. |— )/, '').replace(/(?: ·| —|,)$/, '');
    if (bare !== key && /[А-Яа-яЁё]/.test(bare) && !dictionary[bare]) lines.push([bare, value.replace(/^(?:· |, |\. |— )/, '').replace(/(?: ·| —|,)$/, '')]);
  }
  for (const [key, value] of lines) {
    if (!/\{\d+\}/.test(key)) {
      exact.set(key, value);
      // A piece the code joins to others («· навсегда», «, оценок пока нет») is also known without its joint.
      const bare = key.replace(/^(?:· |, |\. |— )/, '').replace(/(?: ·| —|,)$/, '');
      const bareValue = value.replace(/^(?:· |, |\. |— )/, '').replace(/(?: ·| —|,)$/, '');
      if (bare !== key && bare && !dictionary[bare] && !exact.has(bare)) exact.set(bare, bareValue);
      continue;
    }
    const pieces = key.split(/\{(\d+)\}/);
    const statics = pieces.filter((piece, at) => at % 2 === 0);
    const numbers = pieces.filter((piece, at) => at % 2 === 1);
    // A value that comes twice is the same text both times. A value never cuts a word: next to a letter of the
    // text around it there is no letter of the value («{0} ч{1}» does not read «чтобы» as «ч» + «тобы»).
    const groups = new Map();
    let source = escapeRegex(statics[0]);
    numbers.forEach((number, at) => {
      if (/[A-Za-zА-Яа-яЁё]$/.test(statics[at])) source += '(?![A-Za-zА-Яа-яЁё])';
      source += groups.has(number) ? `\\${groups.get(number)}` : '([\\s\\S]*?)';
      if (!groups.has(number)) groups.set(number, groups.size + 1);
      if (/^[A-Za-zА-Яа-яЁё]/.test(statics[at + 1])) source += '(?<![A-Za-zА-Яа-яЁё])';
      source += escapeRegex(statics[at + 1]);
    });
    // How much Russian the line has around its values: a short one («{0} из {1}») is no proof that text with
    // Russian values the dictionary does not know (somebody's comment) is this line.
    const russian = (statics.join('').match(/[А-Яа-яЁё]/g) || []).length;
    const pattern = { regex: new RegExp(`^${source}$`), groups, value, weight: statics.join('').length, russian };
    const first = statics[0];
    const last = statics.at(-1);
    if (first.length >= 2) file(byStart, first.slice(0, 2), pattern);
    else if (last.length >= 2) file(byEnd, last.slice(-2), pattern);
    else { pattern.needle = statics.reduce((long, piece) => (piece.length > long.length ? piece : long), ''); middle.push(pattern); }
  }
  const heavierFirst = (left, right) => right.weight - left.weight;
  for (const list of [...byStart.values(), ...byEnd.values()]) list.sort(heavierFirst);
  middle.sort(heavierFirst);
  return { exact, byStart, byEnd, middle };
}

function lookup(core, depth) {
  lookupIndex ||= buildIndex();
  const found = lookupIndex.exact.get(core);
  if (found !== undefined) return found;
  if (depth > 3) return null;
  const candidates = [...(lookupIndex.byStart.get(core.slice(0, 2)) || []), ...(lookupIndex.byEnd.get(core.slice(-2)) || []), ...lookupIndex.middle];
  // The first line whose values are all known wins; one with somebody's Russian inside only when none is.
  let partly = null;
  let weak = null;
  for (const pattern of candidates) {
    if (pattern.needle && !core.includes(pattern.needle)) continue;
    const match = pattern.regex.exec(core);
    if (!match) continue;
    const values = new Map();
    let unknownRussian = false;
    let russianValues = false;
    for (const [number, group] of pattern.groups) {
      const value = match[group] ?? '';
      if (!CYRILLIC_TEXT.test(value)) { values.set(number, value); continue; }
      russianValues = true;
      const inner = value.trim();
      const translated = lookup(inner, depth + 1);
      if (translated === null) unknownRussian = true;
      values.set(number, translated === null ? value : value.replace(inner, translated));
    }
    if (unknownRussian && pattern.russian < 8) continue;
    const out = pattern.value.replace(/\{(\d+)\}/g, (all, number) => values.get(number) ?? '');
    // A line with little Russian of its own («{0} ч{1}») whose values are Russian too goes after the parts of a
    // joined line; with plain values («{0} — код dotop», «5 мин») it is the answer.
    if (!unknownRussian && (pattern.russian >= 8 || !russianValues)) return out;
    if (!unknownRussian) weak ??= out;
    else partly ??= out;
  }
  const joined = joinedParts(core, depth, false);
  if (joined !== null) return joined;
  if (weak !== null) return weak;
  if (depth === 0) {
    const named = joinedParts(core, depth, true);
    if (named !== null) return named;
  }
  if (partly !== null) return partly;
  // Russian words next to a value without Russian: «5 минут» → «5 minutes», «Заканчивается Dec 1» → «Ending Dec 1».
  const before = /^([^А-Яа-яЁё]*[^А-Яа-яЁё\s])\s+(\S*[А-Яа-яЁё][\s\S]*)$/.exec(core);
  if (before) {
    const words = lookup(before[2], depth + 1);
    if (words !== null) return `${before[1]} ${words}`;
  }
  const after = /^([\s\S]*[А-Яа-яЁё]\S*)\s+([^А-Яа-яЁё]*[^А-Яа-яЁё\s])$/.exec(core);
  if (after) {
    const words = lookup(after[1], depth + 1);
    if (words !== null) return `${words} ${after[2]}`;
  }
  // A joint in front («, высокое») and a word in small letters («высокое» of «Высокое»).
  const joint = /^(· |, |— |\()([\s\S]+)$/.exec(core);
  if (joint) {
    const rest = lookup(joint[2], depth + 1);
    if (rest !== null) return joint[1] + rest;
  }
  if (/^[а-яё]/.test(core)) {
    const capital = lookup(core[0].toUpperCase() + core.slice(1), depth + 1);
    if (capital !== null) return capital[0].toLowerCase() + capital.slice(1);
  } else if (/^[А-ЯЁ][а-яё]/.test(core)) {
    const small = lookup(core[0].toLowerCase() + core.slice(1), depth + 1);
    if (small !== null) return small[0].toUpperCase() + small.slice(1);
  }
  return null;
}

// Parts joined into one line: «Прототип · Приключение · PC», «4 ядра · 16 ГБ · NVIDIA T4 · 16 ГБ», «помощь: 0».
// The line is cut into runs of parts that are each known (a run may hold several parts: «NVIDIA T4 · 16 ГБ»);
// it changes only when every Russian run is. On the top level only, a line joined with « · » may keep a part
// nobody knows — a name: «Тест скриншотов · не в сети · был 7 ч назад» → «Тест скриншотов · offline · last seen 7 h ago».
function joinedParts(core, depth, keepNames) {
  for (const separator of [' · ', ', ', ' — ', ': ']) {
    if (!core.includes(separator)) continue;
    const parts = core.split(separator);
    if (parts.length > 10) continue;
    const cut = (loose) => {
      let known = 0;
      const runs = from => {
        if (from === parts.length) return [];
        for (let size = Math.min(4, parts.length - from); size >= 1; size -= 1) {
          if (from === 0 && size === parts.length) continue;
          const text = parts.slice(from, from + size).join(separator);
          const russian = CYRILLIC_TEXT.test(text);
          const out = russian ? lookup(text.trim(), depth + 1) : text;
          if (out === null) continue;
          const rest = runs(from + size);
          if (rest !== null) { if (russian) known += 1; return [out, ...rest]; }
        }
        if (!loose) return null;
        const rest = runs(from + 1);
        return rest === null ? null : [parts[from], ...rest];
      };
      const out = runs(0);
      return out !== null && (!loose || known > 0) ? out.join(separator) : null;
    };
    const out = keepNames ? (separator === ' · ' ? cut(true) : null) : cut(false);
    if (out !== null) return out;
  }
  return null;
}

// The English line of a piece of text, or the text itself when there is none (or Russian is chosen).
export function translateFor(lang, text) {
  if (lang !== 'en' || typeof text !== 'string' || !CYRILLIC_TEXT.test(text)) return text;
  const core = text.trim().replace(/\s+/g, ' ');
  let out = remembered.get(core);
  if (out === undefined) {
    out = lookup(core, 0) ?? core;
    if (remembered.size > 5000) remembered.clear();
    remembered.set(core, out);
  }
  if (out === core) return text;
  const lead = /^\s*/.exec(text)[0];
  const tail = /\s*$/.exec(text)[0];
  return lead + out + tail;
}
export const translateText = text => translateFor(uiLanguage, text);

// Russian plural forms in English: one for 1, the «many» form for the rest.
export function pluralFor(lang, count, one, few, many) {
  if (lang === 'en') return translateFor('en', Math.abs(count) === 1 ? one : many);
  const tens = Math.abs(count) % 100;
  const units = tens % 10;
  if (tens > 10 && tens < 20) return many;
  if (units === 1) return one;
  if (units >= 2 && units <= 4) return few;
  return many;
}

/* The page */
const TRANSLATED_ATTRIBUTES = ['aria-label', 'title', 'placeholder', 'alt'];
// What people write is left as it is; a text field's placeholder and label are the interface and get translated,
// only its text (the value) is not.
const LEAVE_ALONE = '[translate="no"], code, pre, script, style';
const LEAVE_TEXT = `${LEAVE_ALONE}, textarea`;

function leftAlone(element, selector = LEAVE_ALONE) {
  return !element || Boolean(element.closest?.(selector));
}

function translateTextNode(node) {
  const text = node.data;
  if (!CYRILLIC_TEXT.test(text) || leftAlone(node.parentElement, LEAVE_TEXT)) return;
  const out = translateText(text);
  if (out !== text) node.data = out;
}

function translateAttributes(element) {
  for (const name of TRANSLATED_ATTRIBUTES) {
    const value = element.getAttribute?.(name);
    if (!value || !CYRILLIC_TEXT.test(value)) continue;
    const out = translateText(value);
    if (out !== value) element.setAttribute(name, out);
  }
}

export function translateTree(root) {
  if (uiLanguage !== 'en' || !root || typeof document === 'undefined' || !document.createTreeWalker) return;
  if (root.nodeType === 3) { translateTextNode(root); return; }
  if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
  if (root.nodeType === 1) {
    if (leftAlone(root)) return;
    translateAttributes(root);
  }
  const walker = document.createTreeWalker(root, 5 /* elements and text */, {
    acceptNode: node => (node.nodeType === 1 && node.matches(LEAVE_ALONE) ? 2 /* reject with children */ : 1)
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === 3) { if (CYRILLIC_TEXT.test(node.data)) translateTextNode(node); }
    else translateAttributes(node);
  }
}

// Follows the page from now on; a change is translated in the same task, before the browser paints it.
export function watchTranslation(root) {
  if (uiLanguage !== 'en' || typeof MutationObserver !== 'function' || !root) return null;
  translateTree(root);
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'characterData') translateTextNode(record.target);
      else if (record.type === 'attributes') { if (!leftAlone(record.target)) translateAttributes(record.target); }
      else for (const node of record.addedNodes) translateTree(node);
    }
  });
  observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: TRANSLATED_ATTRIBUTES });
  return observer;
}
