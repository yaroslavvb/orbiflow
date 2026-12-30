// sphere-bands.test.js: a ball's painters lay its bands alike (src/sphere-bands.js). The card's paints the ball's cube, and the chart reads it; the canvas's lays
// every band in the chart itself. Here both paint into canvases that keep what is laid on them, and one place after another is asked which ink it has.
import test from 'node:test';
import assert from 'node:assert/strict';
import { swapGlobals } from './_dom.js';
import { glsl } from './_glsl-lines.js';
import { createTape, createTapeGL } from '../tools/lib/gl-tape.mjs';
import { pick } from '../tools/lib/devices.mjs';
import { createSphereCubemapPass } from '../src/sphere-gl.js';
import { GLOBE_LIGHT_GLSL } from '../src/sphere-gl-shaders.js';
import { globeLightInk } from '../src/marks.js';
import { GLOBE_SHADE_GLSL } from '../src/gl-utils.js';
import { draw, pane, surface } from './support/pane-2d.js';
import { createEuclidDrawer } from '../src/euclid-draw.js';
import { defaultRiemannView, euclidChartGeom, stepRiemannView, unprojectEuclid } from '../src/euclid-chart.js';
import { CUBE_FACES } from '../src/sphere-cube-faces.js';
import { createSpherePainter } from '../src/disc-paint-sphere.js';
import { SPHERE_CHARTS, sphereChartGeom, unprojectSphere, sheetOf, sheetScreen } from '../src/sphere-chart.js';
import { bandRadius, weaveCoats } from '../src/sphere-bands.js';
import { makeModel, parseSignature, applyView } from '../src/model.js';
import { sceneSphere } from '../src/sphere.js';
import { collars } from '../src/pattern.js';
import { printOf } from '../src/prints.js';
import { weave } from '../src/weave.js';
import { weaveStrands } from '../src/weave-strands.js';
import { I3, apply3, dot3, transpose3, cross3, norm3, sub3, combine3, parseHexRgb, rgbToLin } from '../src/gl-math.js';

/** For a canvas that keeps its fills: a stop of a gradient, and the ink [r, g, b, a] that a fill has at a place of it. */
function stopped(t, ink) { this.stops.push([t, parts(ink)]); }
const parts = (ink) => ink.match(/[\d.]+/g).map(Number);
function fillAt(ink, x, y) {
  if (typeof ink === 'string') return parts(ink);
  const t = Math.max(ink.stops[0][0], Math.min(ink.stops.at(-1)[0], ink.at(x, y))), i = Math.max(1, ink.stops.findIndex(([s]) => s >= t)), [[a, was], [b, is]] = [ink.stops[i - 1], ink.stops[i]];
  return was.map((q, k) => q + ((is[k] - q) * (t - a)) / (b - a));
}
const COLORS = ['#0072b2', '#d55e00', '#009e73', '#cc79a7', '#e69f00', '#56b4e9'], GROUND = '#000000', EDGE = '#070b0b';

/** A path that keeps its rounds, each with the box round it. */
class Path {
  rounds = [];
  moveTo(x, y) { this.rounds.push({ pts: [[x, y]], box: [x, x, y, y] }); }
  lineTo(x, y) { const { pts, box } = this.rounds.at(-1); pts.push([x, y]); box[0] = Math.min(box[0], x); box[1] = Math.max(box[1], x); box[2] = Math.min(box[2], y); box[3] = Math.max(box[3], y); }
  quadraticCurveTo(a, b, x, y) { const [u, v] = this.rounds.at(-1).pts.at(-1); this.lineTo((u + 2 * a + x) / 4, (v + 2 * b + y) / 4); this.lineTo(x, y); }
  arc(x, y, r, from, till, back = false) { const TAU = 2 * Math.PI, by = back ? -((((from - till) % TAU) + TAU) % TAU) : (((till - from) % TAU) + TAU) % TAU; for (let i = 0; i <= 60; i++) this.lineTo(x + r * Math.cos(from + (by * i) / 60), y + r * Math.sin(from + (by * i) / 60)); }
  closePath() {}
}
/** A canvas that keeps what is laid on it as paths, in order: { path, ink, wide } (wide: half the pen of a line). */
function keeping() {
  const canvas = { width: 0, height: 0, laid: [], __tapeSource: () => 'canvas' }, state = { canvas, lineWidth: 1, fillStyle: '', strokeStyle: '' };
  // (the ground's own ink over a band is none: as in the gap that a band of the Kagome's clears)
  const lay = (ink, wide) => (path) => { if (path instanceof Path) canvas.laid.push({ path, ink: typeof ink() !== 'string' || ink() === GROUND ? '' : ink(), wide: wide() }); };
  Object.assign(state, { fill: lay(() => state.fillStyle, () => 0), stroke: lay(() => state.strokeStyle, () => state.lineWidth / 2), createRadialGradient: () => ({ addColorStop() {} }) });
  const ctx = new Proxy(state, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
  canvas.getContext = () => ctx;
  return canvas;
}
function isIn(rounds, x, y) {
  let turns = 0;
  for (const { pts, box } of rounds) {
    if (x < box[0] || x > box[1] || y < box[2] || y > box[3]) continue;
    for (let i = 0, [ax, ay] = pts.at(-1); i < pts.length; i++) {
      const [bx, by] = pts[i], side = (bx - ax) * (y - ay) - (x - ax) * (by - ay);
      if (ay <= y && by > y && side > 0) turns++; else if (ay > y && by <= y && side < 0) turns--;
      ax = bx; ay = by;
    }
  }
  return turns !== 0;
}
function isBy(rounds, x, y, wide) {
  return rounds.some(({ pts, box }) => x > box[0] - wide && x < box[1] + wide && y > box[2] - wide && y < box[3] + wide && pts.some(([bx, by], i) => {
    if (!i) return false;
    const [ax, ay] = pts[i - 1], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    return (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2 < wide * wide;
  }));
}
/** The ink on top at that place; '' where nothing is laid. */
const inkAt = (laid, x, y) => laid.findLast(({ path, wide }) => (wide ? isBy(path.rounds, x, y, wide) : isIn(path.rounds, x, y)))?.ink ?? '';

const PRINTS = {
  chain: (m) => ({ collar: collars(m) }), rings: (m) => ({ collar: printOf(m, null, 'rings') }), ripples: (m) => ({ collar: printOf(m, null, 'ripples') }), pebbles: (m) => ({ collar: printOf(m, null, 'pebbles') }),
  weave: (m) => ({ sphereWeave: weave(m) }), kagome: (m) => ({ sphereWeave: weave(m), woven: true }),
  // (as the closed shape wears them: one colour to a strand, all of its edges under all of it)
  strands: (m) => ({ sphereWeave: weaveStrands(m, weave(m)) }), 'strands, kagome': (m) => ({ sphereWeave: weaveStrands(m, weave(m)), woven: true }),
};
/** What each of the two paints of that ball in that chart, as a question: (x, y) => the ink there, null beside the ball. turned: how the ball stands, of its model. */
function painted(sig, print, chart, { width: W, height: H }, zoom, turned = null) {
  const m = makeModel(parseSignature(sig)), page = swapGlobals({ Path2D: Path, document: { createElement: keeping }, window: { devicePixelRatio: 1, matchMedia: () => ({ matches: false }) } });
  assert.ok(applyView(m, '-0.2385222_0.906087_-0.0706005_0.3422413'));
  if (turned) m.st.view = turned(m);
  try {
    const viewS = m.st.view, G = sphereChartGeom(chart, W, H, null, zoom), scene = sceneSphere(m.st), canon = sceneSphere({ ...m.st, view: I3 });
    const o = { kind: 'S', dark: true, ground: GROUND, edge: EDGE, colors: COLORS, collar: [], names: null, marks: false, sel: { cones: new Set() }, zoom, scene, sphereView: viewS, ...PRINTS[print](m) };
    const gl = createTapeGL({ tape: createTape() }), faces = [], put = gl.texImage2D;
    gl.texImage2D = function (target, ...a) { const canvas = a.at(-1), i = target - gl.TEXTURE_CUBE_MAP_POSITIVE_X; if (canvas?.laid && i >= 0 && i < 6) faces[i] = { laid: [...canvas.laid], side: canvas.width }; return put.call(this, target, ...a); };
    assert.ok(createSphereCubemapPass(gl, gl.createVertexArray()).render({ o, canonScene: canon, viewS, W, H, dpr: 1, cx: G.cx, cy: G.cy, Rpx: G.Rpx, RpxBase: G.RpxBase, sphereChart: chart, zoom }));
    const back = transpose3(viewS), byCard = (x, y) => {
      const at = unprojectSphere(G, x, y);
      if (!at) return null;
      const p = apply3(back, at.p), i = CUBE_FACES.reduce((best, f, k) => (dot3(p, f.F) > dot3(p, CUBE_FACES[best].F) ? k : best), 0), { F, R, D } = CUBE_FACES[i], d = dot3(p, F), { laid, side } = faces[i];
      return inkAt(laid, (side / 2) * (1 + dot3(p, R) / d), (side / 2) * (1 + dot3(p, D) / d));
    };
    const canvas = keeping(), painter = createSpherePainter(null), told = { ground: GROUND, edge: EDGE, ink: '#eef7f4', dark: true, isFluid: false, marksOff: true, commaStats: { round: 0, plain: 0 }, markStats: { n: {}, big: {}, dots: 0 } };
    if (chart === 'globe') painter.paintSphereGlobe(canvas.getContext('2d'), { ...told, o, scS: scene, viewS, nS: o.collar.length, W, H, cx: G.cx, cy: G.cy, Rpx: G.Rpx });
    else painter.paintSphereProjected(canvas.getContext('2d'), G, o, told);
    // (at: which place of the ball stands there, as the print has it)
    return { byCard, byCanvas: (x, y) => (unprojectSphere(G, x, y) ? inkAt(canvas.laid, x, y) : null), at: (x, y) => { const q = unprojectSphere(G, x, y); return q && apply3(back, q.p); }, weave: o.sphereWeave, R: bandRadius(G.RpxBase) };
  } finally { page.restore(); }
}
/** Over a net of places, of the whole picture or of `box` of it: how much of them each of the two inks, and at how many of those that either inks the other has no such ink within a px. */
function compared(sig, print, chart, { viewport: size }, zoom = 1, { turned = null, box = [0, 0, size.width, size.height] } = {}) {
  const { byCard, byCanvas } = painted(sig, print, chart, size, zoom, turned), NEAR = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
  let n = 0, card = 0, canvas = 0, other = 0;
  for (let j = 0; j < 36; j++) for (let i = 0; i < 36; i++) {
    const x = box[0] + ((i + 0.5) / 36) * box[2], y = box[1] + ((j + 0.5) / 36) * box[3], a = x > 0 && x < size.width && y > 0 && y < size.height ? byCard(x, y) : null;
    if (a === null) continue;
    const b = byCanvas(x, y);
    n++; card += a !== ''; canvas += b !== '';
    if (a !== b && !NEAR.some(([dx, dy]) => byCard(x + dx, y + dy) === b) && !NEAR.some(([dx, dy]) => byCanvas(x + dx, y + dy) === a)) other++;
  }
  return { card: card / n, canvas: canvas / n, other: other / Math.max(1, card, canvas) };
}
const SCREENS = pick('laptop,ipad-chrome,pixel-10'), told = (r) => `${(100 * r.card).toFixed(1)} % inked by the card, ${(100 * r.canvas).toFixed(1)} by the canvas, ${(100 * r.other).toFixed(0)} % of it another ink`;

for (const chart of SPHERE_CHARTS) test(`${chart}: the canvas lays the bands of every print as wide as the card does, at each of his screens and at every zoom`, (t) => {
  for (const [sig, print] of [['*532', 'chain'], ['33', 'chain'], ['*532', 'weave'], ['432', 'kagome'], ['*532', 'strands'], ['432', 'strands'], ['432', 'strands, kagome'], ['2*2', 'rings'], ['*332', 'ripples'], ['3*2', 'pebbles']]) {
    for (const screen of SCREENS) for (const zoom of screen === SCREENS[0] ? [1, 3] : [1]) {
      const r = compared(sig, print, chart, screen, zoom);
      if (process.env.TOLD) t.diagnostic(`${sig} ${print} on ${screen.id} at ${zoom}: ${told(r)}`);
      if (sig === '33' && zoom > 1) continue;                                          // (so near by there is hardly a band in sight)
      assert.ok(r.card > 0.005 && r.other < 0.03 && Math.abs(r.canvas - r.card) < 0.04 * r.card + 0.003, `${chart}, ${sig} ${print} on ${screen.id} at zoom ${zoom}: ${told(r)}`);
    }
  }
});

test('where the bands of one strand cross they run into one another, in both painters: no edge of the one lies over the other', () => {
  for (const chart of ['globe', 'lambert']) for (const [sig, print] of [['532', 'strands'], ['332', 'strands'], ['532', 'strands, kagome']]) {
    const { width: W, height: H } = SCREENS[0].viewport, { byCard, byCanvas, at, weave: { bands }, R } = painted(sig, print, chart, { width: W, height: H }, 1); let crossed = 0;
    const within = bands.map((b) => 0.85 * weaveCoats(b, print !== 'strands', R).body);
    for (let y = 1; y < H; y += 3) for (let x = 1; x < W; x += 3) {
      // (by the rim of the equal-area disc all the ball's far side lies in a few px, and the canvas has it in short straight pieces)
      const p = Math.hypot(x - W / 2, y - H / 2) < 0.4 * Math.min(W, H) && at(x, y); if (!p) continue;
      const on = bands.filter(({ n }, i) => Math.abs(Math.asin(dot3(n, p))) < within[i]); if (on.length < 2) continue;
      crossed++;
      for (const [painter, ink] of [['the card', byCard(x, y)], ['the canvas', byCanvas(x, y)]]) assert.equal(ink.toLowerCase(), on[0].color.toLowerCase(), `${chart}, ${sig}, ${print}: ${painter} has ${ink} where ${on.length} bands of the strand cross`);
    }
    assert.ok(crossed > 10, `${chart}, ${sig}, ${print}: ${crossed} places`);
  }
});

/** The ball turned so that the middle of the weave's first band goes by that point of it, `off` (radians) to its side, on that heading. */
function goingBy(m, knot, off, heading) {
  const frame = (a, b) => { const c = norm3(combine3(1, b, -dot3(a, b), a)); return [a, c, cross3(a, c)]; };
  const { pts: [q, next] } = weave(m).bands[0], along = norm3(sub3(next, q)), [, e, f] = frame(knot, Math.abs(knot[0]) < 0.5 ? [1, 0, 0] : [0, 1, 0]);
  const from = frame(combine3(Math.cos(off), q, Math.sin(off), norm3(cross3(q, along))), along), to = frame(knot, combine3(Math.cos(heading), e, Math.sin(heading), f));
  return Array.from({ length: 9 }, (_, i) => from.reduce((sum, a, k) => sum + to[k][Math.floor(i / 3)] * a[i % 3], 0));
}
// A strand's copies on the two sides of a knot meet in a line through it. Until Sun 27 Dec 2026 each ended a step before that line, and the ground was seen between them;
// on Mercator's strip a band that has a pole of the ball under it ended in the air, where the pole's whole end of the strip is that band's.
for (const chart of SPHERE_CHARTS.filter(sheetOf)) test(`${chart}: a band that goes over a knot of the sheet covers it, on either side of the knot and on every heading`, (t) => {
  // (the ends of Mercator's strip come into the picture from afar)
  const screen = SCREENS[1], { width: W, height: H } = screen.viewport, zoom = sheetOf(chart).half ? 1 : 0.3, G = sphereChartGeom(chart, W, H, null, zoom);
  for (const [k, knot] of sheetOf(chart).knots.entries()) for (const [print, part, heading] of [['weave', -0.7, 0.3], ['weave', 0.4, 1.9], ['kagome', 0.4, 0.3]]) {
    const off = (m) => part * weaveCoats(weave(m).bands[0], print === 'kagome', bandRadius(G.RpxBase)).body, at = sheetScreen(G, knot);
    const r = compared('*532', print, chart, screen, zoom, { turned: (m) => goingBy(m, knot, off(m), heading), ...(at ? { box: [at[0] - 54, at[1] - 54, 108, 108] } : {}) });
    if (process.env.TOLD) t.diagnostic(`knot ${k}, ${print}, ${part} of the band's half to its side, heading ${heading}: ${told(r)}`);
    assert.ok(r.card > 0.05 && r.other < 0.004, `${chart}, knot ${k}, ${print}, ${part} of the band's half to its side, heading ${heading}: ${told(r)}`);
  }
});

// The card's globe is lit, from the upper left. The canvas's had a shade round another place, darkest at that side of the rim too, and a green gleam on its ground, until Sun 27 Dec 2026: a print pressed on the globe stood flat for 0.2 s and then
// came into relief, its bands at the upper left with 20 % of white where they had 10.
test('globe: the canvas lays on its bands the light that the card does, by night and by day, on a ground of one colour', () => {
  const card = glsl(GLOBE_LIGHT_GLSL, {}), R = 400, m = makeModel(parseSignature('*532')), scene = sceneSphere(m.st);
  for (const dark of [true, false]) {
    const laid = [], fills = [], ways = [], state = {
      globalCompositeOperation: 'source-over', fillStyle: '', save: () => ways.push(state.globalCompositeOperation), restore: () => { state.globalCompositeOperation = ways.pop(); }, fill: () => fills.push(state.fillStyle),
      createRadialGradient: (...at) => ({ at, stops: [], addColorStop(t, ink) { this.stops.push([t, ink.match(/[\d.]+/g).map(Number)]); } }), fillRect: () => laid.push({ way: state.globalCompositeOperation, ...state.fillStyle }),
    }, ctx = new Proxy(state, { get: (o, k) => (k in o ? o[k] : () => {}) });
    createSpherePainter(null).paintSphereGlobe(ctx, { o: { kind: 'S', dark, colors: COLORS, collar: [], names: null, marks: false, sel: { cones: new Set() }, zoom: 1, scene }, scS: scene, viewS: m.st.view, nS: 0, W: 900, H: 900, cx: 450, cy: 450, Rpx: R, dark, ground: GROUND, edge: EDGE, ink: '#eef7f4', isFluid: false, marksOff: true });
    assert.deepEqual([fills, laid.map((l) => l.way)], [[GROUND], ['color-dodge', 'source-over']]);
    // (what the canvas makes of a colour of the screen there: the shine divides it by what is left of one, the shade is so much black)
    const canvas = (rgb, x, y) => laid.reduce((c, { way, at, stops }) => {
      const t = Math.min(1, Math.hypot(450 + R * x - at[0], 450 - R * y - at[1]) / at[5]), i = Math.max(1, stops.findIndex(([s]) => s >= t)), [[a, was], [b, is]] = t > stops.at(-1)[0] ? [stops.at(-1), [2, stops.at(-1)[1]]] : [stops[i - 1], stops[i]];
      const much = was.map((v, k) => v + ((is[k] - v) * Math.max(0, t - a)) / (b - a)); return way === 'source-over' ? c.map((v) => v * (1 - much[3])) : c.map((v) => Math.min(1, v / (1 - much[0] / 255)));
    }, rgb);
    for (const ink of COLORS) {
      const rgb = parseHexRgb(ink); let n = 0, all = 0;
      for (let i = -12; i <= 12; i++) for (let j = -12; j <= 12; j++) {
        const x = i / 12.3, y = j / 12.3; if (Math.hypot(x, y) > 0.985) continue;
        const a = rgbToLin(canvas(rgb, x, y)), b = card('applyGlobeLighting', rgbToLin(rgb), [R * x, R * y], [0, 0], R, rgbToLin(parseHexRgb(globeLightInk(dark))), dark ? 1 : 0), far = a.reduce((sum, v, k) => sum + Math.abs(v - b[k]) / 3, 0);
        n++; all += far; assert.ok(far < 0.045, `${ink}, ${dark ? 'night' : 'day'}, at ${x.toFixed(2)}, ${y.toFixed(2)}: ${a.map((v) => v.toFixed(3))} on the canvas and ${b.map((v) => v.toFixed(3))} by the card`);
      }
      assert.ok(all / n < 0.02, `${ink}, ${dark ? 'night' : 'day'}: ${((100 * all) / n).toFixed(1)} % of white apart on the average`);
    }
  }
});

// And Riemann's sphere of the plane has one shade, by night and by day. The canvas has the first pictures after a press, while the card's programs are made: it had a law of its own until Tue 29 Dec 2026, a third of black at the limb by night and a seventh by
// day and none of the light at the upper left, and the ball grew lighter as the card came, by 7 of 255 on the average and by 16 beside the limb (QUEUE.md, item 65).
test('Riemann\'s sphere: the canvas lays on what is painted there the shade that the card does, by night and by day, a ball that is far larger than the picture among them', (t) => {
  const [W, H] = [900, 700], HALF = [128, 128, 128], page = swapGlobals({ Path2D: Path }); t.after(() => page.restore());
  for (const dark of [true, false]) for (const zoom of [1, 3, 3e4]) {
    const G = euclidChartGeom('riemann', W, H, { zoom, riemannView: stepRiemannView(defaultRiemannView('wallpaper', 'riemann'), [0, 0], [0.2, -0.1]) }), laid = [], ways = [], state = {
      globalCompositeOperation: 'source-over', fillStyle: '', save: () => ways.push(state.globalCompositeOperation), restore: () => { state.globalCompositeOperation = ways.pop(); },
      createRadialGradient: (x, y, a, u, v, b) => ({ at: (p, q) => (Math.hypot(p - u, q - v) - a) / (b - a), stops: [], addColorStop: stopped }), createLinearGradient: (x, y, u, v) => ({ at: (p, q) => ((p - x) * (u - x) + (q - y) * (v - y)) / ((u - x) ** 2 + (v - y) ** 2), stops: [], addColorStop: stopped }),
      fillRect: () => laid.push({ way: state.globalCompositeOperation, ink: state.fillStyle }),
    };
    createEuclidDrawer(null)(new Proxy(state, { get: (o, k) => (k in o ? o[k] : () => {}) }), { euclidGeom: G, W, H, dark, ground: '#101010', marksOff: true, colors: [], names: [], scene: { cones: [], lines: [] } });
    // (what is over the ground: of the first fill, which is that, nothing is asked)
    const shade = laid.filter(({ ink }) => ink !== '#101010'), card = glsl(`float shade(vec3 pScreen) { return ${GLOBE_SHADE_GLSL}; }`, {});
    let far = 0, n = 0;
    for (let i = 0.5; i < 30; i++) for (let j = 0.5; j < 24; j++) {
      const x = (i * W) / 30, y = (j * H) / 24, u = (x - G.cx) / G.Rpx, v = (G.cy - y) / G.Rpx, r2 = u * u + v * v; if (r2 > 0.99) continue;
      const [is] = shade.reduce((c, { way, ink }) => { const [r, g, b, a = 1] = fillAt(ink, x, y); return way === 'color-dodge' ? c.map((q, k) => Math.min(255, q / (1 - (a * [r, g, b][k]) / 255))) : c.map((q, k) => q + (([r, g, b][k]) - q) * a); }, HALF);
      far = Math.max(far, Math.abs(is - 128 * card('shade', [u, v, Math.sqrt(1 - r2)]))); n++;
    }
    assert.ok(n > 200 && far < 1, `${dark ? 'by night' : 'by day'}, at ${zoom} times: ${far.toFixed(1)} of 255 from the card's on a gray, at ${n} places`);
  }
});

// The card has one piece of the plane's own picture and lays it on the ball, so that a band is larger in the middle and smaller by the rim, and thin where it runs along the rim. The canvas held Voronoi's to its px on the plane until Tue 29 Dec 2026: on 442
// they were half as wide in the middle of Riemann's sphere for the first pictures after a press, and doubled as the card came; on the projective disc they were up to 1.9 times as wide halfway out. (The pens of a print go by twelfths, and past there the chart bends
// too much over a band for its two sides to be told from its middle)
test('Riemann\'s sphere and the projective disc: a band of the Voronoi is as wide in the canvas\'s picture as on the plane, wherever the chart lays it and whichever way it runs', (t) => {
  const W = 900, H = 700, P = pane(t, W, H); let seen = 0;
  for (const chart of ['riemann', 'proj']) for (const sig of ['442', '632', 'o', '2222', '∗442']) for (const zoom of [1, 3]) {
    const S = surface(sig), { strokes } = draw(P, S, chart, { marks: false, collar: collars(S.m, undefined, S.feats.map(() => 0)) }, zoom), G = P.D.euclidGeom(), flat = P.D.scaleE / P.D.zoom, on = (x, y) => unprojectEuclid(G, x, y)?.z;
    // (as the card's piece has it: 0.15 of a unit, and no wider than 11 px on the plane as it opens)
    const own = Math.min(0.15, 11 / flat); let n = 0;
    for (const { row, ink, width } of strokes) if (ink === '#8899aa') for (let i = 1; i < row.length; i++) {
      const [ax, ay] = row[i - 1], [bx, by] = row[i], long = Math.hypot(bx - ax, by - ay), x = 0.5 * (ax + bx), y = 0.5 * (ay + by), far = Math.hypot(x - G.cx, y - G.cy) / G.Rpx;
      if (!(long > 1.5) || far > 0.6 || width < 2 || x < 0 || x > W || y < 0 || y > H) continue;
      // (a px to either side of the stretch, for the chart bends over the width of a band)
      const u = [-(by - ay) / long, (bx - ax) / long], p = on(x + u[0], y + u[1]), q = on(x - u[0], y - u[1]), across = (Math.hypot(p[0] - q[0], p[1] - q[1]) / 2) * width;
      assert.ok(across > 0.9 * own && across < 1.17 * own, `${sig} on the ${chart} at ${zoom} times, ${far.toFixed(2)} of the way out: ${across.toFixed(3)} of a unit across, ${own.toFixed(3)} on the plane`); n++;
    }
    assert.ok(n > 10, `${sig} on the ${chart} at ${zoom} times: ${n} stretches`); seen += n;
  }
  assert.ok(seen > 2000, `${seen} stretches`);
});

test('and the marks of a flat chart have the same inks and pens under the canvas\'s picture as over the card\'s, by night and by day', () => {
  const m = makeModel(parseSignature('*532')), { viewport: { width: W, height: H } } = SCREENS[1], seen = [];
  const page = swapGlobals({ Path2D: Path, document: { createElement: keeping }, window: { devicePixelRatio: 1, matchMedia: () => ({ matches: false }) } });
  try {
    for (const chart of SPHERE_CHARTS.filter((c) => c !== 'globe')) for (const dark of [true, false]) {
      const G = sphereChartGeom(chart, W, H, null, 1), viewS = m.st.view, scene = sceneSphere(m.st), canon = sceneSphere({ ...m.st, view: I3 });
      const o = { kind: 'S', dark, colors: COLORS, collar: [], names: null, marks: true, sel: { cones: new Set() }, zoom: 1, scene, sphereView: viewS, orders: [5, 3, 2] };
      const told = () => ({ ground: GROUND, edge: EDGE, ink: '#eef7f4', dark, marksOff: false, commaStats: { round: 0, plain: 0 }, markStats: { n: {}, big: {}, dots: 0 } }), lines = (canvas) => canvas.laid.filter(({ wide }) => wide).map(({ ink, wide }) => `${ink} ${2 * wide}`);
      const under = keeping(), over = keeping();
      createSpherePainter(null).paintSphereProjected(under.getContext('2d'), G, o, { ...told(), isFluid: false });
      createSpherePainter(null).paintSphereGLOverlay(over.getContext('2d'), { ...told(), o, refSc: canon, useViewOnRef: true, viewS, nS: 3, sphereChart: chart, G, W, H, cx: G.cx, cy: G.cy, Rpx: G.Rpx, skipMarksDraw: false, hasNamesS: false });
      assert.ok(lines(under).length >= 1 || chart === 'peirce', `${chart}: the mirrors are there`);
      // (Peirce's square keeps them on a canvas of one period over a fluid, a hair wider: 1.15 px)
      if (chart !== 'peirce') assert.deepEqual(lines(under), lines(over), `${chart}, ${dark ? 'night' : 'day'}`);
      else assert.ok(lines(under).every((l) => l.startsWith(dark ? 'rgba(210,222,232,0.44)' : 'rgba(50,64,82,0.4)')), `${chart}: ${lines(under)}`);
      seen.push(...lines(under));
    }
  } finally { page.restore(); }
  assert.ok(seen.length >= 12);
});
