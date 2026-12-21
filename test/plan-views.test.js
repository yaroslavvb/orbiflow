// The plan of a view (src/plan-views.js): which prints a radial view of the hyperbolic plane draws, and by which
// painter. His ask, Sat 19 Dec 2026: "I want to experiment with views which make it easier to visualize orbifolds,
// with the central tile taking excessive space, such as oooooo ... Give me an option to select some of those."
//
// The table is short, and what it says must be true of the page: a print on it is drawn in a radial view by the
// painter it names, and that painter has the radial projection in its shader; a print off it is one the page shows
// gray in the view's card, takes from no link, and leaves a radial view for when it is chosen. So these tests hold
// (1) the table against every print the page offers, each on one side with its reason; (2) each painter the table
// names against the code that gives it a radial pass; (3) the page against the plan: it asks radialViewDraws at each
// of its four places and keeps no list of its own. tools/plan-mutate.mjs src/plan-views.js spoils the table one sign
// at a time, and each spoiling fails here.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { RADIAL_PAINTER, radialViewDraws } from '../src/plan-views.js';
import { MOTIFS } from '../src/motifs.js';
import { CELL_PRINTS } from '../src/prints.js';
import { RADIAL_CHARTS } from '../src/radial-chart.js';

const read = (name) => fs.readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');

/** The prints a radial view draws, with the painter of each, as they stood when the views came (stage 2, Sat 19 Dec 2026). */
const DRAWN = {
  jets: 'fluid', fluid: 'fluid',
  chain: 'strands', commas: 'strands', pinwheels: 'strands', drops: 'strands',
  pebbles: 'strands', rings: 'strands', ripples: 'strands', quotient: 'strands', pants: 'strands',
};
/** The prints it does not, each with what its picture is laid out by: the reason it has no radial view yet. */
const NOT_DRAWN = {
  scrolls: 'the scrolls stand on the Clocks\' layer, laid out by the chart there (page.js, clocksView)',
  clocks: 'the Clocks\' own layer and painter',
  weave: 'a shader of its own over the folding painter\'s cell',
  kagome: 'a shader of its own over the folding painter\'s cell',
  waves: 'the Ripples\' own shader, which turns a pixel into its point by the disc\'s map',
  draw: 'Draw lays its strokes out by the chart under the hand',
};

/** The page's own list of prints, read from its text: `const PRINTS = [...]`, with the two lists it spreads. */
function pagePrints() {
  const m = /^const PRINTS = \[([^\]]*)\];$/m.exec(read('page.js'));
  assert.ok(m, 'src/page.js names its prints in one line, const PRINTS = [...]');
  const out = [];
  for (const part of m[1].split(',').map((s) => s.trim()).filter(Boolean)) {
    if (part === '...MOTIFS') out.push(...MOTIFS);
    else if (part === '...CELL_PRINTS') out.push(...CELL_PRINTS);
    else { const q = /^'([a-z]+)'$/.exec(part); assert.ok(q, `a print's name or one of the two lists: ${part}`); out.push(q[1]); }
  }
  return out;
}

test('the table is the prints a radial view draws, each with its painter, and nothing else', () => {
  assert.ok(Object.isFrozen(RADIAL_PAINTER), 'the table is frozen');
  assert.deepEqual({ ...RADIAL_PAINTER }, DRAWN);
  for (const [print, painter] of Object.entries(RADIAL_PAINTER)) assert.ok(painter === 'fluid' || painter === 'strands', `${print}: ${painter} is one of the two painters that have a radial pass`);
});

test('every print the page offers is on one side: drawn, or not drawn with its reason', () => {
  const prints = pagePrints();
  assert.equal(new Set(prints).size, prints.length, 'the page names a print once');
  assert.deepEqual([...prints].sort(), [...Object.keys(DRAWN), ...Object.keys(NOT_DRAWN)].sort(), 'a print the page gains is put on one side here, with the painter that draws it in a radial view or the reason none does');
  for (const print of prints) {
    assert.equal(radialViewDraws(print), print in DRAWN, print);
    if (!(print in DRAWN)) assert.ok(NOT_DRAWN[print].length > 10, `${print}: its reason`);
  }
});

test('a name that is no print, a name of every record, and no name at all: not drawn', () => {
  for (const x of ['', 'jets~', 'Jets', ' jets', 'toString', 'constructor', 'hasOwnProperty', '__proto__', 'equi', undefined, null, 0, 1, true, {}, [], ['jets']]) assert.equal(radialViewDraws(x), false, String(x));
  assert.equal(radialViewDraws('jets'), true);
});

test('each painter the table names has the radial projection: the fluid\'s display pass and the strands painter\'s shaders', async () => {
  const painters = new Set(Object.values(RADIAL_PAINTER));
  assert.deepEqual([...painters].sort(), ['fluid', 'strands']);
  // the fluid: a pixel becomes its point through the view's own map
  const { SCREEN_TO_QPIC_GLSL } = await import('../src/fluid-shaders-display.js');
  assert.match(SCREEN_TO_QPIC_GLSL, /if \(chart == 5\) \{\n(?:\s*\/\/[^\n]*\n)*\s*return radialToQ\(/, 'fluid-shaders-display.js: screenToQPic has the radial view');
  // the strands painter: a vertex goes through proj(), a ribbon's width through the view's two scales, the swirl's blur through its own turn
  const strands = await import('../src/chain-gl-shaders.js');
  const text = read('chain-gl-shaders.js');
  assert.match(text, /const PROJ_GLSL = RADIAL_GLSL \+ `/, 'chain-gl-shaders.js: proj() is written after the radial helpers');
  assert.match(strands.RIBBON_VS, /uChart == 5/, 'chain-gl-shaders.js: a ribbon\'s vertex and width have the radial view');
  assert.match(strands.RIBBON_VS, /radialR\(/, 'chain-gl-shaders.js: proj() lays a vertex out by the view\'s radius');
  assert.match(strands.FLOW_CHART_FS, /radialToQ\(/, 'chain-gl-shaders.js: the moving picture\'s blur follows the radial view');
  // the folding painter stands aside, so that the strands painter is the one that draws
  assert.match(read('disc.js'), /D\.canUseDomainGL = \(opts\) => \{\n(?:\s*\/\/[^\n]*\n)*\s*if \(D\.kind === 'H' && isRadialChart\(D\.chart\)\) return false;/, 'disc.js: the folding painter is refused in a radial view');
  assert.equal(RADIAL_CHARTS.length, 4, 'the four radial views');
});

test('the page asks the plan at each place a radial view meets a print, and keeps no list of its own', () => {
  const page = read('page.js');
  assert.match(page, /^import \{ radialViewDraws \} from '\.\/plan-views\.js';$/m);
  const asks = page.match(/!radialViewDraws\(print\.kind\)/g) || [];
  assert.equal(asks.length, 4, 'setChart, the load, setPrint and the card\'s gray options');
  assert.equal((page.match(/radialViewDraws/g) || []).length, 4 + 2, 'the import, the four asks and one mention in a comment: the page has no other use of it');
  assert.doesNotMatch(page, /RADIAL_PRINTS|radialDraws\b/, 'no list or rule of the page\'s own');
  // a print the views do not draw leaves the view; a view it does not draw is not taken
  assert.match(page, /if \(isHyp && isRadialChart\(kind\) && page\.view\.m && page\.view\.m\.kind === 'H' && !radialViewDraws\(print\.kind\)\) return;/, 'setChart refuses a radial view under a print it does not draw');
  assert.match(page, /if \(page\.view\.m && page\.view\.m\.kind === 'H' && isRadialChart\(page\.view\.chartKind\) && !radialViewDraws\(print\.kind\)\) \{ setChart\('disc', true\);/, 'setPrint goes back to the disc');
});
