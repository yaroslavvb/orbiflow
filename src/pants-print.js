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

import { apply, mul, inv, dist, mdot, unitPt } from './hyp.js';
import { geometry, TileSet, locate, inCollar } from './tree.js';
import { HORN, normalsOf, clipConvex, clipSegment, areaOf, partsOf, hypLineStrand, fillStrand, pantsColouring } from './hyp-pieces.js';
import { PANTS_CUTS, pantsCutState, pantsCutNames, hasTreePants, memoOf } from './pants-cuts.js';
import { hasPantsFlat, pantsOfFlat, pantsInfoFlat } from './pants-flat.js';
import { PANTS_PALETTE, PANTS_INK, CUT_RIB, CUT_WMAX, MIRROR_RIB, MIRROR_WMAX } from './pants-look.js';

export { PANTS_PALETTE, PANTS_INK };
export { HORN, clipConvex, clipSegment, areaOf };

// Clip a cuff segment to a convex polygon's outward normals, keeping segments that lie
// along (colinear with) a side intact instead of chopping them at a grazing-angle rounding error.
const CUFF_COLIN_TOL = 1e-6;
const CUFF_IN_TOL = 1e-10;
export function clipCuff(a, b, normals) {
  for (const n of normals) {
    const da = mdot(a, n), db = mdot(b, n);
    if (Math.abs(da) <= CUFF_COLIN_TOL * (1 + Math.abs(a[2])) && Math.abs(db) <= CUFF_COLIN_TOL * (1 + Math.abs(b[2]))) continue;
    const ina = da <= CUFF_IN_TOL * (1 + Math.abs(a[2])), inb = db <= CUFF_IN_TOL * (1 + Math.abs(b[2]));
    if (!ina && !inb) return null;
    if (ina === inb) continue;
    if (!(da * db < 0)) { if (ina) b = a; else a = b; continue; }
    const x = unitPt([a[0] * db - b[0] * da, a[1] * db - b[1] * da, a[2] * db - b[2] * da]);
    if (ina) b = x; else a = x;
  }
  return dist(a, b) > 1e-6 ? [a, b] : null;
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

/** A colour of the palette for every pair of pants of a state: no two that share a cut alike (hyp-pieces.js). */
export const pantsColours = (st, sides) => pantsColouring(st, sides, PANTS_PALETTE.length);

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
            const part = clipCuff(ma, mb, normals);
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
