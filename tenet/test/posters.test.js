// Every picture that the tutorial asks for is on the shelf, in the shape in which it is shown, and nothing else is there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { FILMS, STRIPS, stripFile } from '../tutorial/films.js';
import { RECIPES } from '../tutorial/recipes.js';

const shelf = new URL('../tutorial/posters/', import.meta.url), want = new Map(); // a picture's name, and its width over its height
for (const [id, { shape }] of Object.entries(FILMS)) { want.set(id, shape[0]); want.set(`${id}-s`, shape[1]); }
for (const wrap of ['take', 'loop']) want.set(`block-${wrap}`, 1 - 2 * FILMS.block.trim[2]);
for (const [id, { at, shape, cut, rows }] of Object.entries(STRIPS)) rows.forEach((_, r) => at.forEach((_t, c) => want.set(stripFile(id, r, c), (cut[2] * shape) / cut[3])));
for (const { id } of RECIPES) want.set(`recipe-${id}`, 1);

/** The width of a WebP over its height. */
function shapeOf(name) {
  const b = readFileSync(new URL(`${name}.webp`, shelf)), kind = b.toString('latin1', 12, 16), two = (i) => b.readUInt16LE(i) & 0x3fff;
  if (kind === 'VP8 ') return two(26) / two(28);
  if (kind === 'VP8L') { const v = b.readUInt32LE(21); return ((v & 0x3fff) + 1) / (((v >>> 14) & 0x3fff) + 1); }
  return (1 + b.readUIntLE(24, 3)) / (1 + b.readUIntLE(27, 3));
}
test('the shelf holds the pictures that the page asks for, and no other', () => {
  assert.deepEqual(readdirSync(shelf).filter((f) => !f.startsWith('.')).sort(), [...want.keys()].map((name) => `${name}.webp`).sort());
});
test('each has the shape in which it is shown', () => {
  const wrong = [...want].map(([name, shape]) => [name, shapeOf(name), shape]).filter(([, is, shape]) => Math.abs(is / shape - 1) > 0.012);
  assert.deepEqual(wrong, [], 'made for another cut: run node tenet/tutorial/posters.mjs');
});
