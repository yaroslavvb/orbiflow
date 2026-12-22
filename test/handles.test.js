// handles.test.js — surfaces with handles (his ask, Sun 29 Nov 2026: "Extend this visualizer to support handles (o)").
// A handle is open at its waist from the start; its two ends, o- and o+, are features like the cone points.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, inv, mdot, fromDisc, dist, mul, TAU } from '../src/hyp.js';
import { defaultState, geometry, checkState, pieces, cloneState, reroot, keyOf, partKeys, isWaist, WAIST0 } from '../src/tree.js';
import { tilesWithin } from '../src/tile-walk.js';
import { cut, canCut, join, landmarks } from '../src/carve.js';
import { makeModel, parseSignature, featuresOf, cutsOf, piecesOf, doCut, setLen, setTw, encode, decode, sigText } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { framesOf, retie, sizesFor, polysFor } from '../src/commas.js';
import { build, retarget, mix } from '../src/figure-layout.js';
import { planCut } from '../src/figure-cut.js';
import { pose } from '../src/figure.js';
import { rng } from './support.js';

const SURF = [[[3, 3], 1], [[], 2], [[3], 1], [[2, 2, 2], 1], [[], 3], [[2, 3, 4], 2], [[2, 2], 1], [[2, 2, 2, 2], 1], [[3], 2]];
const nameOf = ([orders, H]) => 'o'.repeat(H) + orders.join('');
const pick = (R, a) => a[Math.floor(R() * a.length)];
/** Random lengths and twists round the shape a surface opens with. */
function shake(st, R, spread = 0.5) { for (const c of Object.values(st.cuts)) { c.len = Math.max(1, c.len * (1 + spread * (R() - 0.5))); c.tw = spread * (R() - 0.5); } return st; }

test('a surface with handles opens as a sphere with holes: each waist a cut that is there, its two ends features', () => {
  for (const [orders, H] of SURF) {
    const st = defaultState(orders, H);
    assert.equal(checkState(st), null, nameOf([orders, H]));
    assert.equal(st.pants.length, orders.length + 2 * H - 2);
    assert.equal(Object.values(st.cuts).filter((c) => c.o !== undefined).length, H);
    for (let k = 1; k <= H; k++) { assert.ok(isWaist(st, k)); assert.equal(st.cuts[k].len, WAIST0); assert.ok(st.cuts[k].vis); }
    // one piece, with every cone point and both ends of every handle on it
    const P = pieces(st);
    assert.equal(P.list.length, 1);
    assert.equal(P.list[0].ends.length, orders.length + 2 * H);
    assert.equal(new Set(P.list[0].ends.map(keyOf)).size, orders.length + 2 * H, 'the two ends of a waist are told apart');
  }
});

test('with handles too the hexagons tile: every point of the plane lies in exactly one', () => {
  const R = rng(21);
  for (const [orders, H] of SURF) {
    for (let trial = 0; trial < 4; trial++) {
      const st = trial === 0 ? defaultState(orders, H) : shake(defaultState(orders, H), R, 1);
      const geo = geometry(st), tiles = tilesWithin(geo, Math.cosh(4.8));
      for (let q = 0; q < 40; q++) {
        const r = 0.82 * Math.sqrt(R()), a = TAU * R(), x = fromDisc(r * Math.cos(a), r * Math.sin(a));
        let inside = 0, edge = false;
        for (const t of tiles) {
          const Hx = geo.hex[t.y];
          if (Hx.flat) continue;
          const loc = apply(inv(t.M), x);
          let m = -Infinity;
          for (const s of Hx.sides) m = Math.max(m, mdot(loc, s.n));
          if (m < -1e-7) inside++; else if (m < 1e-7) edge = true;
        }
        if (!edge) assert.equal(inside, 1, `${nameOf([orders, H])} trial ${trial}: a point lies in ${inside} tiles`);
      }
    }
  }
});

test('at the shape it opens with, any two features of a handle surface can be cut, and no cut moves the pattern', () => {
  let made = 0;
  for (const [orders, H] of [[[3, 3], 1], [[], 2], [[2, 2, 2], 1], [[2, 2, 2, 2], 1], [[3, 3, 3], 1], [[], 3]]) {
    const st = reroot(defaultState(orders, H)), ends = pieces(st).list[0].ends;
    for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) {
      const r = cut(st, ends[i], ends[j]);
      assert.equal(checkState(r.st), null);
      if (r.fresh) assert.ok(r.slip < 1e-6, `${nameOf([orders, H])} ${keyOf(ends[i])} ${keyOf(ends[j])}: the pattern slips by ${r.slip}`);
      assert.equal(pieces(r.st).list.length, 2);
      // the cut parts the features as chosen: the two on one side (or, of four, the other two)
      const sides = partKeys(r.st, r.id), mine = [keyOf(ends[i]), keyOf(ends[j])].sort().join();
      assert.ok(sides.some((s) => s.slice().sort().join() === mine) || ends.length === 4, `${sides}`);
      made++;
    }
  }
  assert.ok(made > 60, String(made));
});

test('the cut round both ends of a handle is the hidden one the surface opens with: it is only shown', () => {
  const st = reroot(defaultState([3, 3], 1)), r = cut(st, { c: 1, s: 0 }, { c: 1, s: 1 });
  assert.equal(r.fresh, false);
  assert.deepEqual(pieces(r.st).list.map((p) => p.ends.map(keyOf).sort().join()).sort(), ['c1+,c1-,c2', 'c2,f0,f1']);
  // the handle's waist stays: it cannot be joined away
  assert.ok(join(r.st, 1).cuts[1].vis);
  assert.equal(join(r.st, r.id).cuts[r.id].vis, 0);
  assert.equal(canCut(st, { c: 1 }, { f: 0 }).ok, false, 'a waist is chosen by one of its ends');
});

test('cut after cut on handle surfaces: every cut made leaves the pattern where it was, down to pairs of pants', () => {
  const R = rng(33);
  let made = 0, refused = 0, done = 0, runs = 0;
  for (const [orders, H] of [[[3, 3], 1], [[], 2], [[2, 2, 2], 1], [[2, 2, 2, 2], 1], [[3], 2]]) {
    for (let trial = 0; trial < 5; trial++) {
      let st = reroot(trial === 0 ? defaultState(orders, H) : shake(defaultState(orders, H), R, 0.4));
      runs++;
      for (let step = 0; step < 24; step++) {
        const P = pieces(st), big = P.list.filter((p) => p.ends.length >= 4);
        if (!big.length) { done++; break; }
        const piece = pick(R, big), x = pick(R, piece.ends);
        let y = pick(R, piece.ends);
        while (keyOf(y) === keyOf(x)) y = pick(R, piece.ends);
        const before = landmarks(st, geometry(st), 2.6);
        let r;
        try { r = cut(st, x, y); } catch (e) { refused++; assert.match(e.message, /too far apart|cannot be made exactly|too stretched/, e.message); continue; }
        assert.equal(checkState(r.st), null);
        assert.equal(pieces(r.st).list.length, P.list.length + 1);
        // every point that no cut moves is where it was (a looser measure than the cut's own, taken afresh)
        const after = landmarks(r.st, geometry(r.st), 3.2);
        for (const o of before.slice(0, 10)) { let d = Infinity; for (const q of after) if (q.tag === o.tag) d = Math.min(d, dist(o.p, q.p)); assert.ok(d < 2e-4, `${nameOf([orders, H])} trial ${trial} step ${step}: ${o.tag} moved by ${d}`); }
        st = r.st; made++;
      }
      // whatever was cut, the waists are all still there
      assert.equal(Object.values(st.cuts).filter((c) => c.o !== undefined && c.vis).length, H);
    }
  }
  assert.ok(made > 30 && done >= runs - 6, `made ${made}, refused ${refused}, ${done} of ${runs} runs cut down to pairs of pants`);
});

test('the model: features in the order of their colours, sides of a cut by feature, the address brings the shape back', () => {
  const m = makeModel(parseSignature('o33'));
  assert.equal(sigText(m), 'o33');
  assert.deepEqual(featuresOf(m).map((x) => [x.key, x.name, x.kind]), [['f0', 'P3', 'cone'], ['f1', 'Q3', 'cone'], ['c1-', 'o⁻', 'port'], ['c1+', 'o⁺', 'port']]);
  assert.deepEqual(featuresOf(makeModel(parseSignature('oo'))).map((x) => x.name), ['o₁⁻', 'o₁⁺', 'o₂⁻', 'o₂⁺']);
  assert.deepEqual(cutsOf(m).map((c) => [c.id, c.o, c.sides]), [[1, 0, [['c1-'], ['c1+']]]]);
  const r = doCut(m, { c: 1, s: 0 }, { f: 0 });
  setTw(m, 1, 0.21); setLen(m, r.id, 4.4);
  const c = cutsOf(m).find((q) => q.id === r.id);
  assert.deepEqual(c.sides.map((s) => s.join()).sort(), ['f0,c1-', 'f1,c1+']);
  const back = decode(encode(m));
  assert.equal(encode(back), encode(m));
  assert.deepEqual(cutsOf(back).map((q) => [Math.round(q.len * 1e4), Math.round(q.tw * 1e4), q.o, q.sides.map((s) => s.join())]), cutsOf(m).map((q) => [Math.round(q.len * 1e4), Math.round(q.tw * 1e4), q.o, q.sides.map((s) => s.join())]));
  // (the address numbers the cuts afresh: a handle's waist keeps its number, the other cuts need not)
  const shape = (mm) => piecesOf(mm).map((p) => p.ends.map((e) => (e.f !== undefined || e.s !== undefined ? keyOf(e) : 'cut')).sort().join()).sort();
  assert.deepEqual(shape(back), shape(m));
});

test('an end of a handle is printed as a comma that rides on its waist, and a cut that re-cuts the piece leaves it where it was', () => {
  const R = rng(8);
  for (const sig of ['o33', 'oo', 'o2222']) {
    const m = makeModel(parseSignature(sig)), n = featuresOf(m).length;
    let theta = new Array(n).fill(0).map(() => R() - 0.5);
    // where every comma of every end of a handle is (the middle of its outline), near the centre
    const marks = (model, th) => { const fr = framesOf(model, th), out = []; for (const r of scene(model, 3.4).rows) { const x = featuresOf(model).find((q) => q.key === keyOf(r)), q = mul(r.F, fr[x.i]); if (q[8] < Math.cosh(2.6)) out.push({ key: x.key, p: [q[2], q[5], q[8]] }); } return out; };
    for (let step = 0; step < 3; step++) {
      const big = piecesOf(m).filter((p) => p.ends.length >= 4);
      if (!big.length) break;
      const piece = pick(R, big), x = pick(R, piece.ends);
      let y = pick(R, piece.ends);
      while (keyOf(y) === keyOf(x)) y = pick(R, piece.ends);
      const before = { kind: m.kind, st: m.st, geo: m.geo }, was = marks(m, theta);
      assert.ok(was.length >= 2, sig + ': commas of handle ends near the centre');
      try { doCut(m, x, y); } catch { continue; }
      theta = retie(before, m, theta);
      const now = marks(m, theta);
      for (const o of was) { let d = Infinity; for (const q of now) if (q.key === o.key) d = Math.min(d, dist(o.p, q.p)); assert.ok(d < 1e-5, `${sig} step ${step}: the comma of ${o.key} moved by ${d}`); }
    }
    // sizes and outlines: one comma for an end of a handle
    const sizes = sizesFor(makeModel(parseSignature(sig))), polys = polysFor(m, sizes);
    for (const x of featuresOf(m)) assert.equal(polys[x.i].length, x.kind === 'cone' ? x.order : 1);
  }
});

test('the figure: a handle is a tube from port to port, whichever pieces its two ends come to stand on', () => {
  const viewOf = (m) => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  for (const [sig, x, y, across] of [['o33', { c: 1, s: 0 }, { c: 1, s: 1 }, false], ['o33', { c: 1, s: 0 }, { f: 0 }, true], ['oo', { c: 1, s: 1 }, { c: 2, s: 0 }, true], ['o2222', { c: 1, s: 0 }, { f: 3 }, true]]) {
    const m = makeModel(parseSignature(sig)), H = m.st.H;
    let L = build(viewOf(m)), P = pose(L, viewOf(m));
    assert.equal(P.pieces.length, 1);
    assert.equal(P.tubes.length, H);
    assert.equal(P.pieces[0].ends.filter((e) => e.kind === 'port').length, 2 * H);
    for (const t of P.tubes) { assert.equal(t.path.length, 49); assert.ok(dist3(t.path[0], t.a.rimC) < 1e-9 && dist3(t.path[48], t.b.rimC) < 1e-9, 'the tube runs from rim to rim'); }
    const r = doCut(m, x, y), view = viewOf(m), phases = planCut(L, view, { x: keyOf(x), y: keyOf(y), id: r.id });
    for (const ph of phases) for (const t of [0, 0.5, 1]) { const Q = pose(mix(ph.from, ph.to, t), view); assert.equal(Q.tubes.length, H); for (const tb of Q.tubes) for (const q of tb.path) assert.ok(Number.isFinite(q[0] + q[1] + q[2])); }
    L = retarget(phases[phases.length - 1].to, view); P = pose(L, view);
    assert.equal(P.pieces.length, 2);
    const t1 = P.tubes.find((t) => t.c === 1);
    assert.equal(t1.a.piece !== t1.b.piece, across, `${sig}: the two ends of the handle on ${across ? 'different pieces' : 'one piece'}`);
    // a Twist of the waist turns nothing; a Length widens the tube
    const w0 = t1.rho;
    setLen(m, 1, 4); setTw(m, 1, 0.3);
    const P2 = pose(retarget(L, viewOf(m)), viewOf(m)), t2 = P2.tubes.find((t) => t.c === 1);
    assert.ok(t2.rho > w0 && Math.abs(t2.tw - 0.3) < 1e-12);
    for (const p of P.pieces) { const q = P2.byId[p.id]; assert.ok(dist3(p.c, q.c) < 0.3, 'no piece is thrown about'); }
  }
});
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
