// Builds server/geo-blocked.json: the IP ranges of countries where the AI providers behind the cloud mode
// do not offer service. Source: the public allocation lists of the regional internet registries
// (RIPE NCC, APNIC, LACNIC, ARIN, AFRINIC) — who got which addresses, by country. Run it now and then:
//
//   node scripts/geo-blocks.mjs
//
// The output keeps ranges per country, so the server can choose which countries to block (CLOUD_BLOCKED).
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const COUNTRIES = ['RU', 'BY', 'CN', 'KP', 'IR', 'SY', 'CU', 'VE', 'AF', 'MM'];
const SOURCES = [
  'https://ftp.ripe.net/pub/stats/ripencc/delegated-ripencc-extended-latest',
  'https://ftp.apnic.net/stats/apnic/delegated-apnic-extended-latest',
  'https://ftp.lacnic.net/pub/stats/lacnic/delegated-lacnic-extended-latest',
  'https://ftp.arin.net/pub/stats/arin/delegated-arin-extended-latest',
  'https://ftp.afrinic.net/pub/stats/afrinic/delegated-afrinic-extended-latest'
];

const ipv4 = text => text.split('.').reduce((value, part) => value * 256 + Number(part), 0);

function ipv6High(text) {
  const [head, tail = ''] = text.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = [...left, ...Array(8 - left.length - right.length).fill('0'), ...right];
  return BigInt(`0x${groups.slice(0, 4).map(group => group.padStart(4, '0')).join('')}`);
}

function merge(ranges) {
  ranges.sort((left, right) => (left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0));
  const out = [];
  for (const [start, end] of ranges) {
    const last = out[out.length - 1];
    if (last && start <= last[1] + (typeof start === 'bigint' ? 1n : 1)) { if (end > last[1]) last[1] = end; } else out.push([start, end]);
  }
  return out;
}

const found = Object.fromEntries(COUNTRIES.map(code => [code, { v4: [], v6: [] }]));
for (const url of SOURCES) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const text = await response.text();
  let lines = 0;
  for (const line of text.split('\n')) {
    const [, country, type, start, value, , status] = line.split('|');
    if (!found[country] || !['allocated', 'assigned'].includes(status)) continue;
    if (type === 'ipv4') { const from = ipv4(start); found[country].v4.push([from, from + Number(value) - 1]); lines += 1; }
    else if (type === 'ipv6') {
      const prefix = Number(value);
      if (prefix > 64) continue;
      const from = ipv6High(start);
      found[country].v6.push([from, from + (1n << BigInt(64 - prefix)) - 1n]);
      lines += 1;
    }
  }
  console.log(`${url.split('/').pop()}: ${lines} ranges`);
}

const output = { generated: new Date().toISOString().slice(0, 10), source: 'RIR delegated statistics (RIPE NCC, APNIC, LACNIC, ARIN, AFRINIC)', countries: {} };
for (const [code, { v4, v6 }] of Object.entries(found)) {
  output.countries[code] = {
    v4: merge(v4).flat(),
    v6: merge(v6).flat().map(value => value.toString(16).padStart(16, '0'))
  };
  console.log(code, output.countries[code].v4.length / 2, 'v4 ranges,', output.countries[code].v6.length / 2, 'v6 ranges');
}
const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '../server/geo-blocked.json');
await writeFile(file, JSON.stringify(output));
console.log('→', file);
