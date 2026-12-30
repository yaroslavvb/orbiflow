// The programs of the page's painters are put together out of parts that many of them share. A part that calls a function which one of its programs has not is a program that no card builds, and with one of the strands' missing the whole pattern
// is the 2D painter's: so it was on the joined tree of Mon 28 Dec 2026, where one lane had given the widths of the lines a question about a place of the plane (`proj`), and another had taken those widths into the fill of a cusp, which has no such
// function. Each lane by itself was right, and no error was logged. Here every text that a file of src/ hands to the card is read whole, in plain Node (test/_glsl-card.js): each name in it said before it is used, and each call of a function that is there.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { shader } from './_glsl-card.js';

const SRC = new URL('../src/', import.meta.url), isText = (v) => typeof v === 'string' && /void\s+main\s*\(/.test(v);
/** The files that have such texts. (The page itself, and what the build writes, have none of their own.) */
const FILES = fs.readdirSync(SRC).filter((f) => f.endsWith('.js') && f !== 'page.js' && !f.endsWith('-data.js') && isText(fs.readFileSync(new URL(f, SRC), 'utf8'))).sort();
/** Those that use what the reader in Node does not know: whole numbers of the card's own kind and its shifts, isnan, inverse, centroid, and the older language of `varying`. All of them were built by a real card that day. */
const NOT_READ = new Set([
  'clocks-ball-gl.js BALL_FS', 'clocks-shutter-gl.js FRAG', 'fidelity-math.js TC_INK_FS', 'fluid-gl-ink.js INK_E_FS', 'fluid-gl-ink.js INK_E_VS', 'fluid-gl-ink.js INK_H_FS', 'fluid-gl-ink.js INK_H_VS',
  'fluid-gl-ink.js INK_H_RIBBON_FS', 'fluid-gl-ink.js INK_H_RIBBON_VS',
  'gl3-printed.js PRINTED_VERTEX', 'open-plain.js PLAIN_VERTEX',
]);

test('every text that the page\'s painters hand to the card calls functions that it has', async () => {
  const bad = [], unread = new Set(); let read = 0;
  for (const file of FILES) for (const [name, text] of Object.entries(await import(new URL(file, SRC)))) {
    if (!isText(text)) continue;
    try { shader(text); read++; } catch (err) { if (NOT_READ.has(`${file} ${name}`)) unread.add(`${file} ${name}`); else bad.push(`${file}, ${name}: ${err.message.slice(0, 300)}`); }
  }
  assert.deepEqual(bad, []);
  assert.deepEqual([...NOT_READ].filter((name) => !unread.has(name)), [], 'these can be read now, or are gone: take them off the list');
  assert.ok(read > 150, `${read} texts read`);
});
