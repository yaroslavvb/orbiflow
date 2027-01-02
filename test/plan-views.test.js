// The plan of a view (src/plan-views.js): which prints a radial view of the hyperbolic plane draws, and by which
// painter. His ask, Sat 19 Dec 2026: "I want to experiment with views which make it easier to visualize orbifolds,
// with the central tile taking excessive space, such as oooooo ... Give me an option to select some of those."
//
// The table is short, and what it says must be true of the page: a print on it is drawn in a radial view by the
// painter it names, and that painter has the radial projection in its shader; a print off it is one the page shows
// gray in the list of views, takes from no link, and leaves a radial view for when it is chosen. So these tests hold
// (1) the table against every print the page offers, each on one side with its reason; (2) each painter the table
// names against the code that gives it a radial pass; (3) the page against the plan: it asks radialViewDraws in one
// place (page-ask.js, radialRefused), asks that wherever a radial view meets a print, and keeps no list of its own.
// tools/plan-mutate.mjs src/plan-views.js spoils the table one sign at a time, and each spoiling fails here.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { RADIAL_PAINTER, radialPainter, radialViewDraws, radialWorn } from '../src/plan-views.js';
import { PRINTS } from '../src/print-kinds.js';
import { RADIAL_CHARTS } from '../src/radial-chart.js';
import { pageSrc } from './support/page-src.js';

const read = (name) => fs.readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');

/** The prints a radial view draws, with the painter of each: those of the day when the views came (stage 2, Sat 19 Dec 2026), and what has come since. */
const DRAWN = {
  jets: 'fluid', fluid: 'fluid',
  chain: 'strands', commas: 'strands', pinwheels: 'strands', drops: 'strands',
  pebbles: 'strands', rings: 'strands', ripples: 'strands', quotient: 'strands', pants: 'strands',
  // (since Sun 27 Dec 2026: these prints and the log-radial disc are of his short lists, and one threw him out of the other)
  scrolls: 'scrolls', clocks: 'scrolls', weave: 'woven', kagome: 'woven', waves: 'waves', draw: 'strokes',
  // (with the first day of the Waves, Wed 30 Dec 2026)
  fields: 'fields',
  // (with the first day of the Pinwheels, Fri 1 Jan 2027)
  wheels: 'strands',
  // (and the Checkerboard, the same day)
  checker: 'strands',
  triskele: 'strands',
};
/** The prints it does not, each with what its picture is laid out by: the reason it has no radial view yet. None since that day. */
const NOT_DRAWN = {};

test('the table is the prints a radial view draws, each with its painter, and nothing else', () => {
  assert.ok(Object.isFrozen(RADIAL_PAINTER), 'the table is frozen');
  assert.deepEqual({ ...RADIAL_PAINTER }, DRAWN);
  for (const [print, painter] of Object.entries(RADIAL_PAINTER)) assert.ok(['fluid', 'strands', 'scrolls', 'woven', 'waves', 'fields', 'strokes'].includes(painter), `${print}: ${painter} is one of the painters that have a radial pass`);
});

test('every print the page offers is on one side: drawn, or not drawn with its reason', () => {
  assert.deepEqual([...PRINTS].sort(), [...Object.keys(DRAWN), ...Object.keys(NOT_DRAWN)].sort(), 'a print the page gains is put on one side here, with the painter that draws it in a radial view or the reason none does');
  for (const print of PRINTS) {
    assert.equal(radialViewDraws(print), print in DRAWN, print);
    if (!(print in DRAWN)) assert.ok(NOT_DRAWN[print].length > 10, `${print}: its reason`);
  }
});

test('a name that is no print, a name of every record, and no name at all: not drawn', () => {
  for (const x of ['', 'jets~', 'Jets', ' jets', 'toString', 'constructor', 'hasOwnProperty', '__proto__', 'equi', undefined, null, 0, 1, true, {}, [], ['jets']]) assert.equal(radialViewDraws(x), false, String(x));
  assert.equal(radialViewDraws('jets'), true);
  for (const x of [...PRINTS, 'toString', '__proto__', '', undefined, null, {}]) assert.equal(radialPainter(x), DRAWN[typeof x === 'string' && Object.hasOwn(DRAWN, x) ? x : ''] || '', `the painter of ${String(x)}`);
});

// (what the figure wears of a print is drawn out again there: a line that is a px wide whichever way it runs would be several times as wide one way as the other)
test('the Surface wears from an equidistant disc the fluid\'s ink, the strands and the Waves, and not what goes by the px, as the scrolls\' outlines do', () => {
  for (const print of [...PRINTS, '', undefined]) assert.equal(radialWorn(print), ['fluid', 'strands', 'fields'].includes(DRAWN[print]), String(print));
  assert.deepEqual([radialWorn('fields'), radialWorn('waves')], [true, false], 'a wave is as long as the surface has it, and a ring of the Ripples so many px');
  assert.match(read('torus-print.js'), /&& radialWorn\(printKind\) \? radialParam\('equi'\) : 0;/);
});

test('each painter the table names has the radial projection: the fluid\'s display pass, the strands painter\'s shaders, the scrolls\' own, the bands\', the Ripples\' and the Waves\', and Draw its carrier', async () => {
  const painters = new Set(Object.values(RADIAL_PAINTER));
  assert.deepEqual([...painters].sort(), ['fields', 'fluid', 'scrolls', 'strands', 'strokes', 'waves', 'woven']);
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
  // the scrolls: a pixel becomes its point through the view, with how far that goes for a px; and a place of a copy its place on the screen, for the canvas (test/clocks-radial.test.js has what they draw)
  const { FOLD_FS, canFoldPiece } = await import('../src/clocks-fold-gl.js'), { chartGeom } = await import('../src/chart.js');
  assert.match(FOLD_FS, /if \(uChart == 5\) radialPixel\(/, 'clocks-fold-gl.js: a pixel of a radial view');
  for (const chart of RADIAL_CHARTS) assert.ok(canFoldPiece({ kind: 'H', walls: [{}] }, chartGeom(chart, 900, 600)), chart);
  assert.match(read('chart-carrier.js'), /G\.chartId === RADIAL_ID/, 'chart-carrier.js: a point of a copy goes to the screen by the view');
  // the woven bands: a strip along the view's own curves, a pixel that knows how far the edge is there; and the outline of one, for the canvas (test/weave-radial.test.js has what they draw)
  assert.match(strands.WEAVE_VS, /uChart == 5\) \{\n(?:\s*\/\/[^\n]*\n)*[^}]*radialStrip\(/, 'chain-gl-shaders.js: a band\'s strip in a radial view');
  assert.match(strands.WEAVE_FS, /uChart == 5\) \{\n(?:\s*\/\/[^\n]*\n)*\s*vec3 q = radialToQ\(vUv\);/, 'chain-gl-shaders.js: and its pixels');
  assert.match(read('disc-paint-2d.js'), /if \(isRadial\) \{ const pts = radialBand\(/, 'disc-paint-2d.js: a band without WebGL');
  // the Ripples: the picture and its shutter take a pixel to its point by the view, and the shutter a point back (test/waves-gl.test.js has what they draw)
  const { FS_H, BLUR_H } = await import('../src/waves-gl.js');
  for (const text of [FS_H, BLUR_H]) assert.match(text, /if \(uChart == 5\) return radialToQ\(z\);/, 'waves-gl.js: a pixel of a radial view');
  // the Waves: the same lines, for both are made of them, and the shutter is one and the same (pixel-print.js)
  const { FIELD_FS } = await import('../src/field-shaders.js');
  assert.match(FIELD_FS.H, /if \(uChart == 5\) return radialToQ\(z\);/, 'field-shaders.js: a pixel of a radial view');
  assert.match(read('fields-gl.js'), /createPixelPrint\(overlayCanvas, opts, WAVES\)/); assert.match(read('pixel-print.js'), /const BLUR_SOURCES = \{ H: BLUR_H,/);
  assert.match(BLUR_H, /uChart == 5 \? radialFromQ\(qt\)/, 'waves-gl.js: and where its point stood');
  // Draw: a stroke is as wide as the view has it straight across it, and what lies past the rim is cut, on the canvas and by the chip (test/draw-radial.test.js has what they draw)
  assert.match(read('draw-ink.js'), /if \(C\.both\) lean\(\);/); assert.match(read('draw-view.js'), /ctx\.save\(\); cutAtRim\(ctx, pr\);/); assert.match(read('draw-chip.js'), /if \(pr\.C\.both\) pastRim\(/);
  // the folding painter stands aside, so that the strands painter is the one that draws
  assert.match(read('disc.js'), /D\.canUseDomainGL = \(opts\) => \{\n(?:\s*\/\/[^\n]*\n)*\s*if \(D\.kind === 'H' && isRadialChart\(D\.chart\)\) return false;/, 'disc.js: the folding painter is refused in a radial view');
  assert.equal(RADIAL_CHARTS.length, 4, 'the four radial views');
});

test('the page asks the plan in one place, each place a radial view meets a print asks that, and the page keeps no list of its own', () => {
  const page = pageSrc();
  assert.match(page, /^import \{ radialViewDraws \} from '\.\/plan-views\.js';$/m);
  assert.equal((page.match(/radialViewDraws\(/g) || []).length, 1, 'one use of the plan: radialRefused (page-ask.js)');
  assert.match(page, /const radialRefused = \(chart\) => isKind\('H'\) && isRadialChart\(chart\) && !radialViewDraws\(page\.print\.kind\);/);
  assert.doesNotMatch(page, /RADIAL_PRINTS|radialDraws\b/, 'no list or rule of the page\'s own');
  // a view that the print is not drawn in is not taken, and is gray in the list of views; a print that the view does not draw leaves the view
  assert.match(page, /if \(!geometry \|\| radialRefused\(kind\)\) return;/, 'setChart refuses a radial view under a print it does not draw');
  assert.match(page, /const whyNotView = \(chart\) => \(radialRefused\(chart\) \? 'Not with this print' : ''\);/, 'the gray options say why');
  assert.equal((page.match(/whyNot: \(id\) => whyNotView\(id\)/g) || []).length, 1, 'the list of views has them gray, short or long (test/views-list-forms.test.js)');
  assert.match(page, /if \(radialRefused\(page\.view\.chartKind\)\) \{ setChart\('disc', true\);/, 'setPrint goes back to the disc');
  assert.match(page, /if \(radialRefused\(page\.view\.chartKind\)\) \{ page\.view\.chartKind = 'disc';/, 'and so does an address that names both');
});
