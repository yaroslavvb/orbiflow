// gen-omit.js — match base G-layer generator marks against the generator highlighted in Time + Color (tc-over.js)
// so that highlighting a generator in yellow replaces its base mark instead of drawing both in the same position.

import { apply3, describeIso, dot3, cross3, unit3, onH } from './tc-group.js';
import { walkOf, flatCopies } from './tc-copies.js';
import { isPort } from './marks.js';

const sameVec3 = (u, v, tol = 1e-4) => {
  const s = tol * (1 + Math.abs(u[2]) + Math.abs(v[2]));
  return (Math.abs(u[0] - v[0]) < s && Math.abs(u[1] - v[1]) < s && Math.abs(u[2] - v[2]) < s)
    || (Math.abs(u[0] + v[0]) < s && Math.abs(u[1] + v[1]) < s && Math.abs(u[2] + v[2]) < s);
};

const normHLine = (n0, n1, n2) => {
  const l = 1 / Math.sqrt(Math.max(1e-300, n0 * n0 + n1 * n1 - n2 * n2));
  return [n0 * l, n1 * l, n2 * l];
};

function flatLineOf(at, dir) {
  const l = Math.hypot(dir[0], dir[1]) || 1;
  const x = -dir[1] / l, y = dir[0] / l, c = (-dir[1] * at[0] + dir[0] * at[1]) / l;
  return x < -1e-7 || (Math.abs(x) <= 1e-7 && y < 0) ? { n: [-x, -y], c: -c } : { n: [x, y], c };
}

/** The copies of x that at most `steps` of the piece's own motions bring it to: x, and each other once. move(g, y): what g makes of a copy. */
function copiesNear(x, faces, steps, move, same) {
  const out = [x];
  let frontier = [x];
  for (let d = 0; d < steps; d++) {
    const next = [];
    for (const y of frontier) for (const g of faces) {
      const z = move(g, y);
      if (!out.some((v) => same(z, v))) { out.push(z); next.push(z); }
    }
    frontier = next;
  }
  return out;
}

/** The motion back over the wall of a hyperbolic piece that the point q is most beyond, or null: q is in the piece. */
const backOverWall = (walls, q0, q1, q2) => {
  let best = null, bd = q2 * (1 - 1e-9);
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i].w, dd = q2 * w[2] - q0 * w[0] - q1 * w[1];
    if (dd < bd) { bd = dd; best = walls[i].gInv; }
  }
  return best;
};

/**
 * Build a fast matcher in `grp` (base domain) coordinates for the generator matrix `M`,
 * or null if `M` draws no mark/line that overlaps G-layer symbols (e.g. translations or cusp horocycles).
 */
export function createGenOmit(kind, grp, M) {
  if (!grp || !M) return null;
  const what = describeIso(kind, M);
  const hasCentre = what.type === 'turn' || what.type === 'roto';
  const lineKind = what.type === 'mirror' ? 'mirror' : (what.type === 'glide' || what.type === 'roto') ? 'glide' : null;
  if (!hasCentre && !lineKind) return null;

  let centre = null;
  if (hasCentre) {
    centre = what.centre.slice();
    if (kind === 'S' && dot3(centre, grp.p0) < 0) centre = [-centre[0], -centre[1], -centre[2]];
    centre = kind === 'H' ? onH(centre) : kind === 'S' ? unit3(centre) : [centre[0], centre[1], 1];
  }

  let line = null;
  if (lineKind) {
    if (what.type === 'roto') line = centre;
    else if (kind === 'E') line = flatLineOf(what.axis.at, what.axis.dir);
    else line = what.axis.slice();
  }

  const key = `${kind}|${what.type}|${M.map((x) => Math.round(x * 1e5)).join(',')}`;
  const set = kind === 'S' ? null : walkOf(grp);

  // Precompute local orbits in the fundamental cell so boundary points/lines match reliably.
  let nearPts = null;
  if (centre) {
    if (kind === 'S') {
      nearPts = [];
      for (const E of grp.els || []) {
        const q = unit3(apply3(E, centre));
        if (!nearPts.some((v) => Math.hypot(v[0] - q[0], v[1] - q[1], v[2] - q[2]) < 1e-5)) nearPts.push(q);
      }
    } else {
      nearPts = copiesNear(centre, grp.faces, 2,
        (w, p) => { const q = apply3(w, p); return kind === 'H' ? onH(q) : [q[0], q[1], 1]; },
        (q, v) => Math.hypot(v[0] - q[0], v[1] - q[1], (v[2] || 0) - (q[2] || 0)) < 1e-5);
    }
  }

  let nearLines = null, flatFamilies = null;
  if (line) {
    if (kind === 'S') {
      nearLines = [];
      for (const E of grp.els || []) {
        const u = unit3(apply3(E, line));
        if (!nearLines.some((v) => sameVec3(u, v, 1e-5))) nearLines.push(u);
      }
    } else if (kind === 'E') {
      const all = flatCopies(grp, line, grp.p0, 0);
      // Extract unique parallel families directly from grp.els when flatCopies with reach=0 is empty (e.g. rosettes or far lines).
      const src = all.length ? all : (() => {
        const out = [], seen = new Set(), slides = (grp.els || []).filter((T) => Math.abs(T[0] - 1) < 1e-9 && Math.abs(T[1]) < 1e-9 && Math.abs(T[4] - 1) < 1e-9 && Math.hypot(T[2], T[5]) > 1e-9);
        const tol = 1e-6 * (grp.scale || 1);
        for (const C of grp.els || []) {
          const n0 = line.n, at = [n0[0] * line.c, n0[1] * line.c, 1], p = apply3(C, at), d = [-n0[1], n0[0]];
          const l = flatLineOf(p, [C[0] * d[0] + C[1] * d[1], C[3] * d[0] + C[4] * d[1]]);
          let gap = 0;
          for (const T of slides) {
            let a = Math.abs(l.n[0] * T[2] + l.n[1] * T[5]), b = gap;
            while (a > tol) { const r = b - a * Math.round(b / a); b = a; a = Math.abs(r); }
            gap = b;
          }
          let c = l.c;
          if (gap > 0) { c -= gap * Math.floor(c / gap); if (gap - c < tol) c = 0; }
          const k = `${Math.round(l.n[0] * 7291)},${Math.round(l.n[1] * 7291)}|${Math.round(c / (1.3717e-4 * (grp.scale || 1)))}`;
          if (seen.has(k)) continue;
          seen.add(k);
          out.push({ n: l.n, c, gap });
        }
        return out;
      })();
      flatFamilies = [];
      const seenF = new Set();
      for (const f of src) {
        const k = `${Math.round(f.n[0] * 1e5)},${Math.round(f.n[1] * 1e5)},${Math.round((f.gap > 0 ? ((f.c % f.gap) + f.gap) % f.gap : f.c) * 1e4)}`;
        if (seenF.has(k)) continue;
        seenF.add(k);
        flatFamilies.push(f);
      }
    } else {
      nearLines = copiesNear(normHLine(line[0], line[1], line[2]), grp.faces, 3,
        (w, l) => { const u = apply3(w, l); return normHLine(u[0], u[1], u[2]); },
        (u, v) => sameVec3(u, v, 1e-5));
    }
  }

  const foldHPoint = (x0, x1) => {
    let q0 = x0, q1 = x1, q2 = Math.hypot(1, x0, x1);
    for (let s = 0; s < 400; s++) {
      const best = backOverWall(set.walls, q0, q1, q2);
      if (!best) break;
      const nq0 = best[0] * q0 + best[1] * q1 + best[2] * q2;
      const nq1 = best[3] * q0 + best[4] * q1 + best[5] * q2;
      q0 = nq0; q1 = nq1; q2 = Math.hypot(1, nq0, nq1);
    }
    return [q0, q1, q2];
  };

  const foldEPoint = (x0, x1) => {
    const L = set.lat, o = set.p0, walls = set.walls;
    let q0 = x0, q1 = x1;
    if (L) {
      const dx = q0 - o[0], dy = q1 - o[1];
      const i = Math.round(L.inv[0] * dx + L.inv[1] * dy), j = L.frieze ? 0 : Math.round(L.inv[2] * dx + L.inv[3] * dy);
      if (i || j) { q0 -= i * L.e1[0] + j * L.e2[0]; q1 -= i * L.e1[1] + j * L.e2[1]; }
    }
    const tol = 1e-9 * set.scale * set.scale;
    for (let s = 0; s < 400; s++) {
      let best = null, bd = (q0 - o[0]) * (q0 - o[0]) + (q1 - o[1]) * (q1 - o[1]) - tol;
      for (let i = 0; i < walls.length; i++) {
        const w = walls[i].w, dd = (q0 - w[0]) * (q0 - w[0]) + (q1 - w[1]) * (q1 - w[1]);
        if (dd < bd) { bd = dd; best = walls[i].gInv; }
      }
      if (!best) break;
      const nq0 = best[0] * q0 + best[1] * q1 + best[2];
      const nq1 = best[3] * q0 + best[4] * q1 + best[5];
      q0 = nq0; q1 = nq1;
    }
    return [q0, q1, 1];
  };

  const hasPoint = (p) => {
    if (!nearPts) return false;
    if (kind === 'S') {
      return nearPts.some((v) => Math.hypot(v[0] - p[0], v[1] - p[1], v[2] - p[2]) < 1e-4);
    }
    if (kind === 'E') {
      const q = foldEPoint(p[0], p[1]);
      const tol = 1e-4 * (grp.scale || 1);
      return nearPts.some((v) => Math.hypot(v[0] - q[0], v[1] - q[1]) < tol);
    }
    const q = foldHPoint(p[0], p[1]);
    return nearPts.some((v) => Math.hypot(v[0] - q[0], v[1] - q[1], v[2] - q[2]) < 1e-4 * (1 + q[2]));
  };

  const hasHLineVec = (n0, n1, n2) => {
    const invL = 1 / Math.sqrt(1 + n2 * n2);
    let q0 = n2 * n0 * invL, q1 = n2 * n1 * invL, q2 = (1 + n2 * n2) * invL;
    let u0 = n0, u1 = n1, u2 = n2;
    for (let s = 0; s < 400; s++) {
      const best = backOverWall(set.walls, q0, q1, q2);
      if (!best) break;
      const nq0 = best[0] * q0 + best[1] * q1 + best[2] * q2;
      const nq1 = best[3] * q0 + best[4] * q1 + best[5] * q2;
      q0 = nq0; q1 = nq1; q2 = Math.hypot(1, nq0, nq1);
      const nu0 = best[0] * u0 + best[1] * u1 + best[2] * u2;
      const nu1 = best[3] * u0 + best[4] * u1 + best[5] * u2;
      const nu2 = best[6] * u0 + best[7] * u1 + best[8] * u2;
      const lu = 1 / Math.sqrt(Math.max(1e-300, nu0 * nu0 + nu1 * nu1 - nu2 * nu2));
      u0 = nu0 * lu; u1 = nu1 * lu; u2 = nu2 * lu;
    }
    for (let i = 0; i < nearLines.length; i++) {
      const v = nearLines[i], tol = 1e-4 * (1 + Math.abs(u2) + Math.abs(v[2]));
      if ((Math.abs(u0 - v[0]) < tol && Math.abs(u1 - v[1]) < tol && Math.abs(u2 - v[2]) < tol)
       || (Math.abs(u0 + v[0]) < tol && Math.abs(u1 + v[1]) < tol && Math.abs(u2 + v[2]) < tol)) return true;
    }
    return false;
  };

  const hasFlatLine = (nx, ny, c) => {
    if (!flatFamilies) return false;
    const tol = 1e-4 * (grp.scale || 1);
    for (let i = 0; i < flatFamilies.length; i++) {
      const f = flatFamilies[i], d = f.n[0] * nx + f.n[1] * ny;
      if (Math.abs(Math.abs(d) - 1) > 1e-5) continue;
      const cc = d >= 0 ? c : -c;
      const diff = Math.abs(cc - f.c);
      if (f.gap > 0) {
        const r = diff % f.gap;
        if (Math.min(r, f.gap - r) < tol) return true;
      } else if (diff < tol) {
        return true;
      }
    }
    return false;
  };

  const hasSphereLine = (u) => nearLines && nearLines.some((v) => sameVec3(u, v, 1e-4));

  return {
    key,
    kind,
    hasCentre,
    lineKind,
    hasPoint,
    hasHLineVec,
    hasFlatLine,
    hasSphereLine,
  };
}

/** The marks of a scene of the sphere without those of `omit` (filterMarksForOmit), and the scene with no other marks than these. */
export const sphereMarksWithout = (sc, omit, fromMat) => filterMarksForOmit(omit, fromMat, { cones: sc.cones, segs: sc.segs, glides: sc.glides, mirrors: sc.mirrors });
export const sphereSceneWithout = (sc, omit, fromMat) => ({ ...sc, ...sphereMarksWithout(sc, omit, fromMat) });

/**
 * Filter scene mark arrays (`cones`, `lines`, `segs`, `glides`, `mirrors`) by omitting items belonging to `omit`.
 * `fromMat`: 3x3 matrix transforming scene coordinates into `omit`'s base domain frame (or null if already in base frame).
 * `selC`, `selK`, `lit`: Cut-mode selections that remain visible.
 */
export function filterMarksForOmit(omit, fromMat, { cones = null, lines = null, segs = null, glides = null, mirrors = null, selC = null, selK = null, lit = null } = {}) {
  if (!omit) return { cones, lines, segs, glides, mirrors };
  const M = fromMat;
  const kind = omit.kind;
  const xformPt = (p) => {
    if (!M) return kind === 'H' ? onH(p) : kind === 'S' ? unit3(p) : p;
    const q = apply3(M, p);
    return kind === 'H' ? onH(q) : kind === 'S' ? unit3(q) : q;
  };

  let outCones = cones;
  if (omit.hasCentre && cones && cones.length) {
    const repByF = new Map();
    const bestScore = new Map();
    for (let i = 0; i < cones.length; i++) {
      const c = cones[i];
      if (!c || !c.p || isPort(c)) continue;
      if ((selC && selC.has(c.f)) || (lit && lit.has(c.f))) { repByF.set(c.f, null); continue; }
      if (repByF.has(c.f) && repByF.get(c.f) === null) continue;
      const score = kind === 'H' ? (c.p[2] || 0) : kind === 'E' ? (c.p[0] * c.p[0] + c.p[1] * c.p[1]) : 0;
      const prev = bestScore.get(c.f);
      if (prev === undefined || score < prev) {
        bestScore.set(c.f, score);
        repByF.set(c.f, c);
      }
    }
    const fOmit = new Map();
    let anyOmit = false;
    for (const [f, c] of repByF) {
      if (!c) continue;
      const hit = omit.hasPoint(xformPt(c.p));
      if (hit) { fOmit.set(f, true); anyOmit = true; }
    }
    if (anyOmit) outCones = cones.filter((c) => !c || isPort(c) || !fOmit.get(c.f));
  }

  let outLines = lines, outSegs = segs, outGlides = glides, outMirrors = mirrors;
  if (omit.lineKind === 'mirror' || omit.lineKind === 'glide') {
    const lineCache = new Map();
    const matchLineH = (n) => {
      let n0 = n[0], n1 = n[1], n2 = n[2];
      const nn = 1 / Math.sqrt(Math.max(1e-300, n0 * n0 + n1 * n1 - n2 * n2));
      n0 *= nn; n1 *= nn; n2 *= nn;
      const sgn = (Math.abs(n0) > 1e-6 ? n0 : Math.abs(n1) > 1e-6 ? n1 : n2) < 0 ? -1 : 1;
      const key = `${Math.round(sgn * n0 * 1e4)},${Math.round(sgn * n1 * 1e4)},${Math.round(sgn * n2 * 1e4)}`;
      let res = lineCache.get(key);
      if (res === undefined) {
        if (M) {
          const m0 = M[0] * n0 + M[1] * n1 + M[2] * n2;
          const m1 = M[3] * n0 + M[4] * n1 + M[5] * n2;
          const m2 = M[6] * n0 + M[7] * n1 + M[8] * n2;
          const ml = 1 / Math.sqrt(Math.max(1e-300, m0 * m0 + m1 * m1 - m2 * m2));
          res = omit.hasHLineVec(m0 * ml, m1 * ml, m2 * ml);
        } else {
          res = omit.hasHLineVec(n0, n1, n2);
        }
        lineCache.set(key, res);
      }
      return res;
    };

    const matchFlatPT = (p, t) => {
      const pb = M ? apply3(M, p) : p;
      const tx = M ? M[0] * t[0] + M[1] * t[1] : t[0];
      const ty = M ? M[3] * t[0] + M[4] * t[1] : t[1];
      const tl = Math.hypot(tx, ty) || 1;
      const nx = -ty / tl, ny = tx / tl;
      return omit.hasFlatLine(nx, ny, nx * pb[0] + ny * pb[1]);
    };

    const matchSphereVec = (n) => {
      const u = unit3(M ? apply3(M, n) : n);
      return omit.hasSphereLine(u);
    };

    if (lines && lines.length) {
      outLines = lines.filter((l) => {
        if (!l) return true;
        if (selK && selK.has(l.c)) return true;
        const isMir = !!l.mirror && omit.lineKind === 'mirror';
        const isGl = !!l.cross && omit.lineKind === 'glide';
        if (!isMir && !isGl) return true;
        if (kind === 'H') return !matchLineH(l.n);
        if (kind === 'E' && l.p && l.t) return !matchFlatPT(l.p, l.t);
        return true;
      });
    }

    if (omit.lineKind === 'mirror' && segs && segs.length) {
      outSegs = segs.filter((sg) => {
        if (!Array.isArray(sg) || sg.length < 2) return true;
        const a = sg[0], b = sg[1];
        if (!a || !b) return true;
        if (kind === 'H') {
          const n0 = a[1] * b[2] - a[2] * b[1], n1 = a[2] * b[0] - a[0] * b[2], n2 = -(a[0] * b[1] - a[1] * b[0]);
          if (n0 * n0 + n1 * n1 - n2 * n2 <= 1e-24) return true;
          return !matchLineH([n0, n1, n2]);
        }
        if (kind === 'E') {
          return !matchFlatPT(a, [b[0] - a[0], b[1] - a[1]]);
        }
        const c = cross3(a, b);
        if (c[0] * c[0] + c[1] * c[1] + c[2] * c[2] <= 1e-18) return true;
        return !matchSphereVec(c);
      });
    }

    if (omit.lineKind === 'glide' && glides && glides.length) {
      outGlides = glides.filter((g) => {
        if (!g) return true;
        if (kind === 'E' && g.p && g.t) return !matchFlatPT(g.p, g.t);
        if (kind === 'S' && g.n) return !matchSphereVec(g.n);
        return true;
      });
    }

    if (omit.lineKind === 'mirror' && mirrors && mirrors.length) {
      outMirrors = mirrors.filter((mr) => (!mr || !mr.n ? true : !matchSphereVec(mr.n)));
    }
  }

  return { cones: outCones, lines: outLines, segs: outSegs, glides: outGlides, mirrors: outMirrors };
}
