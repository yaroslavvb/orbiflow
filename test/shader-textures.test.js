// How many textures one shader may read. WebGL 2 promises sixteen, and his Pixel 10 has thirteen: on Tue 29 Dec 2026, 16:44, Orbiflow Mini, whose Jets read sixteen where time runs backwards, answered there "Fragment shader texture image units
// count exceeds MAX_TEXTURE_IMAGE_UNITS(13)" in place of its opening view (Hub #648). The full app's most were eleven that day, by this count and by what Chrome links over 72 views. A card refuses such a program without a word on the page
// (QUEUE.md, item 58), so it is held here: what a text of src/ says that it reads, used or not. Where more are wanted, they are the layers of one: `uWinds`, src/fluid-walk-shaders.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const MOST = 13, SRC = new URL('../src/', import.meta.url), isText = (v) => typeof v === 'string' && /void\s+main\s*\(/.test(v);
const DECLARED = /uniform\s+(?:(?:lowp|mediump|highp)\s+)?[iu]?sampler\w+\s+([^;]+);/g;

/** The textures that a shader's text declares: each of a list counts as so many. NaN: a list as long as nobody can tell from the text. */
function texturesOf(text) {
  const plain = text.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const long = (n) => Number(n) || Number(plain.match(new RegExp(`(?:#define\\s+${n}\\s+|const\\s+int\\s+${n}\\s*=\\s*)(\\d+)`))?.[1]);
  let sum = 0;
  for (const [, names] of plain.matchAll(DECLARED)) for (const name of names.split(',')) { const list = name.match(/\[\s*(\w+)\s*\]/); sum += list ? long(list[1]) : 1; }
  return sum;
}
/** All the shader texts in what a file hands out: by themselves, in a list or in a record of programs. */
function* textsIn(v, name, deep = 0) {
  if (isText(v)) yield [name, v];
  else if (v && typeof v === 'object' && deep < 4 && (Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype)) for (const [k, w] of Object.entries(v)) yield* textsIn(w, `${name}.${k}`, deep + 1);
}

test('the count takes a list for as many as it holds, names behind one another, and nothing that is said in a remark', () => {
  assert.equal(texturesOf('const int FIVE = 5;\nuniform sampler2D uA, uB;\nuniform highp sampler2DArray uC; // uniform sampler2D uNot;\nuniform sampler2D uD[FIVE];\nuniform sampler2D uE[11];\nuniform float uF;\nvoid main() {}'), 19);
});

test('no shader of the page reads more textures than his phone\'s card has', async () => {
  const over = []; let read = 0, most = 0;
  for (const file of fs.readdirSync(SRC).filter((f) => f.endsWith('.js') && f !== 'page.js' && !f.endsWith('-data.js') && /sampler/.test(fs.readFileSync(new URL(f, SRC), 'utf8'))).sort())
    for (const [name, v] of Object.entries(await import(new URL(file, SRC)))) for (const [at, text] of textsIn(v, name)) {
      const n = texturesOf(text); read++; if (n > most) most = n;
      if (!(n <= MOST)) over.push(`${file}, ${at}: ${n}`);
    }
  assert.deepEqual(over, [], `more than ${MOST} textures in one shader`);
  assert.ok(read > 150 && most >= 10, `${read} texts read, the most textures in one ${most}`);
});
