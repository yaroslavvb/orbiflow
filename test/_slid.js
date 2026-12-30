// _slid.js — a slider's map between two pieces of the fluid (src/fluid-domain-slide.js, slideBetween), worked out for one place: what the card does for a pixel.
import { I3, inv } from '../src/hyp.js';
import { MOST_SIDES, NO_END } from '../src/slide-map.js';
export { byTiles, tileAt } from '../src/fluid-domain-slide.js';

const columns = (M) => [0, 1, 2].map((c) => [M[c], M[3 + c], M[6 + c]]), full = (l, n, z) => Array.from({ length: n }, (_, i) => l[i] || z);
/** What a slider's program (src/fluid-slide-shaders.js) is told of a hexagon (hexOf), and of a tile of its kind, for the stand-in card (_glsl-card.js). */
export const hexagonTold = (h) => ({
  uSides: h.m, uRigid: h.isRigid ? 1 : 0, uLine: full(h.lines.map((l, k) => [...l, h.sines[k]]), MOST_SIDES, [0, 0, 0, 0]), uCorner: full(h.corners.map((c, k) => [...c, h.sides[k].ratio]), MOST_SIDES, [0, 0, 0, 0]), uSide: full(h.sides.map((s) => [s.ch, s.sh, s.whole]), MOST_SIDES, [0, 0, 0]),
  uEnd: full(h.ends.map((e) => [e.kind, e.side, e.by, e.wide]), 3, [NO_END, -1, 0, 0]), uEndTo: full(h.ends.map((e) => columns(e.K)), 3, columns(I3)), uEndFrom: full(h.ends.map((e) => columns(e.Ki)), 3, columns(I3)),
});
export const tileTold = ({ A, B, par }) => ({ vHome: columns(inv(A)), vStood: columns(B), vWay: par ? -1 : 1 });
