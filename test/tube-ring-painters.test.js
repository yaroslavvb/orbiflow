// tube-ring-painters.test.js — the prints on the conformal ring of a tube (src/ring-chart.js): each painter's own shader, run in plain Node (_glsl-card.js), and the canvas's own laying, held to the plane's measure of a place, on the surfaces that
// have this view, at the laptop's size and at a phone's, at zoom 1, nearer and farther, at the Lengths that a slider reaches: there the ring is as thin as a tire or all but a disc, and up to twenty-eight units go round to either side of its top.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chartGeom, project, projectInto, scalesAt, unproject, viewRadius } from '../src/chart.js';
import { carrier } from '../src/chart-carrier.js';
import { bindRadialUniform } from '../src/radial-chart.js';
import { alongRing, holeRadius, ringLargest, setRingRound, shorterRound, waistRadius } from '../src/ring-chart.js';
import { FLOW_CHART_FS, FUNNEL_VS, LINE_FS, RIBBON_VS } from '../src/chain-gl-shaders.js';
import { KEPT_FS } from '../src/chain-gl-kept.js';
import { genExp4 } from '../src/chain-gl-geom.js';
import { fadeZ } from '../src/chain-gl-insts.js';
import { largestPx, middleScale } from '../src/chain-gl-ribbons.js';
import { standOnBand, waistLength } from '../src/band-line.js';
import { makeModel, setLen, settle, shift } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { createPageSceneReach } from '../src/page-scene-reach.js';
import { baseFluidDomain, picToPieceRaw, tcSetRetryMs } from '../src/fluid-domain.js';
import { tcClear } from '../src/tc-store.js';
import { tcGroup, tcLocate } from '../src/tc-kernel.js';
import { apply3, invIso, mul3, onH } from '../src/tc-group.js';
import { clocksOn, inScroll } from '../src/clocks.js';
import { copiesRound, repeatsUnder } from '../src/ring-copies.js';
import { ringCopies } from '../src/euclid-chart.js';
import { createClocksWalk } from '../src/clocks-walk.js';
import { scrollToPiece } from '../src/scroll-frame.js';
import { pieceFrames } from '../src/print-canvas.js';
import { kindsAt } from '../src/clocks-paint.js';
import { foldAt, foldOf, foldPicture } from '../src/clocks-fold-gl.js';
import * as MARKS from '../src/marks.js';
import { hypArrowSpec, hypBasePx, hypLineArrowPlacements, markArrowOpts, markRefScale, mirrorInk4, mirrorPen, screenScaleAt } from '../src/marks.js';
import { arrowPeriod } from '../src/lit-copies.js';
import { overlayClipOf, tcGenShapes } from '../src/tc-over.js';
import { copiesInView, figureCopies, figureOf, traceCurve, wallCurve } from '../src/tc-copies.js';
import { createDrawInk } from '../src/draw-ink.js';
import { stripSeen } from '../src/strip-chart.js';
import { apply, bandPoint, dist, mdot, mul, posOf, rot, tx, ty } from '../src/hyp.js';
import { genLog, so21StepToPSU } from '../src/vendor/motion/motion-60hz.js';
import { lay } from './_draw-helpers.js';
import { foldCard } from './_fold-card.js';
import { shader } from './_glsl-card.js';

tcSetRetryMs(0);
const TUBES = ['ff', 'fx', 'f*', '22f'], LAPTOP = [1427, 963], PHONE = [443, 771], NO_EXPO = { open: 0, dPhi: 0, soft: 0, nSlices: 0 }, BG = [19, 19, 23];
/** His screens, a zoom, how far the ring stands from the pane's middle, in the pane's own size, and the Length of the surface. */
const LOOKS = [[LAPTOP, 1, [0, 0], 2.4], [PHONE, 1, [0, 0], 2.4], [LAPTOP, 3, [0.1, 1.1], 2.4], [LAPTOP, 0.5, [0, 0], 2.4], [LAPTOP, 1, [0, 0], 0.8], [PHONE, 2, [0.6, 0], 5], [LAPTOP, 1, [0, 0], 7], [LAPTOP, 8, [0, 3], 7]];
const tosses = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
/** The ring in a pane, for a surface of that Length. */
function ring([W, H], zoom = 1, [right, down] = [0, 0], len = 2.4) { setRingRound(len); return chartGeom('ring', W, H, 0, zoom, W, right * W, down * H); }
const eachLook = (go) => { for (const [size, zoom, aside, len] of LOOKS) go(ring(size, zoom, aside, len), `${size.join(' by ')} at ${zoom}, a Length of ${len}`, len); };
/** A surface that is all funnel, of that Length. */
const tubeOf = (sig, len) => { const m = makeModel(sig); setLen(m, Object.keys(m.st.cuts)[0], len); return m; };
/** Px of the pane that lie on the ring, as many as that. */
function pxOn(G, toss, n, off = Infinity) {
  const out = [];
  for (let k = 0; k < 400 * n && out.length < n; k++) { const x = toss() * G.W, y = toss() * G.H, at = unproject(G, x, y); if (at && Math.abs(Math.asinh(at.p[1])) < off) out.push([x, y, at.p]); }
  return out;
}
/** A picture whose every pixel says where it lies, for a program that looks another one up. */
const placesOf = (G) => Object.assign(([u, v]) => [u * G.W, (1 - v) * G.H, 0, 1], { size: [G.W, G.H] });
/** What a program is told of the chart. */
const told = (G) => { const u = { uChart: G.chartId, uUhp: [G.y0, G.S, 1, 0], uCenter: [G.cx, G.cy], uRpx: G.Rpx, uSize: [G.W, G.H], uDpr: 2, uDeepAxis: [0, 0, 0, 0] }; bindRadialUniform({ uniform4f: (loc, ...v) => { u[loc] = v; } }, { uRadial: 'uRadial' }, G); return u; };

test('the strands: a point stands where the chart has it all the way round, a band is as wide as the one scale of its place makes it, and nothing of a picture goes out toward the rim or the hole', () => {
  const toss = tosses(2), sh = shader(RIBBON_VS);
  eachLook((G, what) => {
    sh.set(told(G));
    for (const [, , p] of pxOn(G, toss, 20, 4)) {
      const [want] = [project(G, p)], [at, k] = sh.call('proj', p, 0), w = 6.28 * toss();
      assert.ok(Math.hypot(at[0] - want[0], at[1] - want[1]) < 2e-5 * G.Rpx && Math.abs(k - want[2]) < 1e-3 * want[2], `${what}: ${at}, ${k} for ${want}`);
      const got = sh.call('acrossPx', p, at, [Math.cos(w), Math.sin(w)], k);
      assert.ok(Math.abs(got - want[2]) < 1e-3 * want[2], `${what}: a band has ${got} px to the unit there, and the place ${want[2]}`);
    }
    assert.equal(fadeZ(G, 6), null, `${what}: no end of the list is in the picture`);
    const most = Math.max(...Array.from({ length: 400 }, (_, i) => project(G, bandPoint(0, -1.57 + (3.14 * i) / 400))[2]));
    assert.ok(Math.abs(ringLargest(G) - most) < 1e-3 * most && largestPx(G, [0, 0, 1], { maxR: 1, maxScaleMul: 3 }) >= 0.999 * most && middleScale(G) === G.S, `${what}: ${largestPx(G, [0, 0, 1], { maxR: 1, maxScaleMul: 3 })} for ${most}`);
  });
});

// (the short lines across the waist, of the Chain, were told by the sum of their two ends, which is no point of the plane, and from seven tenths of a unit before the seam on none was listed: 7 of the 8 of ff, and one that went out under a hand. Seen in
// Chrome, Tue 29 Dec 2026. And 22f's tiles were walked to all the way round, by numbers that had no digits left there: at some turns of a long one the walk found sixty thousand of its thirty-two, in half a minute)
test('what a scene lists copy by copy is there all the way round, however the ring is turned: where one stands along the waist another stands a repeat on', () => {
  let n = 0;
  for (const sig of TUBES) for (const len of [0.8, 2.4, 5, 7]) {
    const m = tubeOf(sig, len); standOnBand(m); const G = ring(LAPTOP, 1, [0, 0], waistLength(m));
    for (let k = 0; k < 9; k++, shift(m, tx(0.1377 * G.len)), settle(m)) {
      const sc = scene(m, viewRadius(G), { cache: k % 2 > 0, round: G });
      assert.deepEqual([sc.lines.length, sc.funnels.length], [sig === '22f' ? 0 : 1, 2], `${sig} ${len} long: the waist, which 22f has by its cuffs alone, and a cuff to either side`);
      for (const key of ['cones', 'rows', 'edges', 'rungs', 'tiles']) {
        const at = (sc[key] || []).map((q) => alongRing(q.p || q.a || posOf(q.M))), what = `${sig} ${len} long, turned by ${(k * 0.1377).toFixed(2)} of a repeat: the ${key}`;
        assert.ok(at.length <= 32, `${what}: ${at.length}`); assert.deepEqual(at.filter((x) => !at.some((y) => Math.abs(shorterRound(G, y - x - G.len)) < 2e-3)).map((x) => x.toFixed(2)), [], what); assert.equal(at.length % G.repeats, 0, what); n += at.length;
      }
    }
  }
  assert.ok(n > 4000, `${n} things`);
});

// (the marks over the Scrolls, the Swirls and the Jets are kept from picture to picture by a list of their own, which walks to them as far as the picture goes and knows nothing of the seam: 22f had some of its points twice there, and they shone. Seen in
// Chrome, Tue 29 Dec 2026)
test('whatever the print, the page asks for all of it and keeps no list of its own: each point of 22f stands on the ring once', () => {
  const no = () => false;
  for (const len of [0.8, 2.4, 5, 7]) for (const kind of ['chain', 'quotient', 'jets', 'clocks', 'scrolls']) for (const quick of [false, true]) for (const alone of [false, true]) {
    const m = tubeOf('22f', len); standOnBand(m); const G = ring(LAPTOP, 1, [0, 0], waistLength(m)), disc = { hypGeom: () => G, Rpx: () => G.Rpx, radius: () => viewRadius(G), chainGL: () => !quick, hasChainGL: () => !quick, rect: () => ({ width: G.W, height: G.H }) };
    const page = { view: { m, chartKind: 'ring', patZoom: 1 }, print: { kind, size: [], cornerSize: [] }, pane: { collar: kind === 'quotient' ? Object.assign([], { byTile: true }) : null }, choice: { sel: [], active: null, pv: null }, layout: { mainTab: 'pattern' }, hand: { probe: null } };
    const reach = createPageSceneReach({ page, getDisc: () => disc, both: no, fluidy: () => kind === 'jets', strandy: () => kind === 'chain' || kind === 'quotient', figured: no, marksOn: () => true, isFrieze: no, activeEuclidChart: () => null, fluidHasStructuralOverlay: no, getProtoStats: () => null, printHasMirrors: no });
    for (let k = 0; k < 4; k++, shift(m, tx(0.21 * G.len)), settle(m)) {
      const walk = reach.walkOf({ m, disc, preRaw: null, sliding: false, moving: quick, allowOnlyLines: false, marksAlone: alone, paneOn: false, inLodStill: false, byTiles: false, fluid: { hasDomain: () => true }, governor: { tier: 0 }, lodGov: { jsEma: quick ? 9 : 1, lod: quick ? 0.6 : 0, hasDir: quick, ux: 1, uy: 0 } }), what = `22f ${len} long in ${kind}${quick ? ', moving fast' : ''}${alone ? ', the marks alone' : ''}`;
      assert.ok(!walk.marksAlone && !walk.stars && !walk.dirCull && walk.round.half === G.half && walk.round.len === G.len, `${what}: ${JSON.stringify(walk)}`);
      const at = scene(m, walk.rBase, walk).cones.map(({ p }) => alongRing(p)).sort((a, b) => a - b);
      assert.ok(at.length === 16 && at.every((x, i) => Math.abs(shorterRound(G, x - at[(i + 15) % 16]) - G.len / 2) < 2e-3), `${what}: ${at.map((x) => x.toFixed(2))}`);
    }
  }
});

test('the ends: each has its tint on its own side of the waist, out to the rim and in to the hole', () => {
  const sh = shader(FUNNEL_VS);
  eachLook((G, what) => {
    sh.set(told(G));
    for (const n of [[0, 1, 0], [0, -1, 0]]) {
      const at = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map((aCorner) => sh.run({ aCorner, aNorm: [...n, 1], aColor: [1, 1, 1, 1], aMeta: [0, 1, 0, 0], aTint: [1, 1, 1, 1] }).gl_Position), xs = at.map((c) => (0.5 + (0.5 * c[0]) / c[3]) * G.W), ys = at.map((c) => (0.5 - (0.5 * c[1]) / c[3]) * G.H);
      // (a normal shows away from its end)
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], out = n[1] < 0 ? G.Rpx : waistRadius(G);
      // (all that is seen of its side: the square about the rim, or about the waist, cut to the pane)
      const want = [Math.max(0, G.cx - out), Math.min(G.W, G.cx + out), Math.max(0, G.cy - out), Math.min(G.H, G.cy + out)];
      if (want[0] < want[1] && want[2] < want[3]) assert.ok(x0 <= want[0] + 0.1 && x1 >= want[1] - 0.1 && y0 <= want[2] + 0.1 && y1 >= want[3] - 0.1, `${what}, ${n}: laid over ${[x0, x1, y0, y1]}, and it is seen over ${want}`);
    }
  });
});

test('the shutter of the strands reads a moment where the picture stood then: a slide along the waist is a turn of it, and a zoom goes about the place under a hand', () => {
  const toss = tosses(21);
  eachLook((G, what) => {
    const sh = shader(FLOW_CHART_FS);
    for (const [by, z] of [[0.12, 0], [-0.05, 0.04], [0, -0.05]]) {
      const S = tx(by), X = genLog(so21StepToPSU(S), 1), about = [0.2 * G.W - G.cx, 0.4 * G.H - G.cy];
      // (one tap, at the whole step's end: the place that a pixel's own stood at before, there in this picture)
      sh.set({ ...told(G), uSrc: placesOf(G), uSrcLinear: 1, uDstLinear: 1, uSrcFlipY: 0, uApplyRim: 0, uFromSharp: 1, uCssSize: [G.W, G.H], uDstInv: [1 / G.W, 1 / G.H], uRect: [G.cx, G.H - G.cy, G.Rpx, 0], uSrcRect: [0, 0, 0, 0], uUhp: [G.H - G.y0, G.S, 1, 0], uJit: [0, 0], uFast: 1, uTaps: 1, uTapPhase: 1,
        uTapsMat: [genExp4(X, 1)], uLabGen: [0, 0, 0, 0], uLabSpan: [0, 0], uLabGate: [0, 0, 1 / 60, G.Rpx], uZoomSpan: [z, z], uZoomPivot: [about[0] / G.Rpx, -about[1] / G.Rpx], uGrownAll: Math.expm1(Math.abs(z)) });
      for (const [x, y] of pxOn(G, toss, 12)) {
        const o = sh.run({ gl_FragCoord: [x, G.H - y, 0, 1] })?.o, f = Math.exp(z), at = [G.cx + about[0] + f * (x - G.cx - about[0]), G.cy + about[1] + f * (y - G.cy - about[1])], q = unproject(G, ...at);
        if (!q) continue;
        const want = project(G, bandPoint(alongRing(q.p) + by, Math.atan(q.p[1])));
        if (!(want[0] > 2 && want[0] < G.W - 2 && want[1] > 2 && want[1] < G.H - 2)) continue;
        assert.ok(o && Math.hypot(o[0] - want[0], o[1] - want[1]) < 0.05 + 2e-6 * G.Rpx, `${what}: ${x.toFixed(0)}, ${y.toFixed(0)} is read at ${o?.slice(0, 2)}, and it stood at ${want.slice(0, 2)}`);
      }
    }
  });
});

test('the pictures kept for a flick are read where a place stands in them, as far round as it is; and one that the window has not is asked of none', () => {
  const sh = shader(KEPT_FS), toss = tosses(17);
  eachLook((G, what) => {
    sh.set({ ...told(G), uCssSize: [G.W, G.H], uRound: [G.cx, G.H - G.cy, G.Rpx], uStraight: [G.H - G.y0, G.S], uShown: 2, uFadeZ: [0, 0] });
    const by = 0.35, go = genExp4({ k: 0, br: by / 2, bi: 0 }, 1);
    for (const [x, y, p] of pxOn(G, toss, 16)) {
      const w = sh.call('placeAt', [x, G.H - y]), [css, size] = sh.call('drawnAt', w, 0), want = project(G, bandPoint(alongRing(p) + by, Math.atan(p[1]))), [there, seen] = sh.call('drawnAt', sh.call('moved', go, w), 0), isIn = want[0] > 0 && want[0] < G.W && want[1] > 0 && want[1] < G.H;
      assert.ok(Math.hypot(css[0] - x, css[1] - G.H + y) < 1e-3 + 1e-6 * G.Rpx && size > 0, `${what}: ${x}, ${y} comes back as ${css[0]}, ${G.H - css[1]}`);
      assert.ok(Math.hypot(there[0] - want[0], there[1] - G.H + want[1]) < 0.02 + 2e-6 * G.Rpx, `${what}: ${x}, ${y} is read at ${there}, and stood at ${want}`);
      assert.equal(seen > 0, isIn, `${what}: ${want}`);
      assert.ok(!sh.call('isPastRim', [x, G.H - y]) && sh.call('printAt', w) === 1, what);
    }
  });
});

/** A surface as the page has it under the Swirls: its scrolls, the picture's frame against the piece's, and the chart. */
function scrollsOf(sig, len, G) {
  const m = tubeOf(sig, len); setRingRound(waistLength(m));
  const base = baseFluidDomain(m), set = clocksOn(base, tcGroup(base), null), F = pieceFrames({ rawToPiece: picToPieceRaw, foldedToPiece: scrollToPiece }, m, base, null);
  return { m, set, F, G, pic: foldPicture({ set, G, T: F.toPieceM, W: G.W, H: G.H, dark: true, bg: BG, still: true, cls: kindsAt(set, true, 0), expo: NO_EXPO, closed: false, mirrors: true }) };
}
/** Where the pixel lies on the scroll of its copy, told from the place as many whole repeats nearer to the top: these surfaces repeat with their Length, and twenty units on a place has not the digits. */
function onScroll({ set, F, G }, x, y) {
  const at = unproject(G, x, y); if (!at) return { vi: -1, u: 9, v: 9, room: 9 };
  const along = alongRing(at.p), h0 = apply3(F.toPieceM, bandPoint(along - G.len * Math.round(along / G.len), Math.atan(at.p[1]))), loc = tcLocate(set.tc, h0), h = apply3(loc.f, h0), A = mdot(h, set.fr[0]), B = mdot(h, set.fr[1]), sh = Math.hypot(A, B), f = sh > 1e-9 ? Math.asinh(sh) / sh : 1;
  return { vi: loc.vi, u: (f * A) / set.r, v: (-f * B) / set.r, room: Math.min(...set.walls.map((wl) => (mdot(h, [0, 0, 1]) - mdot(h, wl.w)) / Math.sqrt(2 * (wl.w[2] - 1)))) };
}
test('the Swirls and the Scrolls: a pixel is folded into the copy that it lies in, a scroll covers so much of a pixel as lies on it, and the canvas lays each where the card does', () => {
  const toss = tosses(51); let n = 0, on = 0, edges = 0, sum = 0, far = 0;
  for (const sig of TUBES) eachLook((G, what, len) => {
    const S = scrollsOf(sig, len, G), { pic } = S;
    assert.ok(pic, `${sig}, ${what}`);
    const at = foldCard(pic, { more: { uLineA: 0, uMirror: [0, 0, 0, 0] } }), ink = pic.cls[0].ink;
    for (const [x0, y0] of pxOn(G, toss, 50, 1.4)) {
      const x = Math.floor(x0) + 0.5, y = Math.floor(y0) + 0.5, u = onScroll(S, x, y), got = foldAt(pic, x, y);
      if (u.room < 5e-3 || !got) continue;
      n++;
      assert.ok(got.home && got.kind === u.vi && Math.hypot(got.at[0] - u.u, got.at[1] - u.v) * S.set.r * ringLargest(G) < 0.1, `${sig}, ${what}: ${x}, ${y} is ${JSON.stringify(got)}, and lies at ${u.u}, ${u.v} of ${u.vi}`);
      if (Math.hypot(u.u, u.v) > 1.05) continue;
      let share = 0; for (let i = 0; i < 36; i++) { const a = onScroll(S, x + ((i % 6) + 0.5) / 6 - 0.5, y + (Math.floor(i / 6) + 0.5) / 6 - 0.5); share += (a.vi === u.vi && inScroll(a.u, a.v)) / 36; }
      const has = (at(x, y)[2] - BG[2] / 255) / (ink[2] - BG[2] / 255);
      // (one that is a few px large is a dot by then, on the canvas as here)
      if (S.set.r * scalesAt(G, unproject(G, x, y).p)[0] < 14) continue;
      on++; edges += share > 0.05 && share < 0.95; sum += Math.abs(has - share); far += Math.abs(has - share) > 0.3;
    }
    // (the canvas: a copy's place and its one scale)
    const C = carrier({ hypGeom: () => G }, 'H'), T = invIso('H', S.F.toPieceM), o = [0, 0, 0, 0, 0, 0], list = copiesRound(S.set, T, C.tube, (_M, p) => (C.put(T, p, o) && o[0] > 0 && o[0] < G.W && o[1] > 0 && o[1] < G.H ? S.set.r * o[2] : 0));
    assert.ok(C.both === null && C.swings && C.whole && C.rim === null);
    for (const c of list) {
      C.put(T, c.p, o);
      const p = apply3(T, c.p), say = project(G, p), it = foldAt(pic, o[0], o[1]);
      assert.ok(Math.hypot(o[0] - say[0], o[1] - say[1]) < 1e-6 && Math.abs(o[2] - say[2]) < 1e-6, `${sig}, ${what}`);
      assert.ok(it.home && it.kind === c.vi && Math.hypot(...it.at) * S.set.r * o[2] < 0.05, `${sig}, ${what}: the scroll's own place is ${it.at} of its own`);
      // (nothing of the scroll is farther off than the carrier says)
      const F = mul(tx(alongRing(p)), ty(Math.asinh(p[1])));
      for (let i = 0; i < 8; i++) { const q = apply(mul(mul(F, rot(0.785 * i)), tx(S.set.r)), [0, 0, 1]), [qx, qy] = project(G, q); C.put(T, c.p, o); assert.ok(Math.hypot(qx - o[0], qy - o[1]) < C.reach(T, c.p, S.set.r, o[2]) + 1e-6, `${sig}, ${what}: ${Math.hypot(qx - o[0], qy - o[1])}, for ${C.reach(T, c.p, S.set.r, o[2])}`); }
    }
  });
  assert.ok(n > 1000 && on > 120 && edges > 5, `${n} pixels, ${on} by a scroll, ${edges} on an edge`);
  assert.ok(sum / on < 0.012 && far < 0.015 * on, `${(sum / on).toFixed(4)} off in the mean, and ${far} of ${on} by more than .3`);
});

test('all the way round the scrolls are what they are at the top: at a Length of 7 the seam below is twenty-eight units off, and a card that tells every pixel from the top has no digits left there', () => {
  const toss = tosses(71);
  for (const [size, dpr] of [[[1920, 929], 2], [[443, 960], 2.44]]) for (const sig of TUBES) {
    const G = ring(size, 1, [0, 0], 7), S = scrollsOf(sig, 7, G), at = foldCard(S.pic, { dpr, more: { uLineA: 0, uMirror: [0, 0, 0, 0] } }), ink = S.pic.cls[0].ink, off = [[], []];
    for (let k = 0; k < 2600 && off.some((l) => l.length < 60); k++) {
      const below = k % 2, [x, y] = project(G, bandPoint((below ? G.half - 3.6 : -1.8) + 3.6 * toss(), Math.atan(Math.sinh(2.4 * (toss() - 0.5))))).map((v) => (Math.floor(v * dpr) + 0.5) / dpr), u = onScroll(S, x, y);
      if (Math.hypot(u.u, u.v) > 1.1 || off[below].length >= 60) continue;
      const share = Array.from({ length: 16 }, (_, i) => { const a = onScroll(S, x + ((i % 4) - 1.5) / 4 / dpr, y + (Math.floor(i / 4) - 1.5) / 4 / dpr); return +inScroll(a.u, a.v) / 16; }).reduce((a, b) => a + b);
      off[below].push(Math.abs((at(x, y)[2] - BG[2] / 255) / (ink[2] - BG[2] / 255) - share));
    }
    const [top, seam] = off.map((l) => l.reduce((a, b) => a + b, 0) / l.length);
    assert.ok(off.every((l) => l.length > 25), `${sig} at ${size}: ${off.map((l) => l.length)} pixels`);
    assert.ok(seam < top + 0.03 && seam < 0.09, `${sig} at ${size}: a pixel is ${seam.toFixed(3)} of the ink off by the seam, and ${top.toFixed(3)} at the top`);
  }
});

test('the canvas walks to the copies of the ring from the place of the waist nearest to the pane\'s middle: each once, all the way round, and the audit of a walk takes none for lost that is a round on', () => {
  for (const sig of TUBES) for (const [size, zoom, aside, len] of LOOKS) {
    const G = ring(size, zoom, aside, len), S = scrollsOf(sig, len, G), C = carrier({ hypGeom: () => G }, 'H'), pops = [], disc = { hypGeom: () => G, chart: 'ring', zoom, toPoint: (x, y) => { const at = unproject(G, x, y); return at && { p: at.p }; }, toScreen: (p) => project(G, p) };
    const walk = createClocksWalk({ pop: (e) => pops.push(e) }), T = S.F.toPicM, pic = { set: S.set, kind: 'H', disc, chart: '', C, F: S.F, T, W: G.W, H: G.H, mesh: false, closed: false, zoom, chartKey: 'ring', ox: 0, oy: 0, onDisc: false, travel: null, rehearsing: false };
    walk.follow(pic);
    const all = walk.copies.map((c) => project(G, apply3(T, c.p))).filter(([x, y]) => x > 0 && x < G.W && y > 0 && y < G.H), what = `${sig} on ${size.join(' by ')} at ${zoom}, ${len} long`;
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) assert.ok(Math.hypot(all[i][0] - all[j][0], all[i][1] - all[j][1]) > 0.4, `${what}: two at ${all[i]}`);
    if (zoom === 1 && all.length) {
      // (an eighth of a turn on there is one as well, and so on)
      const by = (2 * Math.PI) / G.repeats;
      for (const [x, y] of all.slice(0, 12)) { const u = x - G.cx, v = y - G.cy, at = [G.cx + u * Math.cos(by) - v * Math.sin(by), G.cy + u * Math.sin(by) + v * Math.cos(by)]; assert.ok(all.some(([a, b]) => Math.hypot(a - at[0], b - at[1]) < 0.5) || !(at[0] > 1 && at[0] < G.W - 1 && at[1] > 1 && at[1] < G.H - 1), `${what}: none at ${at}`); }
    }
    assert.deepEqual(pops, []);
  }
});

// (by a far copy's own large numbers those of f∗ at a Length of 6.5 were another's from three repeats on, and two of one color stood side by side)
test('the colors and the times go round as the walls between the copies say, from each to the next and over the seam, at every Length; and a pixel of the card is folded into the copy that the list has there', () => {
  const said = [], toss = tosses(17); let n = 0, px = 0;
  for (const [sig, law] of [['ff', 'c3.1'], ['ff', 'c8.1'], ['ff', 't2.r0'], ['fx', 'c3.1'], ['fx', 't4.1'], ['f*', 'c3.0.1'], ['f*', 't4.0.1'], ['f*', 'c2.1.1'], ['22f', 'c2.1.0'], ['22f', 't2.r0.r0']]) for (const len of [0.8, 2.4, 5, sig === 'f*' ? 6.5 : 7]) {
    const m = tubeOf(sig, len), what = `${sig} ${law}, ${len} long`; standOnBand(m);
    const on = lay(sig, law, m), toPieceM = picToPieceRaw(m, on.base), T = invIso('H', toPieceM), { set } = on;
    setRingRound(waistLength(m), ringCopies(repeatsUnder(on.tc, toPieceM, waistLength(m))));
    const G = chartGeom('ring', ...LAPTOP, 0, 1), C = carrier({ hypGeom: () => G }, 'H'), o = [0, 0, 0, 0], place = (M, q) => { C.put(mul3(T, M), q, o); return [o[0], o[1]]; }, list = copiesRound(set, T, C.tube, () => 1).map((c) => ({ ...c, at: place(c.M, set.q) }));
    for (const c of list) for (const w of set.walls) {
      // (the copy next door, over that wall: by where it stands on the screen, to a few px, for so is a far one told by its motion; and no two stand nearer than forty)
      const [x, y] = place(c.M, onH(apply3(w.g, set.q))), next = list.filter(({ at }) => Math.hypot(at[0] - x, at[1] - y) < 8); n++;
      if (next.length !== 1 || next[0].vi !== set.mul[c.vi * set.N + w.vi]) said.push(`${what}: beside a copy of the kind ${c.vi}, over a wall that takes it to ${set.mul[c.vi * set.N + w.vi]}, stands ${next.map(({ vi }) => vi).join(' and ') || 'none'}`);
    }
    const pic = foldPicture({ set, G, T: toPieceM, W: G.W, H: G.H, dark: true, bg: BG, still: true, cls: kindsAt(set, true, 0), expo: NO_EXPO, closed: false, mirrors: true });
    for (const c of list) {
      const [x, y] = [c.at[0] + 4 * toss() - 2, c.at[1] + 4 * toss() - 2], it = pic && x > 0 && x < G.W && y > 0 && y < G.H ? foldAt(pic, x, y) : null; if (!it?.home) continue;
      px++; if (it.kind !== c.vi) said.push(`${what}: a pixel by a copy of the kind ${c.vi} is folded into one of the kind ${it.kind}`);
    }
  }
  assert.deepEqual(said.slice(0, 12), [], `${said.length} of ${n} and ${px}`); assert.ok(n > 1400 && px > 500, `${n} walls and ${px} pixels`); tcClear();
});

test('f∗\'s mirror is the waist, one circle as wide as every mirror and nowhere paler; the others have none', () => {
  for (const [size, zoom, aside, len] of LOOKS) {
    const G = ring(size, zoom, aside, len), S = scrollsOf('f*', len, G), ink = mirrorInk4(true, true), pen = mirrorPen(true, MARKS.markMost?.(G.W, G.H)), at = foldCard(S.pic, { dpr: 2, more: { uReach: 0 } });
    assert.ok(foldOf(S.set).mirrors);
    for (const a of [0, 0.7, 2, 3.1, -2.2]) {
      const e = [Math.sin(a), -Math.cos(a)], r = waistRadius(G), [x, y] = [G.cx + r * e[0], G.cy + r * e[1]]; if (!(x > 6 && x < G.W - 6 && y > 6 && y < G.H - 6)) continue;
      let all = 0; for (let t = -4; t < 4; t += 0.0625) all += (0.0625 * (at(x + t * e[0], y + t * e[1])[0] - BG[0] / 255)) / (ink[0] - BG[0] / 255) / ink[3];
      assert.ok(Math.abs(all / pen - 1) < 0.15, `${size} at ${zoom}, ${len} long, ${a} round: ${all.toFixed(2)} px of ink across it, the pen ${pen}`);
    }
  }
  for (const sig of ['ff', 'fx', '22f']) assert.ok(!foldOf(scrollsOf(sig, 2.4, ring(LAPTOP)).set).mirrors, sig);
});

// (how far along its line a place stands is told by an arsinh. The card's own takes the logarithm of x + sqrt(x x + 1), and of a large number below nothing no digit is left: from some seven units on to the left the dashes of f×'s glide lay in disorder,
// along a quarter of the ring, and on the geodesic strip where that is seen from far off. Seen in Chrome, Tue 29 Dec 2026)
test('the dashes of a line lie in their places all along the waist, to the left as to the right', () => {
  const sh = shader(LINE_FS); let n = 0;
  const along = (G, far, what) => {
    const per = 16 / G.S, dash = 9 / G.S, phase = 0.37 * per; let off = 0;
    sh.set({ ...told(G), uLineRoom: 1e6, uFadeZ: [1e30, 2e30], vColor: [1, 1, 1, 1], vP0: [0, 1, 0, 1.5], vEndA: [0, 0, 0, 0], vEndDir: [0, 0, 0, 0], vDash: [9, 0, 0, 0], vTip0: [per, dash, phase, 0], vTip1: [0, 0, 0, 0], vTipLeast: [0, 0] });
    for (let k = 0; k <= 400; k++) {
      const s = far * (k / 200 - 1), [x, y] = project(G, bandPoint(s, 0)), u = s + phase - per * Math.round((s + phase) / per), want = Math.max(0, Math.min(1, 0.5 - G.S * (Math.abs(u) - dash / 2) * 2));
      const got = sh.run({ vCssPos: [x, y], vUv: [(x - G.cx) / G.Rpx, (G.cy - y) / G.Rpx] })?.o[3] ?? 0; n++;
      if (Math.abs(got - want) > 0.35) off++;
    }
    assert.ok(off < 4, `${what}: ${off} of 401 places along it`);
  };
  eachLook((G, what) => along(G, 0.999 * G.half, what));
  const strip = chartGeom('geodesic', ...LAPTOP, 0, 0.35, LAPTOP[0]); along(strip, Math.min(12, stripSeen(strip)[0]), 'the geodesic strip, from far off');
  assert.ok(n > 3000);
});

test('Draw: a stroke lies on its line and is as wide as the ring has it there, one that goes on round the ring too; and it is cut at no rim', () => {
  const toss = tosses(61); let n = 0;
  eachLook((G, what) => {
    const C = carrier({ hypGeom: () => G }, 'H');
    for (let k = 0; k < 24; k++) {
      // (the last of them goes along the waist for most of the round: its two ends stand near one another on the screen)
      const round = k % 6 === 5, s0 = G.half * 1.6 * (toss() - 0.5), d0 = round ? 0 : 3 * (toss() - 0.5), w = round ? 0 : 2 * Math.PI * toss(), F = mul(mul(tx(s0), ty(d0)), rot(w)), wide = 0.02 + 0.05 * toss(), long = round ? Math.min(11, 1.9 * G.half) : k % 2 ? 0.06 : 1.4, out = [], ink = createDrawInk(), sink = { cap: (x0, y0, x1, y1, r) => out.push({ x0, y0, x1, y1, r }) };
      ink.begin({ C, kind: 'H', W: G.W, H: G.H, arcs: true, peirce: null }, wide, 1, { group: () => sink, flush() {} });
      ink.line(F, 1e3, [-long / 2, 0, long / 2].flatMap((t) => bandPoint(t, 0)), wide, '#ff0000', 1, 1, false, 1);
      if (round && G.zoom <= 1) { let turned = 0; for (const { x0, y0, x1, y1 } of out) turned += Math.abs(Math.atan2((x0 - G.cx) * (y1 - G.cy) - (y0 - G.cy) * (x1 - G.cx), (x0 - G.cx) * (x1 - G.cx) + (y0 - G.cy) * (y1 - G.cy))); assert.ok(Math.abs(turned - G.rn * long) < 0.05, `${what}: a stroke of ${long} goes round by ${turned}, for ${G.rn * long}`); }
      for (const { x0, y0, x1, y1, r } of out) {
        const x = (x0 + x1) / 2, y = (y0 + y1) / 2; if (!(x > 0 && x < G.W && y > 0 && y < G.H)) continue;
        const at = unproject(G, x, y); if (!at) continue;
        // (told by where it lies from its own middle: a place far round has none of a line's digits)
        const from = alongRing(at.p) - s0, turnBack = from - 2 * G.half * Math.round(from / (2 * G.half)), near = [-1, 0, 1].map((j) => bandPoint(turnBack + 2 * j * G.half, Math.atan(at.p[1]))), F0 = mul(ty(d0), rot(w)), N = [F0[1], F0[4], F0[7]], k1 = scalesAt(G, at.p)[0];
        const off = Math.min(...near.map((q) => Math.asinh(Math.abs(mdot(q, N))))) * k1;
        assert.ok(off < 0.6, `${what}: a stretch lies ${off.toFixed(2)} px beside its line`);
        const want = Math.max(0.25, 0.5 * wide * k1);
        n++;
        assert.ok(Math.abs(r - want) < 0.1 + 0.15 * want, `${what}: ${(2 * r).toFixed(2)} px wide, and the ring has it ${(2 * want).toFixed(2)}`);
      }
    }
  });
  assert.ok(n > 300, `${n} stretches`);
});

test('the marks: the arrows of the waist stand all round it, evenly, each once however the ring is turned, and a mark is as large as the ring has the place; what is lit is cut at the rim and at the hole, and its arrows meet where the ring closes', () => {
  eachLook((G, what, len) => {
    const spec = hypArrowSpec(hypBasePx(G), len / 2, 85), flags = { W: G.W, H: G.H, cx: G.cx, cy: G.cy, Rpx: G.Rpx, isUhp: false, isBand: false, isKlein: false }, opts = markArrowOpts('H', G, 0, 6.2, 1.1);
    // (the last one: one of them on the seam itself)
    for (const s0 of [0, 0.31, G.half - 0.25 * spec.periodH]) for (const n of [[0, 1, 0], [0, -1, 0], [2e-13, 1, 1e-13]]) {
      const heads = hypLineArrowPlacements(G, flags, n, 1, spec, s0, opts), gap = spec.periodH * G.S, r = waistRadius(G), turns = heads.map((h) => Math.atan2(h.x - G.cx, G.cy - h.y)).sort((a, b) => a - b);
      assert.ok(heads.every((h) => Math.abs(Math.hypot(h.x - G.cx, h.y - G.cy) - r) < 1e-3 && Math.abs(h.ux * (h.x - G.cx) + h.uy * (h.y - G.cy)) < 1e-3 * r), `${what}: on the waist, and along it`);
      if (G.zoom > 1 || gap < 48) continue;
      const count = Math.round((2 * G.half) / spec.periodH);
      assert.equal(heads.length, count, `${what}, from ${s0}: arrows round the waist`);
      for (let i = 0; i < count; i++) { const step = (turns[(i + 1) % count] - turns[i] + 2 * Math.PI) % (2 * Math.PI); assert.ok(Math.abs(step - (2 * Math.PI) / count) < 1e-5, `${what}: ${step} from one to the next, for ${(2 * Math.PI) / count}`); }
    }
    assert.ok(Math.abs(markRefScale('H', G) - G.S) < 1e-9 && Math.abs(hypBasePx(G) - G.SBase) < 1e-9, what);
    for (const d of [0, 0.7, -1.3]) { const p = bandPoint(0.3, Math.atan(Math.sinh(d))), [x, y, k] = projectInto(G, p, [0, 0, 0]); assert.ok(Math.abs(screenScaleAt('H', G, x, y) - k) < 1e-6 * k && Math.abs(dist(p, unproject(G, x, y).p)) < 1e-6, what); }
    const clip = overlayClipOf('H', { hypGeom: () => G }), whole = (2 * G.half) / arrowPeriod('H', G, G.zoom, 85);
    assert.ok(clip.type === 'circle' && clip.r === G.Rpx && Math.abs(clip.hole - holeRadius(G)) < 1e-9 && Math.abs(whole - Math.round(whole)) < 1e-9, what);
  });
});

// (f∗'s mirror is the waist, and it is lit a repeat of it after the other: the one at the bottom was missing, for the ways to two far ends of a wall were one way. And from a Length of 5 on the copies past the seam were laid beside their places)
test('what is lit is laid all the way round, each copy once and where it is: the walls of f∗\'s mirror meet, and the marks of 22f stand at its points', () => {
  for (const sig of TUBES) for (const len of [0.8, 2.4, 5, 7]) {
    const m = tubeOf(sig, len); standOnBand(m); setRingRound(waistLength(m));
    const G = chartGeom('ring', 1427, 963, 0, 1), base = baseFluidDomain(m), grp = tcGroup(base), A = picToPieceRaw(m, base), T = invIso('H', A), what = `${sig}, ${len} long`;
    const at = (x) => { const q = apply3(T, x), z = [q[0], q[1], Math.hypot(1, q[0], q[1])], s = project(G, z); return s && [s[0], s[1], z]; }, along = (x) => alongRing(apply3(T, x));
    const round = { T, len: G.len, repeats: G.repeats }, list = copiesInView(grp, at, G.W, G.H, apply3(A, [0, 0, 1]), 900, round), places = list.map((c) => apply3(c.M, grp.p0));
    // (as many as a repeat has pieces: f∗'s and f×'s two, 22f's two, ff's one; none past the seam by more than a piece, and none twice)
    assert.equal(list.length, 8 * (sig === 'ff' ? 1 : 2), `${what}: ${list.length} copies`);
    assert.ok(places.every((p) => Math.abs(along(p)) < G.half + 1e-6 + 0.5 * G.len), `${what}: ${places.map(along)}`);
    for (const g of grp.std) {
      const fig = figureOf('H', grp.p0, g.M, tcGenShapes('H', grp.p0, grp.faces, g.M)), found = figureCopies(grp, fig, list, null, null, round);
      if (fig.wall) {
        // (the wall itself, which the figure has, and its copies: end to end, once round)
        const ends = [fig.wall, ...found.walls].map(({ a, b }) => [along(a), along(b)].sort((x, y) => x - y)).sort((x, y) => x[0] - y[0]);
        assert.equal(ends.length, 8, `${what}: ${ends.length} walls`);
        // (and drawn: each a stretch of the waist's circle, an eighth of it)
        for (const w of [fig.wall, ...found.walls]) { const c = wallCurve('H', w, apply3(A, [0, 0, 1]), G.half), t = c && traceCurve(c, at, G.W, G.H); assert.ok(t && Math.abs(t.long / ((Math.PI / 4) * waistRadius(G)) - 1) < 2e-3 && t.rows.length === 1 && t.rows[0].every(([x, y]) => Math.abs(Math.hypot(x - G.cx, y - G.cy) - waistRadius(G)) < 0.3), `${what}: the wall from ${along(w.a)} is ${t && t.long} px long`); }
        ends.forEach(([a, b], i) => assert.ok(Math.abs(b - a - G.len) < 1e-3 * G.len && Math.abs((ends[(i + 1) % 8][0] + (i === 7 ? 2 * G.half : 0)) - b) < 2e-3 * G.len, `${what}: a wall from ${a} to ${b}, and the next from ${ends[(i + 1) % 8][0]}`));
      }
      if (fig.centre) {
        const marks = [fig.centre, ...found.marks.map((x) => x.centre)].map(along).sort((x, y) => x - y);
        assert.equal(marks.length, 8, `${what}: ${marks.length} marks`);
        marks.forEach((x, i) => assert.ok(i === 0 || Math.abs(x - marks[i - 1] - G.len) < 1e-4 * G.len, `${what}: marks at ${marks}`));
      }
    }
  }
});
test.after(() => setRingRound(2.4));
