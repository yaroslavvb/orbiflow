import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, doCut, setTw, setLen, piecesOf, cutsOf } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { commaPolys, sizesFor, framesOf, retie, fixedEuclidFigures, commasEuclid } from '../src/commas.js';
import { defaultEuclid } from '../src/euclidean.js';
import { EUCLID_WALLPAPERS, EUCLID_FRIEZES } from '../src/euclid-rosette.js';
import { traceS2Fill } from '../src/euclid-draw.js';
import { apply, mul, dist } from '../src/hyp.js';
import { rng } from './support.js';

test('fixed figures follow the cell under Play, changing with its dimensions or the print', () => {
  for (const sig of [...EUCLID_WALLPAPERS, ...EUCLID_FRIEZES, '5.', '*5.']) {
    const st = defaultEuclid(sig);
    const a = fixedEuclidFigures(st);
    st.view[2] += 1.6;
    assert.equal(fixedEuclidFigures(st), a, sig);
    assert.deepEqual(a, commasEuclid(st), sig);
    const b = fixedEuclidFigures(st, 'pinwheels');
    assert.notEqual(a, b, sig);
    assert.deepEqual(b, commasEuclid(st, 'pinwheels'), sig);
    for (const param of ['len', 'tw']) {
      const prev = fixedEuclidFigures(st, 'pinwheels');
      st[param] = (st[param] || 0) + 0.08;
      const changed = fixedEuclidFigures(st, 'pinwheels');
      assert.notEqual(prev, changed, sig + param);
      assert.deepEqual(changed, commasEuclid(st, 'pinwheels'), sig + param);
    }
  }
});

/** One marked point of every comma within reach of the centre (the first corner of each comma's outline), by cone point. */
function commaPoints(m, theta, size, R = 3) {
  const sc = scene(m, R + 1.2), C = framesOf(m, theta), out = m.st.orders.map(() => []);
  for (const c of sc.cones) {
    const polys = commaPolys(m.st.orders[c.f], size[c.f], m.kind), M = mul(c.T, C[c.f]);
    for (const poly of polys) { const p = apply(M, poly[0]); if (m.kind === 'H' ? p[2] < Math.cosh(R) : Math.hypot(p[0], p[1]) < R) out[c.f].push(p); }
  }
  return out;
}
const far = (kind, p, q) => (kind === 'H' ? dist(p, q) : Math.hypot(p[0] - q[0], p[1] - q[1]));
function same(kind, A, B, Rin, tol) {
  for (const [X, Y] of [[A, B], [B, A]]) for (let f = 0; f < X.length; f++) for (const p of X[f]) {
    if (kind === 'H' ? p[2] > Math.cosh(Rin) : Math.hypot(p[0], p[1]) > Rin) continue;
    let best = Infinity;
    for (const q of Y[f]) best = Math.min(best, far(kind, p, q));
    if (best > tol) return `cone point ${f}: a comma moved by ${best.toExponential(2)}`;
  }
  return null;
}

test('a cone point of order p carries p commas, each a closed outline that keeps clear of the point', () => {
  for (const p of [2, 3, 5, 9]) for (const kind of ['H', 'E']) {
    const polys = commaPolys(p, 0.5, kind);
    assert.equal(polys.length, p);
    for (const poly of polys) { assert.ok(poly.length > 20); for (const q of poly) { const r = kind === 'H' ? Math.asinh(Math.hypot(q[0], q[1])) : Math.hypot(q[0], q[1]); assert.ok(r > 0.05 && r < 0.5, 'within the comma\'s size: ' + r); } }
  }
});

test('a Cut does not move a comma; a Twist and a Length carry the commas with their cone points', () => {
  const R = rng(23);
  for (const sig of [[3, 3, 3, 3], [2, 2, 2, 3], [2, 3, 4, 5], [2, 2, 2, 2, 2, 2], [2, 3, 4, 5, 6], [2, 2, 2, 2]]) {
    const m = makeModel(sig), size = sizesFor(m);
    let theta = sig.map(() => 0);
    assert.ok(size.every((s) => s >= 0.16 && s <= 0.9));
    for (let step = 0; step < 5; step++) {
      const big = piecesOf(m).filter((p) => p.ends.length >= 4);
      if (!big.length) break;
      const piece = big[Math.floor(R() * big.length)], x = piece.ends[Math.floor(R() * piece.ends.length)];
      let y = piece.ends[Math.floor(R() * piece.ends.length)];
      while (y === x) y = piece.ends[Math.floor(R() * piece.ends.length)];
      const before = { kind: m.kind, st: m.st, geo: m.geo }, A = commaPoints(m, theta, size);
      const r = doCut(m, x, y);
      theta = retie(before, m, theta);
      assert.equal(same(m.kind, A, commaPoints(m, theta, size), 2.6, 1e-5), null, `${sig.join('')} step ${step}`);
      // moving the new cut: every comma keeps its distance from its own cone point (it is carried, not reshaped)
      setTw(m, r.id, 0.3 * (R() - 0.5)); setLen(m, r.id, cutsOf(m).find((c) => c.id === r.id).len * (0.9 + 0.2 * R()));
      const sc = scene(m, 2.5), C = framesOf(m, theta);
      for (const c of sc.cones.slice(0, 30)) { const p = apply(mul(c.T, C[c.f]), commaPolys(sig[c.f], size[c.f], m.kind)[0][0]); const d = far(m.kind, p, c.p), want = far(m.kind, commaPolys(sig[c.f], size[c.f], m.kind)[0][0], m.kind === 'H' ? [0, 0, 1] : [0, 0, 1]); assert.ok(Math.abs(d - want) < 1e-7); }
    }
  }
});

test('traceS2Fill decomposes multi-crossing limb polygons into disjoint subpaths without spanning full-disc chords and preserves single-crossing da > pi caps', () => {
  const makeRecPath = () => {
    const subs = [];
    let cur = null;
    return {
      subs,
      moveTo(x, y) { cur = [[x, y]]; subs.push(cur); },
      lineTo(x, y) { if (cur) cur.push([x, y]); },
      closePath() {},
    };
  };
  const G = { cx: 200, cy: 200, Rpx: 100, W: 400, H: 400 };

  // 1. Multi-crossing concave CCW crescent on S^2 poking two lobes into front hemisphere
  // (Lobe 1 enters ~27 deg, exits ~16 deg; Lobe 2 enters ~55 deg, exits ~46 deg).
  const ptAt = (aDeg, r, z) => {
    const a = (aDeg * Math.PI) / 180;
    return [r * Math.cos(a), r * Math.sin(a), z];
  };
  const twoRuns = [
    ptAt(28, 1.05, -0.2),
    ptAt(27, 0.96, 0.15),
    ptAt(22, 0.78, 0.45),
    ptAt(16, 0.96, 0.15),
    ptAt(15, 1.05, -0.2),
    ptAt(35, 1.15, -0.3),
    ptAt(56, 1.15, -0.2),
    ptAt(55, 0.96, 0.15),
    ptAt(50, 0.78, 0.45),
    ptAt(46, 0.96, 0.15),
    ptAt(45, 1.05, -0.2),
  ];
  const p1 = makeRecPath();
  const s1 = { maxSpanFrac: 0 };
  assert.equal(traceS2Fill(p1, twoRuns, G, s1), true);
  assert.equal(p1.subs.length, 2, 'multi-crossing polygon emits two separate disjoint subpaths');
  for (const sub of p1.subs) {
    const xs = sub.map(([x]) => x);
    assert.ok(Math.max(...xs) - Math.min(...xs) < 60, `each subpath stays localized without full-disc chord (span=${Math.max(...xs) - Math.min(...xs)})`);
  }

  // 2. Single-crossing large cap where CCW boundary arc exceeds pi
  const bigCap = [
    [0.8, 0.5, 0.3], [-0.8, 0.5, 0.3], [0, 0.9, 0.4], [-0.95, -0.2, 0.1],
    [0, -0.5, -0.8], [0.95, -0.2, 0.1],
  ];
  const p2 = makeRecPath();
  const s2 = { maxSpanFrac: 0 };
  assert.equal(traceS2Fill(p2, bigCap, G, s2), true);
  assert.equal(p2.subs.length, 1);
  assert.ok(p2.subs[0].length > 10, `single-crossing large cap preserves da > pi limb arc (pts=${p2.subs[0].length})`);
});
