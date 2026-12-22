// The English version: every Russian piece of interface text in the site's code, and which of them still lack an
// English line in src/i18n-en.js.
//
//   node scripts/i18n.mjs                  — how many strings, how many are missing
//   node scripts/i18n.mjs missing          — the missing ones, one JSON string per line
//   node scripts/i18n.mjs write new.json   — adds { "русский текст": "English text" } lines to src/i18n-en.js,
//                                            drops lines the code no longer has, keeps the order of the code
//
// The page translates what it draws (src/i18n.js): a text node or an attribute whose text is a key here becomes
// its English line; text with values inside («Компьютер «Мак» не в сети») matches a pattern with {0}, {1}.
// Keys come from string literals and from the text runs of template literals, split at HTML tags and at values
// that draw HTML (icons, other parts of the page).
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SOURCES = [
  'src/app.js', 'src/data.js', 'src/page.js', 'src/chat.js', 'src/ads.js', 'src/looks.js', 'src/social.js', 'src/ecosystem.js',
  'src/trust.js', 'src/timeline.js', 'src/publisher.js', 'src/recommend.js', 'src/compress.js', 'src/help.js', 'src/state.js', 'src/lock.js', 'src/clock.js', 'src/bugs.js', 'src/bug-player.js', 'src/money.js', 'src/wallet.js', 'src/mini.js', 'src/phone-files.js', 'src/phone.js', 'src/linux.js', 'src/linux-tasks.js', 'src/linux-git.js',
  'server/index.mjs', 'server/admin.mjs', 'server/ai.mjs', 'server/boxes.mjs', 'server/cloud.mjs', 'server/linkpreview.mjs',
  'server/notify.mjs', 'server/oauth.mjs', 'server/payments.mjs', 'server/mail.mjs', 'server/triage.mjs', 'server/visits.mjs', 'server/linux.mjs', 'server/money.mjs', 'server/wisp.mjs', 'agent/prostim-agent.mjs'
];
export const CYRILLIC = /[А-Яа-яЁё]/;

// Reads a JS file into its strings: { kind: 'string', value } and { kind: 'template', parts: [text, expr, text, …] }.
export function scan(code) {
  const found = [];
  let index = 0;
  let last = '';            // the last significant character or word outside strings, to tell a regex from a division
  let level = 0;            // brackets open across the whole file
  let quiet = null;         // inside console.log(…) and the like: text for the terminal, not for the page
  const keep = item => { if (quiet === null) found.push(item); };
  const regexBefore = /^(?:[(,=:[!&|?{};+\-*%<>~^]|return|typeof|case|do|else|in|of|new|delete|void|throw|yield|await|=>)?$/;
  function readQuoted(quote) {
    let value = '';
    index += 1;
    while (index < code.length && code[index] !== quote) {
      if (code[index] === '\\') { value += unescape(code.slice(index, index + 2), code, index); index += escapeLength(code, index); continue; }
      value += code[index];
      index += 1;
    }
    index += 1;
    return value;
  }
  function readTemplate() {
    const parts = [''];
    index += 1;
    while (index < code.length && code[index] !== '`') {
      if (code[index] === '\\') { parts[parts.length - 1] += unescape(code.slice(index, index + 2), code, index); index += escapeLength(code, index); continue; }
      if (code[index] === '$' && code[index + 1] === '{') {
        index += 2;
        const start = index;
        readCode('}');
        parts.push(code.slice(start, index), '');
        index += 1;
        continue;
      }
      parts[parts.length - 1] += code[index];
      index += 1;
    }
    index += 1;
    return parts;
  }
  function readRegex() {
    index += 1;
    let inClass = false;
    while (index < code.length) {
      const char = code[index];
      if (char === '\\') { index += 2; continue; }
      if (char === '[') inClass = true;
      else if (char === ']') inClass = false;
      else if (char === '/' && !inClass) break;
      else if (char === '\n') break;
      index += 1;
    }
    index += 1;
    while (/[a-z]/.test(code[index] || '')) index += 1;
  }
  function readCode(until = '') {
    let depth = 0;
    while (index < code.length) {
      const char = code[index];
      if (until && depth === 0 && char === until) return;
      if (char === '/' && code[index + 1] === '/') { index = code.indexOf('\n', index); if (index < 0) index = code.length; continue; }
      if (char === '/' && code[index + 1] === '*') { index = code.indexOf('*/', index + 2) + 2; if (index < 2) index = code.length; continue; }
      if (char === '"' || char === "'") { const value = readQuoted(char); if (CYRILLIC.test(value)) keep({ kind: 'string', value }); last = 'x'; continue; }
      if (char === '`') { const parts = readTemplate(); if (parts.some((part, at) => at % 2 === 0 && CYRILLIC.test(part))) keep({ kind: 'template', parts }); last = 'x'; continue; }
      if (char === '/') {
        if (regexBefore.test(last)) { readRegex(); last = 'x'; continue; }
        index += 1; last = '/'; continue;
      }
      if (char === '{' || char === '(' || char === '[') { depth += 1; level += 1; }
      if (char === '}' || char === ')' || char === ']') { depth -= 1; level -= 1; if (quiet !== null && level <= quiet) quiet = null; }
      if (/\s/.test(char)) { index += 1; continue; }
      if (/[\w$]/.test(char)) {
        const start = index;
        while (/[\w$]/.test(code[index] || '')) index += 1;
        last = code.slice(start, index);
        if (last === 'console' && quiet === null && /^\.(?:log|error|warn|info)\(/.test(code.slice(index, index + 8))) quiet = level;
        if (!/^(?:return|typeof|case|do|else|in|of|new|delete|void|throw|yield|await)$/.test(last)) last = 'x';
        continue;
      }
      if (char === '=' && code[index + 1] === '>') { last = '=>'; index += 2; continue; }
      last = ')]}'.includes(char) ? 'x' : char;
      index += 1;
    }
  }
  readCode();
  return found;
}
function escapeLength(code, at) {
  const next = code[at + 1];
  if (next === 'u') return code[at + 2] === '{' ? code.indexOf('}', at) - at + 1 : 6;
  if (next === 'x') return 4;
  return 2;
}
function unescape(pair, code, at) {
  const next = pair[1];
  if (next === 'n') return '\n';
  if (next === 't') return '\t';
  if (next === 'u') { const hex = code[at + 2] === '{' ? code.slice(at + 3, code.indexOf('}', at)) : code.slice(at + 2, at + 6); return String.fromCodePoint(parseInt(hex, 16)); }
  if (next === 'x') return String.fromCharCode(parseInt(code.slice(at + 2, at + 4), 16));
  return next;
}

// A value inside a template that draws HTML (an icon, a part of the page) cuts the text there, like a tag.
const htmlValue = /icon\(|logoMark|Html\b|Html\(|<|\.join\(|\.map\(|avatar|Avatar|chip\(|field\(|label\(|button\(|Button\(|badge|Badge|pill\(|Pill\(|svg|Svg|tile\(|row\(|Row\(|link\(|Link\(|stat\(|section\(|html\b/;
const placeholder = number => `\u0000${number}\u0001`;

// The pieces of interface text in one template: text runs between tags and the Cyrillic values of attributes.
export function templateKeys(parts) {
  let skeleton = '';
  const values = [];
  parts.forEach((part, at) => {
    if (at % 2 === 0) { skeleton += part; return; }
    // Inside a tag a value is an attribute's text; between tags a value that draws HTML ends the run of text.
    const inTag = skeleton.lastIndexOf('<') > skeleton.lastIndexOf('>');
    if (!inTag && htmlValue.test(part.replace(/escapeHtml\(/g, '('))) { skeleton += '\u0002'; return; }
    values.push(part);
    skeleton += placeholder(values.length - 1);
  });
  const keys = [];
  const add = text => {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!CYRILLIC.test(clean.replace(/\u0000\d+\u0001/g, '')) || /[<>]|="/.test(clean)) return;
    let number = 0;
    const map = new Map();
    keys.push(clean.replace(/\u0000(\d+)\u0001/g, (match, id) => { if (!map.has(id)) map.set(id, number++); return `{${map.get(id)}}`; }));
  };
  // Attribute values with Russian text: aria-label, title, placeholder, alt, data-say — also in a piece of a tag
  // that a string starts or ends with.
  skeleton.replace(/\b(?:aria-label|title|placeholder|alt|data-say|data-tip)="([^"<>]*)/g, (match, value) => { add(value); return match; });
  const text = skeleton.replace(/^[^<>]*"\s*\/?>/, '\u0002').replace(/<[a-z][^<>]*$/i, '');
  for (const run of text.split(/<[^<>]*>|\u0002/)) add(run);
  return keys;
}

export async function collectKeys() {
  const keys = new Set();
  // The page shell: the skip link and the labels of index.html.
  for (const key of templateKeys([await readFile(path.join(root, 'src/index.html'), 'utf8')])) keys.add(key);
  for (const file of SOURCES) {
    const code = await readFile(path.join(root, file), 'utf8');
    for (const item of scan(code)) {
      if (item.kind === 'string') {
        // A string with tags in it is HTML too.
        if (/<[a-z/][^<>]*>|="/i.test(item.value)) for (const key of templateKeys([item.value])) keys.add(key);
        else { const clean = item.value.replace(/\s+/g, ' ').trim(); if (CYRILLIC.test(clean)) keys.add(clean); }
      } else for (const key of templateKeys(item.parts)) keys.add(key);
    }
  }
  return [...keys];
}

const holes = text => (text.match(/\{\d+\}/g) || []).sort().join(',');

async function writeDictionary(keys, lines) {
  const out = keys.filter(key => key in lines).map(key => `  ${JSON.stringify(key)}: ${JSON.stringify(lines[key])},`).join('\n');
  await writeFile(path.join(root, 'src/i18n-en.js'), `/* English lines for the Russian interface text of dotop: the key is the text as the code has it, {0}, {1}
   stand for values. Kept in step with the code by \`node scripts/i18n.mjs\` and tests/i18n.test.mjs. */
export const I18N_EN = {
${out}
};
`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const keys = await collectKeys();
  const { I18N_EN: EN = {} } = await import(path.join(root, 'src/i18n-en.js')).catch(() => ({}));
  const missing = keys.filter(key => !(key in EN));
  if (process.argv[2] === 'missing') for (const key of missing) console.log(JSON.stringify(key));
  else if (process.argv[2] === 'write') {
    const added = JSON.parse(await readFile(path.resolve(process.argv[3]), 'utf8'));
    for (const [key, value] of Object.entries(added)) if (holes(key) !== holes(value)) throw new Error(`{n} do not match: ${key} → ${value}`);
    const lines = { ...EN, ...added };
    await writeDictionary(keys, lines);
    console.log(`${keys.filter(key => key in lines).length} lines written, ${keys.filter(key => !(key in lines)).length} still missing, ${Object.keys(lines).filter(key => !keys.includes(key)).length} old ones dropped`);
  } else console.log(`${keys.length} strings, ${missing.length} without English, ${Object.keys(EN).length} in the dictionary`);
}
