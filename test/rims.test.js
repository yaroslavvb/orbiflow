import test from 'node:test';
import assert from 'node:assert/strict';
import { rims, scene } from '../src/pattern.js';
import { makeModel, parseSignature, featuresOf, piecesOf, doCut } from '../src/model.js';
import { apply, mul, dist, mdot, tx } from '../src/hyp.js';

// His note from the page's board, Mon 30 Nov 2026, on oo2 with the chainmail ticked: "I only have a single color of
// the chainmail, and I have the commas also. For the chainmail, I don't need the commas." The chainmail had a collar
// for cone points only. Now every feature has its rim: an end of a handle one that runs beside its waist.

/** A rim as points of the picture: laid at the copy of its feature nearest the middle. */
function laid(m, key, rim, sc) {
  const near = (list, ok) => { let b = null; for (const r of list) if (ok(r) && (!b || r.p[2] < b.p[2])) b = r; return b; };
  let T = null;
  if (key[0] === 'f') T = near(sc.cones, (c) => 'f' + c.f === key).T;
  else if (/[-+]$/.test(key)) T = near(sc.rows, (r) => 'c' + r.c + (r.s ? '+' : '-') === key).F;
  else T = near(sc.edges, (r) => 'c' + r.c === key && r.F[0] * (r.F[4] * r.F[8] - r.F[5] * r.F[7]) - r.F[1] * (r.F[3] * r.F[8] - r.F[5] * r.F[6]) + r.F[2] * (r.F[3] * r.F[7] - r.F[4] * r.F[6]) > 0).F;
  const out = rim.pts.map((q) => apply(T, q));
  out.at = [T[2], T[5], T[8]];                                             // (a point of the feature itself: the cone point, or a point of the line)
  return out;
}
/** How far the point x is from a polyline (closed or open) of the picture, roughly: to its nearest corner or the middle of a side. */
const off = (x, line) => { let d = Infinity; for (let i = 0; i < line.length; i++) { d = Math.min(d, dist(x, line[i])); const b = line[(i + 1) % line.length], mid = [line[i][0] + b[0], line[i][1] + b[1], line[i][2] + b[2]], l = Math.sqrt(mid[2] * mid[2] - mid[0] * mid[0] - mid[1] * mid[1]); d = Math.min(d, dist(x, [mid[0] / l, mid[1] / l, mid[2] / l])); } return d; };

test('the chainmail has a rim for every feature: closed round a cone point, a turn long beside a waist, a mirror or a neck', () => {
  for (const text of ['oo2', 'o33', 'oo', 'o2222', '333*', 'o*', '33*23']) {
    const m = makeModel(parseSignature(text)), got = rims(m), F = featuresOf(m);
    for (const x of F) {
      const r = got[x.key];
      assert.ok(r && r.pts.length >= 20, `${text}: ${x.name} has a rim`);
      assert.equal(r.open, x.kind !== 'cone', `${text}: ${x.name}`);
      assert.ok(r.pts.every((q) => q.every(Number.isFinite) && Math.abs(q[0] * q[0] + q[1] * q[1] - q[2] * q[2] + 1) < 1e-6 * q[2] * q[2]), `${text}: ${x.name}: points of the plane`);
      if (x.kind === 'cone') continue;
      // one turn: the last point is the first, a waist's length on; and all of it on the feature's own side, off the line
      const len = m.st.cuts[x.cut].len, a = r.pts[0], b = r.pts[r.pts.length - 1], ra = Math.asinh(a[1]), rb = Math.asinh(b[1]);
      assert.ok(Math.abs(ra - rb) < 1e-9 && dist(apply(tx(len), a), b) < 1e-9, `${text}: ${x.name}: a turn of ${len}`);
      assert.ok(r.pts.every((q) => q[1] > 0.05), `${text}: ${x.name}: beside its line, on its own side`);
    }
  }
});

test('a rim is the border of what is nearer to its feature than to any other, pushed out a little: nine tenths of the way to it nothing else is nearer', () => {
  for (const text of ['oo2', 'o33', '333*']) {
    const m = makeModel(parseSignature(text)), got = rims(m, {}, 1), sc = scene(m, 7.2), F = featuresOf(m);
    const lines = sc.lines.filter((l) => {
      if (l.loop) return false; // A handle's translation axis has no cut or Voronoi cell.
      const cut = m.st.cuts[l.c];
      return cut.o !== undefined || cut.mir !== undefined || cut.crown !== undefined;
    });
    for (const x of F) {
      const line = laid(m, x.key, got[x.key], sc);
      // the feature's own place: the copy the rim was laid at
      let own;
      if (x.kind === 'cone') { let b = null; for (const c of sc.cones) if (c.f === x.end.f && (!b || c.p[2] < b.p[2])) b = c; own = (y) => dist(y, b.p); } else { const b = lines.find((l) => String(l.c) === String(x.cut) && Math.abs(mdot(line.at, l.n)) < 1e-6 * line.at[2]); assert.ok(b, text + ': ' + x.name + ': its line'); own = (y) => Math.abs(Math.asinh(mdot(y, b.n))); }
      let tested = 0;
      for (let i = 0; i < line.length; i += 3) {
        const y = line[i], d0 = own(y);
        if (!(d0 > 0.2)) continue;
        // everything else there is at least as far as the feature itself (to the smoothing of the rim's corners)
        let other = Infinity;
        for (const c of sc.cones) { const d = dist(c.p, y); if (x.kind === 'cone' && Math.abs(d - d0) < 1e-9) continue; other = Math.min(other, d); }
        for (const l of lines) { const d = Math.abs(Math.asinh(mdot(y, l.n))); if (x.kind !== 'cone' && Math.abs(d - d0) < 1e-9) continue; other = Math.min(other, d); }
        assert.ok(other > 0.8 * d0, `${text}: ${x.name}: at its rim (${d0.toFixed(2)} off) the next feature is ${other.toFixed(2)} off`);
        tested++;
      }
      assert.ok(tested >= 5, `${text}: ${x.name}`);
    }
  }
});

test('a Cut does not move the chainmail: every rim is the same curve after it', () => {
  for (const text of ['oo2', 'o2222', '333*4']) {
    const m = makeModel(parseSignature(text)), before = rims(m), sc0 = scene(m, 7.2), F = featuresOf(m);
    const lines0 = Object.fromEntries(F.map((x) => [x.key, laid(m, x.key, before[x.key], sc0)]));
    const open = piecesOf(m).find((p) => p.ends.length >= 4);
    doCut(m, open.ends[0], open.ends[1]);
    const after = rims(m), sc1 = scene(m, 7.2);
    for (const x of F) {
      const now = laid(m, x.key, after[x.key], sc1), was = lines0[x.key];
      let worst = 0;
      // (an end's rim is counted from another point of its waist after the cut: the same curve, other corners; laid a turn on or back it is the same)
      for (let i = 0; i < now.length; i += 2) { let d = off(now[i], was); if (x.kind !== 'cone' && d > 0.1) continue; worst = Math.max(worst, d); }
      assert.ok(worst < 0.06, `${text}: ${x.name}: its rim moved by ${worst.toFixed(3)}`);
    }
  }
});
