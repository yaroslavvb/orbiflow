// The programs of the pattern's painters are put together out of parts that many of them share. A part that calls a function which one of its programs has not is a program that no card builds, and with one of the strands' missing the whole pattern
// is the 2D painter's: so it was on the joined tree of Mon 28 Dec 2026, where one lane had given the widths of the lines a question about a place of the plane (`proj`), and another had taken those widths into the fill of a cusp, which has no such
// function. Each lane by itself was right, and no error was logged. Here every text that these files hand to the card is read whole, in plain Node (test/_glsl-card.js): each name in it said before it is used, and each call of a function that is there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { shader } from './_glsl-card.js';

const FILES = ['chain-gl-shaders', 'chain-gl-sheets', 'chain-gl-kept', 'chain-gl-deep', 'domain-gl-shaders'];

test('every text that the pattern\'s painters hand to the card calls functions that it has', async () => {
  const bad = []; let read = 0;
  for (const file of FILES) for (const [name, text] of Object.entries(await import(`../src/${file}.js`))) {
    if (typeof text !== 'string' || !/void main\(\)/.test(text)) continue;
    read++;
    try { shader(text); } catch (err) { bad.push(`${file}.js, ${name}: ${err.message}`); }
  }
  assert.deepEqual(bad, []);
  assert.ok(read > 30, `${read} texts read`);
});
