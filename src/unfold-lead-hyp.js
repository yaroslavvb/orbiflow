// unfold-lead-hyp.js — where the sheet of a surface of the hyperbolic plane starts on the page's figure, for the
// figures that are no ball: a tube whose mirrors have corners (∗22∗), a plate with half funnels (∗|∗|∗), a plate of
// mirrors (∗237, ∗∞∞∞), and a plate with a cone point or a cusp and a corner at infinity (3∗∞). unfold-lead.js calls
// these plans and says what a plan is; mirrorsStart is unfold.js's own, whose place it is. Pure: no DOM, no WebGL.
//
// His notes of Fri 11 Dec 2026: 18:27, on 22×, "the initial transition is kind of clunky; I need to make sure the
// transitions are nice at the very beginning", and 20:54, on ∗642, "The transition is clunky. I need smooth transitions
// for all examples". These went from the page's figure to the sheet by a fade of two shapes.
//
// They all go by the cell T (unfold-cell.js): each side of T goes along a line of the figure, the inside of T evenly
// between, and the needle of a corner at infinity up the figure's open end there, by the length of both.

import { buildExtendedMesh } from './gl3-mesh.js';
import { HORN_LEN, endHalf } from './open-end.js';
import { skirtOf, tubePlace, tubeRims } from './rim.js';
import { dist, form, footOn, unit } from './vendor/folding/hyperbolic/h2.js';
import { COLLAR } from './vendor/folding/hyperbolic/mesh.js';
import { cellOf, downIn, evenWay, evenWithin, howDeep, inNeedle, ontoRims, paperOf, pastEnd, rayOf, ringOf, shareAt, shareOf, ON_RIM, TURN_MOST } from './unfold-cell.js';

const clampNum = (x, a, b) => (x < a ? a : x > b ? b : x);

/** A point of a funnel's collar (hyperbolic/mesh.js): { sd: the waist it is beyond, tau: its place along it, far: its share of the collar's width }, or null for a point within T. */
function inCollar(waists, P) {
  let sd = null, deep = -1e-7;
  for (const s of waists) { const v = form(P, s.n); if (v < deep) { deep = v; sd = s; } }
  return sd ? { sd, tau: shareOf(sd, footOn(sd.n, P)), far: clampNum(Math.asinh(-deep) / COLLAR, 0, 1) } : null;
}

// ---- ∗22∗, ∗2∗2, f∗2: a tube whose mirrors have corners ------------------------------------------------------------------

/**
 * A tube between two mirrors, or a mirror and a funnel, with corners on them: ∗22∗ in the catalogue. On the page an
 * upright tube, its mirrors its two rims, each corner a tooth of its rim or, at infinity, an open end that runs on from it
 * (rim.js, tubeRims); with a funnel the mirror is the lower rim, the upper end is the bell, and the whole leans toward the
 * eye (tubePlace). In The Folding: the cell T twice over, joined along its two glued sides and open along two mouths.
 *
 * The leaf toward the eye starts on the half of the tube toward the eye, the glued sides up its left and its right, a
 * mouth along half of each rim with its corners on the rim's, and the needle of a corner at infinity up its open end, by
 * the length of both. Where an end's corners stand elsewhere round the tube than the sheet's (a tube stands with a corner
 * at infinity to the front, a quarter turn from there at the most: unfold-hyp.js, walkOnTube; and the page's Twist turns
 * the lower end), the sheet is wrung evenly from one end to the other; an end with no corners stays as it is, which is the
 * least motion.
 */
export function sleevePlan(scene, pose) {
  const p = pose.pieces.length === 1 ? pose.pieces[0] : null, tb = p && p.tube, cell = tb ? cellOf(scene.hyp) : null;
  if (!cell || tb.variant !== 'annulus' || !(tb.waistR > 0) || cell.mouths.length !== 2) return null;
  const { mouths, k, sides } = cell, R = tb.waistR, all = tubeRims(tb), low = all.find((r) => r.way < 0), high = all.find((r) => r.way > 0), rings = !high && tb.bell ? tb.bell.rings : null;
  if (k - mouths[0].sides - mouths[1].sides !== 2 || !low || !(high || (rings && rings.length > 1))) return null;
  // which mouth is up: the one whose corners go on the upper rim with the least turn
  let best = null;
  for (const [a, b] of [[mouths[0], mouths[1]], [mouths[1], mouths[0]]]) {
    const t = a.flare === !!high || b.flare ? null : ontoRims(a.corners, b.corners, high, low);
    if (t && (!best || t.most < best.most - 1e-9)) best = { a, b, ...t };
  }
  if (!best) return null;
  // the heights of the tube's two ends, round it
  const top = (phi) => (high ? high.foot + high.rim.highAt(phi) : 0), foot = (phi) => -low.foot - low.rim.highAt(phi), { put } = tubePlace(p), at3 = (phi, r, z) => put([r * Math.cos(phi), r * Math.sin(phi), z]);
  const needles = [], walls = new Map();
  for (const [a, edge, turn, way] of [[best.a, high, best.up, 1], [best.b, low, best.low, -1]]) {
    // the mouth's way round the tube: its q-th side from t0 to t1, shares of half the way round, evenly by the length of
    // the rim (which stands steep beside an open end)
    const wide = edge && a.corners.some((c) => c.order === Infinity) ? edge.rim.wide[0] : 0, angle = (tau) => Math.PI * (way > 0 ? 1 - tau : tau);
    for (let q = 0; q < a.sides; q++) {
      const j = (a.side + q) % k, t0 = a.at[q] + (cell.ideal(j) ? wide / Math.PI : 0), t1 = a.at[q + 1] - (cell.ideal(j + 1) ? wide / Math.PI : 0);
      const pace = edge && edge.rim.k ? evenWay((x) => { const phi = angle(t0 + (t1 - t0) * x) + turn; return at3(phi, R, way > 0 ? top(phi) : foot(phi)); }) : (f) => f;
      walls.set(sides[j], { way, angle: (f) => angle(t0 + (t1 - t0) * pace(f)) });
    }
    for (const nd of cell.needlesOn(a)) needles.push({ ...nd, way, turn, phi: angle(a.at[nd.q]), half: edge.rim.half[0], from: edge.foot + edge.rim.high, x0: nd.q === 0 ? 0 : way, x1: nd.q === a.sides ? 0 : -way });
  }
  howDeep(scene, needles).forEach((long, i) => { needles[i].long = long; });
  if (needles.some((nd) => !(nd.long > 0 && nd.long < 1))) return null;
  // T on the tube, unrolled: [the angle round it on the side toward the eye, the share of the way up]
  const across = (nd, w) => nd.phi + ((nd.x0 * (1 - w) + nd.x1 * w) * nd.half) / R;
  const rim = (sd, dth, q) => {
    const wall = walls.get(sd), f = shareAt(sd, dth);
    if (wall) { q[0] = wall.angle(f); q[1] = wall.way > 0 ? 1 : 0; return; }
    const down = walls.get(sides[(sides.indexOf(sd) + k - 1) % k]).way > 0;  // (a glued side: after the upper mouth it goes down the left of the tube, after the lower one up its right)
    q[0] = down ? 0 : Math.PI; q[1] = down ? 1 - f : f;
  };
  const even = evenWithin(ringOf(sides, rim, needles, (nd, w, q) => { q[0] = across(nd, w); q[1] = nd.way > 0 ? 1 : 0; }));
  const waists = sides.filter((sd, j) => cell.open(j)), at = { P: [0, 0, 0], Q: [0, 0, 0], f: 0 }, q = [0, 0], o = put([0, 0, 0]);
  const round = best.most > TURN_MOST / 2 ? { axles: [{ o, d: put([0, 0, 1]).map((x, i) => x - o[i]) }], at: { i: 0, by: 0 } } : null;
  /** The point at the angle phi round the tube, turned from there by `turn`. */
  const goes = (phi, turn, r, z, out) => { const w = at3(phi + turn, r, z); if (round) round.at.by = turn; out[0] = w[0]; out[1] = w[1]; out[2] = w[2]; return out; };
  return {
    kind: 'tube', least: true,
    make: () => Object.assign((x, y, z, side, out) => {
      const s = side < 0 ? -1 : 1;
      paperOf(x, y, z, at);
      const col = inCollar(waists, at.P);
      if (col) {
        const g = col.far * (rings.length - 1), i = Math.min(rings.length - 2, Math.floor(g)), fr = g - i;
        return goes(s * Math.PI * (1 - col.tau), best.up, R * (rings[i].B + (rings[i + 1].B - rings[i].B) * fr), R * (rings[i].A + (rings[i + 1].A - rings[i].A) * fr), out);
      }
      const nd = needles.find((e) => inNeedle(e, at).t < 1);
      if (nd) {
        // (up the open end: as far as the needle goes down, between the end's own two sides there)
        const { t, w } = inNeedle(nd, at), far = downIn(t, nd.long);
        return goes(s * (nd.phi + (across(nd, w) - nd.phi) * endHalf(far)), nd.turn, R, nd.way * (nd.from + HORN_LEN * far), out);
      }
      const ray = rayOf(sides, at.P);
      if (ray.u < ON_RIM) even(at.P, q); else rim(ray.sd, ray.dth, q);
      const turn = best.low + (best.up - best.low) * q[1], phi = s * q[0], z0 = foot(phi + turn);
      return goes(phi, turn, R, z0 + (top(phi + turn) - z0) * q[1], out);
    }, { past: pastEnd(needles), round }),
  };
}

// ---- plates --------------------------------------------------------------------------------------------------------------

/**
 * The page's plate as the stage draws it (gl3-mesh.js, emitPlate), read off its mesh, so that nothing of its shape is
 * written down again here: the dome, the mouths and the horns at its corners at infinity, the cone points, the skirts
 * of its half funnels. Its own plane is (u, v), the picture's right and up from the plate's middle.
 *   lift(u, v)    how high the sheet stands over (u, v), its topmost there; the red rims are no part of it
 *   skirts        of each half funnel, in the order the plate has them: (s, t, q) puts into q = [u, v, height] the
 *                 place s of the way along its mouth (0 the mouth's start, 1 its end) and t of the way out (rim.js, skirtOf)
 */
export function plateFace(pose, p, { U, V, N }) {
  const { verts, idx } = buildExtendedMesh({ pieces: [p] }), n = verts.length / 12, X = new Float64Array(3 * n);
  for (let v = 0; v < n; v++) {
    const a = verts[12 * v] - p.c[0], b = verts[12 * v + 1] - p.c[1], c = verts[12 * v + 2] - p.c[2];
    X[3 * v] = a * U[0] + b * U[1] + c * U[2]; X[3 * v + 1] = a * V[0] + b * V[1] + c * V[2]; X[3 * v + 2] = a * N[0] + b * N[1] + c * N[2];
  }
  // (the mesh's last number at a point says what it is: 3 a line of the figure, a red rim or a cuff)
  const kind = (v) => verts[12 * v + 11];
  // the sheet's triangles, in boxes over the plane
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let v = 0; v < n; v++) { u0 = Math.min(u0, X[3 * v]); u1 = Math.max(u1, X[3 * v]); v0 = Math.min(v0, X[3 * v + 1]); v1 = Math.max(v1, X[3 * v + 1]); }
  const G = 48, ku = G / (u1 - u0 || 1), kv = G / (v1 - v0 || 1), boxes = Array.from({ length: G * G }, () => []);
  const box = (x, y) => [Math.max(0, Math.min(G - 1, Math.floor((x - u0) * ku))), Math.max(0, Math.min(G - 1, Math.floor((y - v0) * kv)))];
  for (let i = 0; i < idx.length; i += 3) {
    const a = 3 * idx[i], b = 3 * idx[i + 1], c = 3 * idx[i + 2];
    if (kind(a / 3) === 3) continue;
    const det = (X[b] - X[a]) * (X[c + 1] - X[a + 1]) - (X[b + 1] - X[a + 1]) * (X[c] - X[a]);
    if (Math.abs(det) < 1e-14) continue;
    const lo = box(Math.min(X[a], X[b], X[c]), Math.min(X[a + 1], X[b + 1], X[c + 1])), hi = box(Math.max(X[a], X[b], X[c]), Math.max(X[a + 1], X[b + 1], X[c + 1]));
    for (let y = lo[1]; y <= hi[1]; y++) for (let x = lo[0]; x <= hi[0]; x++) boxes[y * G + x].push(a, b, c);
  }
  const over = (u, v) => {
    const [bx, by] = box(u, v), L = boxes[by * G + bx];
    let h = -Infinity;
    for (let i = 0; i < L.length; i += 3) {
      const a = L[i], b = L[i + 1], c = L[i + 2], bu = X[b] - X[a], bw = X[b + 1] - X[a + 1], cu = X[c] - X[a], cw = X[c + 1] - X[a + 1], du = u - X[a], dw = v - X[a + 1], det = bu * cw - bw * cu;
      const s = (du * cw - dw * cu) / det, t = (bu * dw - bw * du) / det;
      if (s < -1e-6 || t < -1e-6 || s + t > 1 + 1e-6) continue;
      h = Math.max(h, X[a + 2] + s * (X[b + 2] - X[a + 2]) + t * (X[c + 2] - X[a + 2]));
    }
    return h;
  };
  // (a point of the rim may lie a rounding outside: it is looked for a little nearer the middle)
  const lift = (u, v) => { for (const k of [1, 0.9999, 0.999, 0.99, 0.97]) { const h = over(k * u, k * v); if (h > -Infinity) return h; } return 0; };
  const skirts = (p.plate.halfFunnels || []).map((hf) => {
    const skirt = skirtOf(hf);
    return (a, t, q) => {
      const out = hf.R_hf + skirt.long * clampNum(t, 0, 1), side = (2 * clampNum(a, 0, 1) - 1) * skirt.at(clampNum(t, 0, 1));
      q[0] = out * hf.rHat[0] + side * hf.tHat[0]; q[1] = out * hf.rHat[1] + side * hf.tHat[1]; q[2] = lift(q[0], q[1]);
      return q;
    };
  });
  return { skirts, lift };
}
/** The rim of a plate from the contour's point i0 to its point i1, the way the contour goes (`round`: once round where they are one): (f, q) puts the place a share f of the way along into q = [u, v, height]. */
function rimRun(contour, i0, i1, round = false) {
  const n = contour.length, P = [contour[i0]], L = [0];
  for (let i = i0; i !== i1 || (round && P.length === 1); ) { i = (i + 1) % n; const q = contour[i], a = P[P.length - 1]; P.push(q); L.push(L[L.length - 1] + Math.hypot(q.u - a.u, q.v - a.v)); }
  const all = L[L.length - 1];
  return (f, q) => {
    const x = clampNum(f, 0, 1) * all;
    let i = 0;
    while (i < P.length - 2 && L[i + 1] < x) i++;
    const d = L[i + 1] - L[i], g = d > 0 ? (x - L[i]) / d : 0;
    q[0] = P[i].u + (P[i + 1].u - P[i].u) * g; q[1] = P[i].v + (P[i + 1].v - P[i].v) * g; q[2] = (P[i].h || 0) + ((P[i + 1].h || 0) - (P[i].h || 0)) * g;
    return q;
  };
}

/**
 * A plate of mirrors that runs on through half funnels, ∗|∗|∗. In The Folding it is the cell T itself, one leaf, its
 * sides by turns a mirror and a waist with a collar beyond; on the page a plate whose rim is by turns a mirror and a
 * mouth with a skirt. Each mirror starts on a mirror of the rim, each waist on a mouth, each collar on its skirt.
 */
export function skirtsPlan(scene, pose, frame) {
  const p = pose.pieces.length === 1 ? pose.pieces[0] : null, pl = p && p.plate, hfs = (pl && pl.halfFunnels) || [], cell = hfs.length ? cellOf(scene.hyp) : null;
  if (!cell || pl.round || pl.hemisphere || (pl.cornerPts || []).length || (pl.interiorCones || []).length || !pl.contour) return null;
  const { k, sides } = cell, n = hfs.length, first = cell.open(0) ? 0 : 1;
  if (k !== 2 * n) return null;
  for (let j = 0; j < k; j++) if (cell.glued(j) || cell.feature(j) || cell.open(j) !== (j % 2 === first % 2)) return null;
  const face = plateFace(pose, p, frame);
  if (!face || face.skirts.length !== n) return null;
  // the runs of the plate's rim, the way it goes round: mouth, mirror, mouth ...; T's the same way, from its first waist
  const run = [];
  hfs.forEach((h, i) => { run.push(rimRun(pl.contour, h.mouthStart, h.mouthEnd), rimRun(pl.contour, h.mouthEnd, hfs[(i + 1) % n].mouthStart)); });
  const { U, V, N } = frame, waists = sides.filter((sd, j) => cell.open(j)), at = { P: [0, 0, 0], Q: [0, 0, 0], f: 0 }, q = [0, 0, 0];
  const rim = (sd, dth, o) => run[(sides.indexOf(sd) - first + k) % k](shareAt(sd, dth), o), even = evenWithin(ringOf(sides, rim));
  return {
    kind: 'plate', least: true,
    make: () => (x, y, z, side, out) => {
      paperOf(x, y, z, at);
      const col = inCollar(waists, at.P);
      if (col) face.skirts[waists.indexOf(col.sd)](col.tau, col.far, q);
      else {
        const ray = rayOf(sides, at.P);
        if (ray.u < ON_RIM) { even(at.P, q); q[2] = face.lift(q[0], q[1]); } else rim(ray.sd, ray.dth, q);
      }
      for (let i = 0; i < 3; i++) out[i] = p.c[i] + q[0] * U[i] + q[1] * V[i] + q[2] * N[i];
      return out;
    },
  };
}

/**
 * T as seen from the corner jC, where its cone point stands, or its cusp: a point of T is on one ray from there.
 *   turnOf(P)        which ray: 0 along the side after the corner, growing the way the corners go round T; `all` along the side before it
 *   hit(P, aim, X)   where the ray through P ends, into X, on aim = { n: a mirror's normal } or aim = { n1, n2, mouth }: the
 *                    mouth of a needle. -> the point's share of the way there
 * From a cusp the rays are the lines that come together there; it has a needle of its own, and a share is counted from that
 * needle's mouth: below 0 inside it. cusp: { xi, n1, n2, mouth }, of unfold-hyp.js.
 */
function seenFrom(cell, jC, cusp) {
  const { k, sides } = cell, after = sides[jC], before = sides[(jC + k - 1) % k], nA = after.n;
  if (!cusp) {
    const O = after.va, b = after.vb, g = form(b, O), e1 = unit([b[0] + g * O[0], b[1] + g * O[1], b[2] + g * O[2]]);
    const turnOf = (P) => Math.max(0, Math.atan2(form(P, nA), form(P, e1)));
    return {
      turnOf, all: turnOf(before.va),
      hit(P, aim, X) {
        const a = turnOf(P), ca = Math.cos(a), sa = Math.sin(a), E = [ca * e1[0] + sa * nA[0], ca * e1[1] + sa * nA[1], ca * e1[2] + sa * nA[2]];
        let far;
        if (aim.n) far = Math.atanh(clampNum(-form(O, aim.n) / Math.min(-1e-12, form(E, aim.n)), 0, 1 - 1e-12));
        else { const A = form(O, aim.n1) + form(O, aim.n2), B = form(E, aim.n1) + form(E, aim.n2), M = aim.mouth; far = Math.log(Math.max(1, (A - B) / (M + Math.sqrt(Math.max(0, M * M - A * A + B * B))))); }
        const ch = Math.cosh(far), sh = Math.sinh(far);
        for (let i = 0; i < 3; i++) X[i] = ch * O[i] + sh * E[i];
        return far > 1e-9 ? clampNum(Math.tanh(dist(O, P) / 2) / Math.tanh(far / 2), 0, 1) : 1;
      },
    };
  }
  const { xi, mouth } = cusp, nB = before.n, width = (P) => (form(P, nA) + form(P, nB)) / mouth;
  return {
    turnOf: (P) => { const a = Math.max(0, form(P, nA)), b = Math.max(0, form(P, nB)); return a + b > 1e-300 ? a / (a + b) : 0.5; }, all: 1,
    hit(P, aim, X) {
      // (the line's two ends are xi and Z; m: how far back toward xi along it, 1 at the point itself)
      const c = -form(xi, P), Z = [2 * c * P[0] - xi[0], 2 * c * P[1] - xi[1], 2 * c * P[2] - xi[2]];
      let m;
      if (aim.n) m = Math.sqrt(Math.max(1e-300, -form(Z, aim.n) / form(xi, aim.n)));
      else { const A = form(xi, aim.n1) + form(xi, aim.n2), B = form(Z, aim.n1) + form(Z, aim.n2), M = c * aim.mouth; m = (M + Math.sqrt(Math.max(0, M * M - A * B))) / A; }
      for (let i = 0; i < 3; i++) X[i] = (m * xi[i] + Z[i] / m) / (2 * c);
      const t = width(P), T = width(X);
      return T > 1 + 1e-9 ? Math.min(1, Math.log(Math.max(1e-300, t)) / Math.log(T)) : 1;
    },
  };
}

/**
 * The rim of a plate by its corners, the way the contour goes: [{ i, order, horn, run }], in turn. i: which of its
 * cornerPts it is; run(f, q): the mirror from that corner to the next. A corner at infinity is a gap in the rim with its
 * horn beyond (figure.js, hornsOf).
 */
function rimOfPlate(pl) {
  const C = pl.contour, n = C.length, cs = [];
  for (const [i, cp] of (pl.cornerPts || []).entries()) {
    let horn = null, at = -1, d = Infinity;
    if (cp.ideal) {
      for (const h of pl.horns || []) { const e = Math.hypot(h.mouth[0] - cp.u, h.mouth[1] - cp.v); if (e < d) { d = e; horn = h; } }
      if (!horn || !(horn.rows && horn.rows.length > 1 && horn.rows.every((w) => w.a && w.b))) return null;
      cs.push({ i, order: cp.order, horn, into: horn.gap, from: (horn.gap + 1) % n });
      continue;
    }
    C.forEach((q, j) => { const e = Math.hypot(q.u - cp.u, q.v - cp.v); if (e < d) { d = e; at = j; } });
    cs.push({ i, order: cp.order, horn, into: at, from: at });
  }
  cs.sort((a, b) => a.into - b.into);
  cs.forEach((c, i) => { c.run = rimRun(C, c.from, cs[(i + 1) % cs.length].into, true); });
  return cs;
}
/**
 * The way up an open end of the plate (open-end.js, hornsOf), for a needle of the sheet, by the length of both: the needle
 * goes down to `long` of its mouth's width, the end runs out with some room left.
 * -> (t, x, q): where the needle is t as wide as its mouth, x of the way across from the end's first side to its second,
 * into q = [u, v]; -> whether that is on one of the two sides, which stand in the plane of the mirrors.
 */
function upHorn(horn, long) {
  const R = horn.rows, last = R.length - 1;
  return (t, x, q) => {
    const s = last * downIn(t, long), i = Math.min(last - 1, Math.floor(s)), f = s - i, a = R[i], b = R[i + 1], near = EDGE / Math.max(EDGE, t), side = x < near || x > 1 - near;
    if (side) x = Math.round(x);
    for (let m = 0; m < 2; m++) { const e0 = a.a[m] + (b.a[m] - a.a[m]) * f, e1 = a.b[m] + (b.b[m] - a.b[m]) * f; q[m] = e0 + (e1 - e0) * x; }
    return side;
  };
}
/** Within this of an end's side a point is on it, at the needle's mouth, and further down by as much more as the needle is thinner: the sheet's points are single precision numbers. */
const EDGE = 1e-4;

/**
 * A plate of mirrors, ∗237 or ∗∞∞∞. The closed sheet is the cell T itself, one leaf, its corners on the plate's
 * (unfold.js, placeOnFigure: the place is its own), and each mirror of T starts on the plate's, by its share of the way
 * along; the rest of the sheet goes by the way its rim goes: each point by the mean of the ways of the places round it,
 * each by how near it is.
 *
 * A corner at infinity is a needle of T and a horn of the plate: a mirror that runs there is measured to the needle's
 * mouth, and the needle starts at the mouth of the horn and goes up it, by the length of both. (The sheet stood between the
 * horns' mouths, a needle thin where a mouth is wide, over less than half of the figure, which then paled round it: a
 * fade of two shapes by another name. And ∗288's mirrors, laid by sectors of the plate, stood beside the plate's.)
 *   onto(cls)   which of the plate's cornerPts the corner cls of T stands on
 *   toWorld     the place's
 */
export function mirrorsStart(scene, pose, face, { U, V, N }, onto, toWorld) {
  const p = pose.pieces[0], pl = p.plate, cell = cellOf(scene.hyp);
  if (!cell || (pl.halfFunnels || []).length || (pl.interiorCones || []).length) return null;
  const { k, sides } = cell, rim = rimOfPlate(pl), first = rim ? rim.findIndex((c) => c.i === onto(cell.bv[0])) : -1, on = (j) => rim[(first + j) % k];
  if (first < 0 || rim.length !== k) return null;
  for (let j = 0; j < k; j++) if (on(j).i !== onto(cell.bv[j]) || !!on(j).horn !== cell.ideal(j)) return null;
  const needles = cell.needlesOn({ side: 0, sides: k });
  howDeep(scene, needles).forEach((long, i) => { const nd = needles[i]; nd.long = long; nd.up = long > 0 && long < 1 ? upHorn(on(nd.q).horn, long) : null; });
  if (needles.some((nd) => !nd.up)) return null;
  const W = [0, 0, 0], q = [0, 0, 0], at = { P: [0, 0, 0], Q: [0, 0, 0], f: 0 }, rimAt = (sd, dth, o) => on(sides.indexOf(sd)).run(shareAt(sd, dth), o);
  /** Where a point of the paper is on the plate's plane when the leg has ended, into W = [u, v]. */
  const ends = (x, y) => { toWorld([x, y, 0], W); const a = W[0] - p.c[0], b = W[1] - p.c[1], c = W[2] - p.c[2]; W[0] = a * U[0] + b * U[1] + c * U[2]; W[1] = a * V[0] + b * V[1] + c * V[2]; return W; };
  const way = (o, P) => { const w = ends(P[0] / (1 + P[2]), P[1] / (1 + P[2])); o[0] -= w[0]; o[1] -= w[1]; };
  const even = evenWithin(ringOf(sides, (sd, dth, o, P) => { rimAt(sd, dth, o); way(o, P); }, needles, (nd, w, o, P) => { nd.up(1, w, o); way(o, P); }));
  return Object.assign((x, y, z, side, out) => {
    paperOf(x, y, z, at);
    const nd = needles.find((e) => inNeedle(e, at).t < 1);
    let h = null;
    if (nd) { const { t, w } = inNeedle(nd, at); if (nd.up(t, w, q)) h = 0; }
    else {
      const ray = rayOf(sides, at.P);
      if (ray.u < ON_RIM) { even(at.P, q); const w = ends(x, y); q[0] += w[0]; q[1] += w[1]; } else { rimAt(ray.sd, ray.dth, q); h = q[2]; }
    }
    if (h === null) h = face.lift(q[0], q[1]);
    for (let i = 0; i < 3; i++) out[i] = p.c[i] + q[0] * U[i] + q[1] * V[i] + h * N[i];
    return out;
  }, { past: pastEnd(needles) });
}

/**
 * A cone point in a mirror with corners, on a plate, where the one or some of the others are at infinity: 3∗∞, 2∗∞∞,
 * ∞∗2. (With none at infinity: unfold.js, conePlateHyp, whose motion this is.) The closed sheet is the cell T twice
 * over, joined along the two sides that meet at the cone point and open along the mirror, which is the rest of its rim.
 * Each leaf starts on half of the plate, and the plate closes like a book. A point goes by the ray it is on from the
 * cone point: where the ray ends on the mirror, by the length along it, is where it ends on the plate's rim.
 *
 * A corner at infinity is a needle of the sheet and a horn of the plate. A mirror that runs there is measured to the
 * needle's mouth, the needle's mouth goes across the horn's, and the needle up the horn by the length of both. A cusp is
 * a needle too, and goes up the plate's spike by its width.
 */
export function conedPlan(scene, pose, frame) {
  const p = pose.pieces.length === 1 ? pose.pieces[0] : null, pl = p && p.plate, ics = (pl && pl.interiorCones) || [], H = scene.hyp, cell = ics.length === 1 ? cellOf(H) : null;
  if (!cell || pl.round || !pl.contour || pl.contour.length < 3 || cell.mouths.length !== 1 || (pl.halfFunnels || []).length) return null;
  const { k, sides } = cell, run = cell.mouths[0], m = run.sides, jC = (run.side + m + 1) % k, cone = cell.feature(jC), ic = ics[0], far = cell.ideal(jC);
  if (m !== k - 2 || run.flare || !cone || cone.kind !== 'cone' || (far ? ic.order !== Infinity : ic.order !== cone.order)) return null;
  const rim = rimOfPlate(pl), n = rim ? rim.length : 0, face = n && n === run.corners.length ? plateFace(pose, p, frame) : null, cusp = far ? (H.cusps || []).find((c) => c.cls === cell.bv[jC]) : null;
  if (!face || (far && !cusp)) return null;
  // Where on the plate's rim the front leaf's run of mirrors begins, the corners of the rim counted: at a corner, or half way between two.
  const on = run.at.map((f, q) => cell.feature(run.side + q)), step = (q) => (n / 2) * run.at[q], mod = (i) => ((Math.round(i) % n) + n) % n;
  let begin = -1;
  for (let i = 0; i < n && begin < 0; i++) {
    const b = on[0] ? i : i + 0.5;
    if (on.every((f, q) => !f || [b + step(q), b - step(q)].every((c) => Math.abs(c - Math.round(c)) < 1e-6 && rim[mod(c)].order === (cell.ideal(run.side + q) ? Infinity : f.order)))) begin = b;
  }
  if (begin < 0) return null;
  // the needles at the mirror's corners, and how far down each goes
  const at = { P: [0, 0, 0], Q: [0, 0, 0], f: 0 }, X = [0, 0, 0], q = [0, 0, 0], needles = cell.needlesOn(run), long = howDeep(scene, cusp ? [...needles, cusp] : needles), deep = long[needles.length];
  if (long.some((x) => !(x > 0 && x < 1))) return null;
  needles.forEach((nd, i) => { nd.long = long[i]; });
  // what the rays from the cone point end on, in turn: the mirrors of the run, and between two that run to infinity the mouth of the needle there
  const eye = seenFrom(cell, jC, cusp), ends = [], needleAt = (c) => needles.find((nd) => nd.q === c) || null;
  for (let c = 0; c <= m; c++) {
    const nd = needleAt(c);
    if (nd) ends.push({ aim: nd, nd, upTo: c < m ? eye.turnOf(sides[(run.side + c) % k].va) : Infinity });
    if (c < m) ends.push({ aim: sides[(run.side + c) % k], c, upTo: needleAt(c + 1) || c < m - 1 ? eye.turnOf(sides[(run.side + c) % k].vb) : Infinity });
  }
  // each leaf's half of the plate: where its mirrors run, and which part of a horn its needle has: at either end of the run half of it
  const half = (s) => ({
    along: (c, f, o) => { const x0 = begin + s * step(c), x1 = begin + s * step(c + 1), e = Math.floor(Math.min(x0, x1) + 1e-6); return rim[mod(e)].run(x0 - e + (x1 - x0) * f, o); },
    horns: new Map(needles.map((nd) => {
      const w0 = nd.q === 0 ? 0.5 : 0, w1 = nd.q === m ? 0.5 : 1, up = upHorn(rim[mod(begin + s * step(nd.q))].horn, nd.long);
      return [nd, (t, w, o) => { const x = w0 + (w1 - w0) * w; return up(t, s > 0 ? x : 1 - x, o); }];
    })),
  });
  const halves = [half(-1), half(1)], { U, V, N } = frame;
  return {
    kind: 'cone-plate', least: true,
    make: () => Object.assign((x, y, z, side, out) => {
      const leaf = halves[side < 0 ? 0 : 1];
      paperOf(x, y, z, at);
      const deepIn = needles.find((nd) => inNeedle(nd, at).t < 1);
      let h = null;
      if (deepIn) { const { t, w } = inNeedle(deepIn, at); if (leaf.horns.get(deepIn)(t, w, q)) h = 0; }
      else {
        const a = eye.turnOf(at.P), end = ends.find((e) => a <= e.upTo) || ends[ends.length - 1];
        let r = eye.hit(at.P, end.aim, X);
        if (end.nd) { const b0 = Math.max(0, form(X, end.nd.n1)), b1 = Math.max(0, form(X, end.nd.n2)); leaf.horns.get(end.nd)(1, b0 + b1 > 1e-300 ? b0 / (b0 + b1) : 0.5, q); }
        else leaf.along(end.c, shareOf(end.aim, X), q);
        const du = q[0] - ic.u, dv = q[1] - ic.v;
        if (cusp) {
          // (within the cusp's own needle: up the plate's spike, its end at the spike's)
          const D = Math.hypot(du, dv) || 1, t = inNeedle(cusp, at).t;
          r = t < 1 ? (ic.r0 * Math.max(0, t - deep)) / (1 - deep) / D : (ic.r0 + (D - ic.r0) * Math.max(0, r)) / D;
        }
        if (!end.nd && r > ON_RIM) h = q[2];
        q[0] = ic.u + r * du; q[1] = ic.v + r * dv;
      }
      if (h === null) h = face.lift(q[0], q[1]);
      for (let i = 0; i < 3; i++) out[i] = p.c[i] + q[0] * U[i] + q[1] * V[i] + h * N[i];
      return out;
    }, { past: pastEnd(needles) }),
  };
}
