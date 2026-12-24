// fluid-hyp-source.js — The one sharp picture that a moving frame of the hyperbolic plane is averaged from
// (fluid-display-hyp-shut.js), in numbers alone: how much of the frame's light it cannot give.

import { unproject, projectInto } from './chart.js';
import { exposureShare } from './exposure.js';
import { psuToSO21Mat } from './fidelity-math.js';
import { genExp } from './vendor/motion/motion-60hz.js';

// Every moment of the exposure is read from that picture, at the place where the moment's own place stands in it. The
// picture of a disc shows all of the plane, but what comes from the middle stands in it near the rim, a few pixels wide;
// and where the plane goes on past the window it is not in the picture at all. Light taken from there is not the
// moment's: it is a smear of the rim's, too bright, or the pixel's own place once more.
//
// His note of Wed 23 Dec 2026, 23:08, of the Jets of ∞∞∞ under a fast scroll, 350 to 660 px a picture: "the black areas
// end up being filled with some traces of liquid". The page had counted nothing in the sixteen episodes of those two
// minutes: it asked whether the exposure had gaps, and it had none.

/** How many times smaller than in the window a place may stand in the sharp picture and still give its own light. */
export const PRESSED = 3.5;
// (the light is reckoned on SIDE x SIDE places of the window, at MOMENTS moments of the exposure)
const SIDE = 8, MOMENTS = 8;
const places = { n: 0, p: new Float64Array(3 * SIDE * SIDE), scale: new Float64Array(SIDE * SIDE), key: new Float64Array(9) };
const keyNow = new Float64Array(9), at = [0, 0, 0], moved = [0, 0, 0];

/** The places of the window that show the plane, and how large each stands there. They stay while the chart does. */
function layPlaces(G, W, H) {
  const k = keyNow, { key, p, scale } = places;
  k[0] = G.chartId; k[1] = W; k[2] = H; k[3] = G.cx; k[4] = G.cy; k[5] = G.Rpx; k[6] = G.S; k[7] = G.uhpAngle; k[8] = G.ra || 0;
  let same = places.n > 0;
  for (let i = 0; i < k.length; i++) { if (k[i] !== key[i]) same = false; key[i] = k[i]; }
  if (same) return;
  places.n = 0;
  for (let j = 0; j < SIDE; j++) {
    for (let i = 0; i < SIDE; i++) {
      const u = unproject(G, (i + 0.5) / SIDE * W, (j + 0.5) / SIDE * H);
      if (!u) continue;
      const n = places.n++;
      p[3 * n] = u.p[0]; p[3 * n + 1] = u.p[1]; p[3 * n + 2] = u.p[2];
      scale[n] = projectInto(G, u.p, at)[2];
    }
  }
}

/**
 * The part of a frame's light, 0 to 1, that its sharp picture cannot give. The window, W by H, shows the chart G; the
 * exposure lies along the flow X, `reach` steps long with a soft end of `soft` steps (exposure.js); the sharp picture is
 * the one that stood there `back` steps ago.
 */
export function strayLight(G, W, H, X, reach, soft, back = 0) {
  layPlaces(G, W, H);
  const { n, p, scale } = places;
  let stray = 0, upTo = 0;
  for (let j = 0; j < MOMENTS; j++) {
    const S = psuToSO21Mat(genExp(X, (j + 0.5) / MOMENTS * reach - back));
    const before = upTo;
    upTo = exposureShare((j + 1) / MOMENTS * reach, soft);
    let lost = 0;
    for (let i = 0; i < n; i++) {
      const x = p[3 * i], y = p[3 * i + 1], z = p[3 * i + 2];
      moved[0] = S[0] * x + S[1] * y + S[2] * z;
      moved[1] = S[3] * x + S[4] * y + S[5] * z;
      moved[2] = S[6] * x + S[7] * y + S[8] * z;
      projectInto(G, moved, at);
      if (!(at[0] >= 0 && at[0] <= W && at[1] >= 0 && at[1] <= H && at[2] * PRESSED >= scale[i])) lost++;
    }
    stray += (upTo - before) * lost;
  }
  return n > 0 ? stray / n : 0;
}
