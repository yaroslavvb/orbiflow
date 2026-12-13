// Unfold on a surface with a cusp (his words, Fri 11 Dec 2026: "add the Unfolding animation to surfaces with
// infinities like 23i"). A cusp, or a mirror's corner at infinity, is a corner of the kaleidoscope's cell on the rim
// of the plane; The Folding: hyperbolic's modules take such a cell since that day (its test/cusps.test.js holds the
// geometry), and src/unfold-hyp.js names the key, the tile's points at infinity and the cusps for the first leg.
// These tests hold the key, the scene, the first leg on the figure's horn, the pattern and the eye, in node;
// tools/check.mjs looks at the page.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  canUnfold, buildUnfold, mapUnfold, unfoldLines, unfoldPoints, tilingOf, mapTiling, tilingLines, layoutOf, stateWithLead, wordsAt,
  placeOnFigure, mapLead, leadLook, leadSecondsOf, frameFor, frameOverPattern, HORN_LOG, HORN_TOP, HORN_BLEND,
} from '../src/unfold.js';
import { hypUnfoldKey, canUnfoldHyp, buildUnfoldHyp, patternDisc, HORN_MOUTH } from '../src/unfold-hyp.js';
import { makeModel, parseSignature, sigOf, piecesOf, cutsOf, featuresOf } from '../src/model.js';
import { build, pose } from '../src/figure.js';
import { marked } from '../src/marks.js';

const ROOM = 1.16;
const finite = (a) => { for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false; return true; };
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} ${a} vs ${b}`);
const keyOf = (s) => hypUnfoldKey(sigOf(makeModel(parseSignature(s))));
const scenes = new Map(), figures = new Map(), places = new Map();
const sceneOf = (s) => { if (!scenes.has(s)) scenes.set(s, buildUnfold(keyOf(s))); return scenes.get(s); };
const figureOf = (s) => {
  if (!figures.has(s)) {
    const m = makeModel(parseSignature(s)), view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) };
    figures.set(s, { pose: pose(build(view), view), feats: featuresOf(m) });
  }
  return figures.get(s);
};
const placeOf = (s) => { if (!places.has(s)) places.set(s, placeOnFigure(sceneOf(s), figureOf(s))); return places.get(s); };

/** Spheres with cusps (pillows), kaleidoscopes with a corner at infinity, and cone points or a cusp inside one mirror. */
const PILLOWS = ['23i', 'iii', '2ii', '3ii', '24i', '222i'], KALEIDOSCOPES = ['*23i', '*iii'], POUCHES = ['22*i', '333*i', '3*i', 'i*2'];
const ALL = [...PILLOWS, ...KALEIDOSCOPES, ...POUCHES];

test('the key: a doubled cell with a corner at infinity has one, the point at infinity as the letter i', () => {
  const want = {
    '23i': 'h:2.3.i', iii: 'h:i.i.i', '2ii': 'h:2.i.i', '3ii': 'h:3.i.i', iiii: 'h:i.i.i.i', '24i': 'h:2.4.i', '25i': 'h:2.5.i', '26i': 'h:2.6.i', '222i': 'h:2.2.2.i',
    '*23i': 'h:*2.3.i', '*iii': 'h:*i.i.i', '22*i': 'h:2.2*i', '333*i': 'h:3.3.3*i', '3*i': 'h:3*i', 'i*2': 'h:i*2',
  };
  for (const [s, key] of Object.entries(want)) {
    assert.equal(keyOf(s), key, s);
    assert.ok(canUnfoldHyp(key) && canUnfold(key), `${key} can be unfolded`);
  }
  // typed with the sign ∞ it is the same surface
  assert.equal(keyOf('23∞'), 'h:2.3.i');
  // a funnel beside the cusp, since Fri 11 Dec 2026 (his ask of that day: test/unfold-hyp.test.js, the funnels)
  assert.equal(keyOf('iif'), 'h:i.if'); assert.equal(keyOf('ffi'), 'h:iff');
  // no key: a handle beside the cusp, a cusp with one funnel and nothing else (all funnel: no cell), what is flat, a
  // cone point too far for the search
  for (const s of ['oi', 'o*i', 'fi', '22i', '*22i', '2,99,i']) assert.equal(keyOf(s), null, s);
  for (const k of ['h:2.3.I', 'h:i', 'h:2.i', 'h:2.2.i', 'h:2.3.ii', 'h:2.3.i.', 'h:*2.2.i', 'h:i.i']) {
    assert.equal(canUnfoldHyp(k), false, k);
    assert.equal(buildUnfoldHyp(k), null, k);
  }
});

test('the scene: the tile reaches the rim, its point at infinity is a marked point of the order Infinity, and nothing is not a number', () => {
  for (const s of ALL) {
    const sc = sceneOf(s), m = makeModel(parseSignature(s));
    assert.ok(sc && sc.n > 100 && sc.M.tri.length > 300, s);
    const far = sc.cones.filter((c) => c.ideal);
    const sig = sigOf(m), want = sig.orders.filter((x) => x === Infinity).length + (sig.mirrors[0] || []).filter((x) => x === Infinity).length;
    // (a mirror's corner at infinity off the mirror line of the cell would come twice, once on each copy: none of these has one)
    assert.equal(far.length, want, `${s}: its points at infinity`);
    for (const c of far) {
      assert.equal(c.order, Infinity); assert.equal(c.h, 0);
      assert.equal(c.label, c.onMirror ? '∗∞' : '∞');
      assert.equal(marked(c.order), false, 'the page draws no mark for it');
    }
    // the page's marks: the cone points and corners, and none for a point at infinity
    assert.equal(unfoldPoints(sc).length, new Set(sc.cones.filter((c) => !c.ideal).map((c) => c.cls)).size, `${s}: the marks`);
    for (const t of [0, 0.15, 0.5, 0.85, 1]) {
      mapUnfold(sc, t);
      assert.equal(sc.nonFinite, 0, `${s} at ${t}`);
      assert.ok(finite(sc.pos) && sc.frame.radius > 0);
      for (let v = 0; v < sc.n; v++) assert.ok(Math.hypot(sc.pos[3 * v], sc.pos[3 * v + 1], sc.pos[3 * v + 2]) < 1, `${s} at ${t}: a point outside the ball`);
      for (const e of sc.edges) assert.ok(finite(e.out));
      for (const c of sc.cones) assert.ok(finite(c.p));
      assert.ok(unfoldLines(sc, 1).every((l) => finite(l.points)));
    }
    // flat, the tile's point at infinity lies on the rim of the disc
    mapUnfold(sc, 0);
    for (const c of far) near(Math.hypot(c.p[0], c.p[1]), 1, 2e-3, `${s}: the point at infinity`);
    // the cusps of a pillow, for its first leg: the rim's point, on both sides of the needle; the mouth narrower than the middle
    const cusps = sc.hyp.cusps;
    assert.equal(cusps.length, sc.group.fold === 'hinge' ? far.filter((c) => !c.onMirror).length : 0, `${s}: its cusps`);
    for (const cu of cusps) {
      near(cu.xi[0] * cu.xi[0] + cu.xi[1] * cu.xi[1], 1, 1e-9);
      for (const n of [cu.n1, cu.n2]) near(cu.xi[0] * n[0] + cu.xi[1] * n[1] - n[2], 0, 1e-8, 'the rim\'s point is on the side');
      assert.ok(cu.mouth > 0 && Math.hypot(cu.across[0], cu.across[1]) > 0.999);
      near(cu.across[0] * cu.xi[0] + cu.across[1] * cu.xi[1], 0, 1e-9, 'across is at right angles to the way to the cusp');
      assert.ok(sc.cones.some((c) => c.ideal && c.cls === cu.cls));
    }
    mapUnfold(sc, 1);
  }
  assert.ok(HORN_MOUTH > 0 && HORN_MOUTH < 1 && HORN_BLEND > 1 && HORN_TOP === 0.05 && Math.abs(HORN_LOG - Math.log(20)) < 1e-12);
});

test('the first leg: the pillow starts on the figure, its needle round the horn; a kaleidoscope on its plate, corner on corner; a crown and a plate with a cone point have their own motions', () => {
  // (those two faded until Sat 12 Dec 2026, his note of the evening before, 20:54: "I need smooth transitions for all
  //  examples". Where their sheets start: test/unfold-starts.test.js)
  const OTHERS = { '22*i': 'necks', '333*i': 'necks', '3*i': 'cone-plate', 'i*2': 'cone-plate' };
  for (const s of ALL) {
    const sc = sceneOf(s), fig = figureOf(s), place = placeOf(s);
    const want = PILLOWS.includes(s) ? 'morph' : KALEIDOSCOPES.includes(s) ? 'plate' : OTHERS[s];
    assert.ok(place, s);
    assert.equal(place.kind, want, `${s}: ${place.kind}`);
    assert.ok(place.sets, `${s}: every point has a start`);
    assert.equal(leadSecondsOf(place), 2.4);
    // every marked point has taken a feature of the page of its order (a cusp a cusp), and no two the same
    const got = new Set();
    for (const c of sc.cones) {
      const f = place.match.get(c.cls);
      if (!Number.isInteger(f) || f < 0) continue;
      const ft = fig.feats.find((x) => x.i === f);
      assert.ok(ft && ft.order === c.order, `${s}: a point of order ${c.order} took ${ft ? ft.kind + ' ' + ft.order : 'nothing'}`);
    }
    for (const cls of new Set(sc.cones.map((c) => c.cls))) { const f = place.match.get(cls); if (!(f >= 0)) continue; assert.ok(!got.has(f), `${s}: one feature for two points`); got.add(f); }
    // (a match gives a mark its feature's colour. A corner at infinity has no mark, and needs none where the sheet has its own motion)
    const need = sc.cones.filter((c) => !(OTHERS[s] && c.ideal && c.onMirror));
    for (const c of need) assert.ok(place.match.get(c.cls) >= 0, `${s}: a point of order ${c.order} has its feature`);
    // a motion: at its end the folded surface, to the last digit
    mapLead(sc, place, 1);
    const end = Float32Array.from(sc.pos);
    mapUnfold(sc, 1);
    for (let i = 0; i < end.length; i++) near(end[i], sc.pos[i], 1e-6);
    mapLead(sc, place, 0);
    assert.ok(finite(sc.pos));
    assert.deepEqual([leadLook(place, 0).guest, leadLook(place, 0).page], [0, 1]);
    assert.deepEqual([leadLook(place, 1).guest, leadLook(place, 1).page, leadLook(place, 1).shape], [1, 0, 1]);
    if (want !== 'morph') { mapUnfold(sc, 1); continue; }
    // at its start every point of the sheet lies on the ball, on a spike of it, or on a horn
    const one = fig.pose.pieces[0], W = [0, 0, 0];
    assert.ok(one.ends.some((e) => e.cusp), `${s}: the figure has a horn`);
    const reach = (d) => {
      let r = one.R;
      for (const e of one.ends) {
        const g = Math.acos(Math.max(-1, Math.min(1, d[0] * e.dir[0] + d[1] * e.dir[1] + d[2] * e.dir[2])));
        if (g < e.th0) r += e.cusp ? e.h * Math.pow(Math.min(1, Math.log(e.th0 / Math.max(g, 1e-12)) / HORN_LOG), 1.5) : e.h * Math.pow(1 - g / e.th0, 1.5);
      }
      return r;
    };
    const horns = one.ends.filter((e) => e.cusp).map((e) => ({ e, round: [], top: 0 }));
    let worst = 0;
    for (let v = 0; v < sc.n; v++) {
      place.toWorld([sc.pos[3 * v], sc.pos[3 * v + 1], sc.pos[3 * v + 2]], W);
      const d = [W[0] - one.c[0], W[1] - one.c[1], W[2] - one.c[2]], r = Math.hypot(d[0], d[1], d[2]);
      d[0] /= r; d[1] /= r; d[2] /= r;
      worst = Math.max(worst, Math.abs(r - reach(d)));
      for (const H of horns) {
        const cs = d[0] * H.e.dir[0] + d[1] * H.e.dir[1] + d[2] * H.e.dir[2], g = Math.acos(Math.max(-1, Math.min(1, cs)));
        if (!(g < 0.8 * H.e.th0) || !(g > 0.02 * H.e.th0)) continue;
        // where round the horn's axis this point of the sheet stands: against the eye's side of the figure (the world's y)
        const p = [d[0] - cs * H.e.dir[0], d[1] - cs * H.e.dir[1], d[2] - cs * H.e.dir[2]], side = [H.e.dir[2], 0, -H.e.dir[0]];
        H.round.push(Math.atan2(p[1], p[0] * side[0] + p[2] * side[2]));
        H.top = Math.max(H.top, r - one.R);
      }
    }
    assert.ok(worst < 2e-3 * one.R, `${s}: a point of the sheet off the figure by ${worst}`);
    for (const H of horns) {
      // the needle goes all the way round its horn: no gap of a sixth of a turn among the directions of its points
      assert.ok(H.round.length > 12, `${s}: ${H.round.length} points of the sheet on a horn`);
      H.round.sort((a, b) => a - b);
      let gap = H.round[0] + 2 * Math.PI - H.round[H.round.length - 1];
      for (let i = 1; i < H.round.length; i++) gap = Math.max(gap, H.round[i] - H.round[i - 1]);
      assert.ok(gap < Math.PI / 3 + 0.3, `${s}: the needle leaves ${(gap * 180 / Math.PI).toFixed(0)} degrees of its horn bare`);
      assert.ok(H.top > 0.8 * H.e.h, `${s}: the needle reaches ${(H.top / H.e.h).toFixed(2)} of the horn's height`);
    }
    // each marked point starts on the tip of its spike, the cusp on the top of its horn
    for (const c of sc.cones) {
      const f = place.match.get(c.cls), e = one.ends.find((x) => x.f === f);
      assert.ok(e, `${s}: a point without an end of the ball`);
      assert.equal(!!e.cusp, !!c.ideal, `${s}: a cusp on a spike, or a cone point on a horn`);
      place.toWorld(c.p, W);
      const tip = [one.c[0] + (one.R + e.h) * e.dir[0], one.c[1] + (one.R + e.h) * e.dir[1], one.c[2] + (one.R + e.h) * e.dir[2]];
      assert.ok(Math.hypot(W[0] - tip[0], W[1] - tip[1], W[2] - tip[2]) < 0.06 * one.R, `${s}: a marked point off its end`);
    }
    mapUnfold(sc, 1);
  }
});

test('the pattern: copies in rows round the cusps, words for the motion round a cusp, and one disc for the eye', () => {
  for (const s of ALL) {
    const sc = sceneOf(s), T = tilingOf(sc), L = layoutOf(sc, leadSecondsOf(placeOf(s)));
    assert.ok(T.copies.length > 60 && T.n < 150001, `${s}: ${T.copies.length} copies, ${T.n} vertices`);
    assert.ok(L && L.lay.a > 0 && L.lay.a < 1);
    for (const u of [0, 0.05, 0.3, 0.7, 1]) {
      mapTiling(sc, u);
      assert.ok(finite(T.pos), `${s} at ${u}`);
      const d = patternDisc(T, u);
      near(d[0], T.frame.center[0], 1e-6, `${s} at ${u}: x`); near(d[1], T.frame.center[1], 1e-6, `${s} at ${u}: y`); near(d[2], T.frame.radius, 1e-6, `${s} at ${u}: radius`);
      assert.ok(tilingLines(sc, u, 1).every((l) => finite(l.points)));
    }
    // the tile's own disc alone; the whole disc once copies have landed
    assert.deepEqual(patternDisc(T, 0).map((x) => +x.toFixed(9)), T.discs[0].map((x) => +x.toFixed(9)));
    const whole = patternDisc(T, 1);
    near(whole[0], 0, 1e-12); near(whole[1], 0, 1e-12); near(whole[2], 1, 1e-12);
    const words = new Set();
    for (let i = 1; i < 300; i++) words.add(wordsAt(sc, { t: 0, tile: i / 300 }));
    const cusp = sc.cones.some((c) => c.ideal && !c.onMirror);
    assert.equal(words.has('slides round the cusp ∞'), cusp, `${s}: the words`);
    mapUnfold(sc, 1);
  }
});

test('the eye: from the page\'s frame on the figure to the whole disc, without a jump or a step back', () => {
  for (const s of ['23i', 'iii', '*23i', '22*i']) {
    const sc = sceneOf(s), place = placeOf(s), L = layoutOf(sc, leadSecondsOf(place));
    const frameAt = (j) => {
      const st = stateWithLead(L, j);
      if (st.t === 0 && st.tile > 0) { mapTiling(sc, st.tile); return frameOverPattern(sc, place, ROOM, st.tile); }
      if (st.w < 1) mapLead(sc, place, st.w); else mapUnfold(sc, st.t);
      const k = st.w < 1 ? 1 + (ROOM - 1) * (st.w * st.w * (3 - 2 * st.w)) : ROOM;
      return frameFor(place, sc.pos, sc.n, k);
    };
    const f0 = frameAt(0);
    assert.deepEqual(f0, { c: place.home.c.slice(), r: place.home.r }, `${s}: on the figure the frame is the page's own`);
    let prev = f0, worst = 0, back = 0;
    const N = 400, a = L.lay.a;
    for (let i = 1; i <= N; i++) {
      const j = i / N, f = frameAt(j);
      assert.ok(finite(f.c) && f.r > 0, `${s} at ${j}`);
      worst = Math.max(worst, Math.abs(Math.log(f.r / prev.r)), Math.hypot(f.c[0] - prev.c[0], f.c[1] - prev.c[1], f.c[2] - prev.c[2]) / prev.r);
      if (j > a + 1e-9) back = Math.max(back, prev.r - f.r);
      prev = f;
    }
    assert.ok(worst < 0.06, `${s}: the frame steps by ${worst.toFixed(4)} of itself at its worst`);
    assert.ok(back < 1e-9 * prev.r, `${s}: over the pattern the eye never comes nearer (${back})`);
    const e = 1e-5, p = frameAt(a - e), q = frameAt(a + e);
    assert.ok(Math.abs(Math.log(q.r / p.r)) < 1e-3 && Math.hypot(q.c[0] - p.c[0], q.c[1] - p.c[1], q.c[2] - p.c[2]) < 1e-3 * p.r, `${s}: a jump at the tile`);
    // at the pattern the frame holds the rim of the disc
    const end = frameAt(1);
    for (let k = 0; k < 24; k++) {
      const w = place.toWorld([Math.cos((k * Math.PI) / 12), Math.sin((k * Math.PI) / 12), 0]);
      assert.ok(Math.hypot(w[0] - end.c[0], w[1] - end.c[1], w[2] - end.c[2]) <= end.r * (1 + 1e-6), `${s}: a point of the rim outside the frame`);
    }
    mapUnfold(sc, 1);
  }
});
