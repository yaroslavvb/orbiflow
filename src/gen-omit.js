// gen-omit.js — match base G-layer generator marks against the generator highlighted in Time + Color (tc-over.js)
// so that highlighting a generator in yellow replaces its base mark instead of drawing both in the same position.
//
// The marks of its kind are not left out for it but marked as lit, and the pane's own painters lay them in the yellow, as they lay the others: the points, and on the planes the mirrors (marks.js, markInks, LIT_MIRROR). The overlay lays the generator itself, and its near copies over these.
// Until Tue 29 Dec 2026 they were left out, and the overlay drew those copies alone that stood far enough apart, and nine hundred at the most: with the seven of ∗237 lit one heptagon was yellow and all other points of that kind were bare, 42 of 176 of them where every mark
// beside them had its full strength. A glide is left out still: it is in dashes, and those of the two would not lie on one another. So are the mirrors of a ball, whose copies are all drawn.

import { I3, apply3, describeIso, dot3, cross3, fixOf, gapOf, unit3, onH } from './tc-group.js';
import { walkOf, flatLine, headingAt, lineFamilies, flatCopies, mapWall } from './tc-copies.js';
import { step as pointAlong } from './draw-geom.js';
import { isPort } from './marks.js';
import { mcross, mdot, unitLn } from './hyp.js';
import { isChosenLine } from './scene-by-feature.js';

const sameVec3 = (u, v, tol = 1e-4) => {
  const s = tol * (1 + Math.abs(u[2]) + Math.abs(v[2]));
  return (Math.abs(u[0] - v[0]) < s && Math.abs(u[1] - v[1]) < s && Math.abs(u[2] - v[2]) < s)
    || (Math.abs(u[0] + v[0]) < s && Math.abs(u[1] + v[1]) < s && Math.abs(u[2] + v[2]) < s);
};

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

/** The point halfway from a to b. */
function halfway(kind, a, b) {
  const x = a[0] + b[0], y = a[1] + b[1], z = a[2] + b[2];
  if (kind === 'E') return [x / 2, y / 2, 1];
  const l = Math.sqrt(Math.abs(x * x + y * y + (kind === 'H' ? -1 : 1) * z * z));
  return [x / l, y / l, z / l];
}
/** So near to a stretch of a line a point lies on it. */
const ON = 1e-5;
/**
 * The question whether a point of the piece, or of the ball, lies on the stretch `wall` of a mirror's line (tc-mirror.js). Each picture asks it of every stretch that it shows, five thousand of ∗237 while that moves: so the stretch is told by a few numbers, once. A point of its
 * line lies between its two ends where it is no farther from their middle than they are, and on a ray where it is not behind its end.
 */
function onStretch(kind, { type, a, b, d, m }) {
  if (kind === 'E') {
    const far = type === 'ray' ? Infinity : gapOf(kind, a, b), [x, y] = type === 'ray' ? d : [(b[0] - a[0]) / far, (b[1] - a[1]) / far];
    return (q) => { const u = q[0] - a[0], v = q[1] - a[1], along = u * x + v * y; return Math.abs(u * y - v * x) < ON && along > -ON && along < far + ON; };
  }
  const H = kind === 'H', of = H ? mdot : dot3, to = type === 'ray' ? d : type === 'semi' ? m : halfway(kind, a, b), n = H ? unitLn(mcross(a, to)) : unit3(cross3(a, to)), least = type === 'seg' ? of(to, a) : 0;
  return (q) => { const by = H ? ON * q[2] : ON; return Math.abs(of(q, n)) < by && of(q, to) > least - by; };
}
/** The points of the wall's own line hard by each of its ends, just past that. */
function pastEnds(kind, wall) {
  const { a } = wall, toward = (p, to) => headingAt(kind, p, kind === 'E' ? [to[0] - p[0], to[1] - p[1]] : to), back = (v) => Array.from(v, (x) => -x);
  const out = (p, along, by) => fixOf(kind)(pointAlong(kind, p, back(along), by));
  if (wall.type === 'ray') return [out(a, wall.d, 0.05)];
  if (wall.type === 'semi') return [out(a, toward(a, wall.m), 0.05), out(wall.b, toward(wall.b, wall.m), 0.05)];
  const by = 0.03 * gapOf(kind, a, wall.b);
  return [out(a, toward(a, wall.b), by), out(wall.b, toward(wall.b, a), by)];
}

/**
 * Build a fast matcher in `grp` (base domain) coordinates for the generator matrix `M`,
 * or null if `M` draws no mark/line that overlaps G-layer symbols (e.g. translations or cusp horocycles).
 * M may be told at any of its copies: Play's list tells a turn at the point of its kind that is nearest the middle of the picture, which lies up to seven steps from the piece on ∗237. (Until Tue 29 Dec 2026 it was looked for two steps from there, and the marks of its kind were not found.)
 * `wall`: the stretch of its line that a mirror is lit by, with that stretch's copies and no more of the line; and `onSides`, what brings the copies of it that lie on the piece's sides there (tc-mirror.js, `ways`). At a corner of an odd order the line goes on as another mirror's: only half of the sides of ∗237 lie under a copy that is lit,
 * and until Tue 29 Dec 2026 the others were left out as well, and nothing was drawn there. So a line that is lit in parts keeps its ink (`inParts`), and of a list of stretches those are lit that lie under such a copy.
 */
export function createGenOmit(kind, grp, M, wall = null, onSides = null) {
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
    else if (kind === 'E') line = flatLine(what.axis.at, what.axis.dir);
    else line = what.axis.slice();
  }

  const set = kind === 'S' ? null : walkOf(grp);

  // (every stretch of mirror in a moving picture is carried into the piece, 22,800 of ∗237 on a laptop, over one wall after another. So the walls and the motions back over them stand in two rows of numbers here, and there is no Math.hypot in it, which took more of the time than all the rest)
  const ways = kind === 'H' ? set.walls.length : 0, wallAt = new Float64Array(3 * ways), backBy = new Float64Array(6 * ways);
  for (let i = 0; i < ways; i++) { wallAt.set(set.walls[i].w, 3 * i); backBy.set(set.walls[i].gInv.slice(0, 6), 6 * i); }
  const foldHPoint = (x0, x1) => {
    let q0 = x0, q1 = x1, q2 = Math.sqrt(1 + x0 * x0 + x1 * x1);
    for (let s = 0; s < 400; s++) {
      let best = -1, bd = q2 * (1 - 1e-9);
      for (let i = 0, o = 0; i < ways; i++, o += 3) { const dd = q2 * wallAt[o + 2] - q0 * wallAt[o] - q1 * wallAt[o + 1]; if (dd < bd) { bd = dd; best = i; } }
      if (best < 0) break;
      const o = 6 * best, nq0 = backBy[o] * q0 + backBy[o + 1] * q1 + backBy[o + 2] * q2, nq1 = backBy[o + 3] * q0 + backBy[o + 4] * q1 + backBy[o + 5] * q2;
      q0 = nq0; q1 = nq1; q2 = Math.sqrt(1 + nq0 * nq0 + nq1 * nq1);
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

  /** The line of the hyperbolic plane with the unit normal (n0, n1, n2), as the symmetry has it that carries its point nearest the middle into the piece. */
  const foldHLine = (n0, n1, n2) => {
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
    return [u0, u1, u2];
  };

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
      nearPts = copiesNear(kind === 'H' ? foldHPoint(centre[0], centre[1]) : foldEPoint(centre[0], centre[1]), grp.faces, 2,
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
      // Take the unique parallel families themselves when flatCopies with reach=0 is empty (e.g. rosettes or far lines).
      const src = all.length ? all : lineFamilies(grp, line);
      flatFamilies = [];
      const seenF = new Set();
      for (const f of src) {
        const k = `${Math.round(f.n[0] * 1e5)},${Math.round(f.n[1] * 1e5)},${Math.round((f.gap > 0 ? ((f.c % f.gap) + f.gap) % f.gap : f.c) * 1e4)}`;
        if (seenF.has(k)) continue;
        seenF.add(k);
        flatFamilies.push(f);
      }
    } else {
      nearLines = copiesNear(foldHLine(...unitLn(line)), grp.faces, 3, (w, l) => unitLn(apply3(w, l)),
        (u, v) => sameVec3(u, v, 1e-5));
    }
  }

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
    const [u0, u1, u2] = foldHLine(n0, n1, n2);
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

  /** The stretches that are lit and that a point of the piece may lie on: those on its sides, or, where that is not said, the wall itself and its copies next door; of a ball all of them. */
  const lits = lineKind === 'mirror' && wall ? (kind === 'S' ? [I3, ...(grp.els || [])] : onSides ?? [I3, ...grp.faces]).map((C) => onStretch(kind, mapWall(kind, fixOf(kind), C, wall))) : [];
  /** Does the point p of a mirror lie on a stretch that is lit? */
  const hasWallPoint = (p) => { const q = kind === 'S' ? p : kind === 'E' ? foldEPoint(p[0], p[1]) : foldHPoint(p[0], p[1]); return lits.some((on) => on(q)); };
  const inParts = lits.length > 0 && !pastEnds(kind, wall).every(hasWallPoint);

  return {
    key: `${kind}|${what.type}|${M.map((x) => Math.round(x * 1e5)).join(',')}${inParts ? '|in parts' : ''}`,
    kind,
    hasCentre,
    lineKind,
    inParts,
    hasWallPoint,
    hasPoint,
    hasHLineVec,
    hasFlatLine,
    hasSphereLine,
  };
}

/**
 * Every mirror left out, and nothing else: at the end of Unfold they lie over the Pattern as the edges of its tiles, in the figure's own red (open-edges.js), and none is to be drawn twice. Until Thu 24 Dec 2026
 * the Pattern's own came up under them in the half second after the last copy had landed, and stood by the rim as one pale ring, where the red ones thin with the tiles.
 */
export const everyMirror = Object.freeze({ key: 'every mirror', every: true });

/**
 * All left out but what is chosen: the marks of the features `cones` and the lines `cuts`. With the group's marks off a ball shows that much of them, as the other surfaces do (disc.js). Until Mon 28 Dec 2026 it showed nothing.
 */
export const allBut = ({ cones, cuts }) => ({ key: `all but ${[...cones].sort((a, b) => a - b).join()}|${[...cuts].join()}`, but: { cones, cuts } });

/** The marks of a scene of the sphere as `omit` leaves them (filterMarksForOmit), and the scene with no other marks than these. */
export const sphereMarksWithout = (sc, omit, fromMat) => filterMarksForOmit(omit, fromMat, { cones: sc.cones, segs: sc.segs, glides: sc.glides, mirrors: sc.mirrors });
export const sphereSceneWithout = (sc, omit, fromMat) => ({ ...sc, ...sphereMarksWithout(sc, omit, fromMat) });

/**
 * Filter scene mark arrays (`cones`, `lines`, `segs`, `glides`, `mirrors`) by omitting items belonging to `omit`, but its points and, on the planes, its mirrors: each of those is a copy of its own with `lit`, and is laid in the yellow.
 * `fromMat`: 3x3 matrix transforming scene coordinates into `omit`'s base domain frame (or null if already in base frame).
 * `selC`, `selK`, `lit`: Cut-mode selections that remain visible.
 */
export function filterMarksForOmit(omit, fromMat, { cones = null, lines = null, segs = null, glides = null, mirrors = null, selC = null, selK = null, lit = null } = {}) {
  if (!omit) return { cones, lines, segs, glides, mirrors };
  if (omit.but) { const { cones: sel, cuts } = omit.but, all = (list) => (cuts.size ? list : list && []); return { cones: cones && cones.filter((c) => sel.has(c.f)), lines: all(lines), segs: all(segs), glides: all(glides), mirrors: all(mirrors) }; }
  if (omit.every) return { cones, lines: lines && lines.filter((l) => !l?.mirror || isChosenLine(selK, l)), segs: segs && (selK?.size ? [...segs].filter((sg) => isChosenLine(selK, sg, 'mirror')) : []), glides, mirrors: mirrors && [] };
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
    if (anyOmit) outCones = cones.map((c) => (!c || isPort(c) || !fOmit.get(c.f) ? c : { ...c, lit: true }));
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
      const its = (l) => {
        if (!l || isChosenLine(selK, l)) return false;
        const isMir = !!l.mirror && omit.lineKind === 'mirror';
        const isGl = !!l.cross && omit.lineKind === 'glide';
        if ((!isMir && !isGl) || (isMir && omit.inParts)) return false;
        if (kind === 'H') return matchLineH(l.n);
        return !!(kind === 'E' && l.p && l.t && matchFlatPT(l.p, l.t));
      };
      outLines = omit.lineKind === 'mirror' ? lines.map((l) => (its(l) ? { ...l, lit: true } : l)) : lines.filter((l) => !its(l));
    }

    if (omit.lineKind === 'mirror' && segs && segs.length) {
      const its = (sg) => {
        if (!Array.isArray(sg) || sg.length < 2 || isChosenLine(selK, sg, 'mirror')) return false;
        const a = sg[0], b = sg[1];
        if (!a || !b) return false;
        // (a stretch goes from corner to corner, or less far: one place of it speaks for all)
        if (omit.inParts) return omit.hasWallPoint(xformPt(halfway(kind, a, b)));
        if (kind === 'H') {
          const n0 = a[1] * b[2] - a[2] * b[1], n1 = a[2] * b[0] - a[0] * b[2], n2 = -(a[0] * b[1] - a[1] * b[0]);
          return n0 * n0 + n1 * n1 - n2 * n2 > 1e-24 && matchLineH([n0, n1, n2]);
        }
        if (kind === 'E') return matchFlatPT(a, [b[0] - a[0], b[1] - a[1]]);
        const c = cross3(a, b);
        return c[0] * c[0] + c[1] * c[1] + c[2] * c[2] > 1e-18 && matchSphereVec(c);
      };
      outSegs = kind === 'S' ? segs.filter((sg) => !its(sg)) : [...segs].map((sg) => (its(sg) ? Object.assign(sg.slice(), { lit: true }) : sg));
    }

    if (omit.lineKind === 'glide' && glides && glides.length) {
      outGlides = glides.filter((g) => {
        if (!g || isChosenLine(selK, g, 'cross')) return true;
        if (kind === 'E' && g.p && g.t) return !matchFlatPT(g.p, g.t);
        if (kind === 'S' && g.n) return !matchSphereVec(g.n);
        return true;
      });
    }

    if (omit.lineKind === 'mirror' && mirrors && mirrors.length) {
      outMirrors = omit.inParts ? mirrors : mirrors.filter((mr) => (!mr || !mr.n ? true : !matchSphereVec(mr.n)));
    }
  }

  return { cones: outCones, lines: outLines, segs: outSegs, glides: outGlides, mirrors: outMirrors };
}
