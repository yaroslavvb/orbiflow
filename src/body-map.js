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
//   bodyFor(model)                  -> body | null     the body of a model whose cuts' history is not known: an address, a famous shape. Null where the surface has no
//                                                      closed figure in a hyperbolic pattern
//   bodyAfter(body, before, after)  -> body | null     the body after a cut that he makes: every point keeps the place it has, so that nothing moves. Where the Twists
//                                                      before it had wound the print past all following it is bodyFor(after), and says so (afresh: true): the print jumps
//   bodyOf(model, pause), bodyNext(body, before, after, pause)     the same two in steps (in-steps.js), for the page to make them ahead
//   fits(body, model)               -> is it still the body of this model: are its pairs of pants joined as they were? A slider leaves it so, a new cut does not
//   placesOf(body, model, { uv, places, whole }) -> { uv, places, home }     the map: what a slider's step costs (see below)
//   pointsOn(home, P, centre, model, pause)      -> what placesOf asks of a body, for points of a figure that is not cut (skin-cross.js). In steps
//   inHexagons(body, model)         -> the places again, each in the frame of its own hexagon, where no number is long
//   standOn(body, model, whole)     -> { at(t), home }     where the tiles of the sheet stand in the model's pattern
//   foundOn(body)                   the mesh of the shape that the surface opens with, on this body, whatever he has cut it by since: what Unfold opens (body-open.js). In steps
//   foundFor(body, model)           that mesh as a model's print asks for it, finer beside a cut that he has slid far, and the places of its points there. In steps
//   asItStands(model)               -> the model with the geometry that goes with its state. While a card's slider is dragged the page changes the state and puts the geometry off
//                                      (model.js, setLen and setTw, `defer`), and new Twists on old hexagons tear the print along the cuts. All of these ask for it by
//                                      themselves; whoever makes the print's rule for them (skin-print.js, skinPrint) has to hand it the same
//
//   body  { n, X, N, P, tri, tile, triTile, twin, on, W, S, deep, tiles, polys, ref: { st, geo }, root, near, base, ruled }
//     X, N       each point and its outward normal. Every hexagon has points of its own: a point of a cut or of a seam is there once for either side
//     P          its place in the reference, about the middle of the sheet: far out a place has long numbers and says little with them
//     tri        the triangles, counter-clockwise in the pattern; triTile: the hexagon each lies in, tile: the one of each point, as numbers of tiles.list
//     twin       for each point the first that is the same one of the surface (over a sewn edge of the sheet, over a seam, over a cut)
//     on         for each point the cut whose curve it was put on, or −1
//     W, S, deep how the point goes with its hexagon (weigh, finish)
//     tiles      createTiles (body-tiles.js) about the same middle; ref: the reference's state and geometry
//     root       a tile that is a front hexagon: it ties the sheet to the model's home frame, for the model's tree of pants says where such a one stands
//     near       the copies each hexagon may be told by (nearOnes, below); base: the closed body it was made from (body-mesh.js). Its `own`: the mesh that foundOn tells, as the
//                last body had it, with the places that its points had when this one was made
//     ruled      { n, tri }: that closed body with the lines of the cuts in its mesh and nothing more, its points the first n of these. The next body is made from it, so
//                that a curve that stays a cut stays where it is on the body, point for point

import { apply, det, dist, footOn, I3, inv, mcross, mdot, mul, unitLn, unitPt } from './hyp.js';
import { acrossCut, cloneState, geometry, inCollar, isGeoStale, keyOf, LEN_MAX, LEN_MIN, stepOf } from './tree.js';
import { liking } from './body-chain.js';
import { areaOf, closing, createKnife, partedAt } from './body-mesh.js';
import { createTiles, handOf } from './body-tiles.js';
import { createRest, whole } from './in-steps.js';
export { createTiles };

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
 * How far from a cut, into its pair of pants y, a twist is felt: up to the nearest of the other ends and of the seam between them. As far as that the lines
 * at one distance from the cut run round it without meeting themselves, so that what stands on one can slide along it, and no two points meet. (Between the
 * neck of a crown and its mirror image is the mirror, half way, and that stays where it is.)
 */
export function roomAt({ hex, st }, { y, i }) {
  const H = hex[y], end = H.end[i];
  if (end.kind !== 'cuff' || H.flat) return 0;
  const apart = (n) => Math.acosh(Math.max(1, Math.abs(mdot(end.n, n))));
  return Math.min(apart(H.w[i]), ...H.end.flatMap((e, j) => (j === i || e.kind === 'cusp' ? [] : [e.kind === 'cuff' ? apart(e.n) / (st.pants[y][j].twin ? 2 : 1) : Math.asinh(Math.abs(mdot(e.P, end.n)))])));
}
/**
 * How straight a twist of the cut dies away with the way from it: 0, with an even bend, level where it ends; 1, in proportion to the way. Where there is much room
 * the bend is what looks well. A long cut has next to none (7 long: 0.06 on either side), and half a turn shears the print there a hundredfold: that is a
 * fault line however it is drawn, and in proportion it turns no triangle over, not even a wide one.
 */
export function straightAt(geo, c, len) {
  const [a, b] = geo.sides[c].map((q) => roomAt(geo, q)), u = Math.max(0, Math.min(1, (len / 2 / (a + b) - 3) / 9));
  return u * u * (3 - 2 * u);
}
/** Has the cut a pair of pants on either side of it? (Not a mirror, a cross-cap, a funnel's waist.) */
export const isJoint = (c) => c.tw !== undefined && c.mir === undefined && c.cross === undefined && !c.open;
/** ... and is it a closed curve, so that the one can slide by along the other, and the body be opened there? (Not an arc, which goes from mirror to mirror between corners and has a Length alone.) */
export const isRound = (c) => isJoint(c) && c.arc === undefined;

// ---- the body on its reference ------------------------------------------------------------------------------------------

/** A line of the pattern, whichever way its normal points. */
const sameLine = (a, b) => { const e = 1e-6 * (1 + Math.abs(a[2])); return (Math.abs(a[0] - b[0]) < e && Math.abs(a[1] - b[1]) < e && Math.abs(a[2] - b[2]) < e) || (Math.abs(a[0] + b[0]) < e && Math.abs(a[1] + b[1]) < e && Math.abs(a[2] + b[2]) < e); };
/** What an end of the surface itself is in the pattern: the line of its cuff (a crown's neck too, and the arcs beyond it), or its cone point. Null for a curve between two pairs of pants, which another way of cutting need not have, and for a cusp. */
function ownEnd(geo, y, i) {
  const { st } = geo, e = st.pants[y][i], E = geo.hex[y].end[i];
  if (E.kind === 'cone') return E.P;
  const own = ({ o, crown, arc }) => o !== undefined || crown !== undefined || arc !== undefined;
  return E.kind === 'cuff' && e.c !== undefined && (own(st.cuts[e.c]) || !isJoint(st.cuts[e.c])) ? E.n : null;
}
/** The surface's own ends near the middle, in a pattern whose hexagon y, par stands at M: their vectors. */
function* endsNear(geo, y, par, M, pause) {
  const tiles = createTiles(geo, y, par, M), todo = [0], seen = new Set(todo), out = [];
  for (let k = 0; k < todo.length && k < 90; k++) {
    yield* pause();
    const t = tiles.list[todo[k]];
    for (let i = 0; i < 3; i++) { const v = ownEnd(geo, t.y, i), u = v && apply(t.M, v); if (u && Math.abs(u[2]) < 8 && !out.some((x) => Math.abs(x[0] - u[0]) + Math.abs(x[1] - u[1]) + Math.abs(x[2] - u[2]) < 1e-6)) out.push(u); }
    for (const { id } of tiles.next(todo[k])) if (!seen.has(id)) { seen.add(id); todo.push(id); }
  }
  return out;
}
/**
 * Where a hexagon of the state stands, to the last digit. `rough` says it to a few: a way through a hexagon as long as a cut 9 long loses the others. Whatever a
 * surface is cut by, its own ends stay where they are: `known` has them, and two that the hexagon knows its way to say how it stands. (All about the hexagon's middle: its own
 * frame begins far from it, and what is off by a hair there is off by a thousandth here.)
 */
function stoodBy(geo, { y, par }, roughly, known) {
  const rough = mul(roughly, geo.C[y]), tiles = createTiles(geo, y, par, geo.Ci[y]), todo = [0], seen = new Set(todo), pairs = [];
  for (let k = 0; k < todo.length && k < 90; k++) {
    const t = tiles.list[todo[k]];
    for (let i = 0; i < 3; i++) {
      const e = ownEnd(geo, t.y, i), v = e && apply(t.M, e), u = v && apply(rough, v);
      if (!u || Math.abs(u[2]) > 6) continue;
      let near = 0.05, to = null, way = 1;
      for (const x of known) for (const s of [1, -1]) { const d = Math.abs(x[0] - s * u[0]) + Math.abs(x[1] - s * u[1]) + Math.abs(x[2] - s * u[2]); if (d < near) { near = d; to = x; way = s; } }
      if (to) pairs.push({ v: v.map((a) => way * a), to });
    }
    for (const { id } of tiles.next(todo[k])) if (!seen.has(id)) { seen.add(id); todo.push(id); }
  }
  // (of all the pairs of ends the two that lie nearest the middle and do not nearly coincide)
  let best = null, least = Infinity;
  for (const p of pairs) for (const q of pairs) { const x = Math.abs(mdot(p.to, q.to)), far = Math.abs(p.to[2]) + Math.abs(q.to[2]) + x; if (x > 1.05 && far < least) { least = far; best = [p, q]; } }
  if (!best) return mul(trueMotion(rough), geo.Ci[y]);
  const [p, q] = best, turn = det(rough) < 0 ? -1 : 1, A = [p.to, q.to, mcross(p.to, q.to).map((x) => turn * x)], B = [p.v, q.v, mcross(p.v, q.v)];
  // (the motion that takes the one's three vectors to the other's; the three rows of `back` give 1 for one of B's and 0 for the two others)
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], back = [cross(B[1], B[2]), cross(B[2], B[0]), cross(B[0], B[1])], size = B[0][0] * back[0][0] + B[0][1] * back[0][1] + B[0][2] * back[0][2];
  return mul(trueMotion([0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => (A[0][r] * back[0][c] + A[1][r] * back[1][c] + A[2][r] * back[2][c]) / size))), geo.Ci[y]);
}

/** A product of motions made a motion again to the last digit: its columns square to each other and of length 1. */
export function trueMotion(M) {
  const p = unitPt([M[2], M[5], M[8]]), a = [M[0], M[3], M[6]], d = mdot(a, p), u = unitLn(a.map((v, k) => v + d * p[k])), n = mcross(p, u), s = mdot(n, [M[1], M[4], M[7]]) < 0 ? -1 : 1;
  return [u[0], s * n[0], p[0], u[1], s * n[1], p[1], u[2], s * n[2], p[2]];
}
/**
 * Nearer than this to a cut or a seam (the sinh of the distance) a point is taken to be on it: a new point a hair from one that is there already would make a
 * sliver, and after some cuts of his a place has an error of a millionth. A ring beside a cut, there for the sake of small triangles alone, goes through what
 * lies much farther from it. (By the distance alone, which is the same on both sides of a sewn edge.)
 */
export const ON_LINE = 1e-5;
const BY_RING = 2e-3;
/** The points of a mirror and of a cross-cap: the sheet ends there, and its next row of points is far from this near. */
const BY_END = 1e-4;
/** So far from its line a point of a curve that was a cut before may lie, in the pattern told anew; and so far one that was put on the curve, as another hexagon beside it has it. */
export const SLIPPED = 2e-3;
/** How many copies of a hexagon there are to choose from, for it to stand near the middle of the picture whatever the Twists are. */
const COPIES = 6;
/** Beside a cut that he has a slider for, and that a half turn would shear by more than this, the mesh is cut along lines at some distances from it, up to RINGS of them on either side: a wide triangle would miss the bend of the slide. */
const SHEAR = 1.6, RINGS = 24;
/**
 * How far from a side of a cut such lines are. There are as many as the bend of the slide asks for, one to four; and so many that a triangle between two of them is not turned over when
 * the one is slid by along the other (they are no straight lines: slid by d, a straight side of it has left its line by half of d² times the line's bend, and that is to be a third of the way
 * from the one to the other). So they stand the closer the more they bend, which is far from the cut, and the steeper the slide is, which is near it.
 */
function ringsBeside(geo, c, x, side) {
  const rooms = geo.sides[c].map((q) => roomAt(geo, q)), all = rooms[0] + rooms[1], shear = (0.75 * x.len) / all, w = rooms[side], far = ((0.5 + Math.abs(x.tw)) * x.len * w) / all;
  if (!x.vis || !(shear > SHEAR)) return [];
  // (many: how many lines there are to be up to each of STEPS places on the way, counted together)
  const STEPS = 120, even = straightAt(geo, c, x.len), few = even > 0.9 ? 1 : Math.min(4, Math.ceil(shear / SHEAR)), many = [0], out = [];
  for (let k = 0; k < STEPS; k++) { const u = (k + 0.5) / STEPS, steep = 1.5 - even / 2 - 1.5 * (1 - even) * u * u; many.push(many[k] + Math.max(few, (1.5 * (far * steep) ** 2 * Math.tanh(u * w)) / w) / STEPS); }
  const n = Math.min(RINGS, Math.ceil(many[STEPS] - 1e-9)), due = (j) => (many[STEPS] * j) / n;
  for (let k = 1; k <= STEPS; k++) while (out.length < n - 1 && many[k] >= due(out.length + 1)) out.push((w * (k - (many[k] - due(out.length + 1)) / (many[k] - many[k - 1]))) / STEPS);
  return [...out, w];
}

/**
 * The body laid on a reference: base (body-mesh.js), its places P about the middle of the sheet, the motion `centre` that carries them into the home frame of the
 * state st0, and the surface's own ends near that middle, known to the last digit (endsNear).
 */
export const layOn = (base, st0, P, centre, known) => whole(layingOn(base, st0, P, centre, known, createRest()));
function* layingOn(base, st0, P, centre, known, pause) {
  const st = cloneState(st0);
  st.view = I3.slice();
  const geo = geometry(st), out = createTiles(geo, st.root), under = out.list[out.find([centre[2], centre[5], centre[8]])];
  // (counted from the hexagon that lies under the middle, no word is longer than it need be)
  const tiles = createTiles(geo, under.y, under.par, stoodBy(geo, under, mul(inv(centre), under.M), known)), knife = createKnife({ X: base.X, N: base.N, P, tri: base.tri, weld: base.weld }), near = nearOnes(tiles), root = (near.get(2 * st.root) ?? near.get(2 * geo.hex.findIndex((H) => !H.flat)))[0];
  const third = (j) => { const t = knife.tri, p = knife.P, a = 3 * t[3 * j], b = 3 * t[3 * j + 1], c = 3 * t[3 * j + 2]; return unitPt([p[a] + p[b] + p[c], p[a + 1] + p[b + 1] + p[c + 1], p[a + 2] + p[b + 2] + p[c + 2]]); };
  /** The hexagon each triangle's middle lies in, looked for from where it was, or from the one before. */
  let triTile = [], last = 0;
  const facet = Array.from(base.facet ?? Array(base.tri.length / 3).keys());
  const retile = function* () { for (let j = 0; j < knife.count; j++) { if (j % 1024 === 0) yield* pause(); triTile[j] = last = tiles.find(third(j), triTile[j] ?? last); } };
  const handOn = (parts) => { for (const j of parts) { triTile.push(triTile[j]); facet.push(facet[j]); } };
  const cut = (f, name, which) => { const parts = knife.cut(f, which, name); handOn(parts); return parts.length; }, mend = () => handOn(knife.mend());
  // (a point of a sewn edge is there twice, and stays where it is; and so does one of a curve that was a cut before and is one still)
  { const alone = new Uint8Array(base.n).fill(1); base.weld.forEach((w, i) => { if (w !== i) alone[w] = alone[i] = 0; }); base.on?.forEach((c, i) => { if (st.cuts[c]) alone[i] = 0; }); alone.forEach((x, i) => { if (!x) knife.hold(i); }); }
  const far = (n, off = 0, near = ON_LINE) => knife.each((i, p) => { const d = p[3 * i] * n[0] + p[3 * i + 1] * n[1] - p[3 * i + 2] * n[2] - off; return Math.abs(d) < near ? 0 : d; });
  /** The mesh cut along the line n of the cut c. The points that were on that curve before are put on it to the last digit: the page's Cut may have moved the pattern by a ten-thousandth. */
  const on = [], rule = (n, c) => {
    const f = far(n), { P: p } = knife;
    base.on?.forEach((x, i) => { if (x === c && Math.abs(f.a[i]) < SLIPPED) { if (f.a[i]) p.set(footOn([p[3 * i], p[3 * i + 1], p[3 * i + 2]], n), 3 * i); f.a[i] = 0; } });
    cut(f, `cut ${c}`);
    for (let i = 0; i < f.n; i++) if (f.a[i] === 0) on[i] = c;
  };
  // along the cuts and the seams of every hexagon the sheet lies over: the cuts first, all their lines that cross it, and then the seams, each between its two
  // cuts alone. (A hexagon thinner than the triangles may hold the middle of none until its neighbours are cut off: so again until there is nothing left to
  // cut. Then every triangle lies in one hexagon, and a sewn edge is parted alike on both its sides)
  const cuts = [], ends = [];
  let ruled = null;
  for (let more = true; more;) {
    more = false;
    yield* retile();
    for (const t of new Set(triTile)) {
      const { y, M } = tiles.list[t];
      for (let i = 0; i < 3; i++) {
        const { c, twin } = st.pants[y][i], x = c === undefined ? null : st.cuts[c];
        // (the mirror image of a crown's neck lies beyond the mirror)
        if (!x || twin || geo.hex[y].end[i].kind !== 'cuff') continue;
        const n = apply(M, geo.hex[y].end[i].n);
        // (a mirror and a cross-cap are the end of the sheet: there is nothing to be cut)
        if (!(isJoint(x) || x.open)) { if (!ends.some((l) => sameLine(l.n, n))) ends.push({ n, c: Number(c) }); continue; }
        if (cuts.some((l) => sameLine(l.n, n))) continue;
        cuts.push({ n, c: Number(c) }); more = true;
        yield* pause();
        rule(n, Number(c));
      }
    }
    yield* pause();
    if (more) continue;
    // (whole edge for edge over the sewn edges, as the next body's own mesh has to be: after some cuts a line comes to such an edge a hair elsewhere on either side of it)
    if (!ruled) { mend(); ruled = { n: knife.n, tri: knife.tri.slice(0, 3 * knife.count), facet: facet.slice() }; }
    // (to the point: the maps of the two hexagons at a seam agree on it, and not beside it)
    const seams = new Map();
    for (const t of new Set(triTile)) {
      const { y, M } = tiles.list[t], s = tiles.sheetOf(t), own = seams.get(s) || [];
      seams.set(s, own);
      for (const [k, w] of geo.hex[y].w.entries()) {
        const n = apply(M, w);
        if (own.some((x) => sameLine(x, n))) continue;
        own.push(n);
        yield* pause();
        if (cut(far(n), `seam ${y} ${k}`, (j) => tiles.sheetOf(triTile[j]) === s)) more = true;
      }
    }
  }
  // beside the cuts that shear the most, along the lines at some distances from them
  for (const [c, x] of Object.entries(st.cuts)) {
    if (!isRound(x)) continue;
    for (const [side, { y, i }] of geo.sides[c].entries()) {
      const rings = ringsBeside(geo, c, x, side), seen = [];
      for (const t of rings.length ? new Set(triTile) : []) {
        if (tiles.list[t].y !== y) continue;
        const s = tiles.sheetOf(t), n = apply(tiles.list[t].M, geo.hex[y].end[i].n);
        if (seen.some((x) => sameLine(x, n))) continue;
        seen.push(n);
        for (const [k, r] of rings.entries()) { yield* pause(); cut(far(n, Math.sinh(r), Math.min(BY_RING, rings[0] / 10)), `ring ${c} ${side} ${k}`, (j) => tiles.sheetOf(triTile[j]) === s); }
      }
    }
  }
  // (and where a seam has parted a line of a cut, that point is on it too)
  for (let i = ruled.n; i < knife.n; i++) { const p = knife.pt(i); for (const { n, c } of cuts) if (Math.abs(mdot(p, n)) < ON_LINE) on[i] = c; }
  yield* pause();
  mend();
  yield* retile();
  yield* pause();
  if (ends.length) for (let i = 0; i < knife.n; i++) { const p = knife.pt(i); for (const { n, c } of ends) if (Math.abs(mdot(p, n)) < BY_END) on[i] = c; }
  return { ...finish(knife, triTile, { tiles, ref: { st, geo }, root, near, base, on, facet, corner: base.corner ?? Array(base.n).keys() }), ruled };
}

/**
 * For each hexagon, front or back, some of its tiles in the reference, the nearest to the middle first: the ones it may be told by (standOn). None that is seen in a mirror or over a cross-cap: the
 * print is the same there, and the model's tree of pants leads to no such tile.
 */
function nearOnes(tiles) {
  const { geo, list } = tiles, seen = new Set([0]), todo = [0], found = new Map(), want = 2 * geo.hex.filter((H) => !H.flat).length, far = (t) => apply(list[t].M, geo.hex[list[t].y].centre)[2];
  let full = 0;
  for (let k = 0; k < todo.length && k < 400 && !(full === want && k > 24); k++) {
    const t = list[todo[k]], key = 2 * t.y + t.par;
    if (!t.flat && handOf(t) === tiles.hand) { if (!found.has(key)) found.set(key, []); const own = found.get(key); own.push(todo[k]); if (own.length === COPIES) full++; }
    for (const { id } of tiles.next(todo[k])) if (!seen.has(id)) { seen.add(id); todo.push(id); }
  }
  for (const [key, own] of found) found.set(key, own.sort((a, b) => far(a) - far(b)).slice(0, COPIES));
  return found;
}

/**
 * The mesh as it comes from the knife, made a body: every hexagon is given points of its own, so that a point of a cut or of a seam is there once for either side,
 * and each point its weights. polys: the reference's hexagons, where they are known already; on: the cut that each of the first points is on, or none.
 */
export function finish(knife, triTile, { tiles, ref, root, near, base, on, facet, corner, polys = ref.geo.hex.map((H) => (H.flat ? null : polygonOf(H))) }) {
  const m = knife.done(), { tri } = m, corners = Array.from(corner), tile = Array(m.n).fill(-1), more = [], copies = new Map();
  for (let j = 0; j < tri.length; j++) {
    const v = tri[j], t = triTile[(j - (j % 3)) / 3], key = v * 65536 + t;
    if (tile[v] < 0) tile[v] = t; else if (tile[v] !== t) {
      if (!copies.has(key)) { copies.set(key, m.n + more.length); more.push(v); tile.push(t); }
      tri[j] = copies.get(key);
    }
  }
  const n = m.n + more.length, grown = (A) => { const B = new Float64Array(3 * n); B.set(A); more.forEach((v, i) => B.set(A.subarray(3 * v, 3 * v + 3), 3 * (m.n + i))); return B; };
  const X = grown(m.X), N = grown(m.N), P = grown(m.P);
  return { n, X, N, P, tri, tile: Uint16Array.from(tile, (t) => Math.max(0, t)), triTile: Uint16Array.from(triTile), twin: Int32Array.from({ length: n }, (_, i) => m.weld[i < m.n ? i : more[i - m.n]]), on: Int32Array.from({ length: n }, (_, i) => on[i < m.n ? i : more[i - m.n]] ?? -1), corner: Int32Array.from({ length: n }, (_, i) => corners[i < m.n ? i : more[i - m.n]] ?? -1), ...weighed({ tiles, polys, ref }, P, tile), facet: Int32Array.from(facet), tiles, polys, ref, root, near, base };
}

/** How the points at the places P go with their hexagons, the numbers of whose tiles are in `tile`: { W, S, deep }. */
function weighed({ tiles, polys, ref }, P, tile) {
  const n = P.length / 3, W = new Float64Array(6 * n), S = new Float64Array(3 * n), back = new Map();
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
  return { W, S, deep };
}

/**
 * The map for points that are of no body: a painted figure stands as it is, at any Length and Twist and however the surface is cut, and only the places of its points are asked for. P: their places in the
 * pattern of `home`, a model of the surface as it opens, three numbers each, about a middle that `centre` carries into its home frame. Null where that pattern cannot be told in the model's words
 * (body-chain.js). Once for each way of cutting the surface; placesOf does the rest.
 */
export function* pointsOn(home, P, centre, model, pause) {
  const { st, geo } = home, like = fits({ ref: home }, model) ? { st, from: I3 } : yield* liking(home, asItStands(model), pause);
  if (!like) return null;
  yield* pause();
  const at = cloneState(like.st);
  at.view = I3.slice();
  const known = like.st === st ? [] : endsNear(geo, st.root, 0, mul(inv(centre), mul(inv(st.view), geo.M[st.root]))), ref = { st: at, geo: geometry(at) }, to = mul(like.from, centre), out = createTiles(ref.geo, at.root), under = out.list[out.find([to[2], to[5], to[8]])];
  const tiles = createTiles(ref.geo, under.y, under.par, stoodBy(ref.geo, under, mul(inv(to), under.M), known)), near = nearOnes(tiles), root = (near.get(2 * at.root) ?? near.get(2 * ref.geo.hex.findIndex((H) => !H.flat)))[0], polys = ref.geo.hex.map((H) => (H.flat ? null : polygonOf(H)));
  const n = P.length / 3, tile = new Uint16Array(n), body = { n, P, tile, tiles, polys, ref, root, near };
  for (let i = 0, t = 0; i < n; i++) { if (i % 1024 === 0) yield* pause(); tile[i] = t = tiles.find([P[3 * i], P[3 * i + 1], P[3 * i + 2]], t); }
  yield* pause();
  return { ...body, ...weighed(body, P, tile) };
}

const sheets = new WeakMap();
/**
 * The mesh of the shape that the surface opens with (body-mesh.js, closedBody), on this body: { n, X, N, P, tri, twin, ends }, and what placesOf and standOn ask of a body. In steps (in-steps.js),
 * and kept.
 *
 * His cuts give a body a mesh and a sheet of its own. This one stays: its points are the shape's, in the shape's order, and all in the one lift that its own sheet is in, whatever he has cut
 * since. So the tile that Unfold lays flat is that of the surface as he found it (body-open.js), and a cut or a slide only moves the pattern on it. Where some of its sides had to be halved for that
 * (foundFor) the new points stand after the shape's own, and `ends` has the two that each lies between.
 */
export function* foundOn(body) {
  if (sheets.has(body)) return sheets.get(body);
  const { base, tiles, polys, ref, near, root } = body, { X, N, P, tri, twin, ends } = base.own ?? { ...base, twin: base.weld, ends: [] }, n = P.length / 3, tile = new Uint16Array(n), W = new Float64Array(6 * n), S = new Float64Array(3 * n), some = 3072;
  let deep = null;
  for (let from = 0, t = 0; from < n; from += some) {
    const p = P.subarray(3 * from, 3 * (from + some)), own = tile.subarray(from, from + some);
    for (let i = 0; i < own.length; i++) own[i] = t = tiles.find([p[3 * i], p[3 * i + 1], p[3 * i + 2]], t);
    const w = weighed(body, p, own);
    W.set(w.W, 6 * from); S.set(w.S, 3 * from);
    if (w.deep) (deep ??= new Float64Array(2 * n)).set(w.deep, 2 * from);
    yield;
  }
  const found = { n, X, N, P, tri, twin, ends, tile, tiles, polys, ref, near, root, W, S, deep, triTile: null, on: null, facet: null, corner: null };
  sheets.set(body, found);
  return found;
}

/** The number of an edge of the closed body: the same on every side of a sewn edge and of a cut. */
const SPAN = 4194304, edgeOf = (twin, a, b) => { const p = twin[a], q = twin[b]; return p < q ? p * SPAN + q : q * SPAN + p; };

/** Which edge of the triangle is the longest in the pattern: 0 from its first point to its second, and so on. */
function longestOf(P, a, b, c) {
  const far = (p, q) => P[3 * p + 2] * P[3 * q + 2] - P[3 * p] * P[3 * q] - P[3 * p + 1] * P[3 * q + 1], x = far(a, b), y = far(b, c), z = far(c, a);
  return y > x + 1e-12 ? (z > y + 1e-12 ? 2 : 1) : z > x + 1e-12 ? 2 : 0;
}

/**
 * The body with the marked edges halved (edgeOf), and every triangle that has one parted there: at its longest edge first, so that its parts are no thinner than it
 * was. Without `triTile` (the closed body's own mesh, whose triangles lie over the hexagons as they please) a new point is told in the hexagon that holds it.
 * -> { body, fresh: the numbers of the triangles that are new, ends: for each new point the two that it lies between }
 */
function halve(body, marked) {
  const { n, tri, triTile, facet, twin, tile, tiles, on, corner } = body, count = tri.length / 3, X = [], N = [], P = [], made = new Map(), firsts = new Map(), own = [], ownTwin = [], ownOn = [], ends = [];
  const between = (a, b, t) => {
    const key = a < b ? a * SPAN + b : b * SPAN + a, had = made.get(key);
    if (had !== undefined) return had;
    const v = n + X.length / 3, p = unitPt([0, 1, 2].map((k) => body.P[3 * a + k] + body.P[3 * b + k])), m = [0, 1, 2].map((k) => body.N[3 * a + k] + body.N[3 * b + k]), l = Math.hypot(...m) || 1, edge = edgeOf(twin, a, b);
    for (let k = 0; k < 3; k++) { X.push((body.X[3 * a + k] + body.X[3 * b + k]) / 2); N.push(m[k] / l); P.push(p[k]); }
    own.push(t ?? tiles.find(p, tile[a])); ends.push(a, b);
    if (!firsts.has(edge)) firsts.set(edge, v);
    ownTwin.push(firsts.get(edge));
    if (on) ownOn.push(on[a] === on[b] ? on[a] : -1);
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
  const outTri = new Uint32Array(3 * (count + 3 * many)), outTile = triTile && new Uint16Array(count + 3 * many), outFacet = facet && new Int32Array(count + 3 * many), fresh = [];
  let to = 0;
  const lay = (a, b, c, t, j) => { outTri[3 * to] = a; outTri[3 * to + 1] = b; outTri[3 * to + 2] = c; if (outTile) outTile[to] = t; if (outFacet) outFacet[to] = facet[j]; to++; };
  for (let j = 0; j < count; j++) {
    const a = tri[3 * j], b = tri[3 * j + 1], c = tri[3 * j + 2], t = triTile ? triTile[j] : null;
    if (longest[j] < 0) { lay(a, b, c, t, j); continue; }
    const v = [a, b, c];
    for (const p of partedAt(v, v.map((x, k) => (marked.has(edgeOf(twin, x, v[(k + 1) % 3])) ? between(x, v[(k + 1) % 3], t) : -1)), longest[j])) { fresh.push(to); lay(...p, t, j); }
  }
  const total = n + X.length / 3, told = weighed(body, P, own), join = (A, B, w) => { const C = new Float64Array(w * total); if (A) C.set(A); if (B) C.set(B, w * n); return C; };
  return { fresh, ends, body: { ...body, n: total, X: join(body.X, X, 3), N: join(body.N, N, 3), P: join(body.P, P, 3), W: join(body.W, told.W, 6), S: join(body.S, told.S, 3), deep: body.deep || told.deep ? join(body.deep, told.deep, 2) : null, tri: outTri.slice(0, 3 * to), triTile: outTile && outTile.slice(0, to), facet: outFacet && outFacet.slice(0, to), kept: undefined, tile: Uint16Array.from([...tile, ...own]), twin: Int32Array.from([...twin, ...ownTwin]), on: on && Int32Array.from([...on, ...ownOn]), corner: corner && Int32Array.from({ length: total }, (_, i) => corner[i] ?? -1) } };
}

/** An edge is no longer than this in the pattern of the model, where halving it twice can see to that: a line of the print is drawn by pieces as long as the edges. */
const LONG = 0.3;
/** A triangle that the map leaves this much smaller than those about it is on the way to being turned over. */
const SQUEEZED = 0.1;
/** How often it may be made finer, each time only what the last has made being looked at again; an edge shorter than this is left as it is, and so is a triangle as thin as that, a splinter that nobody sees and that halving leaves a splinter. */
const ROUNDS = 12, SHORT = 2e-3, THIN = 1e-4;
/**
 * The settings a body is made ready for, beside the model's own: each cut's Twist and Length half way to where his hand may take them, and all the way. What is well all
 * the way is well half way, but where a cut is long, or the model far from the reference: there may be no end to it then, and half way, the likelier, has the first go.
 */
const REACHES = [[{ tw: -0.25 }, { tw: 0.25 }, { len: 0.85 }, { len: 1.2 }], [{ tw: -0.5 }, { tw: 0.5 }, { len: 0.7 }, { len: 1.5 }]];
/**
 * What a slider does to a cut as long as 8, half a turn round it, is for the lines beside the cut (ringsBeside); where they do not see to it each round leaves as much to be halved as the
 * last. So a body is made no finer for a slider once a round asks for more edges than one for each so many of its points, nor beyond so many times the points of the closed body; and for
 * its own setting not beyond MOST points.
 */
const SHARE = 8, FOR_SLIDERS = 1.3, MOST = 48000;

/**
 * The body made finer where the map onto the model asks for it: where it draws an edge out long, and where a flat triangle would miss its bend by so much
 * as to be turned over, at the model's own Lengths and Twists or with one slider elsewhere.
 */
function* ready(body, model, pause) {
  const { st, geo } = model, own = [{ hexagons: hexagonsOf(body, model), pants: st.pants.map((_, y) => y) }], at = (c, r) => {
    const other = cloneState(st), x = other.cuts[c];
    if (r.len) x.len = Math.max(LEN_MIN, Math.min(Math.max(LEN_MAX, x.len), r.len * x.len)); else x.tw = r.tw;
    // (a slider changes the hexagons of the pants beside its cut, and no other)
    return { hexagons: hexagonsOf(body, { st: other, geo: geometry(other) }), pants: [...new Set(geo.sides[c].map((q) => q.y))] };
  };
  let well = null;
  const joints = Object.keys(st.cuts).filter((c) => isJoint(st.cuts[c])), { n } = body, go = function* (settings) {
    // (no finer since it was last looked at)
    if (settings === own && well === body) return;
    for (let round = 0, fresh = null; round < ROUNDS; round++) {
      const marked = yield* tooCoarse(body, settings, fresh, settings === own && round < 2, pause);
      if (!marked.size || body.n + marked.size > (settings === own ? MOST : FOR_SLIDERS * body.base.n) || (settings !== own && marked.size * SHARE > body.n)) break;
      yield* pause();
      ({ body, fresh } = halve(body, marked));
    }
    if (settings === own) well = body;
  };
  yield* go(own);
  // (its own setting again after the others: a triangle that was well as a whole need not be so in its parts)
  const hard = body.n > n || joints.some((c) => straightAt(geo, c, st.cuts[c].len) > 0);
  // (a curve that is not shown has no slider, though a famous shape may set it elsewhere: it gets what the others leave. An arc has none for a Twist)
  for (const cuts of [joints.filter((c) => st.cuts[c].vis), joints.filter((c) => !st.cuts[c].vis)]) for (const l of hard ? REACHES : REACHES.slice(1)) { if (!cuts.length) break; yield* pause(); yield* go(cuts.flatMap((c) => l.filter((r) => r.len || isRound(st.cuts[c])).map((r) => at(c, r)))); yield* go(own); }
  return body;
}

/**
 * The edges (edgeOf) of the triangles `js` that the map leaves much smaller than those about them, put with `marked`. area0, img: how large every triangle of `about`
 * is in the reference and as it is mapped, less than nothing if it is turned over; sum: room for two numbers a point.
 */
function squeezed({ tri, twin, P }, js, about, area0, img, sum, marked) {
  const least = Math.cosh(SHORT), far = (p, q) => P[3 * p + 2] * P[3 * q + 2] - P[3 * p] * P[3 * q] - P[3 * p + 1] * P[3 * q + 1];
  for (const j of about) for (let k = 3 * j; k < 3 * j + 3; k++) { const v = 2 * tri[k]; sum[v] = sum[v + 1] = 0; }
  for (const j of about) for (let k = 3 * j; k < 3 * j + 3; k++) { const v = 2 * tri[k]; sum[v] += Math.abs(img[j]); sum[v + 1] += area0[j]; }
  for (const j of js) {
    const a = tri[3 * j], b = tri[3 * j + 1], c = tri[3 * j + 2];
    // (nor is one to be judged by a thin one beside it that the map swells)
    if (!(img[j] < SQUEEZED * area0[j] * Math.min(1, (sum[2 * a] + sum[2 * b] + sum[2 * c]) / (sum[2 * a + 1] + sum[2 * b + 1] + sum[2 * c + 1])))) continue;
    const w = [far(a, b), far(b, c), far(c, a)];
    if (2 * area0[j] > THIN * Math.acosh(Math.max(...w))) w.forEach((x, k) => { if (x > least) marked.add(edgeOf(twin, tri[3 * j + k], tri[3 * j + ((k + 1) % 3)])); });
  }
}

/** The edges (edgeOf) that are to be halved, of the triangles `fresh`, or of all. long: those that are too long in the model's own pattern, too. */
function* tooCoarse(body, settings, fresh, long, pause) {
  const { n, tri, triTile, twin, P, tiles: { list, hand } } = body, count = triTile.length, marked = new Set(), isFresh = new Uint8Array(count);
  if (fresh) for (const j of fresh) isFresh[j] = 1; else isFresh.fill(1);
  // for each pair of pants the triangles to be looked at, and those about them, to be compared with
  const look = body.polys.map(() => []), about = body.polys.map(() => []), by = new Uint8Array(n), area0 = new Float64Array(count), img = new Float64Array(count), places = new Float64Array(3 * n), sum = new Float64Array(2 * n), told = new Int32Array(n).fill(-1);
  for (let j = 0; j < count; j++) if (isFresh[j]) by[tri[3 * j]] = by[tri[3 * j + 1]] = by[tri[3 * j + 2]] = 1;
  for (let j = 0; j < count; j++) if (by[tri[3 * j]] || by[tri[3 * j + 1]] || by[tri[3 * j + 2]]) { (isFresh[j] ? look : about)[list[triTile[j]].y].push(j); area0[j] = areaOf(P, 3 * tri[3 * j], 3 * tri[3 * j + 1], 3 * tri[3 * j + 2]); }
  // (all in the hexagon's own frame, where a back one is seen from behind: far out in the pattern the numbers are so long that a small area is lost in them)
  const map = (H, js, time) => {
    for (const j of js) {
      const side = list[triTile[j]].par ? -1 : 1, a = tri[3 * j], b = tri[3 * j + 1], c = tri[3 * j + 2];
      if (told[a] !== time) { told[a] = time; pointIn(body, H, side, a, places, 3 * a); }
      if (told[b] !== time) { told[b] = time; pointIn(body, H, side, b, places, 3 * b); }
      if (told[c] !== time) { told[c] = time; pointIn(body, H, side, c, places, 3 * c); }
      img[j] = hand * side * areaOf(places, 3 * a, 3 * b, 3 * c);
    }
  };
  for (const [time, { hexagons, pants }] of settings.entries()) {
    for (const y of pants) {
      yield* pause();
      map(hexagons[y], look[y], time);
      // (few are so small at all: only then what is about them is worth the asking)
      const small = look[y].filter((j) => img[j] < SQUEEZED * area0[j]);
      if (small.length) { map(hexagons[y], about[y], time); squeezed(body, small, look[y].concat(about[y]), area0, img, sum, marked); }
      if (!long) continue;
      const most = Math.cosh(LONG), far = (p, q) => places[3 * p + 2] * places[3 * q + 2] - places[3 * p] * places[3 * q] - places[3 * p + 1] * places[3 * q + 1];
      for (const j of look[y]) for (let k = 0; k < 3; k++) { const a = tri[3 * j + k], b = tri[3 * j + ((k + 1) % 3)]; if (far(a, b) > most) marked.add(edgeOf(twin, a, b)); }
    }
  }
  return marked;
}

/** (The last geometry made so, for its state: a step of a slider asks for it more than once. The view may have gone on without a change of the cuts.) */
const madeUp = new WeakMap();
export function asItStands(model) {
  if (!isGeoStale(model)) return model;
  const { st } = model, word = [st._cutsVer, st.root, ...st.view].join(), had = madeUp.get(st);
  if (had?.word === word) return had.model;
  const now = { ...model, geo: geometry(st) };
  madeUp.set(st, { word, model: now });
  return now;
}

/** Are the model's pairs of pants joined as the body's are? (Its Lengths, its Twists and which of its cuts are shown are nobody's business here.) */
export function fits(body, model) {
  const word = (st) => st.pants.map((p) => p.map(keyOf).join()).join(';');
  return !!body && !!model && model.kind === 'H' && word(body.ref.st) === word(model.st);
}

/**
 * The body of a model, found by the model alone: the surface's closed body, told in the model's words (body-chain.js), and made as fine as the map onto the model asks. A
 * model far from that reference has it laid on itself: else each of its points would be drawn out and slid along by every cut at each step of a slider.
 */
export const bodyFor = (model) => whole(bodyOf(model, createRest()));
/** The same in steps (in-steps.js). */
export function* bodyOf(model, pause) {
  model = asItStands(model);
  // (22f: its one pair of pants is squeezed onto its waist)
  if (model.st.pants.length === 1 && model.geo.hex[0].flat) return null;
  const base = yield* closing(model, pause);
  yield* pause();
  const own = base?.laid && Object.entries(model.st.cuts).some(([c, x]) => x.len !== base.home.st.cuts[c]?.len || x.tw !== base.home.st.cuts[c].tw) && base.laid(model);
  // (with no cut of his yet the page's own closed figure shows the print where its own map has it, at any Lengths and Twists: it stays there when the figure is this body)
  if (own) { const body = yield* ready(yield* layingOn({ ...base, ...own }, model.st, own.P, own.centre, [], pause), model, pause); if (holds(body)) return body; }
  const like = base && (yield* liking(base.home, model, pause));
  if (!like) return null;
  const { st, geo } = base.home;
  base.ends ??= yield* endsNear(geo, st.root, 0, mul(inv(base.centre), mul(inv(st.view), geo.M[st.root])), pause);
  yield* pause();
  const laid = yield* layingOn(base, like.st, base.P, mul(like.from, base.centre), base.ends, pause), body = (isFar(like.st, model.st) && (yield* laidOn(laid, model, model, pause))) || (yield* ready(laid, model, pause));
  return holds(body) ? body : null;
}
/** Is a model so far from its reference: a cut's Twist by more than this, or its Length by more than so many times? */
const FAR = { tw: 0.25, len: 1.5 };
const isFar = (a, b) => Object.keys(b.cuts).some((c) => isJoint(b.cuts[c]) && (Math.abs(b.cuts[c].tw - a.cuts[c].tw) > FAR.tw || Math.abs(Math.log(b.cuts[c].len / a.cuts[c].len)) > Math.log(FAR.len)));

/**
 * The body after a cut of his own (or after one is joined again, with other pairs of pants than before). before: the model as it was at that moment, `{ ...model }` taken
 * before doCut; after: as it is with it; the page's Cut leaves the picture where it is, and so each point of the body keeps the place it has there. (With `afresh` it does
 * not: that is the body of the model alone, bodyFor.)
 */
export const bodyAfter = (body, before, after) => whole(bodyNext(body, before, after, createRest()));
/** The same in steps. */
export function* bodyNext(body, before, after, pause) {
  before = asItStands(before); after = asItStands(after);
  const next = yield* laidOn(body, before, after, pause);
  if (next) return next;
  const fresh = yield* bodyOf(after, pause);
  return fresh && { ...fresh, afresh: true };
}
/** A side drawn flat may be so far from the print at its middle, in the pattern: a hair of the picture. Shorter sides than LOOK are taken to be well. */
const FLAT = 0.02, LOOK = 0.1;
/** The sides (edgeOf) of the mesh that miss the bend of the print beside a cut that he has slid far: to be halved. Q: where its points lie in the model's pattern, in one lift. In steps. */
function* tooFlat(mesh, Q, model) {
  const { tri, twin, P, tile, tiles } = mesh, most = Math.cosh(LOOK), long = new Map(), marked = new Set();
  for (let j = 0; j < tri.length; j++) {
    const a = tri[j], b = tri[j % 3 === 2 ? j - 2 : j + 1];
    if (Q[3 * a + 2] * Q[3 * b + 2] - Q[3 * a] * Q[3 * b] - Q[3 * a + 1] * Q[3 * b + 1] > most) long.set(edgeOf(twin, a, b), [a, b]);
  }
  yield;
  const sides = [...long], middle = (A, [a, b]) => unitPt([A[3 * a] + A[3 * b], A[3 * a + 1] + A[3 * b + 1], A[3 * a + 2] + A[3 * b + 2]]), some = 2048;
  for (let from = 0; from < sides.length; from += some) {
    const part = sides.slice(from, from + some), mids = new Float64Array(3 * part.length), own = part.map(([, e], i) => { const p = middle(P, e); mids.set(p, 3 * i); return tiles.find(p, tile[e[0]]); });
    const { places } = placesOf({ ...mesh, n: own.length, tile: own, kept: undefined, ...weighed(mesh, mids, own) }, model, { places: new Float64Array(mids.length), whole: true });
    part.forEach(([key, e], i) => { if (dist(middle(Q, e), places.subarray(3 * i, 3 * i + 3)) > FLAT) marked.add(key); });
    yield;
  }
  return marked;
}
/**
 * That mesh (foundOn) as the model's print asks for it, and its points' places in the model's pattern, all in one lift: { n, X, N, tri, twin, ends, places }. Where he has slid a cut far, the sides
 * beside it are halved until the print on them is in its place and no triangle is turned over. In steps.
 */
export function* foundFor(body, model) {
  const at = (m) => placesOf(m, model, { places: new Float64Array(3 * m.n), whole: true }).places, slid = hexagonsOf(body, model).some((H) => H && (H.last >= 0 || H.keep.some(Boolean)));
  let mesh = yield* foundOn(body), places = at(mesh);
  const most = CARRIED * (mesh.n - mesh.ends.length / 2);
  for (let round = 0; slid && round < ROUNDS; round++) {
    yield;
    const marked = yield* tooFlat(mesh, places, model), { tri } = mesh, js = Int32Array.from({ length: tri.length / 3 }, (_, j) => j), areas = (P) => Float64Array.from(js, (j) => areaOf(P, 3 * tri[3 * j], 3 * tri[3 * j + 1], 3 * tri[3 * j + 2]));
    squeezed(mesh, js, js, areas(mesh.P), areas(places), new Float64Array(2 * mesh.n), marked);
    if (!marked.size || mesh.n + marked.size > most) break;
    yield;
    const made = halve(mesh, marked);
    yield;
    mesh = { ...made.body, ends: mesh.ends.concat(made.ends) }; places = at(mesh);
  }
  const { n, X, N, tri, twin, ends } = mesh;
  return { n, X, N, tri, twin, ends, places };
}

/** A body laid anew, on the pattern of `after`, with every point at the place that `before` has drawn it to. Null where too much of the print is folded over there. */
function* laidOn(body, before, after, pause) {
  // the closed body with the lines of its cuts in the mesh, each point where the last cuts have drawn it to, for there it has the place it has; made finer where a
  // slider has sheared it. (Told anew by the closed body's own points, a curve that stays would come out toothed once its Length had been moved: the pattern is drawn
  // out more on one side of it than on the other, and the line would pass between two points of the mesh elsewhere than it did)
  const { n, tri, facet } = body.ruled, first = (A, w) => A.slice(0, w * n);
  let mesh = { ...body, n, X: first(body.X, 3), N: first(body.N, 3), P: first(body.P, 3), W: first(body.W, 6), S: first(body.S, 3), deep: body.deep && first(body.deep, 2), tile: first(body.tile, 1), tri, facet, on: first(body.on, 1), corner: first(body.corner, 1), twin: first(body.twin, 1), triTile: null, kept: undefined }, told = null;
  const many = (yield* closing(after, pause)).n;
  for (let round = 0, fresh = null; round < ROUNDS; round++) {
    yield* pause();
    told = yield* toldAnew(mesh, before, fresh, pause);
    const { marked, missed } = told, room = FINER * many - mesh.n - marked.size;
    // (what is on the way to being turned over goes first, and then where the print is off by the most)
    if (room > 0) for (const [e] of missed.sort((a, b) => b[1] - a[1]).slice(0, room)) marked.add(e);
    if (!marked.size || mesh.n + marked.size > CARRIED * many) break;
    yield* pause();
    ({ body: mesh, fresh } = halve(mesh, marked));
  }
  if (told.folded > FOLDED) return null;
  // (own: the mesh of the shape he found, with its places now. It goes along from body to body: foundOn)
  yield* pause();
  const { places: P, ...found } = yield* foundFor(body, before), own = { ...found, P };
  const { y, par, M } = body.tiles.list[0], next = yield* ready(yield* layingOn({ ...told.base, own }, after.st, told.base.P, mul(mul(inv(after.st.view), before.st.view), told.home), yield* endsNear(before.geo, y, par, M, pause), pause), after, pause);
  return holds(next) ? next : null;
}
/**
 * The closed body's mesh gets at most CARRIED times the points it has as the surface opens. A Twist of more than half a turn round a cut as long as 8 shears the strip
 * beside it past all halving; where so large a part of the print is folded over then, the body is made afresh, and the print there is smooth again.
 */
const CARRIED = 1.75, FOLDED = 0.01;
/**
 * Where the map bends between the two ends of an edge so far that the print in the middle of it would be off by MISSED of the body's size, the edge is halved, until there are
 * FINER times the points: a dark band of Klein's surface is as thin as some of these edges are long, and had teeth.
 */
const MISSED = 1e-3, FINER = 1.6;
const _middle = { W: new Float64Array(6), S: new Float64Array(3), deep: null }, _place = new Float64Array(3);
/**
 * A mesh of the closed body with the places its points have in the model. Every Twist winds the sheet up, and in one lift it would soon lie so far out that its
 * numbers say nothing: so each triangle is told in the lift in which the hexagon of its first corner is told (standOn), and the corners beyond a side of that
 * hexagon by the way over it. A point whose triangles are told in several lifts is there once for each: the sheet is sewn there, too.
 * -> { base: the closed body so, home, marked: the edges to be halved first, missed: [edge, by how much] of those that the map bends between, folded: how large a part of the
 *      print is turned over }
 * fresh: the triangles that the last halving has made; how far the map bends on the others is known already.
 */
function* toldAnew(mesh, model, fresh, pause) {
  const { tiles, tile, twin } = mesh, { list } = tiles, { at, home } = standOn(mesh, model), Q = inHexagons(mesh, model), at3 = (A, v) => [A[3 * v], A[3 * v + 1], A[3 * v + 2]];
  /** Where the tile b stands when a stands where it is told: by the shortest way over the tiles between them. */
  const ways = new Map(), beside = (a, b) => {
    const key = a * SPAN + b;
    if (!ways.has(key)) {
      const M = new Map([[a, at(a)]]), todo = [a];
      for (const u of todo) {
        if (M.has(b)) break;
        for (const { id, via } of tiles.next(u)) if (!M.has(id)) { M.set(id, mul(M.get(u), stepOf(model.geo, list[u].y, list[u].par, via).M)); todo.push(id); }
      }
      ways.set(key, M.get(b));
    }
    return ways.get(key);
  };
  const tri = new Uint32Array(mesh.tri.length), from = [], P = [], weld = [], firsts = new Map(), had = new Map();
  for (let j = 0; j < tri.length; j++) {
    if (j % 1024 === 0) yield* pause();
    const lead = tile[mesh.tri[j - (j % 3)]], v = mesh.tri[j], p = apply(beside(lead, tile[v]), at3(Q, v)), key = twin[v] * 1024 + 2 * list[lead].y + list[lead].par;
    if (!had.has(key)) had.set(key, []);
    // (its places in one lift are far apart, or one)
    let i = had.get(key).find((k) => Math.abs(P[3 * k] - p[0]) + Math.abs(P[3 * k + 1] - p[1]) < 1e-6 * p[2]);
    if (i === undefined) {
      i = from.length;
      had.get(key).push(i); from.push(v); P.push(...p);
      if (!firsts.has(twin[v])) firsts.set(twin[v], i);
      weld.push(firsts.get(twin[v]));
    }
    tri[j] = i;
  }
  const base = { ...mesh.base, n: from.length, X: Float64Array.from(from.flatMap((v) => at3(mesh.X, v))), N: Float64Array.from(from.flatMap((v) => at3(mesh.N, v))), P: Float64Array.from(P), tri, facet: mesh.facet, weld: Int32Array.from(weld), on: Int32Array.from(from, (v) => mesh.on[v]), corner: Int32Array.from(from, (v) => mesh.corner[v]) };
  const js = Array.from({ length: tri.length / 3 }, (_, j) => j), areas = ({ P }, t) => Float64Array.from(js, (j) => areaOf(P, 3 * t[3 * j], 3 * t[3 * j + 1], 3 * t[3 * j + 2])), now = areas(base, tri), marked = new Set(), missed = [];
  yield* pause();
  squeezed(mesh, js, js, areas(mesh, mesh.tri), now, new Float64Array(2 * mesh.n), marked);
  yield* pause();
  // (a hexagon with the Lengths and the Twists it had is as it was, and nothing bends there)
  const hexagons = hexagonsOf(mesh, model), bends = hexagons.map((H) => !!H && (H.last >= 0 || H.keep.some((k) => k !== null))), back = new Map(), seen = new Set(), size = mesh.base.size;
  let count = 0;
  if (bends.includes(true)) for (const j of fresh ?? js) for (let k = 0; k < 3; k++) {
    if (count++ % 512 === 0) yield* pause();
    const v = mesh.tri[3 * j + k], w = mesh.tri[3 * j + ((k + 1) % 3)], e = edgeOf(twin, v, w);
    if ((!bends[list[tile[v]].y] && !bends[list[tile[w]].y]) || marked.has(e) || seen.has(e) || (mesh.deep && (mesh.deep[2 * v] > 0 || mesh.deep[2 * w] > 0))) continue;
    seen.add(e);
    // where the map has the middle of the edge, and where the triangle has it
    const m = unitPt([0, 1, 2].map((q) => mesh.P[3 * v + q] + mesh.P[3 * w + q])), t = tiles.find(m, tile[v]), { y, par } = list[t];
    if (!hexagons[y]) continue;
    if (!back.has(t)) back.set(t, inv(list[t].M));
    weigh(mesh.polys[y], apply(back.get(t), m), _middle.W, 0, _middle.S, 0);
    pointIn(_middle, hexagons[y], par ? -1 : 1, 0, _place, 0);
    const [a, b, c] = [0, 1, 2].map((q) => at3(base.P, tri[3 * j + ((k + q) % 3)])), at = apply(beside(tile[mesh.tri[3 * j]], t), _place), sum = a.map((x, q) => x + b[q]), l = Math.sqrt(-mdot(sum, sum)), d = at.map((x, q) => x - sum[q] / l), g = b.map((x, q) => x - a[q]), h = c.map((x, q) => x - sum[q] / 2);
    // (told by the triangle's own sides, there and on the body)
    const gg = mdot(g, g), gh = mdot(g, h), hh = mdot(h, h), dg = mdot(d, g), dh = mdot(d, h), area = gg * hh - gh * gh;
    if (!(area > 1e-9 * gg * hh)) continue;
    const u = (dg * hh - dh * gh) / area, x = (dh * gg - dg * gh) / area, [A, B, C] = [0, 1, 2].map((q) => at3(base.X, tri[3 * j + ((k + q) % 3)]));
    const by = Math.hypot(...A.map((_, q) => u * (B[q] - A[q]) + x * (C[q] - (A[q] + B[q]) / 2)));
    if (by > MISSED * size) missed.push([e, by]);
  }
  return { base, home, marked, missed, folded: now.reduce((s, a) => s + Math.max(0, -a), 0) / now.reduce((s, a) => s + Math.abs(a), 0) };
}

/**
 * Does every hexagon of the pattern lie on the body once, front and back? Its triangles have the hexagon's own area then: π less π / k for a cone point of order k. (One
 * with an open funnel has no such area.) After three long cuts the page's arithmetic leaves up to 0.004 of it to the neighbour; a hexagon that is not there, or is there
 * twice, is off by all of it. A horn ends where it has faded away, and a cusp's hexagon lacks what lies beyond: up to HORN, and no less than nothing.
 * Of a mirror with corners the pants are there once in all, as front and back together: the mirror runs down the middle of the ones at its neck, and round the edge of the others.
 * And do they all lie the same way up (body-tiles.js, hand)? The sheet of a surface with both a mirror with corners and a cross-cap alone (∗23×) goes on over the cross-cap: there is no body for that yet.
 */
const WHOLE = 0.02, HORN = 0.12;
function holds({ tri, triTile, P, tiles: { list, hand }, ref: { st, geo } }) {
  const sum = new Float64Array(2 * st.pants.length);
  if ([...new Set(triTile)].some((t) => handOf(list[t]) !== hand)) return false;
  for (let j = 0; j < triTile.length; j++) { const t = list[triTile[j]]; sum[2 * t.y + t.par] += 2 * Math.atan(areaOf(P, 3 * tri[3 * j], 3 * tri[3 * j + 1], 3 * tri[3 * j + 2]) / 2); }
  return st.pants.every((p, y) => {
    if (geo.hex[y].flat || p.some((e) => e.c !== undefined && st.cuts[e.c].open)) return true;
    const { end } = geo.hex[y], area = end.reduce((s, E, i) => s - (E.kind === 'cone' ? Math.PI / (p[i].f === undefined ? st.corners[p[i].k] : st.orders[p[i].f]) : 0), Math.PI), [front, back] = [sum[2 * y], sum[2 * y + 1]];
    return (st.mirrorDouble || inCollar(p) ? [front + back] : [front, back]).every((there) => there - area < WHOLE && there - area > -WHOLE - HORN * end.filter((E) => E.kind === 'cusp').length);
  });
}

// ---- the map ------------------------------------------------------------------------------------------------------------

/**
 * Where the tiles of the body stand in the model's pattern, about the middle of the sheet: at(t); and `home`, the motion from there into the model's home frame.
 *
 * The print is the same at every copy of a place. So each hexagon, front or back, is told by the copy of it that stands nearest the middle: a sheet in one lift
 * would run far out as the Twists wind it up, where the print is small and numbers are short. `whole`: in one lift all the same, for whoever lays the sheet out
 * (Unfold): neighbours on it are then neighbours in the pattern, over the cuts and seams too.
 */
export function standOn(body, model, whole = false) {
  const { tiles: { list }, near, root } = body, { st, geo } = asItStands(model), Mc = new Array(list.length), best = new Map();
  // (the hexagon under the middle stays where it is, and every other goes by its word from there: from middle to middle, where no number is long)
  const mid = (t) => (Mc[t] ??= list[t].up < 0 ? mul(list[t].M, geo.C[list[t].y]) : mul(mid(list[t].up), stepOf(geo, list[list[t].up].y, list[list[t].up].par, list[t].via).Mc)), word = (t) => mul(mid(t), geo.Ci[list[t].y]);
  // (the sheet's own root is where the model's tree of pants has that hexagon. The model itself goes on to stand on another one as the pattern is moved, reroot: st.root is
  // the one under the middle of the picture now, and no longer the one that this tile was laid for)
  const home = mul(fromRoot(geo, st, list[root].y), inv(word(root)));
  function told(t) {
    const { y, par } = list[t], key = 2 * y + par;
    if (!best.has(key)) best.set(key, word((near.get(key) || [t]).reduce((a, b) => (mid(b)[8] < mid(a)[8] - 1e-9 ? b : a))));
    return best.get(key);
  }
  return { at: whole ? word : told, home };
}

/**
 * Where the pair of pants y stands in the model's home frame, which is that of its root: by the way that the page's own tree takes to it (tree.js, geometry), and so the copy that the page has (geo.M).
 * It is not asked through the picture, by inv(st.view) and geo.M: sliders that have been to their ends and back leave the middle of the picture ten lengths away from the root, and what had gone
 * there and come back was off by a hundredth, a step in each line of the print where two hexagons meet.
 */
function fromRoot(geo, st, y) {
  const stands = new Map([[st.root, I3]]);
  for (const [z, M] of stands) st.pants[z].forEach((e, i) => {
    if (e.c === undefined || e.twin || !isJoint(st.cuts[e.c])) return;
    const { y: next } = acrossCut(geo.sides, e.c, z, i);
    if (!stands.has(next)) stands.set(next, mul(M, geo.glueOf[z + ':' + i]));
  });
  return stands.get(y);
}

/**
 * What the map does with each hexagon of the reference to have the model's: [{ T (its corners, by slots), keep (for each end, if its Length has changed, what carries
 * the way along it), slide (for each end, if its Twist has, what slides along it), last (the last of these), seams, word (all of it in a word: the same as long as
 * nothing of it changes) }], null for a flat one.
 */
function hexagonsOf({ ref }, { st, geo }) {
  return st.pants.map((p, y) => {
    const H = geo.hex[y], H0 = ref.geo.hex[y];
    if (H.flat) return null;
    const poly = polygonOf(H), T = new Float64Array(18), keep = [null, null, null], slide = [null, null, null];
    poly.slots.forEach((s, k) => T.set(poly.T[k], 3 * s));
    for (const { e: i, len: D } of poly.cuffs) {
      const c = p[i].c, x = st.cuts[c];
      if (Math.abs((2 * D) / H0.end[i].len - 1) > 1e-13) keep[i] = { E: Math.exp(D), two: 2 * D };
      // (beyond the mirror a crown's neck has its image, which no part of the surface slides along)
      const d = isJoint(x) && !p[i].twin ? x.tw - ref.st.cuts[c].tw : 0;
      if (Math.abs(d) < 1e-13) continue;
      const o = geo.sides[c].find((q) => q.y !== y || q.i !== i), here = roomAt(geo, { y, i }), there = roomAt(geo, o), { K, n } = H.end[i], Q = inv(K), even = straightAt(geo, c, 2 * D);
      slide[i] = { shift: (d * 2 * D * here) / (here + there), width: here, first: 1.5 - even / 2, then: (1 - even) / 2, reach: Math.sinh(here), n, a: [K[0], K[3], K[6]], b: [K[2], K[5], K[8]], p: [Q[0], Q[1], Q[2]], v: [Q[6], Q[7], Q[8]] };
    }
    return { T, keep, slide, last: slide.findLastIndex((s) => s !== null), seams: H.w, out: p.map((e, i) => (e.c !== undefined && st.cuts[e.c].open ? H.end[i].n : null)), word: [...T, ...slide.map((s) => (s ? s.shift : 0))].join() };
  });
}

/** Where each point of the body lies in its own hexagon, in that hexagon's frame, as the model has it: three numbers a point. (They are kept, and are the body's own.) */
export function inHexagons(body, model) {
  const { tiles: { list }, tile, n } = body, hexagons = hexagonsOf(body, asItStands(model)), kept = (body.kept ??= { words: [], Q: new Float64Array(3 * n) }), words = hexagons.map((H) => H && H.word), anew = words.map((w, y) => w !== kept.words[y]);
  // (a slider changes the hexagons beside its cut: of the others it is known from the step before)
  if (anew.includes(true)) for (let i = 0; i < n; i++) { const { y, par } = list[tile[i]]; if (anew[y]) pointIn(body, hexagons[y], par ? -1 : 1, i, kept.Q, 3 * i); }
  kept.words = words;
  return kept.Q;
}

/**
 * The places of the body's points in the model's pattern.
 *   uv      two numbers a point: its place in the Poincaré disc about the middle of the sheet
 *   places  if it is given: instead, three numbers a point, the place itself as a vector, about that middle too
 *   home    the motion that carries such a place into the model's home frame (the page's world with the view taken off)
 *   whole   in one lift (standOn)
 */
export function placesOf(body, model, { uv = null, places = null, whole = false } = {}) {
  const Q = inHexagons(body, model), { at, home } = standOn(body, model, whole), { tile, n } = body;
  if (!places) uv ??= new Float32Array(2 * n);
  let last = -1, M = null;
  for (let i = 0, k = 0; i < n; i++, k += 3) {
    if (tile[i] !== last) M = at(last = tile[i]);
    const x = Q[k], y = Q[k + 1], z = Q[k + 2], X = M[0] * x + M[1] * y + M[2] * z, Y = M[3] * x + M[4] * y + M[5] * z, Z = M[6] * x + M[7] * y + M[8] * z;
    if (places) { places[k] = X; places[k + 1] = Y; places[k + 2] = Z; } else { const q = 1 / (1 + Z); uv[2 * i] = X * q; uv[2 * i + 1] = Y * q; }
  }
  return { uv, places, home };
}
/** The seams that a point goes over on its way (pointIn). */
const _over = new Int8Array(16);
/** Where the point i lies in its hexagon, as the model has that hexagon (hexagonsOf), into Q from o on. side: 1 on a front hexagon, −1 on a back one, whose cuffs run the other way. */
function pointIn({ W, S, deep }, { T, keep, slide, last, seams, out }, side, i, Q, o) {
  let x = 0, y = 0, z = 0, gone = 0;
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
  for (let e = 0; e <= last; e++) {
    const s = slide[e];
    if (s === null) continue;
    const h = x * s.n[0] + y * s.n[1] - z * s.n[2];
    if (!(Math.abs(h) < s.reach)) continue;
    // (it dies away as steeply on this side of the cut as on the other: straightAt)
    const r1 = Math.abs(h), u = Math.log(r1 + Math.sqrt(r1 * r1 + 1)) / s.width, d = side * s.shift * (1 - u * (s.first - s.then * u * u)), p = s.p[0] * x + s.p[1] * y + s.p[2] * z, v = s.v[0] * x + s.v[1] * y + s.v[2] * z;
    // (by d along the cut: sh is sinh d, ch is cosh d less 1, both from one power)
    const w = Math.exp(d / 2), half = (w - 1 / w) / 2, sh = half * (w + 1 / w), ch = 2 * half * half, p1 = ch * p + sh * v, v1 = sh * p + ch * v;
    x += s.a[0] * p1 + s.b[0] * v1; y += s.a[1] * p1 + s.b[1] * v1; z += s.a[2] * p1 + s.b[2] * v1;
    // (it may have gone over a seam, where the next cut to slide by is the neighbour's own: so it is told in that hexagon, the mirror image of this one)
    for (let k = 0; e < last && k < 3 && gone < 16; k++) {
      const m = seams[k], b = 2 * (x * m[0] + y * m[1] - z * m[2]);
      if (b > 0) { x -= b * m[0]; y -= b * m[1]; z -= b * m[2]; side = -side; _over[gone++] = k; k = -1; }
    }
  }
  while (gone > 0) { const m = seams[_over[--gone]], b = 2 * (x * m[0] + y * m[1] - z * m[2]); x -= b * m[0]; y -= b * m[1]; z -= b * m[2]; }
  if (deep !== null && deep[2 * i] > 0) { const m = out[deep[2 * i + 1]], ch = Math.cosh(deep[2 * i]), sh = Math.sinh(deep[2 * i]); x = ch * x - sh * m[0]; y = ch * y - sh * m[1]; z = ch * z - sh * m[2]; }
  Q[o] = x; Q[o + 1] = y; Q[o + 2] = z;
}
