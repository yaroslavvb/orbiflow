// line-steps.test.js — a line that the 2D canvas lays in steps (src/line-steps.js) is as wide at each place as a copy of the surface has the room for there, by the page's own measure of a copy (marks.js, screenScaleAt).
//
// The file has that measure in formulas of its own for the charts in which a surface has very many stretches, and the card has it in GLSL (test/marks-large.test.js holds that one): the three have to agree, or a line is wider in one painter's picture than in the next one's and changes as a hand comes down.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chartGeom } from '../src/chart.js';
import { euclidChartGeom } from '../src/euclid-chart.js';
import { enterDeepFromChart } from '../src/hyp-deep-zoom.js';
import { steppedPath } from '../src/line-steps.js';
import { screenScaleAt } from '../src/marks.js';
import { swapGlobals } from './_dom.js';

/** A path as the stretches that are laid into it, [x, y, u, v] from one place to the next. */
class Path {
  constructor() { this.at = null; this.laid = []; }
  moveTo(x, y) { this.at = [x, y]; }
  lineTo(x, y) { this.laid.push([...this.at, x, y]); this.at = [x, y]; }
  quadraticCurveTo(a, b, x, y) { const [p, q] = this.at; for (let i = 1; i <= 64; i++) { const t = i / 64, u = 1 - t; this.lineTo(u * u * p + 2 * u * t * a + t * t * x, u * u * q + 2 * u * t * b + t * t * y); } }
  arc(x, y, r, from, to, back) { assert.ok(Math.hypot(this.at[0] - x - r * Math.cos(from), this.at[1] - y - r * Math.sin(from)) < 1e-6, 'an arc begins where the pen stands'); assert.ok(back ? to <= from : to >= from); for (let i = 1; i <= 96; i++) { const a = from + ((to - from) * i) / 96; this.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); } }
}
/** What is stroked of a stepped path: [{ at, wide }]. */
function strokes(path) {
  const rows = [], ctx = { lineCap: 'round', lineWidth: 1, stroke(p) { for (const at of p.laid) rows.push({ at, wide: this.lineWidth }); } };
  path.stroke(ctx); assert.equal(ctx.lineCap, 'round', 'the canvas has its line ends back');
  return rows;
}

const W = 1376, H = 894, TAU = 2 * Math.PI, PEN = 3.6;
/** Past 16 times the picture is the deep camera's: of a place 0.93 of the way out here, so that the rim is in it. */
const FAR = 16.5;
function farIn(c) {
  const G = chartGeom(c, W, H, 0, FAR), isFlat = c === 'uhp' || c === 'band'; if (!isFlat) { G.cx -= 0.93 * G.Rpx * Math.sin(0.6); G.cy -= 0.93 * G.Rpx * Math.cos(0.6); }
  const { deep } = enterDeepFromChart(G, W, H, Math.log(FAR)); return chartGeom(c, W, H, 0, FAR, W, 0, 0, isFlat ? { ...deep, h0Px: 0.07 * deep.h0Px } : deep);
}
/** Every chart that a line narrows in: [its name, its geometry, how many px the unit has at a place, is it a flat one?] */
const CHARTS = [
  ...['disc', 'klein', 'uhp', 'band', 'equi', 'log', 'area', 'soft'].flatMap((c) => [1, 3].map((z) => [`${c} at ${z} times`, chartGeom(c, W, H, 0, z)])), ['the band of a phone', chartGeom('band', 443, 771, 0, 1)],
  ...['disc', 'klein', 'uhp', 'band'].map((c) => [`${c} at ${FAR} times, by its rim`, farIn(c)]),
].map(([name, G]) => [name, G, (x, y) => screenScaleAt('H', G, x, y), false]).concat(['riemann', 'proj'].map((c) => { const G = euclidChartGeom(c, W, H, { zoom: 1, cellScale: 0.6 }); return [c, G, (x, y) => screenScaleAt('E', G, x, y, G.scaleE), true]; }));

/** The lines that are laid: from the middle to the sides in one stretch, in short ones and in waves, and circles. `at` is each one's place a part of the way, `long` the length of all of it and `one` of its longest stretch, px. */
function lines(G) {
  const { W: w, H: h } = G, c = [w / 2, h / 2], all = [], long = 0.7 * Math.min(w, h), WAVES = 12;
  for (let i = 0; i < 9; i++) {
    const a = 0.2 + (TAU * i) / 9, by = [Math.cos(a), Math.sin(a)], at = (t, off = 0) => [c[0] + long * t * by[0] - off * by[1], c[1] + long * t * by[1] + off * by[0]];
    all.push({ lay: (p) => { p.moveTo(...c); p.lineTo(...at(1)); }, at, long, one: long }, { lay: (p) => { p.moveTo(...c); for (let j = 1; j <= 60; j++) p.lineTo(...at(j / 60)); }, at, long, one: long / 60 });
    const side = (j) => (j % 2 ? -14 : 14), wave = (t) => { const j = Math.min(WAVES - 1, Math.floor(t * WAVES)), u = t * WAVES - j; return at(t, 2 * u * (1 - u) * side(j)); };
    all.push({ lay: (p) => { p.moveTo(...c); for (let j = 0; j < WAVES; j++) p.quadraticCurveTo(...at((j + 0.5) / WAVES, side(j)), ...at((j + 1) / WAVES)); }, at: wave, long: 1.1 * long, one: (1.1 * long) / WAVES });
  }
  for (const [r, from, to, back] of [[0.2, 0, TAU, false], [0.35, 1, 4, false], [0.46, 5, 2, true], [0.02, 0.4, 1.4, false]]) { const R = r * Math.min(w, h), at = (t) => { const a = from + t * (to - from); return [c[0] + R * Math.cos(a), c[1] + R * Math.sin(a)]; }, far = R * Math.abs(to - from); all.push({ lay: (p) => { p.moveTo(...at(0)); p.arc(...c, R, from, to, back); }, at, long: far, one: far }); }
  return all;
}

test('a line that a canvas lays in steps is as wide at every place as a copy there has the room for, to half a step, in every chart; and none of it is left out', (t) => {
  const page = swapGlobals({ Path2D: Path }); t.after(() => page.restore());
  let places = 0, narrow = 0;
  for (const [name, G, scale, flat] of CHARTS) for (const few of [false, true]) {
    // (the room is such that a line is as wide as its pen over the middle of the picture, and narrows from there on)
    const room = PEN / (0.6 * scale(G.W / 2, G.H / 2)), half = (few ? 1 / 8 : 1 / 16) + 0.01, gone = few ? 3 : 4.5, log = (x, y) => { const k = scale(x, y); return k > 0 ? Math.log2(Math.min(PEN, room * k)) : -Infinity; };
    for (const { lay, at, long, one } of lines(G)) {
      // (a stretch is looked at in parts, 12 px long or 30 on a flat chart, 64 at the most, each as wide as in its middle: so a place may have the width of one that is half a part off)
      const path = steppedPath(G, { pen: PEN, room, flat, few }); lay(path); const rows = strokes(path), ends = [at(0), at(1)], many = 160, off = Math.max(Math.min(one, flat ? 30 : 12), one / 64) / 2 + long / many;
      for (let i = 0; i <= many; i++) {
        const [x, y] = at(i / many); if (!(x > 2 && y > 2 && x < G.W - 2 && y < G.H - 2)) continue;
        const near = []; for (let j = 0; j <= many; j++) { const q = at(j / many); if (Math.hypot(q[0] - x, q[1] - y) <= off) near.push(log(...q)); }
        const lo = Math.min(...near), hi = Math.max(...near); if (lo < Math.log2(PEN) - gone) continue;
        const here = rows.filter(({ at: [a, b, u, v] }) => { const dx = u - a, dy = v - b, l = dx * dx + dy * dy, s = l > 0 ? Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / l)) : 0; return Math.hypot(x - a - s * dx, y - b - s * dy) < 0.5; });
        assert.ok(here.length, `${name}: nothing is laid at ${x.toFixed(0)}, ${y.toFixed(0)}, of a line from ${ends[0].map(Math.round)} to ${ends[1].map(Math.round)}`); places++; if (hi < Math.log2(PEN) - 1) narrow++;
        for (const { wide } of here) assert.ok(Math.log2(wide) > lo - half && Math.log2(wide) < hi + half, `${name}${few ? ', in few steps' : ''}: ${wide.toFixed(2)} px wide at ${x.toFixed(0)}, ${y.toFixed(0)}, where a copy has the room for ${(2 ** lo).toFixed(2)} to ${(2 ** hi).toFixed(2)}`);
      }
    }
  }
  assert.ok(places > 100000 && narrow > 5000, `${places} places, ${narrow} of them where a line is less than half as wide as its pen`);
});

test('and one with no room to mind is laid as it is, in one path as wide as its pen', (t) => {
  const page = swapGlobals({ Path2D: Path }); t.after(() => page.restore());
  for (const [name, G, , flat] of CHARTS) for (const { lay } of lines(G)) {
    const path = steppedPath(G, { pen: PEN, flat }), plain = new Path(); lay(path); lay(plain); assert.equal(path.any, true);
    const rows = strokes(path); assert.ok(rows.every((r) => r.wide === PEN), name); assert.deepEqual(rows.map((r) => r.at.map((v) => +v.toFixed(6))), plain.laid.map((r) => r.map((v) => +v.toFixed(6))), name);
  }
  assert.equal(steppedPath(CHARTS[0][1], { pen: PEN }).any, false, 'nothing is laid yet');
});
