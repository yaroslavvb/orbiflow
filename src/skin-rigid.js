// skin-rigid.js — where a point of Unfold's tile lies in the pattern of a flat or a spherical surface. Pure: no DOM, no WebGL.
//
// Unfold and the page each write the group of such a surface down in coordinates of their own. The tile of the one is a piece of
// surface for the other as soon as it is moved by a motion that carries the one group onto the other: a turn of the sphere, or, in
// the plane, a turn, a slide and the stretch that the surface's Length asks for. The motion is found, not told: of the finitely many
// that carry generators onto elements of their own kind, those that carry the whole group are kept, and of these the one that lays
// each marked point of the tile on the feature it stands on in the page's figure, stretches the least and turns nothing over.
// (skin-map.js is the same for hyperbolic surfaces, whose tile and pattern differ in shape.)
//
//   flatMap(model, scene, featOf, as)   -> { M: [a, b, x, c, d, y], steps, at } | null    the tile's (x, y) in the pattern's model coordinates; `as`: the
//                                    answer for the same surface at another Length, to be followed, so that a slider stretches the print and never turns it
//   roundMap(model, scene, featOf)   -> 3 x 3 | null    the tile's unit vectors in the sphere's own frame
//   overIn(model, p)                 -> 3 x 3 | null    the motion of the pattern, on either, that turns it over and leaves the place p nearest where it is
//   featOf(cls)   the page's feature (its number) that the class cls of the tile's marked points stands on, or undefined

import { modelOfEuclid } from './euclid-model.js';
import { flatDomain } from './fluid-domain-flat.js';
import { sphereGroup, sceneSphere } from './sphere.js';
import { apply, det, mul, I3 } from './hyp.js';
import { cross3, dot3, norm3, transpose3 } from './gl-math.js';

const EPS = 1e-5;
const near = (a, b) => Math.abs(a - b) < EPS;
const whole = (x) => Math.abs(x - Math.round(x)) < EPS;

// ---- the plane ----------------------------------------------------------------------------------------------------------

/** The elements of the pattern's group up to its steps, as [a, b, x, c, d, y], with the two steps. */
function patternOf(model) {
  const d = flatDomain(model, '', false, null);
  if (!d || d.frieze || d.rosette) return null;
  // (the steps that 2222's own Length and Twist say, where the domain has the shortest two: those are others from one Length to the next, and at Length 2 and Twist 1/4 the print jumped
  // on the figure, onto its own mirror image, which no tile of the pattern shows when it is laid open)
  const [a, b, c, e] = d.gaussU || [1, 0, 0, 1], k = a * e - b * c, own = (x, y) => [x * d.e1[0] + y * d.e2[0], x * d.e1[1] + y * d.e2[1]];
  return { v1: own(e / k, -c / k), v2: own(-b / k, a / k), reps: d.syms.map(({ A, t }) => [A[0], A[1], t[0] * d.e1[0] + t[1] * d.e2[0], A[2], A[3], t[0] * d.e1[1] + t[1] * d.e2[1]]) };
}
/** Is (x, y) a whole number of steps? */
function isStep({ v1, v2 }, x, y) { const k = v1[0] * v2[1] - v1[1] * v2[0]; return whole((x * v2[1] - y * v2[0]) / k) && whole((v1[0] * y - v1[1] * x) / k); }

/** The shifts t for which x → A x + t carries each of the tile's elements onto an element of the pattern's: `pairs` of them, [the tile's, A R A⁻¹ and A τ; the pattern's]. */
function shiftsOf(P, pairs) {
  // (I − S) t = σ − A τ, up to a step: with a turn among them one of a few points, with mirrors and glides alone a line, whose nearest point is taken
  const rows = pairs.map(([Atau, s]) => ({ m: [1 - s[0], -s[1], -s[3], 1 - s[4]], b: [s[2] - Atau[0], s[5] - Atau[1]] })), out = [];
  const turn = rows.find((r) => Math.abs(r.m[0] * r.m[3] - r.m[1] * r.m[2]) > 1e-6), flips = rows.filter((r) => Math.abs(r.m[0]) + Math.abs(r.m[1]) + Math.abs(r.m[2]) + Math.abs(r.m[3]) > 1e-6);
  const first = turn || flips[0];
  if (!first) return [[0, 0]];
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
    const b = [first.b[0] + i * P.v1[0] + j * P.v2[0], first.b[1] + i * P.v1[1] + j * P.v2[1]], [a, c, e, f] = first.m, k = a * f - c * e;
    // (a mirror's matrix is twice the projection on its normal: half of the shift's own share along that)
    const t = turn ? [(f * b[0] - c * b[1]) / k, (a * b[1] - e * b[0]) / k] : [(a * b[0] + c * b[1]) / 4, (e * b[0] + f * b[1]) / 4];
    if (rows.every((r) => isStep(P, r.m[0] * t[0] + r.m[1] * t[1] - r.b[0], r.m[2] * t[0] + r.m[3] * t[1] - r.b[1]))) out.push(t);
  }
  return out;
}

/** How far a matrix is from a turn and a scale: the logarithm of how much longer it makes one direction than another. */
function stretchOf([a, b, c, d]) { const p = Math.hypot(a + d, b - c) / 2, q = Math.hypot(a - d, b + c) / 2; return Math.log((p + q) / Math.max(1e-9, Math.abs(p - q))); }

export function flatMap(model, scene, featOf = () => undefined, as = null) {
  const T = scene.group, P = patternOf(model);
  if (!T || !T.reps || !P || T.reps.length !== P.reps.length) return null;
  const sites = model.euclid ? modelOfEuclid(model.st).pointSites || [] : [];
  const k = T.e1[0] * T.e2[1] - T.e1[1] * T.e2[0], steps = [];
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (i || j) steps.push({ i, j, x: i * P.v1[0] + j * P.v2[0], y: i * P.v1[1] + j * P.v2[1] });
  let best = null;
  for (const p of steps) for (const q of steps) {
    if (Math.abs(p.i * q.j - p.j * q.i) !== 1 || (as && [p.i, p.j, q.i, q.j].some((x, n) => x !== as.steps[n]))) continue;
    // (A carries the tile's steps e1, e2 to p and q)
    const A = [(p.x * T.e2[1] - q.x * T.e1[1]) / k, (q.x * T.e1[0] - p.x * T.e2[0]) / k, (p.y * T.e2[1] - q.y * T.e1[1]) / k, (q.y * T.e1[0] - p.y * T.e2[0]) / k];
    const D = A[0] * A[3] - A[1] * A[2], stretch = stretchOf(A);
    if (best && stretch > best.stretch + 0.02) continue;
    const taken = new Set(), pairs = [];
    for (const r of T.reps) {
      // A R A⁻¹
      const x = [A[0] * r.a + A[1] * r.c, A[0] * r.b + A[1] * r.d, A[2] * r.a + A[3] * r.c, A[2] * r.b + A[3] * r.d], c = [(x[0] * A[3] - x[1] * A[2]) / D, (x[1] * A[0] - x[0] * A[1]) / D, (x[2] * A[3] - x[3] * A[2]) / D, (x[3] * A[0] - x[2] * A[1]) / D];
      const s = P.reps.findIndex((g, n) => !taken.has(n) && near(g[0], c[0]) && near(g[1], c[1]) && near(g[3], c[2]) && near(g[4], c[3]));
      if (s < 0) break;
      taken.add(s); pairs.push([[A[0] * r.tx + A[1] * r.ty, A[2] * r.tx + A[3] * r.ty], P.reps[s]]);
    }
    if (pairs.length !== T.reps.length) continue;
    for (const t of shiftsOf(P, pairs)) {
      // each marked point on a point of the pattern of its own order, and on the feature it is on the figure
      let right = 0, sound = true;
      for (const c of sites.length ? scene.cones : []) {
        const x = A[0] * c.x + A[1] * c.y + t[0], y = A[2] * c.x + A[3] * c.y + t[1], on = sites.filter((s) => isStep(P, x - s.x, y - s.y));
        if (!on.length || !on.some((s) => s.order === c.order)) { sound = false; break; }
        if (on.some((s) => s.f === featOf(c.cls))) right++;
      }
      if (!sound) continue;
      const L = P.v1[0] * P.v2[1] - P.v1[1] * P.v2[0], at = [(t[0] * P.v2[1] - t[1] * P.v2[0]) / L, (P.v1[0] * t[1] - P.v1[1] * t[0]) / L];
      const cost = 4 * stretch - right / Math.max(1, scene.cones.length) + (D < 0 ? 0.25 : 0) + (as ? 100 * Math.hypot(at[0] - as.at[0], at[1] - as.at[1]) : 1e-3 * Math.hypot(t[0], t[1]));
      if (!best || cost < best.cost - 1e-9) best = { cost, stretch, M: [A[0], A[1], t[0], A[2], A[3], t[1]], steps: [p.i, p.j, q.i, q.j], at };
    }
  }
  return best;
}

// ---- the sphere ---------------------------------------------------------------------------------------------------------

/** What a motion of the sphere turns about, and what kind it is: { v, kind }; null for the motions that single out no line. */
function axisOf(M) {
  const s = det(M) < 0 ? -1 : 1, R = s < 0 ? M.map((x) => -x) : M, c = (R[0] + R[4] + R[8] - 1) / 2;
  if (c > 1 - 1e-9) return null;
  // (a column of R + Rᵀ + (1 − 2c) is along the axis)
  let v = null, most = 0;
  for (let j = 0; j < 3; j++) { const w = [R[j] + R[3 * j], R[3 + j] + R[3 * j + 1], R[6 + j] + R[3 * j + 2]]; w[j] += 1 - (R[0] + R[4] + R[8]); const l = Math.hypot(w[0], w[1], w[2]); if (l > most) { most = l; v = w; } }
  return most > 1e-6 ? { v: norm3(v), kind: `${s}:${Math.round(c * 1e5)}` } : null;
}
/** The frame with a along x and b in the plane of x and y. */
function frameOn(a, b) { const n = norm3(cross3(a, b)), c = cross3(n, a); return [a[0], c[0], n[0], a[1], c[1], n[1], a[2], c[2], n[2]]; }

export function roundMap(model, scene, featOf = () => undefined) {
  const W = scene.hyp && scene.hyp.W, G = W && W.G;
  if (!G || !G.els) return null;
  const T = G.els.filter((e) => !e.par).map((e) => e.M), P = sphereGroup(model.st).group, at = new Set(P.map((M) => M.map((x) => Math.round(x * 1e4)).join()));
  if (T.length !== P.length) return null;
  const has = (M) => { const r = M.map((x) => Math.round(x * 1e4)); return at.has(r.map((x) => x + 0).join()) || P.some((g) => g.every((x, j) => near(x, M[j]))); };
  const tAxes = T.map(axisOf).filter(Boolean), pAxes = P.map(axisOf).filter(Boolean);
  // two of the tile's axes that differ; with one alone (a turn's, a mirror's normal) the rest is free
  const a = tAxes[0], b = a && tAxes.find((x) => Math.abs(dot3(x.v, a.v)) < 1 - 1e-6);
  const frames = [];
  if (!a) frames.push(I3);
  else for (const p of pAxes) {
    if (p.kind !== a.kind) continue;
    for (const s of [1, -1]) {
      const v = p.v.map((x) => x * s);
      if (!b) { const side = Math.abs(v[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], mine = Math.abs(a.v[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]; frames.push(mul(frameOn(v, side), transpose3(frameOn(a.v, mine)))); continue; }
      for (const q of pAxes) for (const z of q.kind === b.kind ? [1, -1] : []) { const w = q.v.map((x) => x * z); if (near(dot3(v, w), dot3(a.v, b.v))) frames.push(mul(frameOn(v, w), transpose3(frameOn(a.v, b.v)))); }
    }
  }
  const marks = scene.cones || [], sites = sceneSphere({ ...model.st, view: I3.slice() }).cones, hands = P.some((M) => det(M) < 0), MIRROR = [1, 0, 0, 0, 1, 0, 0, 0, -1];
  let best = null;
  for (const F of frames) for (const flip of [0, 1]) {
    // (turned over: across the plane of the two axes, which leaves both where they are)
    const R = flip ? mul(F, a ? mul(mul(frameOn(a.v, b ? b.v : Math.abs(a.v[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]), MIRROR), transpose3(frameOn(a.v, b ? b.v : Math.abs(a.v[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]))) : MIRROR) : F, Ri = transpose3(R);
    let right = 0, sound = true;
    for (const c of marks) {
      const p = apply(R, c.q), on = sites.filter((s) => dot3(s.p, p) > 1 - 1e-6);
      if (on.length) { if (!on.some((s) => s.order === c.order)) { sound = false; break; } if (on.some((s) => s.f === featOf(c.cls))) right++; }
    }
    const cost = -right / Math.max(1, marks.length) + (flip ? (hands ? 0.05 : 2) : 0) - 0.01 * R[8];
    if (!sound || (best && cost >= best.cost - 1e-9) || !T.every((M) => has(mul(mul(R, M), Ri)))) continue;
    best = { cost, R };
  }
  return best && best.R;
}

/** Of all the motions of the pattern that turn it over, a mirror, a glide or the sphere's middle, the one that leaves the place p of the pattern's own frame nearest where it is. (null on a strip and a rosette, whose tiles are laid out by skin-open.js) */
export function overIn(model, p) {
  let best = null, least = Infinity;
  const take = (M, far) => { if (far < least - 1e-9) { least = far; best = M; } };
  if (model.kind === 'S') { for (const M of sphereGroup(model.st).group) if (det(M) < 0) take(M, -dot3(p, apply(M, p))); return best; }
  const P = patternOf(model);
  for (const [a, b, x, c, d, y] of P?.reps ?? []) if (a * d - b * c < 0) for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
    const u = x + i * P.v1[0] + j * P.v2[0], v = y + i * P.v1[1] + j * P.v2[1];
    take([a, b, u, c, d, v, 0, 0, 1], Math.hypot(a * p[0] + b * p[1] + u - p[0], c * p[0] + d * p[1] + v - p[1]));
  }
  return best;
}
