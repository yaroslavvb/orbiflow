// domain.js — the tile of a wallpaper group: the Dirichlet domain of its seed, and its edge gluings. SPEC 5.1.
// Plain ES module; depends only on geom.js and groups.js.
//
//   buildDomain(group, { seed, metric }) -> Domain      of the group's own preset when nothing is said
//
// Conventions worth knowing downstream:
//   * Edge half-planes are NORMALISED: (nx, ny) is a Euclidean unit vector, so nx*x + ny*y - c is the signed
//     distance from the edge line, negative inside the tile.
//   * inverse(g_i) maps edge i onto its partner j. For an orientation-PRESERVING g (translation, rotation) the
//     direction of travel along the boundary is reversed (start -> end of j); for an orientation-REVERSING g
//     (glide; and trivially a mirror) it is kept (start -> start).

import { inverse, det, isoEquals } from './geom.js';
import { elementsNear, symmetryElements } from './groups.js';

/** The warp of a plain cut: none. (The Folding had a "wavy cut" as well; the page never asked for a wave.) */
export const makeWarp = () => ({ amp: 0, identity: true });

const centresOf = new WeakMap();
/** The group's rotation centres near the central lattice cell (kept per group). */
function centresNear(group) {
  let C = centresOf.get(group);
  if (!C) {
    const l1 = Math.hypot(group.e1[0], group.e1[1]), l2 = Math.hypot(group.e2[0], group.e2[1]);
    C = symmetryElements(group, group.center[0], group.center[1], 1.5 * (l1 + l2)).centers;
    centresOf.set(group, C);
  }
  return C;
}

const ON_RIM = 1e-9;       // a rotation centre this close to an edge is a point of the tile
const CLIP_EPS = 1e-12;    // a vertex this close to a bisector counts as on it

/** Clip the labelled convex polygon (pts, lab) by n.x <= c; lab[i] labels the edge pts[i] -> pts[i+1]. */
function clipLabeled(P, nx, ny, c, label) {
  const { pts, lab } = P, n = pts.length;
  const s = pts.map((p) => nx * p[0] + ny * p[1] - c);
  if (!s.some((d) => d > CLIP_EPS)) return;
  const np = [], nl = [];
  const crossing = (i, j) => { const t = s[i] / (s[i] - s[j]); np.push([pts[i][0] + t * (pts[j][0] - pts[i][0]), pts[i][1] + t * (pts[j][1] - pts[i][1])]); };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const pin = s[i] <= CLIP_EPS, qin = s[j] <= CLIP_EPS;
    if (pin && qin) { np.push(pts[i]); nl.push(lab[i]); } else if (pin) {
      np.push(pts[i]);
      if (s[i] < -CLIP_EPS) { nl.push(lab[i]); crossing(i, j); }
      nl.push(label);                                  // (leaving exactly at a vertex: the cut starts there)
    } else if (qin && s[j] < -CLIP_EPS) { crossing(i, j); nl.push(lab[i]); }      // (entering exactly at a vertex: no new point)
  }
  P.pts = np; P.lab = nl;
}

/** The points nearer the seed than any of its images, by the quadratic form Q: { pts, sides }, side i from pts[i] on. */
function dirichlet(group, px, py, Q, R) {
  const els = elementsNear(group, px, py, R, px, py);
  const [q11, q12, q22] = Q;
  const pQp = px * (q11 * px + q12 * py) + py * (q12 * px + q22 * py);
  const nb = [];
  for (const g of els) {
    const qx = g.a * px + g.b * py + g.tx, qy = g.c * px + g.d * py + g.ty;
    const dx = qx - px, dy = qy - py;
    if (dx * dx + dy * dy < 1e-18) continue;                       // the identity (the seed has trivial stabiliser)
    let nx = q11 * dx + q12 * dy, ny = q12 * dx + q22 * dy;
    let c = (qx * (q11 * qx + q12 * qy) + qy * (q12 * qx + q22 * qy) - pQp) / 2;
    const l = Math.hypot(nx, ny);
    nx /= l; ny /= l; c /= l;
    nb.push({ g, nx, ny, c, d: c - (nx * px + ny * py) });        // d = distance from the seed to the bisector
  }
  nb.sort((u, v) => u.d - v.d);
  const B = 4 * R;
  const P = { pts: [[px - B, py - B], [px + B, py - B], [px + B, py + B], [px - B, py + B]], lab: [-1, -1, -1, -1] };
  for (let k = 0; k < nb.length; k++) clipLabeled(P, nb[k].nx, nb[k].ny, nb[k].c, k);
  return { pts: P.pts, sides: P.lab.map((l) => nb[l]) };
}

/**
 * The tile of `group` for a seed of the central lattice cell that no element of it but the identity leaves in place:
 * its Dirichlet domain in the quadratic form `metric` (the plain one when none is given), with its edges' gluing.
 *   poly, edges: [{ g, kind: 'mirror' | 'cut', partner, cls, nx, ny, c, len }], size (= sqrt(domainArea)),
 *   contains(x, y, eps), along(i, m): the points x, y, … of edge i at m even steps, outline(maxStep): [{ edge, pts }],
 *   conePoints: [{ x, y, order, onMirror }] (on its rim)
 */
export function buildDomain(group, { seed, metric } = group.presets[0]) {
  const [px, py] = seed, { e1, e2 } = group;
  const diam = Math.max(Math.hypot(e1[0] + e2[0], e1[1] + e2[1]), Math.hypot(e1[0] - e2[0], e1[1] - e2[1]),
    Math.hypot(e1[0], e1[1]), Math.hypot(e2[0], e2[1]));
  const { pts: poly, sides } = dirichlet(group, px, py, metric || [1, 0, 1], 2.5 * diam), n = poly.length;

  const partner = new Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    if (partner[i] >= 0) continue;
    const gi = inverse(sides[i].g);
    for (let j = i; j < n; j++) {
      if (partner[j] < 0 && isoEquals(sides[j].g, gi, 1e-7)) { partner[i] = j; partner[j] = i; break; }
    }
  }
  const edges = sides.map(({ g, nx, ny, c }, i) => {
    const a = poly[i], b = poly[(i + 1) % n];
    return { g, kind: det(g) < 0 && partner[i] === i ? 'mirror' : 'cut', partner: partner[i], cls: -1, nx, ny, c, len: Math.hypot(b[0] - a[0], b[1] - a[1]) };
  });
  let classes = 0;
  for (const e of edges) if (e.kind === 'cut' && e.cls < 0) e.cls = edges[e.partner].cls = classes++;

  const domain = {
    group, seed: [px, py], poly, edges, size: Math.sqrt(group.domainArea),
    warp: makeWarp(), seedActual: [px, py],            // (a plain cut's, as test/folding-mesh-ident.test.js holds)
    contains(x, y, eps = 0) {
      for (let i = 0; i < n; i++) if (edges[i].nx * x + edges[i].ny * y - edges[i].c > eps) return false;
      return true;
    },
    along(i, m) {
      const a = poly[i], b = poly[(i + 1) % n], out = new Float32Array(2 * (m + 1));
      for (let k = 0; k <= m; k++) {
        const t = k / m;
        out[2 * k] = (1 - t) * a[0] + t * b[0]; out[2 * k + 1] = (1 - t) * a[1] + t * b[1];
      }
      return out;
    },
    outline(maxStep) {
      // an even number of steps (the midpoint is a sample), the same for both partners of a glued pair
      return edges.map((e, i) => ({ edge: i, pts: domain.along(i, Math.max(2, 2 * Math.ceil(edges[Math.min(i, e.partner)].len / (2 * maxStep) - 1e-9))) }));
    },
    conePoints: [],
  };

  // --- rotation centres on the boundary of the tile
  const seen = new Set();
  for (const c of centresNear(group)) {
    // the centres are cached around the central cell: try it and its neighbours
    for (let du = -1; du <= 1; du++) {
      for (let dv = -1; dv <= 1; dv++) {
        const x = c.x + du * e1[0] + dv * e2[0], y = c.y + du * e1[1] + dv * e2[1];
        let worst = -Infinity;
        for (let i = 0; i < n; i++) worst = Math.max(worst, edges[i].nx * x + edges[i].ny * y - edges[i].c);
        if (Math.abs(worst) > ON_RIM) continue;
        const key = Math.round(x * 1e6) + ',' + Math.round(y * 1e6);
        if (seen.has(key)) continue;
        seen.add(key);
        domain.conePoints.push({ x, y, order: c.order, onMirror: c.onMirror });
      }
    }
  }
  return domain;
}
