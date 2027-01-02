// tube-ring-fluid.test.js — the fluid on the conformal ring of a tube (src/ring-chart.js): the programs' own text, run in plain Node (_glsl-card.js), held to the plane and to the group. A pixel is told from as many whole repeats of the piece nearer to the
// top (src/fluid-ring-round.js), so that a card has the digits for it, twenty-eight units off; under an assignment of "Time + Color" in the inks and at the time of the copy that it does lie in. And the fine window lies on the band over one round of the
// piece, which the ring shows again as often as that comes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chartGeom, project, scalesAt, unproject } from '../src/chart.js';
import { RADIAL_GLSL, bindRadialUniform } from '../src/radial-chart.js';
import { alongRing, holeRadius, ringInPane, setRingRound } from '../src/ring-chart.js';
import { INKS_ROUND_GLSL, pieceRound, RING_STEP_GLSL, windowRound } from '../src/fluid-ring-round.js';
import { SLIDE_FS, SLIDE_WINDOW_FS } from '../src/fluid-slide-shaders.js';
import { slideInWindow } from '../src/fluid-domain-slide.js';
import { goesOver } from '../src/fluid-loop-domain.js';
import { repeatsUnder } from '../src/ring-copies.js';
import { ringCopies } from '../src/euclid-chart.js';
import { standOnBand, waistLength } from '../src/band-line.js';
import { makeModel, setLen, settle, shift } from '../src/model.js';
import { baseFluidDomain, buildFluidDomain, foldPoint, picToDomMatrix, picToPieceRaw, strokeSplats, tcSetRetryMs, tcSigOf } from '../src/fluid-domain.js';
import { tcClear, tcInfo, tcParse, tcSet } from '../src/tc-store.js';
import { crossInk, inkCode, inkHome } from '../src/color-sym.js';
import { MAX_FLUID_WALLS } from '../src/domain-capacity.js';
import { hypFlowTravelPx, packHypWallBuf } from '../src/fluid-gl-programs.js';
import { BAKE_DISPLAY_UV_FS, DISPLAY_CACHED_H_FS, DISPLAY_H_FAST_FS } from '../src/fluid-shaders-display-h.js';
import { FLOW_FLUID_H_FS } from '../src/fluid-shaders-flow-h.js';
import { SHOCK_SHADERS } from '../src/fluid-shock-gl.js';
import { BLUR_H, FS_H as WATER_FS } from '../src/waves-gl.js';
import { COLOR_SYM_UNIFORMS_GLSL, COLOR_TURN_GLSL, GLSL_HDR } from '../src/fluid-shaders-common.js';
import { computeHypChildPlan, winResAtOne } from '../src/fluid-child-plan.js';
import { WIN_BAND, freshWindow, fromWin } from '../src/fluid-hyp-window.js';
import { computeViewportPptGrid, windowGain } from '../src/fluid-ppt.js';
import { HYP_ZOOM_SHADERS } from '../src/fluid-hyp-zoom-gl.js';
import { goesRound } from '../src/fluid-hyp-zoom-sync.js';
import { genExp4 } from '../src/chain-gl-geom.js';
import { bandPoint, det, inv, mul, tx } from '../src/hyp.js';
import { I3, lightIn, lightOut } from '../src/gl-math.js';
import { shader } from './_glsl-card.js';
import { evenTaps } from './_pixel-pane.js';
import { byTiles, hexagonTold, tileAt, tileTold } from './_slid.js';

tcSetRetryMs(0);
const TUBES = ['ff', 'fx', 'f*', '22f'], LAPTOP = [1427, 963], PHONE = [443, 771];
/** His screens, a zoom, how far the ring stands from the pane's middle, in the pane's own size, and the Length of the surface. */
const LOOKS = [[LAPTOP, 1, [0, 0], 2.4], [PHONE, 1, [0, 0], 0.8], [LAPTOP, 3, [0.1, 1.1], 2.4], [PHONE, 2, [0.6, 0], 5], [LAPTOP, 1, [0, 0], 7], [LAPTOP, 8, [0, 3], 5], [LAPTOP, 4, [0, -1.4], 7]];
/** Colors, times, both, and time that turns back, as an address has them; what the surface has generators for. */
const LAWS = { ff: ['c2.1', 'c3.1', 't3.1', 'c2.1_t2.1', 'c5.2'], fx: ['c2.1', 'c3.1', 't2.1', 't4.1', 'c3.1_t2.1'], 'f*': ['c2.1.0', 'c2.0.1', 't2.1.0', 'c2.1.1_t2.1.0'], '22f': ['c2.1.0', 'c2.1.1', 't2.1.1', 'c2.0.1_t2.1.1'] };
const tosses = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
const four = (f, at, n) => Array.from({ length: n }, (_, i) => Array.from(f.subarray(at + 4 * i, at + 4 * i + 4)));
const cols = (M) => [0, 1, 2].map((c) => [M[c], M[3 + c], M[6 + c]]);
/** A surface that is all funnel, of that Length, under that law, slid by some way along its waist: { m, d (the fluid's piece), P (the picture to it), many (after how many repeats the colors and the times are back) }; null where it has none. */
function pieceOf(sig, len, law, by = 0) {
  const m = makeModel(sig); tcClear();
  setLen(m, Object.keys(m.st.cuts)[0], len); standOnBand(m); shift(m, tx(by));
  if (law) tcSet({ ...tcParse(law), sig: tcSigOf(m) });
  const d = buildFluidDomain(m);
  if (law && (!d.tc || tcInfo().problem)) return null;
  const base = d.tc ? d.tc.base : d, many = repeatsUnder(d.tc, picToPieceRaw(m, base), waistLength(m));
  setRingRound(waistLength(m), ringCopies(many));
  return { m, d, P: picToDomMatrix(m, d), many };
}
const ring = ([W, H], zoom, [right, down]) => chartGeom('ring', W, H, 0, zoom, W, right * W, down * H);
/** What a program is told of the picture and of the piece. */
function told(G, d, P) {
  const buf = new Float32Array(16 * MAX_FLUID_WALLS), W = 4 * MAX_FLUID_WALLS, { count, inradiusCosh } = packHypWallBuf(d.walls, MAX_FLUID_WALLS, W, buf), M = d.colorSym?.basis, round = pieceRound(d, P.M, G);
  const u = {
    uChart: G.chartId, uUhp: [G.y0, G.S, 1, 0], uCenter: [G.cx, G.cy], uRpx: G.Rpx, uSize: [G.W, G.H], uDpr: 2, uInvPxScale: [0.5, 0.5], uDeepAxis: [0, 0, 0, 0], uPicToDom: cols(P.M), uColorPerm0: P.colorPerm || inkHome(d.colorSym),
    uWallW: four(buf, 0, MAX_FLUID_WALLS), uWallInv0: four(buf, W, MAX_FLUID_WALLS), uWallInv1: four(buf, 2 * W, MAX_FLUID_WALLS), uWallInv2: four(buf, 3 * W, MAX_FLUID_WALLS), uWallCount: count, uMaxFoldSteps: 24, uInradiusCosh: inradiusCosh,
    uColorSym: d.colorSym?.mode || 0, uSheets: d.colorSym?.sheets || 0, ...(M ? { uInk: [0, 1, 2].map((c) => M.M.slice(3 * c, 3 * c + 3)), uInkInv: [0, 1, 2].map((c) => M.Minv.slice(3 * c, 3 * c + 3)) } : null),
    uUhpPeriod: 0, uRingStep: [round.turn, round.from, round.there, round.back], uRingOwn: round.own, uDomCenter: d.domCenter, uDomHalf: d.domHalf, uDyeRes: 1024,
  };
  bindRadialUniform({ uniform4f: (loc, ...v) => { u[loc] = v; } }, { uRadial: 'uRadial' }, G);
  return u;
}
/** Px of the pane that lie on the ring. */
function pxOn(G, toss, n, off = 2.6) {
  const out = [];
  for (let k = 0; k < 400 * n && out.length < n; k++) { const x = toss() * G.W, y = toss() * G.H, at = unproject(G, x, y); if (at && Math.abs(Math.asinh(at.p[1])) < off) out.push([x, y, at.p]); }
  return out;
}
const farH = (a, b) => { const e = [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; return 2 * Math.asinh(0.5 * Math.sqrt(Math.max(0, e[0] * e[0] + e[1] * e[1] - e[2] * e[2]))); };
const byWall = (d, q, by = 2e-3) => d.walls.some(({ w }) => Math.abs(q[2] * w[2] - q[0] * w[0] - q[1] * w[1] - q[2]) < by * q[2]);
const eachCase = (go) => { for (const sig of TUBES) for (const [size, zoom, aside, len] of LOOKS) for (const law of [null, ...LAWS[sig]]) { const is = pieceOf(sig, len, law, 0.37 * len); if (is) go({ ...is, G: ring(size, zoom, aside), what: `${sig}${law ? ` ${law}` : ''} at a Length of ${len}, ${size.join(' by ')} at ${zoom}` }); } tcClear(); };

test('how far on the piece comes again: a repeat of the surface, and under an assignment as many as its walls say, with the inks and the time that the copy there has; and the ring has as many repeats as close them', () => {
  let laws = 0, inks = 0, times = 0;
  eachCase(({ m, d, P, many, G, what }) => {
    const round = pieceRound(d, P.M, G), len = waistLength(m), sym = d.colorSym;
    assert.ok(round.len > 0 && Math.abs(round.len / len - Math.round(round.len / len)) < 1e-9 && Math.abs(round.turn - G.rn * round.len) < 1e-12, `${what}: ${JSON.stringify(round)}`);
    assert.equal(G.repeats % many, 0, `${what}: ${many} close it, and it has ${G.repeats}`);
    if (!d.tc) { assert.ok(many === 1 && G.repeats === 8 && Math.abs(round.len - len) < 1e-9 && !round.there); return; }
    laws++;
    // (held to a place some way from the top: the copy so far on has what the walls on the way there say)
    for (const way of [1, -1]) {
      const p = bandPoint(0.21, 0.4), a = foldPoint(d, mulv(P.M, p), 400, P.colorPerm), b = foldPoint(d, mulv(P.M, bandPoint(0.21 + way * round.len, 0.4)), 400, sym ? crossInk(sym, P.colorPerm, 0) : null);
      if (byWall(d, a.q)) continue;
      assert.ok(farH(a.q, b.q) < 1e-3, `${what}: it is the same place of the piece`);
      if (!sym) continue;
      // (one round on, the copy has the inks and the sheet of the one here, after that change)
      const start = foldPoint(d, mulv(P.M, p), 400, crossInk(sym, P.colorPerm, way > 0 ? round.there : round.back));
      assert.deepEqual([...b.colorPerm], [...start.colorPerm], `${what}: ${way} round on`);
      if (round.there) { inks += b.colorPerm[0] !== a.colorPerm[0] || b.colorPerm[1] !== a.colorPerm[1]; times += b.colorPerm[2] !== a.colorPerm[2]; }
    }
  });
  assert.ok(laws > 60 && inks > 10, `${laws} assignments, ${inks} with other inks a round on, ${times} at another time`);
});
const mulv = (M, p) => [0, 1, 2].map((r) => M[3 * r] * p[0] + M[3 * r + 1] * p[1] + M[3 * r + 2] * p[2]);

test('a pixel is folded to its own place of the piece, in the inks and at the time of its copy, all the way round and at every Length', () => {
  const toss = tosses(31), sh = shader(DISPLAY_H_FAST_FS), bake = shader(BAKE_DISPLAY_UV_FS); let n = 0, far = 0;
  eachCase(({ d, P, G, what }) => {
    const u = told(G, d, P), sym = d.colorSym, round = pieceRound(d, P.M, G);
    sh.set(u); bake.set(u);
    for (const [x, y, p] of pxOn(G, toss, 7)) {
      // (the truth, by the page's numbers: from as many rounds nearer, with the change of each made one by one)
      const s = alongRing(p), turns = (s - round.from / G.rn) / round.len, k = Math.round(turns), near = bandPoint(s - k * round.len, Math.atan(p[1]));
      let perm = P.colorPerm ? [...P.colorPerm] : null;
      for (let i = 0; perm && i < Math.abs(k); i++) perm = crossInk(sym, perm, k > 0 ? round.there : round.back);
      const want = foldPoint(d, mulv(P.M, near), 400, perm);
      if (byWall(d, want.q) || Math.abs(Math.abs(turns - k) - 0.5) < 1e-3) continue;
      n++; far += Math.abs(s) > 12;
      const [q, got] = sh.call('foldHypQColor', [x, y], u.uChart, u.uUhp, u.uCenter, u.uRpx, u.uPicToDom, u.uWallCount, u.uMaxFoldSteps, u.uInradiusCosh, [0, 0, 0]);
      assert.ok(farH(q, want.q) * scalesAt(G, p)[0] < 0.1, `${what}: ${x.toFixed(1)}, ${y.toFixed(1)}, ${s.toFixed(2)} round, is ${q}, for ${want.q}`);
      if (sym) assert.deepEqual([...got], [...want.colorPerm], `${what}: ${x.toFixed(1)}, ${y.toFixed(1)}, ${k} rounds on, has the inks ${got}`);
      // (and as near as the page tells it straight, over the walls: those of f∗ at a Length of 7 are three hundredths off after two repeats)
      if (Math.abs(s) < 11) { const straight = foldPoint(d, mulv(P.M, p), 400, P.colorPerm); assert.ok(farH(straight.q, want.q) < (G.len > 6 ? 0.06 : 1e-3), `${what}: straight it is ${straight.q}, for ${want.q}`); if (sym) assert.deepEqual([...straight.colorPerm], [...want.colorPerm], `${what}: ${s} round`); }
      const long = sh.call('hypPixelLength', [x, y], G.chartId, u.uUhp, u.uCenter, G.Rpx, 2), unit = scalesAt(G, p)[0];
      assert.ok(Math.abs(long * 2 * unit - 1) < 1e-3, `${what}: a pixel is ${long} of the surface, with ${unit} px to a unit`);
    }
    // (off it, in the hole and beyond the rim)
    for (const [r, past] of [[1.01 * G.Rpx, 0.01 * G.Rpx], [0.97 * holeRadius(G), 0.03 * holeRadius(G)], [0.5 * (G.Rpx + holeRadius(G)), -0.5 * (G.Rpx - holeRadius(G))]]) assert.ok(Math.abs(sh.call('roundBeyond', r, G.Rpx) - past) < 1e-3 * G.Rpx, what);
  });
  assert.ok(n > 500 && far > 60, `${n} pixels, ${far} of them farther round than twelve units`);
});

test('the shutter reads each moment where the picture stood, by a turn of it; a tap of a zoom that stands past the rim or in the hole shows nothing; and how far its fastest place goes is told', () => {
  const toss = tosses(41), sh = shader(FLOW_FLUID_H_FS), placesOf = (G) => Object.assign(([u, v]) => [u * G.W, (1 - v) * G.H, 0, 1], { size: [G.W, G.H] });
  for (const [size, zoom, aside, len] of LOOKS) for (const by of [0.15, -0.31]) {
    setRingRound(len); const G = ring(size, zoom, aside), X = { k: 0, br: by / 2, bi: 0 }, u = {}; let most = 0;
    bindRadialUniform({ uniform4f: (loc, ...v) => { u[loc] = v; } }, { uRadial: 'uRadial' }, G);
    sh.set({ ...u, uChart: G.chartId, uDeepAxis: [0, 0, 0, 0], uSrc: placesOf(G), uSrcLinear: 1, uDstLinear: 1, uSrcFlipY: 0, uApplyRim: 0, uFromSharp: 1, uCssSize: [G.W, G.H], uDstBox: [G.W, G.H, 0, 0], uDstInv: [1 / G.W, 1 / G.H], uRect: [G.cx, G.H - G.cy, G.Rpx, 0], uUhp: [G.H - G.y0, G.S, 1, 0], uSrcScale: [1, 1], uTaps: 1, uTapsMat: [genExp4(X, 1)], uTapW: [1], uShaped: 0, uFirstSpan: 1, uDpr: 1 });
    for (const [x, y, p] of pxOn(G, toss, 16, 9)) {
      const want = project(G, bandPoint(alongRing(p) + by, Math.atan(p[1]))), far = Math.hypot(want[0] - x, want[1] - y);
      most = Math.max(most, far);
      if (!(want[0] > far + 2 && want[0] < G.W - far - 2 && want[1] > far + 2 && want[1] < G.H - far - 2)) continue;
      const o = sh.run({ gl_FragCoord: [x, G.H - y, 0, 1] })?.o;
      assert.ok(o && Math.hypot(o[0] - want[0], o[1] - want[1]) < 0.1 + 2e-6 * G.Rpx, `${len} at ${zoom}: ${x.toFixed(0)}, ${y.toFixed(0)} is read at ${o?.slice(0, 2)}, and stood at ${want.slice(0, 2)}`);
    }
    assert.ok(hypFlowTravelPx(G, G.W, G.H, X, 1, G.Rpx) > 0.93 * most, `${len} at ${zoom}: ${hypFlowTravelPx(G, G.W, G.H, X, 1, G.Rpx)} px, and a place goes ${most}`);
  }
});

test('the fine window lies on the band, over what the pane shows of one round of the piece: every pixel is read at its own place of it, in its own inks, and none in its soft border', () => {
  const toss = tosses(51), sh = shader(DISPLAY_CACHED_H_FS); let n = 0, on = 0, turned = 0;
  eachCase(({ d, P, G, what }) => {
    const round = windowRound(d, P.M, G), plan = computeHypChildPlan('ring', { W: G.W, H: G.H, zoom: G.zoom, G, round }), seen = ringInPane(G, G.W, G.H), one = pieceRound(d, P.M, G), sym = d.colorSym;
    // (a whole number of the piece's own repeats, after which it has the inks and the time that it had)
    if (one.len) { let perm = P.colorPerm ? [...P.colorPerm] : null; const many = Math.round(round / one.len); assert.ok(round > 0 && Math.abs(round / one.len - many) < 1e-9, what); if (perm) { for (let i = 0; i < many; i++) perm = crossInk(sym, perm, one.there); assert.deepEqual([...perm], [...P.colorPerm], what); turned += many > 1; } }
    if (plan.visible === false) { assert.ok(!round || Math.min(seen.half, round / 2) > 2.4, `${what}: no window, and ${round}, ${JSON.stringify(seen)}`); return; }
    on++;
    assert.ok(plan.winMode === WIN_BAND && plan.C[8] < 12 && fromWin(WIN_BAND, plan.winHalf[0], plan.winCenter[1], [0, 0, 0]).every(Number.isFinite), what);
    assert.ok(plan.winHalf[0] <= round / 2 / 0.87 && Math.abs(plan.winCenter[1]) + plan.winHalf[1] <= Math.PI / 2, `${what}: ${plan.winHalf}`);
    // (the window's picture says where each of its texels lies on it, in the first two colors)
    const u = told(G, d, P), top = Math.asinh(plan.Cinv[2]);
    sh.set({ ...u, uHypChildDye: Object.assign(([a, b]) => [a, b, 0, 1], { size: [512, 512] }), uFilter: 1, uHypChildParams: [1, 1], uHypChildDyeRes: 512, uHypChildInvC: cols(I3), uHypChildMode: plan.winMode, uHypChildCenter: plan.winCenter, uHypChildInv2Half: plan.winHalf.map((h) => 0.5 / h), uHypChildFeather: plan.feather, uHypChildDyeSize: [512, 512], uHypChildRound: [top, round, 1] });
    for (const [x, y, p] of pxOn(G, toss, 8)) {
      const s = alongRing(p) + top, k = Math.round(s / round), want = [(s - k * round) / (2 * plan.winHalf[0]) + 0.5, (Math.atan(p[1]) - plan.winCenter[1]) / (2 * plan.winHalf[1]) + 0.5];
      if (Math.abs(Math.atan(p[1])) > 1.27 || Math.abs(Math.abs(s / round - k) - 0.5) < 1e-3) continue;
      n++;
      const got = sh.call('applyHypChild', [0, 0, 0, 0], [x, y], 0);
      assert.ok(got[3] > 0.999 && Math.abs(got[0] - want[0]) < 2e-3 && Math.abs(got[1] - want[1]) < 2e-3, `${what}: ${x.toFixed(0)}, ${y.toFixed(0)}, ${s.toFixed(2)} from the window's middle, is read at ${got}, for ${want}`);
    }
    assert.ok(winResAtOne(G, G.W, G.H, 0.9, 2) > 256, what);
  });
  assert.ok(on > 60 && n > 300 && turned > 10, `${on} windows, ${n} pixels, ${turned} pieces that have other inks a repeat on`);
});

// (the piece is made anew at every ninth picture or so while a slider moves, and is of a moment ago in the others: slider-pace.js. Found on Tue 29 Dec 2026, before anybody had the ring: it was asked whether it goes round by the ring's repeat of now, which it has
//  not, and so it was read from the top all the way down. There the ring was cut from rim to hole, with two halves of a ball side by side, and all but its top leapt with every new piece; and brought nearer it lost its window for as long as the slider moved)
test('under the slider of the Length, whose piece is of a moment ago, all the repeats of the ring are one another\'s likeness, the seam is none, and what stands at the top and half a repeat from there stays: in the fine window too', () => {
  const toss = tosses(91), sh = shader(DISPLAY_H_FAST_FS), lit = shader(DISPLAY_CACHED_H_FS); let n = 0, windows = 0, inked = 0, least = 9;
  for (const sig of TUBES) for (const law of [null, LAWS[sig][0], LAWS[sig][1]]) for (const [size, zoom, aside, then, now] of [[LAPTOP, 1, [0, 0], 2.4, 2.52], [LAPTOP, 1, [0, 0], 1.3, 1.2], [LAPTOP, 3, [0.1, 1.1], 2.4, 2.3], [PHONE, 1, [0, 0], 5, 5.3], [LAPTOP, 8, [0, -2.9], 2.4, 2.55], [LAPTOP, 1, [0, 0], 7, 6.7]]) {
    const was = pieceOf(sig, then, law, 0.37 * then), what = `${sig}${law ? ` ${law}` : ''}, ${then} long and by now ${now}, ${size.join(' by ')} at ${zoom}`; if (!was) continue;
    const { m, d } = was, cut = Object.keys(m.st.cuts)[0], own = waistLength(m); setLen(m, cut, now); setRingRound(waistLength(m), ringCopies(was.many));
    const P = picToDomMatrix(m, d), G = ring(size, zoom, aside), round = pieceRound(d, P.M, G), u = told(G, d, P), sym = d.colorSym;
    if (!(was.many * then < 17)) continue;
    assert.ok(Math.abs(round.own - own / waistLength(m)) < 1e-9 && Math.abs(round.len / waistLength(m) - Math.round(round.len / waistLength(m))) < 1e-9 && Math.abs(round.turn - G.rn * round.len) < 1e-12, `${what}: ${JSON.stringify(round)}`);
    sh.set(u);
    const fold = (x, y) => sh.call('foldHypQColor', [x, y], u.uChart, u.uUhp, u.uCenter, u.uRpx, u.uPicToDom, u.uWallCount, u.uMaxFoldSteps, u.uInradiusCosh, [0, 0, 0]), turned = (x, y, a) => { const c = Math.cos(a), s = Math.sin(a), X = x - G.cx, Y = y - G.cy; return [G.cx + X * c - Y * s, G.cy + X * s + Y * c]; };
    for (const [x, y, p] of pxOn(G, toss, 6)) {
      const [a, inks] = fold(x, y), far = scalesAt(G, p)[0]; if (byWall(d, a)) continue;
      // (from as many of the piece's repeats nearer, and as far from the top as the piece has it)
      const s = alongRing(p), k = Math.round((s - round.from / G.rn) / round.len), near = bandPoint(round.own * (s - k * round.len), Math.atan(p[1])); let perm = P.colorPerm ? [...P.colorPerm] : null; for (let i = 0; perm && i < Math.abs(k); i++) perm = crossInk(sym, perm, k > 0 ? round.there : round.back);
      const want = foldPoint(d, mulv(P.M, near), 400, perm); if (byWall(d, want.q)) continue;
      assert.ok(farH(a, want.q) * far < 0.15, `${what}: ${x.toFixed(1)}, ${y.toFixed(1)}, ${s.toFixed(2)} round, is ${a}, for ${want.q}`); if (sym) { inked++; assert.deepEqual([...inks], [...want.colorPerm], what); }
      // (the same a repeat of the piece on, and seven)
      for (const on of [1, 3, -2]) { const [b] = fold(...turned(x, y, on * round.turn)); if (byWall(d, b)) continue; n++; assert.ok(farH(a, b) * far < 0.2, `${what}: ${x.toFixed(1)}, ${y.toFixed(1)}, and ${on} repeats on it is ${b}, for ${a}`); }
    }
    // (the two sides of the seam, a tenth of a px apart: the same place, or two over one wall from one another. It was another place by as many times the pull as the seam is repeats away)
    for (const f of [0.2, 0.5, 0.8]) {
      const r = holeRadius(G) + f * (G.Rpx - holeRadius(G)), [a, b] = [-0.05, 0.05].map((dx) => foldPoint(d, fold(G.cx + dx, G.cy + r)[0], 400).q), unit = scalesAt(G, unproject(G, G.cx + 0.05, G.cy + r).p)[0], apart = Math.min(farH(a, b), ...d.walls.map(({ gInv }) => farH(mulv(gInv, a), b)));
      assert.ok(apart * unit < 0.5, `${what}: at the seam, ${f} of the way out, its sides are ${(apart * unit).toFixed(1)} px from one another`);
    }
    // the window: over the piece's own round, and every pixel is read in it where the piece has that pixel
    const whole = windowRound(d, P.M, G), plan = computeHypChildPlan('ring', { W: G.W, H: G.H, zoom: G.zoom, G, round: whole, own: round.own }); assert.ok(whole > 0 && Math.abs(whole / own - Math.round(whole / own)) < 1e-9, `${what}: ${whole}`);
    if (plan.visible === false) continue;
    windows++; const top = Math.asinh(plan.Cinv[2]);
    lit.set({ ...u, uHypChildDye: Object.assign(([a, b]) => [a, b, 0, 1], { size: [512, 512] }), uFilter: 1, uHypChildParams: [1, 1], uHypChildDyeRes: 512, uHypChildInvC: cols(I3), uHypChildMode: plan.winMode, uHypChildCenter: plan.winCenter, uHypChildInv2Half: plan.winHalf.map((h) => 0.5 / h), uHypChildFeather: plan.feather, uHypChildDyeSize: [512, 512], uHypChildRound: [top, whole, round.own] });
    for (const [x, y, p] of pxOn(G, toss, 6)) {
      const s = round.own * alongRing(p) + top, want = [(s - whole * Math.round(s / whole)) / (2 * plan.winHalf[0]) + 0.5, (Math.atan(p[1]) - plan.winCenter[1]) / (2 * plan.winHalf[1]) + 0.5]; if (Math.abs(Math.atan(p[1])) > 1.27 || Math.abs(Math.abs(s / whole - Math.round(s / whole)) - 0.5) < 1e-3) continue;
      const got = lit.call('applyHypChild', [0, 0, 0, 0], [x, y], 0); least = Math.min(least, got[3]);
      assert.ok(got[3] > 0.999 && Math.abs(got[0] - want[0]) < 2e-3 && Math.abs(got[1] - want[1]) < 2e-3, `${what}: ${x.toFixed(0)}, ${y.toFixed(0)} is read in the window at ${got}, for ${want}`);
    }
  }
  tcClear(); assert.ok(n > 400 && windows > 12 && inked > 40, `${n} pixels, ${windows} windows, ${inked} in inks`);
});

// (both views tell every place by how far it stands from the middle of the picture, so many times as far on the piece as on the surface: so the middle has to be right. 22f's piece went with a hand by the hand's own way, and not by its share of the way round: a slide of 140 px right
//  after a pull by a fifth, before the fluid has gone over, left its ink 27 px beside its cone points. Found Wed 30 Dec 2026)
test('in the middle of the picture, from where the ring and the strip tell every other place, the piece has the very place that the surface has there, under a pull, as a hand slides the picture before the fluid has gone over, and told from another tile', () => {
  let n = 0;
  for (const sig of TUBES) for (const law of [null, ...LAWS[sig]]) for (const [then, now] of [[2.4, 2.95], [2.4, 1.95], [1.2, 1.5], [5, 4.1]]) {
    const was = pieceOf(sig, then, law, 0.37 * then); if (!was) continue;
    const { m, d } = was, cut = Object.keys(m.st.cuts)[0], sym = d.colorSym;
    const stands = (when) => {
      const b = buildFluidDomain(m), over = goesOver(m, d, b, picToDomMatrix(m, d)), what = `${sig}${law ? ` ${law}` : ''}, ${then} long and by now ${waistLength(m).toFixed(2)}, ${when}`; assert.ok(over?.slide, what);
      const [own, its] = [mulv(over.from, [0, 0, 1]), byTiles(over.slide, sym?.sheets ? over.pic.colorPerm[2] : 0)(mulv(over.to, [0, 0, 1]))].map((q) => foldPoint(d, q, 400, over.slide.pa.colorPerm)), apart = Math.min(farH(own.q, its.q), ...d.walls.map(({ gInv }) => farH(mulv(gInv, own.q), its.q)));
      n++; assert.ok(apart < 1e-6, `${what}: the piece has a place there ${(230 * apart).toFixed(1)} px from the surface's`);
      // (and where colors go over the walls, or each time has a sheet of its own, it is the same copy)
      if (sym && !byWall(d, own.q)) assert.deepEqual(own.colorPerm, its.colorPerm, `${what}: in other inks`);
    };
    for (const part of [0.3, 0.7, 1]) setLen(m, cut, then + part * (now - then)); stands('pulled');
    for (const by of [0.2, 0.25, 0.15]) shift(m, tx(by)); stands('slid by a hand');
    settle(m); stands('and told from the tile that is in the middle by then'); for (const by of [-0.7, -0.6]) shift(m, tx(by)); stands('slid back, and on');
    setLen(m, cut, now * 1.02); stands('pulled on');
  }
  tcClear(); setRingRound(2.4); assert.ok(n > 300, `${n} looks`);
});

// (the piece's own ink, which is all that there is where no window lies, stayed where it was on the plane as another piece came under it: a ball near the end of a repeat was left behind by half the pull, and stood beside the new one. For some hours of Tue 29 Dec 2026
// it went with the shape on these two views by a rule of their own, the window's ink by a third one, and on the band not at all: that is src/slide-map.js's now, in every view)
test('and as the fluid goes over to its next piece all the ink goes with the shape, the piece\'s own and the window\'s: each place has what stood at the same share of the way round, in the inks that it had', () => {
  const toss = tosses(97), sh = shader(SLIDE_FS), lit = shader(SLIDE_WINDOW_FS), res = 256, told_ = (d, P) => { const { uWallW, uWallInv0, uWallInv1, uWallInv2, uWallCount, uInradiusCosh } = told(ring(LAPTOP, 1, [0, 0]), d, P); return { uWallW, uWallInv0, uWallInv1, uWallInv2, uWallCount, uOldInradiusCosh: uInradiusCosh }; }; let n = 0, windows = 0;
  for (const sig of TUBES) for (const [then, next, now] of [[2.4, 2.98, 3], [2.4, 2.31, 2.28], [0.8, 0.88, 0.9], [5, 4.1, 4]]) {
    const m = makeModel(sig), cut = Object.keys(m.st.cuts)[0], set = (len) => { setLen(m, cut, len); return buildFluidDomain(m); }; tcClear(); setLen(m, cut, then); standOnBand(m); shift(m, tx(0.23)); const a = set(then), b = set(next); setLen(m, cut, now); setRingRound(now);
    const pa = picToDomMatrix(m, a), pb = picToDomMatrix(m, b), over = goesOver(m, a, b, pa), at = tileAt(over.slide), what = `${sig}, ${then} to ${next}, by now ${now}`; assert.ok(over.slide && over.ways.length === 1, what);
    const was = { ...told_(a, pa), uMaxFoldSteps: 24, uOldDomCenter: a.domCenter, uOldDomHalf: a.domHalf, uRes: res, uOldSheet: 0, uColorSym: 0, uSheets: 0, uInkAfter: cols(I3), uOldFoldDye: () => [0, 0, 0, 0], uSrc: Object.assign(([u, v]) => [u, v, 0.5, 1], { size: [res, res] }) };
    // (where on the piece before the ink of the place p of the picture stood; null where that is over a wall or by one)
    const stoodAt = (p) => { const f = foldPoint(a, mulv(pa.M, bandPoint((alongRing(p) * then) / next, Math.atan(p[1]))), 400), w = f.q.map((v) => v / (1 + f.q[2])); return byWall(a, f.q, 0.01) || f.q[2] > 9 ? null : [0, 1].map((k) => (w[k] - a.domCenter[k]) / (2 * a.domHalf[k]) + 0.5); };
    sh.set({ ...was, uNewDomCenter: b.domCenter, uNewDomHalf: b.domHalf, uNewSquare: [0, 0, res], uAsk: 0 });
    for (let i = 0; i < 40; i++) {
      const px = [0, 1].map(() => Math.floor(res * toss()) + 0.5), z = [0, 1].map((k) => b.domCenter[k] + ((2 * px[k]) / res - 1) * b.domHalf[k]), r2 = z[0] * z[0] + z[1] * z[1]; if (r2 > 0.8) continue;
      const y = [(2 * z[0]) / (1 - r2), (2 * z[1]) / (1 - r2), (1 + r2) / (1 - r2)]; if (foldPoint(b, y).steps) continue;
      const [t] = at(y), p = mulv(inv(pb.M), y), want = stoodAt(p); if (!want) continue;
      const got = sh.run({ ...hexagonTold(over.slide.map.hexes[t.y]), ...tileTold(t), gl_FragCoord: [...px, 0, 1] })?.o;
      n++; assert.ok(got && Math.hypot(got[0] - want[0], got[1] - want[1]) < 2e-3, `${what}: the place ${alongRing(p).toFixed(3)} along has the ink of ${got?.slice(0, 2)}, for ${want}`);
    }
    // the band's window: its own ink, as far as that goes. (On the ring and the strip it is drawn out with the waist, texel by texel: test/ink-by-view.test.js)
    const { winMode: mode, winCenter: center, winHalf: half, Cinv } = computeHypChildPlan('band', { W: LAPTOP[0], H: LAPTOP[1], zoom: 3, G: chartGeom('band', ...LAPTOP, 0, 3) }), laid = slideInWindow(over.slide, { mode, center, half, Cinv }), into = tileAt(laid), held = Math.asinh(Cinv[2]);
    lit.set({ ...was, uOwn: Object.assign(([u, v]) => [u, v, 0.25, 1], { size: [res, res] }), uWinSize: [res, res], uWinMode: mode, uWinCenter: center, uWinHalf: half, uToWin: cols(mul(Cinv, inv(over.slide.pa.M))) });
    for (let i = 0; i < 30; i++) {
      const px = [0, 1].map(() => Math.floor(res * toss()) + 0.5), w = [0, 1].map((k) => center[k] + ((2 * px[k]) / res - 1) * half[k]), it = into(fromWin(mode, ...w, [0, 0, 1])); assert.ok(it, what); if (Math.abs(w[1]) > 1.3) continue;
      const want = [(held + ((w[0] - held) * then) / next - center[0]) / (2 * half[0]) + 0.5, px[1] / res]; if (want.some((v) => v < 0.02 || v > 0.98)) continue;
      const got = lit.run({ ...hexagonTold(laid.map.hexes[it[0].y]), ...tileTold(it[0]), gl_FragCoord: [...px, 0, 1] })?.o;
      windows++; assert.ok(got && got[2] === 0.25 && Math.hypot(got[0] - want[0], got[1] - want[1]) < 3e-3, `${what}: ${w[0].toFixed(3)} along the window has the ink of ${got}, for ${want}`);
    }
  }
  assert.ok(n > 200 && windows > 200, `${n} places of the piece, ${windows} of the window`);
});

test('what comes into the window on the one side has gone out of it on the other: it is taken from there', () => {
  const sh = shader(HYP_ZOOM_SHADERS.HYP_ZOOM_SHIFT_INIT_FS), len = 2.4, half = [1.5, 1.2], took = [];
  sh.set({
    uSelf: Object.assign(([a, b]) => [a, b, 0.5, 1], { size: [256, 256] }), uParent: Object.assign(() => [0, 0, 0, 0], { size: [256, 256] }), uMNow: cols(I3), uWallCount: 0, uMaxFoldSteps: 8, uInradiusCosh: 1, uRes2: [256, 256], uPrevRes2: [256, 256], uForceInit: 0, uIsVel: 0, uParentRes: 256,
    uWinMode: 2, uWinCenter: [0, 0], uWinHalf: half, uPrevWinMode: 2, uPrevWinCenter: [0, 0], uPrevWinHalf: half, uOwnTo: [1, 2], uShiftM: cols(tx(0.2)), uShiftDet: 1, uMNowDet: 1, uDomCenter: [0, 0], uDomHalf: [1, 1],
  });
  for (const uPrevRound of [0, len]) { sh.set({ uPrevRound }); const at = [250.5, 128.5], x = (2 * (at[0] / 256) - 1) * half[0]; took.push([sh.run({ gl_FragCoord: [...at, 0, 1] }).o, x + 0.2]); }
  const [[without], [with_, was]] = took;
  assert.ok(without[2] < 0.01, `with no round it is the piece's: ${without}`);
  assert.ok(Math.abs(with_[0] - ((was - len) / (2 * half[0]) + 0.5)) < 4e-3 && with_[2] > 0.49, `${with_}, for ${(was - len) / (2 * half[0]) + 0.5}`);
  assert.ok(goesRound({ round: 2.4, half: [1.3, 1] }) && !goesRound({ round: 2.4, half: [1.1, 1] }) && !goesRound({ round: 0, half: [1.3, 1] }));
});

test('the window\'s ink meets itself where a round of it ends: a texel past that is the one a round nearer, wherever the flow has brought its ink from', () => {
  // (200 texels go into a round here, and the window has 256)
  const size = [256, 128], pitch = 2.4 / 200, uWinHalf = [128 * pitch, 64 * pitch], ink = ([a, b]) => [0.5 + 0.4 * Math.sin(2 * Math.PI * (((a - 0.5) * 256) / 200)), 0.5 + 0.4 * Math.sin(9 * b), 0.3, 1];
  const told_ = {
    uVelocity: Object.assign(() => [0.9, -0.2, 0, 1], { size: [64, 32] }), uDye: Object.assign(ink, { size }), uParentDye: Object.assign(() => [0, 0, 0, 0], { size }), uTexelSize: [1 / 256, 1 / 128], uRes2: size, uDt: 1 / 60, uDissip: 1, uAnchorParent: 0, uSeepRate: 0, uSeepCap: 0, uDyeLock: 0, uAnchorRate: 0, uInkIn: 0,
    uWinMode: 2, uWinCenter: [0, 0.1], uWinHalf, uWinRound: 200 / 256,
  };
  for (const name of ['HYP_ZOOM_ADVECT_DYE_FS', 'HYP_ZOOM_MACCORMACK_DYE_FS']) {
    const sh = shader(HYP_ZOOM_SHADERS[name]);
    sh.set({ ...told_, uDyeHat: Object.assign(([a, b], lod, isPlace) => ink(isPlace ? [(a + 0.5) / 256, (b + 0.5) / 128] : [a, b]), { size }), uDye: Object.assign(([a, b], lod, isPlace) => ink(isPlace ? [(a + 0.5) / 256, (b + 0.5) / 128] : [a, b]), { size }) });
    for (const x of [3, 14, 27, 230, 251]) for (const y of [20, 90]) {
      const a = sh.run({ gl_FragCoord: [x + 0.5, y + 0.5, 0, 1] }).o, b = sh.run({ gl_FragCoord: [x + (x < 128 ? 200 : -200) + 0.5, y + 0.5, 0, 1] }).o;
      assert.ok(a.every((v, i) => Math.abs(v - b[i]) < 1e-5), `${name}: at ${x} it is ${a}, and ${b} a round on`);
    }
    sh.set({ uWinRound: 0 });
    const a = sh.run({ gl_FragCoord: [3.5, 20.5, 0, 1] }).o; assert.ok(a.every(Number.isFinite), 'and a window that lies over no round goes as before');
  }
});

test('how fine the ink is on the ring is told by its own scale, with the window over it too, and the window is worth having where it is brought nearer', () => {
  for (const sig of TUBES) for (const [size, zoom, aside, len] of [[LAPTOP, 1, [0, 0], 2.4], [LAPTOP, 3, [0, 0.9], 2.4], [PHONE, 6, [0, 2], 2.4], [LAPTOP, 4, [0, 1.3], 0.8]]) {
    const { d, P } = pieceOf(sig, len, null), G = ring(size, zoom, aside), opts = { W: G.W, H: G.H, zoom, G, dpr: 2, dyeRes: 1024, M: P.M, maxFoldSteps: 24 }, own = computeViewportPptGrid(d, 'ring', opts), what = `${sig} at ${zoom}, ${len} long`;
    assert.ok(own.samples.length > 6 && own.worstPpt > 0 && Number.isFinite(own.worstPpt), `${what}: ${own.samples.length}, ${own.worstPpt}`);
    const plan = computeHypChildPlan('ring', { W: G.W, H: G.H, zoom, G, round: windowRound(d, P.M, G) });
    if (zoom < 2) continue;
    assert.notEqual(plan.visible, false, what);
    // (as many as a strong desk's window has at such a zoom, plan-fluid-parts.js, hypZoomDyeRes)
    const texels = 2560, win = freshWindow(plan.winMode, plan.winHalf, true, texels, 4096), gain = windowGain(d, 'ring', opts, { mode: plan.winMode, invC: plan.Cinv, center: plan.winCenter, feather: plan.feather, round: plan.round, ...win });
    assert.ok(gain > 1.2, `${what}: the window is ${gain} times as fine, ${win.dyeW} by ${win.dyeH}`);
    const with_ = computeViewportPptGrid(d, 'ring', { ...opts, hypChild: { active: true, blendWeight: 1, halfR: plan.wantHalfR, dyeRes: Math.max(win.dyeW, win.dyeH), mode: plan.winMode, invC: plan.Cinv, center: plan.winCenter, feather: plan.feather, round: plan.round, ...win } });
    // (short of a Length of one the ring is as much wider outside, and a window that is as fine everywhere on the band has fewer texels there: 2.3 px to one at the worst, and 1.4 at 2.4)
    assert.ok(with_.worstPpt < (len < 1 ? 2.6 : 1.75), `${what}: ${with_.worstPpt} px to a texel, and ${own.worstPpt} without it`);
  }
});

test('the shock filter\'s flow is told from as many repeats nearer too: a pixel far round has the way of the one there, turned as the ring is', () => {
  const sh = shader(SHOCK_SHADERS.SHOCK_VEL_H_FS), toss = tosses(61); let n = 0;
  for (const sig of TUBES) for (const [size, zoom, aside, len] of [[LAPTOP, 1, [0, 0], 2.4], [LAPTOP, 1, [0, 0], 7]]) {
    const { d, P } = pieceOf(sig, len, null, 0.4), G = ring(size, zoom, aside);
    sh.set({ ...told(G, d, P), uOnSheet: 0, uVelocity: Object.assign(() => [0.7, 0.2, 0, 1], { size: [64, 64] }) });
    for (const [x, y] of pxOn(G, toss, 10, 1.5)) {
      const by = (2 * Math.PI) / G.repeats, u = x - G.cx, v = y - G.cy, k = 1 + Math.floor(6 * toss()), c = Math.cos(k * by), s = Math.sin(k * by), at = [G.cx + u * c - v * s, G.cy + u * s + v * c];
      const a = sh.run({ gl_FragCoord: [2 * x, 2 * (G.H - y), 0, 1] })?.o, b = sh.run({ gl_FragCoord: [2 * at[0], 2 * (G.H - at[1]), 0, 1] })?.o;
      if (!a || !b || !(Math.hypot(a[0], a[1]) > 1e-3)) continue;
      n++;
      // (the way on the screen, y up or down alike: turned by the same angle, whichever way its sign goes)
      const turnA = Math.atan2(a[1], a[0]), turnB = Math.atan2(b[1], b[0]), off = [1, -1].map((w) => Math.abs(Math.sin(turnB - turnA - w * k * by)));
      assert.ok(Math.min(...off) < 0.02 && Math.abs(Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1])) < 0.03 * Math.hypot(a[0], a[1]), `${sig}, ${len} long, ${k} on: ${a}, ${b}`);
    }
  }
  assert.ok(n > 40, `${n} pixels`);
});

// (a step of a finger over the seam went the whole way back round, and twenty units off the top it had no length that a number could tell)
test('a finger lays its ink where it is, all the way round and over the seam, in the inks and at the time of the copy there, and pushes it the way that it goes, as hard as at the top', () => {
  const toss = tosses(81); let n = 0, far = 0, over = 0, inked = 0;
  eachCase(({ m, d, P, G, what }) => {
    const round = pieceRound(d, P.M, G), sym = d.colorSym, view = { geom: G, chart: 'ring', targetPx: 12, maxSteps: 1 }, step = ([x, y], along) => { const u = x - G.cx, v = y - G.cy, r = Math.hypot(u, v), a = along / r, c = Math.cos(a), s = Math.sin(a), k = 1 + 2 / r; return [G.cx + k * (u * c - v * s), G.cy + k * (u * s + v * c)]; };
    const seam = [1, -1].map((side) => { const r = 0.5 * (G.Rpx + holeRadius(G)); return [G.cx + side * 4, G.cy + r, unproject(G, G.cx + side * 4, G.cy + r)?.p, side * 9]; }).filter(([, , p]) => p);
    for (const [x, y, p, along = 9] of [...pxOn(G, toss, 5, 1.2), ...seam]) {
      const q = unproject(G, ...step([x, y], along))?.p; if (!q) continue;
      const s = alongRing(p), k = Math.round((s - round.from / G.rn) / round.len), by = alongRing(q) - s, back = by - 2 * G.half * Math.round(by / (2 * G.half)), near = [bandPoint(s - k * round.len, Math.atan(p[1])), bandPoint(s - k * round.len + back, Math.atan(q[1]))];
      let perm = P.colorPerm ? [...P.colorPerm] : null; for (let i = 0; perm && i < Math.abs(k); i++) perm = crossInk(sym, perm, k > 0 ? round.there : round.back);
      const want = foldPoint(d, mulv(P.M, near[1]), 400, perm); if (byWall(d, want.q)) continue;
      const laid = strokeSplats(m, d, { p }, { p: q }, [0.9, 0.4, 0.2], view), [a] = laid, [b] = strokeSplats(m, d, { p: near[0] }, { p: near[1] }, [0.9, 0.4, 0.2], view), is = `${what}: ${x.toFixed(0)}, ${y.toFixed(0)}, ${s.toFixed(1)} round, ${back.toFixed(3)} on`;
      n++; far += Math.abs(s) > 12; over += Math.abs(by - back) > 1; assert.equal(laid.length, 1, is);
      if (a.src) assert.ok(farH(a.src.q, want.q) < 1e-3, `${is}, is laid at ${a.src.q}, for ${want.q}`);
      if (a.symPerm) { inked++; assert.deepEqual([...a.symPerm], [...want.colorPerm], `${is}, in other inks than the copy there`); }
      // (as hard as the same step k repeats nearer, if that copy has the same inks: the one there may have them turned)
      const hard = (o) => Math.hypot(...(o.src ? o.src.v : o.copies[0].v)); if (!round.there) assert.ok(Math.abs(hard(a) - hard(b)) < 0.02 * hard(b) + 1e-6, `${is}, is pushed by ${hard(a)}, and at the top by ${hard(b)}`);
      assert.ok(Math.abs(a.radius - b.radius) < 0.01 * b.radius, `${is}, is ${a.radius} wide, and at the top ${b.radius}`);
    }
  });
  assert.ok(n > 400 && far > 40 && over > 40 && inked > 100, `${n} steps, ${far} of them farther round than twelve units, ${over} over the seam, ${inked} in inks`);
});

// (told from the top, as every other chart's are, the water of a Length of 7 was noise from two repeats round on)
test('the Ripples: a ring of water stands as far from its pebble as it does on the surface, all the way round; there is none past the rim and none in the hole; and a slide is exposed by the turn that it is', () => {
  const toss = tosses(71), water = shader(WATER_FS), shut = shader(BLUR_H); let n = 0, far = 0;
  eachCase(({ d, P, G, what }) => {
    if (d.tc) return;
    const u = told(G, d, P), round = pieceRound(d, P.M, G), drawn = (sh, x, y) => sh.run({ gl_FragCoord: [2 * x, 2 * (G.H - y), 0, 1] })?.o;
    water.set({ ...u, uCount: 1, uSrcB: [[-1, 1e9, 1, 0]], uSrcC: [[1, 0, 0, 0]], uSrcD: [[0, 1, 0, 0]], uSrcA: [[0, 0, 1, 0]], uRing: [0.5, 0.12, 1, 0.7], uLook: [3.2, 0, 1, 0], uDark: 1, uInk: [[1, 1, 1]] });
    for (const [x, y, p] of pxOn(G, toss, 8, 1.4)) {
      const s = alongRing(p), k = Math.round((s - round.from / G.rn) / round.len), { q } = foldPoint(d, mulv(P.M, bandPoint(s - k * round.len, Math.atan(p[1]))), 400);
      const pebble = foldPoint(d, mulv(P.M, bandPoint(round.from / G.rn + (toss() - 0.5) * G.len, 1.2 * (toss() - 0.5))), 400).q, off = farH(q, pebble), w = Math.min(0.12, 1.6 / scalesAt(G, p)[0]);
      if (off < 0.7 || byWall(d, q)) continue;
      n++; far += Math.abs(s) > 12;
      const seen = (at) => { water.set({ uSrcA: [[...pebble, at]] }); return drawn(water, x, y)[0]; };
      assert.ok(seen(off) > 0.94, `${what}: ${x.toFixed(0)}, ${y.toFixed(0)}, ${s.toFixed(1)} round: ${seen(off).toFixed(2)} on the ring of water`);
      for (const side of [-1.6, 1.6]) assert.ok(seen(off + side * w) < 0.1, `${what}: ${x.toFixed(0)}, ${y.toFixed(0)}, ${s.toFixed(1)} round: ${seen(off + side * w).toFixed(2)} beside it`);
    }
    for (const [r, on] of [[1.02 * G.Rpx, false], [0.96 * holeRadius(G), false], [0.98 * G.Rpx, true], [1.04 * holeRadius(G), true]]) assert.equal(!!drawn(water, G.cx + 0.6 * r, G.cy - 0.8 * r), on, `${what}: ${r.toFixed(0)} px out`);
    // (and through the shutter, in a picture that says of every place where it is)
    const by = 0.13 * G.len, step = tx(by), light = (at) => at.map((v, i) => lightIn(v / [G.W, G.H][i]));
    shut.set({ ...u, uPrevFromNow: cols(step), uShutTex: ([a, b]) => [a, 1 - b, 0.5, 1], ...evenTaps(2), uGrown: 0, uPivot: [0, 0] });
    for (const [x, y, p] of pxOn(G, toss, 4, 1.4)) {
      // (the moments stand on the straight way between the place and where the step took it, as on every chart of the plane)
      const was = mulv(step, p), places = [0.25, 0.75].map((t) => { const [a, b] = p.map((v, i) => v + t * (was[i] - v)); return project(G, [a, b, Math.hypot(1, a, b)]); });
      if (places.some(([a, b]) => !(a > 2 && b > 2 && a < G.W - 2 && b < G.H - 2))) continue;
      const got = drawn(shut, x, y), [a, b] = places.map(light), want = a.map((v, i) => lightOut((v + b[i]) / 2));
      for (const i of [0, 1]) assert.ok(Math.abs(got[i] - want[i]) < 4e-3, `${what}: ${x.toFixed(0)}, ${y.toFixed(0)} through the shutter is ${got.slice(0, 2)}, for ${want}`);
    }
  });
  assert.ok(n > 100 && far > 15, `${n} pixels, ${far} of them farther round than twelve units`);
});

test('so many repeats on, the inks are turned as often: the words of the page and of the card', () => {
  const sh = shader(`${GLSL_HDR}${COLOR_SYM_UNIFORMS_GLSL}${RADIAL_GLSL}${COLOR_TURN_GLSL}${RING_STEP_GLSL}${INKS_ROUND_GLSL}\nout vec4 o;\nvoid main() { o = vec4(0.0); }`);
  for (const [n, sheets] of [[3, 0], [2, 4], [5, 3]]) for (const [there, back] of [[1, n - 1], [n + 1, n + 1]]) {
    const sym = { mode: n, name: 'wheel', sheets };
    sh.set({ uColorSym: n, uSheets: sheets, uRingStep: [0, 0, there, back] });
    for (const from of [[0, 0, 0], [1, 1, sheets ? 1 : 0]]) for (const k of [0, 1, 3, -2, 8]) { let perm = from; for (let i = 0; i < Math.abs(k); i++) perm = crossInk(sym, perm, k > 0 ? there : back); assert.deepEqual([...sh.call('inksRound', from, k)], perm, `${n} inks, ${sheets} sheets, ${k} on`); }
  }
  assert.ok(inkCode({ mode: 3, name: 'wheel' }, [2, 1, 0]) === 5 && det(inv(mul(tx(1), tx(2)))) > 0 && baseFluidDomain(makeModel('ff')).walls.length === 2);
});
test.after(() => { tcClear(); setRingRound(2.4); });
