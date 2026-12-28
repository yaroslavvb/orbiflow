import test from 'node:test';
import assert from 'node:assert/strict';
import { mul, mulAll, mulInto, apply, applyInto, inv, I3, matDiff, dist, turnAbout, mdot, fromDisc, det, ORIGIN, TAU, rot, tx } from '../src/hyp.js';
import { hexagon, glue, seamLength, thirdFrom } from '../src/pants.js';
import { defaultState, geometry, conePoint, checkState, pieces, areaOf, areaOfState, reroot, setLength, setTwist, partOf } from '../src/tree.js';
import { locate } from '../src/tile-locate.js';
import { tilesWithin, tilesNear, coshGap } from '../src/tile-walk.js';
import { tilesIncremental, createIncrementalTiler } from '../src/tiler.js';
import { TileSet } from '../src/tile-set.js';
import { makeModel, parseSignature, shift, settle, fence } from '../src/model.js';
import { scene, protoStats, setSceneDefer } from '../src/pattern.js';
import { rng, SIGS, randomState, randomTree } from './support.js';

const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;

test('a hexagon closes: its three motions multiply to nothing, and are what they should be', () => {
  const cases = [[{ cone: 3 }, { cone: 3 }, { cuff: 2.6 }], [{ cone: 2 }, { cone: 2 }, { cuff: 1.7 }], [{ cuff: 1.2 }, { cone: 5 }, { cuff: 3.1 }], [{ cuff: 2 }, { cuff: 0.8 }, { cuff: 4 }], [{ cone: 2 }, { cone: 3 }, { cone: 7 }], [{ cuff: 2.2 }, { cone: 2 }, { cone: 2 }], [{ cone: 2 }, { cuff: 1.1 }, { cone: 9 }]];
  for (const ends of cases) {
    const H = hexagon(ends);
    assert.ok(matDiff(mulAll(H.gen[0], H.gen[1], H.gen[2]), I3) < 1e-9, 'product of the three');
    for (let i = 0; i < 3; i++) {
      const tr = H.gen[i][0] + H.gen[i][4] + H.gen[i][8];
      assert.ok(Math.abs(det(H.gen[i]) - 1) < 1e-9);
      if (ends[i].cone) { assert.ok(near(tr, 1 + 2 * Math.cos(TAU / ends[i].cone), 1e-9), 'a turn by 2 pi / p'); assert.ok(dist(apply(H.gen[i], H.end[i].P), H.end[i].P) < 1e-7); assert.ok(matDiff(H.gen[i], turnAbout(H.end[i].P, TAU / ends[i].cone)) < 1e-8, 'counter-clockwise'); }
      else { assert.ok(near(tr, 1 + 2 * Math.cosh(ends[i].cuff), 1e-7 * Math.cosh(ends[i].cuff)), 'a slide by the length'); assert.ok(near(dist(H.end[i].a, H.end[i].b), ends[i].cuff / 2, 1e-9), 'a side is half the cuff'); }
    }
    // every corner is inside every side
    for (const v of H.verts) for (const s of H.sides) assert.ok(mdot(v, s.n) < 1e-9);
  }
});

test('the seam between two ends and the third end determine each other', () => {
  const a = { cone: 3 }, b = { cuff: 1.4 }, c = { cuff: 2.9 };
  for (const [x, y, z] of [[a, b, c], [b, c, a], [a, a, c], [{ cone: 2 }, { cone: 2 }, c]]) {
    const d = seamLength(x, y, z), t = thirdFrom(x, y, d);
    assert.ok(near(t, z.cone ? Math.cos(Math.PI / z.cone) : Math.cosh(z.cuff / 2), 1e-9));
  }
});

test('a twist does not depend on the side it is seen from', () => {
  const A = hexagon([{ cone: 3 }, { cuff: 2.1 }, { cone: 4 }]), B = hexagon([{ cuff: 2.1 }, { cuff: 1.3 }, { cone: 2 }]);
  for (const tw of [0, 0.2, -0.37, 0.5]) assert.ok(matDiff(mul(glue(A, 1, B, 0, tw), glue(B, 0, A, 1, tw)), I3) < 1e-9);
});

test('the default shape is the double of a polygon: the turns about its corners multiply to nothing', () => {
  for (const orders of SIGS) {
    const st = defaultState(orders);
    assert.equal(checkState(st), null);
    const geo = geometry(st);
    let P = I3;
    for (let f = 0; f < orders.length; f++) P = mul(P, turnAbout(conePoint(geo, f), TAU / orders[f]));
    assert.ok(matDiff(P, I3) < 1e-7, orders.join('') + ': ' + matDiff(P, I3));
  }
});

test('the default 3333 has the cut of Two features, two handles: 2.634', () => {
  const st = defaultState([3, 3, 3, 3]);
  assert.ok(near(st.cuts[1].len, 2.6339, 2e-4), String(st.cuts[1].len));
});

test('the hexagons tile: every point of the plane lies in exactly one', () => {
  const R = rng(11);
  for (const orders of SIGS) {
    for (let trial = 0; trial < 6; trial++) {
      const st = trial === 0 ? defaultState(orders) : randomState(orders, R);
      assert.equal(checkState(st), null);
      const geo = geometry(st), tiles = tilesWithin(geo, Math.cosh(5.2));
      for (let q = 0; q < 60; q++) {
        const r = 0.85 * Math.sqrt(R()), a = TAU * R(), x = fromDisc(r * Math.cos(a), r * Math.sin(a));
        let inside = 0, edge = false;
        for (const t of tiles) {
          const H = geo.hex[t.y];
          if (H.flat) continue;
          const loc = apply(inv(t.M), x);
          let m = -Infinity;
          for (const s of H.sides) m = Math.max(m, mdot(loc, s.n));
          if (m < -1e-7) inside++; else if (m < 1e-7) edge = true;
        }
        if (!edge) assert.equal(inside, 1, `${orders.join('')} trial ${trial}: a point lies in ${inside} tiles`);
      }
    }
  }
});

test('re-rooting and moving a coordinate keep what they promise', () => {
  const R = rng(5);
  for (const orders of [[3, 3, 3, 3], [2, 2, 2, 2, 2, 2], [2, 3, 4, 5, 6]]) {
    const st = randomState(orders, R);
    const before = geometry(st), pts = orders.map((_, f) => conePoint(before, f));
    reroot(st);
    const geo = geometry(st), tiles = tilesWithin(geo, Math.cosh(6));
    // every old cone point is still a cone point of the same feature
    for (let f = 0; f < orders.length; f++) {
      const h = geo.home[f];
      let best = Infinity;
      for (const t of tiles) if (t.y === h.y) best = Math.min(best, dist(apply(t.M, geo.hex[h.y].end[h.i].P), pts[f]));
      assert.ok(best < 1e-7, 'feature ' + f + ' moved by ' + best);
    }
    const root = locate(geo, ORIGIN);
    assert.ok(root && root.y === st.root);
    // a length change with the cut on the standing pants keeps what stands in the middle, here the cut's line, brought there (slider-hold.js; until Sun 27 Dec 2026 it kept that line wherever it was)
    const c = st.pants[st.root].find((e) => e.c !== undefined);
    if (c) {
      const i = st.pants[st.root].findIndex((e) => e.c === c.c), F = mul(mul(st.view, geo.hex[st.root].end[i].K), tx(0.3 * st.cuts[c.c].len)), n = (g) => apply(mul(st.view, g.hex[st.root].end[i].K), [0, 1, 0]);
      st.view = mul(inv(F), st.view);
      const line = n(geo);
      setLength(st, c.c, st.cuts[c.c].len * 1.2);
      assert.ok(Math.max(...n(geometry(st)).map((v, k) => Math.abs(v - line[k]))) < 1e-7);
    }
  }
});

test('pieces and parts', () => {
  const st = defaultState([2, 2, 2, 2, 2, 2]);
  assert.equal(pieces(st).list.length, 1);
  assert.equal(pieces(st).list[0].ends.length, 6);
  st.cuts[1].vis = 1; st.cuts[3].vis = 2;
  const P = pieces(st);
  assert.equal(P.list.length, 3);
  assert.deepEqual(P.list.map((p) => p.ends.length).sort(), [3, 3, 4]);
  assert.deepEqual(partOf(st, 2), [[0, 1, 2], [3, 4, 5]]);
  assert.ok(Math.abs(areaOf([3, 3, 3, 3]) - (4 * Math.PI) / 3) < 1e-12);
});

test('any tree of pants tiles, whatever its shape and the order of its ends', () => {
  const R = rng(77);
  let threeCuffs = 0;
  for (const orders of [[3, 3, 3, 3], [2, 3, 4, 5, 6], [2, 2, 2, 2, 2, 2], [2, 3, 4, 5, 6, 7], [3, 2, 3, 2, 3, 2, 3], [4, 4, 4, 4, 4, 4, 4, 4]]) {
    for (let trial = 0; trial < 8; trial++) {
      const st = randomTree(orders, R);
      if (checkState(st)) continue;
      if (st.pants.some((p) => p.every((e) => e.c !== undefined))) threeCuffs++;
      reroot(st);
      const geo = geometry(st), tiles = tilesWithin(geo, Math.cosh(5.5), { max: 200000 });
      for (let q = 0; q < 40; q++) {
        const r = 0.8 * Math.sqrt(R()), a = TAU * R(), x = fromDisc(r * Math.cos(a), r * Math.sin(a));
        let inside = 0, edge = false;
        for (const t of tiles) {
          const H = geo.hex[t.y];
          if (H.flat) continue;
          const loc = apply(inv(t.M), x);
          let m = -Infinity;
          for (const s of H.sides) m = Math.max(m, mdot(loc, s.n));
          if (m < -1e-7) inside++; else if (m < 1e-7) edge = true;
        }
        if (!edge) assert.equal(inside, 1, `${orders.join('')} trial ${trial}: a point lies in ${inside} tiles; ${JSON.stringify(st.pants)}`);
      }
    }
  }
  assert.ok(threeCuffs > 3, 'trees with a pair of pants of three cuffs were tried: ' + threeCuffs);
});

test('hyp zero-alloc primitives, flat TileSet, coshGap early-reject, and incremental tiler parity', () => {
  const A = mul(rot(0.7), tx(1.3)), B = mul(tx(0.8), rot(-0.4));
  const outM = new Float64Array(9);
  mulInto(outM, A, B);
  assert.ok(matDiff(outM, mul(A, B)) < 1e-13);
  mulInto(outM, outM, B); // alias safety
  assert.ok(matDiff(outM, mul(mul(A, B), B)) < 1e-13);
  const v = [0.3, -0.4, Math.hypot(0.3, -0.4, 1)], outV = new Float64Array(3);
  applyInto(outV, A, v);
  assert.ok(dist(outV, apply(A, v)) < 1e-13);

  const ts = new TileSet(64);
  for (let i = 0; i < 150; i++) assert.equal(ts.add(0, 0, apply(tx(0.1 * i), ORIGIN)), true);
  assert.equal(ts.n, 150);
  assert.equal(ts.add(0, 0, apply(tx(0.5), ORIGIN)), false);
  ts.clear();
  assert.equal(ts.n, 0);
  assert.equal(ts.add(0, 0, apply(tx(0.5), ORIGIN)), true);

  // Incremental tiler parity across curved drag, reversal, and re-anchoring
  for (const sig of ['3333', '333*', '23∞', '22*∞', '22f', 'o33']) {
    const m = makeModel(parseSignature(sig));
    const tiler = createIncrementalTiler();
    const R = 3.8;
    for (let k = 0; k < 45; k++) {
      const ang = k < 30 ? 0.4 + k * 0.06 : 0.4 + 30 * 0.06 + Math.PI;
      const d = k === 35 ? 1.5 : 0.14; // includes > 1.2 jump fallback at k=35
      shift(m, mul(mul(rot(ang), tx(d)), rot(-ang)));
      fence(m);
      if (k % 3 === 0) settle(m);
      const res = tiler.update(m.geo, R);
      const full = tilesNear(m.geo, R);
      for (const f of full) {
        if (coshGap(m.geo.hc[f.y], f.Mc) <= Math.cosh(R - 1e-4)) {
          assert.ok(res.tiles.some((t) => t.y === f.y && t.par === f.par && Math.hypot(t.Mc[2] - f.Mc[2], t.Mc[5] - f.Mc[5]) < 1e-4), `${sig} step ${k} missing tile`);
        }
      }
    }
    protoStats.reset();
    scene(m, R);
    shift(m, mul(rot(0.5), mul(tx(0.12), rot(-0.5))));
    scene(m, R);
    assert.ok(protoStats.reuseRatio > 0.4, `${sig} reuseRatio=${protoStats.reuseRatio}`);
  }

  // Composed incremental tiler + dirCull trailing-rim culling parity & reversal recovery
  {
    const m = makeModel(parseSignature('23∞'));
    const R = 4.2, rFront = 3.8, rBack = 2.6;
    const stats = { culledTrailing: 0 };
    const dirCull = { ux: 1, uy: 0, rFront, rBack, zFront: Math.cosh(rFront), zBack: Math.cosh(rBack), stats };
    scene(m, R); // warm incremental tiler
    shift(m, tx(0.15));
    const full = scene(m, R, { cache: false });
    const culled = scene(m, R, { dirCull });
    assert.ok(stats.culledTrailing > 0, 'expected trailing cones/cusps culled');
    assert.ok(culled.cones.length < full.cones.length, 'expected fewer cones with dirCull');
    for (const fc of full.cones) {
      const r2 = fc.p[0] * fc.p[0] + fc.p[1] * fc.p[1];
      if (fc.p[2] <= dirCull.zFront - 1e-6 && fc.p[0] >= 0.2 * Math.sqrt(r2)) {
        assert.ok(culled.cones.some((cc) => cc.f === fc.f && dist(cc.p, fc.p) < 1e-4), 'missing front-hemisphere cone under dirCull');
      }
    }
    // Abrupt reversal or clearing dirCull recovers 100% of tiles/cones without losing cache
    const rev = scene(m, R, { dirCull: null });
    assert.equal(rev.cones.length, full.cones.length);
  }
});

test('a long slide takes its tiles from a set made ahead: the tiles of a fresh walk, each once, and nothing walked inside a frame', () => {
  // (his note of Fri 4 Dec 2026: "if I hit Play ... I can see micro jerks once every couple of seconds. But the FPS is
  // showing 60": one frame in every 357 walked the tiles afresh. The walk is now run by `defer`, after the frame.)
  const slide = (m, k) => { const ang = 0.3 + 0.0015 * k; shift(m, mul(mul(rot(ang), tx(0.02)), rot(-ang))); fence(m); if (k % 40 === 39) settle(m); };
  const same = (a, b) => a.y === b.y && a.par === b.par && Math.max(Math.abs(a.Mc[2] - b.Mc[2]), Math.abs(a.Mc[5] - b.Mc[5]), Math.abs(a.Mc[8] - b.Mc[8])) < 1e-7 * Math.max(1, b.Mc[8]);
  for (const sig of ['22222', '3333', '333*', '23∞', '22*∞', 'o33']) {
    const R = 4.2;
    for (const withDefer of [true, false]) {
      const m = makeModel(parseSignature(sig)), tiler = createIncrementalTiler(), later = [];
      const opts = withDefer ? { needM: false, defer: (fn) => later.push(fn) } : { needM: false };
      let rebuilt = 0, swapped = 0;
      for (let k = 0; k < 620; k++) {
        slide(m, k);
        const res = tiler.update(m.geo, R, null, null, opts);
        if (res.rebuilt) rebuilt++;
        if (res.swapped) swapped++;
        if (res.swapped || res.rebuilt || k % 31 === 30) {
          const inner = tilesNear(m.geo, R - 1e-4), outer = tilesNear(m.geo, R + 1e-4), used = new Set();
          for (const f of inner) assert.ok(res.tiles.some((t) => same(t, f)), `${sig} step ${k}: a tile of the walk is missing`);
          for (const t of res.tiles) {
            const j = outer.findIndex((f, i) => !used.has(i) && same(t, f));
            assert.ok(j >= 0, `${sig} step ${k}: a tile the walk does not have, or one tile twice`);
            used.add(j);
          }
        }
        while (later.length) later.shift()();          // (the frame is over: what was put off runs now)
      }
      if (withDefer) {
        assert.equal(rebuilt, 1, `${sig}: tiles walked inside a frame ${rebuilt} times`);
        assert.ok(swapped >= 4, `${sig}: ${swapped} sets made ahead`);
      } else {
        assert.ok(rebuilt >= 4 && swapped === 0, `${sig}: with nothing to run the walk later, ${rebuilt} walks and ${swapped} sets made ahead`);
      }
    }
    // a set made ahead that is not ready in time, or that the view has left behind, is not used: the tiles are walked in the frame
    {
      const m = makeModel(parseSignature(sig)), tiler = createIncrementalTiler(), later = [];
      let rebuilt = 0, swapped = 0;
      for (let k = 0; k < 620; k++) {
        slide(m, k);
        const res = tiler.update(m.geo, R, null, null, { needM: false, defer: (fn) => later.push([k + 20, fn]) });
        if (res.rebuilt) rebuilt++;
        if (res.swapped) swapped++;
        while (later.length && later[0][0] <= k) later.shift()[1]();    // (twenty frames late: the view is 0.4 on, beyond the margin)
      }
      assert.ok(rebuilt >= 4 && swapped === 0, `${sig}: late sets used ${swapped} times, ${rebuilt} walks`);
    }
    // and what scene() makes of the tiles is what it makes of a fresh walk
    {
      const m = makeModel(parseSignature(sig)), later = [];
      setSceneDefer((fn) => later.push(fn));
      try {
        protoStats.reset();
        for (let k = 0; k < 420; k++) {
          slide(m, k);
          const got = scene(m, R);
          if (k % 30 === 29) {
            const full = scene(m, R, { cache: false });
            for (const kind of ['cones', 'rows', 'edges', 'cusps', 'corners']) {
              const A = got[kind] || [], B = full[kind] || [], inside = (x) => x.p[2] < Math.cosh(R - 0.02);
              const at = (a, b) => a.f === b.f && a.c === b.c && a.k === b.k && Math.max(Math.abs(a.p[0] - b.p[0]), Math.abs(a.p[1] - b.p[1]), Math.abs(a.p[2] - b.p[2])) < 1e-7 * Math.max(1, b.p[2]);
              for (const b of B) if (inside(b)) assert.ok(A.some((a) => at(a, b)), `${sig} step ${k}: one of the ${kind} is missing`);
              for (const a of A) if (inside(a)) assert.ok(B.some((b) => at(a, b)), `${sig} step ${k}: one of the ${kind} too many`);
            }
          }
          while (later.length) later.shift()();
        }
        assert.equal(protoStats.fullRebuilds, 1, `${sig}: scene() walked the tiles inside a frame ${protoStats.fullRebuilds} times`);
        assert.ok(protoStats.aheadSwaps >= 3, `${sig}: ${protoStats.aheadSwaps} sets made ahead`);
      } finally {
        setSceneDefer(null);
      }
    }
  }
});

test('time-sliced makeAhead yields under a finite slack budget and still swaps ahead with zero synchronous rebuilds', () => {
  const m = makeModel(parseSignature('3333'));
  const tiler = createIncrementalTiler();
  const R = 5.6;
  const queue = [];
  let rebuilt = 0, swapped = 0, slices = 0;
  for (let k = 0; k < 340; k++) {
    const ang = 0.2 + 0.002 * k;
    shift(m, mul(mul(rot(ang), tx(0.025)), rot(-ang)));
    fence(m);
    if (k % 25 === 24) settle(m);
    const res = tiler.update(m.geo, R, null, null, { needM: false, defer: (fn) => queue.push(fn) });
    if (res.rebuilt) rebuilt++;
    if (res.swapped) swapped++;
    // Run at most one 0.45 ms slack slice per frame to force multi-frame yielding while finishing inside AHEAD_MARGIN
    if (queue.length) {
      const fn = queue.shift();
      slices++;
      const more = fn(0.25);
      if (more === true) queue.push(fn);
    }
  }
  assert.equal(rebuilt, 1, `expected only initial walk inside frame, got ${rebuilt}`);
  assert.ok(swapped >= 2, `expected time-sliced ahead swaps, got ${swapped}`);
  assert.ok(slices > swapped, `expected multi-slice yielding (${slices} slices across ${swapped} swaps)`);
});

test('incremental tiler handles zoom-in hysteresis, incremental radial growth, and pure SO(2) rotation with 0 rebuilds and exact parity', () => {
  const m = makeModel(parseSignature('3333'));
  const tiler = createIncrementalTiler();
  const parityCheck = (got, R, label) => {
    const fresh = tilesNear(m.geo, R);
    assert.equal(got.length, fresh.length, `${label}: tile count ${got.length} vs ${fresh.length}`);
    const near = (a, b) => a.y === b.y && a.par === b.par
      && Math.max(Math.abs(a.Mc[2] - b.Mc[2]), Math.abs(a.Mc[5] - b.Mc[5]), Math.abs(a.Mc[8] - b.Mc[8])) < 1e-6 * Math.max(1, b.Mc[8])
      && Math.max(Math.abs(a.M[0] - b.M[0]), Math.abs(a.M[2] - b.M[2]), Math.abs(a.M[3] - b.M[3]), Math.abs(a.M[5] - b.M[5])) < 1e-6 * Math.max(1, b.M[8]);
    for (const b of fresh) {
      assert.ok(got.some((a) => near(a, b)), `${label}: missing tile (${b.y}, ${b.par})`);
    }
  };

  // Initial walk at R = 4.2
  const r0 = tiler.update(m.geo, 4.2, null, null, { needM: true });
  assert.equal(r0.rebuilt, true);
  parityCheck(r0.tiles, 4.2, 'initial R=4.2');

  // 1. Zoom-in hysteresis: R drops 4.2 -> 3.6 and returns 3.6 -> 4.2 with 0 rebuilds and 0 BFS adds
  for (const R of [3.9, 3.6, 3.9, 4.2]) {
    const res = tiler.update(m.geo, R, null, null, { needM: true });
    assert.equal(res.rebuilt, false, `zoom hysteresis R=${R} must not rebuild`);
    assert.equal(res.added, 0, `zoom hysteresis R=${R} must add 0 tiles`);
    parityCheck(res.tiles, R, `hysteresis R=${R}`);
  }

  // 2. Incremental radial growth: R grows 4.2 -> 4.6 -> 5.0 with 0 fullRebuilds and exact parity
  for (const R of [4.6, 5.0]) {
    const res = tiler.update(m.geo, R, null, null, { needM: true });
    assert.equal(res.rebuilt, false, `radial growth R=${R} must expand incrementally`);
    parityCheck(res.tiles, R, `radial growth R=${R}`);
  }

  // 3. Pure SO(2) rotation about the origin: 0 rebuilds, 0 adds/evicts, and Mc & M accurately rotated
  for (let k = 0; k < 12; k++) {
    shift(m, rot(0.17));
    fence(m);
    const res = tiler.update(m.geo, 5.0, null, null, { needM: true });
    assert.equal(res.rebuilt, false, `pure rotation step ${k} must not rebuild`);
    assert.equal(res.added, 0, `pure rotation step ${k} must add 0 tiles`);
    assert.equal(res.evicted, 0, `pure rotation step ${k} must evict 0 tiles`);
    if (k === 11) parityCheck(res.tiles, 5.0, 'pure rotation after 12 steps');
  }
});

// (plan-pattern.js, planPainter, which painter draws the cutting's pattern: the prints with figures stay with the folding one where a
// copy is under 1, the few mirror surfaces whose copies are the smallest of those with a cut)
test('the area of one copy, from the surface as the page holds it: the orders, the mirrors and their corners, the handles', () => {
  const area = (k) => areaOfState(makeModel(parseSignature(k)).st), pi = Math.PI;
  for (const [k, want] of [['237', pi / 21], ['*237', pi / 42], ['2223', pi / 3], ['*2223', pi / 6], ['2*23', pi / 6], ['*2225', 3 * pi / 10], ['*2226', pi / 3], ['22*2', pi / 2], ['3333', 4 * pi / 3], ['oo', 4 * pi], ['*iiii', 2 * pi], ['23i', pi / 3]]) {
    assert.ok(near(area(k), want, 1e-9), `${k}: ${area(k)}, and it is ${want}`);
  }
});
