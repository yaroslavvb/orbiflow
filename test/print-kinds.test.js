// The prints' table (src/print-kinds.js): every print in one family, the lists that other files keep of some of them,
// and which prints a surface has (src/print-on.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PRINTS, HOME_PRINT, FN_PRINT, SURFACE_PRINT, FIGURE_PRINT, engineDraws, figured, isWoven, isFlow, isStrands, jetsLike, enginePrint, figureStyle, entryOf, poorOnFrieze, printIn, programmeOf, usesClockCopies, usesScrollLayout, takesTc } from '../src/print-kinds.js';
import { rosetteFlows, defaultPrintOf, noPrintOn, canUseFnPrint } from '../src/print-on.js';
import { MOTIFS } from '../src/motifs.js';
import { CELL_PRINTS } from '../src/prints.js';
import { makeModel, parseSignature } from '../src/model.js';

const on = (sig) => makeModel(parseSignature(sig));
const listed = [...fs.readFileSync(new URL('../src/page.template.html', import.meta.url), 'utf8').matchAll(/class="print-opt"[^>]*data-print="([a-z]+)"/g)].map((m) => m[1]);

test('each print has one row, and the lists that other files keep are among them', () => {
  assert.equal(new Set(PRINTS).size, PRINTS.length);
  for (const kind of [...MOTIFS, ...CELL_PRINTS, ...listed, HOME_PRINT, FN_PRINT, SURFACE_PRINT, FIGURE_PRINT]) assert.ok(PRINTS.includes(kind), kind);
  for (const kind of PRINTS) assert.ok(PRINTS.includes(entryOf(kind)) && PRINTS.includes(enginePrint(kind)) && PRINTS.includes(figureStyle(kind)), kind);
});

test('a print has one family of the five', () => {
  const families = (kind) => [figured, isWoven, isFlow, isStrands, usesScrollLayout].filter((is) => is(kind)).length;
  assert.deepEqual(PRINTS.filter((kind) => families(kind) !== 1), []);
  assert.deepEqual(PRINTS.filter(usesScrollLayout), ['scrolls', 'clocks', 'draw']);
  assert.deepEqual(PRINTS.filter(usesClockCopies), ['scrolls', 'clocks'], 'Draw lays what he drew');
  assert.deepEqual(PRINTS.filter(takesTc), ['scrolls', 'jets', 'fields', 'clocks', 'draw']);
  assert.deepEqual(PRINTS.filter(figured), ['commas', 'pinwheels', 'drops']);
  assert.deepEqual(PRINTS.filter(isWoven), ['weave', 'kagome']);
  assert.deepEqual(PRINTS.filter(isFlow), ['fluid', 'jets', 'fields', 'waves']);
  assert.deepEqual(PRINTS.filter(jetsLike), ['jets', 'fields', 'waves'], 'the Waves and the Ripples have the Jets\' place');
  assert.deepEqual(PRINTS.filter((kind) => enginePrint(kind) !== kind), ['fields', 'waves']);
  // (and to the loop each of the two is the Jets, with what runs in their seat told apart. The word `waves` is the Ripples', whatever the page calls the other)
  assert.deepEqual(['jets', 'fields', 'waves', 'fluid', 'clocks', undefined].map(programmeOf), ['jets', 'fields', 'waves', 'jets', 'jets', 'jets']);
  assert.deepEqual(PRINTS.filter((kind) => isFlow(kind) && !engineDraws(kind)), PRINTS.filter((kind) => programmeOf(kind) !== 'jets'), 'they have renderers of their own');
  assert.deepEqual([printIn('waves'), printIn('fields')], ['waves', 'fields']);
  assert.ok(isStrands('geodesics') && isStrands(undefined), 'a name with no row is drawn as the chain');
});

test('the prints a surface has: the Pants where it has pairs of pants, and on a rosette the figures, Draw, and what moves where the fluid has a piece', () => {
  const missing = (sig) => PRINTS.filter((kind) => noPrintOn(on(sig), kind));
  assert.deepEqual(missing('3333'), ['checker'], 'whose tile has sides that are no mirrors');
  assert.deepEqual(missing('*3333'), [], 'and one that has all');
  assert.deepEqual(missing('333'), ['pants', 'checker'], 'a wallpaper group');
  assert.deepEqual(missing('532'), ['pants', 'checker'], 'a round one');
  assert.deepEqual(missing('22i'), ['pants', 'checker'], 'a frieze');
  const still = ['chain', 'weave', 'kagome', 'pebbles', 'rings', 'ripples', 'quotient', 'pants', 'checker'];
  assert.ok(rosetteFlows(on('7.')) && !rosetteFlows(on('(13).')) && !rosetteFlows(on('*7.')) && !rosetteFlows(on('333')));
  assert.deepEqual(missing('7.'), still, 'a rosette of seven');
  assert.deepEqual(missing('(13).'), [...still, 'fluid', 'jets', 'fields', 'waves', 'clocks'], 'and of thirteen, which the fluid has no piece of');
});

test('the print a surface opens in, and where the Pebbles can stand in for it', () => {
  assert.deepEqual(['3333', '333', '532', '22i', '7.', '(13).'].map((sig) => defaultPrintOf(on(sig))), ['chain', 'chain', 'chain', 'scrolls', 'jets', 'scrolls']);
  assert.deepEqual(['3333', '333', '532', '22i', '7.'].map((sig) => canUseFnPrint(on(sig))), [true, true, true, false, false]);
  assert.deepEqual(PRINTS.filter(poorOnFrieze), ['chain', 'weave', 'kagome', 'pebbles', 'rings', 'ripples', 'quotient', 'pants', 'checker']);
});
