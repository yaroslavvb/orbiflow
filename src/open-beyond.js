// open-beyond.js — what an opening surface has beyond the waist of an open funnel, where its print is a rule (skin-print.js). Pure: no DOM, no GL.
//
// The pattern holds nothing there: it has its ground, with a tint of the funnel's own colour (chain-gl-layers.js, drawFunnelTintLayer). The closed figure, and the tile that it opens into, have the
// funnel's bell there, in the plain colour of the side that is seen. So the one goes over into the other while the copies come, and is there before the last of them is. Until Thu 24 Dec 2026 the
// copies kept the bell's colour to their end; then the Quotient's stripes stood there, laid out beyond the waist, for as long as the whole sheet did, and the dark came with the last picture.
//
//   funnelInk(model)                the colour of its open funnels, the mean of them; null: it has none
//   beyondInk(side, ink, dark, made)   what lies there when the share `made` of the copies is made: `side`, the colour of the bell, to begin with

import { featuresOf } from './model.js';
import { parseHexRgb, smooth } from './gl-math.js';
import { themeOf } from './marks.js';

/** By this share of the copies' way the bells have gone over: a little before the pattern's own ground comes in behind the copies (printed-unfold.js, groundOf). */
const GONE = 0.75;
/** So much of the funnel's colour lies on the ground, by night and by day: the Pattern's own. */
const TINT = { night: 0.16, day: 0.1 };

export function funnelInk(model) {
  const inks = featuresOf(model).filter((x) => x.kind === 'funnel' || x.kind === 'halfFunnel').map((x) => parseHexRgb(x.color));
  return inks.length ? [0, 1, 2].map((i) => inks.reduce((s, c) => s + c[i], 0) / inks.length) : null;
}

export function beyondInk(side, ink, dark, made) {
  const ground = parseHexRgb(themeOf(dark).ground), tint = ink ? TINT[dark ? 'night' : 'day'] : 0, s = smooth(Math.min(1, made / GONE));
  return ground.map((g, i) => side[i] + s * (g + tint * ((ink ? ink[i] : 0) - g) - side[i]));
}
