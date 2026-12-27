// meter-aside.test.js: the page's meter looks at a round picture where it stands. A zoom about a pointer leaves a disc or a ball aside of its usual place, and a hand with Alt or three fingers puts it there
// (place-hand.js). His 2222 on Riemann's sphere, nearly a radius aside at 0.4 of its size, was told for a picture that had vanished, three times in the minute of his note of Sat 26 Dec 2026, 21:34: the meter
// looked at the empty ground in the middle of the pane. The disc and its charts are the page's own here (_pattern-hand.js), a flow is shown to the meter on a card in plain Node (support/meter-card.js), and a
// painted print as the small picture of a canvas that it is.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as math from '../src/fidelity-math.js';
import { createFidelityTracker, computeCameraFidelityMotion, isVastBall } from '../src/fidelity.js';
import { createFidelityGL } from '../src/fidelity-gl.js';
import { createFrameTravel } from '../src/frame-travel.js';
import { createPausedStars } from '../src/paused-stars.js';
import { roundRim } from '../src/chart-kinds.js';
import { rimRects, rimRegion } from '../src/disc-rim-gap.js';
import { softEnd } from '../src/exposure.js';
import { createSceneSample } from '../src/scene-sample.js';
import { euclidChartGeom, riemannTurnPx, stepRiemannView } from '../src/euclid-chart.js';
import * as glsl from './_glsl-card.js';
import * as card from './support/meter-card.js';
import { word } from './support/usual-place.js';
import { patternUnder } from './_pattern-hand.js';

const { analyzePixelGrid, middleOf, asideOf, sixteenthsOf, partOf, isSliver, seenBehind, transportChartPoints } = math, { meterCard, smallPicture, changeOf } = card;
const MS = 1000 / 60, I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1], smooth = (t) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };
const SIZES = { laptop: [1230, 908], iPad: [1376, 894], phone: [443, 771] }, PLACES = [[0, 0], [0.5, 0], [-1, 0], [0, 0.5], [0, -1], [0.7, 0.7]];
const ROUND = [['*642', 'disc'], ['3333', 'klein'], ['3333', 'soft'], ['*642', 'equi'], ['*642', 'area'], ['3333', 'log'], ['442', 'proj'], ['2222', 'riemann'], ['5•', 'riemann'], ['*532', 'globe'], ['*532', 'projdisc'], ['332', 'lambert']];

test('a picture in its usual place measures what it did, to the last digit', () => {
  assert.equal(word({ math, card, glsl }), '4062a4fb95dc8223d9f2');
});

/** The page's own steps of a frame that say where its picture stands (page-fidelity.js), on the disc S. → frame(more): the frame's record */
function frames(S) {
  const page = S.page, travel = createFrameTravel({ page, meter: { fidelity: {} }, tell: {}, activeChart: () => page.view[S.chart], isRosette: () => false, getSkipLog: () => null }), [width, height] = S.size;
  return (more = {}) => {
    const f = { t: 0, m: S.m, disc: S.disc, box: { width, height }, fidSnap: {}, patZoom: S.disc.zoom, activeDraw: true, shown2Now: true, dtSec: 1 / 60, fstate: {}, ...more };
    travel.measureCamera(f); travel.readChart(f); travel.setZoom(S.disc.zoom); return f;
  };
}
const under = (sig, chart, size) => { const S = patternUnder(sig, { chart, size }), of = { H: 'chartKind', S: 'sphereChart', E: { ring: 'friezeChart' }[chart] ?? (/•/.test(sig) ? 'rosetteChart' : 'wallpaperChart') }[S.m.kind]; return Object.assign(S, { chart: of }); };

test('the mask is the disc that the chart draws, on every round chart, at his screens\' sizes, large and small, in its place and aside', () => {
  let looked = 0;
  // (each chart large on one of the screens, small on the next, and as it opens on the third)
  for (const [n, [sig, chart]] of ROUND.entries()) for (const [k, [name, size]] of Object.entries(SIZES).entries()) {
    const S = under(sig, chart, size), frame = frames(S), [W, H] = size, z = [0.4, 1, 3][(n + k) % 3];
    for (const at of PLACES) {
      S.disc.setZoom(z); S.disc.setViewOffset(...at, true);
      const { discMask } = frame(), says = `${sig} on ${chart}, ${name}, ${z} times at ${at}`, [x, y] = middleOf(discMask), px = new Uint8Array(4096), none = new Uint8Array(4096); let inside = 0;
      for (let i = 0; i < 1024; i++) {
        const u = ((i % 32) + 0.5) / 32, v = (Math.floor(i / 32) + 0.5) / 32, q = Math.hypot((u - x) / discMask[0], (v - y) / discMask[1]), drawn = !!S.disc.toPoint(u * W, v * H);
        if (q < 0.97 || q > 1.03) assert.equal(drawn, q < 1, `${says}: the place ${u}, ${v}`);
        inside += q <= 0.98; px.set(drawn ? [180, 180, 180, 255] : [0, 0, 0, 255], 4 * i); none.set(drawn ? [0, 0, 0, 255] : [180, 180, 180, 255], 4 * i);
      }
      assert.equal(asideOf(discMask).some(Boolean), at.some(Boolean), says);
      if (inside < 16) continue;                       // (hardly any of it is in the pane)
      // (what a look has of the picture is all of the picture's, whichever way up its rows come, and nothing of the ground's)
      for (const flipY of [false, true]) {
        const turned = (b) => { if (!flipY) return b; const t = new Uint8Array(4096); for (let r = 0; r < 32; r++) t.set(b.subarray(128 * r, 128 * r + 128), 128 * (31 - r)); return t; };
        assert.ok(analyzePixelGrid(turned(px), 32, 32, { discMask, flipY }).blackFrac < 0.03 && analyzePixelGrid(turned(none), 32, 32, { discMask, flipY }).blackFrac > 0.97, `${says}: a look at it`);
      }
      looked++;
    }
  }
  assert.ok(looked > 190, `${looked} looks`);
});

test('a look at a painted picture says the same of it wherever it stands: its light, its rim, what is sharp in its middle; and nothing of a picture that ends at no disc by the thirds of the pane', () => {
  // (moved by whole pixels of the look, so that the same picture is in it; the middle finer than the rest, and the free part of the pane narrower than the canvas)
  const [rx, ry] = [0.2037, 0.2611], look = (dx, dy) => {
    const px = new Uint8Array(4096); for (let i = 0; i < 1024; i++) { const x = (i % 32) - dx, y = (i >> 5) - dy, a = ((x + 0.5) / 32 - 0.375) / rx, b = ((y + 0.5) / 32 - 0.5) / ry, q = Math.hypot(a, b), l = q < 1 ? (q < 0.6 ? 60 + 120 * ((x + y) & 1) : 90 + 50 * a) : 6; px.set([l, 0.8 * l, 0.5 * l, 255], 4 * i); }
    return analyzePixelGrid(px, 32, 32, { discMask: [rx, ry, 0.5, 0.375, ...(dx || dy ? [dx / 32, dy / 32] : [])] });
  };
  const home = look(0, 0), same = ['lumaMean', 'lumaStd', 'blackFrac', 'bgLuma', 'satMean', 'fgCov', 'inkMass', 'coreLuma', 'rimLuma', 'rimPeakLuma', 'outerRimLuma', 'meanFine', 'hvAniso', 'diagAniso', 'topSharpness', 'botSharpness'];
  for (const [dx, dy] of [[6, 0], [-3, 3], [9, -5], [0, 5]]) { const own = look(dx, dy); for (const k of same) assert.ok(Math.abs(own[k] - home[k]) < 1e-9, `${k} at ${dx}, ${dy}: ${own[k]} and ${home[k]}`); }
  // (and it is no larger than what counts as the middle of a picture, which is its own middle, also where the controls take a part of the canvas)
  for (const at of [[6, 0], [9, -5]]) assert.equal(look(...at).centerBlurRatio, 1, `its middle at ${at}`);
  // (a bright line where two halves of a picture were joined is sought in the picture's own middle, and nowhere else in it)
  const lined = (at) => { const px = new Uint8Array(4096), mid = 0.375 * 32 + 7; for (let i = 0; i < 1024; i++) { const x = (i % 32) + 0.5, on = Math.hypot((x - mid) / (32 * 0.3), ((i >> 5) + 0.5 - 16) / (32 * 0.47)) < 1, l = !on ? 5 : Math.abs(x - mid - at) < 1 ? 235 : 70; px.set([l, l, l, 255], 4 * i); } return analyzePixelGrid(px, 32, 32, { discMask: [0.3, 0.47, 0.5, 0.375, 7 / 32, 0] }).seamScore; };
  assert.ok(lined(0) > 0.3 && lined(4) === 0 && lined(-4) === 0, `${lined(0)}, ${lined(4)} and ${lined(-4)}`);
  // (and one that is hardly larger than its own middle is not held against the two or three pixels that it has outside of that)
  const edged = (x) => { const px = new Uint8Array(4096); for (let i = 0; i < 1024; i++) { const b = (i >> 5) + 0.5 - 16, on = Math.hypot(((i % 32) + 0.5 - 16 - 32 * x) / 6.2, b / 9.3) < 1, l = !on ? 4 : Math.abs(b) > 8 ? 220 * (i & 1) : 90 + (i & 1); px.set([l, l, l, 255], 4 * i); } return analyzePixelGrid(px, 32, 32, { discMask: [6.2 / 32, 9.3 / 32, 0.5, 0.5, ...(x ? [x, 0] : [])] }).centerBlurRatio; };
  assert.ok(edged(0) < 0.45 && edged(0.125) === 1, `${edged(0)} and ${edged(0.125)}`);
  const rosette = (discMask) => {
    let now = 1000; const m = createFidelityTracker({ nowFn: () => now }), px = new Uint8Array(4096); for (let k = 0; k < 1024; k++) px.set([...((k >> 5) < 9 && (k + (k >> 5)) % 3 ? [190, 120, 60] : [4, 5, 5]), 255], 4 * k);
    for (let i = 0; i < 12; i++, now += 480) m.sampleCanvasPixels(px, 32, 32, { source: 'pebbles', isCircularOrRosette: true, discMask, t: now }); return m.get().anomalies.map((a) => a.kind);
  };
  assert.deepEqual([rosette([0, 0, 0]).includes('partial-blank'), rosette([0, 0, 0, 0.5, 0, -0.42, 0.2, 0.3])], [true, []], 'two thirds of the pane are empty under a rosette that was moved to its top');
});

test('the two programs that hold a picture against the one before take each where it stood, and the one that reads its light goes along with it', () => {
  const texture = (p) => Object.assign((at, lod, whole) => { const x = whole ? at[0] : at[0] * 64 - 0.5, y = whole ? at[1] : at[1] * 64 - 0.5, a = Math.floor(x), b = Math.floor(y), f = x - a, g = y - b, c = (i, j, k) => p[4 * (64 * Math.max(0, Math.min(63, j)) + Math.max(0, Math.min(63, i))) + k] / 255; return [0, 1, 2, 3].map((k) => (c(a, b, k) * (1 - f) + c(a + 1, b, k) * f) * (1 - g) + (c(a, b + 1, k) * (1 - f) + c(a + 1, b + 1, k) * f) * g); }, { size: [64, 64] });
  const change = glsl.shader(math.REDUCE_FS), rhythm = glsl.shader(math.CADENCE_FS), light = glsl.shader(math.STATS_FS), at = (i) => [(i & 3) + 0.5, (i >> 2) + 0.5, 0, 1];
  // (a ball of a print on black, its middle at (x, y) of the canvas, from the foot)
  const [rx, ry] = [0.2, 0.27], ball = (x, y) => smallPicture((u, v) => { const a = (u - x) / rx, b = (v - y) / ry; return Math.hypot(a, b) < 1 ? 0.45 + 0.3 * Math.sin(5 * a + 2 * b) * Math.cos(4 * b) : 0; });
  const mask = (x, y) => [rx, ry, 0.5, 0.42, x - 0.42, 0.5 - y];
  for (const [now, was] of [[[0.66, 0.4], [0.62, 0.43]], [[0.3, 0.7], [0.3, 0.7]], [[0.92, 0.5], [0.9, 0.52]]]) {
    const told = (m, w) => ({ uShiftUv: [0, 0], uZoomRatio: 1, uDiscMask: m.slice(0, 4), uAside: [m[4], -m[5], w[4], -w[5]], uRotRad: 0, uAspect: 1.35 }), right = told(mask(...now), mask(...was)), a = ball(...now), b = ball(...was);
    change.set({ ...right, uCurr: texture(a), uPrev: texture(b), uRow: 0 });
    const own = changeOf(a, b, right), blind = changeOf(a, b, { ...right, uAside: [0, 0, 0, 0] }), mean = (c) => { let s = 0, n = 0; for (let i = 0; i < 64; i += 4) { s += c[i + 3] * c[i]; n += c[i + 3]; } return s / n; };
    for (let i = 0; i < 16; i++) change.run({ gl_FragCoord: at(i) }).o.forEach((v, k) => assert.ok(Math.abs(255 * v - own[4 * i + k]) <= 1.01, `the text and the stand-in card, sixteenth ${i}: ${255 * v} and ${own[4 * i + k]}`));
    assert.ok(mean(own) < 6, `a picture that was taken from ${was} to ${now} has changed by ${mean(own).toFixed(1)} of 255`);
    if (String(now) !== String(was)) assert.ok(mean(changeOf(a, b, { ...right, uAside: [...right.uAside.slice(0, 2), ...right.uAside.slice(0, 2)] })) > 2 * mean(own), 'and by much more where the meter does not know that it was taken along');
    assert.notDeepEqual(own, blind);
    rhythm.set({ ...right, uCurr: texture(a), uPrev: texture(b) });
    const [whole, , , part] = rhythm.run({ gl_FragCoord: at(0) }).o; assert.ok(whole < 0.25 && part > 0.08, `the rhythm's: ${whole} in ${part} of the window`);
  }
  // (a disc zoomed 12 times about a place at its rim: the outermost sixteenth of it is all that the window shows, and most of that is looked at)
  const near = (o) => {
    const [a, b] = [o, 0].map((x) => smallPicture((u, v) => (u < 0.55 ? 0.5 + 0.3 * Math.sin(31 * u + 17 * v + x) : 0))), told = { uShiftUv: [0, 0], uZoomRatio: 1, uDiscMask: [6, 8.1, 1, 0.5], uAside: [-5.95, 0, -5.95, 0], uRotRad: 0, uAspect: 1.35 }, c = changeOf(a, b, told); let n = 0, sum = 0;
    change.set({ ...told, uCurr: texture(a), uPrev: texture(b), uRow: 0 });
    for (let i = 0; i < 16; i++) { const v = change.run({ gl_FragCoord: at(i) }).o; for (let k = 0; k < 4; k++) assert.ok(Math.abs(255 * v[k] - c[4 * i + k]) <= 1.01, `at the rim, sixteenth ${i}: ${255 * v[k]} and ${c[4 * i + k]}`); n += v[3] / 16; sum += v[0] * v[3]; }
    return [n, sum];
  };
  assert.ok(near(0)[0] > 0.3 && near(0)[1] < 0.02 && near(1.2)[1] > 0.5, `at the rim: ${near(0)} and ${near(1.2)}`);
  // the light of it, by the sixteenths of the canvas: the same wherever it stands
  const lights = [];
  for (const [x, y] of [[0.42, 0.5], [0.45, 0.5], [0.5, 0.42], [0.55, 0.61], [0.7, 0.3], [0.33, 0.65], [0.61, 0.5]]) {
    const own = sixteenthsOf(mask(x, y)) ?? { disc: null, counts: null }, sum = [0, 0]; light.set({ uCurr: texture(ball(x, y)), uDyeScale: [0, 0, 0, 0], uRow: 0, uDisc: own.disc ?? [0, 0, 0, 0], uGrid: own.disc ? own.grid : [0, 0] });
    for (let i = 0; i < 16; i++) { const q = Math.hypot((((i & 3) + 0.5) / 4 - 0.42) / rx, (((i >> 2) + 0.5) / 4 - 0.5) / ry), t = Math.max(0, Math.min(1, (1.04 - q) / 0.32)), w = own.counts ? own.counts[i] : t * t * (3 - 2 * t); sum[0] += w * light.run({ gl_FragCoord: at(i) }).o[0]; sum[1] += w; }
    lights.push(sum[0] / sum[1]);
  }
  assert.ok(Math.max(...lights) - Math.min(...lights) < 0.02 * lights[0], `its light, now here and now there: ${lights.map((v) => v.toFixed(4))}`);
});

/**
 * What the meter counts of a round picture of a flow, which stands at(i) = { c: [across, down] px aside, z } in the i-th of n pictures, exposed over each step of it. → { pops: [kind, picture], odd: the anomalies' names, blank }
 *   leapt   from this picture on the flow is elsewhere; hidden(i): nothing of it is drawn
 */
function flowing({ size: [W, H] = SIZES.laptop, fitW = W, n = 95, at, kind = 'E', chart = 'riemann', leapt = Infinity, hidden = () => false }) {
  let now = 1000, was = at(0), stood = 99; const gl = meterCard(), m = createFidelityTracker({ nowFn: () => now, spatialStats: true, log: 99 }), base = 0.47 * Math.min(fitW, H), [ux, uy] = [fitW / 2, H / 2]; m.attachGL(gl, {});
  const flow = (x, y, t) => 0.3 + 0.22 * Math.sin(7 * x + 3 * y - 0.05 * t) * Math.cos(5 * y - 2 * x + 0.03 * t) + 0.12 * Math.sin(13 * (x + 0.6 * y) + 0.07 * t);
  for (let i = 0; i < n; i++, now += MS) {
    const p = at(i), went = p.c.map((v, k) => v - was.c[k]), by = p.z / was.z, goes = went.some(Boolean) || by !== 1, K = goes ? 4 : 1; stood = goes ? 0 : stood + 1;
    const picture = smallPicture((u, v) => {
      let sum = 0;
      for (let k = 0; !hidden(i) && k < K; k++) { const s = goes ? (k + 0.5) / K : 0, r = base * p.z * by ** -s, x = (u * W - ux - p.c[0] + s * went[0]) / r, y = ((1 - v) * H - uy - p.c[1] + s * went[1]) / r, inside = Math.max(0, Math.min(1, (1 - Math.hypot(x, y)) * (r / (W / 64)) + 0.5)); sum += inside * (inside && flow(x, y, i + (i >= leapt ? 34 : 0))) + 0.02 * (1 - inside); }
      return hidden(i) ? 0.02 : sum / K;
    });
    const cam = computeCameraFidelityMotion({ kind, chart, W, H, fitW, Rpx: base * p.z, zoom: p.z, prevZoom: was.z, riemannView: I3, prevRiemannView: I3, sphereView: I3, prevSphereView: I3, ballAt: [ux + p.c[0], uy + p.c[1]], aside: p.c, prevAside: was.c });
    m.sampleMetrics({ ppt: 1, simPpt: 1, source: 'fluid-e' });
    m.sampleFrame({ picture }, 2 * W, 2 * H, { ...cam, shiftUv: cam.ownShiftUv ?? cam.shiftUv, aspect: W / H, t: now, dtMs: MS, deferReadback: true, maxBatchFrames: 8, lookEach: true, moving: true, zooming: stood < 10, speedPx: Math.max(4, cam.speedPx), wayPx: cam.speedPx, shuttering: goes, exposed: goes ? 1 : 0 });
    m.pollReadback(now, {}); m.pops(); was = p;
  }
  now += 1000; m.pollReadback(now, { flush: true }); m.pollReadback(now); const g = m.get();
  return { pops: g.events.map((e) => [e.kind, Math.round((e.t - 1000) / MS)]), odd: g.anomalies.map((a) => a.kind), blank: `${g.blankFrames} of ${g.blankProbes}` };
}
const HIS = { size: SIZES.laptop, fitW: 906 }, HIS_PLACE = [0.998788, -0.0492192].map((v) => v * 0.47 * 906), quiet = { pops: [], odd: [] };
/** There and back: a hand's way to a place [x, y] px aside in n pictures, and home in as many. */
const there = ([x, y], z, n = 34) => (i) => { const s = smooth((i - 42 + n) / n) * (1 - smooth((i - 50) / n)); return { c: [s * x, s * y], z }; };
const isQuiet = (seen, says) => assert.deepEqual({ pops: seen.pops, odd: seen.odd }, quiet, `${says}: ${JSON.stringify(seen)}`);

test('his view of that minute has a picture in it, and is told for a blank one when it is', () => {
  const at = () => ({ c: HIS_PLACE, z: 0.403 }), seen = flowing({ ...HIS, at, n: 60 }); isQuiet(seen, 'at rest'); assert.match(seen.blank, /^0 of/);
  const gone = flowing({ ...HIS, at, n: 90, hidden: (i) => i >= 40 && i < 70 });
  assert.deepEqual([gone.odd, gone.pops.map(([, i]) => i)], [['content-vanished'], [40, 70]], 'hidden for half a second');
});

test('a picture that a hand takes along whole, or that is zoomed about a pointer, has not popped; one that leaps on the way has, once, and in that picture', () => {
  for (const [name, z, d] of [['his', 0.4, [1, 0]], ['his', 1, [-0.7, 0.7]], ['his', 3, [0, -1]], ['iPad', 0.7, [-1, 0]], ['phone', 0.4, [0.7, 0.7]]]) {
    const { size: box, fitW } = name === 'his' ? HIS : { size: SIZES[name], fitW: SIZES[name][0] }, base = 0.47 * Math.min(fitW, box[1]), size = { size: box, fitW }, says = `${name}, ${z} times`, at = there(d.map((v) => v * base), z);
    isQuiet(flowing({ ...size, at }), `${says}, taken along by ${d} of the radius`);
    assert.deepEqual(flowing({ ...size, at, leapt: 56 }).pops, [['visual-jump', 56]], `${says}, and leaps on the way home`);
    // (out to 0.35 of its size and in again about a place beside its middle, which crosses the size where a look goes over from the disc to the whole canvas)
    const zoomed = (i) => { const f = Math.exp(-Math.min(0.9, Math.log(z / 0.35)) * smooth((i - 8) / 34) * (1 - smooth((i - 50) / 34))); return { c: [0.6 * base * (1 - f), -0.3 * base * (1 - f)], z: z * f }; };
    isQuiet(flowing({ ...size, at: zoomed }), `${says}, zoomed out and in`);
    assert.deepEqual(flowing({ ...size, at: zoomed, leapt: 56 }).pops, [['visual-jump', 56]], `${says}, and leaps in the zoom`);
  }
});

/**
 * What the meter counts of a flow on Riemann's sphere Z times in, which a hand zooms by e^`by` about a place in the pane, or drags, or takes along whole, evenly begun and ended, exposed over each step; its middle is half a radius away. (`flowing` draws all of the ball. Here
 * the flow is as large in the window at any depth) → how many pops, and in which pictures
 */
function farIn(Z, how, { by = 1.1, leapt = Infinity } = {}) {
  const [W, H] = SIZES.laptop, fitW = 906, base = 0.47 * fitW, usual = [fitW / 2, H / 2], hand = [700, 380], gl = meterCard(); let now = 1000; const m = createFidelityTracker({ nowFn: () => now, spatialStats: true, log: 99 }); m.attachGL(gl, {});
  const goes = (i) => smooth((i - 8) / 50), grown = (i) => (how === 'zoom' ? by * goes(i) : 0), slid = (i) => (how === 'zoom' ? [0, 0] : [500 * goes(i), -160 * goes(i)]), flow = (x, y, t) => 0.3 + 0.22 * Math.sin(7 * x + 3 * y - 0.05 * t) * Math.cos(5 * y - 2 * x + 0.03 * t) + 0.12 * Math.sin(13 * (x + 0.6 * y) + 0.07 * t);
  const first = [0.5 * base * Z, -0.3 * base * Z], at = (i) => first.map((v, k) => hand[k] + v * Math.exp(grown(i)) + (how === 'alt' ? slid(i)[k] : 0) - usual[k]);
  let view = I3, was = { c: at(0), z: Z, view, d: slid(0) }, most = 0;
  for (let i = 0; i < 70; i++, now += MS) {
    const c = at(i), z = Z * Math.exp(grown(i)), d = slid(i), moves = z !== was.z || d[0] !== was.d[0], K = moves ? 4 : 1, on = (x, y) => { const p = [(x - usual[0] - c[0]) / (base * z), (usual[1] + c[1] - y) / (base * z)]; return [...p, Math.sqrt(1 - p[0] ** 2 - p[1] ** 2)]; };
    if (how === 'drag' && moves) view = stepRiemannView(view, on(...hand), on(hand[0] + d[0] - was.d[0], hand[1] + d[1] - was.d[1]));
    const picture = smallPicture((u, v) => { let sum = 0; for (let k = 0; k < K; k++) { const t = moves ? i - (k + 0.5) / K : i, f = Math.exp(grown(t)), s = slid(t); sum += flow((u * W - hand[0] - s[0]) / f / 420, ((1 - v) * H - hand[1] - s[1]) / f / 420, i + (i >= leapt ? 34 : 0)); } return sum / K; });
    const cam = computeCameraFidelityMotion({ kind: 'E', chart: 'riemann', W, H, fitW, Rpx: base * z, zoom: z, prevZoom: was.z, riemannView: view, prevRiemannView: was.view, ballAt: usual.map((v, k) => v + c[k]), aside: c, prevAside: was.c });
    m.sampleMetrics({ ppt: 1, simPpt: 1, source: 'fluid-e' });
    m.sampleFrame({ picture }, 2 * W, 2 * H, { ...cam, shiftUv: cam.ownShiftUv ?? cam.shiftUv, aspect: W / H, t: now, dtMs: MS, deferReadback: true, maxBatchFrames: 8, lookEach: true, moving: true, isDeep: isVastBall('E', 'riemann', base * z, W, H), zooming: how === 'zoom', speedPx: Math.max(4, cam.speedPx), wayPx: cam.speedPx, shuttering: moves, exposed: moves ? 1 : 0 });
    m.pollReadback(now, {}); m.pops(); if (Z > 5000) most = Math.max(most, ...cam.wentUv.map(Math.abs), ...cam.discMask.map(Math.abs)); was = { c, z, view, d };
  }
  now += 1000; m.pollReadback(now, { flush: true }); m.pollReadback(now); return { pops: m.get().events.map((e) => Math.round((e.t - 1000) / MS)), most };
}
test('however far in Riemann\'s sphere is zoomed, a zoom, a drag and a slide of the whole picture are no pops, and a leap in the middle of one is; and nothing is told to the card by the ball\'s middle, a thousand million windows away', () => {
  // (until Sun 27 Dec 2026 a smooth zoom a million times in was two pops, and from a hundred million times on nothing was one)
  for (const Z of [8, 1e3, 1e5, 1e6, 1e8, 1e10]) for (const how of ['zoom', 'drag', 'alt']) {
    const seen = farIn(Z, how), leaps = farIn(Z, how, { leapt: 34 }); assert.deepEqual([seen.pops, leaps.pops], [[], [34]], `${how} at ${Z}`);
    assert.ok(seen.most < 1, `${how} at ${Z}: the card is told of ${seen.most} windows`);
  }
  // (the page says so of its own pictures: one so far in ends at no circle, as one past 16 times on the hyperbolic plane)
  const S = under('442', 'riemann', SIZES.laptop), frame = frames(S), told = [8, 1000, 1e6].map((z) => { S.disc.setZoom(z); frame(); const { isDeep, discMask } = frame(); return [isDeep, discMask[0] > 0]; }); assert.deepEqual(told, [[false, true], [false, true], [true, false]]);
  // (and so where it goes over from the one way of telling to the other, in a slow zoom and a quick one, in and out)
  for (const [Z, by] of [[1200, 0.3], [1380, 0.08], [1420, 0.03], [1000, 0.7], [600, 2.2]]) for (const [from, to] of [[Z, by], [Z * Math.exp(by), -by]]) assert.deepEqual(farIn(from, 'zoom', { by: to }).pops, [], `from ${from} by e^${to}`);
});

test('a small picture of a flow is no blurred middle beside its rim wherever it stands, as it is none in its usual place; and of a large one that is told aside too', () => {
  // (the Jets of 5• on Riemann's sphere: a smooth middle, and fine lines out to the rim)
  const beside = (z, x, y) => {
    let now = 1000; const [W, H] = SIZES.laptop, m = createFidelityTracker({ nowFn: () => now, spatialStats: true }), r = 0.47 * H * z, card = meterCard(); assert.ok(m.attachGL(card, {}));
    const picture = smallPicture((u, v) => { const a = (u - 0.5 - x) * W / r, b = (0.5 - v - y) * H / r, q = Math.hypot(a, b); return q >= 1 ? 0.02 : q < 0.6 ? 0.3 + 0.03 * a : 0.35 + 0.25 * Math.sin(40 * a) * Math.sin(40 * b); });
    for (let i = 0; i < 3; i++, now += MS) { m.sampleMetrics({ ppt: 1, simPpt: 1, source: 'fluid-e' }); m.sampleFrame({ picture }, 2 * W, 2 * H, { t: now, dtMs: MS, discMask: [r / W, r / H, 0.5, 0.5, ...(x || y ? [x, y] : [])], aspect: W / H, deferReadback: true, maxBatchFrames: 1, lookEach: true, moving: true, speedPx: 4, wayPx: 0 }); m.pollReadback(now, { flush: true }); }
    now += 100; m.pollReadback(now, { flush: true }); m.pollReadback(now); return m.get().spatial.centerBlurRatio;
  };
  const places = [[0.05, 0.05], [-0.09, 0.04], [0.12, -0.1], [0.2, 0.11]];
  assert.deepEqual([[0, 0], ...places].map((at) => beside(0.6, ...at)), [1, 1, 1, 1, 1], 'at 0.6 of its size');
  for (const at of [[0, 0], ...places]) assert.ok(beside(1, ...at) < 0.45, `as large as the pane, at ${at}: ${beside(1, ...at)}`);
});

/** The same of a painted print, whose canvas is looked at on 32 by 32 pixels: its stones on black, `dim` times as bright from picture `from` on, exposed as the page does it (exposure.js). */
const COLOURS = [[0.75, 0.45, 0.2], [0.25, 0.5, 0.75], [0.07, 0.09, 0.1]], stone = (x, y) => { const k = 6 + 6 * (x * x + y * y), a = Math.sin(k * x + 1) * Math.sin(k * y - 2 * x); return COLOURS[a > 0.12 ? 0 : a < -0.2 ? 1 : 2]; };
const comma = (x, y) => (Math.hypot(((x * 3.1 + 9) % 1) - 0.5, ((y * 3.1 + 9) % 1) - 0.5) < 0.2 ? [0.9, 0.6, 0.25] : [0.04, 0.05, 0.05]);
function painted({ size: [W, H], fitW = W, n = 95, at, kind = 'S', chart = 'globe', from = Infinity, hidden = () => false, print = stone }) {
  let now = 1000, was = at(0), went0 = 0, moved = false, zoomed = -99; const m = createFidelityTracker({ nowFn: () => now, log: 99 }), base = 0.47 * Math.min(fitW, H), [ux, uy] = [fitW / 2, H / 2];
  for (let i = 0; i < n; i++, now += MS) {
    const p = at(i), went = p.c.map((v, k) => v - was.c[k]), by = p.z / was.z, goes = went.some(Boolean) || by !== 1, cam = computeCameraFidelityMotion({ kind, chart, W, H, fitW, Rpx: base * p.z, zoom: p.z, prevZoom: was.z, sphereView: I3, prevSphereView: I3, aside: p.c, prevAside: was.c });
    const stepPx = Math.max(cam.flowPx, cam.zoomPx), long = goes ? 1 + softEnd(stepPx, 2, went0, Math.min(W, H)) : 0, K = goes ? Math.max(3, Math.min(8, Math.ceil((long * stepPx) / 14))) : 1, px = new Uint8Array(4096); if (goes) zoomed = i;
    for (let j = 0; j < 1024; j++) {
      const sum = [0, 0, 0], N = 3;
      for (let k = 0; k < K; k++) for (let a = 0; a < N * N; a++) {
        const s = goes ? (long * (k + 0.5)) / K : 0, r = base * p.z * by ** -s, x = ((((j % 32) + ((a % N) + 0.5) / N) / 32) * W - ux - p.c[0] + s * went[0]) / r, y = (((Math.floor(j / 32) + (Math.floor(a / N) + 0.5) / N) / 32) * H - uy - p.c[1] + s * went[1]) / r, c = !hidden(i) && Math.hypot(x, y) < 1 ? print(x, y) : [0.03, 0.05, 0.05];
        for (let b = 0; b < 3; b++) sum[b] += (c[b] * (i >= from ? 0.72 : 1)) / (K * N * N);
      }
      px.set([...sum.map((v) => Math.round(255 * v)), 255], 4 * j);
    }
    m.sampleMetrics({ ppt: 1, simPpt: 1, source: 'pebbles' });
    m.sampleCanvasPixels(px, 32, 32, { source: 'pebbles', renderPath: 'chain-gl', moving: goes, motionOnset: goes && !moved, restSnap: moved && !goes, blurActive: goes, blurChanged: moved !== goes, discMask: seenBehind(cam.discMask, cam.wentUv.map((v) => 0.5 * long * v)), isCircularOrRosette: roundRim(kind, chart), stepPx, zooming: i - zoomed < 10, picture: i + 1, t: now });
    m.pops(); moved = goes; was = p; went0 = stepPx;
  }
  now += 1000; m.pops(); const g = m.get();
  return { pops: g.events.map((e) => [e.kind, Math.round((e.t - 1000) / MS)]), odd: g.anomalies.map((a) => a.kind), blank: `${g.blankFrames} of ${g.blankProbes}` };
}

test('and so with a painted print: at rest aside, taken along, and a step of its light on the way', () => {
  for (const [name, z, d] of [['laptop', 0.4, [1, 0]], ['laptop', 1, [-0.7, -0.7]], ['phone', 0.7, [0, 1]], ['iPad', 0.5, [0, -1]]]) {
    const size = SIZES[name], base = 0.47 * Math.min(...size), to = d.map((v) => v * base), says = `${name}, ${z} times, ${d}`;
    isQuiet(painted({ size, at: there(to, z) }), `${says}, there and back`);
    const step = painted({ size, at: there(to, z), from: 56 }).pops; assert.ok(step.length === 1 && Math.abs(step[0][1] - 56) <= 1, `${says}, darker from picture 56 on: ${JSON.stringify(step)}`);
    const gone = painted({ size, at: () => ({ c: to, z }), n: 80, hidden: (i) => i >= 30 && i < 60 }); assert.deepEqual([gone.odd.filter((k) => /vanished|blank/.test(k)), gone.pops.map(([, i]) => i)], [['content-vanished'], [30, 60]], `${says}, hidden for half a second`);
  }
});

test('which way the lines of a picture go is judged where there is enough of it: a small one that is taken along has other lines at each place of the grid of a look', () => {
  for (const [name, d] of [['phone', [0.7, 0.7]], ['laptop', [0, 0.5]]]) isQuiet(painted({ size: SIZES[name], at: there(d.map((v) => v * 0.47 * Math.min(...SIZES[name])), 0.4), print: comma }), `${name}, ${d}`);
  // (stripes that lie the other way from picture 20 on: the same light, as fine, in the same colours)
  const turned = (r) => {
    let now = 1000; const m = createFidelityTracker({ nowFn: () => now });
    for (let i = 0; i < 40; i++, now += MS) { const px = new Uint8Array(4096), x = 0.1 + 0.002 * i; for (let k = 0; k < 1024; k++) { const a = (k % 32) + 0.5 - 32 * (0.5 + x), b = (k >> 5) + 0.5 - 16, on = Math.hypot(a, b) < 32 * r, l = on ? 90 + 70 * Math.sin(1.4 * (i < 20 ? a : (a + b) / Math.SQRT2)) : 5; px.set([l, l, l, 255], 4 * k); } m.sampleCanvasPixels(px, 32, 32, { source: 'pebbles', discMask: [r, r, 0.5, 0.5, x, 0], moving: true, stepPx: 3, picture: i + 1, t: now }); m.pops(); }
    now += 900; m.pops(); return m.get().events.map((e) => e.channel);
  };
  assert.deepEqual([turned(0.3).includes('structure-pop'), turned(0.14).includes('structure-pop')], [true, false]);
});

test('so little of a picture as a hand leaves in its pane is no look at it, and a part with nothing in it is blank only where it was seen since it stands so', () => {
  for (const [name, z, side] of [['laptop', 0.4, 1], ['laptop', 3, -1], ['iPad', 1, -1], ['phone', 0.7, 1], ['phone', 3, 1]]) {
    // (48 px of it stay: place-hand.js)
    const size = SIZES[name], base = 0.47 * Math.min(...size), kept = side * (size[1] / 2 + base * z - 48), says = `${name}, ${z} times, as far as it goes`;
    isQuiet(flowing({ size, at: there([0, kept], z) }), `${says}, there and back`);
    const rest = flowing({ size, at: () => ({ c: [0, kept], z }), n: 40 }); isQuiet(rest, `${says}, at rest`); assert.equal(rest.blank, '0 of 0', `${says}: ${rest.blank} looks`);
  }
  // (and a large one that a hand brings back in from there, where each step shows more of it)
  for (const n of [28, 30, 32]) isQuiet(flowing({ ...HIS, at: there([-453 - 0.47 * 906 * 3 + 48, 0], 3, n) }), `three times, in from the left in ${n} pictures`);
  // (and where none of the sixteenths that its light is read by has its middle in the disc)
  isQuiet(flowing({ size: SIZES.iPad, n: 60, at: (i) => ({ c: [(0.735 + 0.0006 * i) * 1376, 0], z: 1.2 }) }), 'slowly past the place where none of its sixteenths is in sight');
  const mask = (z, x, y, [W, H] = SIZES.laptop) => { const r = 0.47 * Math.min(W, H) * z; return [r / W, r / H, 0.5, 0.5, x / W, y / H]; }, part = (...how) => partOf(mask(...how));
  assert.deepEqual([part(1, 0, 0), part(0.4, 300, 0).seen], [null, 1], 'in its usual place nothing is asked of it, and one that is all in sight is whole');
  assert.ok(Math.abs(part(0.4, 615, 0).seen - 0.5) < 0.01 && !isSliver(part(0.4, 615, 0)) && isSliver(part(0.4, 700, 0)), 'half of a small one is enough to look at');
  assert.ok(!isSliver(part(3, 1230, 0)) && part(3, 1230, 0).seen < 0.5, 'and so is less of a large one');
  // half of a dark ball stays in the pane, and in that half nothing is lit. Nobody has seen anything vanish
  const still = (x, dark) => {
    let now = 1000; const m = createFidelityTracker({ nowFn: () => now });
    for (let i = 0; i < 60; i++, now += 100) { const px = new Uint8Array(4096); for (let k = 0; k < 1024; k++) px.set([...(dark(i, k) ? [9, 14, 16] : [90, 160, 200]), 255], 4 * k); m.sampleCanvasPixels(px, 32, 32, { source: 'commas', discMask: mask(0.6, x, 0), t: now }); }
    return [...new Set(m.get().anomalies.map((a) => a.kind))];
  };
  assert.deepEqual([still(615, () => true), still(615, (i, k) => i > 20 || k % 3 > 0), still(200, () => true)], [[], ['content-vanished'], ['blank-screen']], 'an empty half, one that had something in it, and a whole picture that is blank');
  // (zoomed in the pane cuts every picture, and is full of it. One that goes black on the way is told)
  const way = (i) => { const f = Math.exp(1.1 * smooth((i - 8) / 40)); return { c: [200 * (1 - f), 120 * (1 - f)], z: f }; };
  assert.ok(flowing({ at: way, n: 90, hidden: (i) => i >= 30 }).odd.includes('content-vanished'), 'black in the middle of a zoom');
});

test('a figure on the Surface that a hand takes to the edge of its pane has not vanished, and one that is gone where it stands has', () => {
  const size = [1230, 908], r = 260, shown = (at, dark) => {
    let now = 1000; const m = createFidelityTracker({ nowFn: () => now }), mask = (c) => math.figureMask(c.some(Boolean) ? { at: c, middle: [453, 454], r, size } : null);
    for (let i = 0; i < 70; i++, now += 60) {
      const c = at(i), px = new Uint8Array(4096); for (let k = 0; k < 1024; k++) { const q = Math.hypot((((k % 32) + 0.5) / 32) * 1230 - 453 - c[0], (((k >> 5) + 0.5) / 32) * 908 - 454 - c[1]) / r, on = q > 0.45 && q < 0.95 && !dark(i); px.set([...(on ? [60 + 50 * (k % 3), 130, 120] : [0, 0, 0]), 255], 4 * k); }
      m.sampleCanvasPixels(px, 32, 32, { source: 'surface', discMask: mask(c), moving: String(c) !== String(at(i - 1)), stepPx: Math.hypot(...c.map((v, j) => v - at(i - 1)[j])), picture: i + 1, t: now });
    }
    const g = m.get(); return [g.pops, [...new Set(g.anomalies.map((a) => a.kind))]];
  };
  // (as far as the page lets it go, there, and home)
  for (const [x, y] of [[-453 - r + 48, 0], [0, 454 + r - 48], [340, -454 - r + 48]]) assert.deepEqual(shown((i) => { const s = smooth(i / 25) * (1 - smooth((i - 40) / 25)); return [s * x, s * y]; }, () => false), [0, []], `to ${x}, ${y}`);
  assert.deepEqual(shown(() => [200, 100], (i) => i > 30), [1, ['content-vanished']]);
});

test('the card is told where this picture is seen and where the one before was, and a ball that is turned where it stands by the step of its own middle', () => {
  const told = [], gl = meterCard(), own = gl.uniform4f; gl.uniform4f = (at, ...v) => { if (at?.name === 'uAside') told.push(v.map((x) => +x.toFixed(6))); return own(at, ...v); };
  const pipe = createFidelityGL({ useSpatialStats: true }), picture = smallPicture((u) => u); assert.ok(pipe.attachGL(gl, {}));
  // (the hand takes it along by 30 px to the right, by 30 and 20 up exposed over a step, and by 30 more over two)
  for (const [x, y, went, exposed] of [[0, 0, [0, 0], 0], [30, 0, [30, 0], 0], [60, -20, [30, 20], 1], [90, -20, [30, 0], 2]]) pipe.sampleFrame({ picture }, 1000, 1000, { discMask: [0.2, 0.2, 0.5, 0.5, x / 1000, y / 1000], wentUv: went.map((v) => v / 1000), wayPx: Math.hypot(...went), speedPx: 5, exposed, shuttering: exposed > 0, t: 0 }, 0, '');
  assert.deepEqual(told, [[0.03, 0, 0, 0], [0.045, 0.01, 0.03, 0], [0.06, 0.02, 0.045, 0.01]]);
  // the ball of his note, turned by a hand: how far its own middle goes, and by that the pictures lie on one another
  const [W, H] = SIZES.laptop, R = 0.47 * 906, G = euclidChartGeom('riemann', W, H, { riemannView: I3, fitW: 906, panX: 400, panY: -100 }), a = 0.03, turned = [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)], view = { kind: 'E', chart: 'riemann', W, H, fitW: 906, Rpx: R, riemannView: turned, prevRiemannView: I3, ballAt: [G.cx, G.cy], aside: [400, -100], prevAside: [400, -100] };
  const cam = computeCameraFidelityMotion(view), light = (M) => smallPicture((u, v) => { const x = (u * W - G.cx) / R, y = (G.cy - (1 - v) * H) / R, q = x * x + y * y; if (q >= 1) return 0; const p = [x, y, Math.sqrt(1 - q)], w = [0, 1, 2].map((k) => M[k] * p[0] + M[3 + k] * p[1] + M[6 + k] * p[2]); return 0.45 + 0.35 * Math.sin(16 * w[0] + 9 * w[1]) * Math.cos(12 * w[1]); }), was = light(I3), now = light(turned);
  assert.ok(Math.abs(cam.ownShiftUv[0] * W - R * Math.sin(a)) < 1e-9 && cam.flowPx > 0 && riemannTurnPx({ ...G, riemannView: turned }, I3, W, H) > 0);
  const left = (uShiftUv) => { const at = [cam.discMask[4], -cam.discMask[5]], c = changeOf(now, was, { uShiftUv, uZoomRatio: 1, uDiscMask: cam.discMask.slice(0, 4), uAside: [...at, ...at], uRotRad: cam.rotRad, uAspect: W / H }); let s = 0, n = 0; for (let i = 0; i < 64; i += 4) { s += c[i + 3] * c[i] ** 2; n += c[i + 3]; } return Math.sqrt(s / n); };
  assert.ok(left(cam.ownShiftUv) < 0.75 * left(cam.shiftUv) && left(cam.ownShiftUv) < 0.4 * left([0, 0]), `${left(cam.ownShiftUv)} is left by its own step, ${left(cam.shiftUv)} by the window's, ${left([0, 0])} by none`);
  const said = [], sample = createSceneSample({ meter: { fidelity: { hasValidSpatial: () => true, pboKicks: () => 0, sampleFrame: (...how) => said.push(how[3]), hasPendingReadback: () => false }, scheduleFidelityReadback() {} }, paintMode: () => false, isMobileFidelityDevice: () => false, fluidMotion: () => null });
  sample.frame({ t: 1, dtMs: MS, dtSec: MS / 1000, disc: { moving: () => false, holding: () => false }, fluid: {}, fstate: {}, lodGov: { velEma: 0 }, playCtrl: { getPlay: () => null }, box: { width: W, height: H }, camMotion: cam, fm: { wPx: W, hPx: H }, sceneTex: {} });
  assert.deepEqual([said[0].shiftUv, said[0].wentUv, said[0].discMask], [cam.ownShiftUv, cam.wentUv, cam.discMask]);
});

test('a frame says how far the whole picture went, and a view that the page sets is no way', () => {
  for (const [sig, chart] of [...ROUND, ['*22i', 'ring'], ['5•', 'plane'], ['*532', 'stereo']]) {
    const S = under(sig, chart, SIZES.laptop), frame = frames(S), says = `${sig} on ${chart}`; frame();
    S.disc.shiftBy(30, -40);
    const f = frame({ fstate: { zoomChanged: true } }), [u, v] = f.camMotion.wentUv; assert.ok(Math.abs(f.stepPx - 50) < 1e-6 && Math.abs(u * 1230 - 30) < 1e-6 && Math.abs(v * 908 - 40) < 1e-6, `${says}: ${f.stepPx} px, ${u}, ${v}`);
    assert.ok(Math.abs(asideOf(f.discMask)[0] * 1230 - 30) < 1e-6 && Math.abs(asideOf(f.discMask)[1] * 908 + 40) < 1e-6, `${says}: it stands ${asideOf(f.discMask)} aside`);
    S.disc.setViewOffset(0, 0); const home = frame(); assert.ok(home.stepPx === 0 && !asideOf(home.discMask).some(Boolean), `${says}: brought home by the page`);
    // (a zoom about a pointer: its own way, and no slide beside it)
    S.disc.setZoomAbout(1.1, 900, 300); const near = frame({ fstate: { zoomChanged: true } }); assert.ok(near.camMotion.flowPx === 0 && near.stepPx === near.camMotion.zoomPx && near.camMotion.wentUv.some(Boolean), says);
    // (and an exposed picture is looked at in the middle of the way that its shutter was open for)
    S.disc.shiftBy(60, 0); const quick = frame({ fstate: { zoomChanged: true }, exposedSteps: 2 }); assert.ok(Math.abs((asideOf(quick.camMotion.discMask)[0] - asideOf(quick.discMask)[0]) * 1230 - 60) < 1e-6, says);
  }
});

test('the stars of a paused flow are sought in the picture where it stands, and go along with it', () => {
  for (const [sig, chart] of [['2222', 'riemann'], ['*642', 'disc'], ['*532', 'globe'], ['332', 'lambert']]) {
    const S = under(sig, chart, SIZES.laptop), frame = frames(S), sent = [], told = [], fidelity = { canvasGeneration: () => 1, sampleBackbuffer: (w, h, ask) => { sent.push(ask); return true; }, observePausedStarSamples: () => null };
    const stars = createPausedStars({ meter: { fidelity, scheduleFidelityReadback: () => told.push(1) }, tell: { pop() {} }, isPageHiddenNow: () => false }), more = { pausedNow: true, fm: { wPx: 1230, hPx: 908 }, fluid: {}, print: { kind: 'jets' }, stepPxCombined: 9 };
    S.disc.setZoom(0.5); S.disc.setViewOffset(0.8, 0.5, true); S.disc.moving = () => false;
    const place = () => [S.disc.cx(), 908 - S.disc.cy(), S.disc.Rpx()], f = frame(more); stars.frame(f);
    let [cx, cy, R] = place(); assert.ok(sent[0].boxes.length >= 100 && sent[0].boxes.every((b) => Math.hypot(b.sx - cx, b.sy - cy) < R), `${sig} on ${chart}: ${sent[0].boxes.length} places are looked at, all of them in the picture`);
    // (bright points where they were looked for: then the picture is taken along, and each is looked at where it is by then)
    const bytes = new Uint8Array(512).fill(255); sent[0].boxes.forEach((b, i) => { const l = i % 9 ? 0 : 175; bytes.set([l, l, l, 255], 4 * i); }); sent[0].receive(bytes);
    const was = frame(more); stars.frame(was); const first = sent.at(-1).boxes; S.disc.shiftBy(-90, 60); stars.frame(frame({ ...more, fstate: { zoomChanged: true } })); const then = sent.at(-1).boxes;
    assert.ok(first.length === 8 && then.length === 8 && then.every((b, i) => Math.abs(b.sx - first[i].sx + 90) <= 1 && Math.abs(b.sy - first[i].sy + 60) <= 1), `${sig} on ${chart}: ${JSON.stringify(first.slice(0, 2))} ${JSON.stringify(then.slice(0, 2))}`);
  }
  const [p] = transportChartPoints({ points: [{ u: 0.7, v: 0.6 }], kind: 'E', chart: 'riemann', W: 1000, H: 800, riemannView: I3, aside: [150, -40], prevAside: [100, 0] }); assert.ok(Math.abs(p.u - 0.75) < 1e-9 && Math.abs(p.v - 0.65) < 1e-9);
});

test('the gap at a disc\'s rim is read above and below the disc where it stands, and the scene\'s own patches round its middle', () => {
  const mask = [300 / 1230, 300 / 908, 1, 0.45, 0.12, -0.1], r = rimRegion(mask, 300, 1, 'clocks'), [cx, cy] = [0.57 * 2460, 0.4 * 1816], a = rimRects(r, 2460, 1816);
  assert.ok(Math.abs(a.x + a.w / 2 - cx) <= 1 && Math.abs(a.y - (cy - 606)) <= 1 && Math.abs(a.foot + a.h - (cy + 606)) <= 1 && a.h === 32, JSON.stringify(a));
  assert.equal(rimRegion([...mask.slice(0, 5), -0.18], 300, 1, 'clocks'), null, 'none, where the rim is out of the pane');
  const told = [], gl = meterCard(), own = gl.uniform2f; gl.uniform2f = (at, ...v) => { if (at?.name === 'uStand') told.push(v); return own(at, ...v); }; gl.drawArrays = () => {};
  const pipe = createFidelityGL({ useSpatialStats: true }); assert.ok(pipe.attachGL(gl, {}));
  pipe.sampleDye({}, 640, 480, { w: 320, h: 240, pitch: 2, receive() {}, mask }); pipe.sampleDye({}, 640, 480, { w: 320, h: 240, pitch: 2, receive() {}, mask: mask.slice(0, 4) });
  assert.deepEqual(told, [[0.12, 0.1], [0, 0]]);
});
