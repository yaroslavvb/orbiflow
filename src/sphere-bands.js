// sphere-bands.js — how wide the bands of a ball's prints are, for each of its painters: the card's (sphere-gl.js), the globe's
// on the canvas (disc-paint-sphere.js) and the flat charts' there (sphere-draw.js).
//
// A band is so many px wide on the globe as that stands at zoom 1. So it is an angle of the ball, and whatever shows the ball, a
// chart or a zoom, has the band as wide as the ball has it there. Until Sun 27 Dec 2026 the canvas had laws of its own: in the
// flat charts half a band of up to 13 px, where the card has a whole one of 11, and on a zoomed globe a weave that did not grow.
// A print pressed before the card's programs were there stood for a moment with bands two to eight times as wide, and jumped.
// Pure: no DOM, no WebGL.

/** The radius, px, of the globe that the widths are told on, of one that has RpxBase at zoom 1: by steps of 24, so that a window a little wider has no face of the card's cube painted anew. */
export const bandRadius = (RpxBase) => Math.max(80, Math.round(RpxBase / 24) * 24);
/** So many px across, as half an angle of that globe. */
export const halfAngle = (px, R) => Math.max(0.0012, (0.5 * px) / R);

/**
 * The coats of a strand that is no fill, each as half its angle: its dark `edge`, its `body`, and the `glow` round it where its feature is
 * chosen. A strand of one coat has 0 for the others. ribbon: half the width of a strand that names none.
 */
export function strandCoats(poly, ribbon, R) {
  const wmax = poly.wmax || 11, w = Math.max(0.9, Math.min(wmax, (poly.rib || ribbon) * 2 * R)), at = (px) => halfAngle(px, R);
  if (poly.look === 'edge') return { edge: at(w), body: 0, glow: 0 };
  if (poly.look === 'plain') return { edge: 0, body: at(w), glow: at(w + 4) };
  const mail = Math.max(1, w);
  return { edge: at(mail + Math.max(1.1, mail * 0.34)), body: at(mail), glow: at(w + Math.max(4, w * 0.9)) };
}

/** The bands of a weave by the bodies that they are painted as, the lowest first: each by itself, and as the closed shape has them all of one strand together (weave-strands.js). */
export function bodiesOf(bands) {
  const out = [];
  for (const b of bands) { const last = out.at(-1); if (last && b.strand !== undefined && last[0].strand === b.strand) last.push(b); else out.push([b]); }
  return out;
}
const wovenW = (b, R) => Math.max(2.0, Math.min(13, (b.half || 0.03) * 2.35 * R));
/** The same of a band of the weave; `woven`: in the Kagome's, where each clears the ground round itself, its `halo`. */
export function weaveCoats(b, woven, R) {
  const w = woven ? wovenW(b, R) : Math.max(1.6, Math.min(11, (b.half || 0.03) * 2 * R)), edge = w + (woven ? Math.max(1.4, w * 0.36) : Math.max(1.2, w * 0.34));
  return { halo: woven ? halfAngle(edge + Math.max(2.2, w * 0.65), R) : 0, edge: halfAngle(edge, R), body: halfAngle(w, R) };
}
/** How far each way along the band on top (radians) a crossing of the Kagome's is painted again there: past the bands under it and their gaps. */
export const patchReach = (bands, near, bUnder, sinCross, R) => (near
  ? Math.min(0.32, Math.max(0.075, (Math.max(...near.map((bi) => wovenW(bands[bi], R))) * 1.6 + 6) / R))
  : Math.min(0.34, Math.max(0.065, ((wovenW(bUnder, R) * 1.55 + 6) / sinCross) / R)));
/** The dark edge of such a piece, and its body, go a little farther than the ground that it clears. */
export const PATCH_EDGE = 1.04, PATCH_BODY = 1.08;
