import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { lookThemes, lookDecos } from '../src/looks.js';

const src = new URL('../src/', import.meta.url);
const css = await readFile(new URL('styles.css', src), 'utf8');
const files = new Set(await readdir(new URL('looks/', src)));

test('every hand-drawn picture the styles name is in src/looks', () => {
  const named = [...css.matchAll(/url\("\/looks\/([^"]+)"\)/g)].map(match => match[1]);
  assert.ok(named.length > 20);
  for (const name of named) assert.ok(files.has(name), `${name} is missing`);
});

test('every theme and decoration still has a style, so worn and bought items keep showing', () => {
  for (const theme of lookThemes) assert.match(css, new RegExp(`\\.lt-${theme.id}\\b`), theme.id);
  for (const item of lookDecos) assert.match(css, new RegExp(`\\.deco-${item.id}\\b`), item.id);
});

test('the still pictures for reduced motion have no animation left in them', async () => {
  for (const name of files) {
    if (!name.endsWith('-still.svg')) continue;
    const text = await readFile(new URL(`looks/${name}`, src), 'utf8');
    assert.doesNotMatch(text, /<animate/, name);
  }
});
