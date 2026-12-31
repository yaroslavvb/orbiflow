// along-way.js — does Play go along a way of its list? For the tests of what the list lights (test/play-hand-way.test.js). It is told by the surface's group, as Time + Color has it (src/tc-kernel.js), and by the points of the picture, and not by what Play says of itself (src/play-told.js, isAlong).
//
//   goesAlong(rig, id)      a rig of play-rig.js: true or false; null: the group names no motion for that way, so nobody can say
import { baseFluidDomain, domainShapeKey, picToDomMatrix } from '../../src/fluid-domain.js';
import { apply, dist, leftOf, mul } from '../../src/hyp.js';
import { frameOfLine } from '../../src/play-line.js';
import { parseWayDir } from '../../src/play-path.js';
import { walkOf } from '../../src/tc-copies.js';
import { apply3, describeIso, invIso } from '../../src/tc-group.js';
import { tcGroup, tcLocate } from '../../src/tc-kernel.js';
import { pointsOf } from './play-rig.js';

/** Three quarters of a degree and a hair: the page's own word for "that way" (src/play-carry.js, pathNow). */
const NEAR = Math.sin((0.76 * Math.PI) / 180);
const beside = (F, s, h) => apply(F, [Math.sinh(s) * Math.cosh(h), Math.sinh(h), Math.cosh(s) * Math.cosh(h)]);
/** The line of the frame F as it lies in the surface's own piece, by the place that is so far along it and so far beside: its normal there. */
const inPiece = (grp, F, s, h) => apply(invIso('H', tcLocate(walkOf(grp), beside(F, s, h)).g), leftOf(F));
const same = (u, v) => [1, -1].some((k) => Math.hypot(...u.map((x, i) => x - k * v[i])) < 2e-3 * (1 + Math.abs(u[2])));
/** Does the surface glide along the line of F by half of `len`? Then what lies beside it here is what lies across from it there. */
function isGlided(grp, F, len) {
  const set = walkOf(grp), home = (s, h) => { const p = beside(F, s, h); return apply(invIso('H', tcLocate(set, p).g), p); };
  return len > 0 && [0.03, 0.31, 0.57].every((s) => dist(home(s, 0.17), home(s + len / 2, -0.17)) < 1e-3);
}
/** Two closed lines, by their frames, the first `len` long: is the one a copy of the other? Then they have a piece in common wherever the second goes, somewhere on the first's way round. */
function sharesPath(grp, F, G, len) {
  const its = [-0.5, -0.15, 0.2, 0.55].flatMap((s) => [0.013, -0.013].map((h) => inPiece(grp, G, s, h))), far = Math.min(7, len > 0 ? len / 2 + 0.1 : 7);
  for (let s = 0; s <= far; s += 0.07) for (const at of [s, -s]) for (const h of [0.013, -0.013]) { const u = inPiece(grp, F, at, h); if (its.some((v) => same(u, v))) return true; }
  return false;
}
const groups = new Map();
/** The surface's own piece and its group, once for each surface. */
function groupOf(m) { const key = domainShapeKey(m); if (!groups.has(key)) { const base = baseFluidDomain(m); groups.set(key, { base, grp: base && tcGroup(base) }); } return groups.get(key); }

export function goesAlong({ m, ctrl }, id) {
  const q = ctrl.getPlay(), way = parseWayDir(id), sense = ctrl.getPath().rate < 0 ? -1 : 1;
  if (way.kind === 'spin') return m.kind === 'S' ? Math.hypot(q.axis[0], q.axis[1]) < NEAR : !!q.spin;
  if (way.kind === 'cw' || way.kind === 'ccw') return m.st.frieze ? (way.kind === 'cw' ? 1 : -1) * sense * q.t[0] > 0 : (way.kind === 'cw' ? -1 : 1) * sense * q.sense > 0;
  if (way.kind === 'horo') return !!q.horo;
  if (way.kind === 'orbit') {
    if (m.kind !== 'S' && !q.orbit) return false;
    const its = pointsOf(m, 6).filter(({ order }) => order === way.param), at = m.kind === 'S' ? q.axis : q.p || q.orbitAt;
    // (on Riemann's sphere the ball goes, and the plane under it stays: no point of that is told)
    return !at ? null : its.some(({ p }) => (m.kind === 'S' ? 1 - (p[0] * at[0] + p[1] * at[1] + p[2] * at[2]) ** 2 < NEAR ** 2 : Math.hypot(...p.map((v, i) => v - (at[i] ?? 1))) < 1e-3));
  }
  const M = ctrl.wayMatrix(id), { base, grp } = groupOf(m), axis = M && describeIso(m.kind, M).axis; if (!axis || !grp) return null;
  const P = picToDomMatrix(m, base);
  if (m.kind === 'S') { const a = apply3(invIso('S', P.view), q.axis); return m.st.group.some(({ M: g }) => { const c = apply3(g, axis); return 1 - (c[0] * a[0] + c[1] * a[1] + c[2] * a[2]) ** 2 < NEAR ** 2; }); }
  if (m.kind === 'E') { if (!q.t) return false; const [x, y] = [P.Vi[0] * q.t[0] + P.Vi[1] * q.t[1], P.Vi[3] * q.t[0] + P.Vi[4] * q.t[1]]; return grp.els.some(([a, b, , c, d]) => { const [u, v] = axis.dir; return Math.abs((a * u + b * v) * y - (c * u + d * v) * x) < NEAR * Math.hypot(x, y); }); }
  if (!q.F || q.orbit || q.horo) return false;
  // (one name stands for all the glides of a surface that has none among its generators, as ∗642)
  const F = mul(P.M, q.F); return way.kind === 'glide' && !grp.std.some(({ what }) => what.type === 'glide') ? isGlided(grp, F, q.len) : sharesPath(grp, F, frameOfLine(axis).F, q.len);
}
