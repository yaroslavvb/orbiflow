// picture-middle.test.js — a print that has a canvas of its own keeps what it has laid for as long as the picture stands. Alone on the whole screen the picture has its middle in the window's, and
// else in that of the room beside the controls, while its pane, its zoom and its view are the same: until Thu 24 Dec 2026 the lines of Draw stayed 180 px beside their wheels then, on the laptop and
// the iPad, and so did the Clocks of a ball and of a rosette (src/draw-view.js, src/clocks-view.js), and the Commas of a closed surface, whose pane is asked on the whole page (page-says.test.js).
// On the pane as the page has it (src/disc.js), in every chart of every geometry.
import test from 'node:test';
import assert from 'node:assert/strict';
import { patternOf } from './_open-hand-helpers.js';
import { swapGlobals } from './_dom.js';
import { createClocksView } from '../src/clocks-view.js';
import { createDrawView } from '../src/draw-view.js';
import { foldedItems, makeStroke } from '../src/draw-model.js';
import { baseFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { makeModel, parseSignature } from '../src/model.js';
import { radialViewDraws } from '../src/plan-views.js';
import { RADIAL_CHARTS, isRadialChart, radialParam, resetRadialParams, setRadialParam, startRadialParams } from '../src/radial-chart.js';
import { areaOfState } from '../src/tree.js';

/** Whatever is laid on it is written down, a mark at a time: each begins where the pen is set down, and of a path that is laid its own marks are taken. To a hundredth of a pixel. */
function pen() {
  const marks = [''], say = (v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : ''), stops = () => ({ addColorStop() {} });
  return new Proxy({ marks, measureText: () => ({ width: 14 }), createRadialGradient: stops, createLinearGradient: stops, setTransform() {} }, {
    set: () => true,
    get: (o, name) => o[name] ?? ((...a) => {
      if (a[0]?.marks) marks.push(...a[0].marks, '');
      else if (name === 'moveTo') marks.push(`${a.map(say)}`);
      else marks[marks.length - 1] += ` ${name} ${a.map(say)}`;
    }),
  });
}
swapGlobals({ Path2D: function Path2D() { return pen(); }, getComputedStyle: () => ({ backgroundColor: 'rgb(20, 20, 24)' }) });

const SIZE = [852, 541], BESIDE = 672;                       // (a laptop's window at half its size, and what the controls leave of it)
/** A place by the scroll's own, in the measure of each geometry. */
const near = (kind, q, x, y) => { const a = q[0] + x, b = q[1] + y; if (kind === 'E') return [a, b, 1]; if (kind === 'H') return [a, b, Math.hypot(1, a, b)]; const l = Math.hypot(a, b, q[2]); return [a / l, b / l, q[2] / l]; };
/** One line, drawn by hand, and nothing that moves: the picture that Draw lays once and leaves. */
const line = ({ kind, set }) => ({ ...makeStroke(kind, [[-0.05, 0], [0.04, 0.03], [0.09, -0.02]].flatMap(([x, y]) => near(kind, set.q, x, y)), { ink: 'c0', w: 0.02 }), id: 1 });
const VIEWS = {
  'what the Clocks and the Scrolls have laid': createClocksView,
  // (in no radial view as yet: plan-views.js)
  'what Draw has laid': (deps) => createDrawView({ ...deps, getPicked: () => null, onSet() {}, getItems: (fr) => ({ rev: 1, items: foldedItems({ rev: 1, items: [line(fr)] }, fr.set, fr.locate) }) }),
};
/** That print over the panes it is given: `lay(disc)`, the marks it lays over that one, in no order (which copy is walked to first is not the picture's). */
function printOf(print, m) {
  const ctx = pen(), base = baseFluidDomain(m), canvas = { hidden: true, width: 0, height: 0, style: {}, getContext: (kind) => (kind === '2d' ? ctx : null), parentElement: null }, M = () => picToDomMatrix(m, base).M;
  let disc = null;
  const view = VIEWS[print]({ canvas, getModel: () => m, getBase: () => base, getPlan: () => null, getDisc: () => disc, dark: () => true, foldedToPiece: M, rawToPiece: M });
  return (over) => {
    disc = over; ctx.marks.length = 1;
    view.setOn(true, true); view.sync({ kind: m.kind, rest: true });
    return ctx.marks.slice(1).filter(Boolean).sort();
  };
}
const both = (m, chart) => [BESIDE, SIZE[0]].map((openW) => patternOf(m, { size: SIZE, openW, chart }));
const each = (charts, ...sigs) => charts.flatMap((chart) => sigs.map((sig) => [sig, chart]));
/** Every chart that stands in the middle of the room it has, and those that fill the pane. */
const STAND = [...each(['disc', 'klein', 'log', 'equi', 'area', 'soft'], '3333', '*237', '23i', 'oo'), ...each(['globe', 'projdisc', 'lambert'], '532', '*532', '33'), ...each(['riemann', 'proj'], '632', '2222'), ...each(['plane'], '5.', '*6.'), ...each(['ring'], 'ii')];
const FILL = [...each(['band', 'uhp'], '3333', '*237'), ...each(['stereo', 'mercator'], '532'), ...each(['plane'], '442', 'ii')];

for (const print of Object.keys(VIEWS)) test(`${print} comes along when only the middle of the picture moves, and back again, in every chart`, () => {
  for (const [sig, chart] of STAND) {
    if (isRadialChart(chart) && VIEWS[print] !== createClocksView && !radialViewDraws('draw')) continue;
    const m = makeModel(parseSignature(sig));
    // (a radial view with the number that the surface opens it by, as on the page)
    if (m.kind === 'H') startRadialParams(areaOfState(m.st), true); else resetRadialParams();
    const [beside, alone] = both(m, chart), lay = printOf(print, m), at = `${sig} in ${chart}`;
    assert.ok(Math.abs(alone.cx() - beside.cx() - (SIZE[0] - BESIDE) / 2) < 1 && alone.cy() === beside.cy(), `${at}: the middle goes from ${beside.cx()} to ${alone.cx()}`);
    const first = lay(beside), then = lay(alone);
    assert.ok(first.length > 1, `${at}: ${first.length} marks laid`);
    assert.notDeepEqual(then, first, `${at}: it moves`);
    assert.deepEqual(then, printOf(print, m)(alone), `${at}: as one that was never beside the controls`);
    assert.deepEqual(lay(beside), first, `${at}: and back`);
  }
});
test('and what the Clocks and the Scrolls have laid follows a radial view\'s own number, which its slider moves under the same window, zoom and place', () => {
  const [print] = Object.keys(VIEWS), m = makeModel(parseSignature('3333'));
  for (const chart of RADIAL_CHARTS) {
    startRadialParams(areaOfState(m.st), true);
    const lay = printOf(print, m), [over] = both(m, chart), first = lay(over);
    setRadialParam(chart, radialParam(chart) + 0.5);
    const then = lay(over);
    assert.notDeepEqual(then, first, `${chart}: laid as it was`);
    assert.deepEqual(then, printOf(print, m)(over), `${chart}: as one that never had the other number`);
  }
});
test('and a chart that fills the pane has its middle in the pane\'s, whatever stands beside', () => {
  for (const [sig, chart] of FILL) { const [beside, alone] = both(makeModel(parseSignature(sig)), chart); assert.deepEqual([alone.cx(), alone.cy()], [beside.cx(), beside.cy()], `${sig} in ${chart}`); }
});
