// What tools/films.mjs says of the films that stand beside the page: which no longer fit.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { faultsOf, changeOf, wordOf, wordsOf, marksOf, onBoth, COARSE, SOLVER } from '../tools/films.mjs';
import { isFilmKey } from '../src/film-key.js';
import { streams } from './_film.js';

const list = JSON.parse(fs.readFileSync(new URL('../data/films.json', import.meta.url), 'utf8'));

test('every view of the list has a flow with a time reversal, and no two have the same, nor one on a phone the laptop’s', () => {
  const views = onBoth(list.views), words = views.map(wordOf);
  for (const [i, w] of words.entries()) assert.ok(isFilmKey(w), views[i]);
  assert.equal(new Set(words).size, words.length, views.filter((v, i) => words.indexOf(words[i]) !== i).join(', '));
});

// Until Wed 30 Dec 2026 fifteen of these views asked for two words and more, by the engine: 4∗3, 3∗4, 444, 4∗22 and 22222 by which of two walls that stand equally far came first, o in two colors by which of two slides of the same length did, and ∗442, 4∗2, ∗632, 3∗3, ∗333 and ii by which of the spots that are images of one another had a nozzle.
test('each view asks for its own film in every browser, whichever way the last digits of its sines fall', () => {
  for (const v of list.views) assert.deepEqual(wordsOf(v, wordOf, 16), [list.made.films[v].word], v);
});

test('what no longer fits is said by its view', () => {
  const word = (v) => ({ a: 'e100000000001', b: 'e100000000002', [`a${COARSE}`]: 'ec100000000001', [`b${COARSE}`]: 'ec100000000002' })[v] || '', made = { solver: { 'src/x.js': '1' }, films: Object.fromEntries(onBoth(['a', 'b']).map((v) => [v, { word: word(v) }])) }, views = ['a', 'b'], there = onBoth(views).map((v) => `${word(v)}.bin`), marks = { 'src/x.js': '1' };
  assert.deepEqual(faultsOf({ views, made }, there, marks, word), []);
  const said = (o, files = there, m = marks) => faultsOf({ views, made, ...o }, files, m, word).join('\n');
  assert.match(said({ made: { ...made, films: { ...made.films, b: { word: 'e100000000009' } } } }), /^b: .*others now/);
  assert.match(said({ views: ['a', 'b', 'c'] }), /^c: has no flow/);
  assert.match(said({}, there.filter((f) => f !== 'e100000000002.bin')), /^b: its film is not there/);
  assert.match(said({}, there.slice(0, 3)), /^b on a phone: its film is not there/);
  assert.match(said({ views: ['a'] }), /^e100000000002.bin: no view/);
  assert.match(said({}, there, { 'src/x.js': '2' }), /src\/x\.js/);
  // (a word that hangs on the last digit of a sine)
  const turns = (v) => (v === 'b' && Math.sin(0.7) !== here ? 'e100000000003' : word(v)), here = Math.sin(0.7);
  assert.match(faultsOf({ views, made }, there, marks, turns).join('\n'), /^b: the last digit of a sine decides .*e100000000002 here, e100000000003 in another browser/);
});

test('a film is held against another at the same times of the period', () => {
  const a = streams(24, 24, 72), n = a.data.length / 72, by = 11, b = { ...a, start: a.start + (by * a.period) / 72, data: new Float32Array(a.data.length) };
  for (let s = 0; s < 72; s++) b.data.set(a.data.subarray(n * ((s + by) % 72), n * ((s + by) % 72) + n), n * s);
  assert.ok(changeOf(a, b) < 1e-4, String(changeOf(a, b)));
  assert.ok(changeOf(a, { ...b, start: a.start }) > 0.1);
});

test('the marks are of the solver’s files, and all of these are there', () => {
  assert.deepEqual(Object.keys(marksOf()), SOLVER);
});
