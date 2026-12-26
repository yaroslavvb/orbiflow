// The walks written by hand that say they walk as another walk does, held to it on every hyperbolic surface of the
// catalogue (the refactor's audit, row disc-08: "the parity test the comments promise").
//
// For speed, three modules walk the tiles in loops of their own, and each says whose walk it repeats:
//   jet-anchors-hyp.js, hyperbolicAnchors: "Seed walk identically to tilesNear(geo, R, { from: start })" and "Expand neighbors
//     identically to tilesNear(geo, R)";
//   fluid-domain.js, buildFluidDomain: "Fast flat-typed-array tile BFS ... (preserves exact tilesWithin BFS order)";
//   tiler.js and tile-walk.js themselves: the incremental tiler's walk (a fresh one, and the set it makes ahead) and tilesAroundPoint are
//     tilesNear's loop written again, and the tiler's update keeps the tiles tilesNear would take.
// Each of these keeps the tiles it has taken in a TileSet, so a walk is watched through it: what the set takes, in
// order, is the walk. Each is held to its twin tile for tile, in the same order and to the bit (the sums are the same
// sums); the tiler after a slide, as a set. A tile is the same tile by TileSet.slack in every one of them but
// tilesWithin and fluid-domain.js, which keep a flat millionth (a difference the refactor leaves as it is); at the
// reaches walked here the slack is that millionth too, so this holds the walks, and not the slack's formula.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CARDS } from '../src/cards-data.js';
import { makeModel, parseSignature, shift, fence, settle, refreshView } from '../src/model.js';
import { TileSet } from '../src/tile-set.js';
import { tilesNear, tilesWithin, tilesAroundPoint } from '../src/tile-walk.js';
import { fullRebuild, makeAhead, createIncrementalTiler, AHEAD_MARGIN } from '../src/tiler.js';
import { tileHere } from '../src/tile-locate.js';
import { jetFrames } from '../src/jets.js';
import { buildFluidDomain } from '../src/fluid-domain.js';
import { mul, rot, tx, apply, ORIGIN } from '../src/hyp.js';

// every hyperbolic surface of the catalogue but the elementary one, whose tiles are laid out and not walked
const SURFACES = Object.values(CARDS).map((c) => c.sig).filter((sig) => { const m = makeModel(parseSignature(sig)); return m.kind === 'H' && !m.st.elementary; });
// the reaches the two walk to (SCENE_REACH of jet-anchors-hyp.js, REACHES and the first two of FAR_REACHES of fluid-domain-hyp.js: neither module exports its list)
const JET_REACHES = [3.0, 4.4, 5.8, 7.2], DOMAIN_REACHES = [5.4, 6.8, 8.2], FAR = [9.4, 10.6];

/** What every TileSet took while fn ran: for each set, from its clearing (or its first use) on, [y, par, x, y, z] of each tile it took, in order. */
function watch(fn) {
  const P = TileSet.prototype, add = P.addIdxXYZ, clear = P.clear, runs = [], open = new Map();
  P.clear = function () { open.delete(this); return clear.call(this); };
  P.addIdxXYZ = function (y, par, c0, c1, c2, near, idx) {
    const took = add.call(this, y, par, c0, c1, c2, near, idx);
    if (took) {
      let run = open.get(this);
      if (!run) { run = []; open.set(this, run); runs.push(run); }
      run.push([y, par, c0, c1, c2]);
    }
    return took;
  };
  try { return { out: fn(), runs }; } finally { P.addIdxXYZ = add; P.clear = clear; }
}
const same = (a, b) => a[0] === b[0] && a[1] === b[1] && Object.is(a[2], b[2]) && Object.is(a[3], b[3]) && Object.is(a[4], b[4]);
/** Where two walks part: the first tile at which they differ, or -1 if they are the same walk. */
const parts = (A, B) => { for (let i = 0; i < Math.max(A.length, B.length); i++) if (!A[i] || !B[i] || !same(A[i], B[i])) return i; return -1; };
/** A walk of tilesNear's, as its TileSet took it: each tile's centre is the last column of its Mc. */
const centres = (tiles) => tiles.map((t) => [t.y, t.par, t.Mc[2], t.Mc[5], t.Mc[8]]);
const sameMats = (A, B) => A.length === B.length && A.every((a, i) => a.y === B[i].y && a.par === B[i].par
  && Array.from(a.Mc).every((v, k) => Object.is(v, B[i].Mc[k])) && Array.from(a.M).every((v, k) => Object.is(v, B[i].M[k])));
/** Is the walk the twin's at one of the reaches? The twin's walks are made as they are asked for, the nearest reach first. */
function matchesAt(run, reaches, walkAt, memo) {
  for (let i = 0; i < reaches.length; i++) if (parts(run, (memo[i] ??= walkAt(reaches[i]))) < 0) return true;
  return false;
}
const partsAt = (run, reaches, walkAt, memo) => reaches.map((r, i) => parts(run, (memo[i] ??= walkAt(r)))).join(', ');

/** Is each tile of the walk `run` one of `all`, and none of them twice? (Come to by another way, its place has other last digits.) */
function amongEach(run, all) {
  const of = Map.groupBy(all, ([y, par]) => `${y} ${par}`), used = new Set();
  return run.every(([y, par, a, b, c]) => { const t = (of.get(`${y} ${par}`) || []).find((x) => !used.has(x) && Math.hypot(x[2] - a, x[3] - b, x[4] - c) < 1e-7 * c * c); used.add(t); return t; });
}

test('jets.js walks the tiles as tilesNear does: its tiles, in its order, to the bit, on every hyperbolic surface of the catalogue', () => {
  let walks = 0;
  for (const sig of SURFACES) {
    const m = makeModel(parseSignature(sig)), geo = m.geo, domain = buildFluidDomain(m);
    const start = tileHere(geo) || { y: m.st.root, par: 0, M: geo.M[m.st.root] }, first = mul(start.M, geo.C[start.y]);
    const seed = [start.y, start.par, first[2], first[5], first[8]];
    // (tileHere's own search keeps a TileSet too, from the root; where no tile holds the middle, in an open funnel, it
    // starts where the walk does, and it is not the walk)
    const search = watch(() => tileHere(geo)).runs;
    const walksOfJets = watch(() => jetFrames(m, domain)).runs
      .filter((run) => run.length > 1 && same(run[0], seed) && !search.some((s) => parts(s, run) < 0));
    assert.ok(walksOfJets.length > 0, `${sig}: no walk of jets.js was seen`);
    const near = (R) => centres(tilesNear(geo, R)), memo = [];
    for (const run of walksOfJets) {
      walks++;
      assert.ok(matchesAt(run, JET_REACHES, near, memo),
        `${sig}: jets.js walked ${run.length} tiles, and tilesNear's walks part from it at tiles ${partsAt(run, JET_REACHES, near, memo)} (reaches ${JET_REACHES.join(', ')})`);
    }
  }
  assert.ok(walks >= SURFACES.length, `${walks} walks of jets.js on ${SURFACES.length} surfaces`);
});

test('fluid-domain.js walks the tiles as tilesWithin does from its own start: its tiles, in its order, to the bit', () => {
  let walks = 0;
  for (const sig of SURFACES) {
    const m = makeModel(parseSignature(sig)), geo = m.geo;
    const { out: dom, runs } = watch(() => buildFluidDomain(m));
    assert.ok(dom && dom.kind === 'H' && dom.C0, `${sig}: a hyperbolic domain`);
    const from = { y: dom.domPants, par: 0, M: dom.C0 }, c = apply(dom.C0, geo.hex[dom.domPants].centre);
    const seed = [dom.domPants, 0, c[0], c[1], c[2]];
    const walksOfDomain = runs.filter((run) => run.length > 1 && same(run[0], seed));
    assert.ok(walksOfDomain.length > 0, `${sig}: no walk of fluid-domain.js was seen`);
    const within = (r) => watch(() => tilesWithin(geo, Math.cosh(r), { from })).runs[0], memo = [];
    for (const run of walksOfDomain) {
      walks++;
      // (seven handles are walked for twice more, farther out: over the tiles alone in which a copy may still cut the piece, each one of tilesWithin's)
      const far = sig === 'ooooooo' && FAR[walksOfDomain.indexOf(run) - (walksOfDomain.length - FAR.length)];
      if (far) { assert.ok(!matchesAt(run, DOMAIN_REACHES, within, memo) && amongEach(run, within(far)), `${sig}: a tile of the walk to ${far} is none of tilesWithin's`); continue; }
      assert.ok(matchesAt(run, DOMAIN_REACHES, within, memo),
        `${sig}: fluid-domain.js walked ${run.length} tiles, and tilesWithin's walks part from it at tiles ${partsAt(run, DOMAIN_REACHES, within, memo)} (reaches ${DOMAIN_REACHES.join(', ')})`);
    }
  }
  assert.ok(walks >= SURFACES.length, `${walks} walks of fluid-domain.js on ${SURFACES.length} surfaces`);
  // (nine handles have a piece of 102 walls, more than the card's block holds, and so with every larger surface: nobody looks for it farther out, for a slider would pay for that at each step)
  for (const sig of ['ooooooooo', 'oooooooooooo', 'oooooooooo**', 'x'.repeat(18)]) {
    const m = makeModel(parseSignature(sig)), { out: { domPants, C0 }, runs } = watch(() => buildFluidDomain(m)), within = (r) => watch(() => tilesWithin(m.geo, Math.cosh(r), { from: { y: domPants, par: 0, M: C0 } })).runs[0], memo = [];
    assert.ok(runs.every((run) => run.length === 1 || matchesAt(run, DOMAIN_REACHES, within, memo)), `${sig}: a farther walk than to ${DOMAIN_REACHES.at(-1)}`);
  }
});

test('the tiler walks the tiles as tilesNear does: a fresh walk, the set made ahead (AHEAD_MARGIN further) and tilesAroundPoint about the middle take its tiles, in its order, to the bit', () => {
  for (const sig of SURFACES) {
    const geo = makeModel(parseSignature(sig)).geo;
    for (const R of [3.0, 4.4]) {
      const ref = tilesNear(geo, R), refAhead = tilesNear(geo, R + AHEAD_MARGIN);
      const fresh = fullRebuild(geo, R, { needM: true }).tiles;
      assert.ok(sameMats(fresh, ref), `${sig}, R ${R}: the tiler's fresh walk took ${fresh.length} tiles, tilesNear ${ref.length}, or their motions differ`);
      const ahead = makeAhead(geo, R, { needM: true }).list;
      assert.ok(sameMats(ahead, refAhead), `${sig}, R ${R}: the set made ahead holds ${ahead.length} tiles, tilesNear ${refAhead.length} at R + ${AHEAD_MARGIN}, or their motions differ`);
      const around = tilesAroundPoint(geo, ORIGIN, R, 60000);
      assert.ok(around, `${sig}, R ${R}: tilesAroundPoint found no walk about the middle`);
      const at = parts(around.map((t) => [t.y, t.par, t.TMc[2], t.TMc[5], t.TMc[8]]), centres(ref));
      assert.equal(at, -1, `${sig}, R ${R}: tilesAroundPoint (${around.length} tiles) parts from tilesNear (${ref.length}) at tile ${at}`);
    }
  }
});

test('the tiler, moved along a slide and back, holds the tiles tilesNear takes where it has come to, each once', () => {
  // (out, it drops the tiles it leaves behind and grows the frontier ahead; back, it grows again where it dropped them,
  // from the neighbours it marked as it dropped them)
  const R = 4.4;
  const at = (a, b) => a.y === b.y && a.par === b.par && Math.max(Math.abs(a.Mc[2] - b.Mc[2]), Math.abs(a.Mc[5] - b.Mc[5]), Math.abs(a.Mc[8] - b.Mc[8])) < 1e-7 * Math.max(1, b.Mc[8]);
  // (tilesNear's tiles by a grid on the disc of 1e-5: two places within the tolerance above are in neighbouring cells)
  const cellOf = (t) => [Math.floor((t.Mc[2] / (1 + t.Mc[8])) * 1e5), Math.floor((t.Mc[5] / (1 + t.Mc[8])) * 1e5)];
  const gridOf = (tiles) => {
    const grid = new Map();
    tiles.forEach((t, i) => { const [a, b] = cellOf(t), key = `${t.y},${t.par},${a},${b}`; if (!grid.has(key)) grid.set(key, []); grid.get(key).push(i); });
    return grid;
  };
  const find = (grid, ref, used, t) => {
    const [a, b] = cellOf(t);
    for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) for (const i of grid.get(`${t.y},${t.par},${a + da},${b + db}`) || []) if (!used.has(i) && at(t, ref[i])) return i;
    return -1;
  };
  for (const sig of SURFACES) {
    const m = makeModel(parseSignature(sig)), tiler = createIncrementalTiler();
    let incremental = 0;
    for (let k = 0; k < 28; k++) {
      const back = k >= 14, ang = 0.3 + 0.05 * (back ? 27 - k : k) + (back ? Math.PI : 0);
      shift(m, mul(mul(rot(ang), tx(0.09)), rot(-ang)));
      fence(m);
      if (k % 5 === 4) settle(m);
      const res = tiler.update(m.geo, R, null, null, { needM: false });
      if (!res.rebuilt) incremental++;
      if (k !== 13 && k !== 27) continue;
      const ref = tilesNear(m.geo, R), grid = gridOf(ref), used = new Set();
      assert.equal(res.tiles.length, ref.length, `${sig}, step ${k}: the tiler holds ${res.tiles.length} tiles, tilesNear takes ${ref.length}`);
      for (const t of res.tiles) {
        const j = find(grid, ref, used, t);
        assert.ok(j >= 0, `${sig}, step ${k}: the tiler holds a tile (${t.y}, ${t.par}) that tilesNear does not take, or takes it twice`);
        used.add(j);
      }
    }
    assert.ok(incremental > 0, `${sig}: every step walked the tiles afresh`);
  }
});

test('a view that is left by a jump and come back to has its own tiles, and not those of the place the page had jumped to', () => {
  // (a printed figure is read off pictures that are each drawn from a place of their own, one after another, and the page's own view is back in between: torus-print.js, through)
  const named = (tiles) => tiles.map((t) => `${t.y}|${t.par}|${[2, 5, 8].map((k) => t.Mc[k].toFixed(5)).join()}`.replaceAll('-0.00000', '0.00000')).sort();
  for (const sig of ['oo', 'ooo', '3333', '237', '*642']) {
    const m = makeModel(parseSignature(sig)), V = m.st.view.slice(), kept = createIncrementalTiler(), R = 3;
    const near = mul(tx(0.7), V), far = mul(rot(1), mul(tx(2.4), V)), back = mul(tx(-0.5), V);
    const seen = (view) => {
      m.st.view = view.slice(); refreshView(m);
      const { tiles } = kept.update(m.geo, R), epoch = m.geo.camEpoch;
      // (asked twice where nothing has moved it hands out the same, and tells nobody that the view was set anew)
      assert.deepEqual(named(kept.update(m.geo, R).tiles), named(tiles), sig);
      assert.equal(m.geo.camEpoch, epoch, sig);
      const alone = makeModel(parseSignature(sig));
      alone.st.root = m.st.root; alone.st.view = view.slice(); refreshView(alone);
      assert.deepEqual(named(tiles), named(createIncrementalTiler().update(alone.geo, R).tiles), sig);
    };
    for (const view of [V, near, far, near, V, near, back, far, back, V]) seen(view);
  }
});

test('a step of the kept walk looks up the tiles that come and go, and not those that stay', () => {
  // (the telemetry of 16 to 23 Dec 2026: the Quotient under a finger spent 4 ms a picture in the walk alone, most of it in 27 thousand look-ups
  // for 4 thousand tiles that were all there already. A tile that comes is looked up by each tile it touches, about four times;
  // until then it was 20 look-ups and more for each, and hundreds in a slow slide)
  const P = TileSet.prototype, probe = P._probeXYZ;
  let asked = 0;
  P._probeXYZ = function (...a) { asked++; return probe.apply(this, a); };
  try {
    for (const sig of SURFACES) {
      const m = makeModel(parseSignature(sig)), tiler = createIncrementalTiler();
      let looks = 0, moved = 0, steps = 0;
      assert.ok(m.geo.nb.flat().every((list) => list.length < 31), `${sig}: a tile has more neighbours than a whole number has bits for (tiler.js, near)`);
      for (let k = 0; k < 24; k++) {
        const ang = 0.3 + 0.02 * k;
        shift(m, mul(mul(rot(ang), tx(0.03)), rot(-ang)));
        fence(m);
        const before = asked, res = tiler.update(m.geo, 4.4, null, null, { needM: false });
        if (res.rebuilt) continue;
        steps++;
        looks += asked - before;
        moved += res.added + res.evicted;
      }
      assert.ok(steps > 12, `${sig}: only ${steps} of 24 steps kept the walk`);
      assert.ok(looks <= 8 * moved + steps, `${sig}: ${looks} look-ups in ${steps} steps in which ${moved} tiles came or went`);
    }
  } finally { P._probeXYZ = probe; }
});
