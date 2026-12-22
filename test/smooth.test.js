import test from 'node:test';
import assert from 'node:assert/strict';
import { subdivideH2, subdivideE2 } from '../src/smooth.js';
import { EUCLID_WALLPAPERS, EUCLID_FRIEZES } from '../src/euclid-rosette.js';
import { collarsEuclid } from '../src/euclid-collars.js';
import { setLengthFlat, setTwistFlat } from '../src/flat.js';
import { rims, collars, scene } from '../src/pattern.js';
import { decode, makeModel, parseSignature, featuresOf } from '../src/model.js';
import { apply, mul, rot, tx, ty, horo, dist } from '../src/hyp.js';

const USER_HASH = 'k=234567&p=01a.a2b.b3c.c45&c=3.53323_-0.258_1/4.73155_0_0/4.29601_0_0&v=2_0.8053653276_1.5139726466_0.832569138';

test('subdivideH2 keeps every point on the hyperboloid H^2 and preserves SO^+(2,1) isometry', () => {
  const m = decode(USER_HASH);
  const got = rims(m);
  const T = mul(mul(rot(0.73), tx(1.15)), mul(ty(-0.62), rot(-1.2)));

  for (const [key, r] of Object.entries(got)) {
    const poly = Object.assign(r.pts.slice(), { open: r.open, prev: r.prev, next: r.next, reach: r.reach, h: r.h });
    const subA = subdivideH2(poly);
    assert.ok(subA.sub, `${key}: should subdivide stretched rim`);
    assert.ok(subA.pts.length > poly.length, `${key}: subdivided count increases`);

    for (const q of subA.pts) {
      assert.ok(q[2] >= 1 - 1e-12, `${key}: z >= 1`);
      const err = Math.abs(q[2] * q[2] - q[0] * q[0] - q[1] * q[1] - 1);
      assert.ok(err < 1e-9, `${key}: hyperboloid error ${err}`);
    }

    const moved = Object.assign(poly.map((q) => apply(T, q)), {
      open: poly.open,
      prev: poly.prev ? apply(T, poly.prev) : undefined,
      next: poly.next ? apply(T, poly.next) : undefined,
      reach: poly.reach,
      h: poly.h,
    });
    const subB = subdivideH2(moved);
    assert.equal(subB.pts.length, subA.pts.length, `${key}: isometry preserves subdivision count`);
    let worst = 0;
    for (let i = 0; i < subA.pts.length; i++) {
      worst = Math.max(worst, dist(apply(T, subA.pts[i]), subB.pts[i]));
    }
    assert.ok(worst < 1e-9, `${key}: SO^+(2,1) isometry invariance (${worst})`);
  }
});

test('subdivideH2 makes the user 234567 state visually smooth (chord < 4px, turn < 7 deg at Rpx=170)', () => {
  const m = decode(USER_HASH);
  const got = rims(m);
  const sc = scene(m, 5.5);
  const F = featuresOf(m);
  const Rpx = 170;

  let worstChord = 0;
  let worstTurn = 0;
  for (const x of F) {
    const r = got[x.key];
    const sub = subdivideH2(Object.assign(r.pts.slice(), { open: r.open }));
    const copies = sc.cones.filter((c) => c.f === x.end.f);
    for (const c of copies) {
      const P = sub.pts.map((q) => {
        const p = apply(c.T, q);
        const k = Rpx / (1 + p[2]);
        return [k * p[0], -k * p[1]];
      });
      for (let i = 0; i < P.length; i++) {
        const a = P[(i + P.length - 1) % P.length];
        const b = P[i];
        const d = P[(i + 1) % P.length];
        const u1x = b[0] - a[0], u1y = b[1] - a[1];
        const u2x = d[0] - b[0], u2y = d[1] - b[1];
        const l1 = Math.hypot(u1x, u1y), l2 = Math.hypot(u2x, u2y);
        if (l2 > worstChord) worstChord = l2;
        if (l1 > 2 && l2 > 2) {
          const cos = Math.max(-1, Math.min(1, (u1x * u2x + u1y * u2y) / (l1 * l2)));
          const deg = (Math.acos(cos) * 180) / Math.PI;
          if (deg > worstTurn) worstTurn = deg;
        }
      }
    }
  }
  assert.ok(worstChord < 4.0, `max chord ${worstChord.toFixed(2)} px >= 4.0 px`);
  assert.ok(worstTurn < 7.0, `max turn ${worstTurn.toFixed(2)} deg >= 7.0 deg`);
});

test('subdivideH2 maintains tangent continuity across open periodic seams (oo33 handles and 23i cusp)', () => {
  const angleDeg = (a, b) => {
    const la = Math.hypot(a[0], a[1]), lb = Math.hypot(b[0], b[1]);
    const cos = Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1]) / (la * lb)));
    return (Math.acos(cos) * 180) / Math.PI;
  };
  const discPt = (p) => [p[0] / (1 + p[2]), p[1] / (1 + p[2])];

  // Handles (oo33): adjacent turn is translated by tx(len)
  const mHandles = makeModel(parseSignature('oo33'));
  const rHandles = rims(mHandles);
  for (const x of featuresOf(mHandles)) {
    if (x.kind !== 'port') continue;
    const r = rHandles[x.key];
    const len = mHandles.st.cuts[x.cut].len;
    const sub = subdivideH2(Object.assign(r.pts.slice(), { open: r.open, prev: r.prev, next: r.next }));
    const pts = sub.pts;
    const S = tx(len);
    const pPrev = discPt(apply(S, sub.pts.prev));
    const p0 = discPt(pts[pts.length - 1]);
    const p1 = discPt(apply(S, pts[1]));
    const pLeft = discPt(pts[pts.length - 2]);
    const tIn = [p0[0] - pLeft[0], p0[1] - pLeft[1]];
    const tOut = [p1[0] - p0[0], p1[1] - p0[1]];
    const tPrev = [p0[0] - pPrev[0], p0[1] - pPrev[1]];
    assert.ok(angleDeg(tIn, tPrev) < 0.25, `${x.name} seam C1 match ${angleDeg(tIn, tPrev).toFixed(3)} deg`);
    assert.ok(angleDeg(tIn, tOut) < 2.5, `${x.name} seam turn ${angleDeg(tIn, tOut).toFixed(3)} deg`);
    assert.ok(angleDeg(tPrev, tOut) < 2.5, `${x.name} ghost turn ${angleDeg(tPrev, tOut).toFixed(3)} deg`);
  }

  // Cusp (23i): in frame K on horocycle of length 1, adjacent turn is translated by horo(1)
  const mCusp = makeModel(parseSignature('23i'));
  const rCusp = rims(mCusp);
  for (const x of featuresOf(mCusp)) {
    if (!rCusp[x.key].cusp) continue;
    const r = rCusp[x.key];
    const sub = subdivideH2(Object.assign(r.pts.slice(), { open: r.open, prev: r.prev, next: r.next }));
    const pts = sub.pts;
    const S = horo(1);
    const pPrev = discPt(apply(S, sub.pts.prev));
    const p0 = discPt(pts[pts.length - 1]);
    const p1 = discPt(apply(S, pts[1]));
    const pLeft = discPt(pts[pts.length - 2]);
    const tIn = [p0[0] - pLeft[0], p0[1] - pLeft[1]];
    const tOut = [p1[0] - p0[0], p1[1] - p0[1]];
    const tPrev = [p0[0] - pPrev[0], p0[1] - pPrev[1]];
    assert.ok(angleDeg(tIn, tPrev) < 0.25, `${x.name} cusp seam C1 match ${angleDeg(tIn, tPrev).toFixed(3)} deg`);
    assert.ok(angleDeg(tIn, tOut) < 2.5, `${x.name} cusp seam turn ${angleDeg(tIn, tOut).toFixed(3)} deg`);
    assert.ok(angleDeg(tPrev, tOut) < 2.5, `${x.name} cusp ghost turn ${angleDeg(tPrev, tOut).toFixed(3)} deg`);
  }
});

test('subdivideE2 smooths 2222 Euclidean collars cleanly with finite z=1 points', () => {
  const m = makeModel(parseSignature('2222'));
  const cs = collars(m);
  for (let f = 0; f < cs.length; f++) {
    const poly = cs[f];
    const sub = subdivideE2(poly);
    assert.ok(sub.sub, `cone ${f}: should subdivide Euclidean collar`);
    assert.ok(sub.pts.length > poly.length);
    for (const q of sub.pts) {
      assert.equal(q.length, 3);
      assert.ok(Number.isFinite(q[0]) && Number.isFinite(q[1]));
      assert.equal(q[2], 1);
    }
  }
});

test('subdivideE2 adds no cusps or sharper turns across all Euclidean wallpapers, friezes, rosettes, and 2222', () => {
  const minTurnCos = (poly) => {
    const m = poly.length, open = !!poly.open;
    let worst = 1, info = null;
    for (let i = open ? 1 : 0; i < (open ? m - 1 : m); i++) {
      const a = poly[(i + m - 1) % m], b = poly[i], c = poly[(i + 1) % m];
      const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
      const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
      if (lu < 1e-12 || lv < 1e-12) continue;
      const cos = (ux * vx + uy * vy) / (lu * lv);
      if (cos < worst) { worst = cos; info = { i, lu, lv, cos }; }
    }
    return { worst, info };
  };
  const checkFloat32 = (poly, label) => {
    const m = poly.length, open = !!poly.open;
    for (let i = open ? 1 : 0; i < (open ? m - 1 : m); i++) {
      const a = poly[(i + m - 1) % m], b = poly[i], c = poly[(i + 1) % m];
      const ux64 = b[0] - a[0], uy64 = b[1] - a[1], vx64 = c[0] - b[0], vy64 = c[1] - b[1];
      const lu64 = Math.hypot(ux64, uy64), lv64 = Math.hypot(vx64, vy64);
      const ux = Math.fround(b[0]) - Math.fround(a[0]), uy = Math.fround(b[1]) - Math.fround(a[1]);
      const vx = Math.fround(c[0]) - Math.fround(b[0]), vy = Math.fround(c[1]) - Math.fround(b[1]);
      const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
      if (lu < 1e-6 || lv < 1e-6 || lu64 < 1e-12 || lv64 < 1e-12) continue;
      const cos64 = (ux64 * vx64 + uy64 * vy64) / (lu64 * lv64);
      const cos32 = (ux * vx + uy * vy) / (lu * lv);
      assert.ok(cos32 >= cos64 - 0.05, `${label} f32 vertex ${i} degraded: f64=${cos64.toFixed(4)} f32=${cos32.toFixed(4)} lu=${lu.toExponential(2)} lv=${lv.toExponential(2)}`);
    }
  };
  const varLen = new Set(['o', '**', '*x', 'xx', '22*', '22x', '*2222', '2*22']);
  for (const key of EUCLID_WALLPAPERS) {
    const dim = key === 'o' ? 2 : (varLen.has(key) ? 1 : 0);
    const lens = varLen.has(key) ? [0.5, 0.7, 1.0, 1.2, Math.SQRT2, 1.6, 2.0, 2.8, 3.5] : [2.0];
    const tws = key === 'o'
      ? [-0.5, -0.25, -0.05, -0.01, -0.005, -0.001, -0.0001, -1e-6, -1e-7, -1e-8, 0, 1e-8, 1e-7, 1e-6, 0.0001, 0.001, 0.005, 0.01, 0.05, 0.25, 0.499]
      : [0];
    for (const len of lens) {
      for (const tw of tws) {
        const cols = collarsEuclid({ key, len, tw, dim });
        for (let f = 0; f < cols.length; f++) {
          const raw = cols[f];
          if (!raw || raw.length < 3) continue;
          const label = `${key} len=${len.toFixed(3)} tw=${tw} f=${f}`;
          checkFloat32(raw, label);
          const sub = subdivideE2(raw).pts;
          const r = minTurnCos(raw), s = minTurnCos(sub);
          assert.ok(s.worst >= r.worst - 1e-3, `${label}: subdivideE2 sharpened turn from cos=${r.worst.toFixed(4)} to ${s.worst.toFixed(4)} (${JSON.stringify(s.info)})`);
          assert.ok(s.worst > 0.85, `${label}: subdivideE2 turn too sharp cos=${s.worst.toFixed(4)} (${JSON.stringify(s.info)})`);
        }
      }
    }
  }
  for (const key of [...EUCLID_FRIEZES, '.', '2.', '3.', '4.', '*3.']) {
    const cols = collarsEuclid({ key, len: key.endsWith('.') ? 6.4 : 2, tw: 0, dim: 0 });
    for (let f = 0; f < cols.length; f++) {
      const raw = cols[f];
      if (!raw || raw.length < 3) continue;
      const r = minTurnCos(raw), s = minTurnCos(subdivideE2(raw).pts);
      assert.ok(s.worst >= r.worst - 1e-3, `${key} f=${f}: cos ${r.worst.toFixed(4)} -> ${s.worst.toFixed(4)}`);
    }
  }
  for (const len of [0.5, 0.7, 1.0, Math.SQRT2, 2.0, 2.8, 3.5]) {
    for (const tw of [-0.5, -0.01, -0.001, 0, 0.001, 0.01, 0.499]) {
      const m = makeModel(parseSignature('2222'));
      m.st = setLengthFlat(m.st, len);
      m.st = setTwistFlat(m.st, tw);
      const cols = collars(m);
      for (let f = 0; f < cols.length; f++) {
        const raw = cols[f];
        if (!raw || raw.length < 3) continue;
        const r = minTurnCos(raw), s = minTurnCos(subdivideE2(raw).pts);
        assert.ok(s.worst >= r.worst - 1e-3 && s.worst > 0.85, `2222 len=${len} tw=${tw} f=${f}: cos ${r.worst.toFixed(4)} -> ${s.worst.toFixed(4)}`);
      }
    }
  }
  // Exact regression for o at e=1.41421_-0.001: smooth corners with no double-knot facets or spikes.
  const oSub = subdivideE2(collarsEuclid({ key: 'o', len: 1.41421, tw: -0.001, dim: 2 })[0]).pts;
  assert.ok(minTurnCos(oSub).worst > Math.cos((6 * Math.PI) / 180), `o -0.001 corner turn too sharp: cos=${minTurnCos(oSub).worst.toFixed(4)}`);
  // Exact regression for degenerate duplicate adjacent control points (no NaN).
  const dup = subdivideE2([[0, 0, 1], [0, 0, 1], [1, 0, 1], [1, 1, 1]]);
  for (const q of dup.pts) assert.ok(Number.isFinite(q[0]) && Number.isFinite(q[1]) && q[2] === 1);
});
