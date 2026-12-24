// journey.js — one line through the three states of a pattern (15 Nov 2026). Pure: no DOM; src/app.js wires it.
//
// The owner, 15 Nov 2026, on *632: "Normally, the folded part is just the surface, but here there is a bit of confusion
// about which part lies in the folding and which part lies in the tiling. Unify those two. Also, maybe the Unfold and
// Tile buttons should be in the same place so I can first unfold and then tile."
//
// Conway's sentence (The Symmetries of Things, ch. 8, p. 93): "Any repeating pattern can be folded into an orbifold on
// some surface." The page shows that as ONE journey with three stops, on one scrubber:
//
//        SURFACE  ——— unfold ———>  TILE  ——— tile ———>  PATTERN
//        (the orbifold: the tile       (the tile, flat,       (the copies of the tile
//         with its zippers zipped)      alone)                  that the group makes)
//        <——————————————————————————— fold ———————————————————————————
//
//   t    in [0, 1]: how far the tile's zippers are zipped (0 flat, 1 the surface)        — the fold modules' parameter
//   tile in [0, 1]: how far the copies of the tile have been made (0 the tile alone, 1 the pattern) — replicate.js's u
// Only one of them is under way at a time: a tile that is not flat makes no copies (t > 0 means tile = 0). So the two
// lie on one line, j in [0, 1] along the scrubber:
//        j = 0 the surface (t = 1)      j = a the tile (t = 0, tile = 0)      j = 1 the pattern (tile = 1)
// with a = 1/2: the tile sits in the middle of the track (each half plays at its own speed: segmentSeconds). A
// kaleidoscope's tile has no zipper (every edge is a mirror): it IS the surface, a = 0, and its whole fold is the
// pattern folding along its mirrors onto the tile — the same motion as the tiling, run backwards. That is what unifies
// the two.
//
//   journeyLayout(foldSeconds, tileSeconds, more) -> { a, fold, tile, seconds, out? }
//   journeyOf(lay, t, tile)                  -> j
//   stateOf(lay, j)                          -> { t, tile }
//   journeyStops(lay, foldStops, tileStops)  -> [{ t: j, label, main? }]   for timeline.js setStops
//   stopOf(lay, j)                           -> 'surface' | 'tile' | 'pattern' | null   the main stop j is at
//   nextTarget(lay, j)                       -> the next main stop from j toward the pattern

const clamp01 = (v) => { const x = Number(v); return x > 0 ? (x < 1 ? x : 1) : 0; };   // NaN -> 0

/** How near a stop counts as being at it (in j). */
export const AT_STOP = 1e-4;
/** Where the tile sits on the track when there is a fold: the middle. */
export const TILE_AT = 0.5;
/** The share of the tiling's way at which its copies are all out: on the rest of it the whole pattern comes to stand as the page has it. */
export const ALL_OUT = 0.8;
/** An inner stop nearer than this to a stop already kept is left out (in j): a magnet needs room. */
const STOP_GAP = 0.06;

/**
 * The scrubber's layout for a fold of foldSeconds (0 or less: nothing to zip, the tile is the surface) and a tiling of
 * tileSeconds: a = where the tile sits on the track (TILE_AT; 0 when there is no fold), and the seconds of each half.
 * more: so many seconds longer the pattern takes, once its copies are all out, to come to stand as the page has it (where
 * that is far to go). out: the share of the tiling's half at which they are, then.
 */
export function journeyLayout(foldSeconds, tileSeconds, more = 0) {
  const f = Number.isFinite(foldSeconds) && foldSeconds > 0 ? foldSeconds : 0;
  const k = Number.isFinite(tileSeconds) && tileSeconds > 0 ? tileSeconds : 1;
  const lay = { a: f > 0 ? TILE_AT : 0, fold: f, tile: k, seconds: f + k };
  return more > 0 ? { ...lay, tile: k + more, seconds: f + k + more, out: (ALL_OUT * k) / (k + more) } : lay;
}
/** One share as another, over a joint: as much of the way before `from` as of that before `to`, and so after it. */
const over = (x, from, to) => (x < from ? (x * to) / from : to + ((x - from) * (1 - to)) / (1 - from));

/** Where the state (t, tile) lies on the scrubber. (A tile that is not flat has no copies: t > 0 wins over tile.) */
export function journeyOf(lay, t, tile) {
  const x = clamp01(t), a = lay.a;
  if (x > 0) return a > 0 ? a * (1 - x) : 0;
  return a + (1 - a) * (lay.out ? over(clamp01(tile), ALL_OUT, lay.out) : clamp01(tile));
}

/** The state at j: on the fold's half t = 1 - j / a (tile = 0), on the tiling's half tile = (j - a) / (1 - a) (t = 0). */
export function stateOf(lay, j) {
  const x = clamp01(j), a = lay.a;
  if (a > 0 && x < a) return { t: clamp01(1 - x / a), tile: 0 };
  const u = a < 1 ? clamp01((x - a) / (1 - a)) : 1;
  return { t: 0, tile: lay.out ? over(u, lay.out, ALL_OUT) : u };
}

/** The main stop j is at, or null. A kaleidoscope's tile (a = 0) is at j = 0: 'tile' (it is the surface as well). */
export function stopOf(lay, j) {
  const x = clamp01(j), a = lay.a;
  // A closed disc fills its rim only at 1. A tap on Play just short of it should finish, not replay.
  if (x >= (lay.exactPattern ? 1 : 1 - AT_STOP)) return 'pattern';
  if (Math.abs(x - a) <= AT_STOP) return 'tile';
  if (a > 0 && x <= AT_STOP) return 'surface';
  return null;
}

/** The next main stop from j toward the pattern: the j to play to. At the pattern already: the pattern. */
export function nextTarget(lay, j) {
  const x = clamp01(j), a = lay.a;
  return x < a - AT_STOP ? a : 1;
}

/**
 * The stops of the scrubber: the three main ones ({ main: true }, labelled 'surface', 'tile', 'pattern'; a
 * kaleidoscope: 'tile = surface' and 'pattern'), the fold's own inner stops and the ends of the tiling's layers.
 * With a first leg (the page's figure becomes the surface that is cut), which has the share `lam` of the surface's
 * half, the fold's stops lie on the rest of it, and there is one more where the leg ends, named `shape`.
 */
export function journeyStops(lay, foldStops = [], tileStops = [], lam = 0, shape = '') {
  const a = lay.a, out = [];
  if (a > 0) out.push({ t: 0, label: 'surface', main: true });
  out.push({ t: a, label: a > 0 ? 'tile' : 'tile = surface', main: true });
  out.push({ t: 1, label: 'pattern', main: true });
  const add = (j, label) => { if (out.every((s) => Math.abs(s.t - j) >= STOP_GAP)) out.push({ t: j, label }); };
  if (a > 0 && lam < 1) {
    // (where the figure has become the surface that is cut: a place the thumb finds, named by the shape)
    if (lam > 0) add(a * lam, shape);
    for (const { t, label } of foldStops) if (t > 0 && t < 1) add(a * (lam + (1 - lam) * (1 - t)), label);
  }
  for (const { t, label } of tileStops) if (t > 0 && t < 1) add(a + (1 - a) * t, label);
  return out.sort((p, q) => p.t - q.t);
}

/**
 * Seconds a play from j0 to j1 takes inside ONE half of the track (both on the fold's side of the tile, or both on the
 * tiling's): the fold at its own speed; the tiling at its own speed toward the pattern, and `gather` times as fast
 * back toward the tile (folding gathers the copies quickly: the fold that follows is the show; a kaleidoscope, whose
 * gathering IS its fold, passes gather = 1 or little more).
 */
export function segmentSeconds(lay, j0, j1, gather = 1) {
  const a = lay.a, x0 = clamp01(j0), x1 = clamp01(j1);
  if (a > 0 && Math.max(x0, x1) <= a + 1e-12) return (lay.fold * Math.abs(x1 - x0)) / a;
  const d = Math.abs(x1 - x0) / (1 - a || 1);
  return x1 < x0 ? (lay.tile * d) / Math.max(1, gather) : lay.tile * d;
}
