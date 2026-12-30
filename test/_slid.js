// _slid.js — a slider's map between two pieces of the fluid (src/fluid-domain-slide.js, slideBetween), worked out for one place: what the card does for a pixel.
import { apply, inv, mdot } from '../src/hyp.js';
import { CUSP } from '../src/slide-map.js';

/** Where a place in the frame of the tiles' A lies in that of their B, by the tile of the s-th list that holds it. null: none does. */
export function byTiles({ map, tiles }, s = 0) {
  return (P) => {
    let best = null, off = -1e-6;
    for (const t of tiles[s]) {
      const h = map.hexes[t.y], p = apply(inv(t.A), P), on = h.ends.filter((e) => e.kind >= CUSP);
      // (a flat hexagon has nothing in it but the funnel beyond)
      if (h.isFlat && h.m) { if (on.length && mdot(p, h.lines[on[0].side]) < 1e-7) return apply(t.B, h.onto(t.par, p, [0, 0, 1])); continue; }
      const least = Math.min(Infinity, ...h.lines.filter((_, k) => !on.some((e) => e.side === k)).map((l) => mdot(p, l)));
      if (least > off) { off = least; best = [t, p]; }
    }
    return best && apply(best[0].B, map.hexes[best[0].y].onto(best[0].par, best[1], [0, 0, 1]));
  };
}
