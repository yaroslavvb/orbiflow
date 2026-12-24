// body-open.js — the closed shape of a surface that he has cut or slid (body-figure.js), as Unfold opens it (open-unfold.js). Pure: no DOM, no WebGL.
//
// Unfold lays a surface's tile out by two things that each point of its closed shape knows. One is where the point lies in the pattern, all of them in one sheet: the body
// has it for whatever he has cut and slid (body-map.js). The other is where it lies in the cell that the tile is made of, by whose straight lines the front is cut into
// petals (open-sheet.js). That goes with the spot on the shape alone: so it is read off the shape that the surface opens with, there where each triangle of the body
// lies. A surface that he has cut opens like the one he found, and in the pattern that it wears.
//
// A figure with a cross-cap has a sheet of its own, which is no cell and its mirror images (skin-cross.js): that one opens by its places alone, and so does its body.
//
//   openedAs(body, shape, places)   in steps (in-steps.js) -> `shape` (printed-unfold.js) with the body as its mesh: { pos, norm, tri, places, cellAt, piece, fade }; null where the
//                      body lies off that shape. places: where the body's points lie in the pattern, in one lift (body-map.js, placesOf)
//   placesOn(body, places)          those of that mesh's points: a point at a handle's waist is there twice, for the cell has the waist's two sides apart

import { printedUnfold } from './printed-unfold.js';

/** A triangle is looked for from the box of space that a point is in: so wide are the boxes, as shares of the body's size; and so far over its side a point still counts as in it. */
const BOX = 0.05, OVER = 0.004;
/** Two places in the cell are one where they lie so near each other. (The body's points may stand a hair off the drawing's triangles, and two triangles tell such a point a hair apart; the two sides of a waist are far from each other) */
const ONE = 1e-2;

/** Of a closed mesh the triangle that a point on it lies in, or a hair off it: (x, y, z) -> its first corner's number in tri; −1 where there is none near. */
function finder({ pos, tri }, size) {
  const box = BOX * size, over = OVER * size, cells = new Map(), key = (a, b, c) => ((a + 512) * 1024 + b + 512) * 1024 + c + 512;
  for (let j = 0; j < tri.length; j += 3) {
    const lo = [0, 0, 0], hi = [0, 0, 0];
    for (let k = 0; k < 3; k++) { const a = pos[3 * tri[j] + k], b = pos[3 * tri[j + 1] + k], c = pos[3 * tri[j + 2] + k]; lo[k] = Math.floor((Math.min(a, b, c) - over) / box); hi[k] = Math.floor((Math.max(a, b, c) + over) / box); }
    for (let a = lo[0]; a <= hi[0]; a++) for (let b = lo[1]; b <= hi[1]; b++) for (let c = lo[2]; c <= hi[2]; c++) { const q = key(a, b, c), l = cells.get(q); if (l) l.push(j); else cells.set(q, [j]); }
  }
  return (x, y, z) => {
    let best = -1, least = Infinity;
    for (const j of cells.get(key(Math.floor(x / box), Math.floor(y / box), Math.floor(z / box))) || []) {
      const [r, s, t] = sharesIn(pos, tri, j, x, y, z);
      if (r !== r) continue;
      // (the nearest point of the triangle, near enough: its shares, none of them under nought)
      const a = Math.max(0, r), b = Math.max(0, s), c = Math.max(0, t), sum = a + b + c, i = 3 * tri[j], u = 3 * tri[j + 1], v = 3 * tri[j + 2];
      const d = (x - (a * pos[i] + b * pos[u] + c * pos[v]) / sum) ** 2 + (y - (a * pos[i + 1] + b * pos[u + 1] + c * pos[v + 1]) / sum) ** 2 + (z - (a * pos[i + 2] + b * pos[u + 2] + c * pos[v + 2]) / sum) ** 2;
      if (d < least) { least = d; best = j; }
    }
    return best;
  };
}
/** The shares of a point in the triangle at j, or of where it stands over the triangle's plane; not numbers for a triangle of no size. */
function sharesIn(pos, tri, j, x, y, z) {
  const a = 3 * tri[j], b = 3 * tri[j + 1], c = 3 * tri[j + 2], ax = pos[a], ay = pos[a + 1], az = pos[a + 2];
  const ux = pos[b] - ax, uy = pos[b + 1] - ay, uz = pos[b + 2] - az, vx = pos[c] - ax, vy = pos[c + 1] - ay, vz = pos[c + 2] - az, px = x - ax, py = y - ay, pz = z - az;
  const uu = ux * ux + uy * uy + uz * uz, uv = ux * vx + uy * vy + uz * vz, vv = vx * vx + vy * vy + vz * vz, pu = px * ux + py * uy + pz * uz, pv = px * vx + py * vy + pz * vz, D = uu * vv - uv * uv;
  if (!(D > 1e-9 * uu * vv)) return [NaN, 0, 0];
  const s = (vv * pu - uv * pv) / D, t = (uu * pv - uv * pu) / D;
  return [1 - s - t, s, t];
}

const sheets = new WeakMap();
/**
 * The body as a sheet that has no cell: each point that a triangle of it has, once (the others have no place in the pattern), with the leaf of the drawing's sheet that it is on. A triangle at the crease
 * between two leaves has points that are counted to the other one: the corner that stands farthest to the front or to the back tells its own.
 */
function* ownSheetOf({ n, X, tri: T, base: { middle } }, { pos, tri: drawn }, its, find) {
  const of = [], piece = [], tri = new Uint32Array(T.length), number = new Int32Array(n).fill(-1), out = (v) => Math.abs(pos[3 * v + 1] - middle[1]);
  for (let f = 0; f < T.length; f += 3) {
    const v = [T[f], T[f + 1], T[f + 2]], j = find(...[0, 1, 2].map((q) => (X[3 * v[0] + q] + X[3 * v[1] + q] + X[3 * v[2] + q]) / 3));
    if (j < 0) return null;
    const leaf = its ? its[[drawn[j], drawn[j + 1], drawn[j + 2]].reduce((a, b) => (out(b) > out(a) ? b : a))] : 0;
    v.forEach((i, k) => { if (number[i] < 0) { number[i] = of.length; of.push(i); piece.push(leaf); } tri[f + k] = number[i]; });
    if (!(f % 1536)) yield;
  }
  return { of: Int32Array.from(of), tri, cellAt: null, piece: its && Int32Array.from(piece), fade: null };
}
/** The body as a sheet of the cell's: { of (for each of its points the body's), tri, cellAt, piece, fade }, the body's own points first and with their own numbers; kept with the body. */
function* sheetOf(body) {
  if (sheets.has(body)) return sheets.get(body);
  const { n, X, twin, tri: T, base: { home, size } } = body, m = printedUnfold(home).mesh.at(1);
  // (the drawing's own mesh moves with its fold: it is read at once)
  const h = { pos: Float64Array.from(m.pos), tri: m.tri }, { cellAt: U, piece: its, fade: seen } = m, find = finder(h, size);
  yield;
  if (!U) { const own = yield* ownSheetOf(body, h, its, find); if (own) sheets.set(body, own); return own; }
  const of = Array.from({ length: n }, (_, i) => i), cellAt = new Array(3 * n).fill(NaN), piece = new Array(n).fill(0), fade = seen ? new Array(n).fill(1) : null, tri = new Uint32Array(T.length), more = new Map();
  // (all the points that stand at one spot have one place there, to the last digit: spots)
  const spots = new Map(), one = (a, b) => { const x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2]; return x * x + y * y - z * z < ONE * ONE; };
  let ok = true;
  /** The number of the body's point i as the triangle j of the drawing has it. */
  function pointIn(i, j) {
    const x = X[3 * i], y = X[3 * i + 1], z = X[3 * i + 2], w = sharesIn(h.pos, h.tri, j, x, y, z), v = [h.tri[j], h.tri[j + 1], h.tri[j + 2]], p = [0, 0, 0];
    for (let k = 0; k < 3; k++) for (let q = 0; q < 3; q++) p[q] += w[k] * U[3 * v[k] + q];
    const l = p[2] * p[2] - p[0] * p[0] - p[1] * p[1];
    if (!(l > 0)) { ok = false; return i; }
    for (let q = 0; q < 3; q++) p[q] /= Math.sqrt(l);
    const known = spots.get(twin[i]) || [], at = known.find((s) => one(s, p)) || p, is = (k) => cellAt[3 * k] === at[0] && cellAt[3 * k + 1] === at[1] && cellAt[3 * k + 2] === at[2];
    if (at === p) { known.push(p); spots.set(twin[i], known); }
    let k = i;
    if (cellAt[3 * i] === cellAt[3 * i]) {
      if (is(i)) return i;
      const l = more.get(i) || [], had = l.find(is);
      if (had !== undefined) return had;
      k = of.length; of.push(i); l.push(k); more.set(i, l);
    }
    for (let q = 0; q < 3; q++) cellAt[3 * k + q] = at[q];
    piece[k] = its[v[0]] === its[v[1]] || its[v[0]] === its[v[2]] ? its[v[0]] : its[v[1]];
    if (fade) fade[k] = Math.max(0, Math.min(1, w[0] * seen[v[0]] + w[1] * seen[v[1]] + w[2] * seen[v[2]]));
    return k;
  }
  for (let f = 0; f < T.length; f += 3) {
    const a = T[f], b = T[f + 1], c = T[f + 2], j = find((X[3 * a] + X[3 * b] + X[3 * c]) / 3, (X[3 * a + 1] + X[3 * b + 1] + X[3 * c + 1]) / 3, (X[3 * a + 2] + X[3 * b + 2] + X[3 * c + 2]) / 3);
    if (j < 0) return null;
    tri[f] = pointIn(a, j); tri[f + 1] = pointIn(b, j); tri[f + 2] = pointIn(c, j);
    if (!(f % 1536)) yield;
  }
  if (!ok) return null;
  const out = { of: Int32Array.from(of), tri, cellAt: Float64Array.from(cellAt, (v) => (v === v ? v : 0)), piece: Int32Array.from(piece), fade: fade && Float32Array.from(fade) };
  sheets.set(body, out);
  return out;
}

const threes = (of, A, Kind) => { const out = new Kind(3 * of.length); for (let i = 0; i < of.length; i++) for (let k = 0; k < 3; k++) out[3 * i + k] = A[3 * of[i] + k]; return out; };
export const placesOn = (body, places) => { const sheet = sheets.get(body); return sheet ? threes(sheet.of, places, Float64Array) : places; };

export function* openedAs(body, shape, places) {
  const sheet = yield* sheetOf(body);
  if (!sheet) return null;
  const { of, tri, cellAt, piece, fade } = sheet, mesh = { pos: threes(of, body.X, Float64Array), norm: threes(of, body.N, Float64Array), tri, places: placesOn(body, places), cellAt, piece, fade };
  return { ...shape, mesh: { at: () => mesh } };
}
