// surface-spread.js — a drawing given by a map of the whole sphere into space, as a mesh (pure: no page, no GL).
//
// A chart of rows and columns (surface-mesh.js) lies evenly where its two numbers run evenly. A sphere that is turned inside
// out on the way does not: Morin's surface draws four small caps of the sphere out into four lobes, and leaves the rest
// nearly in one place. Here the sphere begins as an icosahedron, and an edge is halved for as long as its picture is too
// long, so that the points come where the drawing needs them.
//
//   spreadMesh(f, { long, most }) -> { pos, nrm, tri }
//       f([x, y, z]) -> [x, y, z]   a point of the unit sphere, and where the drawing has it
//       long                        no edge of the drawing is longer (its own units)
//       most                        nor has it more points than this

import { cross3 as cross, norm3 as norm, sub3 as sub } from './gl-math.js';

const PHI = (1 + Math.sqrt(5)) / 2;

export function spreadMesh(f, { long, most = 16000 }) {
  const U = [], P = [], tri = [];
  const put = (u) => { const n = norm(u); U.push(n); P.push(f(n)); return U.length - 1; };
  for (const [a, b] of [[1, PHI], [1, -PHI], [-1, PHI], [-1, -PHI]]) { put([0, a, b]); put([a, b, 0]); put([b, 0, a]); }
  const near = (a, b) => U[a][0] * U[b][0] + U[a][1] * U[b][1] + U[a][2] * U[b][2] > 0.4;
  for (let a = 0; a < 12; a++) for (let b = a + 1; b < 12; b++) if (near(a, b)) for (let c = b + 1; c < 12; c++) if (near(a, c) && near(b, c)) {
    const n = cross(sub(U[b], U[a]), sub(U[c], U[a]));
    tri.push(n[0] * U[a][0] + n[1] * U[a][1] + n[2] * U[a][2] > 0 ? [a, b, c] : [a, c, b]);
  }
  // How long an edge is in the drawing, along the sheet: in four steps, and not straight across. (Straight across, a triangle whose corners lie in one line of the sphere has a
  // longest side that is not the outer one where the sheet bends back, and was halved for ever into needles.)
  const key = (a, b) => (a < b ? a * 1e6 + b : b * 1e6 + a), ways = new Map(), apart = (a, b) => Math.hypot(U[a][0] - U[b][0], U[a][1] - U[b][1], U[a][2] - U[b][2]);
  const far = (a, b) => {
    const k = key(a, b);
    let l = ways.get(k);
    if (l !== undefined) return l;
    if (a > b) [a, b] = [b, a];
    l = 0;
    for (let i = 1, was = P[a]; i <= 4; i++) { const t = i / 4, q = i === 4 ? P[b] : f(norm([0, 1, 2].map((c) => (1 - t) * U[a][c] + t * U[b][c]))); l += Math.hypot(q[0] - was[0], q[1] - was[1], q[2] - was[2]); was = q; }
    ways.set(k, l);
    return l;
  };
  // (how long an edge counts: its picture, and on the sphere itself never more than a fifth of a turn, so that a lobe between two of its points is not missed)
  const count = (a, b) => Math.max(far(a, b) / long, apart(a, b) / 0.3);
  for (let round = 0; round < 40 && U.length < most; round++) {
    // each triangle marks its longest edge where that is too long; an edge that one of its two marks is halved for both
    const half = new Map();
    for (const [a, b, c] of tri) {
      const x = count(a, b), y = count(b, c), z = count(c, a), m = Math.max(x, y, z);
      if (m > 1) { const k = m === x ? key(a, b) : m === y ? key(b, c) : key(c, a); if (!half.has(k)) half.set(k, -1); }
    }
    if (!half.size) break;
    // (and no triangle is left with a halved side that is not its longest: else needles grow)
    for (let more = true; more;) {
      more = false;
      for (const [a, b, c] of tri) {
        const ks = [key(a, b), key(b, c), key(c, a)];
        if (!ks.some((k) => half.has(k))) continue;
        const L = [far(a, b), far(b, c), far(c, a)], k = ks[L.indexOf(Math.max(...L))];
        if (!half.has(k)) { half.set(k, -1); more = true; }
      }
    }
    for (const k of half.keys()) { const a = Math.floor(k / 1e6), b = k % 1e6; half.set(k, put([U[a][0] + U[b][0], U[a][1] + U[b][1], U[a][2] + U[b][2]])); }
    const was = tri.splice(0);
    for (const t of was) {
      const L = [far(t[0], t[1]), far(t[1], t[2]), far(t[2], t[0])], s = L.indexOf(Math.max(...L)), a = t[s], b = t[(s + 1) % 3], c = t[(s + 2) % 3], ab = half.get(key(a, b)), bc = half.get(key(b, c)), ca = half.get(key(c, a));
      if (ab === undefined) { tri.push([a, b, c]); continue; }
      if (ca === undefined) tri.push([a, ab, c]); else tri.push([a, ab, ca], [ab, c, ca]);
      if (bc === undefined) tri.push([ab, b, c]); else tri.push([ab, b, bc], [ab, bc, c]);
    }
  }
  // the light: by the map's own two slopes
  const nrm = U.map((u) => {
    const a = norm(cross(u, Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), b = cross(u, a), e = 1e-4, at = (v, s) => f(norm([u[0] + s * v[0], u[1] + s * v[1], u[2] + s * v[2]]));
    return norm(cross(sub(at(a, e), at(a, -e)), sub(at(b, e), at(b, -e))));
  });
  return { pos: P.flat(), nrm: nrm.flat(), tri: tri.flat() };
}
