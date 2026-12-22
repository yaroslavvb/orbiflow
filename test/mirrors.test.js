// mirrors.test.js — surfaces with mirrors (his ask, Sun 29 Nov 2026: "also support handles and mirrors").
// A mirror is a closed geodesic the surface ends at: a cut with one side, a length and no twist, there from the start,
// and a feature like a cone point. The pattern is reflected in it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, inv, mdot, mul, rot, tx, fromDisc, dist, det, reflect, ORIGIN, TAU } from '../src/hyp.js';
import { defaultState, geometry, checkState, pieces, reroot, keyOf, partKeys, isMirror, MIRROR0, cloneState } from '../src/tree.js';
import { locate } from '../src/tile-locate.js';
import { tilesWithin } from '../src/tile-walk.js';
import { TileSet } from '../src/tile-set.js';
import { cut, join } from '../src/carve.js';
import { makeModel, parseSignature, featuresOf, cutsOf, piecesOf, doCut, setLen, setTw, encode, decode, sigText } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { build, retarget } from '../src/figure-layout.js';
import { planCut } from '../src/figure-cut.js';
import { pose } from '../src/figure.js';
import { rng } from './support.js';

const SURF = [[[3, 3], 0, 1], [[3, 3, 3], 0, 1], [[2, 3], 0, 2], [[], 1, 1], [[2, 2, 2], 0, 1], [[3], 1, 1], [[], 0, 3], [[2, 3, 4, 5], 0, 1]];
const nameOf = ([orders, H, B]) => 'o'.repeat(H) + orders.join('') + '*'.repeat(B);

test('signatures with mirrors: hyperbolic mirrors, crowns, and flat mirror wallpapers are all parsed and built', () => {
  assert.deepEqual(parseSignature('33*'), { orders: [3, 3], handles: 0, mirrors: [[]] });
  assert.deepEqual(parseSignature('o ∗'), { orders: [], handles: 1, mirrors: [[]] });
  assert.deepEqual(parseSignature('23**'), { orders: [2, 3], handles: 0, mirrors: [[], []] });
  assert.equal(makeModel(parseSignature('3*3')).kind, 'E');
  assert.deepEqual(parseSignature('33*23'), { orders: [3, 3], handles: 0, mirrors: [[2, 3]] });
  assert.equal(makeModel(parseSignature('22*')).kind, 'E');
  assert.equal(makeModel(parseSignature('**')).kind, 'E');
  assert.deepEqual(parseSignature('3*o'), { orders: [3], handles: 1, mirrors: [[]] });
  assert.equal(sigText(makeModel(parseSignature('o3*'))), 'o3*');
});

test('a surface with mirrors tiles the plane once, half of it in mirror images', () => {
  const R = rng(7);
  for (const [orders, H, B] of SURF) {
    for (let trial = 0; trial < 3; trial++) {
      const st = defaultState(orders, H, B);
      if (trial) for (const c of Object.values(st.cuts)) { c.len = 1 + 3 * R(); if (c.mir === undefined) c.tw = R() - 0.5; }
      reroot(st);
      assert.equal(checkState(st), null, nameOf([orders, H, B]));
      for (const c of Object.values(st.cuts)) if (c.mir !== undefined) assert.ok(c.vis && c.tw === 0);
      const geo = geometry(st), tiles = tilesWithin(geo, Math.cosh(4.6));
      assert.ok(tiles.some((t) => (det(t.M) > 0) !== (t.par === 0)), 'some tiles are mirror images');
      assert.ok(det(st.view) > 0, 'the view itself is a motion');
      for (let q = 0; q < 40; q++) {
        const r = 0.8 * Math.sqrt(R()), a = TAU * R(), x = fromDisc(r * Math.cos(a), r * Math.sin(a));
        let inside = 0, edge = false;
        for (const t of tiles) { const Hx = geo.hex[t.y]; if (Hx.flat) continue; const loc = apply(inv(t.M), x); let m = -Infinity; for (const s of Hx.sides) m = Math.max(m, mdot(loc, s.n)); if (m < -1e-7) inside++; else if (m < 1e-7) edge = true; }
        if (!edge) assert.equal(inside, 1, `${nameOf([orders, H, B])} trial ${trial}: a point lies in ${inside} tiles`);
      }
    }
  }
});

test('the pattern is reflected in every mirror: each copy of a cone point has its mirror image, of the other hand', () => {
  for (const sig of ['333*', '23**', '2345*']) {
    const m = makeModel(parseSignature(sig)), sc = scene(m, 5.4), mirrors = sc.lines.filter((l) => l.mirror);
    assert.ok(mirrors.length >= 2, sig + ': mirror lines near the centre');
    assert.ok(sc.cones.some((c) => det(c.T) < 0) && sc.cones.some((c) => det(c.T) > 0), 'copies of both hands');
    let checked = 0;
    for (const l of mirrors) {
      const Rf = reflect(l.n);
      for (const c of sc.cones) {
        const q = apply(Rf, c.p);
        if (c.p[2] > Math.cosh(2.6) || q[2] > Math.cosh(4.8)) continue;       // (both well inside what the scene lists)
        const twin = sc.cones.find((d) => d.f === c.f && dist(d.p, q) < 1e-5);
        assert.ok(twin, `${sig}: a copy of cone point ${c.f} has no mirror image`);
        assert.ok(det(twin.T) * det(c.T) < 0 || dist(c.p, q) < 1e-6, 'and the image is of the other hand');
        checked++;
      }
    }
    assert.ok(checked >= 1, sig + ': copies near the centre to look at');
  }
});

test('a mirror is a feature: cut round it and anything else; no cut moves the pattern; it has a length, no twist, and stays', () => {
  let made = 0;
  for (const [orders, H, B] of SURF) {
    const st = reroot(defaultState(orders, H, B)), ends = pieces(st).list[0].ends;
    if (ends.length < 4) continue;
    for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) {
      const r = cut(st, ends[i], ends[j]);
      assert.equal(checkState(r.st), null);
      if (r.fresh) assert.ok(r.slip < 1e-6, `${nameOf([orders, H, B])} ${keyOf(ends[i])} ${keyOf(ends[j])}: the pattern slips by ${r.slip}`);
      for (const [id, c] of Object.entries(r.st.cuts)) if (c.mir !== undefined) { assert.equal(c.tw, 0); assert.ok(join(r.st, id).cuts[id].vis, 'a mirror cannot be joined away'); }
      made++;
    }
  }
  assert.ok(made > 30, String(made));
  const m = makeModel(parseSignature('333*'));
  assert.deepEqual(featuresOf(m).map((x) => [x.key, x.name, x.kind]), [['f0', 'P3', 'cone'], ['f1', 'Q3', 'cone'], ['f2', 'R3', 'cone'], ['c1', '∗', 'mirror']]);
  assert.deepEqual(cutsOf(m).map((c) => [c.id, c.mir, c.len, c.sides]), [[1, 0, MIRROR0, [['c1'], []]]]);
  const r = doCut(m, { f: 0 }, { c: 1 });
  assert.deepEqual(cutsOf(m).find((c) => c.id === r.id).sides.map((s) => s.join()).sort(), ['f0,c1', 'f1,f2']);
  setTw(m, 1, 0.3); setLen(m, 1, 3.1);
  assert.equal(cutsOf(m)[0].tw, 0, 'a mirror takes no twist');
  const back = decode(encode(m));
  assert.equal(encode(back), encode(m));
  assert.ok(/_m0/.test(encode(m)) && isMirror(back.st, 1) && Math.abs(back.st.cuts[1].len - 3.1) < 1e-4);
});

test('the figure: a mirror is a neck that leads nowhere; a cut round it and a cone point parts the ball like any other', () => {
  const viewOf = (m) => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  const m = makeModel(parseSignature('333*'));
  let L = build(viewOf(m)), P = pose(L, viewOf(m));
  assert.equal(P.pieces.length, 1);
  assert.deepEqual(P.pieces[0].ends.map((e) => e.kind).sort(), ['mirror', 'spike', 'spike', 'spike']);
  const r = doCut(m, { f: 0 }, { c: 1 }), view = viewOf(m), phases = planCut(L, view, { x: 'f0', y: 'c1', id: r.id });
  L = retarget(phases[phases.length - 1].to, view); P = pose(L, view);
  assert.equal(P.pieces.length, 2);
  const withMirror = P.pieces.find((p) => p.ends.some((e) => e.kind === 'mirror'));
  assert.deepEqual(withMirror.ends.map((e) => e.kind).sort(), ['mirror', 'neck', 'spike']);
  const before = withMirror.ends.find((e) => e.kind === 'mirror').rimR;
  setLen(m, 1, 5);
  const P2 = pose(retarget(L, viewOf(m)), viewOf(m));
  assert.ok(P2.pieces.find((p) => p.ends.some((e) => e.kind === 'mirror')).ends.find((e) => e.kind === 'mirror').rimR > before, 'a longer mirror is a wider neck');
});

// ---------------------------------------------------------------------------------------------------------------
// crowns (his words: "mirror with corner points is a crown")
const CROWNS = [[[3, 3], 0, [[3]]], [[3, 3], 0, [[2, 3]]], [[2, 3], 0, [[], [3, 4, 5]]], [[], 1, [[2, 2]]], [[3, 3, 3], 0, [[4]]], [[2, 2], 0, [[2, 2, 2, 2]]]];
const crownName = ([orders, H, mirrors]) => 'o'.repeat(H) + orders.join('') + mirrors.map((c) => '*' + c.join('')).join('');

test('a crown hangs by its neck: behind it a collar of pants whose mirror images make up the rest; the plane is tiled once', () => {
  const R = rng(12);
  for (const sig of CROWNS) {
    const [orders, H, mirrors] = sig;
    for (let trial = 0; trial < 3; trial++) {
      const st = defaultState(orders, H, mirrors);
      if (trial) for (const c of Object.values(st.cuts)) { c.len = 1 + 3 * R(); if (c.mir === undefined && c.arc === undefined) c.tw = R() - 0.5; }
      reroot(st);
      assert.equal(checkState(st), null, crownName(sig));
      assert.equal(st.corners.length, mirrors.reduce((s, c) => s + c.length, 0));
      // the surface's own pieces: one, with the crown's neck among its ends; the collar is no piece to cut
      const P = pieces(st);
      assert.equal(P.list.filter((p) => !p.collar).length, 1);
      assert.equal(P.list.filter((p) => p.collar).length, mirrors.filter((c) => c.length).length);
      const geo = geometry(st), tiles = tilesWithin(geo, Math.cosh(4.4));
      for (let q = 0; q < 40; q++) {
        const r = 0.8 * Math.sqrt(R()), a = TAU * R(), x = fromDisc(r * Math.cos(a), r * Math.sin(a));
        let inside = 0, edge = false;
        for (const t of tiles) { const Hx = geo.hex[t.y]; if (Hx.flat) continue; const loc = apply(inv(t.M), x); let mm = -Infinity; for (const sd of Hx.sides) mm = Math.max(mm, mdot(loc, sd.n)); if (mm < -1e-7) inside++; else if (mm < 1e-7) edge = true; }
        if (!edge) assert.equal(inside, 1, `${crownName(sig)} trial ${trial}: a point lies in ${inside} tiles`);
      }
    }
  }
});

test('the pattern is reflected in the mirror of a crown: in every stretch of it, from corner to corner', () => {
  for (const text of ['33*23', '333*4', '23**345']) {
    const m = makeModel(parseSignature(text)), sc = scene(m, 5.6);
    assert.ok(sc.segs.length >= 2 && sc.corners.length >= 1, text + ': stretches of mirror and corners in view');
    let checked = 0;
    for (const [a, b] of sc.segs) {
      if (Math.min(a[2], b[2]) > Math.cosh(3.2) || dist(a, b) < 0.05) continue;
      // the line through a and b: its normal is their cross product for the form of the plane
      const n0 = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], -(a[0] * b[1] - a[1] * b[0])], l = Math.sqrt(Math.abs(n0[0] * n0[0] + n0[1] * n0[1] - n0[2] * n0[2])), n = n0.map((v) => v / l), Rf = reflect(n);
      assert.ok(Math.abs(mdot(n, a)) < 1e-7 && Math.abs(mdot(n, b)) < 1e-7);
      for (const c of sc.cones) {
        const q = apply(Rf, c.p);
        if (c.p[2] > Math.cosh(2.6) || q[2] > Math.cosh(4.8)) continue;
        assert.ok(sc.cones.some((d) => d.f === c.f && dist(d.p, q) < 1e-5), `${text}: a copy of cone point ${c.f} has no image in a stretch of the crown's mirror`);
        checked++;
      }
      if (checked > 40) break;
    }
    assert.ok(checked >= 1, text);
  }
});

test('a crown is a feature: it is cut round with anything else, its neck has a Length and a Twist and stays', () => {
  for (const sig of [[[3, 3, 3], 0, [[4]]], [[2, 3], 0, [[], [3, 4, 5]]], [[3], 1, [[2, 3]]]]) {
    const [orders, H, mirrors] = sig, st = reroot(defaultState(orders, H, mirrors)), ends = pieces(st).list.find((p) => !p.collar).ends;
    assert.ok(ends.length >= 4);
    for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) {
      const r = cut(st, ends[i], ends[j]);
      assert.equal(checkState(r.st), null);
      if (r.fresh) assert.ok(r.slip < 1e-6, `${crownName(sig)} ${keyOf(ends[i])} ${keyOf(ends[j])}: the pattern slips by ${r.slip}`);
      assert.equal(pieces(r.st).list.filter((p) => !p.collar).length, 2);
      assert.equal(pieces(r.st).list.filter((p) => p.collar).length, mirrors.filter((c) => c.length).length, 'the collar is as it was');
    }
  }
  const m = makeModel(parseSignature('333*4'));
  assert.deepEqual(featuresOf(m).map((x) => [x.key, x.name, x.kind]), [['f0', 'P3', 'cone'], ['f1', 'Q3', 'cone'], ['f2', 'R3', 'cone'], ['c1', '∗4', 'crown']]);
  assert.equal(piecesOf(m).length, 1, 'the collar is not listed among the pieces');
  const r = doCut(m, { f: 2 }, { c: 1 });
  assert.deepEqual(cutsOf(m).find((c) => c.id === r.id).sides.map((s) => s.join()).sort(), ['f0,f1', 'f2,c1']);
  setTw(m, 1, 0.2); setLen(m, 1, 3);
  assert.ok(Math.abs(cutsOf(m)[0].tw - 0.2) < 1e-12 && cutsOf(m)[0].crown === 0, 'a crown\'s neck takes a twist');
  assert.ok(join(m.st, 1).cuts[1].vis, 'and cannot be joined away');
  const back = decode(encode(m));
  assert.equal(encode(back), encode(m));
  assert.equal(sigText(back), '333*4');
  // on the figure: the crown is an end with its corners; the collar is no ball
  const viewOf = (mm) => ({ orders: mm.st.orders, pieces: piecesOf(mm), cuts: cutsOf(mm) }), P = pose(build(viewOf(m)), viewOf(m));
  assert.equal(P.pieces.length, 2);
  const e = P.pieces.flatMap((p) => p.ends).find((q) => q.kind === 'crown');
  assert.deepEqual(e.corners, [4]);
  // two crowns with the same corners are told apart by a number on the star, as two mirrors are
  assert.deepEqual(featuresOf(makeModel(parseSignature('22*2*2'))).map((x) => x.name), ['P2', 'Q2', '∗₁2', '∗₂2']);
  assert.deepEqual(featuresOf(makeModel(parseSignature('23*2*3'))).map((x) => x.name), ['P2', 'Q3', '∗2', '∗3']);
});

test('standing anew under a mirror image looks at a few tiles, not at thousands, and stands where the rule has it', () => {
  // The rule: of the tiles that hold the middle of the picture, the first that is no mirror image; or else the first.
  // Half of the plane of a surface with a mirror is mirror images, and inside one of them no other tile holds the
  // middle. Until Wed 2 Dec 2026 one was looked for all the same, through 4000 tiles (5 to 8 ms), each time the page
  // stood anew there: at every step of a drag where the tiles are long (22*3, 22*∞), and the drag lost frames.
  const R = rng(31), plain = (q) => (det(q.M) > 0) === (q.par === 0);
  for (const k of ['333*', 'o*', '33*23', '22*3', '22*∞', '33*2∞', '3333']) {
    const m = makeModel(parseSignature(k));
    let images = 0, most = 0;
    for (let trial = 0; trial < 120; trial++) {
      const st = cloneState(m.st), phi = TAU * R(), d = trial ? 4 * Math.sqrt(R()) : 0;
      st.view = mul(mul(mul(rot(phi), tx(d)), rot(-phi)), st.view);
      const geo = geometry(st), want = locate(geo, ORIGIN, null, 4000, plain) || locate(geo, ORIGIN);
      const add = TileSet.prototype.add;
      let looked = 0;
      TileSet.prototype.add = function (...a) { looked++; return add.apply(this, a); };
      try { reroot(st, geo); } finally { TileSet.prototype.add = add; }
      most = Math.max(most, looked);
      assert.equal(st.root, want.y, `${k} trial ${trial}: stands on another pair of pants`);
      const V = want.par === 0 ? want.M : mul(want.M, geo.hex[want.y].refl[2]);
      for (let i = 0; i < 9; i++) assert.ok(Math.abs(st.view[i] - V[i]) < 1e-9 * (1 + Math.abs(V[i])), `${k} trial ${trial}: another view`);
      if (det(st.view) < 0) images++;
    }
    if (process.env.SHOW) console.log(k, 'most tiles looked at', most, 'images', images);
    assert.ok(most < 400, `${k}: looked at ${most} tiles to stand anew`);
    if (k !== '3333') assert.ok(images >= 4, `${k}: ${images} of 120 trials stood under a mirror image`);
    else assert.equal(images, 0);
  }
});
