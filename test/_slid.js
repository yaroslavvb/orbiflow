// _slid.js — a slider's map between two pieces of the fluid (src/fluid-domain-slide.js, slideBetween), worked out for one place: what the card does for a pixel.
import { I3, apply, inv, mdot } from '../src/hyp.js';
import { CUSP, MOST_SIDES, NO_END } from '../src/slide-map.js';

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

const columns = (M) => [0, 1, 2].map((c) => [M[c], M[3 + c], M[6 + c]]), full = (l, n, z) => Array.from({ length: n }, (_, i) => l[i] || z);
/** What a slider's program (src/fluid-slide-shaders.js) is told of a hexagon (hexOf), and of a tile of its kind, for the stand-in card (_glsl-card.js). */
export const hexagonTold = (h) => ({
  uSides: h.m, uRigid: h.isRigid ? 1 : 0, uLine: full(h.lines.map((l, k) => [...l, h.sines[k]]), MOST_SIDES, [0, 0, 0, 0]), uCorner: full(h.corners.map((c, k) => [...c, h.sides[k].ratio]), MOST_SIDES, [0, 0, 0, 0]), uSide: full(h.sides.map((s) => [s.ch, s.sh, s.whole]), MOST_SIDES, [0, 0, 0]),
  uEnd: full(h.ends.map((e) => [e.kind, e.side, e.by, e.wide]), 3, [NO_END, -1, 0, 0]), uEndTo: full(h.ends.map((e) => columns(e.K)), 3, columns(I3)), uEndFrom: full(h.ends.map((e) => columns(e.Ki)), 3, columns(I3)),
});
export const tileTold = ({ A, B, par }) => ({ vHome: columns(inv(A)), vStood: columns(B), vWay: par ? -1 : 1 });
