// What a ball's maps have on a 2D canvas is traced once for as long as the ball is not turned: the dashes of its mirrors and glides, its marks, and the scrolls of the Clocks and the Scrolls. A picture of a motion lays it by one call for each place,
// and it is the picture that one drawn there at rest has; a picture at rest has every point as the page works it out. Until Tue 29 Dec 2026 all of it was laid point by point in every copy of the ball, in every picture: 85,000 calls a picture of
// Lee's triangle on his laptop, 219,000 of Peirce's square on his phone (his note of that day, 16:44: "it's a little, uh, jittery right now"; QUEUE.md, item 70).
import test from 'node:test';
import assert from 'node:assert/strict';
import { baseFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { makeModel, parseSignature } from '../src/model.js';
import * as MARKS from '../src/sphere-marks.js';
import { createSpherePainter } from '../src/disc-paint-sphere.js';
import { createClocksView } from '../src/clocks-view.js';
import { SPHERE_CHARTS, isSheetChart, sphereChartGeom } from '../src/sphere-chart.js';
import { sceneSphere } from '../src/sphere.js';
import { markGrown } from '../src/marks.js';
import { swapGlobals } from './_dom.js';
import { Path, calls, isIn, windsAbout } from './support/path.js';

const W = 443, H = 620, noop = () => {};
/** The surface that a chart is tried with: Lambert's disc is of a ball with no inversion. */
const nameFor = (chart) => (chart === 'lambert' ? '532' : '*532'), ballOf = (chart) => makeModel(parseSignature(nameFor(chart)));
/** A canvas that keeps what is filled and stroked, [{ rows, ink, alpha, odd (by the even-odd rule) }…] in order, and counts its own calls with those of the paths. */
function canvas() {
  const st = { globalAlpha: 1, lineWidth: 1, fillStyle: '', strokeStyle: '', globalCompositeOperation: 'source-over' }, got = { fills: [], strokes: [] }; let own = new Path();
  const lay = (list, ink) => (...a) => { calls.n++; list.push({ rows: (a[0] instanceof Path ? a[0] : own).rows, ink: st[ink], alpha: st.globalAlpha, odd: a.at(-1) === 'evenodd' }); };
  const ctx = new Proxy({ fill: lay(got.fills, 'fillStyle'), stroke: lay(got.strokes, 'strokeStyle'), beginPath: () => { calls.n++; own = new Path(); }, measureText: () => ({ width: 9 }), createRadialGradient: () => ({ addColorStop: noop }) }, {
    get: (o, k) => (k in o ? o[k] : k in st ? st[k] : typeof own[k] === 'function' ? (...a) => own[k](...a) : (...a) => { calls.n++; return a[-1]; }), set: (o, k, v) => { st[k] = v; return true; },
  });
  return { ctx, got };
}
/** How far the points of the one are from the same of the other: rows in one order. */
const between = (row, other) => (row.length !== other.length ? Infinity : row.reduce((n, [x, y], k) => Math.max(n, Math.abs(x - other[k][0]), Math.abs(y - other[k][1])), 0));
const apart = (a, b) => (a.length !== b.length ? Infinity : a.reduce((m, row, i) => Math.max(m, between(row, b[i])), 0));
/** Is any of a row in the picture, or a line's width beside it? */
const inSight = (row) => row.some(([x, y]) => x > -1 && x < W + 1 && y > -1 && y < H + 1);
/** Each row of the one that is in sight has its twin in the other, in whatever order: the farthest that one of them is from it. */
const farthest = (a, b) => a.filter(inSight).reduce((most, row) => Math.max(most, b.reduce((best, other) => (Math.abs(other[0][0] - row[0][0]) + Math.abs(other[0][1] - row[0][1]) < 0.01 ? Math.min(best, between(row, other)) : best), Infinity)), 0);

/** The mirrors, glides and marks of a ball on a map, as every fluid and every print with a canvas of its own has them: → draw(pan, zoom, rest), what was laid and in how many calls. */
function overlay(chart) {
  const m = ballOf(chart), scene = sceneSphere(m.st), painter = createSpherePainter(null);
  return (pan, zoom, rest = false) => {
    const G = sphereChartGeom(chart, W, H, pan, zoom), { ctx, got } = canvas();
    calls.n = 0;
    // (the page hands over a list of collars that is a new one with every picture, and empty: page-draw2-sphere.js)
    const o = { kind: 'S', dark: true, colors: ['#0072b2', '#d55e00', '#009e73'], collar: [], names: null, marks: true, sel: { cones: new Set() }, zoom, scene, sphereView: m.st.view, orders: [5, 3, 2], fluid: true, rest, underPaint: noop }, told = { ground: '#000000', edge: '#070b0b', ink: '#eef7f4', dark: true, isFluid: true, marksOff: false, rim: false, commaStats: { round: 0, plain: 0 }, markStats: { n: {}, big: {}, dots: 0 } };
    if (chart === 'globe') painter.paintSphereGlobe(ctx, { ...told, o, scS: scene, viewS: m.st.view, nS: 3, W, H, cx: G.cx, cy: G.cy, Rpx: G.Rpx }); else painter.paintSphereProjected(ctx, G, o, told);
    return { ...got, n: calls.n };
  };
}

test('the dashes and the marks of a ball are laid by one call each once they are traced: under a slide of every sheet, and as the ball grows; and each point is where a picture at rest has it', (t) => {
  const page = swapGlobals({ Path2D: Path }); t.after(() => page.restore());
  for (const chart of SPHERE_CHARTS) {
    const sheet = isSheetChart(chart), to = sheet ? [[0.31, -0.17], 1] : [[0, 0], 1.02], draw = overlay(chart), stands = overlay(chart)(...to, true), dashes = stands.strokes[0]?.rows.length ?? 0;
    draw([0, 0], 1); const then = draw(...to);
    for (const list of ['fills', 'strokes']) { assert.equal(then[list].length, stands[list].length, `${chart}: as many ${list}`); then[list].forEach((one, i) => assert.ok(apart(one.rows, stands[list][i].rows) < 1e-6, `${chart}, ${list} ${i}: ${apart(one.rows, stands[list][i].rows)} px apart`)); }
    // (the picture that stands in the end is worked out where it stands, to the last bit, whatever went before it)
    const after = draw(...to, true);
    for (const list of ['fills', 'strokes']) after[list].forEach((one, i) => assert.equal(apart(one.rows, stands[list][i].rows), 0, `${chart}, at rest after a motion: ${list} ${i}`));
    if (chart === 'lambert') continue;                              // (a ball with no mirrors)
    assert.ok(dashes > 60, `${chart}: ${dashes} dashes`);
    // (the flat maps of all of the ball but the sheets bend each dash by how large it is there: those are traced)
    if (sheet || chart === 'globe') assert.ok(then.n < 700, `${chart}: ${then.n} calls for ${dashes} dashes, and ${stands.n} for the picture at rest`);
  }
});

/** The mirrors and the marks of the globe over a card's picture: the ball's own circles, the same ones however it is turned: → draw(turn, zoom, rest). */
function overACard() {
  const scene = sceneSphere({ ...ballOf('globe').st, view: [1, 0, 0, 0, 1, 0, 0, 0, 1] }), painter = createSpherePainter(null);
  return (viewS, zoom, rest = false) => {
    const G = sphereChartGeom('globe', W, H, [0, 0], zoom), { ctx, got } = canvas(), o = { kind: 'S', dark: true, colors: ['#0072b2', '#d55e00', '#009e73'], marks: true, sel: { cones: new Set() }, zoom, orders: [5, 3, 2], rest };
    painter.paintSphereGLOverlay(ctx, { o, refSc: scene, marksRefSc: null, useViewOnRef: true, viewS, nS: 3, sphereChart: 'globe', G, W, H, cx: G.cx, cy: G.cy, Rpx: G.Rpx, dark: true, ground: '#000000', edge: '#070b0b', ink: '#eef7f4', skipMarksDraw: false, hasNamesS: false, rim: false });
    return got;
  };
}
test('the dashes of a globe over a card\'s picture turn with the ball, and are laid in more pieces once they are long', (t) => {
  const page = swapGlobals({ Path2D: Path }); t.after(() => page.restore());
  const draw = overACard(), pieces = [];
  for (const [turn, zoom] of [[0.41, 1], [0.45, 1], [0.45, 1.6], [0.45, 4], [0.5, 4], [0.5, 1]]) {
    const then = draw(turned(turn, 0.23), zoom), stands = overACard()(turned(turn, 0.23), zoom, true);
    for (const list of ['fills', 'strokes']) then[list].forEach((one, i) => assert.ok(apart(one.rows, stands[list][i].rows) < 1e-6, `turned by ${turn}, ${zoom} times as large: ${list} ${i}, ${apart(one.rows, stands[list][i].rows)} px apart`));
    pieces.push(then.strokes[0].rows.length);
  }
  assert.ok(pieces[2] > 1.9 * pieces[1] && pieces[3] > 1.9 * pieces[2], `${pieces} pieces`);
});

test('the square that is kept of the dashes and the marks of Peirce\'s map is laid once in a motion, however far that goes, and once more, point by point, where it comes to rest', (t) => {
  const { ctx, got } = canvas(), page = swapGlobals({ Path2D: Path, document: { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, addEventListener: noop }) } }); t.after(() => page.restore());
  const draw = overlay('peirce'), laid = (by, ...step) => { got.fills.length = got.strokes.length = 0; by(...step); return [...got.strokes, ...got.fills]; };
  assert.ok(laid(draw, [0, 0], 1).length > 2);
  for (const pan of [[0.1, 0], [0.7, -0.4]]) assert.equal(laid(draw, pan, 1).length, 0, 'a slide lays none of it');
  const stands = laid(overlay('peirce'), [0.7, -0.4], 1, true), after = laid(draw, [0.7, -0.4], 1, true);
  assert.equal(after.length, stands.length); after.forEach((one, i) => assert.equal(apart(one.rows, stands[i].rows), 0, `at rest after a motion: ${i}`));
  assert.equal(laid(draw, [0.7, -0.4], 1, true).length, 0, 'and that stands');
});

test('a mark that is laid by one call has the outline it had point by point, of every order, with the line round it', (t) => {
  const page = swapGlobals({ Path2D: Path }); t.after(() => page.restore());
  const { appendSphereMark, layMark } = MARKS;
  for (const n of [2, 3, 4, 5, 6, 7, 9, 12, 1]) for (const [r, axes, grown] of [[7.5, [1, 0, 0, 1], null], [4.2, [0.6, 0.8, -0.8, 0.6], markGrown(n, 0.3)], [11, [0.3, 0.1, -0.2, 0.9], [1.2, 1.4]]]) {
    const one = new Path(), other = new Path();
    layMark(one, n, 311.5, 87.25, r, axes, grown); appendSphereMark(other, n, 311.5, 87.25, r, axes, grown);
    assert.ok(apart(one.rows, other.rows) < 1e-9, `order ${n}: ${apart(one.rows, other.rows)} px apart`);
  }
});

/** The Clocks or the Scrolls of a ball on its own 2D canvas, the Clocks held at a time: → draw(view, pan, zoom, t, rest), and draw.to(chart, name) puts another ball there, or another map. */
function scrolls(chart, still, name = nameFor(chart)) {
  let m = null, base = null, is = '';
  const to = (map, one) => { chart = map; if (one !== is) { is = one; m = makeModel(parseSignature(one)); base = baseFluidDomain(m); } }, M = () => picToDomMatrix(m, base).M, { ctx, got } = canvas(), cv = { hidden: true, width: 0, height: 0, style: {}, getContext: () => ctx, parentElement: null };
  let G = null, isShown = true;
  to(chart, name);
  const disc = { kind: 'S', get zoom() { return G.zoom; }, get sphereChart() { return chart; }, sphereGeom: () => G, toScreen: () => null, rect: () => ({ width: W, height: H }) }, view = createClocksView({ canvas: cv, getModel: () => m, getBase: () => base, getPlan: () => null, getDisc: () => disc, dark: () => true, foldedToPiece: M, rawToPiece: M, isShown: () => isShown });
  view.setOn(true, still);
  return Object.assign((turn, pan, zoom, at, rest = false) => {
    m.st.view = turn; G = sphereChartGeom(chart, W, H, pan, zoom);
    // (its time is set out of sight: in sight a print that is stopped draws the picture that stands once more)
    isShown = false; if (!still) view.pause(true, at); isShown = true;
    got.fills.length = got.strokes.length = 0; calls.n = 0; view.sync({ kind: 'S', rest });
    return { fills: got.fills.slice(), strokes: got.strokes.slice(), n: calls.n, drawn: view.state().drawn, G };
  }, { to });
}
const turned = (a, b) => { const [c, s, d, e] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)]; return [d, 0, e, s * e, c, -s * d, -c * e, s, c * d]; };
/** Do two fills of one ink cover the same places? Asked at so many by a rule. */
function covered(a, b, words) {
  for (let i = 0; i < 300; i++) { const x = (i * 0.7548776662 % 1) * W, y = (i * 0.5698402910 % 1) * H; assert.equal(isIn(a.rows, x, y, a.odd), isIn(b.rows, x, y, b.odd), `${words} at ${x.toFixed(1)}, ${y.toFixed(1)}`); }
}
/** The one is the picture that the other is: the same inks, the same places filled, and each outline that is in sight where the other has it. */
function alike(one, other, words) {
  assert.equal(one.drawn, other.drawn, `${words}: as many scrolls`);
  assert.deepEqual([one.fills, one.strokes].map((l) => l.map((x) => x.ink)), [other.fills, other.strokes].map((l) => l.map((x) => x.ink)), `${words}: the same inks`);
  one.fills.forEach((x, i) => covered(x, other.fills[i], `${words}: fill ${i}`));
  one.strokes.forEach(({ rows }, i) => { const { rows: twins } = other.strokes[i], far = Math.max(farthest(rows, twins), farthest(twins, rows)); assert.ok(far < 2e-3, `${words}: outline ${i}, ${far} px apart`); });
}
const PAGE = () => ({ Path2D: Path, requestAnimationFrame: () => 1, cancelAnimationFrame: noop, getComputedStyle: () => ({ backgroundColor: 'rgb(20, 20, 24)' }), document: { createElement: () => { const { ctx } = canvas(); return { width: 0, height: 0, getContext: () => ctx, addEventListener: noop }; } } });
const WAY = turned(0.41, 0.23);

for (const still of [true, false]) test(`the ${still ? 'Scrolls' : 'Clocks'} of a ball that only grows, or whose sheet slides, are laid by a tenth of the calls or so, on every map; and it is the picture that stands there at rest`, (t) => {
  const page = swapGlobals(PAGE()); t.after(() => page.restore());
  for (const chart of SPHERE_CHARTS) {
    // (what stands by a knot of a sheet is a hair of a pixel larger than it is, and so traced anew at each size: there the last step is a slide, and elsewhere the ball grows in it)
    const draw = scrolls(chart, still), at = (k) => 0.9 + k / 60, last = [WAY, [0.09, 0.04], isSheetChart(chart) ? 1.05 : 1.07, at(4)], words = `${chart}, ${still ? 'Scrolls' : 'Clocks'}`;
    for (const [k, pan, zoom] of [[0, [0, 0], 1], [1, [0.01, 0], 1.001], [2, [0.02, 0.01], 1.01], [3, [0.05, 0.02], 1.05]]) draw(WAY, pan, zoom, at(k));
    const then = draw(...last), stands = scrolls(chart, still)(...last, true);
    assert.ok(then.drawn > 20, `${words}: ${then.drawn} scrolls`);
    alike(then, stands, words);
    // (a front that goes is traced where it stands: the more of all there is the smaller the scrolls are)
    assert.ok(then.n < (still ? 0.1 : 0.5) * stands.n, `${words}: ${then.n} calls, and ${stands.n} for the picture at rest`);
    const after = draw(...last, true);
    for (const list of ['fills', 'strokes']) after[list].forEach((one, i) => assert.equal(apart(one.rows, stands[list][i].rows), 0, `${words}, at rest after a motion: ${list} ${i}`));
  }
});

test('on a ball that turns the full part of a scroll of the still print is its empty one, not traced once more, and a scroll out of the picture is not traced at all', (t) => {
  const page = swapGlobals(PAGE()); t.after(() => page.restore());
  for (const chart of ['stereo', 'mercator', 'lee', 'lambert']) {
    const draw = scrolls(chart, true), n = [0, 1, 2].map((k) => draw(turned(0.41 + 0.02 * k, 0.23), [0, 0], 1).n), curves = draw(turned(0.5, 0.23), [0, 0], 1).strokes.flatMap((x) => x.rows).reduce((m, r) => m + r.bent, 0);
    // (some 2.1 of them for a curve; and 2.5 on Mercator's strip as it opens in this upright pane since Wed 30 Dec 2026, a third larger and in a tenth fewer calls: more of its scrolls stand at the sides, and half of such a one is beside the picture)
    assert.ok(Math.min(...n) < 2.6 * curves, `${chart}: ${n} calls a picture for ${curves} curves of its outlines`);
  }
  for (const chart of SPHERE_CHARTS) for (const still of [true, false]) {
    const near = [turned(0.45, 0.23), [0, 0], 3, 0.9], draw = scrolls(chart, still), words = `${chart}, ${still ? 'Scrolls' : 'Clocks'}, close by`;
    draw(WAY, [0, 0], 3, 0.9); const then = draw(...near), stands = scrolls(chart, still)(...near, true);
    alike(then, stands, words);
    // (a sheet has always left out the copies that are not in sight)
    if (!isSheetChart(chart)) assert.ok(then.n < 0.5 * stands.n, `${words}: ${then.n} calls, and ${stands.n} for the picture at rest`);
  }
});

test('a ball that is put on another map, and another ball on that map, has its own scrolls in the next picture', (t) => {
  const page = swapGlobals(PAGE()); t.after(() => page.restore());
  // (the globe, the projective disc and the equal-area one are of one size: only the name of the map tells what was kept of the one from what the other has)
  for (const still of [true, false]) for (const rest of [false, true]) {
    const draw = scrolls('globe', still, '*532');
    for (const [chart, name] of [['globe', '*532'], ['projdisc', '*532'], ['globe', '*532'], ['globe', '*432'], ['stereo', '*432'], ['peirce', '*432'], ['peirce', '*332'], ['globe', '532'], ['lambert', '532']]) {
      draw.to(chart, name);
      alike(draw(WAY, [0, 0], 1, 0.9, rest), scrolls(chart, still, name)(WAY, [0, 0], 1, 0.9, true), `${name}, ${chart}, ${still ? 'Scrolls' : 'Clocks'}, ${rest ? 'at rest' : 'in a motion'}`);
    }
  }
});

test('a scroll that the stereographic map tears by its far point is torn in a motion where it is at rest, at whatever size it was traced', (t) => {
  const page = swapGlobals(PAGE()); t.after(() => page.restore());
  for (const [name, a, b, ...zooms] of [['33', 0.973, -0.713, 0.6, 1.8], ['222', 5.378, -1.278, 0.6, 1.2], ['*222', 4.258, 0.821, 0.4, 0.8]]) {
    const draw = scrolls('stereo', false, name), way = turned(a, b);
    for (const zoom of zooms) alike(draw(way, [0, 0], zoom, 0.9), scrolls('stereo', false, name)(way, [0, 0], zoom, 0.9, true), `${name}, ${zoom} times as large`);
  }
});

test('a scroll that lies over the point of the ball farthest from the eye is laid as itself and not as all that is outside it: on the globe, its full part too, and on the stereographic map, that goes on round this point for ever', (t) => {
  const page = swapGlobals(PAGE()); t.after(() => page.restore());
  const inks = ({ fills }, x, y) => [...new Set(fills.filter((f) => isIn(f.rows, x, y, f.odd)).map((f) => f.ink))].sort().join();
  // (`round`: the full part of one goes over the globe's far point. In the others the map's own lies in a piece of one, which took the whole window until Wed 30 Dec 2026)
  for (const [name, a, b, at, round] of [['33', 0.41, 1.43, 1.9, true], ['2x', 0.41, 5.03, 0.4, true], ['1*', 2.81, 0.23, 1.9, true], ['*', 0.41, 3.83, 1.9, true], ['33', 3.86, 1.47, 1.1], ['222', 5.561, -0.578, 0.9], ['223', 3.353, 0.793, 0.9], ['432', 5.277, -0.292, 0.9], ['332', 4.042, 0.068, 2], ['*222', 3.701, -0.829, 0.9]]) for (const rest of [true, false]) {
    const step = [turned(a, b), [0, 0], 1, at], globe = scrolls('globe', false, name)(...step, rest), flat = scrolls('stereo', false, name)(...step, rest);
    if (round) assert.ok(globe.fills.filter((f) => f.odd).length > 1, `${name}: the full part of one goes over the far point`);
    let otherwise = 0;
    // (places of the half that is turned to the eye, as far from one another as may be)
    for (let i = 0; i < 400; i++) {
      const r = 0.97 * Math.sqrt((i + 0.5) / 400), u = r * Math.cos(2.4 * i), v = r * Math.sin(2.4 * i), k = flat.G.S / (1 + Math.sqrt(1 - r * r));
      if (inks(globe, globe.G.cx + globe.G.Rpx * u, globe.G.cy - globe.G.Rpx * v) !== inks(flat, flat.G.cx + k * u, flat.G.cy - k * v)) otherwise++;
    }
    assert.ok(otherwise < 4, `${name} turned by ${a}, ${b}, ${rest ? 'at rest' : 'in a motion'}: another ink at ${otherwise} of 400 places`);
    // (… and of a globe of a few px, whose scrolls are laid by their size)
    if (round) assert.ok(scrolls('globe', false, name)(turned(a, b), [0, 0], 0.03, at, rest).fills.some((f) => f.odd), `${name} on a globe of six px`);
  }
});

test('the full part of a scroll is traced in one piece in a picture that stands altogether, however often that is painted, and in a motion in parts that are kept; and by the rim of the equal-area disc none folds over itself', (t) => {
  const page = swapGlobals(PAGE()); t.after(() => page.restore());
  const step = [turned(2.18, -1.01), [0, 0], 1, 1.1], full = (pic) => pic.fills.at(-1).rows, draw = scrolls('lambert', false, '432'), stands = scrolls('lambert', false, '432'), first = full(stands(...step, true));
  for (let k = 0; k < 4; k++) assert.equal(apart(full(stands(...step, true)), first), 0, `painted once more, ${k}`);
  const folds = (row) => { const xs = row.map((p) => p[0]), ys = row.map((p) => p[1]), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], ways = Array.from({ length: 600 }, (_, i) => windsAbout([row], x0 + (x1 - x0) * (i * 0.7548776662 % 1), y0 + (y1 - y0) * (i * 0.5698402910 % 1))); return Math.min(...ways) < 0 && Math.max(...ways) > 0; };
  let then = null; for (let k = 0; k < 4; k++) then = full(draw(...step));
  // (some did, until Wed 30 Dec 2026, where a line from the one side of a band to the other was the chord of a wide arc: clocks-far.js)
  assert.ok(!first.some(folds) && !then.some(folds) && then.length > 1.5 * first.length, `${first.filter(folds).length} of ${first.length} fold, and there are ${then.length} pieces in a motion`);
});
