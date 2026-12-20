// pants-print.js — the "Pants" layer: every pair of pants in a colour of its own, its cuts drawn as bold lines.
//
// His ask of Sat 19 Dec 2026: "Add the pairs of pants view from Klein's surface, and also add extra control (similar
// to how jets have a control) to let me choose between different pairs of pants". The view is the encyclopedia's
// figure of Klein's surface cut along six of its shortest curves: four pairs of pants, each in its own colour.
//
// A pair of pants is two hexagons, a front and a back (pants.js), and each is a tile of the pattern. The front has
// the pants' colour and the back a darker tone of it: a pair of pants reads as one thing, and the picture keeps the
// surface's own symmetry (one tone would be kept by the turn that swaps a pair of pants' front and back, which is no
// symmetry of the surface: his rule of Tue 17 Nov 2026, after Chaim Goodman-Strauss, that a pattern has exactly its
// signature's symmetry). Where the back IS the front's image in a mirror of the surface, two tones would break that
// mirror instead, so there is one: on a surface that is a mirror's polygon, or a crown's, and in a crown's collar
// (tree.js: mirrorDouble, inCollar). On a mirror's polygon (∗2223, ∗3333: every feature a corner) the polygon's sides
// are then drawn as thin lines: they are the seams of its pairs of pants, and one tone on both sides shows none.
//
// The flat surfaces that a cut parts in two (2222, ∗2222, 2∗22) have no tree of pairs of pants: their layer is made
// in pants-flat.js, and pantsOf and pantsInfo hand a flat model on to it.
//
// The cut shown is the surface's own, or a ready-made one (pants-cuts.js). A ready-made cut is another tiling of
// the same pattern, so it is not walked a second time: every tile of it is cut along the surface's own tiles, and
// each piece is laid in the tile that holds it. The painters then instance the pieces tile by tile as they do the
// Quotient layer's, with the shutter and in every chart, and a slide of the picture makes nothing again.
//
//   pantsOf(model, cut)   -> the layer's strands: an array of 2 P entries (P the surface's own pairs of pants), the
//                            entry y for the front tiles of pants y and P + y for its back tiles, with .byTile and
//                            .byPar = P (disc.js lays an entry in the tiles of its own kind); [] where there are
//                            no pairs of pants
//   pantsInfo(model, cut) -> { cut, cuts, pants, pieces } for the page's state and the checks

import { apply, mul, inv, mdot, mcross, unitPt, unitLn, dist, triArea } from './hyp.js';
import { geometry, TileSet, locate, inCollar } from './tree.js';
import { sampleHypSeg, hypLineStrand } from './subtiling.js';
import { PANTS_CUTS, pantsCutState, pantsCutNames, hasTreePants, memoOf } from './pants-cuts.js';
import { hasPantsFlat, pantsOfFlat, pantsInfoFlat } from './pants-flat.js';
import { PANTS_PALETTE, PANTS_INK, CUT_RIB, CUT_WMAX, MIRROR_RIB, MIRROR_WMAX } from './pants-look.js';

export { PANTS_PALETTE, PANTS_INK };
/**
 * How far beyond its horocycle of length 1 a cusp's horn is filled. There the horn is a thousandth of a unit wide.
 * Deeper, a tile's own coordinates grow like e^depth, and the painters' tests of a piece (which way round it runs,
 * whether its middle sees all of it) are products of three such numbers: at 10 they no longer tell. The half plane
 * can stand 12 deep in a cusp (model.js, CUSP_DEPTH_MAX_UHP): below this depth the layer shows the ground there.
 */
export const HORN = 7;
const TOL = 1e-10;

// ---- convex pieces of the hyperbolic plane, as lists of points of the hyperboloid, counter-clockwise

/** The outward normals of a convex polygon's sides (side k from point k to the next). */
function normalsOf(verts) {
  const n = verts.length, out = new Array(n);
  for (let k = 0; k < n; k++) {
    let ln = unitLn(mcross(verts[k], verts[(k + 1) % n])), far = 0;
    // (outward: every other corner lies on its inner side; the one farthest from the line says which side that is)
    for (let j = 0; j < n; j++) { if (j === k || j === (k + 1) % n) continue; const d = mdot(verts[j], ln) / (1 + verts[j][2]); if (Math.abs(d) > Math.abs(far)) far = d; }
    if (far > 0) ln = [-ln[0], -ln[1], -ln[2]];
    out[k] = ln;
  }
  return out;
}
const within = (x, n) => mdot(x, n) <= TOL * (1 + Math.abs(x[2]));
/** Where the side from a (inside) to b (outside), or the other way, crosses the line n. */
function crossing(a, b, da, db) { return unitPt([a[0] * db - b[0] * da, a[1] * db - b[1] * da, a[2] * db - b[2] * da]); }

/** What of the convex polygon `poly` lies on the inner side of every line of `normals`: a convex polygon, or []. */
export function clipConvex(poly, normals) {
  let cur = poly;
  for (const n of normals) {
    if (cur.length < 3) return [];
    const out = [];
    for (let i = 0; i < cur.length; i++) {
      const a = cur[i], b = cur[(i + 1) % cur.length], da = mdot(a, n), db = mdot(b, n), ina = within(a, n), inb = within(b, n);
      if (ina) out.push(a);
      if (ina !== inb && da * db < 0) out.push(crossing(a, b, da, db));
    }
    cur = out;
  }
  const kept = [];
  for (const p of cur) if (!kept.length || dist(kept[kept.length - 1], p) > MERGE) kept.push(p);
  while (kept.length > 1 && dist(kept[0], kept[kept.length - 1]) <= MERGE) kept.pop();
  return kept.length >= 3 ? kept : [];
}
/** What of the stretch from a to b lies on the inner side of every line: [a, b], or null. */
export function clipSegment(a, b, normals) {
  for (const n of normals) {
    const da = mdot(a, n), db = mdot(b, n), ina = within(a, n), inb = within(b, n);
    if (!ina && !inb) return null;
    if (ina === inb) continue;
    if (!(da * db < 0)) { if (ina) b = a; else a = b; continue; }
    const x = crossing(a, b, da, db);
    if (ina) b = x; else a = x;
  }
  return dist(a, b) > 1e-6 ? [a, b] : null;
}
/** The area of a convex polygon. */
export function areaOf(poly) {
  let s = 0;
  for (let i = 1; i + 1 < poly.length; i++) s += triArea(poly[0], poly[i], poly[i + 1]);
  return Math.abs(s);
}

/**
 * A hexagon as convex pieces, in its standard position: its polygon (cut off at a cusp's chord, pants.js), and for
 * every cusp the horn beyond that chord, between the two seams that run to the cusp, HORN deep. (A pair of pants
 * squeezed onto a segment has no area: no piece.) And its cuffs, each the stretch [from, to].
 */
function partsOf(H) {
  const regions = [], cuffs = [], seams = [], n = H.verts.length;
  if (!H.flat && n >= 3) regions.push(H.verts);
  for (let i = 0; i < 3; i++) {
    const e = H.end[i];
    if (e.kind !== 'cusp' || H.flat) continue;
    const k = Math.exp(-HORN), sh = Math.sinh(HORN), deep = (p) => [k * p[0] + sh * e.X[0], k * p[1] + sh * e.X[1], k * p[2] + sh * e.X[2]];
    regions.push([e.ta, deep(e.a), deep(e.b), e.tb]);
    seams.push([e.ta, deep(e.a)], [e.tb, deep(e.b)]);
  }
  for (const s of H.sides) {
    if (s.cuff !== undefined) cuffs.push([H.verts[s.from], H.verts[(s.from + 1) % n]]);
    else if (s.seam !== undefined) seams.push([H.verts[s.from], H.verts[(s.from + 1) % n]]);
  }
  return { regions, cuffs, seams };
}

// ---- strands (the painters' own: subtiling.js)

/** Corners nearer each other than this are one corner: a side that short would need its own fine points, and shows as nothing. */
const MERGE = 1e-4;
/**
 * A filled convex piece. The painters lay a smooth curve through a strand's points (smooth.js: Catmull-Rom, every
 * step taken as equally long), so a side's points are not laid evenly: towards each corner they close in by a
 * quarter at a time, down to a 64th of the step of the shorter of the two sides that meet there. Then a corner stays
 * a corner (the curve cuts it by less than a thousandth of a step), and no stretch is more than four times its
 * neighbour: the curve never runs past a point and back. Where it did (one more point 0.02 from each corner, between
 * steps of 0.4: first try, Sat 19 Dec 2026) the mesh maker no longer saw the whole piece from its middle, cut it by
 * its corners instead, and took the cut of another piece with as many points: sides came out as straight chords.
 */
function fillStrand(verts, color) {
  const n = verts.length;
  if (n < 3 || !(areaOf(verts) > 1e-7)) return null;
  const len = new Array(n), step = new Array(n), segs = new Array(n);
  for (let i = 0; i < n; i++) { len[i] = dist(verts[i], verts[(i + 1) % n]); segs[i] = Math.max(2, Math.min(24, Math.ceil(len[i] / 0.45))); step[i] = len[i] / segs[i]; }
  const pts = [], LOG4 = Math.log(4);
  let maxZ = 1, top = 0;
  for (let i = 0; i < n; i++) {
    const p = verts[i], q = verts[(i + 1) % n], d = len[i], s = step[i], sh = Math.sinh(d);
    pts.push(p);
    if (!(d > 0) || !(sh > 0) || !Number.isFinite(sh)) continue;
    const at = (u) => { const w0 = Math.sinh((1 - u) * d) / sh, w1 = Math.sinh(u * d) / sh; return [w0 * p[0] + w1 * q[0], w0 * p[1] + w1 * q[1], w0 * p[2] + w1 * q[2]]; };
    // (how many quarterings bring this side's step down to the corner's: three at least, ten at most)
    const fine = (other) => Math.max(3, Math.min(10, Math.ceil(Math.log((64 * s) / Math.min(s, other)) / LOG4 - 1e-9)));
    const k0 = fine(step[(i + n - 1) % n]), k1 = fine(step[(i + 1) % n]);
    for (let k = k0; k >= 1; k--) pts.push(at(s / 4 ** k / d));
    for (let j = 1; j < segs[i]; j++) pts.push(at(j / segs[i]));
    for (let k = 1; k <= k1; k++) pts.push(at(1 - s / 4 ** k / d));
    if (s > top) top = s;
  }
  if (pts.length < 3) return null;
  for (const p of pts) if (p[2] > maxZ) maxZ = p[2];
  return Object.assign(pts, { open: false, look: 'fill', color, flipColor: color, reach: Math.acosh(Math.max(1, maxZ)), h: top });
}
/**
 * Has a pair of pants of this state a tone for its back? Not where its back tile is its front tile seen in one of the
 * surface's own mirrors: a pattern in two tones there has lost that mirror ("∗pqr's show two colors, and break the
 * symmetry, to be pqr!", Chaim Goodman-Strauss, Tue 17 Nov 2026).
 */
const toned = (st, y) => !st.mirrorDouble && !inCollar(st.pants[y]);

/** A cut's stretch, as a bold line. */
function cutStrand(a, b) {
  const d = dist(a, b);
  if (!(d > 1e-6)) return null;
  const s = hypLineStrand(a, b, { look: 'plain', rib: CUT_RIB, wmax: CUT_WMAX, color: PANTS_INK, segs: Math.max(2, Math.min(16, Math.ceil(d / 0.4))) });
  if (s) s.flipColor = PANTS_INK;
  return s;
}
/**
 * A mirror's stretch, as a thin line. On a surface that is a mirror's polygon the seams of its pairs of pants are the
 * polygon's sides: a pair of pants meets its own image there, in the one tone they share (toned), and only a line
 * shows where it ends. (Seen first on the flat ∗2222, which without it was plain stripes: his note of Sat 19 Dec
 * 2026, "why don't I have this view showing up for *2222?")
 */
function mirrorStrand(a, b) {
  const d = dist(a, b);
  if (!(d > 1e-6)) return null;
  const s = hypLineStrand(a, b, { look: 'edge', rib: MIRROR_RIB, wmax: MIRROR_WMAX, color: PANTS_INK, segs: Math.max(2, Math.min(16, Math.ceil(d / 0.4))) });
  if (s) s.flipColor = PANTS_INK;
  return s;
}
const entryOf = (strands) => {
  let reach = 0;
  for (const s of strands) if (s.reach > reach) reach = s.reach;
  return Object.assign(strands, { strands: true, reach });
};

/**
 * A colour for every pair of pants of a state: of the palette's colours that no pair of pants across one of its cuts
 * has, the one given least so far. So each has a colour of its own while the palette lasts (Klein's four), and where
 * there are more, two that share a cut still differ.
 */
export function pantsColours(st, sides) {
  const P = st.pants.length, N = PANTS_PALETTE.length, near = st.pants.map(() => new Set()), col = new Array(P).fill(-1), given = new Array(N).fill(0);
  for (const c of Object.keys(sides)) { const s = sides[c]; if (s && s[0] && s[1] && s[0].y !== s[1].y) { near[s[0].y].add(s[1].y); near[s[1].y].add(s[0].y); } }
  for (let y = 0; y < P; y++) {
    const used = new Set([...near[y]].map((z) => col[z]));
    let best = -1;
    for (let k = 0; k < N; k++) if (!used.has(k) && (best < 0 || given[k] < given[best])) best = k;
    col[y] = best < 0 ? y % N : best;
    given[col[y]] += 1;
  }
  return col;
}

/** The surface's own cut: each tile is its hexagon, whole. */
function ownEntries(geo) {
  const st = geo.st, P = st.pants.length, col = pantsColours(st, geo.sides), out = new Array(2 * P);
  let pieces = 0;
  for (let y = 0; y < P; y++) {
    const H = geo.hex[y], Ci = geo.Ci[y], { regions, cuffs, seams } = partsOf(H);
    // (a mirror's polygon: its sides, thin, under the cuts. There every seam lies on a mirror (pattern.js, allMirSeams);
    // round a cone point in a crown the seams between the cone point and its image do not, and nothing is drawn.
    // Both the tile and its image bring each side, so the one painted last has the whole line over its own colour.)
    const mirrors = st.mirrorDouble === 'poly' ? seams.map(([a, b]) => mirrorStrand(apply(Ci, a), apply(Ci, b))).filter(Boolean) : [];
    const lines = cuffs.map(([a, b]) => cutStrand(apply(Ci, a), apply(Ci, b))).filter(Boolean);
    for (const par of [0, 1]) {
      const fills = regions.map((r) => fillStrand(r.map((v) => apply(Ci, v)), PANTS_PALETTE[col[y]][toned(st, y) ? par : 0])).filter(Boolean);
      pieces += fills.length;
      out[y + par * P] = entryOf([...fills, ...mirrors, ...lines]);
    }
  }
  return { out, pieces, pants: P };
}

/**
 * A ready-made cut, laid in the surface's own tiles. geo: the surface's own geometry; stA: the cut's state, standing
 * on the same picture. Every kind of own tile is visited once, from the pair of pants the picture stands on outward,
 * each in its own coordinates (a tile far down the tree is never looked at from the picture's centre), and a tile of
 * the cut found beside the last own tile is carried along as the place to start looking from.
 */
function cutEntries(geo, stA) {
  const st = geo.st, P = st.pants.length, geoA = geometry(stA), col = pantsColours(stA, geoA.sides);
  const out = new Array(2 * P), partsA = geoA.hex.map(partsOf), done = new Array(2 * P).fill(false);
  let pieces = 0;
  // the first own tile: the front hexagon of the pants the picture stands on, and the cut's tile at its middle
  const root = st.root, at0 = locate(geoA, apply(geo.M[root], geo.hex[root].centre), null, 20000);
  if (!at0) return null;
  const todo = [{ y: root, par: 0, seed: { y: at0.y, par: at0.par, M: mul(inv(geo.M[root]), at0.M) } }];
  done[root] = true;
  for (let q = 0; q < todo.length; q++) {
    const { y, par, seed } = todo[q], H = geo.hex[y], Ci = geo.Ci[y], own = partsOf(H);
    const clips = own.regions.map((r) => normalsOf(r)), strands = [], lines = [], drawn = new Set();
    // (in this tile's coordinates the tile stands as its hexagon does: the cut's tile that holds its middle, then
    // every tile of the cut that shares some of it, neighbour by neighbour)
    const first = own.regions.length ? locate(geoA, H.centre, seed, 20000) : null;
    if (first) {
      const seen = new TileSet(), walk = [first];
      seen.add(first.y, first.par, apply(first.M, geoA.hex[first.y].centre));
      for (let w = 0; w < walk.length && walk.length < 4000; w++) {
        const t = walk[w], pa = partsA[t.y];
        let shares = false;
        for (const sub of pa.regions) {
          const moved = sub.map((v) => apply(t.M, v));
          for (const normals of clips) {
            const piece = clipConvex(moved, normals), fill = piece.length ? fillStrand(piece.map((v) => apply(Ci, v)), PANTS_PALETTE[col[t.y]][toned(stA, t.y) ? t.par : 0]) : null;
            if (fill) { strands.push(fill); shares = true; }
          }
        }
        // (a pair of pants squeezed onto a segment has no area, and the walk still goes THROUGH it: beyond the cut
        // round two cone points of order 2 lies the same pair of pants again, turned about the segment. It shares
        // some of this tile where its segment, which is its cuff, runs through the tile. Without it 22222 cut
        // `cross` lost three tenths of a tile: found by the sum of the pieces, Sat 19 Dec 2026.)
        const squeezed = geoA.hex[t.y].flat;
        if (!shares && !squeezed && w > 0) continue;
        for (const [a, b] of pa.cuffs) {
          const ma = apply(t.M, a), mb = apply(t.M, b);
          for (const normals of clips) {
            const part = clipSegment(ma, mb, normals);
            if (!part) continue;
            if (squeezed) shares = true;
            // (a cut runs between two tiles of the cut: each brings the stretch, and it is drawn once)
            const [u, v] = part[0][0] + part[0][1] < part[1][0] + part[1][1] ? part : [part[1], part[0]];
            const key = [u[0], u[1], v[0], v[1]].map((z) => Math.round(z * 1e6)).join(':');
            if (drawn.has(key)) continue;
            drawn.add(key);
            const ln = cutStrand(apply(Ci, part[0]), apply(Ci, part[1]));
            if (ln) lines.push(ln);
          }
        }
        if (!shares && w > 0) continue;
        for (const r of geoA.nb[t.y][t.par]) {
          const M = mul(t.M, r.M);
          if (seen.add(r.y, r.par, apply(M, geoA.hex[r.y].centre))) walk.push({ y: r.y, par: r.par, M });
        }
      }
    }
    pieces += strands.length;
    out[y + par * P] = entryOf([...strands, ...lines]);
    // the own tiles next to this one, of kinds not yet seen: the cut's tile found here, in their coordinates
    const from = first || seed;
    for (const r of geo.nb[y][par]) {
      const k = r.y + r.par * P;
      if (done[k] || r.via.mirror !== undefined) continue;
      done[k] = true;
      todo.push({ y: r.y, par: r.par, seed: { y: from.y, par: from.par, M: mul(inv(r.M), from.M) } });
    }
  }
  for (let k = 0; k < 2 * P; k++) if (!out[k]) out[k] = entryOf([]);
  return { out, pieces, pants: stA.pants.length };
}

/**
 * What the layer is made of for a model and a cut, kept with the model's shape (pants-cuts.js keeps the cuts there):
 * the pieces are laid in the tiles' own coordinates, so a slide of the picture leaves them as they are.
 */
function built(model, cut) {
  const memo = memoOf(model), layers = memo.layers || (memo.layers = new Map()), name = PANTS_CUTS.includes(cut) ? cut : 'own';
  if (layers.has(name)) return layers.get(name);
  // (the one cut that is asked for is made, and no other: a slider of the surface's shape asks at every step)
  let made = null;
  if (name !== 'own') { const stA = pantsCutState(model, name); try { made = stA ? cutEntries(model.geo, stA) : null; } catch { made = null; } }
  const got = made ? { ...made, cut: name } : { ...(layers.has('own') ? layers.get('own') : ownEntries(model.geo)), cut: 'own' };
  layers.set(name, got);
  return got;
}

/**
 * The Pants layer's strands for a model: `cut` names one of its ready-made cuts (pants-cuts.js), and anything else,
 * or a cut the surface has not got, shows the surface's own.
 */
export function pantsOf(model, cut = 'own') {
  // (a flat surface's pieces are laid feature by feature, as the flat painters take every print: pants-flat.js)
  if (hasPantsFlat(model)) return pantsOfFlat(model, cut);
  if (!hasTreePants(model)) return [];
  const made = built(model, cut), out = made.out;
  out.byTile = true;
  out.byPar = model.st.pants.length;
  out.cut = made.cut;
  return out;
}

/** What the layer shows, in numbers: the cut by its name, the cuts the surface has, how many pairs of pants and how many filled pieces. */
export function pantsInfo(model, cut = 'own') {
  if (hasPantsFlat(model)) return pantsInfoFlat(model, cut);
  if (!hasTreePants(model)) return null;
  const made = built(model, cut);
  return { cut: made.cut, cuts: pantsCutNames(model).slice(), pants: made.pants, pieces: made.pieces };
}
