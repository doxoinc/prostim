// Which country an IP address belongs to — only for the few countries in geo-blocked.json (built by
// scripts/geo-blocks.mjs from the regional registries' allocation lists). Everything else is ''.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const data = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'geo-blocked.json'), 'utf8'));

function table(kind, parse) {
  const rows = [];
  for (const [code, lists] of Object.entries(data.countries)) {
    const flat = lists[kind];
    for (let index = 0; index < flat.length; index += 2) rows.push([parse(flat[index]), parse(flat[index + 1]), code]);
  }
  return rows.sort((left, right) => (left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0));
}

const v4 = table('v4', Number);
const v6 = table('v6', value => BigInt(`0x${value}`));

function find(rows, value) {
  let low = 0;
  let high = rows.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const [start, end, code] = rows[middle];
    if (value < start) high = middle - 1;
    else if (value > end) low = middle + 1;
    else return code;
  }
  return '';
}

function ipv6High(text) {
  const [head, tail = ''] = text.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  if (left.length + right.length > 8 || [...left, ...right].some(group => !/^[0-9a-f]{1,4}$/i.test(group))) return null;
  const groups = [...left, ...Array(8 - left.length - right.length).fill('0'), ...right];
  return BigInt(`0x${groups.slice(0, 4).map(group => group.padStart(4, '0')).join('')}`);
}

export function countryOf(address) {
  const ip = String(address || '').trim().replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, '');
  const dotted = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (dotted) {
    const parts = dotted.slice(1).map(Number);
    if (parts.some(part => part > 255)) return '';
    return find(v4, parts.reduce((value, part) => value * 256 + part, 0));
  }
  if (!ip.includes(':')) return '';
  const high = ipv6High(ip.split('%')[0]);
  return high === null ? '' : find(v6, high);
}

export const geoGenerated = data.generated;
