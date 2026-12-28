// cheap-picture.test.js: a picture of a flow in fewer passes, with nothing of it to be seen. His note of Sun 27 Dec 2026, 20:29, of the Jets of *642 under Play on his laptop: "I'm actually encountering a
// significant number of hitches. So I think things need to be optimized to make this experience more smooth." A pass costs the card a twentieth of a millisecond before anything is reckoned in it, and a
// picture of his had 58 of them: 18 were rounds of the pressure on a grid of 160 a side, three were the meter's, and the shutter took two of the whole window where one says the same.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESSURE_FS } from '../src/fluid-shaders-sim.js';
import { onePassMoments } from '../src/fluid-quality.js';
import { createFidelityTracker } from '../src/fidelity.js';
import { createFidelityGL } from '../src/fidelity-gl.js';
import { buildFluidDomain } from '../src/fluid-domain.js';
import { makeModel, parseSignature } from '../src/model.js';
import { euclidChartGeom } from '../src/euclid-chart.js';
import { resetFlags, setFlags } from '../src/flags.js';
import { flatEngine } from './_fluid-card.js';
import { shader } from './_glsl-card.js';
import { meterCard, smallPicture } from './support/meter-card.js';

const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1], N = 16, mod = (i) => ((i % N) + N) % N, hold = (i) => Math.max(0, Math.min(N - 1, i));
const onDesk = (sig, use) => { const e = flatEngine('desktop'); try { resetFlags(); e.f.setDomain(buildFluidDomain(makeModel(parseSignature(sig))), { preserve: false, burst: false }); return use(e); } finally { resetFlags(); e.restore(); } };

// ---- the pressure

/** The grid `px` (one number a texel) as a card reads it: a texel by its number, or between four of them, round the cell or held to its border. */
const grid = (px, { round, strip }) => {
  const at = (x, y) => px[N * (round && !strip ? mod(y) : hold(y)) + (round ? mod(x) : hold(x))];
  return Object.assign(([u, v], _lod, isTexel) => {
    if (isTexel) return [at(u, v), 0, 0, 1];
    const x = u * N - 0.5, y = v * N - 0.5, i = Math.floor(x), j = Math.floor(y), s = x - i, t = y - j;
    return [(1 - t) * ((1 - s) * at(i, j) + s * at(i + 1, j)) + t * ((1 - s) * at(i, j + 1) + s * at(i + 1, j + 1)), 0, 0, 1];
  }, { at });
};
/** A piece that is a diamond in its square, with the mirror image of the nearest side beyond it and no place at all in the corners; a cell whose right half is its left one turned about the middle; and a whole one. */
const FOLDS = {
  diamond: (u, v) => { const x = 2 * u - 1, y = 2 * v - 1, over = Math.abs(x) + Math.abs(y) - 0.8; return over <= 0 ? [u, v, 0, 0] : over > 0.6 ? [-2, 0, 0, 0] : [-(x - Math.sign(x) * over + 1) / 2, (y - Math.sign(y) * over + 1) / 2, 0.6, 0.8]; },
  halves: (u, v) => (u < 0.5 ? [u, v, 0, 0] : [1 - u, 1 - v, -1, 0]), whole: (u, v) => [u, v, 0, 0],
};
const PIECES = [
  ['a hyperbolic piece', { uMode: 0, uDomHalf: [0.7, 0.5], uGinv: [0, 0, 0] }, 'diamond'],
  ['a flat cell of two halves', { uMode: 1, uGinv: [1.3, 0, 0.8] }, 'halves', { round: true }],
  ['the same, whose halves another pass brings together', { uMode: 1, uGinv: [1.3, 0, 0.8], uFuseSync: 0 }, 'halves', { round: true, apart: true }],
  ['a strip', { uMode: 1, uGinv: [1, 0, 1], uFrieze: 1 }, 'whole', { round: true, strip: true }],
  ['a slanted lattice', { uMode: 1, uGinv: [1.2, 0.6, 1.2] }, 'halves', { round: true, slanted: true }],
];
const noise = (seed) => Array.from({ length: N * N }, (_, i) => Math.sin(12.9898 * (i % N) + 78.233 * Math.floor(i / N) + seed) * 0.8);

test('two rounds of the pressure in one pass give what two passes do, on every kind of piece', () => {
  const card = shader(PRESSURE_FS);
  for (const [name, told, table, how = {}] of PIECES) {
    const div = noise(3), first = noise(7), fold = Array.from({ length: N * N }, (_, i) => FOLDS[table]((i % N + 0.5) / N, (Math.floor(i / N) + 0.5) / N));
    const { uMode, uGinv: [a, b, c], uDomHalf: [hx, hy] = [1, 1] } = told, mean = (hx + hy) / 2, wx = uMode ? a : (mean / hx) ** 2, wy = uMode ? c : (mean / hy) ** 2;
    /** A round in plain words: a copy has what its place has, the corners have nothing, and every other texel the mean of its neighbours less what gathers there. */
    const round = (px, keep) => {
      const p = grid(px.map((v) => keep * v), how);
      return fold.map(([u, v, z, w], i) => {
        const x = i % N, y = Math.floor(i / N);
        if (u < -1.5) return 0;
        if (z * z + w * w >= 0.25 && !how.apart) return p([Math.abs(u), v])[0];
        const aslant = uMode ? 0.5 * b * (p.at(x + 1, y + 1) - p.at(x - 1, y + 1) - p.at(x + 1, y - 1) + p.at(x - 1, y - 1)) : 0;
        const next = (wx * (p.at(x - 1, y) + p.at(x + 1, y)) + wy * (p.at(x, y - 1) + p.at(x, y + 1)) + aslant - div[i]) / (2 * (wx + wy));
        return uMode ? next : 0.15 * p.at(x, y) + 0.85 * next;
      });
    };
    const drawn = (px, rounds, keep) => {
      card.set({ uFuseSync: 1, uFrieze: 0, uDomHalf: [1, 1], ...told, uRes: N, uRounds: rounds, uPrevScale: keep, uPressure: grid(px, how), uDivergence: grid(div, how), uFoldSim: ([x, y]) => fold[N * y + x] });
      return px.map((_, i) => card.run({ gl_FragCoord: [i % N + 0.5, Math.floor(i / N) + 0.5, 0, 1] }).o[0]);
    };
    const apart = (is, want, what) => is.forEach((v, i) => assert.ok(Math.abs(v - want[i]) < 2e-6, `${name}, ${what}, at ${i % N},${Math.floor(i / N)}: ${v}, not ${want[i]}`));
    apart(drawn(first, 1, 0.8), round(first, 0.8), 'one round');
    // (a slanted lattice has its rounds one by one: a texel asks eight others there, and two rounds would ask eighty)
    if (!how.slanted) apart(drawn(first, 2, 0.8), round(round(first, 0.8), 1), 'two');
  }
});

test('a step asks for as many rounds of the pressure as before, two to a pass, and one to a pass on a slanted lattice', () => {
  const steps = (sig, more) => onDesk(sig, ({ f, draws }) => { setFlags(more); draws.length = 0; f.step(1 / 60); return draws.filter((d) => d.src.includes('uniform int uRounds;')).map(({ u }) => [u.uRounds, u.uPrevScale]); });
  for (const [sig, pairs] of [['*642', true], ['3333', true], ['23i', true], ['442', true], ['2222', true], ['22∞', true], ['5•', true], ['*632', false], ['333', false]]) {
    const passes = steps(sig), one = steps(sig, { 'fluid.roundsTogether': false });
    assert.ok(one.length >= 10 && one.length === passes.reduce((n, [k]) => n + k, 0), `${sig}: ${one.length} rounds, and in ${JSON.stringify(passes)}`);
    assert.ok(one.every(([k]) => k === 1));
    assert.equal(passes.length, pairs ? one.length / 2 : one.length, `${sig}: ${passes.length} passes`);
    // (what is left of the pressure of the step before comes in with the first of them alone)
    for (const l of [passes, one]) assert.deepEqual(l.map(([, keep]) => keep), l.map((_, i) => (i ? 1 : 0.8)), sig);
  }
});

// ---- the shutter

test('one pass over the sharp picture has moments three quarters of a pixel apart, and stands in where it reads no more than the passes did', () => {
  const desk = { n1: 8, n2: 9 };
  assert.deepEqual([0.4, 2.9, 3.1, 7.1, 12.7, 12.8, 40].map((px) => onePassMoments(desk, px)), [4, 4, 5, 10, 17, 0, 0]);
  assert.deepEqual([3.1, 7.6, 11.9, 12.1].map((px) => onePassMoments(desk, px, 0.5)), [6, 12, 16, 0], 'an even number of them carries a soft end');
  assert.equal(onePassMoments({ n1: 3, n2: 4 }, 5.3), 0, 'the few of a low level stay in two passes');
  assert.equal(onePassMoments({ n0: 2, n1: 8, n2: 9 }, 14), 19);
  assert.deepEqual([17, 18, 20].map((px) => onePassMoments({ n1: 13, n2: 14 }, px, 0, 24)), [23, 24, 0], 'and no more than its program has places for');
});

const boost = (rho, th) => { const c = Math.cos(th), s = Math.sin(th), h = Math.cosh(rho), z = Math.sinh(rho); return [1 + (h - 1) * c * c, (h - 1) * c * s, z * c, (h - 1) * c * s, 1 + (h - 1) * s * s, z * s, z * c, z * s, h]; };
/** The slide of a picture by `far` in the plane's own unit, on a chart: what the card is told of the passes along it, and the plan. (`dpr`: the screen's pixels to a CSS pixel; `fromRest`: the picture before stood still) */
const slid = (chart, far, device = 'desktop', { dpr = 2, fromRest = false } = {}) => ({ f, draws, size: [W, H] }) => {
  const flat = chart === 'plane' || chart === 'strip', G = flat && euclidChartGeom(chart, W, H, { subtype: chart === 'strip' ? 'frieze' : 'wallpaper', zoom: 1 });
  const now = flat ? { kind: 'E', Vi: [1, 0, 0, 0, 1, 0] } : { kind: 'H', M: I3, flip: false }, before = flat ? { kind: 'E', Vi: [1, 0, far, 0, 1, chart === 'strip' ? 0 : 0.3 * far] } : { kind: 'H', M: boost(far, 0.7), flip: false };
  const draw = (before, open) => { draws.length = 0; assert.ok(f.render({ W, H, dpr, chart, ...(flat ? { subtype: chart === 'strip' ? 'frieze' : 'wallpaper', scaleE: G.scaleE || 100 } : null), zoom: 1, picToDom: now, before, open, exposed: 1, taps: 8, shutter: 2, movingTouch: device !== 'desktop' })); };
  draw(fromRest ? null : before, fromRest ? 0 : 2); draw(before, 2);
  const flow = draws.filter((d) => d.src.includes('uTapsMat') && d.u.uTapsMat);
  return { ft: f.stats().flowTaps, passes: flow.map((d) => d.u.uTaps), places: flow.map((d) => Number(/uniform vec4 uTapsMat\[(\d+)\]/.exec(d.src)[1])), sharp: draws.filter((d) => d.u.uOpaqueRim > 0.5 || d.src.includes('uSampleDyeE')).length };
};
test('Play is exposed in one pass on every chart that carries the picture along, and a hand\'s stroke as before; a phone, and the flag off, as before', () => {
  for (const [sig, charts] of [['*642', ['disc', 'klein', 'uhp', 'band', 'equi', 'log']], ['442', ['plane']], ['22∞', ['strip']]]) for (const chart of charts) {
    const flat = sig !== '*642', [slow, fast] = flat ? [0.02, 0.8] : chart === 'uhp' || chart === 'band' ? [0.002, 0.2] : [0.008, 0.3];
    onDesk(sig, (e) => {
      const { ft, passes } = slid(chart, slow)(e), label = `${sig} on ${chart}: ${JSON.stringify(ft)}`;
      assert.ok(ft.passes === 1 && passes.length === 1 && passes[0] === ft.n2 && ft.total === ft.n2 && ft.effective === ft.n2 && !ft.jitter, label);
      assert.ok(2 * ft.tentTravel * ft.steps / ft.n2 <= 0.75 + 1e-9, `${label}: ${2 * ft.tentTravel / ft.n2} px apart`);
      const far = slid(chart, fast)(e);
      assert.ok(far.ft.passes >= 2 && far.passes.length === far.ft.passes, `${sig} on ${chart}, a stroke: ${JSON.stringify(far.ft)}`);
      setFlags({ 'fluid.onePassShutter': false });
      const was = slid(chart, slow)(e);
      assert.ok(was.ft.passes === 2 && was.passes.length === 2 && was.passes.reduce((a, b) => a + b, 0) >= passes[0], `${sig} on ${chart}, as it was: ${JSON.stringify(was.ft)}`);
      assert.deepEqual(slid(chart, fast)(e).passes, far.passes, `${sig} on ${chart}: a stroke has the passes it had`);
    });
  }
  const { f, draws, size, restore } = flatEngine('phone');
  try {
    resetFlags(); f.setDomain(buildFluidDomain(makeModel(parseSignature('*642'))), { preserve: false, burst: false });
    assert.equal(slid('disc', 0.02, 'phone')({ f, draws, size }).ft.passes, 2, 'a phone');
  } finally { restore(); }
});

test('no pass is told more moments than its program has places for, on any screen and at any pace', () => {
  let alone = 0;
  for (const [sig, charts] of [['*642', ['disc', 'klein', 'uhp', 'band']], ['442', ['plane']], ['22∞', ['strip']]]) for (const chart of charts) onDesk(sig, (e) => {
    for (const dpr of [1, 1.25, 1.5, 2]) for (const fromRest of [true, false]) for (let px = 6; px < 70; px *= 1.12) {
      const { ft, passes, places } = slid(chart, px / (sig === '*642' ? 450 : 100), 'desktop', { dpr, fromRest })(e);
      if (ft.passes === 1) alone++;
      passes.forEach((n, i) => assert.ok(n <= places[i], `${sig} on ${chart}, ${dpr} px to a CSS pixel, ${ft.tentTravel} of those a picture: ${n} moments in ${places[i]} places, ${JSON.stringify(ft)}`));
    }
  });
  assert.ok(alone > 60, `${alone} of them in one pass`);
});

// ---- the meter

test('the meter makes each picture small at once, and holds eight of them against each other in one pass', () => {
  for (const [together, passes, how] of [[8, 1, 'a computer\'s'], [24, 3, 'a phone\'s']]) {
    let now = 1000, into = null, last = null, small = 0, strip = 0, draws = 0;
    const card = meterCard(), { bindFramebuffer, drawArrays, readPixels } = card, meter = createFidelityTracker({ nowFn: () => now, spatialStats: true, log: 100 });
    card.bindFramebuffer = (t, f) => { into = f; bindFramebuffer(t, f); };
    // (a pass: what is drawn into one picture before another is drawn into)
    card.drawArrays = () => { const isStrip = into.texture.w === 4; draws++; if (into !== last) { if (isStrip) strip++; else small++; } last = into; drawArrays(); };
    card.readPixels = (...a) => { last = null; readPixels(...a); };
    assert.ok(meter.attachGL(card, {}));
    const n = 1 + 3 * together, light = (i) => (u, v) => 0.4 + 0.2 * Math.sin(5 * u + 3 * v - 0.05 * i) + (i === 13 ? 0.25 : 0);
    for (let i = 0; i < n; i++) {
      now += 1000 / 60;
      meter.sampleMetrics({ ppt: 1, simPpt: 1, source: 'fluid-h' });
      meter.sampleFrame({ picture: smallPicture(light(i)) }, 1200, 800, { t: now, deferReadback: true, maxBatchFrames: together, lookEach: together === 8, moving: true, speedPx: 4, flowPx: 0, wayPx: 0, shiftUv: [0, 0], zoomRatio: 1, warpZoom: 1, rotRad: 0, aspect: 1.5, discMask: [0, 0, 0] });
      meter.pollReadback(now, {}); meter.pops();
    }
    now += 1000; meter.pollReadback(now, { flush: true }); meter.pollReadback(now); meter.pops();
    assert.equal(small, n, `${how}: a small one of each`);
    assert.equal(strip, 3 * passes, `${how} batches of ${together}: ${strip} passes over the strip, for ${n - 1} pictures`);
    assert.equal(draws, n + (n - 1) + (together === 8 ? n - 1 : 3), `${how}: each held against the one before it, and looked at as often as before`);
    // (the one that leapt, and leapt back)
    assert.deepEqual(meter.get().events.map((e) => Math.round((e.t - 1000) / (1000 / 60)) - 1), [13], `${how}: ${JSON.stringify(meter.get().events)}`);
  }
});

test('the painter is told whenever the meter had its viewport, and a full batch is looked at before its last small picture is drawn over', () => {
  const looks = [], card = meterCard(), views = [], { viewport } = card, pipe = createFidelityGL({ useSpatialStats: true, onStatsBytes: (bytes, t, own) => looks.push([own.index, own.count, bytes[0]]) }); let moved = 0, i = 0;
  card.viewport = (...v) => { views.push(v); viewport(...v); };
  assert.ok(pipe.attachGL(card, {}, () => { moved++; assert.deepEqual(views.at(-1), [0, 0, 1200, 800], 'and it is the picture\'s again'); }));
  const sample = (n, light, more) => { for (const to = i + n; i < to; i++) pipe.sampleFrame({ picture: smallPicture(() => light) }, 1200, 800, { deferReadback: true, maxBatchFrames: 32, moving: true, speedPx: 4, shiftUv: [0, 0], warpZoom: 1, aspect: 1.5, ...more }, 1000 + i * 16); };
  sample(6, 0.4);
  assert.equal(moved, 6, 'after each picture');
  pipe.pollReadback(1000 + i * 16 + 100, { flushStale: true });
  assert.equal(moved, 7, 'and where it draws between two of them');
  // (a card that is behind: two transfers wait, a batch fills up at thirty-two, and forty more pictures come that nothing is held against. The last of the full one has 0.4 of light, and those after it 0.8)
  card.clientWaitSync = () => card.TIMEOUT_EXPIRED;
  sample(2, 0.4, { flushReadback: true }); sample(32, 0.4); sample(40, 0.8);
  card.clientWaitSync = () => card.CONDITION_SATISFIED;
  for (let k = 0; k < 6; k++) pipe.pollReadback(9000 + 100 * k, { flush: true });
  assert.deepEqual(looks.at(-1), [31, 32, 102], `the look that the full one had is its own last picture's: ${JSON.stringify(looks)}`);
});
