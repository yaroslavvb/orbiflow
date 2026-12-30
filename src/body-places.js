// body-places.js — where a point of a surface's closed shape lies in the pattern of a model, at any Length and Twist: the map that body-map.js tells of, hexagon by hexagon. It is a file of its own because a
// painted figure asks for it too (skin-cross.js), and the closed shapes that body-map.js begins with are painted figures.
//
// Pure: no DOM, no WebGL.
//
//   placesOf, standOn, inHexagons, fits, asItStands, pointsOn     as body-map.js has them in its list, and hands them on
//   worthBy(tc, model), tieFor(body, model, worth, x, vi)         under "Time + Color": what a place has of the colours and the times, and by which copy the sheet is tied to the model
//   nearAlike(body, model, worth)                                 and whether the sheet looks the same with each hexagon told by its nearest copy
//   weighed(body, P, tile)     how points go with their hexagons
//   hexagonsOf(body, model)    each hexagon of the reference beside the model's: what pointIn asks for
//   endsNear, stoodBy          the surface's own ends near a middle, and how a hexagon stands by them: what is known to the last digit
//   roomAt, straightAt         how far from a cut a Twist is felt, and how straight it dies away

import { apply, det, footOn, I3, inv, mcross, mdot, mul, unitLn, unitPt } from './hyp.js';
import { acrossCut, cloneState, geometry, isGeoStale, keyOf, stepOf } from './tree.js';
import { liking } from './body-chain.js';
import { createTiles, handOf } from './body-tiles.js';
import { tcLocate, tcViewInto } from './tc-kernel.js';

/**
 * A hexagon as a polygon: its lines counter-clockwise, their normals to the inside; its corners T, each as long as the sine of its angle, which is what
 * makes Wachspress' coordinates give back the point; `slots`: where a corner's weight is kept, two for each end (a cuff's in-foot and its out-foot; a
 * point takes the first), nought: how many are never used; cuffs: the sides that are cuffs, k their number, e the end, len their length.
 */
export function polygonOf(H) {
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
export function weigh({ m, lines, slots, cuffs }, q, W, at, S, s) {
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
/** A line of the pattern, whichever way its normal points. */
export const sameLine = (a, b) => { const e = 1e-6 * (1 + Math.abs(a[2])); return (Math.abs(a[0] - b[0]) < e && Math.abs(a[1] - b[1]) < e && Math.abs(a[2] - b[2]) < e) || (Math.abs(a[0] + b[0]) < e && Math.abs(a[1] + b[1]) < e && Math.abs(a[2] + b[2]) < e); };
/** What an end of the surface itself is in the pattern: the line of its cuff (a crown's neck too, and the arcs beyond it), or its cone point. Null for a curve between two pairs of pants, which another way of cutting need not have, and for a cusp. */
function ownEnd(geo, y, i) {
  const { st } = geo, e = st.pants[y][i], E = geo.hex[y].end[i];
  if (E.kind === 'cone') return E.P;
  const own = ({ o, crown, arc }) => o !== undefined || crown !== undefined || arc !== undefined;
  return E.kind === 'cuff' && e.c !== undefined && (own(st.cuts[e.c]) || !isJoint(st.cuts[e.c])) ? E.n : null;
}
/** The surface's own ends near the middle, in a pattern whose hexagon y, par stands at M: their vectors. */
export function* endsNear(geo, y, par, M, pause) {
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
export function stoodBy(geo, { y, par }, roughly, known) {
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
/** How many copies of a hexagon there are to choose from, for it to stand near the middle of the picture whatever the Twists are. */
const COPIES = 6;
/**
 * For each hexagon, front or back, some of its tiles in the reference, the nearest to the middle first: the ones it may be told by (standOn). None that is seen in a mirror or over a cross-cap: the
 * print is the same there, and the model's tree of pants leads to no such tile.
 */
export function nearOnes(tiles, copies = COPIES) {
  const { geo, list } = tiles, seen = new Set([0]), todo = [0], found = new Map(), want = 2 * geo.hex.filter((H) => !H.flat).length, far = (t) => apply(list[t].M, geo.hex[list[t].y].centre)[2];
  let full = 0;
  // (400 of them, and on until each kind of hexagon has been met: on oooo after some cuts and slides the front of the first was none of the 400)
  for (let k = 0; k < todo.length && (k < 400 || (found.size < want && k < 8000)) && !(full === want && k > 24); k++) {
    const t = list[todo[k]], key = 2 * t.y + t.par;
    if (!t.flat && handOf(t) === tiles.hand) { if (!found.has(key)) found.set(key, []); const own = found.get(key); own.push(todo[k]); if (own.length === copies) full++; }
    for (const { id } of tiles.next(todo[k])) if (!seen.has(id)) { seen.add(id); todo.push(id); }
  }
  for (const [key, own] of found) found.set(key, own.sort((a, b) => far(a) - far(b)).slice(0, copies));
  return found;
}
/** And more of them: where the copies have other colours, the nearest of its own may be some way off. Looked for once for each tiling that is asked. */
const farther = new WeakMap(), moreOf = (tiles) => { if (!farther.has(tiles)) farther.set(tiles, nearOnes(tiles, 4 * COPIES)); return farther.get(tiles); };
/**
 * What the pattern has under "Time + Color" at a place of the model's home frame: (x) -> the number of the value of the copy that it lies on. By the assignment's last plan `tc` (tc-kernel.js, tcEachNow); null where there is none, and where it is of other pairs of
 * pants than the model's.
 */
export function worthBy(tc, model) {
  const { st, geo } = model;
  if (tc?.kind !== 'H' || !tc.base.C0 || tc.pantsKey !== joined(st)) return null;
  // (counted from the copy that the view stands on, as every print counts them: that is another number after a cut, and the same copy)
  const T = tcViewInto(tc, mul(tc.base.C0, inv(fromRoot(geo, st, tc.base.domPants))), st);
  return (x) => tcLocate(tc, apply(T, x)).vi;
}
/** The place in a hexagon by which it is told on which copy that lies: beside its middle, and on none of its lines. */
const SPOT = [0.013, 0.029, Math.hypot(1, 0.013, 0.029)];
/** How the points at the places P go with their hexagons, the numbers of whose tiles are in `tile`: { W, S, deep }. */
export function weighed({ tiles, polys, ref }, P, tile) {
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
  const known = like.st === st ? [] : yield* endsNear(geo, st.root, 0, mul(inv(centre), mul(inv(st.view), geo.M[st.root])), pause), ref = { st: at, geo: geometry(at) }, to = mul(like.from, centre), out = createTiles(ref.geo, at.root), under = out.list[out.find([to[2], to[5], to[8]])];
  const tiles = createTiles(ref.geo, under.y, under.par, stoodBy(ref.geo, under, mul(inv(to), under.M), known)), near = nearOnes(tiles), root = (near.get(2 * at.root) ?? near.get(2 * ref.geo.hex.findIndex((H) => !H.flat)))[0], polys = ref.geo.hex.map((H) => (H.flat ? null : polygonOf(H)));
  const n = P.length / 3, tile = new Uint16Array(n), body = { n, P, tile, tiles, polys, ref, root, near };
  for (let i = 0, t = 0; i < n; i++) { if (i % 1024 === 0) yield* pause(); tile[i] = t = tiles.find([P[3 * i], P[3 * i + 1], P[3 * i + 2]], t); }
  yield* pause();
  return { ...body, ...weighed(body, P, tile) };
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
/** How the pairs of pants are joined, in a word (as fluid-domain.js has it for a plan: pantsKey). */
const joined = (st) => st.pants.map((p) => p.map(keyOf).join()).join(';');
/** Are the model's pairs of pants joined as the body's are? (Its Lengths, its Twists and which of its cuts are shown are nobody's business here.) */
export const fits = (body, model) => !!body && !!model && model.kind === 'H' && joined(body.ref.st) === joined(model.st);
/**
 * Where the tiles of the body stand in the model's pattern, about the middle of the sheet: at(t); and `home`, the motion from there into the model's home frame. homeBy(t): what that would be were the sheet tied to the model by the tile t, another image of its root.
 *
 * The print is the same at every copy of a place. So each hexagon, front or back, is told by the copy of it that stands nearest the middle: a sheet in one lift
 * would run far out as the Twists wind it up, where the print is small and numbers are short. `whole`: in one lift all the same, for whoever lays the sheet out
 * (Unfold): neighbours on it are then neighbours in the pattern, over the cuts and seams too. A number: so as far as that from the middle, cosh, and by the nearest beyond (body-map.js, toldAnew).
 *
 * `worth` (worthBy): under "Time + Color" the copies have colours and times of their own, and each tile is told by the nearest copy that has what it has itself in one lift. So the shape has the colours that it has without the scissors, where it is one sheet, however it
 * is cut. Until Sun 27 Dec 2026 it was the nearest there too: 3333 had a patch of another colour as the scissors were pressed, and after a cut a tenth to all of its places had.
 */
export function standOn(body, model, whole = false, worth = null) {
  const { tiles, near, root } = body, { list } = tiles, { st, geo } = asItStands(model), Mc = new Array(list.length), best = new Map(), values = new Map();
  // (the hexagon under the middle stays where it is, and every other goes by its word from there: from middle to middle, where no number is long)
  const mid = (t) => (Mc[t] ??= list[t].up < 0 ? mul(list[t].M, geo.C[list[t].y]) : mul(mid(list[t].up), stepOf(geo, list[list[t].up].y, list[list[t].up].par, list[t].via).Mc)), word = (t) => mul(mid(t), geo.Ci[list[t].y]);
  // (the sheet's own root is where the model's tree of pants has that hexagon. The model itself goes on to stand on another one as the pattern is moved, reroot: st.root is
  // the one under the middle of the picture now, and no longer the one that this tile was laid for)
  const homeBy = (t) => mul(fromRoot(geo, st, list[t].y), inv(word(t))), home = homeBy(root);
  const has = (t) => { if (!values.has(t)) values.set(t, worth(apply(mul(home, mid(t)), SPOT))); return values.get(t); }, keyOfTile = (t) => 2 * list[t].y + list[t].par;
  const nearest = (t) => (near.get(keyOfTile(t)) || [t]).reduce((a, b) => (mid(b)[8] < mid(a)[8] - 1e-9 ? b : a));
  function told(t) {
    const key = keyOfTile(t), name = worth ? t : key;
    if (!best.has(name)) best.set(name, word(worth ? [t, ...(moreOf(tiles).get(key) ?? [])].sort((a, b) => mid(a)[8] - mid(b)[8]).find((b) => has(b) === has(t)) : nearest(t)));
    return best.get(name);
  }
  return { at: whole === true ? word : whole ? (t) => (mid(t)[8] < whole ? word(t) : told(t)) : told, home, homeBy, alike: (t) => has(nearest(t)) === has(t) };
}
/** Does the sheet have the same colours and times with each hexagon told by its nearest copy as it has in its one lift? */
export const nearAlike = (body, model, worth) => [...new Set(body.tile)].every(standOn(body, model, false, worth).alike);
/** The tile by which the sheet is to be tied to the model for the pattern to have the value `vi` at the place x of it, about its middle, where the assignment has that on some copy near by; else the one that it is tied by. */
export function tieFor(body, model, worth, x, vi) {
  const { tiles, root } = body, { y, par } = tiles.list[root], { home, homeBy } = standOn(body, model);
  return worth(apply(home, x)) === vi ? root : (moreOf(tiles).get(2 * y + par) ?? []).find((t) => worth(apply(homeBy(t), x)) === vi) ?? root;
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
 * the way along it), slide (for each end, if its Twist has, what slides along it), last (the last of these), seams, corners (T and keep in a word), word (T and slide: the same as long as
 * nothing of it changes) }], null for a flat one.
 */
export function hexagonsOf({ ref }, { st, geo }) {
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
    const corners = `${T.join()}|${keep.map((k) => (k ? k.two : ''))}`;
    return { T, keep, slide, last: slide.findLastIndex((s) => s !== null), seams: H.w, out: p.map((e, i) => (e.c !== undefined && st.cuts[e.c].open ? H.end[i].n : null)), corners, word: `${T.join()},${slide.map((s) => (s ? s.shift : 0))}` };
  });
}
/**
 * What a body keeps for a slider, which asks for all of its points in each picture. sides: which hexagon each of them goes with, and which side of it, y + 1 for its front and -1 - y for its back; its: the tiles that they lie on, and
 * `slot`, which of these each one does; Q: inHexagons, by `words`; and R: where the corners alone have each point, by `corners`, for a Twist moves none of them.
 */
function keptOf(body) {
  const { tiles: { list }, tile, n } = body, its = [...new Set(tile)], of = new Map(its.map((t, k) => [t, k]));
  return (body.kept ??= { corners: [], words: [], R: new Float64Array(3 * n), Q: new Float64Array(3 * n), sides: Int16Array.from(tile, (t) => (list[t].par ? -1 - list[t].y : list[t].y + 1)), its, slot: Uint16Array.from(tile, (t) => of.get(t)) });
}
/** Where each point of the body lies in its own hexagon, in that hexagon's frame, as the model has it: three numbers a point. (They are kept, and are the body's own.) */
export function inHexagons(body, model) {
  const { n } = body, hexagons = hexagonsOf(body, asItStands(model)), kept = body.kept ?? keptOf(body), { sides, R, Q } = kept;
  // (a slider changes the hexagons beside its cut: of the others it is known from the step before)
  const [words, corners] = ['word', 'corners'].map((k) => hexagons.map((H) => H && H[k])), anew = words.map((w, y) => w !== kept.words[y]), moved = corners.map((w, y) => w !== kept.corners[y]);
  if (anew.includes(true)) for (let i = 0; i < n; i++) {
    const s = sides[i], y = (s < 0 ? -s : s) - 1;
    if (!anew[y]) continue;
    if (moved[y]) byCorners(body, hexagons[y], i, R, 3 * i);
    slidOn(body, hexagons[y], s < 0 ? -1 : 1, i, R, Q, 3 * i);
  }
  // (where only the corners of one are others and its word is not, it is as good as it was, and stays so)
  kept.words = words; anew.forEach((is, y) => { if (is) kept.corners[y] = corners[y]; });
  return Q;
}
/**
 * The places of the body's points in the model's pattern.
 *   uv      two numbers a point: its place in the Poincaré disc about the middle of the sheet
 *   places  if it is given: instead, three numbers a point, the place itself as a vector, about that middle too
 *   home    the motion that carries such a place into the model's home frame (the page's world with the view taken off)
 *   whole   in one lift, and `worth`: with the colours of that (standOn)
 */
export function placesOf(body, model, { uv = null, places = null, whole = false, worth = null } = {}) {
  const Q = inHexagons(body, model), { at, home } = standOn(body, model, whole, worth), { n, kept: { its, slot } } = body, M = new Float64Array(9 * its.length);
  its.forEach((t, k) => M.set(at(t), 9 * k));
  if (places) for (let i = 0; i < n; i++) carried(Q, 3 * i, M, 9 * slot[i], places, 3 * i); else flattened(Q, n, slot, M, uv ??= new Float32Array(2 * n));
  return { uv, places, home };
}
/** The place in Q at i by the motion in M at m, into `out` at o. */
function carried(Q, i, M, m, out, o) {
  const x = Q[i], y = Q[i + 1], z = Q[i + 2];
  out[o] = M[m] * x + M[m + 1] * y + M[m + 2] * z; out[o + 1] = M[m + 3] * x + M[m + 4] * y + M[m + 5] * z; out[o + 2] = M[m + 6] * x + M[m + 7] * y + M[m + 8] * z;
}
/** All of them in the Poincaré disc, each by the motion that its slot has. (A loop over numbers alone, so that the engine has it fast from the first pictures of a slider on) */
function flattened(Q, n, slot, M, uv) {
  for (let i = 0, k = 0; i < n; i++, k += 3) {
    const m = 9 * slot[i], x = Q[k], y = Q[k + 1], z = Q[k + 2], q = 1 / (1 + (M[m + 6] * x + M[m + 7] * y + M[m + 8] * z));
    uv[2 * i] = (M[m] * x + M[m + 1] * y + M[m + 2] * z) * q; uv[2 * i + 1] = (M[m + 3] * x + M[m + 4] * y + M[m + 5] * z) * q;
  }
}
/** The seams that a point goes over on its way (slidOn). */
const _over = new Int8Array(16), _own = new Float64Array(3);
/** Where the point i lies in its hexagon, as the model has that hexagon (hexagonsOf), into Q from o on. side: 1 on a front hexagon, −1 on a back one, whose cuffs run the other way. */
export function pointIn(body, H, side, i, Q, o) { byCorners(body, H, i, _own, 0); slidOn(body, H, side, i, _own, Q, o, 0); }
/** Where the corners of the hexagon have it, before anything slides: into R from o on. */
function byCorners({ W, S }, { T, keep }, i, R, o) {
  let x = 0, y = 0, z = 0;
  for (let e = 0, t = 0, j = 6 * i; e < 3; e++, t += 6, j += 2) {
    let a = W[j], b = W[j + 1];
    const s = keep[e];
    // (the same share of the new side as of the old; what is put right fades with the side's own weight)
    if (s !== null && a + b > 0) { const { E } = s, w = Math.exp(s.two * S[3 * i + e]), sum = a + b, d = sum * (sum * ((E * E - w) / ((E - 1) * (E + w))) - a); a += d; b -= d; }
    x += a * T[t] + b * T[t + 3]; y += a * T[t + 1] + b * T[t + 4]; z += a * T[t + 2] + b * T[t + 5];
  }
  const r = 1 / Math.sqrt(Math.max(1e-300, z * z - x * x - y * y));
  R[o] = x * r; R[o + 1] = y * r; R[o + 2] = z * r;
}
/** And where it lies once all has slid along the cuts by their Twists: the place in R from `from` on into Q from o on. */
function slidOn({ deep }, { slide, last, seams, out }, side, i, R, Q, o, from = o) {
  let x = R[from], y = R[from + 1], z = R[from + 2], gone = 0;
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
