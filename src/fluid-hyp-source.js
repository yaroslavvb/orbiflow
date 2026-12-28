// fluid-hyp-source.js — The one sharp picture that a moving frame of the hyperbolic plane is averaged from
// (fluid-display-hyp-shut.js), in numbers alone: when it is taken and how much of the plane it shows, and how much of the
// frame's light it cannot give.

import { unproject, projectInto } from './chart.js';
import { exposureShare } from './exposure.js';
import { psuToSO21Mat } from './fidelity-math.js';
import { genExp } from './vendor/motion/motion-60hz.js';
import { psuMul4 } from './chain-gl-geom.js';
import { bestFoldWall } from './fluid-domain-fold.js';
import { crossInk } from './color-sym.js';
import { I3, mul3 } from './gl-math.js';
import { BAND_ID } from './chart-ids.js';

// Every moment of the exposure is read from that picture, at the place where the moment's own place stands in it. The
// picture of a disc shows all of the plane, but what comes from the middle stands in it near the rim, a few pixels wide;
// and where the plane goes on past the window it is not in the picture at all. Light taken from there is not the
// moment's: it is a smear of the rim's, too bright, or the pixel's own place once more.
//
// His note of Wed 23 Dec 2026, 23:08, of the Jets of ∞∞∞ under a fast scroll, 350 to 660 px a picture: "the black areas
// end up being filled with some traces of liquid". The page had counted nothing in the sixteen episodes of those two
// minutes: it asked whether the exposure had gaps, and it had none.
//
// The picture was this frame's own, the last moment of its exposure, and the light of the first came two steps, up to
// 1300 px. Since Thu 24 Dec 2026 it is the one of the middle, so that none comes further than one, the half that needs the
// least; and where the plane goes on past the window it shows more than the window does, in as many pixels. (Orbiflow Mini
// draws up to five whole pictures along the way, which here would be five folds of every pixel.)

/** How many times smaller than in the window a place may stand in the sharp picture and still give its own light. */
const PRESSED = 3.5;
/** How much wider or higher than the window the sharp picture is at the most. */
export const WIDEST = 2.2;
// (the light is reckoned on SIDE x SIDE places of the window, at MOMENTS moments of the exposure; what comes from past the
// window at 4 EDGE places of its border, at BOUND moments to either side)
const SIDE = 8, MOMENTS = 8, EDGE = 8, BOUND = 4;
const places = {
  n: 0, p: new Float64Array(3 * SIDE * SIDE), scale: new Float64Array(SIDE * SIDE),
  edge: 0, e: new Float64Array(3 * 4 * EDGE), key: new Float64Array(10),
};
const keyNow = new Float64Array(10), at = [0, 0, 0], moved = [0, 0, 0];

function keep(G, x, y, out, n) {
  const u = unproject(G, x, y);
  if (!u) return false;
  out[3 * n] = u.p[0]; out[3 * n + 1] = u.p[1]; out[3 * n + 2] = u.p[2];
  return true;
}

/** The places of the window that show the plane, and how large each stands there. They stay while the chart does. */
function layPlaces(G, W, H) {
  const k = keyNow, { key, p, scale, e } = places;
  k[0] = G.chartId; k[1] = W; k[2] = H; k[3] = G.cx; k[4] = G.cy; k[5] = G.Rpx; k[6] = G.S; k[7] = G.uhpAngle; k[8] = G.rk || 0; k[9] = G.ra || 0;
  let same = places.n > 0;
  for (let i = 0; i < k.length; i++) { if (k[i] !== key[i]) same = false; key[i] = k[i]; }
  if (same) return;
  places.n = places.edge = 0;
  for (let j = 0; j < SIDE; j++) {
    for (let i = 0; i < SIDE; i++) {
      if (!keep(G, (i + 0.5) / SIDE * W, (j + 0.5) / SIDE * H, p, places.n)) continue;
      carry(I3, p, places.n);
      scale[places.n++] = projectInto(G, moved, at)[2];
    }
  }
  for (let i = 0; i < EDGE; i++) {
    const u = i / EDGE;
    if (keep(G, u * W, 0, e, places.edge)) places.edge++;
    if (keep(G, W, u * H, e, places.edge)) places.edge++;
    if (keep(G, (1 - u) * W, H, e, places.edge)) places.edge++;
    if (keep(G, 0, (1 - u) * H, e, places.edge)) places.edge++;
  }
}

/** `moved`: where the motion S takes the i-th place of `p`. */
function carry(S, p, i) {
  const x = p[3 * i], y = p[3 * i + 1], z = p[3 * i + 2];
  moved[0] = S[0] * x + S[1] * y + S[2] * z;
  moved[1] = S[3] * x + S[4] * y + S[5] * z;
  moved[2] = S[6] * x + S[7] * y + S[8] * z;
}

// ---- the way there

/**
 * Where a place of the window lay `t` steps ago, in the picture of `back` steps ago (one at the most): along the flow X of the
 * frame's own step and, beyond it, along `before`, that of the step before (null: it went as X goes).
 */
export function wayBack(X, before, t, back) {
  return before && t > 1 ? psuMul4(genExp(X, 1 - back), genExp(before, t - 1)) : genExp(X, t - back);
}

// ---- when it is taken, and what it shows

// (written again at each frame. `back` steps ago; E, the way there, in the picture's own coordinates; M and perm, the picture
//  of that moment to the piece, and its colours' turn; the box, W x H CSS px, in which the window's left top corner stands at
//  (l, t), and whether it is `wide`r than the window)
const source = { back: 0, E: I3, M: I3, perm: null, l: 0, t: 0, W: 0, H: 0, wide: false };
const poseA = new Float64Array(9), poseB = new Float64Array(9);

/**
 * The sharp picture of a frame whose pose is M, in the piece with these `walls` (its colours turned by `perm`, of the colour symmetry `sym`): the one
 * that stood in the window, W by H, `back` steps ago, on the way of the flows X and `before` (wayBack). `half`: how many steps
 * of that way are read on either side of it, 0 where it shows the window alone.
 */
export function sourceAt(G, W, H, walls, M, perm, X, back, half, before = null, sym = null) {
  const s = source;
  s.back = back; s.l = s.t = 0; s.W = W; s.H = H; s.wide = false;
  s.E = I3; s.M = M; s.perm = perm;
  if (!(back > 0)) return s;
  // (brought home to the piece as the frame's own pose is, picToDomMatrix: a pixel's way home is no longer for it)
  let pose = mul3(M, s.E = psuToSO21Mat(genExp(X, back)), poseA), next = poseB;
  for (let i = 0; i < 64; i++) {
    const wall = bestFoldWall(walls, pose[2], pose[5], pose[8]);
    if (!wall) break;
    mul3(wall.gInv, pose, next);
    [pose, next] = [next, pose];
    if (perm && wall.colorSwap) s.perm = crossInk(sym, s.perm, wall.colorSwap);
  }
  s.M = pose;
  if (half > 0) widen(G, W, H, X, half, s, before);
  return s;
}

/** The box: as far past the window as the places of its border are read, but WIDEST times the window at the most. */
function widen(G, W, H, X, half, s, before) {
  layPlaces(G, W, H);
  let l = 0, r = 0, t = 0, b = 0;
  for (let j = -BOUND; j <= BOUND; j++) {
    if (!j) continue;
    const S = psuToSO21Mat(wayBack(X, before, s.back + j / BOUND * half, s.back));
    for (let i = 0; i < places.edge; i++) {
      carry(S, places.e, i);
      projectInto(G, moved, at);
      l = Math.max(l, -at[0]); r = Math.max(r, at[0] - W);
      t = Math.max(t, -at[1]); b = Math.max(b, at[1] - H);
    }
  }
  let kx = share(l, r, (WIDEST - 1) * W), ky = share(t, b, (WIDEST - 1) * H);
  if (G.chartId === BAND_ID) {
    // (the strip runs along the picture's longer side: that is how the programs tell which way it runs)
    if (G.upright) kx = Math.min(kx, 0.99 * share(l, r, H + ky * (t + b) - W));
    else ky = Math.min(ky, share(t, b, W + kx * (l + r) - H));
  }
  s.l = kx * l; s.t = ky * t;
  s.W = W + kx * (l + r); s.H = H + ky * (t + b);
  s.wide = s.W > W || s.H > H;
}
const share = (a, b, most) => (a + b > most ? most / (a + b) : 1);

// ---- what it cannot give

/**
 * The part of a frame's light, 0 to 1, that its sharp picture cannot give. The window, W by H, shows the chart G; the
 * exposure lies along the flows X and `before` (wayBack), `reach` steps long with a soft end of `soft` steps (exposure.js); the
 * sharp picture is the one that stood there `back` steps ago, over the `box` of sourceAt (none: the window).
 */
export function strayLight(G, W, H, X, reach, soft, back = 0, box = null, before = null) {
  layPlaces(G, W, H);
  const { n, p, scale } = places, x0 = box ? -box.l : 0, y0 = box ? -box.t : 0, x1 = box ? x0 + box.W : W, y1 = box ? y0 + box.H : H;
  let stray = 0, upTo = 0;
  for (let j = 0; j < MOMENTS; j++) {
    const S = psuToSO21Mat(wayBack(X, before, (j + 0.5) / MOMENTS * reach, back));
    const was = upTo;
    upTo = exposureShare((j + 1) / MOMENTS * reach, soft);
    let lost = 0;
    for (let i = 0; i < n; i++) {
      carry(S, p, i);
      projectInto(G, moved, at);
      if (!(at[0] >= x0 && at[0] <= x1 && at[1] >= y0 && at[1] <= y1 && at[2] * PRESSED >= scale[i])) lost++;
    }
    stray += (upTo - was) * lost;
  }
  return n > 0 ? stray / n : 0;
}
