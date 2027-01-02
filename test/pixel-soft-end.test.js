// The soft end of the exposure of the Ripples and the Waves (src/pixel-shutter.js, pixel-print.js; the rule is src/exposure.js's). They were the last with an even step at every speed: a bright line went as a flat ribbon with two hard ends, and by the
// page's model of the eye a resting one saw copies of it, 7 to 9 jnd in the Waves at the iPad's size, where the page counts from 8. His words of Sat 26 Dec 2026: "I thought there was a shared way of doing motion blur, or why do I keep finding new
// cases?" The renderer is run whole here, over a card that works out its shaders' own words (_pixel-pane.js), in every chart of the page's lists.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pick } from '../tools/lib/devices.mjs';
import { CHARTS } from '../src/chart.js';
import { RADIAL_CHARTS } from '../src/radial-chart.js';
import { EUCLID_CHARTS } from '../src/euclid-chart.js';
import { SPHERE_CHARTS, isSheetChart } from '../src/sphere-chart.js';
import { SLIDE_AS_ZOOM, exposureShare, softEnd, softSizes } from '../src/exposure.js';
import { computePerceptualGhosting } from '../src/fidelity-math.js';
import { PRINT_EDGES } from '../src/ghost-model.js';
import { halfTurn, inv, mul, rot, tx } from '../src/hyp.js';
import { apply3, mul3, rodrigues } from '../src/gl-math.js';
import { chartGeom, unproject } from '../src/chart.js';
import { NO_END, softTail, stepOf } from '../src/pixel-shutter.js';
import { ballMotion, flatMotion, hypMotion, pixelPane, takeSteps } from './_pixel-pane.js';

const near = (a, b, eps, what) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a}, wanted ${b}`);
/** A picture with something at every place of it, and nothing finer than a shutter's parts. */
const waves = (x, y) => 0.35 + 0.3 * Math.sin(x / 17 + y / 41) * Math.cos(y / 19 - x / 53);
/** A renderer over the picture `light`, let go of once `go` is through with it. */
function over({ W, H }, light, go, more = {}) { const p = pixelPane({ W, H, light, ...more }); try { return go(p); } finally { p.restore(); } }
/** The exposure's own share of the light at so many equal parts of it, for a soft end of `soft` steps. */
const shares = (n, soft) => Array.from({ length: n }, (_, k) => exposureShare(((1 + soft) * (k + 1)) / n, soft) - exposureShare(((1 + soft) * k) / n, soft));
/**
 * How far off the mean of the sharp picture along the way that it came a pane's last picture is, at places of its chart whose way stays in the window: { most: the farthest, of white, seen: how many, goes: the farthest that one of them went in the step, px }.
 * An even step in two passes lies half a part of the first late, and a soft end takes that off by degrees (pixel-place.js).
 */
function offItsMean(p, motion, n, { blurSteps, shutN1, shutN2 }, light = waves, went = motion.went) {
  const { W, H, G } = motion, soft = Math.max(0, (blurSteps ?? 1) - 1), late = soft > 0 ? ((0.5 - 0.5 * soft) * (1 + soft)) / shutN2 : shutN2 ? 0.5 / shutN1 : 0, K = 60, w = shares(K, soft), round = G.Rpx && !['band', 'uhp', 'geodesic', 'plane', 'ring', 'inverted', 'stereo'].includes(motion.chart) && !isSheetChart(motion.chart) && !G.deep ? 0.95 * G.Rpx : Infinity;
  const isIn = (q) => q && q[0] > 4 && q[1] > 4 && q[0] < W - 4 && q[1] < H - 4 && Math.hypot(q[0] - G.cx, q[1] - G.cy) < round, out = { most: 0, seen: 0, goes: 0 };
  for (let i = 0; i < 7; i++) for (let j = 0; j < 5; j++) {
    const x = 40.5 + (i * (W - 80)) / 6, y = 35.5 + (j * (H - 70)) / 4;
    if (!isIn([x, y])) continue;
    let sum = 0, isWhole = true;
    for (let k = 0; k < K && isWhole; k++) { const q = went(x, y, ((1 + soft) * (k + 0.5)) / K + late, n); isWhole = isIn(q); if (isWhole) sum += w[k] * light(q[0], q[1]); }
    if (!isWhole) continue;
    const one = went(x, y, 1, n); out.seen++; out.goes = Math.max(out.goes, Math.hypot(one[0] - x, one[1] - y)); out.most = Math.max(out.most, Math.abs(p.light(x, y) - sum));
  }
  return out;
}

test('a bright line under a fast step is a tent of two steps, with all of its light, in as many looks as the flat ribbon of one step took', () => {
  const W = 900, H = 864, at0 = 450, width = 2, line = (x) => (Math.abs(x - at0) < width / 2 ? 0.8 : 0.02);
  // (the looks of a pixel, by the px of a picture's step: the picture's own place in either pass, and the moments. They are those of before, on every level)
  for (const [tier, looks] of [[0, { 6: 8 + 9, 14: 8 + 9, 40: 10 + 11, 64: 12 + 13, 100: 14 + 15 }], [2, { 6: 6 + 7, 14: 6 + 7, 40: 8 + 9, 64: 10 + 11, 100: 10 + 11 }]]) for (const [px, most] of Object.entries(looks)) over({ W, H }, line, (p) => {
    const step = Number(px), said = takeSteps(p, flatMotion('plane', { slide: [step / 100, 0] }, { W, H }), { tier }), soft = softEnd(step, 2, step, H), len = (1 + soft) * step, name = `${step} px a picture at level ${tier}`;
    let sum = 0, off = 0; const has = [];
    for (let a = -8; a < len + 12; a += 0.25) { const l = 0.25 * (p.light(at0 - a, 400) - 0.02); sum += l; has.push([a, sum]); }
    near(sum, 0.78 * width, 0.005 * 0.78 * width, `${name}: its light, by the width that it has at rest`);
    // (how much of it lies up to a place, beside the shape's own: an even step's half a part late)
    const late = soft > 0 ? (0.5 - 0.5 * soft) * (len / said.shutN2) : (0.5 * step) / said.shutN1;
    for (const [a, l] of has) off = Math.max(off, Math.abs(l / sum - exposureShare((a - late) / step, soft)));
    assert.ok(off < 0.025 + width / len, `${name}: ${(100 * off).toFixed(1)} % of its light lies elsewhere than under a tent of ${len.toFixed(0)} px`);
    assert.equal(p.passes.reduce((n, pass) => n + pass.reads, 0), most, `${name}: looks at a pixel`); near(said.blurSteps ?? 1, 1 + soft, 1e-6, `${name}: and so long it is said to be`);
  });
});

test('from the step on at which every other shutter begins it the end grows with the step, and it is as long on every level of the quality: on his screens, at their sizes', () => {
  for (const id of ['laptop', 'ipad-chrome', 'pixel-10']) {
    const { width: W, height: H } = pick(id)[0].viewport, { from, full } = softSizes(Math.min(W, H));
    for (const tier of [0, 1, 2]) for (const [step, soft] of [[0.98 * from, 0], [0.5 * (from + full), 0.5], [full, 1], [4 * full, 1]]) over({ W, H }, waves, (p) => {
      const said = takeSteps(p, flatMotion('plane', { slide: [(0.6 * step) / 100, (0.8 * step) / 100] }, { W, H }), { tier, many: 3 });
      near(said.blurSteps ?? 1, 1 + soft, 1e-6, `${id}, level ${tier}, ${step.toFixed(1)} px a picture`);
    });
  }
});

// ---- every chart

const D = 0.47 * 640, SLIDE = [0.8, 0.6], AXIS = [0.5, 0.8, 0.33];
/** How far the farthest place that one sees goes in a step of this motion, px: the page's own maps asked, over the window. */
function farthest(motion) {
  const { W, H, G, chart } = motion, round = !['band', 'uhp', 'geodesic', 'plane', 'ring'].includes(chart) ? 0.95 * G.Rpx : Infinity; let most = 0;
  for (let i = 0; i <= 24; i++) for (let j = 0; j <= 16; j++) { const x = (W * i) / 24, y = (H * j) / 16, q = Math.hypot(x - G.cx, y - G.cy) < round && motion.went(x, y, 1, 0); if (q) most = Math.max(most, Math.hypot(q[0] - x, q[1] - y)); }
  return most;
}

/** A slide or a turn that takes the middle of each chart so many px a picture: the page's own lists. (The strip and a tube's ring have a waist, and a picture goes along that.) */
const everyChart = (px, { W = 900, H = 640 } = {}) => {
  const all = [], size = { W, H }, slide = SLIDE.map((v) => v * px), turn = AXIS.map((v) => (v * px) / D);
  for (const chart of [...CHARTS, ...RADIAL_CHARTS]) all.push([`${chart}, a slide`, hypMotion(chart, { k: 0, br: slide[0] / D / 2, bi: slide[1] / D / 2 }, size)], [`${chart}, a turn`, hypMotion(chart, { k: px / D / 2, br: 0, bi: 0 }, size)]);
  for (const chart of ['geodesic', 'ring']) all.push([`${chart}, along the waist`, hypMotion(chart, { k: 0, br: px / D / 2, bi: 0 }, size)]);
  for (const [chart, deep] of [['disc', 60], ['disc', 5000], ['klein', 60], ['uhp', 40], ['band', 18]]) all.push([`${chart} at ${deep} times, a slide`, hypMotion(chart, { k: 0, br: (2 * slide[0]) / D / 2 / deep, bi: (2 * slide[1]) / D / 2 / deep }, { ...size, deep, aside: chart === 'disc' || chart === 'klein' ? [0.24, 0.18] : [0, 0] })]);
  for (const chart of EUCLID_CHARTS) {
    if (chart === 'ring') { all.push([`${chart} of a frieze, a slide`, flatMotion(chart, { slide: [px / 100, 0] }, size)]); continue; }
    if (chart === 'plane' || chart === 'proj') all.push([`${chart}, a slide`, flatMotion(chart, { slide: slide.map((v) => v / 100) }, size)]);
    else {
      all.push([`${chart}, the ball turned`, flatMotion(chart, { ball: turn.map((v) => v / (chart === 'inverted' ? 128 : 1)) }, size)]);
      // (straight up: until Thu 31 Dec 2026 the shader asked one of the two rows of the plane's step whether the plane went, and that one says nothing of such a slide. All stood sharp)
      all.push([`${chart}, the plane slid up`, flatMotion(chart, { slide: [0, (1e-4 * px) / farthest(flatMotion(chart, { slide: [0, 1e-4] }, size))] }, size)]);
    }
    all.push([`${chart}, the plane turned`, flatMotion(chart, { turn: px / 700, about: [0.7, -0.4] }, size)]);
  }
  for (const chart of SPHERE_CHARTS) {
    // (px to the ball's radian in the middle of a sheet, and to its own unit)
    const { S } = ballMotion(chart, {}, size).G;
    all.push([`${chart}, a turn`, ballMotion(chart, { ball: isSheetChart(chart) ? AXIS.map((v) => (v * px) / S) : turn }, size)]); if (isSheetChart(chart)) all.push([`${chart}, a slide`, ballMotion(chart, { slide: slide.map((v) => v / S) }, size)]);
  }
  return all;
};

test('in every chart a fast picture is exposed over two steps, and is the mean of the sharp one along the way that it came', () => {
  let seen = 0;
  for (const [what, motion] of everyChart(44)) over(motion, waves, (p) => {
    const said = takeSteps(p, motion), got = offItsMean(p, motion, 4, said);
    near(said.blurSteps ?? 1, 2, 0.02, `${what}: how many steps long`); assert.equal(said.blurPasses, 2, what);
    assert.ok(got.seen >= 6 && got.goes > 12, `${what}: ${got.seen} places, of which the farthest goes ${got.goes.toFixed(0)} px`);
    // (the way between two poses is a straight one, under a large turn some px beside the round one)
    assert.ok(got.most < 0.03, `${what}: ${(100 * got.most).toFixed(1)} % of white off the mean at the most`); seen += got.seen;
  });
  assert.ok(seen > 600, `${seen} places`);
});

test('a slow picture is the mean along its one step in every chart, and nothing of it is told of a step before', () => {
  for (const [what, motion] of everyChart(2.2)) over(motion, waves, (p) => {
    const said = takeSteps(p, motion, { many: 3 }), got = offItsMean(p, motion, 3, said);
    near(said.blurSteps ?? 1, 1, 1e-9, what); assert.ok(got.seen >= 6 && got.most < 0.004, `${what}: ${(100 * got.most).toFixed(2)} % of white off the mean at the most, of ${got.seen} places`);
    for (const { u } of p.passes) assert.ok(u.uTap.slice(0, u.uTaps).every(([, before, size, weight]) => before === 0 && size === 1 && weight === 1), what);
  });
});

test('where the edges of a chart go many times as far as its middle, the end is asked for by the edges, as the pane and the Jets ask', () => {
  // (a picture of which the middle goes 4 px: too little for a soft end by itself. By that the Waves on the band had an even step where a side of it went 28 px)
  for (const [what, motion] of [['the band, turned', hypMotion('band', { k: 4 / D / 2, br: 0, bi: 0 })], ['the band, slid across', hypMotion('band', { k: 0, br: 0, bi: 4 / D / 2 })], ['the half-plane', hypMotion('uhp', { k: 0, br: 4 / D / 2, bi: 0 })], ['a frieze\'s ring', flatMotion('ring', { slide: [0.085, 0] })]]) over(motion, waves, (p) => {
    const said = takeSteps(p, motion), got = offItsMean(p, motion, 4, said), { from } = softSizes(640);
    assert.ok(got.goes > from && said.blurSteps > 1.05, `${what}: a place of it goes ${got.goes.toFixed(0)} px a picture, and the exposure is ${said.blurSteps} steps long`); assert.ok(got.most < 0.02, `${what}: ${got.most}`);
  });
});

test('it begins and is whole by what one sees: a picture that is zoomed into by its rim has it at the pace at which the whole one has it', () => {
  // (the chart's middle is out of such a window, and goes up to five times as far as anything in it: by that a slow hand had twice its smear)
  const { from, full } = softSizes(640), zooms = [];
  for (const chart of ['disc', 'klein', 'log', 'equi', 'area', 'soft']) for (const [zoom, out] of [[1, 0], [4, 0], [4, 0.7], [8, 0.85], [15, 0.9]]) if (zoom < 9 || chart === 'disc' || chart === 'klein') zooms.push([`${chart} at ${zoom}`, (t) => hypMotion(chart, { k: 0, br: t, bi: 0 }, { zoom, aside: [out, 0] })]);
  zooms.push(['the band at 4, turned', (t) => hypMotion('band', { k: t, br: 0, bi: 0 }, { zoom: 4 })], ['Riemann\'s sphere, the plane turned', (t) => flatMotion('riemann', { turn: t })], ['the projective disc, turned', (t) => flatMotion('proj', { turn: t })]);
  for (const [what, of] of zooms) {
    const unit = farthest(of(1e-3)) / 1e-3, steps = (px) => { const motion = of(px / unit); return over(motion, waves, (p) => takeSteps(p, motion, { many: 2 }).blurSteps); };
    near(steps(0.75 * from), 1, 1e-9, `${what}: a slow one`); assert.ok(steps(1.3 * full) > 1.95, `${what}: a fast one, ${steps(1.3 * full)}`);
  }
});

// ---- the step before

/** Pictures by the px that the plane goes in each, and the ms after the one before: how many steps long the exposure of each is. `null`: a picture that stands; `hold`: so many under a hand that rests after them, and `then`: more pictures. */
const steps = (list, { hold = 0, then = [] } = {}) => over({ W: 1376, H: 864 }, waves, (p) => {
  let x = 0, before = null; const view = { chart: 'plane', cx: 688, cy: 432, Rpx: 400, scaleE: 100 }, domain = { kind: 'E', walls: [], inv: [1, 0, 0, 1], e1: [1, 0], e2: [0, 1] }, pose = (s) => ({ kind: 'E', Vi: [1, 0, -s / 100, 0, 1, 0] }), draw = (shut) => +(p.draw({ domain, view, picToDom: pose(x), shut }).blurSteps ?? 1).toFixed(3);
  const go = (px) => { const [step, ms = 0] = [px].flat(); p.wait(ms); if (step === null) return draw(null); before = pose(x); x += step; return draw({ open: 2, exposed: 1, taps: 8, shutter: 2, before }); }, out = list.map(go);
  for (let i = 0; i < hold; i++) { const part = [0.85, 0.6][i]; out.push(draw({ open: 2 * part, exposed: part, taps: 8, shutter: 2, before })); }
  return [...out, ...then.map(go)];
});

test('there is none after a rest or a turn-about, little after a short step or in a late picture, and a hand that stops holds what it had', () => {
  assert.deepEqual(steps([40, 40, 40]), [1, 2, 2], 'from rest the first picture has none');
  assert.deepEqual(steps([40, 40, [40, 60], 40]), [1, 2, 1, 2], 'nor has one that comes so late that the picture has stood');
  assert.deepEqual(steps([40, 40, null, 40]), [1, 2, 0, 1], 'nor one after a picture that was drawn sharp');
  assert.deepEqual(steps([40, 40, -40, -40]), [1, 2, 1, 2], 'a turn-about');
  assert.deepEqual(steps([40, -10, 40]).slice(2), [1], 'and one after a little way back');
  assert.deepEqual(steps([100, 100, -40]), [1, 2, 1], 'nor one that goes back over a part of the way');
  assert.deepEqual(steps([10, 40, 40]), [1, 1.25, 2], 'as long as the step before was');
  assert.deepEqual(steps([40, 120, 40]), [1, 1.333, 2], 'a picture that came two beats late');
  // (the last step fades over two pictures more, in which the picture stands: fluid-shutter.js, heldExposure. With the soft end it was a smear of 1.7 steps and of 1.2, that reached back past the rest)
  assert.deepEqual(steps([40, 40, 40], { hold: 2 }).slice(2), [2, 0.85, 0.6], 'a hand that stops');
  assert.deepEqual(steps([40, 40, 40], { hold: 1, then: [40, 40] }).slice(3), [0.85, 1, 2], 'and one that rests for a picture and goes on');
  assert.deepEqual(steps([40, 40, 40]).length, 3);
});

test('the same picture drawn again is as it was, and the one after it too: a snapshot asks for that', () => over({ W: 900, H: 640 }, waves, (p) => {
  const motion = flatMotion('plane', { slide: [0.44, 0] }), told = (n) => ({ domain: motion.domain, view: motion.view(n), picToDom: motion.pose(n), shut: { open: 2, exposed: 1, taps: 8, shutter: 2, before: motion.before(n) } });
  for (const n of [1, 2, 3]) p.draw(told(n)); const has = p.light(300, 200); p.print.redraw();
  assert.equal(p.light(300, 200), has); near(p.print.stats().blurSteps, 2, 0.02, 'drawn again'); near(p.draw(told(4)).blurSteps, 2, 0.02, 'the one after it');
}));

test('after a picture under an open shutter in which nothing went there is none either, in any chart', () => {
  for (const [what, motion] of everyChart(44)) over(motion, waves, (p) => {
    const told = (n, before) => ({ domain: motion.domain, view: motion.view(n), picToDom: motion.pose(n), shut: { open: 2, exposed: 1, taps: 8, shutter: 2, before } });
    p.draw(told(1, motion.before(1))); p.draw(told(1, { ...motion.before(2) })); const said = p.draw(told(2, motion.before(2)));
    // (by its last digits such a step before had a length, and the way back along it was one divided by nothing)
    assert.ok(said.blurSteps === 1 && p.passes.every(({ u }) => u.uTap.slice(0, u.uTaps).flat().every(Number.isFinite)), `${what}: ${said.blurSteps} steps, ${JSON.stringify(p.passes[0].u.uTap[0])}`);
  });
});

test('nor is there one along a step on another kind of surface, where one is put in the place of another in the midst of a motion', () => {
  const kinds = [hypMotion('disc', { k: 0, br: 40 / D / 2, bi: 0 }), flatMotion('riemann', { ball: [0, 40 / D, 0] }), flatMotion('plane', { slide: [0.4, 0] }), ballMotion('peirce', { ball: [0, 40 / D, 0] })];
  for (const was of kinds) for (const now of kinds) if (was !== now) over({ W: 900, H: 640 }, waves, (p) => { near(takeSteps(p, was, { many: 2 }).blurSteps, 2, 0.02, was.chart); assert.equal(takeSteps(p, now, { many: 1 }).blurSteps, 1, `${now.chart} after ${was.chart}`); near(takeSteps(p, now, { from: 2, many: 1 }).blurSteps, 2, 0.02, now.chart); });
});

test('a shutter of one frame has the even step at every speed, and so has a caller that names none', () => {
  for (const shut of [{ shutter: 1 }, { shutter: undefined }]) over({ W: 900, H: 640 }, waves, (p) => assert.equal(takeSteps(p, flatMotion('plane', { slide: [0.8, 0] }), { shut }).blurSteps ?? 1, 1));
});

/** The motion that takes each of these steps in turn, for the last picture of them: where what stood at a pixel u steps before is now, along the last step and past that along the one before, as the picture came. */
const inTurn = (motions) => ({ ...motions.at(-1), went: (x, y, u, n) => { const [was, now] = motions.slice(-2); if (u <= 1) return now.went(x, y, u, 0); const q = was.went(x, y, u - 1, 0); return q && now.went(q[0], q[1], 1, 0); } });

test('under a hand that curves the end goes back along the way that the picture really came, in the plane, on the disc and on a ball', () => {
  // (three steps of 40 px, each turned by 17 degrees from the one before. Laid on straight, half of the light of the picture lay up to 12 px beside its way)
  const dir = (k) => [Math.cos(0.2 + 0.3 * k), Math.sin(0.2 + 0.3 * k)], size = { W: 900, H: 640 }, view = { chart: 'plane', cx: 450, cy: 320, Rpx: 300, scaleE: 100 };
  const plane = [0, 1, 2].map((k) => flatMotion('plane', { slide: dir(k).map((v) => 0.4 * v) }, size)), disc = [0, 1, 2].map((k) => { const [x, y] = dir(k); return hypMotion('disc', { k: 0, br: (40 * x) / D / 2, bi: (40 * y) / D / 2 }, size); }), globe = [0, 1, 2].map((k) => { const [x, y] = dir(k); return ballMotion('globe', { ball: [(-40 * y) / D, (40 * x) / D, 0] }, size); }), near2 = [0, 1, 2].map((k) => { const [x, y] = dir(k); return flatMotion('riemann', { ball: [(-40 * y) / D, (40 * x) / D, 0] }, size); });
  // (each picture's pose and the one before it, of a hand that does these steps one after the other)
  const I = [1, 0, 0, 0, 1, 0, 0, 0, 1], boost = (k) => { const [x, y] = dir(k), a = Math.atan2(y, x); return mul(rot(a), mul(tx(40 / D), rot(-a))); };
  for (const [what, motions, stand, go] of [
    ['the plane', plane, [1, 0, 0, 0, 1, 0], (V, k) => [1, 0, V[2] - 0.4 * dir(k)[0], 0, 1, V[5] - 0.4 * dir(k)[1]]], ['the disc', disc, I, (M, k) => { const S = boost(k), J = [S[0], S[3], -S[6], S[1], S[4], -S[7], -S[2], -S[5], S[8]]; return mul(M, J); }],
    ['the globe', globe, rodrigues(0.3, -0.4, 0.2), (V, k) => mul3(rodrigues((-40 * dir(k)[1]) / D, (40 * dir(k)[0]) / D, 0), V)], ['Riemann\'s sphere', near2, null, null],
  ]) over(size, waves, (p) => {
    let said, at = stand, R = near2[0].before(1).riemannView;
    for (let k = 0; k < 3; k++) {
      const m = motions[k]; let pose, before, seen = m.view(0);
      if (go) { const next = go(at, k), key = what === 'the plane' ? 'Vi' : what === 'the disc' ? 'M' : 'view'; pose = { [key]: next }; before = { [key]: at }; at = next; } else { const next = mul3(rodrigues((-40 * dir(k)[1]) / D, (40 * dir(k)[0]) / D, 0), R), G = { ...seen.euclidGeom, near: null, riemannView: next }; pose = { Vi: [1, 0, 0, 0, 1, 0] }; before = { Vi: pose.Vi, riemannView: R }; seen = { ...seen, euclidGeom: G }; R = next; }
      said = p.draw({ domain: m.domain, view: what === 'the plane' ? { ...view, euclidGeom: seen.euclidGeom } : seen, picToDom: pose, shut: { open: 2, exposed: 1, taps: 8, shutter: 2, before } });
    }
    const real = inTurn(motions), straight = motions[2], got = offItsMean(p, real, 0, said), other = offItsMean(p, straight, 0, said);
    assert.ok(said.blurSteps > 1.9 && got.seen > 5, `${what}: ${said.blurSteps} steps, ${got.seen} places`); assert.ok(got.most < 0.025 && other.most > 2 * got.most, `${what}: ${(100 * got.most).toFixed(1)} % of white off the mean along its own way, and ${(100 * other.most).toFixed(1)} % off that along the last step alone`);
  });
});

test('the older turn of Riemann\'s sphere is told about its axis as this step has turned that: the two together take a place where the picture took it', () => {
  const size = { W: 900, H: 640 }, w = [[0.02, 0.3, 0.05], [0.22, 0.12, -0.04]], R0 = flatMotion('riemann', { ball: w[0] }, size).before(1).riemannView, R = [R0]; for (const v of w) R.push(mul3(rodrigues(...v), R.at(-1)));
  const args = (n) => { const seen = flatMotion('riemann', {}, size).view(0); return { ...size, domain: { kind: 'E' }, picToDom: { Vi: [1, 0, 0, 0, 1, 0] }, view: { ...seen, euclidGeom: { ...seen.euclidGeom, near: null, riemannView: R[n] } } }; }, step = (n) => stepOf(args(n), { Vi: [1, 0, 0, 0, 1, 0], riemannView: R[n - 1] });
  const { turnWas } = softTail(args(2), step(2), step(1), 1, 2), at = [0.3, -0.2, Math.sqrt(1 - 0.13)], told = apply3(rodrigues(...turnWas), apply3(rodrigues(...w[1]), at)), real = apply3(rodrigues(...w[1]), apply3(rodrigues(...w[0]), at));
  for (const i of [0, 1, 2]) near(told[i], real[i], 1e-9, 'the place two steps on');
});

test('an even hand has an even smear, however it curves: in the middle, beside it and by a rim', () => {
  // (the picture goes so that the place under the hand stays under it. The chart's own middle, by which the step before was told at first, goes to a third as far or three times as an even hand by a rim curves: the smear was now one step long and now two)
  const W = 1376, H = 864, slide = (p, q) => { const m = p.map((v, i) => v + q[i]), l = Math.sqrt(m[2] ** 2 - m[0] ** 2 - m[1] ** 2); return mul(halfTurn(m.map((v) => v / l)), halfTurn(p)); };
  for (const [chart, zoom, out] of [['disc', 1, 0], ['disc', 4, 0.8], ['disc', 8, 0.85], ['disc', 15, 0.9], ['klein', 8, 0.85], ['band', 1, 0], ['band', 4, 0], ['uhp', 1, 0]]) {
    const G = chartGeom(chart, W, H, 0, zoom, W, -out * zoom * 0.47 * H, 0), at = [W / 2, chart === 'band' ? 0.8 * H : H / 2], view = { chart, geom: G }, args = (M) => ({ W, H, domain: { kind: 'H' }, picToDom: { M }, view }), got = [];
    let M = [1, 0, 0, 0, 1, 0, 0, 0, 1], was = null;
    for (let n = 0; n < 30; n++) {
      const a = 0.3 + (n * Math.PI) / 15, [p, q] = [-15, 15].map((v) => unproject(G, at[0] + v * Math.cos(a), at[1] + v * Math.sin(a)).p), next = mul(M, inv(slide(p, q))), step = stepOf(args(next), { M }), { soft } = was ? softTail(args(next), step, was, 1, 2) : NO_END;
      if (was) got.push(soft); M = next; was = step;
    }
    assert.ok(Math.min(...got) > 0.75, `${chart} at ${zoom}: ${got.map((v) => v.toFixed(2)).join(' ')}`);
  }
});

test('where the step before was the faster one the end goes back at that one\'s pace, half as fast again as this step at the most, with no gap in it', () => {
  const W = 1376, H = 864, line = (x) => (Math.abs(x - 688) < 0.5 ? 0.8 : 0.02);
  // (a hand that brakes: how far behind the line its light reaches, and how even that lies)
  for (const [was, now, far] of [[50, 40, 40 + 50], [80, 40, 40 + 60], [40, 40, 80]]) over({ W, H }, line, (p) => {
    const at = [0, was, 2 * was, 2 * was + now], view = { chart: 'plane', cx: 688, cy: 432, Rpx: 400, scaleE: 100 }, domain = { kind: 'E', walls: [], inv: [1, 0, 0, 1], e1: [1, 0], e2: [0, 1] }, pose = (x) => ({ kind: 'E', Vi: [1, 0, -x / 100, 0, 1, 0] });
    for (let k = 1; k < 4; k++) p.draw({ domain, view, picToDom: pose(at[k]), shut: { open: 2, exposed: 1, taps: 8, shutter: 2, before: pose(at[k - 1]) } });
    let last = 0, gap = 0, dark = 0; for (let a = 0; a < 130; a += 0.5) { const l = p.light(688 - a, 400) - 0.02; if (l > 2e-4) { last = a; gap = Math.max(gap, dark); dark = 0; } else dark += 0.5; }
    near(last, far, 8, `${now} px after ${was}: its light reaches so far, px`); assert.ok(gap < 1.5, `${now} px after ${was}: a gap of ${gap} px in it`);
  });
});

test('whatever a hand does, from picture to picture, a ground of one tone comes out of the shutter as it went in, and the exposure is one step to two', () => {
  let s = 7, soft = 0; const R = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }, pick = (l) => l[Math.floor(R() * l.length)], lists = [1e-7, 5, 22, 64, 600].map((px) => everyChart(px));
  lists[0].forEach(([what, size], i) => over(size, () => 0.2, (p) => {
    for (let k = 0; k < 12; k++) {
      const motion = pick(lists)[i][1], n = 1 + Math.floor(3 * R()), part = pick([1, 1, 0.3]), zoom = R() < 0.3 ? { zoomLogDelta: pick([0.004, -0.03, 0.1, SLIDE_AS_ZOOM]), zoomPx: pick([0.2, 15, 90]), zoomOffsetX: pick([0, -200, 8e4]), zoomOffsetY: 70 } : {};
      const said = p.draw({ domain: motion.domain, view: motion.view(n), picToDom: motion.pose(n), tier: pick([0, 1, 2]), shut: R() < 0.1 ? null : { open: 2 * part, exposed: part, taps: 8, shutter: 2, before: { ...motion.before(n), ...zoom } } });
      if (!said.blurActive) continue;
      assert.ok(said.blurSteps > part - 1e-9 && said.blurSteps < 2 * part + 1e-9 && said.effectiveTaps >= 1, `${what}, picture ${k}: ${said.blurSteps} steps of ${part}, ${said.effectiveTaps} moments`); soft += said.blurSteps > part + 1e-9;
      for (let j = 0; j < 4; j++) { const [x, y] = [20 + 860 * R(), 20 + 600 * R()], l = p.light(x, y); assert.ok(Math.abs(l - 0.2) < 1e-3, `${what}, picture ${k}, at ${x.toFixed(0)}, ${y.toFixed(0)}: ${l}`); }
    }
  }));
  assert.ok(soft > 60, `${soft} pictures had a soft end`);
});

// ---- a zoom

/** A zoom of the disc, picture by picture: [how much larger, in logarithm, about which place], as fluid-shutter.js tells it. -> the length of each picture's exposure. */
const zooms = (p, list) => list.map(([grown, x, y], n) => { const motion = hypMotion('disc', { k: 0, br: 0, bi: 0 }), { cx, cy, Rpx } = motion.G, before = { ...motion.before(1), zoomLogDelta: grown, zoomPx: Math.abs(grown) * Math.min(Rpx + Math.hypot(x - cx, y - cy), Math.hypot(Math.max(x, 900 - x), Math.max(y, 640 - y))), zoomOffsetX: cx - x, zoomOffsetY: cy - y }; return +(p.draw({ domain: motion.domain, view: motion.view(0), picToDom: motion.pose(n + 1), shut: { open: 2, exposed: 1, taps: 8, shutter: 2, before } }).blurSteps ?? 1).toFixed(2); });

test('a zoom has the soft end by its own law about the place under the hand; one that turns round, or goes about another place, has none', () => over({ W: 900, H: 640 }, waves, (p) => {
  const at = [560, 250];
  assert.deepEqual(zooms(p, [[0.06, ...at], [0.06, ...at], [0.06, 562, 251], [-0.06, 562, 251], [-0.06, 562, 251], [-0.06, 480, 400]]), [1, 2, 2, 1, 2, 1]);
  p.wait(500); zooms(p, [[0.06, ...at], [0.06, ...at]]);
  near(p.light(...at), waves(...at), 1e-3, 'the place under the hand stands');
  const went = (x, y, u) => { const g = Math.exp(0.06 * u); return [at[0] + (x - at[0]) * g, at[1] + (y - at[1]) * g]; }, got = offItsMean(p, hypMotion('disc', { k: 0, br: 0, bi: 0 }), 0, { blurSteps: 2, shutN1: 9, shutN2: 10 }, waves, went);
  assert.ok(got.seen > 5 && got.goes > 14 && got.most < 0.01, `${(100 * got.most).toFixed(1)} % of white off the mean, of ${got.seen} places`);
}));

test('a zoom about a place aside is told as one about the chart\'s middle, with the slide beside it that brings the place back: it stands at every moment of the exposure, and not at the ends of the steps alone', () => {
  const size = { W: 900, H: 640 }, hand = [640, 180], grown = 0.12, back = 1 - Math.exp(grown), slide = [(back * (hand[0] - 450)) / 100, (-back * (hand[1] - 320)) / 100], motion = flatMotion('plane', { slide }, size);
  over(size, waves, (p) => {
    const said = takeSteps(p, motion, { zoom: () => ({ zoomLogDelta: grown, zoomPx: 60, zoomOffsetX: 0, zoomOffsetY: 0 }) }), went = (x, y, u) => { const f = Math.exp(grown * u); return [hand[0] + f * (x - hand[0]), hand[1] + f * (y - hand[1])]; }, got = offItsMean(p, motion, 0, said, waves, went);
    near(said.blurSteps, 2, 0.02, 'it has the soft end'); near(p.light(...hand), waves(...hand), 2e-3, 'the place under the hand stands'); assert.ok(got.seen > 5 && got.goes > 30 && got.most < 0.02, `${(100 * got.most).toFixed(1)} % of white off the mean, of ${got.seen} places`);
  });
});

test('two fingers that slide zoom a little too, in and out by turns, and a hand that takes the whole picture along is told as a zoom by a hair: both keep their soft end', () => over({ W: 900, H: 640 }, waves, (p) => {
  const trembling = takeSteps(p, flatMotion('plane', { slide: [0.4, 0.1] }), { many: 6, zoom: (n) => ({ zoomLogDelta: n % 2 ? 1.5e-3 : -1.2e-3, zoomPx: 0.9, zoomOffsetX: 20 * n, zoomOffsetY: -90 }) });
  near(trembling.blurSteps, 2, 0.03, 'a slide of two fingers');
  // (about a place so far off that all of the picture goes the same way: another one at each change of the hand's pace. exposure.js, SLIDE_AS_ZOOM)
  const along = [40, 44, 41, 37, -40].map((px) => { const motion = hypMotion('disc', { k: 0, br: 0, bi: 0 }); return +p.draw({ domain: motion.domain, view: motion.view(0), picToDom: motion.pose(1), shut: { open: 2, exposed: 1, taps: 8, shutter: 2, before: { ...motion.before(1), zoomLogDelta: SLIDE_AS_ZOOM, zoomPx: Math.abs(px), zoomOffsetX: px / SLIDE_AS_ZOOM, zoomOffsetY: 0 } } }).blurSteps.toFixed(1); });
  assert.deepEqual(along, [1, 1.9, 2, 2, 1], 'the whole picture along, faster and slower, and then back');
}));

// ---- the meters

test('the meters hear how long the exposure is and how close its moments stand; a picture at rest has none', () => over({ W: 1376, H: 864 }, waves, (p) => {
  const motion = flatMotion('plane', { slide: [0.487, 0] }, { W: 1376, H: 864 }), said = takeSteps(p, motion), told = p.print.blurInfo();
  assert.deepEqual({ ...told, blurSteps: +told.blurSteps.toFixed(3) }, { blurActive: true, blurTaps: 90, effectiveTaps: 45, blurPasses: 2, blurJitter: false, blurSteps: 2 }); assert.equal(said.blurSteps, told.blurSteps);
  // (Play at 16 times on a ball of the iPad's size: his note of Sat 12 Dec 2026, of the Voronoi)
  const of = (blurSteps, blurTaps) => computePerceptualGhosting({ stepPx: 48.7, dtMs: 1000 / 60, drawHz: 60, screenHz: 60, dpr: 2, blurActive: true, blurTaps, blurPasses: 2, blurSteps, spanPx: 864, edges: PRINT_EDGES.fields }).leakJnd;
  assert.ok(of(told.blurSteps, told.effectiveTaps) < 0.2 * of(1, 90), `${of(told.blurSteps, told.effectiveTaps).toFixed(1)} jnd for ${of(1, 90).toFixed(1)}`);
  p.draw({ domain: motion.domain, view: motion.view(4), picToDom: motion.pose(4), shut: null });
  assert.deepEqual(p.print.blurInfo(), { blurActive: false, blurTaps: 0, effectiveTaps: 0, blurPasses: 0, blurJitter: false, blurSteps: 0 });
}));
