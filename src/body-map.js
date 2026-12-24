// body-map.js — where each point of a surface's closed body lies in the pattern of a model, whatever the model is cut by and at any Length and Twist.
//
// His ask of Wed 23 Dec 2026, 22:45: "One specific thing I'm curious about is if you can make it consistent with the Fenchel–Nielsen cuts. … Ideally, use
// the same shape, and the cut functionality works with it." A cut does not change the pattern, so it need not change the shape. The body keeps its form and
// its points. What a model changes is only which place of its pattern each point shows, and that goes by the model's own pairs of pants:
//
// THE REFERENCE. The pattern the surface opens with is told in the model's words (body-chain.js): its pants, its cuts, and what their Lengths and Twists are
// there. For that state the body's places are known (body-mesh.js). The mesh is cut along the sides of its hexagons, so that every triangle lies in one.
//
// THE MAP from the reference to the model is made hexagon by hexagon, as skin-map.js has it: a point keeps its Wachspress coordinates, lengths along a cut
// are kept in proportion, and a Twist slides along the cut, less and less with the way from it. The curves stay where they are on the body, and the print
// slides and stretches between them. For the reference itself it moves nothing.
//
// Pure: no DOM, no WebGL.
//
//   bodyFor(model)                  -> body | null          the body of a model whose cuts' history is not known: an address, a famous shape
//   bodyAfter(body, before, after)  -> body                 the body after a cut that he makes: every point keeps the place it has, so that nothing moves
//   fits(body, model)               -> is it still the body of this model: are its pairs of pants joined as they were?
//   placesOf(body, model, { uv, places, whole }) -> { uv, home, places }   the map: what a slider's step costs (see below)
//   standOn(body, model, whole)     -> { at(t), hexagons, home }  where the tiles of the sheet stand in the model's pattern
//
//   body  { n, X, N, P, tri, tile, triTile, twin, W, S, deep, tiles, polys, ref: { st, geo }, root, near, base }
//     X, N       each point and its outward normal; a point of a cut is there twice, once for either side
//     P          its place in the reference, about the middle of the sheet: far out a place has long numbers and says little with them
//     tri        the triangles; triTile: the hexagon each lies in, tile: one that each point lies in, as numbers of tiles.list
//     twin       for each point the first that is the same one of the body (over a sewn edge of the sheet, over a cut)
//     tiles      createTiles, below, about the same middle; ref: the reference's state and geometry
//     root       the tile that the root's own hexagon is taken to be, front side: it ties the sheet to the model's home frame
//     near       the tiles each piece may be told by (nearOnes, below); base: the closed body it was made from (body-mesh.js)

import { apply, dist, footOn, I3, inv, mcross, mdot, mul, unitLn, unitPt } from './hyp.js';
import { cloneState, geometry, keyOf, stepOf } from './tree.js';
import { likeCut } from './body-chain.js';
import { closedBody, createKnife, partedAt, sewn } from './body-mesh.js';

// ---- the tiles a sheet lies over ----------------------------------------------------------------------------------------

/**
 * The hexagons of a pattern that a walk has met, each known by the word of steps that leads to it from the first (tree.js, stepOf): such a word stands for
 * one tile whatever the Lengths and the Twists are. The first is the hexagon of the pants y, front (par 0) or back (1), and stands at M.
 *   list            [{ y, par, M, up, via }]: up, via: the tile it was first met from, and the step
 *   next(t)         the tiles round it: [{ id, via }]
 *   find(p, t)      the tile that holds the point p, looked for from the tile t
 *   beyond(t, p)    how far p is beyond the tile's farthest side (its sinh); 0 or less inside. An open funnel's waist is no side
 *   sheetOf(t)      its copy of the pair of pants, by a number: tiles that a walk over seams alone joins have the same
 */
export function createTiles(geo, y0, par0 = 0, M0 = I3) {
  const list = [], at = new Map(), of = [], { st } = geo;
  const top = (t) => { while (of[t] !== t) t = of[t] = of[of[t]]; return t; };
  const slot = (y, par, c, dx = 0, dy = 0) => `${y},${par},${Math.round((c[0] / c[2]) * 1e6) + dx},${Math.round((c[1] / c[2]) * 1e6) + dy}`;
  function add(y, par, M, up, via) {
    const c = apply(M, geo.hex[y].centre);
    // (its middle may be rounded either way)
    for (const dx of [0, -1, 1]) for (const dy of [0, -1, 1]) { const id = at.get(slot(y, par, c, dx, dy)); if (id !== undefined && dist(apply(list[id].M, geo.hex[y].centre), c) < 1e-4) return id; }
    const id = list.length, H = geo.hex[y], sides = [];
    for (const s of H.sides) if (s.chord === undefined && !(s.cuff !== undefined && st.cuts[st.pants[y][s.cuff].c].open)) sides.push(...apply(M, s.n));
    list.push({ y, par, M, up, via, next: null, sides: Float64Array.from(sides), flat: H.flat });
    of.push(id); at.set(slot(y, par, c), id);
    return id;
  }
  add(y0, par0, M0, -1, null);
  const next = (t) => (list[t].next ??= geo.nb[list[t].y][list[t].par].map((r) => {
    const id = add(r.y, r.par, mul(list[t].M, r.M), t, r.via);
    if (r.via.seam !== undefined) of[top(id)] = top(t);
    return { id, via: r.via };
  }));
  const beyond = (t, p) => {
    const { sides, flat } = list[t];
    // (a squeezed pair of pants, a segment, holds nothing; the way may lead through it)
    let far = flat ? 1e-6 : -Infinity;
    for (let k = 0; k < sides.length; k += 3) { const d = p[0] * sides[k] + p[1] * sides[k + 1] - p[2] * sides[k + 2]; if (d > far) far = d; }
    return far;
  };
  function find(p, t = 0, tol = 1e-10) {
    let d = beyond(t, p);
    for (let left = 400; left > 0 && d > tol; left--) {
      let best = -1, least = d;
      for (const { id } of next(t)) { const e = beyond(id, p); if (e < least - 1e-15) { least = e; best = id; } }
      if (best < 0) break;
      t = best; d = least;
    }
    if (d <= tol) return t;
    // (none of its neighbours is nearer: all round it, ring by ring, for the nearest)
    let best = t, least = d;
    const seen = new Set([t]), todo = [t];
    for (let k = 0; k < todo.length && k < 600 && least > 1e-7; k++) for (const { id } of next(todo[k])) if (!seen.has(id)) { seen.add(id); todo.push(id); const e = beyond(id, p); if (e < least) { least = e; best = id; } }
    return best;
  }
  return { geo, list, next, beyond, find, sheetOf: top };
}

// ---- one hexagon on the other -------------------------------------------------------------------------------------------

/**
 * A hexagon as a polygon: its lines counter-clockwise, their normals to the inside; its corners T, each as long as the sine of its angle, which is what
 * makes Wachspress' coordinates give back the point; `slots`: where a corner's weight is kept, two for each end (a cuff's in-foot and its out-foot; a
 * point takes the first), nought: how many are never used; cuffs: the sides that are cuffs, k their number, e the end, len their length.
 */
function polygonOf(H) {
  const sides = H.sides.filter((s) => s.chord === undefined), m = sides.length, lines = sides.map((s) => s.n.map((v) => -v)), slots = [], cuffs = [];
  const T = lines.map((n, k) => { const c = mcross(lines[(k + m - 1) % m], n); return c[2] < 0 ? c.map((v) => -v) : c; });
  sides.forEach((s, k) => {
    const before = sides[(k + m - 1) % m];
    if (s.cuff !== undefined) { cuffs.push({ e: s.cuff, k, len: H.end[s.cuff].len / 2, ch: Math.cosh(H.end[s.cuff].len / 2), sh: Math.sinh(H.end[s.cuff].len / 2) }); slots.push(2 * s.cuff); } else slots.push(before.cuff !== undefined ? 2 * before.cuff + 1 : 2 * ((s.seam + 1) % 3));
  });
  return { m, lines, T, slots, cuffs, nought: 6 - new Set(slots).size };
}
const _l = new Float64Array(8), _w = new Float64Array(8);
/**
 * The weights of the point q of a hexagon, by slots, in W from `at` on; and in S from `s` on, for each cuff, how much of the way along its side the point has
 * gone. (A point a little way out of the hexagon has a weight below nothing, and is given back as exactly.)
 */
function weigh({ m, lines, slots, cuffs }, q, W, at, S, s) {
  let total = 0;
  for (let k = 0; k < m; k++) _l[k] = mdot(q, lines[k]);
  for (let k = 0; k < m; k++) { let x = 1; for (let j = 0; j < m; j++) if (j !== k && j !== (k + m - 1) % m) x *= _l[j]; _w[k] = x; total += x; }
  if (!(total > 1e-280)) {
    // (on a corner, to the last bit of it)
    let best = 0;
    for (let k = 1; k < m; k++) if (_l[k] + _l[(k + m - 1) % m] < _l[best] + _l[(best + m - 1) % m]) best = k;
    for (let k = 0; k < m; k++) _w[k] = k === best ? 1 : 0;
    total = 1;
  }
  for (let k = 0; k < m; k++) W[at + slots[k]] = _w[k] / total;
  // (on a side only its two corners count, and their weighted sum is the point atanh(b sinh d / (a + b cosh d)) from the first)
  for (const { e, k, len, ch, sh } of cuffs) { const a = _w[k], b = _w[(k + 1) % m]; S[s + e] = a + b > 0 ? Math.atanh(Math.max(-1 + 1e-15, Math.min(1 - 1e-15, (b * sh) / (a + b * ch)))) / len : 0; }
}

/**
 * How far from a cut, into its pair of pants, a twist is felt: up to the nearest of the other ends and of the seam between them. As far as that the lines
 * at one distance from the cut run round it without meeting themselves, so that what stands on one can slide along it, and no two points meet.
 */
export function roomAt(H, i) {
  const end = H.end[i];
  if (end.kind !== 'cuff' || H.flat) return 0;
  const apart = (n) => Math.acosh(Math.max(1, Math.abs(mdot(end.n, n))));
  return Math.min(apart(H.w[i]), ...H.end.flatMap((e, j) => (j === i || e.kind === 'cusp' ? [] : [e.kind === 'cuff' ? apart(e.n) : Math.asinh(Math.abs(mdot(e.P, end.n)))])));
}
/** Has the cut a pair of pants on either side of it? (Not a mirror, a cross-cap, a funnel's waist.) */
export const isJoint = (c) => c.tw !== undefined && c.mir === undefined && c.cross === undefined && !c.open && c.crown === undefined && c.arc === undefined;

// ---- the body on its reference ------------------------------------------------------------------------------------------

/** A line of the pattern, whichever way its normal points. */
const sameLine = (a, b) => { const e = 1e-6 * (1 + Math.abs(a[2])); return (Math.abs(a[0] - b[0]) < e && Math.abs(a[1] - b[1]) < e && Math.abs(a[2] - b[2]) < e) || (Math.abs(a[0] + b[0]) < e && Math.abs(a[1] + b[1]) < e && Math.abs(a[2] + b[2]) < e); };
/** A product of motions made a motion again to the last digit: its columns square to each other and of length 1. */
function trueMotion(M) {
  const p = unitPt([M[2], M[5], M[8]]), a = [M[0], M[3], M[6]], d = mdot(a, p), u = unitLn(a.map((v, k) => v + d * p[k])), n = mcross(p, u), s = mdot(n, [M[1], M[4], M[7]]) < 0 ? -1 : 1;
  return [u[0], s * n[0], p[0], u[1], s * n[1], p[1], u[2], s * n[2], p[2]];
}
/** Nearer to a line than this (the sinh of the distance) a point is taken to be on it: a cut is held to its place, */
export const ON_LINE = 1e-7;
/** while a seam or a ring beside a cut goes through what lies this near to it: a new point a hair from one that is there already would make a sliver. (By the distance alone, which is the same on both sides of a sewn edge.) */
const BY_LINE = 2e-3;
/** How many copies of a hexagon a piece of the body may choose from, to stand near the middle of the picture whatever the Twists are. */
const COPIES = 6;
/** Beside a cut that a half turn would shear by more than this the mesh is cut along the lines at some distances from it: a wide triangle would miss the bend of the slide. */
const SHEAR = 1.6;

/** The body laid on a reference: base (body-mesh.js), its places P about the middle of the sheet, and the motion `centre` that carries them into the home frame of the state st0. */
export function layOn(base, st0, P, centre) {
  const st = cloneState(st0);
  st.view = I3.slice();
  const geo = geometry(st), out = createTiles(geo, st.root), under = out.list[out.find([centre[2], centre[5], centre[8]])];
  // (counted from the hexagon that lies under the middle, no word is longer than it need be)
  const tiles = createTiles(geo, under.y, under.par, trueMotion(mul(inv(centre), under.M))), knife = createKnife({ X: base.X, N: base.N, P, tri: base.tri }), near = nearOnes(tiles), root = near.get(2 * st.root)[0];
  const third = (j) => { const t = knife.tri, p = knife.P, a = 3 * t[3 * j], b = 3 * t[3 * j + 1], c = 3 * t[3 * j + 2]; return unitPt([p[a] + p[b] + p[c], p[a + 1] + p[b + 1] + p[c + 1], p[a + 2] + p[b + 2] + p[c + 2]]); };
  /** The hexagon each triangle's middle lies in, looked for from where it was, or from the one before. */
  let triTile = [], last = 0;
  const retile = () => { for (let j = 0; j < knife.count; j++) triTile[j] = last = tiles.find(third(j), triTile[j] ?? last); };
  const cut = (f, which, how) => { for (const j of knife.cut(f, which, how)) triTile.push(triTile[j]); };
  // (a point of a sewn edge is there twice, and stays where it is)
  { const alone = new Uint8Array(base.n).fill(1); base.weld.forEach((w, i) => { if (w !== i) alone[w] = alone[i] = 0; }); alone.forEach((x, i) => { if (!x) knife.hold(i); }); }
  const far = (n, off = 0, near = ON_LINE) => knife.each((i, p) => { const d = p[3 * i] * n[0] + p[3 * i + 1] * n[1] - p[3 * i + 2] * n[2] - off; return Math.abs(d) < near ? 0 : d; });
  retile();
  // 1. along the cuts, all their lines that cross the sheet
  const done = [];
  for (let more = true; more;) {
    more = false;
    for (const t of new Set(triTile)) {
      const { y, M } = tiles.list[t];
      for (let i = 0; i < 3; i++) {
        const e = st.pants[y][i], c = e.c === undefined ? null : st.cuts[e.c];
        if (!c || !(isJoint(c) || c.open)) continue;
        const n = apply(M, geo.hex[y].end[i].n);
        if (done.some((x) => sameLine(x, n))) continue;
        done.push(n); more = true;
        cut(far(n));
      }
    }
    if (more) retile();
  }
  // 2. along the seams, each between its two cuts alone; and beside the cuts that shear the most
  const sheets = new Map();
  for (const t of new Set(triTile)) { const s = tiles.sheetOf(t); if (!sheets.has(s)) sheets.set(s, []); sheets.get(s).push(t); }
  const rings = new Map();
  for (const [c, x] of Object.entries(st.cuts)) {
    if (!isJoint(x)) continue;
    const rooms = geo.sides[c].map((q) => roomAt(geo.hex[q.y], q.i)), shear = (0.75 * x.len) / (rooms[0] + rooms[1]), k = Math.min(4, Math.ceil(shear / SHEAR));
    if (k > 1) geo.sides[c].forEach((q, s) => rings.set(q.y + ':' + q.i, Array.from({ length: k }, (_, j) => Math.sinh((rooms[s] * (j + 1)) / k))));
  }
  for (const [s, own] of sheets) {
    const inSheet = (j) => tiles.sheetOf(triTile[j]) === s, seams = [], cuffs = [];
    for (const t of own) {
      const { y, M } = tiles.list[t], H = geo.hex[y];
      for (const n of H.w.map((v) => apply(M, v))) if (!seams.some((x) => sameLine(x, n))) seams.push(n);
      for (let i = 0; i < 3; i++) { const r = rings.get(y + ':' + i); if (!r) continue; const n = apply(M, H.end[i].n); if (!cuffs.some((x) => sameLine(x.n, n))) cuffs.push({ n, r }); }
    }
    for (const n of seams) cut(far(n, 0, BY_LINE), inSheet, 'loose');
    for (const { n, r } of cuffs) for (const off of r) cut(far(n, off, BY_LINE), inSheet, 'loose');
  }
  retile();
  return finish(knife, triTile, { tiles, ref: { st, geo }, root, near, base });
}

/** For each hexagon, front or back, some of its tiles in the reference, the nearest to the middle first: the ones a piece of the body may be told by (standOn). */
function nearOnes(tiles) {
  const { geo, list } = tiles, seen = new Set([0]), todo = [0], found = new Map(), want = 2 * geo.hex.filter((H) => !H.flat).length, far = (t) => apply(list[t].M, geo.hex[list[t].y].centre)[2];
  let full = 0;
  for (let k = 0; k < todo.length && k < 400 && !(full === want && k > 24); k++) {
    const t = list[todo[k]], key = 2 * t.y + t.par;
    if (!t.flat) { if (!found.has(key)) found.set(key, []); const own = found.get(key); own.push(todo[k]); if (own.length === COPIES) full++; }
    for (const { id } of tiles.next(todo[k])) if (!seen.has(id)) { seen.add(id); todo.push(id); }
  }
  for (const [key, own] of found) found.set(key, own.sort((a, b) => far(a) - far(b)).slice(0, COPIES));
  return found;
}

/**
 * The mesh as it comes from the knife, made a body: the two sides of a cut are given points of their own, and each point its weights.
 * polys: the reference's hexagons, where they are known already.
 */
export function finish(knife, triTile, { tiles, ref, root, near, base, polys = ref.geo.hex.map((H) => (H.flat ? null : polygonOf(H))) }) {
  const m = knife.done(), { tri } = m, sheet = new Int32Array(m.n).fill(-1), tile = Array(m.n).fill(-1), more = [], copies = new Map();
  for (let j = 0; j < triTile.length; j++) {
    const s = tiles.sheetOf(triTile[j]);
    for (let k = 0; k < 3; k++) {
      const v = tri[3 * j + k];
      if (sheet[v] < 0) { sheet[v] = s; tile[v] = triTile[j]; } else if (sheet[v] !== s) {
        const key = v * 65536 + s;
        let w = copies.get(key);
        if (w === undefined) { w = m.n + more.length; copies.set(key, w); more.push(v); tile.push(triTile[j]); }
        tri[3 * j + k] = w;
      }
    }
  }
  const n = m.n + more.length, grown = (A) => { const B = new Float64Array(3 * n); B.set(A); more.forEach((v, i) => B.set(A.subarray(3 * v, 3 * v + 3), 3 * (m.n + i))); return B; };
  const X = grown(m.X), N = grown(m.N), P = grown(m.P), W = new Float64Array(6 * n), S = new Float64Array(3 * n), back = new Map();
  let deep = null;
  for (let i = 0; i < n; i++) {
    const t = tiles.list[tile[i]];
    if (!t) continue;
    if (!back.has(tile[i])) back.set(tile[i], inv(t.M));
    let q = apply(back.get(tile[i]), [P[3 * i], P[3 * i + 1], P[3 * i + 2]]);
    // (beyond a funnel's waist the sheet runs on, square to it: such a point goes by its foot on the waist)
    for (let e = 0; e < 3; e++) {
      const c = ref.st.pants[t.y][e].c;
      if (c === undefined || !ref.st.cuts[c].open) continue;
      const h = mdot(q, ref.geo.hex[t.y].end[e].n);
      if (h < -ON_LINE) { deep ??= new Float64Array(2 * n); deep[2 * i] = Math.asinh(-h); deep[2 * i + 1] = e; q = footOn(q, ref.geo.hex[t.y].end[e].n); }
    }
    weigh(polys[t.y], q, W, 6 * i, S, 3 * i);
  }
  return { n, X, N, P, tri, tile: Uint16Array.from(tile, (t) => Math.max(0, t)), triTile: Uint16Array.from(triTile), twin: sewn(X, (base.smooth ? 2e-6 : 4e-6) * base.size), W, S, deep, tiles, polys, ref, root, near, base };
}

/** The hyperbolic triangle's area, near enough for telling which way round it lies and how large it is: from its corners' places. */
const areaOf = (P, a, b, c) => {
  const det = P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]), side = (p, q) => P[p + 2] * P[q + 2] - P[p] * P[q] - P[p + 1] * P[q + 1];
  return (2 * det) / (1 + side(a, b) + side(b, c) + side(c, a));
};
/** The number of an edge of the closed body: the same on every side of a sewn edge and of a cut. */
const SPAN = 4194304, edgeOf = (twin, a, b) => { const p = twin[a], q = twin[b]; return p < q ? p * SPAN + q : q * SPAN + p; };

/** Which edge of the triangle is the longest in the pattern: 0 from its first point to its second, and so on. */
function longestOf(P, a, b, c) {
  const far = (p, q) => P[3 * p + 2] * P[3 * q + 2] - P[3 * p] * P[3 * q] - P[3 * p + 1] * P[3 * q + 1], x = far(a, b), y = far(b, c), z = far(c, a);
  return y > x + 1e-12 ? (z > y + 1e-12 ? 2 : 1) : z > x + 1e-12 ? 2 : 0;
}

/** The body with the marked edges halved (edgeOf), and every triangle that has one parted there: at its longest edge first, so that its parts are no thinner than it was. -> { body, fresh: the numbers of the triangles that are new } */
function halve(body, marked) {
  const { n, tri, triTile, twin, tile, tiles, polys } = body, count = triTile.length, X = [], N = [], P = [], W = [], S = [], made = new Map(), firsts = new Map(), own = [], ownTwin = [];
  const between = (a, b, t) => {
    const key = a < b ? a * SPAN + b : b * SPAN + a, had = made.get(key);
    if (had !== undefined) return had;
    const v = n + X.length / 3, p = unitPt([0, 1, 2].map((k) => body.P[3 * a + k] + body.P[3 * b + k])), m = [0, 1, 2].map((k) => body.N[3 * a + k] + body.N[3 * b + k]), l = Math.hypot(...m) || 1, w = new Float64Array(6), s = new Float64Array(3), edge = edgeOf(twin, a, b);
    for (let k = 0; k < 3; k++) { X.push((body.X[3 * a + k] + body.X[3 * b + k]) / 2); N.push(m[k] / l); P.push(p[k]); }
    weigh(polys[tiles.list[t].y], apply(inv(tiles.list[t].M), p), w, 0, s, 0);
    W.push(...w); S.push(...s); own.push(t);
    if (!firsts.has(edge)) firsts.set(edge, v);
    ownTwin.push(firsts.get(edge));
    made.set(key, v);
    return v;
  };
  // (a triangle that is parted at all is parted at its longest edge, and then so is the one beyond that. hot: the points a marked edge ends at, to pass by all others quickly)
  const longest = new Int8Array(count).fill(-1), hot = new Uint8Array(n), mark = (e) => { marked.add(e); hot[Math.floor(e / SPAN)] = hot[e % SPAN] = 1; };
  marked.forEach(mark);
  let many = 0;
  for (let more = true; more;) {
    more = false;
    for (let j = 0; j < count; j++) {
      const a = tri[3 * j], b = tri[3 * j + 1], c = tri[3 * j + 2];
      if (hot[twin[a]] + hot[twin[b]] + hot[twin[c]] < 2) continue;
      const e = [edgeOf(twin, a, b), edgeOf(twin, b, c), edgeOf(twin, c, a)];
      if (!e.some((x) => marked.has(x))) continue;
      if (longest[j] < 0) { longest[j] = longestOf(body.P, a, b, c); many++; }
      if (!marked.has(e[longest[j]])) { mark(e[longest[j]]); more = true; }
    }
  }
  const outTri = new Uint32Array(3 * (count + 3 * many)), outTile = new Uint16Array(count + 3 * many), fresh = [];
  let to = 0;
  const lay = (a, b, c, t) => { outTri[3 * to] = a; outTri[3 * to + 1] = b; outTri[3 * to + 2] = c; outTile[to++] = t; };
  for (let j = 0; j < count; j++) {
    const a = tri[3 * j], b = tri[3 * j + 1], c = tri[3 * j + 2], t = triTile[j];
    if (longest[j] < 0) { lay(a, b, c, t); continue; }
    const v = [a, b, c];
    for (const p of partedAt(v, v.map((x, k) => (marked.has(edgeOf(twin, x, v[(k + 1) % 3])) ? between(x, v[(k + 1) % 3], t) : -1)), longest[j])) { fresh.push(to); lay(...p, t); }
  }
  const total = n + X.length / 3, join = (A, B, w) => { const C = new Float64Array(w * total); C.set(A); C.set(B, w * n); return C; };
  let { deep } = body;
  if (deep) { const d = new Float64Array(2 * total); d.set(deep); deep = d; }
  return { fresh, body: { ...body, n: total, X: join(body.X, X, 3), N: join(body.N, N, 3), P: join(body.P, P, 3), W: join(body.W, W, 6), S: join(body.S, S, 3), deep, tri: outTri.slice(0, 3 * to), triTile: outTile.slice(0, to), tile: Uint16Array.from([...tile, ...own]), twin: Int32Array.from([...twin, ...ownTwin]) } };
}

/** An edge is no longer than this in the pattern of the model, where halving it twice can see to that: a line of the print is drawn by pieces as long as the edges. */
const LONG = 0.3;
/** A triangle that the map leaves this much smaller than those about it is on the way to being turned over. */
const SQUEEZED = 0.1;
/** How often it may be made finer: each time only what the last has made is looked at again. */
const ROUNDS = 12;
/** The settings a body is made ready for: the model's own, and each cut's Length and Twist as far as his hand may take them, and half way there. */
const REACHES = [{ len: 0.7 }, { len: 1.5 }, { tw: -0.5 }, { tw: 0.5 }, { tw: -0.25 }, { tw: 0.25 }];

/**
 * The body made finer where the map onto the model asks for it: where it draws an edge out long, and where a flat triangle would miss its bend by so much
 * as to be turned over, at the model's own Lengths and Twists or with one slider at its end.
 */
function ready(body, model) {
  const { st, geo } = model, settings = [{ stand: standOn(body, model), pants: st.pants.map((_, y) => y) }];
  // (a slider changes the hexagons of the pants beside its cut, and no other)
  for (const [c, x] of Object.entries(st.cuts)) if (isJoint(x)) for (const r of REACHES) {
    const other = cloneState(st);
    if (r.len) other.cuts[c].len *= r.len; else other.cuts[c].tw = r.tw;
    settings.push({ stand: standOn(body, { st: other, geo: geometry(other) }), pants: [...new Set(geo.sides[c].map((q) => q.y))] });
  }
  for (let round = 0, fresh = null; round < ROUNDS; round++) {
    const marked = tooCoarse(body, settings, fresh, round < 2);
    if (!marked.size) break;
    ({ body, fresh } = halve(body, marked));
  }
  return body;
}

/** The edges (edgeOf) that are to be halved, of the triangles `fresh`, or of all. long: those that are too long in the model's own pattern, too. */
function tooCoarse(body, settings, fresh, long) {
  const { n, tri, triTile, twin, P, tiles: { list } } = body, count = triTile.length, marked = new Set(), isFresh = new Uint8Array(count), look = Array.from(settings[0].pants, () => []);
  if (fresh) for (const j of fresh) isFresh[j] = 1; else isFresh.fill(1);
  // (with those about them, to be compared with)
  const by = new Uint8Array(n), area0 = new Float64Array(count), img = new Float64Array(count), places = new Float64Array(3 * n), sum = new Float64Array(2 * n), told = new Int32Array(n).fill(-1);
  for (let j = 0; j < count; j++) if (isFresh[j]) by[tri[3 * j]] = by[tri[3 * j + 1]] = by[tri[3 * j + 2]] = 1;
  for (let j = 0; j < count; j++) if (by[tri[3 * j]] || by[tri[3 * j + 1]] || by[tri[3 * j + 2]]) { look[list[triTile[j]].y].push(j); area0[j] = areaOf(P, 3 * tri[3 * j], 3 * tri[3 * j + 1], 3 * tri[3 * j + 2]); }
  settings.forEach(({ stand, pants }, time) => {
    const tell = (v) => { if (told[v] === time) return; told[v] = time; sum[2 * v] = sum[2 * v + 1] = 0; tellPoint(body, stand, v, places); };
    for (const y of pants) for (const j of look[y]) {
      const a = tri[3 * j], b = tri[3 * j + 1], c = tri[3 * j + 2];
      tell(a); tell(b); tell(c);
      const s = Math.abs(img[j] = areaOf(places, 3 * a, 3 * b, 3 * c)), s0 = area0[j];
      sum[2 * a] += s; sum[2 * b] += s; sum[2 * c] += s; sum[2 * a + 1] += s0; sum[2 * b + 1] += s0; sum[2 * c + 1] += s0;
    }
    const most = Math.cosh(LONG), far = (p, q) => places[3 * p + 2] * places[3 * q + 2] - places[3 * p] * places[3 * q] - places[3 * p + 1] * places[3 * q + 1];
    for (const y of pants) for (const j of look[y]) {
      if (!isFresh[j]) continue;
      const a = tri[3 * j], b = tri[3 * j + 1], c = tri[3 * j + 2];
      if (long && time === 0) { if (far(a, b) > most) marked.add(edgeOf(twin, a, b)); if (far(b, c) > most) marked.add(edgeOf(twin, b, c)); if (far(c, a) > most) marked.add(edgeOf(twin, c, a)); }
      if (area0[j] > 1e-9 && img[j] < SQUEEZED * area0[j] * ((sum[2 * a] + sum[2 * b] + sum[2 * c]) / (sum[2 * a + 1] + sum[2 * b + 1] + sum[2 * c + 1]))) { marked.add(edgeOf(twin, a, b)); marked.add(edgeOf(twin, b, c)); marked.add(edgeOf(twin, c, a)); }
    }
  });
  return marked;
}

/** Are the model's pairs of pants joined as the body's are? (Its Lengths, its Twists and which of its cuts are shown are nobody's business here.) */
export function fits(body, model) {
  const word = (st) => st.pants.map((p) => p.map(keyOf).join()).join(';');
  return !!body && !!model && model.kind === 'H' && word(body.ref.st) === word(model.st);
}

export function bodyFor(model) {
  const base = closedBody(model), like = base && likeCut(base.home, model);
  return like ? ready(layOn(base, like.st, base.P, mul(like.from, base.centre)), model) : null;
}

/** before: the model as it was when the cut was made, after: as it is with it; the page's Cut leaves the picture where it is. */
export function bodyAfter(body, before, after) {
  const { places, home } = placesOf(body, before, { places: new Float64Array(3 * body.n), whole: true }), count = 3 * body.base.n;
  // (each point where the last cuts have drawn it to, for there it has that place)
  const base = { ...body.base, X: body.X.slice(0, count), N: body.N.slice(0, count) };
  return ready(layOn(base, after.st, places.slice(0, count), mul(mul(inv(after.st.view), before.st.view), home)), after);
}

// ---- the map ------------------------------------------------------------------------------------------------------------

/**
 * Where the tiles of the body stand in the model's pattern, about the middle of the sheet; `home`, the motion from there into the model's home frame; and what
 * its hexagons have changed: hexagons[y] = { T (its corners, by slots), keep (for each end, if its Length has changed, what carries the way along it), slide
 * (for each end, if its Twist has, what slides along it), word (all of it in a word: the same as long as nothing of it changes) }.
 *
 * The print is the same at every copy of a place. So each piece of the body between two cuts is told by the copy of its pair of pants that stands nearest the
 * middle: a sheet in one lift would run far out as the Twists wind it up, where the print is small and numbers are short. `whole`: in one lift all the
 * same, for whoever lays the sheet out (Unfold): neighbours on it are then neighbours in the pattern, over the cuts too.
 */
export function standOn(body, model, whole = false) {
  const { tiles, ref } = body, { st, geo } = model, { list } = tiles, M = new Array(list.length), own = new Map(), stands = new Map();
  // (the hexagon under the middle stays where it is, and every other goes by its word from there)
  const word = (t) => (M[t] ??= list[t].up < 0 ? list[t].M : mul(word(list[t].up), stepOf(geo, list[list[t].up].y, list[list[t].up].par, list[t].via).M));
  // (the root's hexagon stands where the model's tree of pants has it)
  const home = mul(mul(inv(st.view), geo.M[st.root]), inv(word(body.root)));
  /** The copy that a piece is told by: the motion that takes the word's own places there. */
  function lift(sheet, t) {
    if (!own.has(sheet)) {
      const { y, par } = list[t], c = geo.hex[y].centre;
      let best = null, least = Infinity;
      for (const u of body.near.get(2 * y + par) || [t]) { const A = word(u), d = apply(A, c)[2]; if (d < least - 1e-9) { least = d; best = A; } }
      own.set(sheet, mul(best, inv(word(t))));
    }
    return own.get(sheet);
  }
  const at = whole ? word : (t) => { if (!stands.has(t)) stands.set(t, mul(lift(tiles.sheetOf(t), t), word(t))); return stands.get(t); };
  const hexagons = st.pants.map((p, y) => {
    const H = geo.hex[y], H0 = ref.geo.hex[y];
    if (H.flat) return null;
    const poly = polygonOf(H), T = new Float64Array(18), keep = [null, null, null], slide = [null, null, null];
    poly.slots.forEach((s, k) => T.set(poly.T[k], 3 * s));
    for (const { e: i, len: D } of poly.cuffs) {
      const c = p[i].c, x = st.cuts[c];
      if (Math.abs((2 * D) / H0.end[i].len - 1) > 1e-13) keep[i] = { E: Math.exp(D), two: 2 * D };
      const d = isJoint(x) ? x.tw - ref.st.cuts[c].tw : 0;
      if (Math.abs(d) < 1e-13) continue;
      const o = geo.sides[c].find((q) => q.y !== y || q.i !== i), here = roomAt(H, i), there = roomAt(geo.hex[o.y], o.i), { K, n } = H.end[i], Q = inv(K);
      slide[i] = { shift: (d * 2 * D * here) / (here + there), width: here, reach: Math.sinh(here), n, a: [K[0], K[3], K[6]], b: [K[2], K[5], K[8]], p: [Q[0], Q[1], Q[2]], v: [Q[6], Q[7], Q[8]] };
    }
    return { T, keep, slide, out: p.map((e, i) => (e.c !== undefined && st.cuts[e.c].open ? H.end[i].n : null)), word: [...T, ...slide.map((s) => (s ? s.shift : 0))].join() };
  });
  return { at, hexagons, home };
}

/**
 * The places of the body's points in the model's pattern.
 *   uv      two numbers a point: its place in the Poincaré disc about the middle of the sheet
 *   places  if it is given: instead, three numbers a point, the place itself as a vector, about that middle too
 *   home    the motion that carries such a place into the model's home frame (the page's world with the view taken off)
 *   whole   in one lift (standOn)
 */
export function placesOf(body, model, { uv = null, places = null, whole = false } = {}) {
  const { at, hexagons, home } = standOn(body, model, whole), { tiles: { list }, tile, n } = body;
  if (!places) uv ??= new Float32Array(2 * n);
  // (each point in its own hexagon first. A slider changes the hexagons beside its cut: of the others that is known from the step before)
  const kept = (body.kept ??= { words: [], Q: new Float64Array(3 * n) }), { Q } = kept, words = hexagons.map((H) => H && H.word), anew = words.map((w, y) => w !== kept.words[y]);
  if (anew.includes(true)) for (let i = 0; i < n; i++) { const { y, par } = list[tile[i]]; if (anew[y]) pointIn(body, hexagons[y], par ? -1 : 1, i, Q, 3 * i); }
  kept.words = words;
  let last = -1, M = null;
  for (let i = 0, k = 0; i < n; i++, k += 3) {
    if (tile[i] !== last) M = at(last = tile[i]);
    const x = Q[k], y = Q[k + 1], z = Q[k + 2], X = M[0] * x + M[1] * y + M[2] * z, Y = M[3] * x + M[4] * y + M[5] * z, Z = M[6] * x + M[7] * y + M[8] * z;
    if (places) { places[k] = X; places[k + 1] = Y; places[k + 2] = Z; } else { const q = 1 / (1 + Z); uv[2 * i] = X * q; uv[2 * i + 1] = Y * q; }
  }
  return { uv, places, home };
}
/** One point's place alone, into `places`. */
function tellPoint(body, { at, hexagons }, i, places) {
  const t = body.tiles.list[body.tile[i]], M = at(body.tile[i]), k = 3 * i;
  pointIn(body, hexagons[t.y], t.par ? -1 : 1, i, places, k);
  const x = places[k], y = places[k + 1], z = places[k + 2];
  places[k] = M[0] * x + M[1] * y + M[2] * z; places[k + 1] = M[3] * x + M[4] * y + M[5] * z; places[k + 2] = M[6] * x + M[7] * y + M[8] * z;
}
/** Where the point i lies in its hexagon, as the model has that hexagon (standOn), into Q from o on. side: 1 on a front hexagon, −1 on a back one, whose cuffs run the other way. */
function pointIn({ W, S, deep }, { T, keep, slide, out }, side, i, Q, o) {
  let x = 0, y = 0, z = 0;
  for (let e = 0, t = 0, j = 6 * i; e < 3; e++, t += 6, j += 2) {
    let a = W[j], b = W[j + 1];
    const s = keep[e];
    // (the same share of the new side as of the old; what is put right fades with the side's own weight)
    if (s !== null && a + b > 0) { const { E } = s, w = Math.exp(s.two * S[3 * i + e]), sum = a + b, d = sum * (sum * ((E * E - w) / ((E - 1) * (E + w))) - a); a += d; b -= d; }
    x += a * T[t] + b * T[t + 3]; y += a * T[t + 1] + b * T[t + 4]; z += a * T[t + 2] + b * T[t + 5];
  }
  const r = 1 / Math.sqrt(Math.max(1e-300, z * z - x * x - y * y));
  x *= r; y *= r; z *= r;
  // (one slide after another, each by where the last has left the point: each keeps the lines at one distance from its cut, and so no two points ever meet)
  for (let e = 0; e < 3; e++) {
    const s = slide[e];
    if (s === null) continue;
    const h = x * s.n[0] + y * s.n[1] - z * s.n[2];
    if (!(Math.abs(h) < s.reach)) continue;
    // (it dies away with an even bend: as steep on this side of the cut as on the other, and level where it ends)
    const r1 = Math.abs(h), u = Math.log(r1 + Math.sqrt(r1 * r1 + 1)) / s.width, d = side * s.shift * (1 - (u * (3 - u * u)) / 2), p = s.p[0] * x + s.p[1] * y + s.p[2] * z, v = s.v[0] * x + s.v[1] * y + s.v[2] * z;
    // (by d along the cut: sh is sinh d, ch is cosh d less 1, both from one power)
    const w = Math.exp(d / 2), half = (w - 1 / w) / 2, sh = half * (w + 1 / w), ch = 2 * half * half, p1 = ch * p + sh * v, v1 = sh * p + ch * v;
    x += s.a[0] * p1 + s.b[0] * v1; y += s.a[1] * p1 + s.b[1] * v1; z += s.a[2] * p1 + s.b[2] * v1;
  }
  if (deep !== null && deep[2 * i] > 0) { const m = out[deep[2 * i + 1]], ch = Math.cosh(deep[2 * i]), sh = Math.sinh(deep[2 * i]); x = ch * x - sh * m[0]; y = ch * y - sh * m[1]; z = ch * z - sh * m[2]; }
  Q[o] = x; Q[o + 1] = y; Q[o + 2] = z;
}
