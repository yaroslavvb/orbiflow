// fluid-domain-slide.js — the piece of a hyperbolic surface that a slider has reshaped, laid over the piece of the shape that its ink is still on: which place of the one lies where on the other (slide-map.js), tile by tile, over all that
// the pictures of the new one show.

import { I3, ORIGIN, apply, inv, mdot, mul } from './hyp.js';
import { CUSP, outerParts, slideMap, tubeMap } from './slide-map.js';
import { standsAt } from './fluid-domain-frame.js';
import { WIN_DISC, WIN_UHP, fromWin, toWin } from './fluid-hyp-window.js';
import { locate } from './tile-locate.js';

const isTube = (d) => d.len !== undefined;
/** Are the two pieces one surface in two shapes, with a slider's way from the one to the other? (A Cut and a Join make pairs of pants of their own, tree.js.) */
export const isSlid = (a, b) => !!(a && b && a.kind === 'H' && b.kind === 'H' && (isTube(a) ? isTube(b) && a.len !== b.len && a.key.split('|')[1] === b.key.split('|')[1]
  : a.shape && b.shape && a.shape.st.pants === b.shape.st.pants && a.shape._cutsVer !== b.shape._cutsVer));

/** The place in the middle of the pane, which a slider leaves where it is (slider-hold.js), in the tile that it lies in: { y, p }, in the frame at that one's middle. null: it lies in none. */
export function middleOf({ st, geo }) {
  if (st.elementary) return null;
  const at = st._held?.at ?? ORIGIN, t = locate(geo, at);
  return t && { y: t.y, p: apply(geo.Ci[t.y], apply(inv(t.M), at)) };
}

/** Whether a tile comes near the piece `d`: (y, A), the hexagon y with its middle at A. */
function nearTo({ walls, domCenter: c, domHalf: h, shape }) {
  const far = 2 * Math.atanh(Math.min(0.98, Math.hypot(Math.abs(c[0]) + h[0], Math.abs(c[1]) + h[1]))), { hc } = shape;
  const most = hc.map(({ radius }) => Math.cosh(far + radius)), past = hc.map(({ radius }) => Math.sinh(radius + 0.02)), lines = walls.map(({ w }) => [w[0], w[1], w[2] - 1, 1 / Math.sqrt(2 * (w[2] - 1))]);
  return (y, A) => A[8] <= most[y] && lines.every(([a, b, z, k]) => (A[2] * a + A[5] * b - A[8] * z) * k <= past[y]);
}

/** What lies farther than this from a window's middle is as small in it as a texel or two, by the rim of the disc, and there is no end to it: that is not laid (fluid-slide-gl.js, layWindow). */
const RIM = 5.3;
/**
 * … and near a window of finer ink, a rectangle of one of three charts (fluid-hyp-window.js), with A in the window's own frame: by the disc that holds the hexagon, as that chart shows it. What lies beyond a hexagon's end, in a cusp or a funnel, is its tile's
 * too, and may fill the window with no hexagon in sight: by the corners of that part (outerParts), and as much more as a line between two of them is bent there.
 */
function nearWindow({ mode, center: [cx, cy], half: [hx, hy] }, { hexes }, { hc }) {
  const w = [0, 0], mid = fromWin(mode, cx, cy, [0, 0, 1]), most = hc.map(({ radius }) => Math.cosh(RIM + radius)), beside = hc.map(({ radius }) => Math.cosh(1.2 + radius)), beyond = hexes.map(outerParts), meets = (x0, x1, y0, y1) => x1 >= cx - hx && x0 <= cx + hx && y1 >= cy - hy && y0 <= cy + hy;
  const isPartNear = (corners, A) => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of corners) { const q = apply(A, p); toWin(mode, q[0], q[1], q[2], w); x0 = Math.min(x0, w[0]); x1 = Math.max(x1, w[0]); y0 = Math.min(y0, w[1]); y1 = Math.max(y1, w[1]); }
    // (on the half-plane a cusp may stand upright, as high as it is deep)
    const bent = (mode === WIN_DISC ? Math.max(x1 - x0, y1 - y0) : x1 - x0) / 2;
    return meets(x0 - bent, x1 + bent, y0 - bent, y1 + bent);
  };
  return (y, A) => {
    // (all that is round its middle, so that the walk from tile to tile comes by what the window lies in; and far off only what has the window's middle in such a part, however deep, or beside it)
    const cosh = mid[2] * A[8] - mid[0] * A[2] - mid[1] * A[5], isFar = cosh > most[y], holds = ({ sides }) => sides.every((n) => mdot(mid, apply(A, n)) > -3);
    if (cosh <= beside[y]) return true;
    if (isFar) return beyond[y].some((part) => holds(part) && isPartNear(part.corners, A));
    const r = hc[y].radius + 0.05, [u, v] = toWin(mode, A[2], A[5], A[8], w); let x = u, z = v, far = 0, up = 0;
    if (mode === WIN_DISC) { const t = Math.tanh(r / 2) ** 2, k = 1 / (1 - t * (u * u + v * v)); x *= (1 - t) * k; z *= (1 - t) * k; far = up = Math.sqrt(t) * (1 - u * u - v * v) * k; }
    else if (mode === WIN_UHP) { z = v * Math.cosh(r); far = up = v * Math.sinh(r); }
    else { const h = Math.asinh(Math.tan(v)), hi = Math.atan(Math.sinh(h + r)), lo = Math.atan(Math.sinh(h - r)); z = (hi + lo) / 2; up = (hi - lo) / 2; far = r / Math.cosh(Math.max(0, Math.abs(h) - r)); }
    return meets(x - far, x + far, z - up, z + up) || beyond[y].some((part) => isPartNear(part.corners, A));
  };
}

/**
 * How the piece `b` comes by what the piece `a` has, which was of the same surface in another shape: { from: a, map: slideMap, tiles: for each of `ways` (tc-inks.js, waysBetween) those over the piece b, { y, par, A, B }, how one stands in b's frame and its like
 * in a's; pa; one: a tile, with A in the frame of the picture, for whoever has the tiles over something else }. pa, pb: where the picture lies on either (picToDomMatrix). `mid`: middleOf.
 */
export function slideBetween(model, a, pa, b, pb, ways, mid = null) {
  const tube = isTube(b), y = tube ? 0 : b.domPants, map = tube ? tubeMap(b.len, a.len) : slideMap(b.shape, a.shape, mid);
  const at = (d) => (tube ? standsAt(model, d) : mul(standsAt(model, d), d.shape.C[y])), one = { y, par: 0, A: at(b), B: mul(pa.M, at(a)) }, A = mul(pa.M, one.A), isNear = tube ? null : nearTo(b);
  return { from: a, map, pa, one, shape: b.shape, tiles: ways.map(({ M }) => map.tiles({ ...one, A: mul(inv(M || I3), A) }, isNear)) };
}

/** The same over a window that lies on the picture, `win` (newHypWin): { map, tiles }, A in the window's frame and B in that of the piece before. */
export function slideInWindow({ map, one, shape }, win) {
  return { map, tiles: [map.tiles({ ...one, A: mul(win.Cinv, one.A) }, shape ? nearWindow(win, map, shape) : null)] };
}

// ---- one place, as the card has it for a pixel: for the checks

/** The tile of the s-th list that holds a place in the frame of the tiles' A, and the place in the frame of its middle: [t, p]. null: none does. */
export function tileAt({ map, tiles }, s = 0) {
  return (P) => {
    let best = null, off = -1e-6;
    for (const t of tiles[s]) {
      const h = map.hexes[t.y], p = apply(inv(t.A), P), on = h.ends.filter((e) => e.kind >= CUSP);
      // (a flat hexagon has nothing in it but the funnel beyond, and of that what lies between its two sides)
      if (h.isFlat && h.m) { if (on.length && mdot(p, h.lines[on[0].side]) < 1e-7 && h.lines.every((l, k) => k === on[0].side || mdot(p, l) > -1e-6)) return [t, p]; continue; }
      const least = Math.min(Infinity, ...h.lines.filter((_, k) => !on.some((e) => e.side === k)).map((l) => mdot(p, l)));
      if (least > off) { off = least; best = [t, p]; }
    }
    return best;
  };
}
/** Where such a place lies in the frame of the tiles' B. null: no tile holds it. */
export function byTiles(slide, s = 0) {
  const at = tileAt(slide, s);
  return (P) => { const it = at(P); return it && apply(it[0].B, slide.map.hexes[it[0].y].onto(it[0].par, it[1], [0, 0, 1])); };
}
