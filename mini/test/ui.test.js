// ui/. What the parts of the page ask of the icons and the style sheets. How they look
// and answer to a hand is for a real browser, see test/mini-*.browser.mjs in the
// repository.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { charts } from '../charts.js';
import { icon } from '../ui/icons.js';

const root = new URL('../', import.meta.url);
const files = ['ui.js', ...readdirSync(new URL('ui/', root)).map((name) => 'ui/' + name)];
const read = (type) =>
  files
    .filter((name) => name.endsWith(type))
    .map((name) => readFileSync(new URL(name, root), 'utf8'))
    .join('\n');

test('every icon that the page asks for is drawn, and no two charts share one', (t) => {
  // Draw none, only read its markup.
  globalThis.document = { createRange: () => ({ createContextualFragment: (markup) => markup }) };
  t.after(() => delete globalThis.document);
  const asked = Array.from(read('.js').matchAll(/\bicon\('(\w+)'/g), ([, name]) => name);
  assert.ok(asked.length > 5);
  for (const name of [...asked, ...charts.map((c) => c.id)])
    assert.doesNotThrow(() => icon(name), `no icon ${name}`);
  const drawn = new Map(charts.map((c) => [c.id, icon(c.id)]));
  assert.equal(new Set(drawn.values()).size, drawn.size);
});

test('every rule of a style sheet dresses something that the page makes', () => {
  const code = read('.js');
  const selectors = read('.css')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .match(/[^{};]+(?=\{)/g)
    .join();
  const names = new Set(selectors.match(/(?<=[.#])[a-z][\w-]*/gi));
  assert.ok(names.size > 40);
  for (const name of names) assert.match(code, new RegExp(`[.#'"]${name}(?![\\w-])`), name);
});
