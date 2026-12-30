// skin-map.js — where a point of Unfold's sheet lies in the pattern of a hyperbolic surface. Pure: no DOM, no WebGL.
//
// His note of Tue 22 Dec 2026, 12:55, at o2223: "When visualizing surfaces, I want to be able to switch between
// surfaces and keep the pattern." The two surfaces that could, oo and ooo, had a map each, written for their own two and
// four pairs of pants (double-domain.js, triple-domain.js). This is that map for any tree of them.
//
// A surface made of pairs of pants with no twist has a front and a back, mirror images of each other in its seams. The
// front is a polygon: walked round it, one END of the surface after another, with a stretch of seam between. Unfold's cell is
// such a polygon too, of a shape of its own (unfold-handle-cell.js, vendor/folding/hyperbolic/kaleido.js). Where both list the
// same ends in the same order, the cuts between the pairs of pants are drawn into Unfold's cell, each as the common perpendicular
// of the same two seams, and so the cell falls into PATCHES, one for each pair of pants (a crown, a mirror with its corners,
// is one patch, however many pairs of pants it is made of). A patch goes to its own by Wachspress' coordinates, which
// take a convex polygon onto a convex polygon one to one; along a cut lengths are kept in proportion, so that two patches agree
// on the line they share. A twist slides along the cut inside its collar, one way on the front and the other on the back.
//
//   frontOf(model)                  -> { ends, patches } | null     the front of the surface's own pairs of pants
//   cellOf(scene)                   -> { ends, seam, words … } | null   Unfold's cell in the same words
//   skinMap(model, scene, prefer, as)   -> { place(U, piece, out), frame, … } | null     place: a vector in the frame of the patch in the midst of the tile;
//                                      `frame` carries it to the home frame, which may lie so far off that the vectors would lose their last digits on the way
//
// The cell need not be the surface's own: skin-twin.js makes one with a corner for each of the surface's ends, and says in the scene (`told`) which ends they stand for.
//
// An end: { kind: 'point' (a cone point, a cusp; a corner of a plate) | 'cuff' (one of a handle's two) | 'mirror' | 'open' (a funnel's
// waist) | 'cross' | 'crown' (a mirror with corners) }.

import { apply, applyInto, inv, mcross, mdot, mul, tx, rot, horo, horoNearOn, unitPt, dist, footOn, reflect, I3, ROT_PI } from './hyp.js';
import { glue } from './pants.js';
import { homeRoot } from './tree.js';

const len2 = (v) => mdot(v, v), less = (v) => [-v[0], -v[1], -v[2]];
const unitLine = (v) => { const l = Math.sqrt(Math.abs(len2(v))) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const inward = (v, p) => (mdot(p, v) < 0 ? less(v) : v);
/** The common perpendicular of two lines, or the line through two points (an ideal one as a null vector), as a unit normal; null where there is none. */
const across2 = (a, b) => { const x = mcross(a, b); return len2(x) > 1e-12 * (1 + x[2] * x[2]) ? unitLine(x) : null; };

// ---- the surface's own front --------------------------------------------------------------------------------------------

const seamsAreMirrors = (st) => st.mirrorDouble === 'poly' || st.mirrorDouble === 'half-funnel';
/** A pair of pants of a crown's collar that is not its top one: the crown's patch covers it. */
const inChain = (p) => p.some((e) => e.k !== undefined) && !p.some((e) => e.twin);

/** The sides of a patch that are ends or cuts, counter-clockwise, and the seam after each (by the hexagon's own numbers). */
const HEX = { sides: [0, 1, 2], seams: [2, 0, 1] }, CROWN = { sides: [0, 'ring'], seams: [2, 1] };

/** What lies beyond the side i of a patch on the pair of pants y: { end } of the surface, or { to: { y, i } } the other side of a cut (with `end` where the cut is a handle's); null where there is no such picture. */
function beyondSide(st, geo, y, i) {
  if (i === 'ring') return { end: { kind: 'crown' } };
  const e = st.pants[y][i];
  if (e.f !== undefined) return { end: { kind: 'point', order: st.orders[e.f], f: e.f } };
  if (e.k !== undefined) return seamsAreMirrors(st) ? { end: { kind: 'point', order: st.corners[e.k], k: e.k } } : null;
  const c = st.cuts[e.c];
  if (c.cross !== undefined) return { end: { kind: 'cross', c: e.c } };
  if (c.mir !== undefined) return { end: { kind: c.open ? 'open' : 'mirror', c: e.c } };
  const o = geo.sides[e.c].find((x) => x.y !== y || x.i !== i);
  return o ? { to: o, end: e.s !== undefined ? { kind: 'cuff', c: e.c, s: e.s } : null } : null;
}
/** A crown's top pair of pants: the one, its own mirror image, with the corner or the arc that all the crown's corners lie behind. */
function topOf(st, crown) {
  const has = new Set(crown.corners);
  const holds = (y, seen) => st.pants[y].some((e) => (e.k !== undefined ? has.has(e.k) : e.c !== undefined && st.cuts[e.c].arc !== undefined && st.pants.some((p, z) => !seen.has(z) && p.some((x) => x.c === e.c) && holds(z, new Set([...seen, z])))));
  return st.pants.findIndex((p, y) => p.some((e) => e.twin) && holds(y, new Set([y])));
}

/**
 * The front of the surface: its patches, joined over every cut that a walk from the first crosses into one it has not seen (a tree of them), and
 * the ends that are left, counter-clockwise.
 *   ends     [{ kind, q, i (the patch and its side), order?, f?, c?, s?, k? }]
 *   patches  in the order of the walk: [{ y, crown (its number, or −1), shape (HEX or CROWN), from: { q, i, j } | null, span: { side: [first, last] of `ends` } }]
 * null where the surface has no such front: a tube.
 */
export function frontOf(model) {
  const st = model && model.kind === 'H' ? model.st : null, geo = st && model.geo;
  if (!st || st.elementary || !geo || !geo.hex.length) return null;
  const crowned = new Map((seamsAreMirrors(st) ? [] : st.crowns || []).flatMap((c, k) => (c && c.corners.length ? [[topOf(st, c), k]] : [])));
  if (crowned.has(-1)) return null;
  const isPatch = (y) => crowned.has(y) || seamsAreMirrors(st) || !inChain(st.pants[y]), plain = (y) => isPatch(y) && !crowned.has(y);
  const seen = new Set(), ends = [], patches = [];
  let bad = false;
  const walk = (y, i0, from) => {
    seen.add(y);
    const crown = crowned.has(y) ? crowned.get(y) : -1, shape = crown < 0 ? HEX : CROWN, n = shape.sides.length, q = patches.length, m0 = i0 < 0 ? 0 : shape.sides.indexOf(i0) + 1;
    patches.push({ y, crown, shape, from, span: {} });
    for (let m = 0; m < (i0 < 0 ? n : n - 1); m++) {
      const i = shape.sides[(m0 + m) % n], b = beyondSide(st, geo, y, i), at = ends.length;
      if (b && b.to && !seen.has(b.to.y)) walk(b.to.y, b.to.i, { q, i, j: b.to.i });
      else if (b && b.end) ends.push({ ...b.end, q, i });
      else bad = true;
      if (bad) return;
      patches[q].span[i] = [at, ends.length - 1];
    }
  };
  const own = homeRoot(st), first = plain(own) ? own : st.pants.findIndex((_, y) => plain(y));
  walk(first < 0 ? [...crowned.keys()][0] : first, -1, null);
  return bad || patches.length !== st.pants.filter((_, y) => isPatch(y)).length ? null : { ends, patches };
}

/**
 * The corners of a crown about its top pair of pants, in that pair's own coordinates, and the lines between them. They stand round the neck (the
 * pair's end 0: a cuff, a cone point or a cusp), and `u` says where: along the cuff from its in-foot, the angle back from the seam there, or along the
 * cusp's horocycle, so that seam 1 is at 0, seam 2 half a turn on, and the front between them. k: which corner of the surface each is.
 */
export function ringOf(st, geo, y, k) {
  const H = geo.hex[y], end = H.end[0], home = inv(geo.M[y]), cusp = end.kind === 'cusp', cone = end.kind === 'cone', turn = cone ? (2 * Math.PI) / end.order : end.len;
  // (the frame at the neck: at the in-foot along the cuff, or along the cusp's horocycle, or at the cone point along seam 2, the x axis)
  const N = cone ? tx(Math.asinh(end.P[0])) : end.K, Ni = inv(N);
  const uOf = (P) => { const p = apply(Ni, P); return cone ? turn / 2 - Math.atan2(p[1], p[0]) : cusp ? p[0] / (p[1] + p[2]) : Math.atanh(Math.max(-1 + 1e-15, Math.min(1 - 1e-15, p[0] / p[2]))); };
  /** The motion that takes what stands at u to u + du. */
  const by = (du) => mul(mul(N, cone ? rot(-du) : cusp ? horo(du) : tx(du)), Ni);
  const Q = st.crowns[k].corners.map((j) => {
    const h = geo.corner[j], e = geo.hex[h.y].end[h.i], P = apply(mul(home, geo.M[h.y]), e.kind === 'cusp' ? e.X : e.P), u = uOf(P), n = Math.round(-u / turn);
    return { k: j, order: st.corners[j], u: u + n * turn, P: n ? apply(by(n * turn), P) : P };
  }).sort((a, b) => b.u - a.u);
  const m = Q.length, around = (j) => { const n = Math.floor(j / m), c = Q[j - n * m]; return n ? { k: c.k, order: c.order, u: c.u - n * turn, P: apply(by(-n * turn), c.P) } : c; };
  // (a side a turn or more round the neck is carried there from beside the seam: its two corners, as far out as that, would not tell it any more)
  const line = (j) => { const n = Math.floor(j / m), side = across2(around(j - n * m).P, around(j - n * m + 1).P); return side && n ? apply(by(-n * turn), side) : side; };
  /** Where a seam from the neck meets the side after the corner j: at the foot of the perpendicular from the neck, but well inside the side. null where the two corners of the side are as good as one, seen from the neck. */
  const middle = (j) => {
    const a = around(j).u, b = around(j + 1).u, n = line(j);
    if (!n) return null;
    const room = 0.1 * (a - b), p = cone || cusp ? null : across2(end.n, n), x = cone ? footOn(end.P, n) : cusp ? horoNearOn(n, end.X) : p && unitPt(mcross(n, p));
    let u = x ? uOf(x) : (a + b) / 2;
    u = Math.max(b + room, Math.min(a - room, u + turn * Math.round(((a + b) / 2 - u) / turn)));
    // (the line square to the cuff or to the horocycle at u, or the ray from the cone point)
    const r = apply(N, cone ? [-Math.sin(turn / 2 - u), Math.cos(turn / 2 - u), 0] : cusp ? [1, -u, u] : [Math.cosh(u), 0, Math.sinh(u)]);
    return { order: 0, u, P: unitPt(mcross(r, n)) };
  };
  const point = cone || cusp, tip = cone ? end.P : end.X;
  return { m, turn, by, around, line, middle, neck: point ? null : end.n, free: point || st.cuts[st.pants[y][0].c].crown === undefined, foot1: point ? tip : end.a, foot2: point ? tip : end.b };
}

/**
 * How a crown is parted into its front and its back as Unfold's cell parts it: q and p, where the two seams meet the mirror (a corner's order, or 0
 * for the middle of a side), and `halves`, the corners between them from q to p, on the front and on the back: as many on the one as on the other. In
 * Unfold's own cells the two read the same; where the sheet is a look-alike's they need not (skin-twin.js). The crown may be turned about its neck on the
 * way, by the least that has the seams run straight out to q and p: what it is turned by is made good inside the neck's collar, as a twist is.
 * -> { front, back, corners, turned, cost, uneven }: the lines of the crown's two polygons in its pair of pants' own coordinates less that turn, [the neck if it is a cuff,
 * the seam to q, the sides from q to p, the seam from p], the back's mirrored onto the front's own side; `turned` along u; `cost` in turns: how much
 * it is turned and the seams still lean (`uneven`: the same, where a turn costs less that could go either way). `as`: which corner q is, where that is settled (j below). null where the crown's corners do not go so, or a half has so much
 * more of the crown than the other that it is no polygon with one side after another.
 * `named`: the corners' own numbers in the same places (null for the middle of a side), for a crown that reads the same from several of its corners.
 */
export function partCrown(ring, H, { q, p, halves: [one, two], named = null }, as = null) {
  const r = one.length, m = 2 * r + (q ? 1 : 0) + (p ? 1 : 0);
  if (m !== ring.m || two.length !== r) return null;
  let best = null;
  for (let j = as ?? -m; j <= (as ?? m); j++) {
    // (j: the corner q itself, or the one before the side whose middle q is)
    const o = (n) => ring.around(j + n).order;
    if ((q && o(0) !== q) || !one.every((x, n) => o(n + 1) === x) || (p && o(r + 1) !== p) || !two.every((x, n) => o(m - (q ? 1 : 0) - n) === x)) continue;
    const is = (n, x) => x === null || ring.around(j + n).k === x;
    if (named && !(is(0, named.q) && is(r + 1, named.p) && named.halves[0].every((x, n) => is(n + 1, x)) && named.halves[1].every((x, n) => is(m - (q ? 1 : 0) - n, x)))) continue;
    const Q = q ? ring.around(j) : ring.middle(j), P = p ? ring.around(j + r + 1) : ring.middle(j + r);
    if (!Q || !P) continue;
    const turned = (Q.u - ring.turn / 2 + P.u) / 2, lean = Math.abs(Q.u - P.u - ring.turn / 2) / ring.turn, far = Math.abs(turned) / ring.turn;
    const cost = (ring.free ? 0.1 : 1) * far + lean;
    if (!best || cost < best.cost - 1e-9) best = { j, Q, P, turned, cost, uneven: far + lean };
  }
  if (!best) return null;
  const { j, Q, P, turned, cost, uneven } = best, far = apply(ring.by(-ring.turn), Q.P), s = j + r + (p ? 1 : 0), over = H.refl[1], neck = ring.neck ? [ring.neck] : [], home = ring.by(-turned);
  const place = (X) => apply(home, X), sides = (from, way) => Array.from({ length: r + 1 }, (_, n) => ring.line(from + way * n)).map((v) => v && place(v)), last = across2(place(P.P), ring.foot1);
  const front = [across2(ring.foot2, place(Q.P)), ...sides(j, 1), last], back = [across2(apply(over, ring.foot2), place(far)), ...sides(s + r, -1), last];
  if (!front.every(Boolean) || !back.every(Boolean)) return null;
  // (the corners are known, and are told with the lines: a seam may run in to q along the mirror, and where two such lines cross is not to be seen from the lines)
  const around = (n) => ring.around(n).P, at = ring.neck ? 1 : 0, first = at ? [null, null] : [ring.foot1], corners = (list) => [...first, ...list.map(place)];
  const ahead = corners([Q.P, ...one.map((_, n) => around(j + 1 + n)), P.P]), behind = corners([far, ...two.map((_, n) => around(s + r - n)), P.P]), halves = [[...neck, ...front], [...neck, ...back.map((v) => apply(over, v))]];
  const after = behind.map((x, k) => (x && k > at ? apply(over, x) : x));
  if (!middleOf(halves[0], ahead) || !middleOf(halves[1], after)) return null;
  return { front: halves[0], back: halves[1], corners: { front: ahead, back: after }, turned, cost, uneven, j };
}

// ---- Unfold's cell ------------------------------------------------------------------------------------------------------

/**
 * Unfold's cell in the same words:
 *   ends     counter-clockwise, each with the side it is (a crown: its sides from q to p, and what q, p and the corners between are, on the cell and on
 *            its mirror image)
 *   seam     for each end the normal of the seam that runs from it to the next, seamAt its side
 *   words    for each piece of the tile, the sides it is mirrored in, one after another, from the cell
 * null for a tile that is not a cell and its mirror images. A scene that stands for another surface than its own says so (`told`, skin-twin.js):
 * { points: the order of each cone point, by its number; crowns: for each crown, by the number of its first side, { q, p, halves, named } (partCrown);
 * flip: which half of the surface the cell goes on, 1 the back, where nothing else says it }.
 */
export function cellOf(scene) {
  const h = scene && scene.hyp;
  if (!h || h.round || h.open || h.crosscap || !h.mesh) return null;
  let k, normals, kindOf, cornerAt, words;
  if (h.handle) {
    const { cell } = h.handle.W, { sides } = cell;
    k = cell.k; normals = cell.normals; words = h.handle.W.leaf ? [[]] : [[], [cell.hinge]];
    kindOf = (s) => (sides[s].type === 'outer' || sides[s].type === 'inner' ? '' : sides[s].type);
    cornerAt = (s) => (sides[s].cone >= 0 ? { order: sides[s].start, cls: sides[s].cone } : sides[s].cornerOrder ? { order: sides[s].cornerOrder } : null);
  } else {
    const { O, pieces, root } = h.mesh;
    if (!O || !O.K || !O.K.normals || !pieces) return null;
    const { K } = O, plate = !O.glued.some(Boolean);
    k = K.k; normals = K.normals;
    // (a plate of mirrors is all cell: its mirrors stand for the seams, and its corners for the points)
    kindOf = (s) => (O.open && O.open[s] ? 'open' : O.glued[s] || plate ? '' : 'mirror');
    cornerAt = (s) => (O.features[s] ? { order: O.features[s].order, cls: s } : null);
    words = pieces.map((_, q) => (q === root ? [] : null));
    const mirrors = K.normals.map(reflect), same = (A, B) => A.every((x, j) => Math.abs(x - B[j]) < 1e-6 * (1 + Math.abs(x)));
    for (let more = true; more;) {
      more = false;
      pieces.forEach((p, q) => {
        if (words[q] || p.parent < 0 || !words[p.parent]) return;
        const step = mul(inv(pieces[p.parent].M), p.M), s = mirrors.findIndex((r) => same(r, step));
        if (s >= 0) { words[q] = [...words[p.parent], s]; more = true; }
      });
    }
    if (words.some((w) => !w)) return null;
  }
  const at = (s) => ((s % k) + k) % k, ends = [], seamAt = [], first = Array.from({ length: k }, (_, s) => s).find((s) => !kindOf(at(s - 1)));
  if (first === undefined) return null;
  for (let n = 0; n < k; n++) {
    const s = at(first + n), kind = kindOf(s);
    if (!kind) {
      if (kindOf(at(s - 1))) continue;
      const c = cornerAt(s);                                                   // (a corner between two seams)
      if (!c) return null;
      ends.push({ kind: 'point', ...c, side: -1 }); seamAt.push(s);
      continue;
    }
    const run = [s], unit = h.handle ? h.handle.W.cell.sides[s].unit : s;
    while (kind === 'mirror' && kindOf(at(run[run.length - 1] + 1)) === 'mirror') { run.push(at(run[run.length - 1] + 1)); n++; }
    const after = at(run[run.length - 1] + 1), q = cornerAt(s), p = cornerAt(after);
    if (kind === 'mirror' && (run.length > 1 || q || p)) ends.push({ kind: 'crown', sides: run, q: q ? q.order : 0, p: p ? p.order : 0, halves: twice(run.slice(1).map((x) => (cornerAt(x) || { order: 0 }).order)), side: -1, unit });
    else ends.push({ kind, side: s, unit });
    seamAt.push(after);
  }
  const { told } = scene;
  if (told) for (const e of ends) Object.assign(e, e.kind === 'crown' ? told.crowns.get(e.sides[0]) : e.kind === 'point' && told.points ? { order: told.points[e.cls] } : null);
  return { ends, seamAt, seam: seamAt.map((s) => normals[s]), normals, words, flips: told && words.length > 1 ? [told.flip, 1 - told.flip] : [0] };
}
const twice = (list) => [list, list];
/** The crown b of the cell as the front has it, whose ends it is walked along (turn) and whose mirror image it may be (flip): from q to p, on the front and on the back. */
const asWalked = ({ q, p, halves, named }, turn, flip) => { const [a, b] = flip ? [halves[1], halves[0]] : halves; return { ...(turn > 0 ? { q, p, halves: [a, b] } : { q: p, p: q, halves: [a.slice().reverse(), b.slice().reverse()] }), named: named && asWalked(named, turn, flip) }; };

// ---- one polygon on the other -------------------------------------------------------------------------------------------

/**
 * How the cell's ends go on the front's: { at: for each end of the front the cell's, turn: 1 the same way round, −1 the other, flip: 1 where the cell itself
 * goes on the back, and its mirror image on the front }. A handle's two ends go to one handle's. costOf(a, b, turn, flip): what it costs to lay the crown b on a
 * (Infinity: they do not go together); prefer(a, b), 0 to 1: how well the front's end a and the cell's b go together beyond their kind. A surface with a
 * mirror has both hands in its pattern, and may be laid out by either. flips: which leaves may be the front: the first of them that will do, whatever it costs.
 */
function matchEnds(F, C, costOf, prefer, flips) {
  const n = F.length, hands = F.some((a) => a.kind === 'mirror' || a.kind === 'crown' || a.kind === 'cross');
  let best = null;
  for (const flip of flips) for (const turn of best ? [] : [1, -1]) for (let r = 0; r < n; r++) {
    const at = F.map((_, i) => (((turn * i + r) % n) + n) % n), unit = new Map();
    let score = turn > 0 ? (hands ? 0.05 : 4) : 0;
    const all = F.every((a, i) => {
      const b = C[at[i]];
      if (a.kind !== b.kind || (a.kind === 'point' && a.order !== b.order)) return false;
      if (a.kind === 'crown') score -= 4 * costOf(a, b, turn, flip);
      if (a.kind !== 'cuff') return score > -Infinity;
      if (!unit.has(a.c)) unit.set(a.c, b.unit);
      return unit.get(a.c) === b.unit;
    });
    if (!all || new Set(unit.values()).size !== unit.size) continue;
    for (let i = 0; i < n; i++) score += prefer(F[i], C[at[i]]) / n;
    if (!best || score > best.score) best = { at, turn, flip, score };
  }
  return best;
}

/** By the names that a sheet has for its marked points (featOf: skin-sheet.js), how well an end a of the front and an end b of the cell go together beyond their kind: matchEnds' `prefer`. */
export const named = (featOf) => (a, b) => { const f = b.cls === undefined ? null : featOf(b.cls); return f && ((a.f !== undefined && f.f === a.f) || (a.k !== undefined && f.k === a.k)) ? 1 : 0; };

/** The corner between two lines, as long as the sine of its angle: of an ideal one, where that is nought, a point of the light cone, and it needs no case of its own. */
const cornerOf = (L, k) => { const c = mcross(L[(k + L.length - 1) % L.length], L[k]); return c[2] < 0 ? less(c) : c; };
/**
 * A point inside the polygon of these lines, in order round it, whichever way their normals point; null where two neighbours do not meet. `known`: the corners that are told, each between its line and
 * the one before. (Two lines that meet at infinity may miss each other by their last digits, far out: of a surface with a corner there the figure lost its print at one place of a slider and had it at the next.)
 */
function middleOf(lines, known = []) {
  const s = [0, 0, 0];
  for (let k = 0; k < lines.length; k++) {
    const c = known[k] || cornerOf(lines, k), q = -len2(c);
    if (!known[k] && q < -1e-9 * (1 + c[2] * c[2])) return null;
    const w = 1 / Math.sqrt(Math.max(q, 1e-6 * c[2] * c[2]));
    for (let j = 0; j < 3; j++) s[j] += w * c[j];
  }
  return unitPt(s);
}
/** One patch's table: its lines in the cell (src), its corners on the surface (from the lines dst, or where they are told: `known`), and the sides along which lengths are kept in proportion (even). */
function tableOf(src, dst, even, known = []) {
  const m = src.length, mid = middleOf(src);
  if (!mid || !middleOf(dst, known)) return null;
  const lines = src.map((v) => inward(v, mid)), T = dst.map((_, k) => {
    const c = cornerOf(dst, k), p = known[k], q = -len2(c);
    return !p ? c : -len2(p) > 1e-9 * p[2] * p[2] ? unitPt(p).map((x) => x * Math.sqrt(Math.max(0, q))) : p.map((x) => (x * c[2]) / p[2]);
  });
  const keep = even.map((on, k) => {
    if (!on) return null;
    const n = (k + 1) % m, d = dist(unitPt(cornerOf(src, k)), unitPt(cornerOf(src, n))), D = dist(unitPt(T[k]), unitPt(T[n]));
    return { ratio: D / d, D, ch: Math.cosh(d), sh: Math.sinh(d) };
  });
  return { m, src: lines, dst, T, keep };
}
/** The two halves of a crown share the seams at its first and its last corner but one (from the neck: `c` 1 for a cuff, 0 for a cone point): the back's corners there are made to weigh as the front's. (A cusp's is one point of the light cone on both.) */
function weighAlike(A, B, c) {
  const norm = (t) => { const q = Math.abs(len2(t)); return q > 1e-12 * t[2] * t[2] ? Math.sqrt(q) : Math.abs(t[2]); }, scale = (k, f) => { B.T[k] = B.T[k].map((x) => x * f); };
  for (const k of new Set([0, c])) scale(k, norm(A.T[k]) / norm(B.T[k]));
  for (const [near, end] of [[c, c + 1], [0, A.m - 1]]) scale(end, mdot(A.T[near], A.T[end]) / mdot(B.T[near], B.T[end]));
}
/**
 * The rows of a collar, as many on either side of its cut: a twist slides the pattern by the whole at the cut and not at all at the collar's rim, on every row
 * by one amount (a line of the print runs straight over the cut, and is bent evenly to either side), and between two of them in proportion: then the triangles of
 * a sheet that is cut along them keep their way round, however thin they are (skin-even.js).
 */
export const ROWS = 4;
/**
 * A collar goes no farther than this share of the way to what is beside it. Its rim runs as far from the cut all along: were it to reach a cone point, a mirror, or the rim of the next collar,
 * it would only touch them, and the sheet, which is cut along the rim, would have triangles there that are all but flat.
 */
const SHORT_OF = 0.95;
const SLIDES = Array.from({ length: ROWS + 1 }, (_, k) => 1 - ((k / ROWS) * (3 - (k / ROWS) ** 2)) / 2);
/**
 * But a row runs as far from the cut all along only where the cut is as long as it was when the sheet was cut in rows. At another Length how far it runs grows or falls along the cut, and the logarithm of
 * that by up to so much for each unit of the way, where the cut is `times` as long as it was (as measured on 22*i, 22*2 and o33: 0.42 at 1.4 times, 0.71 at 2, 0.9 at 3, and 0.45 at 0.75).
 * In a crown it goes on growing with the Length, with every corner after the first (2.5 at 3 times on 64*333) and most where its ends are not alike (6 to 12 with one corner at infinity, 22*23ii,
 * 23*46i): `extra`, by which it does so, is 0.1 a corner and what the crown is uneven by (partCrown), in turns.
 */
const leans = (times, extra = 0) => (times > 1 ? (1 - 1 / (times * times)) * (1 + extra * Math.max(0, times * times - 2)) : 0.6 * (1 / (times * times) - 1)), A_CORNER = 0.1;
/**
 * Two rows that lean and slide against one another by more, over that, than the logarithm of how many times as far from the cut the one runs as the other turn over what lies between them. So they
 * slide by no more than this share of it, and what is too much for the ones farther out is slid nearer the cut, which is straight itself. A Length of 7 and half a turn, all of it on one side (beside a
 * pair of points of order 2, 22*i), is 3.5 in a collar 0.06 wide: shared evenly at every Length, as it was until Thu 24 Dec 2026, a seventh of that figure was turned over.
 */
const EASE = 0.6;
/**
 * Of the two sides of a crown's neck the crown's own bears the less, then, the more uneven the crown is (up to 0.65 of a turn where one of its corners is at infinity, and 0.03 on o*642), and the other
 * takes the most of a slide. (Shared as the collars are wide, 7 % of 23*46i was turned over at the far end of both sliders.)
 */
const UNEVEN = 16;
/**
 * By how much a collar slides at each depth of it, from 0 on the cut to 1 at the rim: (r) -> that much, which is `shift` on the cut and nothing at the rim. `most`: how far the slider takes it at its
 * end. The law is the one for that, and a Twist slides every depth by its share of it: so a triangle that keeps its way round at one Twist keeps it at all the lesser ones too, where the sheet is not
 * proofed (skin-sheet.js, others). `times`: how many times as long the cut is as it was when the sheet was cut in rows; `extra`: how much more its rows lean for that than a plain neck's (leans).
 */
export function slidesOf(shift, most = 0, times = 1, extra = 0) {
  if (!shift) return () => 0;
  const S = Math.max(most, Math.abs(shift)), last = ROWS - 1, steep = (more, k) => more * S * ROWS * (SLIDES[k] - SLIDES[k + 1]), ease = EASE / leans(times, extra);
  /** What lies between the depths a and b, both in one row: as steep as the row is, or as `ease` has it. */
  const between = (g, a, b) => (g * b <= ease ? g * (b - a) : g * a >= ease ? ease * Math.log(b / a) : ease - g * a + ease * Math.log((g * b) / ease));
  const sum = (more) => { let s = 0; for (let k = 0; k <= last; k++) s += between(steep(more, k), k / ROWS, (k + 1) / ROWS); return s; };
  let more = 1;
  if (sum(1) < S * (1 - 1e-12)) {
    let low = 1;
    while (sum(more) < S) { low = more; more *= 2; }
    for (let i = 0; i < 40; i++) { const m = (low + more) / 2; if (sum(m) < S) low = m; else more = m; }
  }
  const rows = new Float64Array(ROWS + 1);
  for (let k = last; k >= 0; k--) rows[k] = rows[k + 1] + between(steep(more, k), k / ROWS, (k + 1) / ROWS);
  return (r) => { const k = Math.min(last, Math.floor(r * ROWS)); return (shift / S) * (rows[k + 1] + between(steep(more, k), r, (k + 1) / ROWS)); };
}
/**
 * How much of a slide is left at the share r of the way to a collar's rim, for a crown that has a corner at infinity and is laid out once more (skin-mouth.js; the scene says so: `slips`). Its rows cannot bear a slide at other Lengths: they
 * lean by up to 17 to the unit (22*233i at 2.9 times as long), and the map itself was turned over beside the necks of 22*i, 22*233i, 23*46i and o*2i4i at some places of the sliders. So its print slides by how far from the cut each place is
 * now, whatever that was as the sheet was cut: every line that runs as far from the cut all along goes by one amount, and the map runs back on itself nowhere. The triangles are proofed for that all along the sliders (skin-smooth.js, unbent).
 * It begins and ends without a bend, for a triangle that lies over a bend is the first to go over. (Tue 29 Dec 2026)
 */
export const slipsBy = (r) => 1 - (r * (15 - 10 * r * r + 3 * r ** 4)) / 8;
const _l = new Float64Array(64), _w = new Float64Array(64);
/** How much each corner of the table's patch counts for the point U of the cell, into _w: by the cell alone, and so the same at every shape of the surface. */
function weigh({ m, src }, U) {
  // (a point of a side lies on it but for the last digit, and near a corner at infinity, where the next side is as near, that digit would be seen: there it is on the side)
  for (let j = 0; j < m; j++) { const h = mdot(U, src[j]); _l[j] = h > 1e-14 * U[2] ? h : 0; }
  let total = 0;
  for (let k = 0; k < m; k++) {
    let w = 1;
    for (let j = 0; j < m; j++) if (j !== k && j !== (k + m - 1) % m) w *= _l[j];
    _w[k] = w; total += w;
  }
  if (!(total > 1e-280)) {
    // (on a corner, to the last bit of it)
    let best = 0;
    for (let k = 1; k < m; k++) if (_l[k] + _l[(k + m - 1) % m] < _l[best] + _l[(best + m - 1) % m]) best = k;
    for (let k = 0; k < m; k++) _w[k] = k === best ? 1 : 0;
    total = 1;
  }
  for (let k = 0; k < m; k++) _w[k] /= total;
}
/** The point that so much of each corner makes, as one of the surface's patch in its own coordinates. */
function gather({ m, T, keep }, out) {
  // On a side only its two corners count, and their weighted sum is the point atanh(b sinh d / (a + b cosh d)) from the first:
  // it is given the same share of the new side's length, and the correction fades with the side's own weight inside.
  for (let k = 0; k < m; k++) {
    const e = keep[k];
    if (!e) continue;
    const q = (k + 1) % m, a = _w[k], b = _w[q];
    if (!(a > 0) || !(b > 0)) continue;
    const s = e.ratio * Math.atanh(Math.min(1 - 1e-12, (b * e.sh) / (a + b * e.ch))), A = Math.sinh(e.D - s), B = Math.sinh(s), delta = ((a + b) * (b * A - a * B)) / (A + B);
    _w[k] += delta; _w[q] -= delta;
  }
  let x = 0, y = 0, z = 0;
  for (let k = 0; k < m; k++) { const w = _w[k], t = T[k]; x += w * t[0]; y += w * t[1]; z += w * t[2]; }
  const s = 1 / Math.sqrt(Math.max(1e-300, z * z - x * x - y * y));
  out[0] = x * s; out[1] = y * s; out[2] = z * s;
  return out;
}
const through = (table, U, out) => { weigh(table, U); return gather(table, out); };

/**
 * The map from Unfold's sheet to the pattern.
 *   place(U, piece, out, deep)  the point U of the cell (its own coordinates, on the hyperboloid) on the piece `piece` of the tile → its place in the
 *                          pattern, as a vector in the frame of the patch in the midst of the tile: one lift for the whole sheet, so that neighbours on it
 *                          are neighbours there. `deep`: how deep in a collar the point was as its sheet was made ({ id, r, len: how long the cut was
 *                          then }, or null where it was in none: skin-even.js), which a twist's slide then goes by at any Length; left out, that is told from the point
 *   frame                  carries such a vector to the home frame (the page's world with the view taken off)
 *   patchOf(U)             which patch the point lies in: the index into `patches`
 *   deepIn(U, piece, id)   how deep in the collar of a cut it is, where a twist slides the pattern; `sliding`: the collars where something does or may
 *   lines                  the cuts between the patches, as lines of the cell: the map has a crease along them
 *   ends                   the front's ends, each with the cell's it goes to (`to`)
 *   lifts                  for each piece of the tile { back, at }: where each patch stands on it (carries the patch's own coordinates to the home frame)
 *   fit                    how the ends were matched: given back as `as`, the same surface at another Length or Twist is laid the same way, whatever
 *                          its new shape would like best, so that a slider moves the print and never makes it jump
 *                          (one made by hand needs `at`, `turn` and `crowns` only: the rest is found)
 * null where the two do not list the same ends in the same order: a cut made another way (the four pairs of pants of Klein's surface).
 */
export function skinMap(model, scene, prefer = () => 0, as = null) {
  const front = frontOf(model), cell = front && cellOf(scene);
  if (!cell || front.ends.length !== cell.ends.length) return null;
  const { st, geo } = model, { ends, patches } = front, n = ends.length, halves = new Map();
  /** The two halves of the crown a, parted as the cell's crown b is. */
  const parted = (a, b, turn, flip) => {
    const key = [ends.indexOf(a), cell.ends.indexOf(b), turn, flip].join();
    if (!halves.has(key)) {
      const { y, crown } = patches[a.q], ring = ringOf(st, geo, y, crown);
      halves.set(key, partCrown(ring, geo.hex[y], asWalked(b, turn, flip), as ? as.crowns[ends.indexOf(a)] : null));
    }
    return halves.get(key);
  };
  const fit = as || matchEnds(ends, cell.ends, (a, b, turn, flip) => { const x = parted(a, b, turn, flip); return x ? x.cost : Infinity; }, prefer, cell.flips);
  if (!fit) return null;
  const { at, turn, flip = 0 } = fit, wrap = (i) => ((i % n) + n) % n;
  // the cell's seam between the front's ends i and i + 1: walked the other way round it is the one before
  const seamAfter = (i) => (turn > 0 ? at[wrap(i)] : (at[wrap(i)] + n - 1) % n), seam = (i) => cell.seam[seamAfter(i)];

  // ---- each patch's lines in the cell, and the cuts it is told from its neighbours by
  const flat = (q) => patches[q].crown < 0 && geo.hex[patches[q].y].flat;      // (two cone points of order 2 and their cut: a segment, with nothing in it)
  /** The front's ends beyond the side i of the patch q: [first, last]; beyond the one it was come by, all the others. */
  const beyond = (q, i) => {
    const { span, shape: { sides }, from } = patches[q];
    if (span[i]) return span[i];
    const k = sides.indexOf(from.j), a = span[sides[(k + 1) % sides.length]][0], b = span[sides[(k + sides.length - 1) % sides.length]][1];
    return [wrap(b + 1), wrap(a - 1)];
  };
  const own = (q, i) => { const [a] = beyond(q, i); return ends[a].q === q && ends[a].i === i ? a : -1; };
  const tables = [], doors = patches.map(() => []), mouths = patches.map(() => []), turned = patches.map(() => 0), uneven = patches.map(() => 0);
  for (let q = 0; q < patches.length; q++) {
    const { y, shape, from } = patches[q], H = geo.hex[y];
    if (flat(q)) { tables.push(null); continue; }
    // counter-clockwise: an end's own line where it is a side, or the cut's, then the seam to the next
    const src = [], dst = [], even = [], cut = {};
    let two = null;
    for (let k = 0; k < shape.sides.length; k++) {
      const i = shape.sides[k], [a, b] = beyond(q, i), o = own(q, i), to = o < 0 ? null : cell.ends[at[o]];
      if (i === 'ring') {
        two = parted(ends[o], to, turn, flip);
        if (!two) return null;
        for (const s of turn > 0 ? to.sides : to.sides.slice().reverse()) { src.push(cell.normals[s]); even.push(false); }
      } else if (H.end[i].kind === 'cuff') {
        const line = to ? cell.normals[to.side] : across2(seam(a - 1), seam(b));
        if (!line) return null;
        cut[i] = src.length;
        if (to && to.kind === 'open') mouths[q].push({ line: src.length, K: H.end[i].K, Ki: inv(H.end[i].K) });
        src.push(line); dst.push(H.end[i].n); even.push(true);
      }
      src.push(seam(b)); dst.push(H.w[shape.seams[k]]); even.push(false);
    }
    const A = two ? tableOf(src, two.front, even, two.corners.front) : tableOf(src, dst, even), B = two ? tableOf(src, two.back, even, two.corners.back) : A;
    if (!A || !B) return null;
    if (two) { weighAlike(A, B, cut[0] === undefined ? 0 : 1); turned[q] = two.turned; uneven[q] = two.uneven; }
    tables.push([A, B]);
    if (from) doors[q].push({ n: A.src[cut[from.j]], to: from.q });
    patches.forEach((g, r) => { if (g.from && g.from.q === q) doors[q].push({ n: A.src[cut[g.from.i]], to: r }); });
  }

  // ---- where each patch stands in the pattern, on the front and on the back
  /** The patch over the cut at the side i of the patch q, or −1. */
  const next = (q, i) => (patches[q].from && patches[q].from.j === i ? patches[q].from.q : patches.findIndex((g) => g.from && g.from.q === q && g.from.i === i));
  // (a crown can be turned to its place the one way or the other, a whole turn apart. Of the two of a tube the waist slides by both turns together, and that is to be the least)
  const [one, two] = patches.flatMap(({ crown }, q) => (crown < 0 ? [] : [q]));
  if (!as && two !== undefined && next(one, 0) === two) {
    const whole = geo.hex[patches[two].y].end[0].len, n = Math.round((turned[one] + turned[two]) / whole), end = ends.find((e) => e.q === two && e.kind === 'crown'), x = parted(end, cell.ends[at[ends.indexOf(end)]], turn, flip);
    if (n) { x.turned -= n * whole; x.j += n * st.crowns[patches[two].crown].corners.length; turned[two] = x.turned; }
  }
  /** The twist of that cut in turns, less what the crowns on either side of it were turned by. */
  const twistAt = (q, i) => { const c = st.cuts[st.pants[patches[q].y][i].c], r = next(q, i); return (c.tw || 0) - (r < 0 ? 0 : (turned[q] + turned[r]) / c.len); };
  /** From where one patch stands to where the next does: `way` 1 on the front, −1 on the back, where the twist runs the other way. */
  const step = ({ y, from }, way) => glue(geo.hex[patches[from.q].y], from.i, geo.hex[y], from.j, way * twistAt(from.q, from.i));
  const atHome = [];
  patches.forEach((g, q) => atHome.push(g.from ? mul(atHome[g.from.q], step(g, 1)) : mul(mul(inv(st.view), geo.M[g.y]), turned[q] ? ringOf(st, geo, g.y, g.crown).by(turned[q]) : I3)));
  /** The seam after the front's end i: { q, over } a patch that has a stretch of it, and the motion over it there, onto the back. */
  const seamIn = (i) => {
    for (let q = 0; q < patches.length; q++) {
      if (flat(q)) continue;
      const { y, shape } = patches[q], { sides, seams } = shape;
      for (let k = 0; k < sides.length; k++) {
        const [a, b] = beyond(q, sides[k]);
        if (b === wrap(i) && beyond(q, sides[(k + 1) % sides.length])[0] === wrap(i + 1)) return { q, over: geo.hex[y].refl[seams[k]] };
        if (a !== wrap(i) || b !== wrap(i + 1) || ends[a].q !== ends[b].q || !flat(ends[a].q)) continue;
        // (the fold between two points of order 2, which is the cut itself: over it the back lies turned half round the first of them)
        const e = geo.hex[y].end[sides[k]], K = mul(e.K, tx(twistAt(q, sides[k]) * e.len));
        return { q, over: mul(mul(mul(K, ROT_PI), inv(K)), geo.hex[y].refl[(sides[k] + 1) % 3]) };
      }
    }
    return null;
  };
  const sideSeam = (s) => { const c = cell.seamAt.indexOf(s), i = c < 0 ? -1 : ends.findIndex((_, j) => seamAfter(j) === c); return i < 0 ? null : seamIn(i); };
  // (the front is laid out from the patch in the midst of the tile, in whose frame its numbers are smallest: a place's error grows as the square of its distance's exponential,
  // and from the home frame, or from the patch at one end of the tile, it would be seen; and the back from the seam the sheet is hinged along)
  const hinge = cell.words.find((w) => w.length), h = hinge ? sideSeam(hinge[0]) : null, foot = h ? h.q : tables.findIndex(Boolean);
  if ((hinge && !h) || foot < 0) return null;
  const laid = (start, first, way) => {
    const at = patches.map((_, q) => (q === start ? first : null));
    for (let left = patches.length; left > 0; left--) patches.forEach((g, q) => {
      if (!g.from || !at[g.from.q] === !at[q]) return;
      if (at[q]) at[g.from.q] = mul(at[q], inv(step(g, way))); else at[q] = mul(at[g.from.q], step(g, way));
    });
    return at;
  };
  const midst = () => {
    const at = laid(foot, I3, 1), back = h ? laid(foot, h.over, -1) : [], c = [...at, ...back].map((M, q) => apply(M, geo.hex[patches[q % patches.length].y].centre));
    return patches.reduce((best, _, q) => { const far = Math.max(...c.map((x) => dist(c[q], x))); return !best || far < best.far - 1e-9 ? { q, far } : best; }, null).q;
  };
  const mid = as?.mid ?? midst(), F = laid(mid, I3, 1), B = h ? laid(foot, mul(F[foot], h.over), -1) : patches.map(() => null);
  // over a seam from the front one is on the back in another copy of it: the motion that takes the hinge's back there
  const overs = new Map(), over = (s) => {
    if (!overs.has(s)) { const o = sideSeam(s); overs.set(s, o && mul(mul(F[o.q], o.over), inv(B[o.q]))); }
    return overs.get(s);
  };
  const lifts = [];
  for (const word of cell.words) {
    let g = I3, back = flip;
    for (const s of word) { const o = over(s); if (!o) return null; g = mul(g, back ? inv(o) : o); back = 1 - back; }
    lifts.push({ back, at: (back ? B : F).map((M) => mul(g, M)) });
  }

  // ---- the twists: along each cut inside a collar on either side of it, each side's share as its collar is wide (all of it on this side, where
  // there is nothing on the other), and the less the more uneven a crown it has. A collar stays clear of everything else the patch has: well short of half-way to another cut, of a cone point and of a mirror.
  /** How wide the collar at the side i of the patch q may be; 0 on a patch with nothing in it. */
  const room = (q, i) => {
    if (flat(q)) return 0;
    const { y, shape } = patches[q], H = geo.hex[y], end = H.end[i], apart = (n) => Math.acosh(Math.max(1, Math.abs(mdot(end.n, n))));
    const others = shape === CROWN ? tables[q].flatMap((t) => t.dst.slice(2, -1)).map(apart)
      : H.end.flatMap((e, j) => (j === i || e.kind === 'cusp' ? [] : [e.kind === 'cuff' ? apart(e.n) / 2 : Math.asinh(Math.abs(mdot(e.P, end.n)))]));
    return Math.min(Math.asinh(1 / Math.sinh(end.len / 2)), SHORT_OF * Math.min(...others));
  };
  const bears = (q, i) => room(q, i) / (1 + UNEVEN * uneven[q]);
  let many = 0;
  const all = patches.map(({ y, shape }, q) => (flat(q) ? [] : shape.sides.flatMap((i) => {
    const end = i === 'ring' ? null : geo.hex[y].end[i], c = end && end.kind === 'cuff' ? st.pants[y][i].c : null, over = c === null ? null : geo.sides[c].find((x) => x.y !== y || x.i !== i);
    if (!over || st.cuts[c].mir !== undefined || st.cuts[c].cross !== undefined) return [];
    const width = room(q, i), r = patches.findIndex((g) => g.y === over.y), extra = shape === CROWN ? A_CORNER * (st.crowns[patches[q].crown].corners.length - 1) + uneven[q] : 0, part = (end.len * bears(q, i)) / (bears(q, i) + bears(r, over.i)), twist = twistAt(q, i);
    // (what turns the pattern there: a slider, a twist left in a cut that was joined again, or a crown beside it, by as much as its shape asks)
    return [{ id: many++, K: end.K, Ki: inv(end.K), n: end.n, turn: part, shift: twist * part, len: end.len, extra, width, slips: !!scene.slips && shape === CROWN && st.crowns[patches[q].crown].corners.some((k) => st.corners[k] === Infinity), slides: !!st.cuts[c].vis || Math.abs(twist) > 1e-9 || shape === CROWN || patches[r].shape === CROWN }];
  }))), collars = all.map((list) => list.filter((x) => Math.abs(x.shift) > 1e-12 * x.turn));
  /** How the collar x slides a sheet that was cut in rows where the cut was `len` long. (The slider goes half a turn either way.) */
  const by = (x, len) => { if (x.of !== len) { x.of = len; x.by = slidesOf(x.shift, x.turn / 2, x.len / len, x.extra); } return x.by; };
  const twisted = (q, p, back, deep) => {
    for (const x of collars[q]) {
      const r = deep === undefined || x.slips ? Math.abs(Math.asinh(mdot(p, x.n))) / x.width : deep && deep.id === x.id ? deep.r : 1;
      if (r < 1) return apply(x.K, apply(tx((x.slips ? x.shift * slipsBy(r) : by(x, deep ? deep.len : x.len)(r)) * (back ? -1 : 1)), apply(x.Ki, p)));
    }
    return p;
  };

  const start = tables.findIndex(Boolean), tmp = [0, 0, 0];
  const lines = doors.flatMap((list, q) => (tables[q] ? list.filter((x) => x.to > q && tables[x.to]).map((x) => x.n) : []));
  if (start < 0) return null;
  function patchOf(U) {
    let q = start, from = -1;
    for (let left = patches.length; left > 0; left--) {
      let to = -1;
      for (const x of doors[q]) if (x.to !== from && tables[x.to] && mdot(U, x.n) < 0) { to = x.to; break; }
      if (to < 0) break;
      from = q; q = to;
    }
    return q;
  }
  function place(U, piece, out = [0, 0, 0], deep = undefined) {
    const q = patchOf(U), { back, at: M } = lifts[piece], table = tables[q][back];
    let p = null;
    // (beyond a funnel's waist the sheet runs on, square to it, and so does the pattern)
    for (const { line, K, Ki } of mouths[q]) {
      const h = Math.asinh(mdot(U, table.src[line]));
      if (!(h < 0)) continue;
      const f = apply(Ki, through(table, footOn(U, table.src[line]), tmp)), x = Math.atanh(f[0] / f[2]);
      p = apply(K, [Math.sinh(x) * Math.cosh(h), Math.sinh(h), Math.cosh(x) * Math.cosh(h)]);
      break;
    }
    return applyInto(out, M[q], p || twisted(q, through(table, U, tmp), back, deep));
  }
  // (for placesAt: the patch that the point U is in, with how much each of its corners counts told; −1 beyond a funnel's waist; is it on a crown that slips by lines of its own, or on the cut that one hangs on; what the corners make,
  // before any Twist; and the place of that)
  const slips = all.map((list) => list.some((x) => x.slips)), onSlip = (q, U) => slips[q] || doors[q].some((x) => slips[x.to] && Math.abs(mdot(U, x.n)) < 1e-9 * U[2]);
  const weighed = (U) => { const q = patchOf(U), [table] = tables[q]; if (mouths[q].some(({ line }) => mdot(U, table.src[line]) < 0)) return -1; weigh(table, U); return q; };
  const gathered = (q, piece, out) => gather(tables[q][lifts[piece].back], out), slidTo = (q, piece, p, out, deep) => { const { back, at: M } = lifts[piece]; return applyInto(out, M[q], twisted(q, p, back, deep)); };
  /** The collar of a cut that the point U of the cell is in, on the piece `piece`: { id: its number, r: how deep, from 0 on the cut to 1 at the collar's rim, rows: how many rows it is slid in, len: how long the cut is }, or null. With an id: how deep in that one, beyond its rim too. */
  function deepIn(U, piece, id = -1) {
    const q = patchOf(U);
    if (!all[q].length) return id < 0 ? null : Infinity;
    const p = through(tables[q][lifts[piece].back], U, tmp);
    for (const x of all[q]) {
      const r = Math.abs(Math.asinh(mdot(p, x.n))) / x.width;
      if (id === x.id) return r;
      if (id < 0 && r < 1) return { id: x.id, r, rows: ROWS, len: x.len };
    }
    return id < 0 ? null : Infinity;
  }
  const crowns = ends.map((e, i) => (e.kind === 'crown' ? parted(e, cell.ends[at[i]], turn, flip).j : null));
  const sliding = all.flat().filter((x) => x.slides).map((x) => x.id);
  return { place, weighed, onSlip, gathered, slidTo, deepIn, sliding, frame: atHome[mid], lifts, patchOf, patches, lines, turn, fit: { at, turn, flip, crowns, mid }, ends: ends.map((e, i) => ({ ...e, to: cell.ends[at[i]] })) };
}

/**
 * One point of a sheet at many shapes of its surface at once, by their maps, which are made on one scene and by one `fit`: `rows`, each the maps at one Length and at some Twists. Which patch the point is in, and how much each corner of
 * that counts there, is told once for them all, and that is most of the work; and what the corners make of it once for each Length. → (U, piece, deep, tell): tell(i, p) is handed its place at the i-th map; of a point on none of the crowns
 * that slip by lines of their own (slipsBy) it is told that at every third Length, and of one beyond a funnel's waist not at all.
 */
export function placesAt(rows) {
  const p = [0, 0, 0], laid = [0, 0, 0], counts = new Float64Array(64), [[one]] = rows, first = [];
  let many = 0;
  for (const maps of rows) { first.push(many); many += maps.length; }
  return (U, piece, deep, tell) => {
    const q = one.weighed(U);
    if (q < 0) return;
    const by = one.onSlip(q, U) ? 1 : 3;
    counts.set(_w);
    for (let k = 0; k < rows.length; k += by) { _w.set(counts); rows[k][0].gathered(q, piece, laid); rows[k].forEach((map, i) => tell(first[k] + i, map.slidTo(q, piece, laid, p, deep))); }
  };
}
