// skin-pillowcase.js — the painted figure of 22f, two cone points of order two and a funnel. Pure: no DOM, no WebGL.
//
// Two half-turns slide the hyperbolic plane along the line through their points, by twice the way from the one to the other. Their surface is a pillowcase: the line
// between the two points, doubled, is its closed end, and from there it runs on, wider and wider, without end. It has no core of a size that could be told, as the
// surfaces have whose funnels begin at a closed line of their own, so Unfold has no polygon for it, and skin-map.js no map. Its front is the half strip that stands on
// the line between the two points, and its back is the front's mirror image in that line.
//
// The page draws it as every surface with two cone points and a funnel: a round body, two spikes and a bell. So Unfold's closed sheet of another of those lies on it,
// with all its triangles. A point of that sheet is laid on the half strip by how far it is from the three sides of the sheet's cell, which is only near enough; then
// all of them are made even at once (skin-relax.js), for the Length that the page opens the surface with. At any other the strip is as much wider or narrower, and every point has its place on it. The neck of the bell is where the Pattern's tile of the surface ends (collars-h.js, stripHeight). The bell alone is
// laid by its own shape: it is a true funnel, and wears the print in proportion.
//
//   caseSheet(pose, { laid, feats })   the sheet on the page's figure, as tubeSheet has it (skin-open.js), or null. laid(scene, pose, feats): Unfold's sheet on a figure
//                                      (skin-sheet.js); feats: the surface's features
//   casePlaces(model, sheet)           the places of its points in the pattern's home frame, three numbers each

import { stripHeight } from './collars-h.js';
import { dist, mdot } from './hyp.js';
import { createSheet } from './skin-cut.js';
import { cellOf } from './skin-map.js';
import { createRelaxer } from './skin-relax.js';
import { buildUnfold } from './unfold.js';

/** Unfold's sheet that lies on the figure, and the order it takes both cone points to be of. */
const LIKE = 'h:3.3f', ORDER = 3;
/** The Length the page opens the surface with: twice the way from the one point to the other. And an edge of the sheet is no longer than so in the pattern (skin-sheet.js, LONGEST). */
const HOME = 2.4, LONGEST = 0.2;

export function* caseSheet(P, { laid, feats }) {
  const scene = buildUnfold(LIKE, { bare: true });
  yield;
  const on = scene && (yield* laid(scene, P, feats.map((f) => (f.kind === 'cone' ? { ...f, order: ORDER } : f))));
  const C = on && cellOf(scene), [{ c, ends }] = P.pieces, bell = ends.find((e) => e.bell);
  if (!C || !bell) return null;
  const { inCell, onLeaf } = stripOf(scene, C, on.featOf), cutting = createSheet(scene, on.pos);
  yield;
  cutting.refine((u, leaf, out) => { placeOf(onLeaf(inCell(u), leaf), HOME).forEach((x, k) => { out[k] = x; }); return out; }, LONGEST);
  yield;
  const { U: rows, piece, pos, tri: apart } = cutting.done(), n = piece.length, U = Array.from({ length: n }, (_, i) => rows.subarray(3 * i, 3 * i + 3)), at = new Float64Array(2 * n), still = [], onBell = (u) => inCell(u)[1] > 1 - 1e-6;
  // (round the bell a point is told by the bell's own shape: how far round, from the side of the first cone point over the front to that of the second, and how far out along it)
  const side = [bell.dir[2], 0, -bell.dir[0]], { dir } = ends.find((e) => e.f === 0), way = side[0] * dir[0] + side[2] * dir[2] > 0 ? 1 : -1;
  U.forEach((u, i) => {
    let spot = inCell(u);
    if (onBell(u)) {
      const v = [0, 1, 2].map((k) => pos[3 * i + k] - c[k]), x = way * (v[0] * side[0] + v[2] * side[2]), y = Math.abs(v[1]), wide = Math.hypot(x, y) / bell.rimR;
      // (at the neck itself the last digits of the figure's numbers would tell a way out)
      spot = [Math.atan2(y, x) / Math.PI, wide < 1.00001 ? 1 : 1 + Math.acosh(wide)];
      still.push(i);
    }
    at.set(onLeaf(spot, piece[i]), 2 * i);
  });
  const tri = oneNeck(apart, still.filter((i) => at[2 * i + 1] === 1), (i) => at[2 * i]);
  yield;
  const relaxer = yield* createRelaxer({ pos, tri, sewn: petalsSewn({ U, piece, tri }, C.words.findIndex((w) => !w.length), onBell), still });
  relaxer.weld(pos);
  yield;
  const lay = (L) => { const out = new Float64Array(pos.length); for (let i = 0; i < n; i++) out.set(placeOf([at[2 * i], at[2 * i + 1]], L), 3 * i); return out; }, rest = yield* relaxer.settle(lay(HOME));
  for (let i = 0; i < n; i++) at.set(spotOf(rest.subarray(3 * i, 3 * i + 3), HOME), 2 * i);
  return { ...on, tube: '22f', scene: null, pos, tri: relaxer.drawn(), norm: relaxer.normals(), piece, lay };
}

/**
 * The place in the home frame, whose first axis is the line through the two points and whose middle is between them. x: along that line, in ways from the one to the other; far: out from it, to 1 at the neck, and as many
 * units more as it is on along the bell.
 */
function placeOf([x, far], L) {
  const neck = stripHeight(L), out = Math.abs(far), y = Math.sign(far) * (out < 1 ? out * neck : neck + out - 1), a = (x * L) / 2, h = Math.cosh(y);
  return [h * Math.sinh(a), Math.sinh(y), h * Math.cosh(a)];
}
/** And back: [x, far] of a place in the home frame. */
function spotOf([p, q, r], L) { const neck = stripHeight(L), y = Math.asinh(q), out = Math.abs(y); return [(2 * Math.atanh(p / r)) / L, Math.sign(y) * (out < neck ? out / neck : 1 + out - neck)]; }

/**
 * The half strip, as Unfold's sheet tells it. inCell(u): where the point u of the sheet's cell lies on it, [how much of the way from the first cone point to the second, how much of the way from there to the neck], near
 * enough; the sheet goes on past the cell, over the bell. onLeaf(spot, leaf): the spot on a leaf of the sheet, as [x, far] of placeOf: the front itself, or the back, the front's mirror image in the seam that the leaf
 * hangs on.
 */
function stripOf({ hyp }, C, featOf) {
  // (round the cell: the funnel, a cone point, the other one; and after each of them the seam to the next)
  const open = C.ends.findIndex((e) => e.kind === 'open'), [one, foot, two] = [0, 1, 2].map((k) => C.seamAt[(open + k) % 3]), first = (featOf(C.ends[(open + 1) % 3].cls) || {}).f === 0;
  const neck = C.normals[C.ends[open].side], inside = Math.sign(mdot(hyp.mesh.U.slice(0, 3), neck)) || 1, off = (u, s) => Math.abs(mdot(u, C.normals[s])), left = first ? one : two;
  return {
    inCell(u) {
      const a = off(u, one), b = off(u, two), under = off(u, foot), over = inside * mdot(u, neck), t = a / (a + b);
      return [first ? t : 1 - t, over > 0 ? under / (under + over) : 1];
    },
    onLeaf([t, out], leaf) {
      const x = t - 0.5, [seam] = C.words[leaf];
      return seam === undefined ? [x, out] : seam === foot ? [x, -out] : [(seam === left ? -1 : 1) - x, out];
    },
  };
}

/**
 * The triangles, with one row of points at the neck. Unfold's sheet has two there, the body's and the bell's, and they are not the same points: on a straight line of the pattern that does no harm, but this neck is
 * bent in it. So each triangle that has a piece of the neck is parted at the points of the other row, and two points in one place are one. neck: the points on it; along(i): how far along it the point i is.
 */
function oneNeck(tri, neck, along) {
  const row = [], same = new Map();
  for (const i of neck.slice().sort((a, b) => along(a) - along(b) || a - b)) { if (!row.length || along(i) - along(row[row.length - 1]) > 1e-6) row.push(i); same.set(i, row.length - 1); }
  const out = [];
  for (let t = 0; t < tri.length; t += 3) {
    const v = [tri[t], tri[t + 1], tri[t + 2]], k = [0, 1, 2].find((q) => same.has(v[q]) && same.has(v[(q + 1) % 3])), at = v.map((i) => (same.has(i) ? row[same.get(i)] : i));
    if (k === undefined || same.has(v[(k + 2) % 3])) { out.push(...at); continue; }
    const a = same.get(v[k]), b = same.get(v[(k + 1) % 3]), way = Math.sign(b - a);
    for (let j = a; j !== b; j += way) out.push(row[j], row[j + way], at[(k + 2) % 3]);
  }
  return tri.constructor.from(out);
}

/** The sheet is the front, and round it the back in petals, each on its own seam. Two petals meet where they have the same points of the cell: [{ a, b, turn }] (skin-relax.js). */
function petalsSewn({ U, piece, tri }, front, onBell) {
  const once = new Map(), n = U.length, rims = new Map(), sewn = [];
  for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = tri[t + k], b = tri[t + ((k + 1) % 3)], key = Math.min(a, b) * n + Math.max(a, b);
    // (a point of a seam is listed with one of the two leaves that meet there)
    once.set(key, once.has(key) ? null : { a, b, leaf: [0, 1, 2].map((q) => piece[tri[t + q]]).find((p) => p !== front) });
  }
  // (what the bell wears stays where it is laid, so nothing of it is sewn)
  for (const e of once.values()) if (e && !(onBell(U[e.a]) && onBell(U[e.b]))) { if (!rims.has(e.leaf)) rims.set(e.leaf, new Set()); rims.get(e.leaf).add(e.a).add(e.b); }
  const leaves = [...rims.keys()];
  leaves.forEach((p, k) => leaves.slice(k + 1).forEach((q) => {
    const a = [], b = [];
    for (const i of rims.get(p)) for (const j of rims.get(q)) if (dist(U[i], U[j]) < 1e-5) { a.push(i); b.push(j); }
    if (a.length > 1) sewn.push({ a, b, turn: 1 });
  }));
  return sewn;
}

export const casePlaces = ({ st }, { lay }) => lay(st.cuts[1].len);
