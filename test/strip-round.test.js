// strip-round.test.js — the fluid's fine window on the geodesic strip (src/strip-chart.js): over one round of its picture along the waist, which the strip shows again and again (src/fluid-child-plan.js, stripWindow; src/fluid-ring-round.js, windowRound).
//
// He had ff's Jets on the strip for eight minutes on Tue 29 Dec 2026, from 08:59. The page's own measure called them blurry: out in the two funnels a texel of the window was 4.7 px tall there, under a middle that was crisp. The window went from side to side of the pane, over the
// same picture two and a half times. The class (principle 0): every surface that has this view, at his screens' sizes, near and far, with the line in the middle and aside of it, at every Length, in every assignment of colors and times that the tests of the ring have.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chartGeom, unproject } from '../src/chart.js';
import { bindRadialUniform } from '../src/radial-chart.js';
import { setRingRound } from '../src/ring-chart.js';
import { bandHeight, stripAt } from '../src/strip-chart.js';
import { isBehind, windowRound } from '../src/fluid-ring-round.js';
import { repeatsUnder } from '../src/ring-copies.js';
import { ringCopies } from '../src/euclid-chart.js';
import { standOnBand, waistLength } from '../src/band-line.js';
import { makeModel, setLen, shift } from '../src/model.js';
import { buildFluidDomain, foldPoint, picToDomMatrix, picToPieceRaw, tcSetRetryMs, tcSigOf } from '../src/fluid-domain.js';
import { tcClear, tcInfo, tcParse, tcSet } from '../src/tc-store.js';
import { inkHome } from '../src/color-sym.js';
import { MAX_FLUID_WALLS } from '../src/domain-capacity.js';
import { packHypWallBuf } from '../src/fluid-gl-programs.js';
import { DISPLAY_CACHED_H_FS } from '../src/fluid-shaders-display-h.js';
import { HYP_ZOOM_SHADERS } from '../src/fluid-hyp-zoom-shaders.js';
import { computeHypChildPlan, winResAtOne } from '../src/fluid-child-plan.js';
import { WIN_BAND, freshWindow } from '../src/fluid-hyp-window.js';
import { computeViewportPptGrid } from '../src/fluid-ppt.js';
import { bandPoint, inv, tx } from '../src/hyp.js';
import { I3 } from '../src/gl-math.js';
import { shader } from './_glsl-card.js';

tcSetRetryMs(0);
const TUBES = ['ff', 'fx', 'f*', '22f'], LAPTOP = [1717, 908], TABLET = [1194, 760], PHONE = [412, 730];
/** A pane, a zoom, how far the middle of the pane is from the line, in the plane's unit, and the Length. */
const LOOKS = [[LAPTOP, 1, 0, 2.4], [LAPTOP, 1, -1.9, 2.4], [LAPTOP, 0.5, 0, 2.4], [LAPTOP, 1, 0.4, 0.8], [LAPTOP, 1, 0, 5], [LAPTOP, 1, 0, 7], [LAPTOP, 3, 1.2, 2.4], [LAPTOP, 8, 0, 5], [TABLET, 1, 0, 2.4], [PHONE, 1, 0, 2.4], [PHONE, 1, 1, 0.8], [PHONE, 2.5, 0, 5], [LAPTOP, 0.8, 0, 3.6], [PHONE, 0.8, 0, 5.4]];
/** Colors, times, both, and time that turns back, as an address has them. */
const LAWS = { ff: ['c2.1', 'c3.1', 't3.1', 'c2.1_t2.1'], fx: ['c2.1', 'c3.1', 't2.1'], 'f*': ['c2.1.0', 't2.1.0', 'c2.1.1_t2.1.0'], '22f': ['c2.1.0', 'c2.1.1', 't2.1.1', 'c2.0.1_t2.1.1'] };
const tosses = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
const cols = (M) => [0, 1, 2].map((c) => [M[c], M[3 + c], M[6 + c]]), mulv = (M, p) => [0, 1, 2].map((r) => M[3 * r] * p[0] + M[3 * r + 1] * p[1] + M[3 * r + 2] * p[2]);
const farH = (a, b) => { const e = [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; return 2 * Math.asinh(0.5 * Math.sqrt(Math.max(0, e[0] * e[0] + e[1] * e[1] - e[2] * e[2]))); };
const byWall = (d, q, by = 2e-3) => d.walls.some(({ w }) => Math.abs(q[2] * w[2] - q[0] * w[0] - q[1] * w[1] - q[2]) < by * q[2]);
/** The strip in a pane, its line `off` units aside of the middle. */
function strip([W, H], zoom, off) { const { S } = chartGeom('geodesic', W, H, 0, zoom); return chartGeom('geodesic', W, H, 0, zoom, W, W < H ? off * S : 0, W < H ? 0 : off * S); }
/** A surface that is all funnel, of that Length, under that law, slid by some way along its waist: its piece, and the picture to that; null where it has none. */
function pieceOf(sig, len, law) {
  const m = makeModel(sig); tcClear();
  setLen(m, Object.keys(m.st.cuts)[0], len); standOnBand(m); shift(m, tx(0.37 * len));
  if (law) tcSet({ ...tcParse(law), sig: tcSigOf(m) });
  const d = buildFluidDomain(m);
  if (law && (!d.tc || tcInfo().problem)) return null;
  setRingRound(waistLength(m), ringCopies(repeatsUnder(d.tc, picToPieceRaw(m, d.tc ? d.tc.base : d), waistLength(m))));
  return { d, P: picToDomMatrix(m, d) };
}
const eachCase = (go) => { for (const sig of TUBES) for (const [size, zoom, off, len] of LOOKS) for (const law of [null, ...LAWS[sig]]) { const is = pieceOf(sig, len, law); if (is) go({ ...is, len, G: strip(size, zoom, off), what: `${sig}${law ? ` ${law}` : ''} at a Length of ${len}, ${size.join(' by ')} at ${zoom}, ${off} off the line` }); } };
const planOf = (G, round = 0) => computeHypChildPlan('geodesic', { W: G.W, H: G.H, zoom: G.zoom, G, round });

// (a round of three repeats of 3.6, or of two of 5.4, is too long for a window, whose places would stand more than six units from its middle: for some hours of Tue 29 Dec 2026 there was none then, where the pane showed five of them and the strip had always had one)
test('the window lies over one round of the picture where the pane shows that much of it, and over what the pane shows where that is less, as it did, and where a round is too long', () => {
  let once = 0, part = 0, long = 0;
  eachCase(({ d, P, len, G, what }) => {
    const round = windowRound(d, P.M, G), plan = planOf(G, round), old = planOf(G), half = Math.max(G.W, G.H) / (2 * G.S);
    // (a whole number of the surface's own repeats)
    assert.ok(round > 0 && Math.abs(round / len - Math.round(round / len)) < 1e-9, `${what}: ${round}`);
    if (half >= round / 2 && round / 2 / 0.88 < 6) {
      assert.ok(plan.winMode === WIN_BAND && plan.round === round && plan.winHalf[0] > round / 2 && plan.winHalf[0] < 0.6 * round, `${what}: ${plan.winHalf}, for a round of ${round}`);
      // (its picture is whole to .912 of the way out, and so all of the round is)
      assert.ok(0.912 * plan.winHalf[0] > round / 2, what);
      if (old.visible !== false) { assert.deepEqual([plan.winCenter, plan.winHalf[1]], [old.winCenter, old.winHalf[1]], `${what}: across the line it is what it was`); assert.ok(plan.winHalf[0] <= old.winHalf[0] * (1 + 1e-9), `${what}: and along it no longer`); }
      once++;
    } else {
      assert.deepEqual([plan.winCenter, plan.winHalf, plan.C, plan.visible, !!plan.once], [old.winCenter, old.winHalf, old.C, old.visible, false], what); part++;
      if (half >= round / 2 && half < 6) { long++; assert.notEqual(plan.visible, false, what); }
    }
  });
  assert.ok(once > 90 && part > 15 && long > 3, `${once} over a round, ${part} over less, ${long} of a round too long`);
});

test('a piece of another Length than the surface has by now, as under a slider, is known by it, and comes again after its own', () => {
  for (const sig of TUBES) for (const law of [null, LAWS[sig][0]]) {
    const { d, P } = pieceOf(sig, 2.4, law), G = strip(LAPTOP, 1, 0), round = windowRound(d, P.M, G); assert.ok(round > 0 && !isBehind(d, G), `${sig} ${law}: ${round}`);
    // (2.39 for 2.4: four repeats of the one were taken for four of the other, and a window lay over them)
    for (const len of [2.39, 2.3, 1.2, 2.41, 4.8]) { setRingRound(len); assert.ok(isBehind(d, G) && windowRound(d, P.M, G) === round, `${sig} ${law}: the piece has a Length of 2.4, and the surface ${len}: ${windowRound(d, P.M, G)}`); }
    setRingRound(2.4); assert.ok(!isBehind(d, chartGeom('band', G.W, G.H, 0, 1)), 'and on the band nobody asks');
  }
});

test('a window that takes a round out of a wider one has two ends that meet: no cut goes through the ink there, and in the middle it is what it was', () => {
  // (under a slider the window lies over all of the pane, and each repeat has ink of its own for some seconds. Here the ink goes on growing along the pane, as no two repeats are alike)
  const sh = shader(HYP_ZOOM_SHADERS.HYP_ZOOM_SHIFT_INIT_FS), round = 2.4, half = [1.44, 1.2], was = [4.8, 1.2], px = 288, at = (x) => [((x / half[0] + 1) / 2) * px, 100.5];
  sh.set({
    uSelf: Object.assign(([a, b]) => [a, b, 0.5, 1], { size: [960, 256] }), uParent: Object.assign(() => [0, 0, 0, 0], { size: [256, 256] }), uMNow: cols(I3), uWallCount: 0, uMaxFoldSteps: 8, uInradiusCosh: 1, uRes2: [px, 256], uPrevRes2: [960, 256], uForceInit: 0, uIsVel: 0, uParentRes: 256,
    uWinMode: 2, uWinCenter: [0, 0], uWinHalf: half, uPrevWinMode: 2, uPrevWinCenter: [0, 0], uPrevWinHalf: was, uPrevRound: 0, uOwnTo: [1e3, 2e3], uShiftM: cols(I3), uShiftDet: 1, uMNowDet: 1, uDomCenter: [0, 0], uDomHalf: [1, 1],
  });
  const ink = (x) => sh.run({ gl_FragCoord: [...at(x), 0, 1] }).o, there = (x) => x / (2 * was[0]) + 0.5, cut = () => Math.abs(ink(1.195)[0] - ink(-1.195)[0]);
  sh.set({ uJoin: [0, 0.3] }); assert.ok(cut() > 0.2, `as it was laid before the two ends are ${cut()} apart`);
  sh.set({ uJoin: [round, 0.3] }); assert.ok(cut() < 0.01, `the two ends are ${cut()} apart`);
  for (const x of [-0.6, 0, 0.7]) assert.ok(Math.abs(ink(x)[0] - there(x)) < 2e-3, `${x} along it is ${ink(x)[0]}, for ${there(x)}`);
  // (and past an end it is the ink a round nearer, which the next step reads there too)
  for (const x of [1.25, 1.4]) assert.ok(Math.abs(ink(x)[0] - ink(x - round)[0]) < 2e-3, `${x} along: ${ink(x)[0]}, and ${ink(x - round)[0]} a round nearer`);
  let last = ink(0.6)[0]; for (let x = 0.65; x <= 1.2; x += 0.05) { const now = ink(x)[0]; assert.ok(Math.abs(now - last) < 0.045, `at ${x.toFixed(2)} it goes from ${last} to ${now}`); last = now; }
});

// (a round of f× and of 22f is two of their pieces, and under a slider the two went apart: a ball far from the middle was laid side by side with what it had been before, Tue 29 Dec 2026)
test('with another piece under a slider a window over a round is told by it: a place and all its images have one ink, and those on the piece have what lay there', () => {
  const sh = shader(HYP_ZOOM_SHADERS.HYP_ZOOM_SHIFT_INIT_FS), toss = tosses(5), G = strip(LAPTOP, 1, 0), px = [512, 512]; let apart = 0, images = 0;
  for (const sig of TUBES) for (const to of [2.52, 2.28]) {
    const was = pieceOf(sig, 2.4, null), old = planOf(G, windowRound(was.d, was.P.M, G)), { d, P } = pieceOf(sig, to, null), plan = planOf(G, windowRound(d, P.M, G)), what = `${sig} from 2.4 to ${to}`;
    const buf = new Float32Array(16 * MAX_FLUID_WALLS), { count, inradiusCosh } = packHypWallBuf(d.walls, MAX_FLUID_WALLS, 4 * MAX_FLUID_WALLS, buf);
    sh.set({
      uSelf: Object.assign(([a, b]) => [a, b, 0.5, 1], { size: px }), uParent: Object.assign(() => [0, 0, 0, 0], { size: px }), uWallTex: ([x, y]) => Array.from(buf.subarray(4 * (MAX_FLUID_WALLS * y + x), 4 * (MAX_FLUID_WALLS * y + x) + 4)),
      uMNow: cols(P.M), uWallCount: count, uMaxFoldSteps: 24, uInradiusCosh: inradiusCosh, uRes2: px, uPrevRes2: px, uForceInit: 0, uIsVel: 0, uParentRes: 512, uColorSym: 0, uInkFrom: [0, 0, 0], uJoin: [0, 0.3], uOwnTo: [1e3, 2e3], uShiftM: cols(I3), uShiftDet: 1, uMNowDet: 1, uDomCenter: [0, 0], uDomHalf: [1, 1],
      uWinMode: 2, uWinCenter: plan.winCenter, uWinHalf: plan.winHalf, uPrevWinMode: 2, uPrevWinCenter: old.winCenter, uPrevWinHalf: old.winHalf, uPrevRound: old.round, uHomeThen: cols(inv(P.M)),
    });
    const ink = ([s, h]) => sh.run({ gl_FragCoord: [(((s - plan.winCenter[0]) / plan.winHalf[0] + 1) / 2) * px[0], (((h - plan.winCenter[1]) / plan.winHalf[1] + 1) / 2) * px[1], 0, 1] }).o, there = ([s, h]) => [(s - old.round * Math.round(s / old.round)) / (2 * old.winHalf[0]) + 0.5, (h - old.winCenter[1]) / (2 * old.winHalf[1]) + 0.5], gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    for (let i = 0; i < 40; i++) {
      const at = [(toss() - 0.5) * plan.round, (toss() - 0.5) * 2.6], q = mulv(P.M, bandPoint(...at)), f = foldPoint(d, q); if (byWall(d, f.q, 0.02)) continue;
      const image = stripAt(mulv(inv(P.M), f.q)), home = [image[0], bandHeight(image[1])]; if (Math.abs(home[0]) > 0.49 * plan.round || Math.abs(home[1]) > 1.4) continue;
      sh.set({ uByPiece: 1 }); images++; const got = ink(at); assert.ok(gap(got, there(home)) < 3e-3, `${what}: ${at.map((x) => x.toFixed(2))} has the ink of ${got.slice(0, 2)}, for ${there(home)} of its image ${home.map((x) => x.toFixed(2))} on the piece`);
      sh.set({ uByPiece: 0 }); if (gap(ink(at), there(home)) > 0.02) apart++;
    }
  }
  assert.ok(images > 150 && apart > 40, `${images} places, and ${apart} of them had other ink told place by place`);
});

test('a pixel of the strip reads the window where its own place of the surface is, in its own inks, however far along the line it stands; and none of them in its soft border', () => {
  const toss = tosses(77), sh = shader(DISPLAY_CACHED_H_FS); let n = 0, far = 0, inked = 0;
  eachCase(({ d, P, G, what }) => {
    const round = windowRound(d, P.M, G), plan = planOf(G, round);
    if (plan.visible === false) return;
    const buf = new Float32Array(16 * MAX_FLUID_WALLS), w4 = 4 * MAX_FLUID_WALLS, four = (at) => Array.from({ length: MAX_FLUID_WALLS }, (_, i) => Array.from(buf.subarray(at + 4 * i, at + 4 * i + 4))), { count, inradiusCosh } = packHypWallBuf(d.walls, MAX_FLUID_WALLS, w4, buf), u = {};
    bindRadialUniform({ uniform4f: (loc, ...v) => { u[loc] = v; } }, { uRadial: 'uRadial' }, G);
    // (the window's picture says where each of its texels lies on it, in the first two colors)
    sh.set({
      ...u, uChart: G.chartId, uUhp: [G.y0, G.S, 1, 0], uCenter: [G.cx, G.cy], uRpx: G.Rpx, uSize: [G.W, G.H], uDpr: 2, uInvPxScale: [0.5, 0.5], uDeepAxis: [0, 0, 0, 0], uPicToDom: cols(P.M), uColorPerm0: P.colorPerm || inkHome(d.colorSym),
      uWallW: four(0), uWallInv0: four(w4), uWallInv1: four(2 * w4), uWallInv2: four(3 * w4), uWallCount: count, uMaxFoldSteps: 24, uInradiusCosh: inradiusCosh, uColorSym: d.colorSym?.mode || 0, uSheets: d.colorSym?.sheets || 0, uUhpPeriod: 0, uRingStep: [0, 0, 0, 0],
      uDomCenter: d.domCenter, uDomHalf: d.domHalf, uDyeRes: 1024, uCuspCount: 0, uHypSparkGain: 0, uSimTime: 0,
      uHypChildDye: Object.assign(([a, b]) => [a, b, 0, 1], { size: [512, 512] }), uFilter: 1, uHypChildParams: [1, 1], uHypChildDyeRes: 512, uHypChildInvC: cols(I3), uHypChildMode: plan.winMode, uHypChildCenter: plan.winCenter, uHypChildInv2Half: plan.winHalf.map((h) => 0.5 / h),
      uHypChildFeather: plan.feather, uHypChildDyeSize: [512, 512], uHypChildRound: [0, plan.round || 0],
    });
    for (let i = 0; i < 9; i++) {
      const x = toss() * G.W, y = toss() * G.H, { p } = unproject(G, x, y), [s, off] = stripAt(p), h = bandHeight(off), k = Math.round(s / round);
      if (Math.abs(h) > 1.4 || Math.abs(Math.abs(s / round - k) - 0.5) < 1e-3) continue;
      const want = [(s - k * round) / (2 * plan.winHalf[0]) + 0.5, (h - plan.winCenter[1]) / (2 * plan.winHalf[1]) + 0.5], got = sh.call('applyHypChild', [0, 0, 0, 0], [x, y], 0);
      n++; far += k !== 0;
      assert.ok(got[3] > 0.999 && Math.abs(got[0] - want[0]) < 2e-3 && Math.abs(got[1] - want[1]) < 2e-3, `${what}: ${x.toFixed(0)}, ${y.toFixed(0)}, ${s.toFixed(2)} along, is read at ${got}, for ${want}`);
      // (and there the surface has the same place, in the same inks and at the same time)
      const here = foldPoint(d, mulv(P.M, p), 400, P.colorPerm), there = foldPoint(d, mulv(P.M, bandPoint(s - k * round, h)), 400, P.colorPerm);
      if (byWall(d, here.q) || Math.abs(s) > 11) continue;
      assert.ok(farH(here.q, there.q) < (round > 6 ? 0.06 : 1e-3), `${what}: ${s.toFixed(2)} along is ${here.q}, and a round nearer ${there.q}`);
      if (d.colorSym) { inked++; assert.deepEqual([...here.colorPerm], [...there.colorPerm], `${what}: its inks ${k} rounds on`); }
    }
  });
  assert.ok(n > 700 && far > 250 && inked > 300, `${n} pixels, ${far} of them in another round, ${inked} with inks to compare`);
});

test('it asks for no more texels than the window of the whole pane had, and out in the funnels they are half as tall as they were', () => {
  for (const sig of TUBES) for (const [size, dpr] of [[LAPTOP, 2], [TABLET, 2], [PHONE, 2.625]]) for (const len of [0.8, 2.4, 5, 7]) {
    const { d, P } = pieceOf(sig, len, null), G = strip(size, 1, 0), round = windowRound(d, P.M, G), what = `${sig} at a Length of ${len}, ${size.join(' by ')}`;
    const was = winResAtOne(G, G.W, G.H, 0.9, dpr), now = winResAtOne(G, G.W, G.H, 0.9, dpr, round);
    assert.ok(now <= was && now > 256, `${what}: ${now} texels a side, and it had ${was}`);
    if (len !== 2.4) continue;
    const worst = [planOf(G), planOf(G, round)].map((plan, i) => {
      const win = freshWindow(plan.winMode, plan.winHalf, true, [was, now][i], 4096);
      return computeViewportPptGrid(d, 'geodesic', { W: G.W, H: G.H, zoom: 1, G, dpr, dyeRes: 1024, M: P.M, maxFoldSteps: 24, hypChild: { active: true, blendWeight: 1, halfR: plan.wantHalfR, dyeRes: Math.max(win.dyeW, win.dyeH), mode: plan.winMode, invC: plan.Cinv, center: plan.winCenter, feather: plan.feather, round: plan.round || 0, ...win } }).worstPpt;
    });
    assert.ok(worst[1] < 0.65 * worst[0], `${what}: ${worst[1].toFixed(2)} px to a texel at the worst, and it had ${worst[0].toFixed(2)}`);
  }
});
