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
//   skinMap(model, scene, prefer, as)   -> { place(U, piece, out), … } | null
//
// An end: { kind: 'point' (a cone point, a cusp; a corner of a plate) | 'cuff' (one of a handle's two) | 'mirror' | 'open' (a funnel's
// waist) | 'cross' | 'crown' (a mirror with corners) }.

import { apply, applyInto, inv, mcross, mdot, mul, tx, rot, unitPt, dist, footOn, reflect, slideRound, I3, ROT_PI } from './hyp.js';
import { glue } from './pants.js';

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
  const first = plain(st.root) ? st.root : st.pants.findIndex((_, y) => plain(y));
  walk(first < 0 ? [...crowned.keys()][0] : first, -1, null);
  return bad || patches.length !== st.pants.filter((_, y) => isPatch(y)).length ? null : { ends, patches };
}

/**
 * The corners of a crown about its top pair of pants, in that pair's own coordinates, and the lines between them. They stand round the neck (the
 * pair's end 0: a cuff, a cone point, or a cusp), and `u` says where: along the cuff from its in-foot, or the angle back from the seam there, so that seam 1
 * is at 0, seam 2 half a turn on, and the front between them. (Round a cusp the angle is a stretch of its horocycle of length 1.)
 */
function ringOf(st, geo, y, k) {
  const H = geo.hex[y], end = H.end[0], home = inv(geo.M[y]), cusp = end.kind === 'cusp', cone = end.kind !== 'cuff', turn = cusp ? 1 : cone ? (2 * Math.PI) / end.order : end.len, tip = cusp ? end.X : end.P;
  // (the frame at the neck: at the cuff's in-foot along the cuff, or at the cone point along seam 2, the x axis)
  const N = cusp ? I3 : cone ? tx(Math.asinh(end.P[0])) : end.K, Ni = inv(N);
  const uOf = (P) => { if (cusp) return turn / 2 + P[1] / mdot(P, tip); const p = apply(Ni, P); return cone ? turn / 2 - Math.atan2(p[1], p[0]) : Math.atanh(Math.max(-1 + 1e-15, Math.min(1 - 1e-15, p[0] / p[2]))); };
  /** The motion that takes what stands at u to u + du. */
  const by = (du) => (cusp ? slideRound(tip, -du) : mul(mul(N, cone ? rot(-du) : tx(du)), Ni));
  const Q = st.crowns[k].corners.map((j) => {
    const h = geo.corner[j], e = geo.hex[h.y].end[h.i], P = apply(mul(home, geo.M[h.y]), e.kind === 'cusp' ? e.X : e.P), u = uOf(P), n = Math.round(-u / turn);
    return { order: st.corners[j], u: u + n * turn, P: n ? apply(by(n * turn), P) : P };
  }).sort((a, b) => b.u - a.u);
  const m = Q.length, around = (j) => { const n = Math.floor(j / m), c = Q[j - n * m]; return n ? { order: c.order, u: c.u - n * turn, P: apply(by(-n * turn), c.P) } : c; };
  const line = (j) => across2(around(j).P, around(j + 1).P);
  /** Where a seam from the neck meets the side after the corner j: at the foot of the perpendicular from the neck, but well inside the side. */
  const middle = (j) => {
    const a = around(j).u, b = around(j + 1).u, n = line(j), room = 0.1 * (a - b), p = cone ? null : across2(end.n, n), x = cone ? footOn(tip, n) : p && unitPt(mcross(n, p));
    let u = x ? uOf(x) : (a + b) / 2;
    u = Math.max(b + room, Math.min(a - room, u + turn * Math.round(((a + b) / 2 - u) / turn)));
    // (the line square to the cuff at u, or the ray from the cone point)
    const r = cone ? apply(by(u - turn / 2), [0, 1, 0]) : apply(N, [Math.cosh(u), 0, Math.sinh(u)]);
    return { order: 0, u, P: unitPt(mcross(r, n)) };
  };
  return { m, turn, by, around, line, middle, neck: cone ? null : end.n, free: cone || st.cuts[st.pants[y][0].c].crown === undefined, foot1: cone ? tip : end.a, foot2: cone ? tip : end.b };
}

/**
 * How a crown is parted into its front and its back as Unfold's cell parts it: q and p, where the two seams meet the mirror (a corner's order, or 0
 * for the middle of a side), and `mid`, the corners between them on the front, in order. The crown may be turned about its neck on the way, by the
 * least that has the seams run straight out to q and p: what it is turned by is made good inside the neck's collar, as a twist is.
 * -> { front, back, turned, cost }: the lines of the crown's two polygons in its pair of pants' own coordinates less that turn, [the neck if it is a cuff,
 * the seam to q, the sides from q to p, the seam from p], the back's mirrored onto the front's own side; `turned` along u; `cost` in turns: how much
 * it is turned and the seams still lean. `as`: which corner q is, where that is settled (j below). null where the crown's corners do not go so.
 */
function partCrown(ring, H, { q, p, mid }, as = null) {
  const r = mid.length, m = 2 * r + (q ? 1 : 0) + (p ? 1 : 0);
  if (m !== ring.m) return null;
  let best = null;
  for (let j = -m; j <= m; j++) {
    // (j: the corner q itself, or the one before the side whose middle q is)
    if (as !== null && j !== as) continue;
    const o = (n) => ring.around(j + n).order;
    if ((q && o(0) !== q) || !mid.every((x, n) => o(n + 1) === x) || (p && o(r + 1) !== p) || !mid.every((x, n) => o(m - (q ? 1 : 0) - n) === x)) continue;
    const Q = q ? ring.around(j) : ring.middle(j), P = p ? ring.around(j + r + 1) : ring.middle(j + r), turned = (Q.u - ring.turn / 2 + P.u) / 2;
    const cost = ((ring.free ? 0.1 : 1) * Math.abs(turned) + Math.abs(Q.u - P.u - ring.turn / 2)) / ring.turn;
    if (!best || cost < best.cost - 1e-9) best = { j, Q, P, turned, cost };
  }
  if (!best) return null;
  const { j, Q, P, turned, cost } = best, far = q ? ring.around(j + m) : ring.middle(j + m), s = j + r + (p ? 1 : 0), over = H.refl[1], neck = ring.neck ? [ring.neck] : [], home = ring.by(-turned);
  const place = (X) => apply(home, X), sides = (from, way) => Array.from({ length: r + 1 }, (_, n) => ring.line(from + way * n)).map((v) => v && place(v)), last = across2(place(P.P), ring.foot1);
  const front = [across2(ring.foot2, place(Q.P)), ...sides(j, 1), last], back = [across2(apply(over, ring.foot2), place(far.P)), ...sides(s + r, -1), last];
  if (!front.every(Boolean) || !back.every(Boolean)) return null;
  return { front: [...neck, ...front], back: [...neck, ...back.map((v) => apply(over, v))], turned, cost, j };
}

// ---- Unfold's cell ------------------------------------------------------------------------------------------------------

/**
 * Unfold's cell in the same words:
 *   ends     counter-clockwise, each with the side it is (a crown: its sides from q to p, and what q, p and the corners between are)
 *   seam     for each end the normal of the seam that runs from it to the next, seamAt its side
 *   words    for each piece of the tile, the sides it is mirrored in, one after another, from the cell
 * null for a tile that is not a cell and its mirror images.
 */
export function cellOf(scene) {
  const h = scene && scene.hyp;
  if (!h || h.round || h.open || h.crosscap || !h.mesh) return null;
  let k, normals, kindOf, cornerAt, words;
  if (h.handle) {
    const { cell } = h.handle.W, { sides } = cell;
    k = cell.k; normals = cell.normals; words = [[], [cell.hinge]];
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
    if (kind === 'mirror' && (run.length > 1 || q || p)) ends.push({ kind: 'crown', sides: run, q: q ? q.order : 0, p: p ? p.order : 0, mid: run.slice(1).map((x) => (cornerAt(x) || { order: 0 }).order), side: -1, unit });
    else ends.push({ kind, side: s, unit });
    seamAt.push(after);
  }
  return { ends, seamAt, seam: seamAt.map((s) => normals[s]), normals, words };
}

// ---- one polygon on the other -------------------------------------------------------------------------------------------

/**
 * How the cell's ends go on the front's: { at: for each end of the front the cell's, turn: 1 the same way round, −1 the other }. A handle's two
 * ends go to one handle's. costOf(a, b, turn): what it costs to lay the crown b on a (Infinity: they do not go together); prefer(a, b), 0 to 1: how well
 * the front's end a and the cell's b go together beyond their kind. A surface with a mirror has both hands in its pattern, and may be laid out by either.
 */
function matchEnds(F, C, costOf, prefer) {
  const n = F.length, hands = F.some((a) => a.kind === 'mirror' || a.kind === 'crown' || a.kind === 'cross');
  let best = null;
  for (const turn of [1, -1]) for (let r = 0; r < n; r++) {
    const at = F.map((_, i) => (((turn * i + r) % n) + n) % n), unit = new Map();
    let score = turn > 0 ? (hands ? 0.05 : 4) : 0;
    const all = F.every((a, i) => {
      const b = C[at[i]];
      if (a.kind !== b.kind || (a.kind === 'point' && a.order !== b.order)) return false;
      if (a.kind === 'crown') score -= 4 * costOf(a, b, turn);
      if (a.kind !== 'cuff') return score > -Infinity;
      if (!unit.has(a.c)) unit.set(a.c, b.unit);
      return unit.get(a.c) === b.unit;
    });
    if (!all || new Set(unit.values()).size !== unit.size) continue;
    for (let i = 0; i < n; i++) score += prefer(F[i], C[at[i]]) / n;
    if (!best || score > best.score) best = { at, turn, score };
  }
  return best;
}

/** The corner between two lines, as long as the sine of its angle: of an ideal one, where that is nought, a point of the light cone, and it needs no case of its own. */
const cornerOf = (L, k) => { const c = mcross(L[(k + L.length - 1) % L.length], L[k]); return c[2] < 0 ? less(c) : c; };
/** A point inside the polygon of these lines, in order round it, whichever way their normals point; null where two neighbours do not meet. */
function middleOf(lines) {
  const s = [0, 0, 0];
  for (let k = 0; k < lines.length; k++) {
    const c = cornerOf(lines, k), q = -len2(c);
    if (q < -1e-9 * (1 + c[2] * c[2])) return null;
    const w = 1 / Math.sqrt(Math.max(q, 1e-6 * c[2] * c[2]));
    for (let j = 0; j < 3; j++) s[j] += w * c[j];
  }
  return unitPt(s);
}
/** One patch's table: its lines in the cell (src), its corners on the surface (from the lines dst), and the sides along which lengths are kept in proportion (even). */
function tableOf(src, dst, even) {
  const m = src.length, mid = middleOf(src);
  if (!mid || !middleOf(dst)) return null;
  const lines = src.map((v) => inward(v, mid)), T = dst.map((_, k) => cornerOf(dst, k));
  const keep = even.map((on, k) => {
    if (!on) return null;
    const n = (k + 1) % m, d = dist(unitPt(cornerOf(src, k)), unitPt(cornerOf(src, n))), D = dist(unitPt(T[k]), unitPt(T[n]));
    return { ratio: D / d, D, ch: Math.cosh(d), sh: Math.sinh(d) };
  });
  return { m, src: lines, dst, T, keep };
}
/** The two halves of a crown share the seams at its first and its last corner but one (from the neck: `c` 1 for a cuff, 0 for a cone point): the back's corners there are made to weigh as the front's. (A cusp's is one point of the light cone on both.) */
function weighAlike(A, B, c) {
  const norm = (t) => (Math.abs(len2(t)) < 1e-9 * t[2] * t[2] ? Math.abs(t[2]) : Math.sqrt(Math.abs(len2(t)))), scale = (k, f) => { B.T[k] = B.T[k].map((x) => x * f); };
  for (const k of new Set([0, c])) scale(k, norm(A.T[k]) / norm(B.T[k]));
  for (const [near, end] of [[c, c + 1], [0, A.m - 1]]) scale(end, mdot(A.T[near], A.T[end]) / mdot(B.T[near], B.T[end]));
}
const _l = new Float64Array(64), _w = new Float64Array(64);
/** The point U of the cell, in the patch of the table, as a point of the surface's patch in its own coordinates. */
function through({ m, src, T, keep }, U, out) {
  for (let j = 0; j < m; j++) _l[j] = Math.max(0, mdot(U, src[j]));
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

/**
 * The map from Unfold's sheet to the pattern.
 *   place(U, piece, out)   the point U of the cell (its own coordinates, on the hyperboloid) on the piece `piece` of the tile → its place in the pattern's
 *                          home frame (the page's world with the view taken off): one lift for the whole sheet, so that neighbours on it are neighbours there
 *   patchOf(U)             which patch the point lies in: the index into `patches`
 *   lines                  the cuts between the patches, as lines of the cell: the map has a crease along them
 *   ends                   the front's ends, each with the cell's it goes to (`to`)
 *   lifts                  for each piece of the tile { back, at }: where each patch stands on it (carries the patch's own coordinates to the home frame)
 *   fit                    how the ends were matched: given back as `as`, the same surface at another Length or Twist is laid the same way, whatever
 *                          its new shape would like best, so that a slider moves the print and never makes it jump
 * null where the two do not list the same ends in the same order: a cut made another way (the four pairs of pants of Klein's surface).
 */
export function skinMap(model, scene, prefer = () => 0, as = null) {
  const front = frontOf(model), cell = front && cellOf(scene);
  if (!cell || front.ends.length !== cell.ends.length) return null;
  const { st, geo } = model, { ends, patches } = front, n = ends.length, halves = new Map();
  /** The two halves of the crown a, parted as the cell's crown b is. */
  const parted = (a, b, turn) => {
    const key = [ends.indexOf(a), cell.ends.indexOf(b), turn].join();
    if (!halves.has(key)) {
      const { y, crown } = patches[a.q], ring = ringOf(st, geo, y, crown);
      halves.set(key, ring && partCrown(ring, geo.hex[y], turn > 0 ? b : { q: b.p, p: b.q, mid: b.mid.slice().reverse() }, as ? as.crowns[ends.indexOf(a)] : null));
    }
    return halves.get(key);
  };
  const fit = as || matchEnds(ends, cell.ends, (a, b, turn) => { const x = parted(a, b, turn); return x ? x.cost : Infinity; }, prefer);
  if (!fit) return null;
  const { at, turn } = fit, wrap = (i) => ((i % n) + n) % n;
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
  const tables = [], doors = patches.map(() => []), mouths = patches.map(() => []), turned = patches.map(() => 0);
  for (let q = 0; q < patches.length; q++) {
    const { y, shape, from } = patches[q], H = geo.hex[y];
    if (flat(q)) { tables.push(null); continue; }
    // counter-clockwise: an end's own line where it is a side, or the cut's, then the seam to the next
    const src = [], dst = [], even = [], cut = {};
    let two = null;
    for (let k = 0; k < shape.sides.length; k++) {
      const i = shape.sides[k], [a, b] = beyond(q, i), o = own(q, i), to = o < 0 ? null : cell.ends[at[o]];
      if (i === 'ring') {
        two = parted(ends[o], to, turn);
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
    const A = tableOf(src, two ? two.front : dst, even), B = two ? tableOf(src, two.back, even) : A;
    if (!A || !B) return null;
    if (two) { weighAlike(A, B, cut[0] === undefined ? 0 : 1); turned[q] = two.turned; }
    tables.push([A, B]);
    if (from) doors[q].push({ n: A.src[cut[from.j]], to: from.q });
    patches.forEach((g, r) => { if (g.from && g.from.q === q) doors[q].push({ n: A.src[cut[g.from.i]], to: r }); });
  }

  // ---- where each patch stands in the pattern, on the front and on the back
  /** The patch over the cut at the side i of the patch q, or −1. */
  const next = (q, i) => (patches[q].from && patches[q].from.j === i ? patches[q].from.q : patches.findIndex((g) => g.from && g.from.q === q && g.from.i === i));
  /** The twist of that cut in turns, less what the crowns on either side of it were turned by. */
  const twistAt = (q, i) => { const c = st.cuts[st.pants[patches[q].y][i].c], r = next(q, i); return (c.tw || 0) - (r < 0 ? 0 : (turned[q] + turned[r]) / c.len); };
  /** From where one patch stands to where the next does: `way` 1 on the front, −1 on the back, where the twist runs the other way. */
  const step = ({ y, from }, way) => glue(geo.hex[patches[from.q].y], from.i, geo.hex[y], from.j, way * twistAt(from.q, from.i));
  const F = [];
  patches.forEach((g, q) => F.push(g.from ? mul(F[g.from.q], step(g, 1)) : mul(mul(inv(st.view), geo.M[g.y]), turned[q] ? ringOf(st, geo, g.y, g.crown).by(turned[q]) : I3)));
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
  const B = patches.map(() => null), hinge = cell.words.find((w) => w.length);
  if (hinge) {
    // (the back is laid out from the seam the sheet is hinged along)
    const h = sideSeam(hinge[0]);
    if (!h) return null;
    B[h.q] = mul(F[h.q], h.over);
    for (let left = patches.length; left > 0; left--) patches.forEach((g, q) => {
      if (!g.from || !B[g.from.q] === !B[q]) return;
      if (B[q]) B[g.from.q] = mul(B[q], inv(step(g, -1))); else B[q] = mul(B[g.from.q], step(g, -1));
    });
  }
  // over a seam from the front one is on the back in another copy of it: the motion that takes the hinge's back there
  const overs = new Map(), over = (s) => {
    if (!overs.has(s)) { const o = sideSeam(s); overs.set(s, o && mul(mul(F[o.q], o.over), inv(B[o.q]))); }
    return overs.get(s);
  };
  const lifts = [];
  for (const word of cell.words) {
    let g = I3, back = 0;
    for (const s of word) { const o = over(s); if (!o) return null; g = mul(g, back ? inv(o) : o); back = 1 - back; }
    lifts.push({ back, at: (back ? B : F).map((M) => mul(g, M)) });
  }

  // ---- the twists: along each cut inside a collar on either side of it, each side's share as its collar is wide (all of it on this side, where
  // there is nothing on the other). A collar stays clear of everything else the patch has: half-way to another cut, short of a cone point and of a mirror.
  /** How wide the collar at the side i of the patch q may be; 0 on a patch with nothing in it. */
  const room = (q, i) => {
    if (flat(q)) return 0;
    const { y, shape } = patches[q], H = geo.hex[y], end = H.end[i], apart = (n) => Math.acosh(Math.max(1, Math.abs(mdot(end.n, n))));
    const others = shape === CROWN ? tables[q].flatMap((t) => t.dst.slice(2, -1)).map(apart)
      : H.end.flatMap((e, j) => (j === i || e.kind === 'cusp' ? [] : [e.kind === 'cuff' ? apart(e.n) / 2 : Math.asinh(Math.abs(mdot(e.P, end.n)))]));
    return Math.min(Math.asinh(1 / Math.sinh(end.len / 2)), ...others);
  };
  const collars = patches.map(({ y, shape }, q) => (flat(q) ? [] : shape.sides.flatMap((i) => {
    const end = i === 'ring' ? null : geo.hex[y].end[i], c = end && end.kind === 'cuff' ? st.pants[y][i].c : null;
    if (c === null || st.cuts[c].mir !== undefined || st.cuts[c].cross !== undefined || Math.abs(twistAt(q, i)) < 1e-12) return [];
    const width = room(q, i), over = geo.sides[c].find((x) => x.y !== y || x.i !== i), r = patches.findIndex((g) => g.y === over.y), there = room(r, over.i);
    return [{ K: end.K, Ki: inv(end.K), n: end.n, shift: (twistAt(q, i) * end.len * width) / (width + there), width }];
  })));
  const twisted = (q, p, back) => {
    for (const { K, Ki, n: line, shift, width } of collars[q]) {
      const r = Math.abs(Math.asinh(mdot(p, line))) / width;
      if (r < 1) return apply(K, apply(tx(shift * (1 - r * r * (3 - 2 * r)) * (back ? -1 : 1)), apply(Ki, p)));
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
  function place(U, piece, out = [0, 0, 0]) {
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
    applyInto(out, M[q], p || twisted(q, through(table, U, tmp), back));
    // (far out toward a cusp a place's length is a small difference of large numbers: z is told by the other two there)
    out[2] = Math.hypot(1, out[0], out[1]);
    return out;
  }
  const crowns = ends.map((e, i) => (e.kind === 'crown' ? parted(e, cell.ends[at[i]], turn).j : null));
  return { place, patchOf, patches, lines, lifts, turn, fit: { at, turn, crowns }, ends: ends.map((e, i) => ({ ...e, to: cell.ends[at[i]] })) };
}
