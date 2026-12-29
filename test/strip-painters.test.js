// strip-painters.test.js — the prints on the geodesic strip (src/strip-chart.js): each painter's own shader, run in plain Node (_glsl-card.js), and the canvas's own laying, held to the plane's measure of a place, on the surfaces that
// have this view, at the laptop's size and at a phone's, where the strip stands upright, at zoom 1, nearer and farther, with the picture shifted along the ends. To a painter the strip is one more of the views that have two scales at a
// place (radial-chart.js, STRIP): what those are tested for stands in radial-chart, weave-radial, clocks-radial and draw-radial.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chartGeom, cornerRadius, funnelView, project, projectInto, scalesAt, unproject, viewRadius } from '../src/chart.js';
import { createPageSceneReach } from '../src/page-scene-reach.js';
import { carrier } from '../src/chart-carrier.js';
import { bindRadialUniform } from '../src/radial-chart.js';
import { bandHeight, stripAt, stripPoint, stripSeen, stripSides } from '../src/strip-chart.js';
import { RIBBON_VS, WEAVE_VS, FLOW_CHART_FS, FUNNEL_VS } from '../src/chain-gl-shaders.js';
import { KEPT_FS } from '../src/chain-gl-kept.js';
import { genExp4 } from '../src/chain-gl-geom.js';
import { cullHypBall, fadeZ } from '../src/chain-gl-insts.js';
import { largestPx, middleScale } from '../src/chain-gl-ribbons.js';
import { DISPLAY_H_FAST_FS } from '../src/fluid-shaders-display-h.js';
import { FLOW_FLUID_H_FS } from '../src/fluid-shaders-flow-h.js';
import { computeHypChildPlan, winResAtOne } from '../src/fluid-child-plan.js';
import { WIN_BAND, fromWin } from '../src/fluid-hyp-window.js';
import { hypFlowTravelPx } from '../src/fluid-gl-programs.js';
import { computeViewportPptGrid } from '../src/fluid-ppt.js';
import { FS_H as WAVES_FS } from '../src/waves-gl.js';
import { SHOCK_VEL_E_FS } from '../src/fluid-shock-shaders.js';
import { looseWeave } from '../src/page-weave.js';
import { WEAVE } from '../src/flat-weave.js';
import { bandOf, linesOf, weave } from '../src/weave.js';
import { bandLeftOut, BAND_MIN } from '../src/paint-2d.js';
import { scene } from '../src/pattern.js';
import { makeModel } from '../src/model.js';
import { baseFluidDomain, picToPieceRaw, tcSetRetryMs } from '../src/fluid-domain.js';
import { tcGroup, tcLocate } from '../src/tc-kernel.js';
import { apply3, invIso } from '../src/tc-group.js';
import { clocksOn, clockCopies, inScroll } from '../src/clocks.js';
import { scrollToPiece } from '../src/scroll-frame.js';
import { pieceFrames } from '../src/print-canvas.js';
import { kindsAt } from '../src/clocks-paint.js';
import { foldAt, foldOf, foldPicture } from '../src/clocks-fold-gl.js';
import * as MARKS from '../src/marks.js';
import { mirrorInk4, mirrorPen, hypLineArrowPlacements, hypArrowSpec, hypBasePx, markArrowOpts, markRefScale, screenScaleAt } from '../src/marks.js';
import { overlayClipOf } from '../src/tc-over.js';
import { createDrawInk } from '../src/draw-ink.js';
import { dist, mdot, mul, rot, tx, ty } from '../src/hyp.js';
import { genLog, so21StepToPSU } from '../src/vendor/motion/motion-60hz.js';
import { foldCard } from './_fold-card.js';
import { beside, inkAt, sent, stripOf, under } from './_weave-card.js';
import { shader } from './_glsl-card.js';
import { lineRecords } from './_line-records.js';

tcSetRetryMs(0);
assert.ok(SHOCK_VEL_E_FS);
const TUBES = ['ff', 'fx', 'f*', '22f'], LAPTOP = [1427, 963], PHONE = [443, 771], NO_EXPO = { open: 0, dPhi: 0, soft: 0, nSlices: 0 }, BG = [19, 19, 23], LOOKS = [[LAPTOP, 1, 0], [PHONE, 1, 0], [LAPTOP, 3, 0.8], [PHONE, 2, -0.6], [LAPTOP, 0.5, 0]];
const tosses = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
/** The strip in a pane, the middle of the picture `off` its line. */
function strip([W, H], zoom = 1, off = 0) { const { S } = chartGeom('geodesic', W, H, 0, zoom); return chartGeom('geodesic', W, H, 0, zoom, W, W < H ? off * S : 0, W < H ? 0 : off * S); }
const eachLook = (go) => { for (const [size, zoom, off] of LOOKS) go(strip(size, zoom, off), `${size.join(' by ')} at ${zoom}, ${off} off the line`); };
/** A picture whose every pixel says where it lies, for a program that looks another one up. */
const placesOf = (G) => Object.assign(([u, v]) => [u * G.W, (1 - v) * G.H, 0, 1], { size: [G.W, G.H] });
/** What a program is told of the chart. */
const told = (G) => { const u = { uChart: G.chartId, uUhp: [G.y0, G.S, 1, 0], uCenter: [G.cx, G.cy], uRpx: G.Rpx, uSize: [G.W, G.H], uDpr: 2, uDeepAxis: [0, 0, 0, 0] }; bindRadialUniform({ uniform4f: (loc, ...v) => { u[loc] = v; } }, { uRadial: 'uRadial' }, G); return u; };

test('the strands: a point stands where the chart has it, a band is as wide as the two scales make the way across it, and nothing of a picture goes out toward a rim', () => {
  const toss = tosses(2), sh = shader(RIBBON_VS);
  eachLook((G, what) => {
    sh.set(told(G));
    for (let i = 0; i < 25; i++) {
      const p = unproject(G, toss() * G.W, toss() * G.H).p, [want] = [project(G, p)], [at, k] = sh.call('proj', p, 0);
      if (Math.abs(stripAt(p)[0]) > 9) continue;
      assert.ok(Math.hypot(at[0] - want[0], at[1] - want[1]) < 0.01 && Math.abs(k - want[2]) < 1e-3 * want[2], `${what}: ${at}, ${k} for ${want}`);
      // (a step across a way that goes by w on the surface, and how long that is on the screen)
      const w = 2 * Math.PI * toss(), F = mul(tx(stripAt(p)[0]), ty(stripAt(p)[1])), side = [Math.cos(w), Math.sin(w)], h = 1e-4, step = (u) => project(G, [0, 1, 2].map((r) => F[3 * r] * Math.sinh(h) * u[0] + F[3 * r + 1] * Math.sinh(h) * u[1] + F[3 * r + 2] * Math.cosh(h)));
      const along = step([-side[1], side[0]]), over = step(side), t = [along[0] - want[0], along[1] - want[1]], len = Math.hypot(...t), bn = [t[1] / len, -t[0] / len], wide = Math.abs((over[0] - want[0]) * bn[0] + (over[1] - want[1]) * bn[1]) / h;
      const got = sh.call('acrossPx', p, at, bn, k), [first, across] = scalesAt(G, p), most = Math.hypot(first * bn[G.upright ? 0 : 1], across * bn[G.upright ? 1 : 0]);
      assert.ok(Math.abs(got - most) < 1e-3 * most && got >= wide - 0.02 * wide, `${what}: a band has ${got} px to the unit there, and ${wide} straight across it`);
    }
    assert.equal(fadeZ(G, 6), null, `${what}: no end of the list is in the picture`);
    assert.ok(largestPx(G, [0, 0, 1], { maxR: 1, maxScaleMul: 3 }) === G.S && middleScale(G) === G.S);
    assert.ok(!bandLeftOut(G, G.W, G.Rpx, [0, 1, 0], (0.51 * BAND_MIN) / G.S) && bandLeftOut(G, G.W, G.Rpx, [0, 1, 0], (0.49 * BAND_MIN) / G.S), what);
  });
});

test('a copy that is out of the picture is not asked of the card, and none that reaches into it is left out: by the ball that holds it, along the line and off it', () => {
  const toss = tosses(17); let out = 0, seen = 0;
  eachLook((G, what) => {
    const frame = { G, W: G.W, H: G.H, isDisc: false, isUhp: false, isBand: false, isKlein: false, useCull: true }, long = (G.upright ? G.H : G.W) / G.S;
    for (let k = 0; k < 120; k++) {
      const s = (toss() - 0.5) * 2.2 * long, d = (toss() - 0.5) * 9, r = 0.2 + 1.3 * toss(), T = mul(mul(tx(s), ty(d)), rot(6.28 * toss())), entry = { maxScaleMul: Math.exp(r), expNegMaxR: Math.exp(-r), sinhMaxR: Math.sinh(r), coshMaxR: Math.cosh(r) };
      assert.ok(Math.abs(T[5] - Math.sinh(d)) < 1e-9 * Math.cosh(d));
      // (what of the ball is where, by some of its points: is any in the picture, and how far is the box of them all beside it?)
      let isIn = false; const box = [Infinity, -Infinity, Infinity, -Infinity];
      for (let i = 0; i < 48; i++) for (const w of [0, 0.5, 1]) { const [x, y] = project(G, apply3(T, [Math.sinh(w * r) * Math.cos(0.131 * i), Math.sinh(w * r) * Math.sin(0.131 * i), Math.cosh(w * r)])); isIn ||= x > 0 && x < G.W && y > 0 && y < G.H; box[0] = Math.min(box[0], x); box[1] = Math.max(box[1], x); box[2] = Math.min(box[2], y); box[3] = Math.max(box[3], y); }
      const beside = Math.max(-box[1], box[0] - G.W, -box[3], box[2] - G.H), k0 = cullHypBall(frame, entry, T, 1.04, 0), one = `${what}: a ball of ${r.toFixed(2)} at ${s.toFixed(2)}, ${d.toFixed(2)}`;
      if (isIn) { seen++; assert.equal(k0, G.S, `${one} is in the picture`); }
      if (k0 < 0) out++; else assert.ok(beside < 0.03 * r * G.S, `${one} is kept, and ${beside.toFixed(1)} px beside it`);
    }
  });
  assert.ok(out > 300 && seen > 150, `${out} left out, ${seen} seen`);
});

test('the list of the copies goes from side to side of the pane at half the size too, under a slider and a hand on a machine that is slow, and none is left out of it as too small', () => {
  const no = () => false;
  for (const sig of TUBES) for (const [W, H] of [[1920, 929], [1717, 908], [443, 960]]) for (const zoom of [0.5, 1, 3]) for (const print of ['chain', 'quotient', 'jets', 'clocks']) for (const slow of [false, true]) {
    const m = makeModel(sig), G = chartGeom('geodesic', W, H, 0, zoom), disc = { Rpx: () => G.Rpx, cornerAt: () => cornerRadius(G), radius: () => viewRadius(G), chainGL: () => !slow, hasChainGL: () => !slow, rect: () => ({ width: W, height: H }) };
    const page = { view: { m, chartKind: 'geodesic', patZoom: zoom }, print: { kind: print, size: [], cornerSize: [] }, pane: { collar: print === 'quotient' ? Object.assign([], { byTile: true }) : null }, choice: { sel: [], active: null, pv: null }, layout: { mainTab: 'pattern' }, hand: { probe: null } };
    const walk = createPageSceneReach({ page, getDisc: () => disc, both: no, fluidy: () => print === 'jets', strandy: () => print === 'chain', figured: no, marksOn: () => true, isFrieze: no, activeEuclidChart: () => null, fluidHasStructuralOverlay: no, getProtoStats: () => null, printHasMirrors: no })
      .walkOf({ m, disc, preRaw: null, sliding: slow, moving: slow, allowOnlyLines: false, marksAlone: false, paneOn: false, inLodStill: false, byTiles: true, fluid: { hasDomain: () => true }, governor: { tier: slow ? 3 : 0 }, lodGov: { jsEma: slow ? 9 : 1, lod: slow ? 0.6 : 0, hasDir: slow, ux: 1, uy: 0 } });
    const what = `${sig} on ${W} by ${H} at ${zoom}, ${print}${slow ? ', slow' : ''}`, [along] = stripSeen(G);
    assert.ok(walk.rBase > along + 0.3 && walk.rBase < along + 2, `${what}: the list goes ${walk.rBase} out, and the pane ${along}`);
    assert.deepEqual([walk.scaleCull, walk.dirCull, walk.uhpCull], [null, null, null], what);
  }
});

test('the funnels: each end has its tint from the line out over all of its side of the picture, and its curves, each as far off the line as the last and one step more', () => {
  const seen = [0, 0, 0, 0], sh = shader(FUNNEL_VS);
  eachLook((G, what) => {
    for (const n of [[0, 1, 0], [0, -1, 0]]) {
      funnelView(G, n, G.Rpx, seen);
      assert.ok(!seen[0] && seen[1] === 1 && Math.abs(seen[2] - G.S) < 1e-9, `${what}: ${seen}`);
      sh.set(told(G));
      const box = (m) => { const at = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map((aCorner) => sh.run({ aCorner, aNorm: [...m, 1], aColor: [1, 1, 1, 1], aMeta: [0, 1, 0, 0], aTint: [1, 1, 1, 1] }).gl_Position), xs = at.map((c) => (0.5 + (0.5 * c[0]) / c[3]) * G.W), ys = at.map((c) => (0.5 - (0.5 * c[1]) / c[3]) * G.H); return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]; };
      // (its own side of the line and 4 px over it; and all of the picture where Play has the surface turned about a point of the line)
      const [x0, x1, y0, y1] = box(n), [along0, along1, off0, off1, line, side, long] = G.upright ? [y0, y1, x0, x1, G.cx, G.W, G.H] : [x0, x1, y0, y1, G.cy, G.H, G.W], inPane = (v) => Math.max(0, Math.min(side, v)), want = n[1] < 0 ? [0, inPane(line + 4)] : [inPane(line - 4), side];
      assert.ok(along0 < 0.01 && along1 > long - 0.01, `${what}: along the line it is laid from ${along0} to ${along1}`);
      assert.ok(Math.abs(off0 - want[0]) < 0.01 && Math.abs(off1 - want[1]) < 0.01, `${what}, ${n}: off the line it is laid from ${off0} to ${off1}, for ${want}`);
      const all = box([0.3, 0.95 * n[1], 0.02]); assert.ok(all[0] < 0.01 && all[1] > G.W - 0.01 && all[2] < 0.01 && all[3] > G.H - 0.01, `${what}, aslant: ${all}`);
    }
  });
});

test('over a print with a canvas of its own a line of the group lies over the cuff that it goes along, in motion as at rest: the waist of a tube is of one colour then', () => {
  // (the card has the marks in a picture that moves, and the canvas at rest, which strokes the cuffs first: disc-paint-2d.js)
  for (const chart of ['geodesic', 'band', 'disc', 'log']) for (const sig of ['ff', 'fx']) {
    const { records } = lineRecords(sig, chart, { over: true, by: null }), isCuff = (r) => r[8] - Math.max(r[9], r[10]) > 0.6, cuffs = records.map((r, i) => (isCuff(r) ? i : -1)).filter((i) => i >= 0), lines = records.map((r, i) => (isCuff(r) ? -1 : i)).filter((i) => i >= 0);
    assert.ok(cuffs.length && lines.length, `${sig} in ${chart}: ${cuffs.length} cuffs and ${lines.length} lines, ${records.map((r) => r.slice(8, 12).map((v) => v.toFixed(2)))}`);
    assert.ok(Math.max(...cuffs) < Math.min(...lines), `${sig} in ${chart}: the cuffs are laid as ${cuffs}, the lines as ${lines}`);
    assert.equal(cuffs.length, sig === 'ff' ? 2 : 1, `${sig} in ${chart}: a cuff to each of its ends, laid once`);
  }
});

const weaves = new Map();
function weaveOf(sig) { if (!weaves.has(sig)) { const m = makeModel(sig), W = weave(m, null, WEAVE); weaves.set(sig, { m, W: W.lmin > 0 && W.classes.length > 1 ? W : looseWeave(m) }); } return weaves.get(sig); }
test('the Weave: every place that lies on a band is under its strip and has its ink, and one beside every band has none', () => {
  const toss = tosses(8); let on = 0, off = 0;
  for (const sig of TUBES) eachLook((G, what) => {
    const { m, W } = weaveOf(sig), R = 9, lines = linesOf(m, W, scene(m, R, { cache: false, skipSegs: true }).tiles, R).map((l) => ({ n: l.n, half: bandOf(W, l.k).half })).filter((l) => l.half > 0);
    if (!lines.length) return;
    const { passes: [, band] } = sent([{ color: '#0072B2', lines }], G);
    for (let k = 0; k < 90; k++) {
      // (half of them beside the line that the strip lies along, where the bands of these surfaces are)
      const s = (toss() - 0.5) * 2, d = k % 2 ? 0.4 * (toss() - 0.5) : 4 * (toss() - 0.5), p = stripPoint(s, d), [x, y] = project(G, p);
      if (!(x > 1 && x < G.W - 1 && y > 1 && y < G.H - 1)) continue;
      const near = band.bands.filter((b) => beside({ n: b.subarray(0, 3) }, p) < 0.97 * b[3]), clear = band.bands.every((b) => beside({ n: b.subarray(0, 3) }, p) > 1.03 * b[3] + 1.5 / Math.min(...scalesAt(G, p)));
      for (const b of near) { on++; assert.ok(inkAt(band.u, b, x, y) >= 0.5 && under(stripOf(band.u, b, G), x, y), `${sig}, ${what}: ${x.toFixed(0)}, ${y.toFixed(0)} lies on a band and has ${inkAt(band.u, b, x, y)} of its ink`); }
      if (clear) { off++; for (const b of band.bands.slice(0, 12)) assert.ok(inkAt(band.u, b, x, y) < 0.02, `${sig}, ${what}: ${x.toFixed(0)}, ${y.toFixed(0)} lies on none`); }
    }
  });
  assert.ok(on > 150 && off > 150, `${on} places on a band, ${off} on none`);
});

test('the shutter of the strands reads a moment where the picture stood then: along the line every place as far, off it, in a turn, and in a zoom about the place under a hand', () => {
  const toss = tosses(21);
  eachLook((G, what) => {
    const sh = shader(FLOW_CHART_FS);
    for (const [S, z] of [[tx(0.12), 0], [tx(-0.05), 0.04], [ty(0.06), 0], [mul(tx(0.05), rot(0.03)), 0]]) {
      const X = genLog(so21StepToPSU(S), 1), about = z ? [0, 0.1 * G.S] : null;
      // (one tap, at the whole step's end: the place that a pixel's own stood at before, there in this picture)
      sh.set({ ...told(G), uSrc: placesOf(G), uSrcLinear: 1, uDstLinear: 1, uSrcFlipY: 0, uApplyRim: 0, uFromSharp: 1, uCssSize: [G.W, G.H], uDstInv: [1 / G.W, 1 / G.H], uRect: [G.cx, G.H - G.cy, G.Rpx, 0], uSrcRect: [0, 0, 0, 0], uUhp: [G.H - G.y0, G.S, 1, 0], uJit: [0, 0], uFast: 1, uTaps: 1, uTapPhase: 1,
        uTapsMat: [genExp4(X, 1)], uLabGen: [0, 0, 0, 0], uLabSpan: [0, 0], uLabGate: [0, 0, 1 / 60, G.Rpx], uZoomSpan: [z, z], uZoomPivot: about ? [about[0] / G.Rpx, -about[1] / G.Rpx] : [0, 0], uGrownAll: Math.expm1(Math.abs(z)) });
      for (let k = 0; k < 12; k++) {
        const x = G.W * (0.2 + 0.6 * toss()), y = G.H * (0.2 + 0.6 * toss()), o = sh.run({ gl_FragCoord: [x, G.H - y, 0, 1] })?.o;
        // (that picture was smaller by e^z, with the place `about` where it is now)
        const f = Math.exp(z), at = [G.cx + (about?.[0] ?? 0) + f * (x - G.cx - (about?.[0] ?? 0)), G.cy + (about?.[1] ?? 0) + f * (y - G.cy - (about?.[1] ?? 0))], q = unproject(G, ...at), want = project(G, [0, 1, 2].map((r) => S[3 * r] * q.p[0] + S[3 * r + 1] * q.p[1] + S[3 * r + 2] * q.p[2]));
        if (!(want[0] > 2 && want[0] < G.W - 2 && want[1] > 2 && want[1] < G.H - 2)) continue;
        assert.ok(o && Math.hypot(o[0] - want[0], o[1] - want[1]) < 0.2, `${what}: ${x.toFixed(0)}, ${y.toFixed(0)} is read at ${o?.slice(0, 2)}, and it stood at ${want.slice(0, 2)}`);
      }
    }
  });
});

test('the pictures kept for a flick are read where a place stands in them, as large as the chart has it there', () => {
  const sh = shader(KEPT_FS), toss = tosses(17);
  eachLook((G, what) => {
    sh.set({ ...told(G), uCssSize: [G.W, G.H], uRound: [G.cx, G.H - G.cy, G.Rpx], uStraight: [G.H - G.y0, G.S], uShown: 2, uFadeZ: [0, 0] });
    for (let k = 0; k < 20; k++) {
      const x = toss() * G.W, y = toss() * G.H, { p } = unproject(G, x, y);
      if (Math.abs(stripAt(p)[0]) + Math.abs(stripAt(p)[1]) > 7) continue;
      const w = sh.call('placeAt', [x, G.H - y]), [css, size] = sh.call('drawnAt', w, 0), a = scalesAt(G, p);
      assert.ok(Math.hypot(css[0] - x, css[1] - G.H + y) < 0.3, `${what}: ${x}, ${y} comes back as ${css[0]}, ${G.H - css[1]}`);
      assert.ok(Math.abs(size * G.Rpx - Math.sqrt(a[0] * a[1])) < 2e-3 * a[0], `${what}: ${size * G.Rpx} px to the unit`);
      assert.ok(!sh.call('isPastRim', [x, G.H - y]) && sh.call('coverAt', [x, G.H - y]) === 1 && sh.call('printAt', w) === 1, what);
    }
  });
});

test('the fluid and the Ripples: a pixel is the point that the chart has there, and what it has of the surface goes by the two scales of that place', () => {
  const toss = tosses(31), fluid = shader(DISPLAY_H_FAST_FS), waves = shader(WAVES_FS);
  eachLook((G, what) => {
    fluid.set({ ...told(G), uInvPxScale: [0.5, 0.5] }); waves.set({ ...told(G), uInvPxScale: [0.5, 0.5] });
    for (let k = 0; k < 20; k++) {
      const x = toss() * G.W, y = toss() * G.H, { p } = unproject(G, x, y), [first, across] = scalesAt(G, p), [s, d] = stripAt(p);
      if (Math.abs(s) + Math.abs(d) > 9) continue;
      for (const q of [fluid.call('screenToQPic', [x, y], G.chartId, [G.y0, G.S, 1, 0], [G.cx, G.cy], G.Rpx), waves.call('screenToQPic', [x, y])]) q.forEach((v, j) => assert.ok(Math.abs(v - p[j]) < 2e-5 * p[2] * (1 + Math.abs(s)), `${what}: ${q} for ${p}`));
      const long = fluid.call('hypPixelLength', [x, y], G.chartId, [G.y0, G.S, 1, 0], [G.cx, G.cy], G.Rpx, 2);
      assert.ok(1 / (2 * long) <= first * 1.001 && 1 / (2 * long) >= across * 0.999, `${what}: a pixel is ${long} of the surface, with ${first} and ${across} px to a unit`);
    }
  });
});

test('the fluid\'s shutter reads each moment where the picture stood, to the pixel; how far its fastest place goes is told; and a slide along the line takes them all as far', () => {
  const toss = tosses(41);
  eachLook((G, what) => {
    const sh = shader(FLOW_FLUID_H_FS);
    for (const S of [tx(0.15), ty(-0.08), mul(rot(0.05), tx(0.04))]) {
      const X = genLog(so21StepToPSU(S), 1), slides = S === undefined || (Math.abs(X.bi) + Math.abs(X.k) < 1e-9); let most = 0;
      sh.set({ ...told(G), uSrc: placesOf(G), uSrcLinear: 1, uDstLinear: 1, uSrcFlipY: 0, uApplyRim: 0, uFromSharp: 1, uCssSize: [G.W, G.H], uDstBox: [G.W, G.H, 0, 0], uDstInv: [1 / G.W, 1 / G.H], uRect: [G.cx, G.H - G.cy, G.Rpx, 0], uUhp: [G.H - G.y0, G.S, 1, 0], uSrcScale: [1, 1], uTaps: 1, uTapsMat: [genExp4(X, 1)], uTapW: [1], uShaped: 0, uFirstSpan: 1, uAbout: [0, 0, 0], uZoomOffset: [0, 0], uRadiusStep: [1, 1] });
      for (let k = 0; k < 14; k++) {
        const x = G.W * (0.1 + 0.8 * toss()), y = G.H * (0.1 + 0.8 * toss()), { p } = unproject(G, x, y), want = project(G, [0, 1, 2].map((r) => S[3 * r] * p[0] + S[3 * r + 1] * p[1] + S[3 * r + 2] * p[2])), far = Math.hypot(want[0] - x, want[1] - y);
        most = Math.max(most, far);
        if (slides) assert.ok(Math.abs(far - Math.abs(0.15 * G.S)) < 1e-6, what);
        if (!(want[0] > far + 2 && want[0] < G.W - far - 2 && want[1] > far + 2 && want[1] < G.H - far - 2)) continue;
        const o = sh.run({ gl_FragCoord: [x, G.H - y, 0, 1] })?.o;
        assert.ok(o && Math.hypot(o[0] - want[0], o[1] - want[1]) < 0.25, `${what}: ${x.toFixed(0)}, ${y.toFixed(0)} is read at ${o?.slice(0, 2)}, and stood at ${want.slice(0, 2)}`);
      }
      assert.ok(hypFlowTravelPx(G, G.W, G.H, X, 1, G.Rpx) > 0.95 * most, `${what}: ${hypFlowTravelPx(G, G.W, G.H, X, 1, G.Rpx)} px, and a place goes ${most}`);
    }
  });
});

test('the fluid\'s fine window lies on the band, over what the pane shows of the strip, wherever its line stands; and how fine the ink is there is told by the strip\'s own scales', () => {
  eachLook((G, what) => {
    const plan = computeHypChildPlan('geodesic', { W: G.W, H: G.H, zoom: G.zoom, G });
    // (a pane that goes farther along the line than a card has digits for a window's ink has none: at half zoom its ends were noise)
    if (Math.max(G.W, G.H) / (2 * G.S) > 6) { assert.equal(plan.visible, false, what); return; }
    const [cx, cy] = plan.winCenter, [hx, hy] = plan.winHalf;
    assert.equal(plan.winMode, WIN_BAND, what);
    let out = 0;
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
      const [s, d] = stripAt(unproject(G, (i / 8) * G.W, (j / 8) * G.H).p), y = bandHeight(d);
      if (Math.abs(y) < 1.4 && (Math.abs(s - cx) > hx || Math.abs(y - cy) > hy)) out++;
    }
    assert.equal(out, 0, `${what}: ${out} places of the pane out of it`);
    assert.ok(cy + hy <= Math.PI / 2 && cy - hy >= -Math.PI / 2 && hx < 1.25 * Math.max(G.W, G.H) / (2 * G.S), `${what}: ${hx} by ${hy}`);
    // (its picture is whole to .912 of the way out, and the last of the Jets, 2.45 off the line, is there wherever the pane shows it)
    for (const d of stripSides(G).map((d) => Math.max(-2.45, Math.min(2.45, d)))) assert.ok(Math.abs(bandHeight(d) - cy) < 0.912 * hy, `${what}: ${d} off the line stands ${((bandHeight(d) - cy) / hy).toFixed(3)} of the way out`);
    assert.ok(winResAtOne(G, G.W, G.H, 0.9, 2) > 256 && fromWin(WIN_BAND, cx, cy, [0, 0, 0]).every(Number.isFinite));
    const domain = baseFluidDomain(makeModel('ff')), grid = computeViewportPptGrid(domain, 'geodesic', { W: G.W, H: G.H, zoom: G.zoom, G, dpr: 2, dyeRes: 1024 });
    assert.ok(grid.samples.length > 20 && grid.centerPpt > 0 && Number.isFinite(grid.worstPpt), `${what}: ${JSON.stringify([grid.samples.length, grid.centerPpt, grid.worstPpt])}`);
  });
});

/** A surface as the page has it under the Clocks: its scrolls, the picture's frame against the piece's, and the chart. */
function clocksOf(sig, G) {
  const m = makeModel(sig), base = baseFluidDomain(m), set = clocksOn(base, tcGroup(base), null), F = pieceFrames({ rawToPiece: picToPieceRaw, foldedToPiece: scrollToPiece }, m, base, null);
  return { m, set, F, G, pic: foldPicture({ set, G, T: F.toPieceM, W: G.W, H: G.H, dark: true, bg: BG, still: true, cls: kindsAt(set, true, 0), expo: NO_EXPO, closed: false, mirrors: true }) };
}
function onScroll({ set, F, G }, x, y) {
  const { p } = unproject(G, x, y), h0 = apply3(F.toPieceM, p), loc = tcLocate(set.tc, h0), h = apply3(loc.f, h0), A = mdot(h, set.fr[0]), B = mdot(h, set.fr[1]), sh = Math.hypot(A, B), f = sh > 1e-9 ? Math.asinh(sh) / sh : 1;
  return { vi: loc.vi, u: (f * A) / set.r, v: (-f * B) / set.r, room: Math.min(...set.walls.map((wl) => (mdot(h, [0, 0, 1]) - mdot(h, wl.w)) / Math.sqrt(2 * (wl.w[2] - 1)))) };
}
test('the Clocks and the Scrolls: a pixel is folded into the copy that it lies in, a scroll covers so much of a pixel as lies on it, and the canvas lays each where the card does', () => {
  const toss = tosses(51); let n = 0, on = 0, edges = 0, sum = 0, far = 0;
  for (const sig of TUBES) eachLook((G, what) => {
    const S = clocksOf(sig, G), { pic } = S;
    assert.ok(pic, `${sig}, ${what}`);
    const at = foldCard(pic, { more: { uLineA: 0, uMirror: [0, 0, 0, 0] } }), ink = pic.cls[0].ink;
    for (let k = 0; k < 160; k++) {
      const s = 1.6 * (toss() - 0.5) * 2, d = 1.4 * (toss() - 0.5) * 2, [x0, y0] = project(G, stripPoint(s, d)), x = Math.floor(x0) + 0.5, y = Math.floor(y0) + 0.5;
      if (!(x > 0 && x < G.W && y > 0 && y < G.H)) continue;
      const u = onScroll(S, x, y), got = foldAt(pic, x, y);
      if (u.room < 5e-3) continue;
      n++;
      assert.ok(got.home && got.kind === u.vi && Math.hypot(got.at[0] - u.u, got.at[1] - u.v) * S.set.r * G.S < 0.1, `${sig}, ${what}: ${x}, ${y} is ${JSON.stringify(got)}, and lies at ${u.u}, ${u.v} of ${u.vi}`);
      if (Math.hypot(u.u, u.v) > 1.05) continue;
      let share = 0; for (let i = 0; i < 36; i++) { const a = onScroll(S, x + ((i % 6) + 0.5) / 6 - 0.5, y + (Math.floor(i / 6) + 0.5) / 6 - 0.5); share += (a.vi === u.vi && inScroll(a.u, a.v)) / 36; }
      const has = (at(x, y)[2] - BG[2] / 255) / (ink[2] - BG[2] / 255);
      on++; edges += share > 0.05 && share < 0.95; sum += Math.abs(has - share); far += Math.abs(has - share) > 0.3;
    }
    // (the canvas: a copy's place, its two scales and the way of the first of them)
    const C = carrier({ hypGeom: () => G }, 'H'), T = invIso('H', S.F.toPieceM), o = [0, 0, 0, 0, 0, 0], list = clockCopies(S.set, (_M, p) => (C.put(T, p, o) && o[0] > 0 && o[0] < G.W && o[1] > 0 && o[1] < G.H ? S.set.r * o[2] : 0), null, 60);
    for (const c of list) {
      C.put(T, c.p, o);
      const p = apply3(T, c.p), say = project(G, p), two = scalesAt(G, p), it = foldAt(pic, o[0], o[1]);
      assert.ok(Math.hypot(o[0] - say[0], o[1] - say[1]) < 1e-6 && Math.abs(o[4] - two[0]) < 1e-6 && Math.abs(o[5] - two[1]) < 1e-6 && Math.abs(o[2] - Math.min(...two)) < 1e-6, `${sig}, ${what}`);
      assert.ok(it.home && it.kind === c.vi && Math.hypot(...it.at) < 1e-3, `${sig}, ${what}: the scroll's own place is ${it.at} of its own`);
      const up = project(G, stripPoint(stripAt(p)[0], stripAt(p)[1] + 1e-3));
      assert.ok(Math.hypot((up[0] - say[0]) / (1e-3 * G.S) - C.rim.way[0], (up[1] - say[1]) / (1e-3 * G.S) - C.rim.way[1]) < 1e-3, `${sig}, ${what}: ${C.rim.way}`);
    }
  });
  assert.ok(n > 1500 && on > 250 && edges > 15, `${n} pixels, ${on} by a scroll, ${edges} on an edge`);
  // (measured Mon 28 Dec 2026 over 500 pixels a look: .0004 to .0027 of the ink off in the mean, and .0006 to .0031 on the band. A pixel on the edge of a scroll of hundreds of px may be off by most of its ink, there as here)
  assert.ok(sum / on < 0.01 && far < 0.01 * on, `${(sum / on).toFixed(4)} off in the mean, and ${far} of ${on} by more than .3`);
});

test('far along the strip the scrolls are what they are in its middle: pulled back to half, his wide frame shows ten units to either side of it and a phone eleven; and a card that tells every pixel from the middle has no digits left there', () => {
  const toss = tosses(71);
  for (const [size, dpr] of [[[1920, 929], 2], [[443, 960], 2.44], [[930, 372], 2.44]]) for (const sig of TUBES) {
    const G = strip(size, 0.5), S = clocksOf(sig, G), at = foldCard(S.pic, { dpr, more: { uLineA: 0, uMirror: [0, 0, 0, 0] } }), ink = S.pic.cls[0].ink, long = Math.max(...size) / (2 * G.S);
    let n = 0, on = 0, sum = 0, far = 0;
    for (let k = 0; k < 1600 && n < 240; k++) {
      const [x, y] = project(G, stripPoint((k % 2 ? 1 : -1) * (long - 0.05 - 2.4 * toss()), 1.4 * (toss() - 0.5))).map((v) => (Math.floor(v * dpr) + 0.5) / dpr), u = onScroll(S, x, y);
      if (!(x > 0 && x < G.W && y > 0 && y < G.H) || Math.hypot(u.u, u.v) > 1.1) continue;
      const share = Array.from({ length: 16 }, (_, i) => { const a = onScroll(S, x + ((i % 4) - 1.5) / 4 / dpr, y + (Math.floor(i / 4) - 1.5) / 4 / dpr); return +inScroll(a.u, a.v) / 16; }).reduce((a, b) => a + b), off = Math.abs((at(x, y)[2] - BG[2] / 255) / (ink[2] - BG[2] / 255) - share);
      n++; on += share > 0.5; sum += off; far += off > 0.3;
    }
    assert.ok(n > 60 && on > 20, `${sig} at ${size}: ${n} pixels, ${on} on a scroll`);
    // (as near the middle of the same pictures: .000 to .011 in the mean, and at the most 2 of 160 by more than .3, where a pixel lies across the end of a scroll)
    assert.ok(sum / n < 0.016 && far <= 3, `${sig} at ${size}: from ${(long - 2.45).toFixed(1)} to ${long.toFixed(1)} units along the line a pixel is ${(sum / n).toFixed(3)} of the ink off in the mean, and ${far} of ${n} by more than .3`);
  }
});

// (where the marks go by the picture's size, markMost says it: the lane of the larger marks of Mon 28 Dec 2026)
test('f∗\'s mirror is one line as wide as every mirror, level across the picture and nowhere paler; the others have none', () => {
  for (const [size, zoom, off] of LOOKS) {
    const G = strip(size, zoom, off), S = clocksOf('f*', G), ink = mirrorInk4(true, true), pen = mirrorPen(true, MARKS.markMost?.(G.W, G.H)), at = foldCard(S.pic, { dpr: 2, more: { uReach: 0 } });
    assert.ok(foldOf(S.set).mirrors);
    for (const s of [-1.1, 0.2, 0.9]) {
      const [x, y] = project(G, stripPoint(s, 0)); if (!(x > 6 && x < G.W - 6 && y > 6 && y < G.H - 6)) continue;
      let all = 0; for (let t = -4; t < 4; t += 0.125) { const c = G.upright ? at(x + t, y) : at(x, y + t); all += (0.125 * (c[0] - BG[0] / 255)) / (ink[0] - BG[0] / 255) / ink[3]; }
      assert.ok(Math.abs(all / pen - 1) < 0.12, `${size} at ${zoom}: ${all.toFixed(2)} px of ink across it, the pen ${pen}`);
    }
  }
  for (const sig of ['ff', 'fx', '22f']) assert.ok(!foldOf(clocksOf(sig, strip(LAPTOP)).set).mirrors, sig);
});

test('Draw: a stroke lies on its line and is as wide as the strip has it straight across it; and there is no rim to cut it at', () => {
  const toss = tosses(61), I = [1, 0, 0, 0, 1, 0, 0, 0, 1]; let n = 0;
  eachLook((G, what) => {
    const C = carrier({ hypGeom: () => G }, 'H');
    for (let k = 0; k < 24; k++) {
      const s0 = 3 * (toss() - 0.5), d0 = 3 * (toss() - 0.5), w = 2 * Math.PI * toss(), F = mul(mul(tx(s0), ty(d0)), rot(w)), wide = 0.02 + 0.05 * toss(), long = k % 2 ? 0.06 : 1.4, out = [], ink = createDrawInk(), sink = { cap: (x0, y0, x1, y1, r) => out.push({ x0, y0, x1, y1, r }) };
      const by = (t, a = 0) => { const M = mul(mul(F, tx(t)), ty(a)); return [M[2], M[5], M[8]]; };
      ink.begin({ C, kind: 'H', W: G.W, H: G.H, arcs: true, peirce: null }, wide, 1, { group: () => sink, flush() {} });
      ink.line(I, 1e3, [by(-long / 2), by(0), by(long / 2)].flat(), wide, '#ff0000', 1, 1, false, 1);
      for (const { x0, y0, x1, y1, r } of out) {
        const x = (x0 + x1) / 2, y = (y0 + y1) / 2; if (!(x > 0 && x < G.W && y > 0 && y < G.H)) continue;
        const N = [F[1], F[4], F[7]], { p } = unproject(G, x, y), off = Math.asinh(Math.abs(mdot(p, N))) * Math.max(...scalesAt(G, p));
        assert.ok(off < 0.6, `${what}: a stretch lies ${off.toFixed(2)} px beside its line`);
        const e = unproject(G, x1, y1).p, h = 1e-3, tan = Math.asinh(mdot(e, [F[0], F[3], F[6]])), a = project(G, by(tan)), b = project(G, by(tan + h)), c = project(G, by(tan, h)), t = [b[0] - a[0], b[1] - a[1]], want = Math.max(0.25, (0.5 * wide * Math.abs((c[0] - a[0]) * t[1] - (c[1] - a[1]) * t[0])) / Math.hypot(...t) / h);
        n++;
        assert.ok(Math.abs(r - want) < 0.08 + 0.12 * want, `${what}: ${(2 * r).toFixed(2)} px wide, and the strip has it ${(2 * want).toFixed(2)}`);
      }
    }
    assert.deepEqual(overlayClipOf('H', { hypGeom: () => G }), { type: 'none' }, what);
  });
  assert.ok(n > 300, `${n} stretches`);
});

test('the marks: the arrows of the line stand all along it, evenly, as large as anywhere, and a mark is as large as the strip has the place', () => {
  eachLook((G, what) => {
    const spec = hypArrowSpec(hypBasePx(G), 1.2, 85), flags = { W: G.W, H: G.H, cx: G.cx, cy: G.cy, Rpx: G.Rpx, isUhp: false, isBand: false, isKlein: false }, heads = hypLineArrowPlacements(G, flags, [0, 1, 0], 1, spec, 0, markArrowOpts('H', G, 0, 6.2, 1.1));
    const along = heads.map((h) => (G.upright ? h.y : h.x)).sort((a, b) => a - b), gap = spec.periodH * G.S, long = G.upright ? G.H : G.W;
    if (Math.abs((G.upright ? G.cx - G.W / 2 : G.cy - G.H / 2) / G.S) < 0.1) assert.ok(along.length >= Math.floor(long / Math.max(gap, 32)) - 2 && along.length > 3, `${what}: ${along.length} arrows ${gap} px apart, on ${long}`);
    for (let i = 1; i < along.length; i++) assert.ok(Math.abs(along[i] - along[i - 1] - gap) < 0.01 || gap < 48, `${what}: ${along[i] - along[i - 1]} px from one to the next`);
    assert.ok(Math.abs(markRefScale('H', G) - G.S) < 1e-9 && Math.abs(hypBasePx(G) - G.SBase) < 1e-9, what);
    for (const d of [0, 0.7, -1.3]) { const p = stripPoint(0.3, d), [x, y, k] = projectInto(G, p, [0, 0, 0]); assert.ok(Math.abs(screenScaleAt('H', G, x, y) - k) < 1e-6 && Math.abs(dist(p, unproject(G, x, y).p)) < 1e-6, what); }
  });
});
