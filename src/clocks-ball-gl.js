// clocks-ball-gl.js — the Clocks and the Scrolls of a flat surface on Riemann's sphere and the projective disc,
// worked out at every pixel.
//
// His notes of Sat 12 Dec 2026 on ∗2222, from the iPad. 21:57: "I just zoomed in on Riemann sphere and, the rendering
// quality is quite bad around the edges, so maybe I need a custom solution ... I should use appropriate approximations,
// like when the clocks get small enough, they no longer need, to be animated. Maybe I can like precompute the smaller
// animations". 21:59: "zooming out, it just disappears sometimes, so the whole Riemann sphere is rendered completely dark".
//
// The whole plane lies on that ball, and its copies crowd without end towards the far point. Until then they were walked
// from the one under the middle of the picture and drawn one by one: where the far point stood in the middle and the
// picture was small, that one was too small to draw and the walk ended with it, and the ball was dark; what came before
// the far point was dots that came and went; and a scroll that passed round the limb was the straight sides between its
// points. Here nothing is walked. A pixel of the ball is a point of the plane, and the plane is the same cell over and over:
//
//   flatCell     the cell of the slides that change no copy's colour or time, the scrolls that stand in it, and a grid that
//                says of each place of it which scrolls can be there. (A rosette has no slides: its cell is a square about
//                all of its scrolls, once.)
//   bakeScroll   the scroll in its own frame, once for all surfaces: at each place how far its edge is, and how far along
//                the band it lies. A scroll that is large is read off that at the pixel: its edge, its outline and its two
//                fronts are sharp at any size, and the limb cuts them where it is.
//   the cell's picture   at this moment, drawn small once a frame, and made smaller by halves down to one point (his
//                "precompute the smaller animations"). Where the scrolls are small a pixel takes its part of that: what is
//                too small to see is its own true mean, an even tint, and no scroll there is drawn or animated by itself.
//
// In motion the picture is exposed over the way it came since the one before, as light, and a fast one fades at both ends
// of that way (src/exposure.js has the rule, momentsOf below how it is cut into moments).

import { SCROLLS, SCROLL, clockCopies, cellOn, cellOfCopies, copiesInCell, placeIn, fillSpan, CLOCK_FAINT } from './clocks.js';
import { apply3, invIso } from './tc-group.js';
import { unitWay } from './motifs.js';
import { GLSL_HEAD, QUAD_VS, SRGB_GLSL, SHUTTER_LIGHT_GLSL, bindTex2D, setTexParams, setAnisotropy, attachTex2D, probeFormat, askKinds, sizeCanvas } from './gl-utils.js';
import { askBack, noteUse, openContext } from './rooms.js';
import { programsAhead } from './programs-ahead.js';
import { I3 } from './hyp.js';
import { radialTravelPx, softEnd } from './exposure.js';
import { riemannTurnPx, isInverted, invertedAt, seenScale } from './euclid-chart.js';
import { ballOf, fromAnchor, setBall, turnFrom, BALL_GLSL, BALL_STEPS_GLSL, BALL_MOVED_GLSL } from './ball-near.js';
import { lightIn } from './gl-math.js';
import { nowMs } from './browser.js';
import { createGpuFenceTracker, fenceMetrics } from './gpu-monitor.js';
import { PROJ_ID, RIEMANN_ID } from './chart-ids.js';

/** The baked scroll lies on a square this far either way from its middle (it reaches 1), and has so many places a side. */
export const BAKE_HALF = 1.16;
const BAKE_N = 256;
const SPINE_N = 256;
const NEAR = 0.14;                // of the reach: a scroll this far from a place, or nearer, is told of there (its outline, and the width of a pixel)
const SMALL = 7, LARGE = 12;      // css px of reach, across the way the picture shows it smallest: from the cell's picture to the scroll itself
const TAPS = 7;                   // moments of an exposure at most: each is worked out at every pixel (0.7 ms of an M4's card at the iPad's size)
const MOMENT_PX = 6;              // a moment is so long or shorter, css px, while there are enough of them
// What a moving picture may cost: pixels of the screen times moments. Over it (from 12 px a step at the iPad's size) it is
// drawn smaller and made larger again, never under one pixel to the css pixel, as the other moving pictures are
// (chain-gl-geom.js, PX_PER_CSS_MIN). At rest and in a slow stroke every pixel of the screen is worked out. The second and
// the third are for the page's two lower qualities, which it goes to by itself where frames come late.
const WORK = [16e6, 9.6e6, 5.6e6], SMALLER = 0.82;
const POSES = 64;                 // poses to a row of their texture

/** The part of the screen's own resolution that a moving picture of w by h pixels in n moments is drawn at: 1, or SMALLER and less. */
export function scaleOf(w, h, n, dpr = 1, tier = 0, cost = 1) {
  const part = Math.sqrt(WORK[Math.max(0, Math.min(2, tier | 0))] / (n * Math.max(1, cost) * w * h));
  return part >= 1 ? 1 : Math.min(1, Math.max(1 / Math.max(1, dpr), Math.min(SMALLER, part)));
}

/**
 * The moments an exposure is cut into: { at, light }. `at`: where one ends and the next begins, in steps of the picture
 * back from the frame's own time, the farthest first (n + 1 of them). `light`: the share of the light of each of the n,
 * 1 in all. Within a moment a thing is drawn as wide as it goes by, so a moment leaves no edge of its own.
 *   far    how far the picture came in this step, css px
 *   open   the exposure's length in steps, 1 or less
 *   soft   its soft end, in steps (exposure.js, softEnd)
 * With a soft end it is the mean of `m` even exposures of a whole step, each begun a little earlier than the one before.
 * An even exposure of a whole step leaves nothing of the copies that would stand a step apart, and so their mean leaves
 * nothing either, however few they are.
 */
export function momentsOf(far, open = 1, soft = 0, most = TAPS) {
  const at = [], light = [];
  // (n pieces of a way of so many px: each as long as a moment may be, and the last what is left of it. So one more of them
  // begins at nothing as the way grows; n even pieces changed the ball's edge by 7 % of white in the frame that brought it)
  const part = (px, n) => (n > 1 ? Math.max(1 / n, Math.min(1, MOMENT_PX / px)) : 1);
  if (!(soft > 0)) {
    const n = Math.max(1, Math.min(most, Math.ceil((far * open) / MOMENT_PX))), one = part(far * open, n);
    for (let i = 0; i <= n; i++) at.push(i < n ? open * (1 - i * one) : 0);
    for (let i = 0; i < n; i++) light.push(i < n - 1 ? one : 1 - (n - 1) * one);
    return { at, light };
  }
  // (so many that one begins at most a sixth of a step and 4 px after the next; and fewer, where so many would leave the
  // part that all of them share in pieces much longer than that)
  let m = Math.max(2, Math.min(Math.floor((most + 1) / 2), Math.max(Math.ceil(6 * soft - 1e-6), 1 + Math.round((soft * far) / 4)))), flat = 0, k = 1;
  for (;; m--) {
    flat = 1 - (soft * (m - 1)) / m; k = Math.max(1, Math.min(most - 2 * (m - 1), Math.ceil((flat * far) / MOMENT_PX)));
    if (m < 3 || (flat * far) / k <= 1.02 * MOMENT_PX || flat / k <= (1.35 * soft) / m) break;
  }
  const s = (i) => (soft * (i + 0.5)) / m, put = (u, share) => { if (at.length) light.push(share * (at[at.length - 1] - u)); at.push(u); };
  for (let i = m - 1; i >= 0; i--) put(1 + s(i), (m - 1 - i) / m);
  for (let i = 1; i < k; i++) put(1 + s(0) - i * flat * part(flat * far, k), 1);
  for (let i = m - 1; i >= 0; i--) put(s(i), (i + 1) / m);
  return { at, light };
}

/** The arc from each point of a line to the next, as { x, y, r }, its middle and its radius: as bent as the line is on average at the two. r Infinity: it is straight. */
function arcsOf(sp) {
  const bend = sp.map((b, i) => {
    const a = sp[Math.max(0, i - 1)], c = sp[Math.min(sp.length - 1, i + 1)], ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1], l = Math.hypot(ux, uy) * Math.hypot(vx, vy) * Math.hypot(ux + vx, uy + vy);
    return l > 0 ? (2 * (ux * vy - uy * vx)) / l : 0;
  });
  return sp.slice(1).map((b, i) => {
    const a = sp[i], k = 0.5 * (bend[i] + bend[i + 1]), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), r = Math.abs(k) > 1e-6 ? 1 / k : Infinity, h = r < Infinity && r > -Infinity ? Math.sign(r) * Math.sqrt(Math.max(0, r * r - (l * l) / 4)) : 0;
    return { x: 0.5 * (a[0] + b[0]) - (dy / l) * h, y: 0.5 * (a[1] + b[1]) + (dx / l) * h, r: Math.abs(r) };
  });
}

let baked = null, baking = null;
/**
 * [d, s, a, b] for each place: how far outside the edge (inside: less than 0); the part of the band's length it lies at;
 * and (a, b), the way across the band: as long as the band is wide from its middle line to its edge, and at twice the
 * angle. (On the two sides of the middle line the ways out are opposite, and half way between two such places of the bake
 * there would be none. Twice their angles are the same.)
 * `rows`: only so many rows of it now, and null until it is whole: all of it is 40 ms of a page that may be moving (bakeStep).
 */
export function bakeScroll(n = BAKE_N, rows = n) {
  if (baked && baked.n === n) return baked;
  if (!baking || baking.n !== n) baking = { n, px: new Float32Array(4 * n * n), y: 0 };
  const M = SCROLLS[0], sp = M.spine, K = M.K, h0 = M.half[0], { px, y: from } = baking, step = 6, to = Math.min(n, from + rows);
  const d0 = unitWay(sp[0], sp[1]), d1 = unitWay(sp[K - 2], sp[K - 1]), arcs = (baking.arcs ??= arcsOf(sp));
  for (let y = from, o = 4 * n * from; y < to; y++) for (let x = 0; x < n; x++, o += 4) {
    const X = BAKE_HALF * ((2 * (x + 0.5)) / n - 1), Y = BAKE_HALF * ((2 * (y + 0.5)) / n - 1);
    // (the nearest of every sixth point of the middle line, then the nearest place on the line about it)
    let near = 0, bd = Infinity;
    for (let i = 0; i < K; i += step) { const a = sp[i], d = (X - a[0]) * (X - a[0]) + (Y - a[1]) * (Y - a[1]); if (d < bd) { bd = d; near = i; } }
    let best = Infinity, seg = 0, part = 0, qx = 0, qy = 0;
    for (let i = Math.max(0, near - step); i < Math.min(K - 1, near + step); i++) {
      const a = sp[i], b = sp[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((X - a[0]) * dx + (Y - a[1]) * dy) / l2)) : 0, ax = a[0] + t * dx, ay = a[1] + t * dy;
      const d = (X - ax) * (X - ax) + (Y - ay) * (Y - ay);
      if (d < best) { best = d; seg = i; part = t; qx = ax; qy = ay; }
    }
    best = Math.sqrt(best);
    // (between two of its points the middle line is an arc, not the straight piece: on 3333 at four times the coil's edge had sides of 50 px. Fri 25 Dec 2026)
    if (part > 0 && part < 1) { const { x: ox, y: oy, r } = arcs[seg]; if (r < 1e3) best = Math.abs(Math.hypot(X - ox, Y - oy) - r); }
    let lam = h0 + M.long * (M.u[seg] + part * (M.u[seg + 1] - M.u[seg]));
    if (seg === 0 && part <= 0) lam = h0 + Math.min(0, (X - sp[0][0]) * d0[0] + (Y - sp[0][1]) * d0[1]);
    else if (seg === K - 2 && part >= 1) lam = h0 + M.long + Math.max(0, (X - sp[K - 1][0]) * d1[0] + (Y - sp[K - 1][1]) * d1[1]);
    const half = M.half[seg] + part * (M.half[seg + 1] - M.half[seg]), l = best > 1e-9 ? half / (best * best) : 0, ex = X - qx, ey = Y - qy;
    px[o] = best - half; px[o + 1] = lam / M.total; px[o + 2] = (ex * ex - ey * ey) * l; px[o + 3] = 2 * ex * ey * l;
  }
  baking.y = to;
  if (to < n) return null;
  baking = null;
  return (baked = { n, px, total: M.total });
}
let bakedAt = Infinity;
/**
 * A few ms of the bake; true while there is more of it (a step of programs-ahead.js). Where a picture takes longer than its time there
 * are few turns between them, and each goes on for as long as the last picture was late: at 3 ms to a turn the scrolls had 80 slow
 * pictures to wait for, nine seconds, on a machine 20 times slower than his M5.
 */
export function bakeStep() {
  const t = nowMs(), until = t + Math.max(3, Math.min(40, t - bakedAt - 17));
  while (!bakeScroll(BAKE_N, 4)) if ((bakedAt = nowMs()) > until) return true;
  return false;
}
/** The baked scroll at a place of its frame: how far outside its edge (between the four places about it). */
export function edgeAt(x, y, B = bakeScroll()) {
  const n = B.n, u = Math.max(0, Math.min(n - 1.001, (0.5 * n * (x / BAKE_HALF + 1)) - 0.5)), v = Math.max(0, Math.min(n - 1.001, (0.5 * n * (y / BAKE_HALF + 1)) - 0.5));
  const i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, o = 4 * (j * n + i), p = B.px;
  return (1 - s) * (1 - t) * p[o] + s * (1 - t) * p[o + 4] + (1 - s) * t * p[o + 4 * n] + s * t * p[o + 4 * n + 4];
}

/**
 * Where a front across the band stands, at the part `s` of its length: a place of the scroll's middle line (or on past an
 * end of it) and the band's direction there, [x, y, dx, dy].
 */
export function frontAt(s, M = SCROLLS[0]) {
  const sp = M.spine, K = M.K, at = ((s * M.total - M.half[0]) / M.long) * (K - 1), i = Math.max(0, Math.min(K - 2, Math.floor(at))), a = sp[i], b = sp[i + 1];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = at - i;
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), (b[0] - a[0]) / l, (b[1] - a[1]) / l];
}

/** The baked scroll and its middle line, into two textures of a card's context. */
export function fillScrollTextures(g, scroll, spine) {
  const B = bakeScroll();
  g.bindTexture(g.TEXTURE_2D, scroll); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA16F, B.n, B.n, 0, g.RGBA, g.FLOAT, B.px);
  const spinePx = new Float32Array(4 * SPINE_N);
  for (let i = 0; i < SPINE_N; i++) spinePx.set(frontAt(i / (SPINE_N - 1)), 4 * i);
  g.bindTexture(g.TEXTURE_2D, spine); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA16F, SPINE_N, 1, 0, g.RGBA, g.FLOAT, spinePx);
}

/** So many fours are a kind's row in that texture. */
export const KIND_WIDE = 6;
/**
 * What each kind of copy shows now, for the card: KIND_WIDE fours to a kind, a row of the texture uKind. Its ink and the part of the band
 * it is full from; the part it is full to and its ink as light; the front at either end (frontAt); its part of the period and
 * whether its round runs backwards; and the ink of its empty part. `kinds`: kindsAt (clocks-paint.js); `still`: the Scrolls, full from end to end; `into`: the array to fill, or none.
 */
export function packKinds(kinds, still, into = null) {
  const N = kinds.length, wide = 4 * KIND_WIDE, k = into && into.length === wide * N ? into : new Float32Array(wide * N);
  for (let v = 0; v < N; v++) {
    const c = kinds[v], [f0, f1] = still ? [0, 1] : fillSpan(c.ph), none = !(f1 - f0 > 1e-6), bare = c.empty || c.ink;
    const q0 = frontAt(f0), q1 = frontAt(f1), b = wide * v;
    k[b] = c.ink[0]; k[b + 1] = c.ink[1]; k[b + 2] = c.ink[2]; k[b + 3] = f0 > 0 ? f0 : -1;
    k[b + 4] = none ? -2 : f1 < 1 ? f1 : 2;
    k[b + 5] = lightIn(c.ink[0]); k[b + 6] = lightIn(c.ink[1]); k[b + 7] = lightIn(c.ink[2]);
    k[b + 8] = q0[0]; k[b + 9] = q0[1]; k[b + 10] = q0[2]; k[b + 11] = q0[3];
    k[b + 12] = q1[0]; k[b + 13] = q1[1]; k[b + 14] = q1[2]; k[b + 15] = q1[3];
    k[b + 16] = still ? 0.5 : c.ph; k[b + 17] = !still && c.back ? 1 : 0; k[b + 18] = c.part || 0; k[b + 19] = 0;
    k[b + 20] = bare[0]; k[b + 21] = bare[1]; k[b + 22] = bare[2]; k[b + 23] = 0;
  }
  return k;
}

/**
 * The cell of a flat surface's scrolls (`set`: buildClocks).
 *   periodic   false for a rosette, whose cell stands once
 *   o, a, b    its corner, and its two sides; Li: the rows of the map from the plane to the cell, (0, 0) to (1, 1)
 *   poses      for every scroll that reaches into it, [r0x, r0y, r0c, vi, r1x, r1y, r1c, 0]: the scroll's own frame
 *              from a place x of the cell, (r0 · x + r0c, r1 · x + r1c), and the copy's value
 *   n, grid    n by n places of the cell, four numbers each: which poses can be there (1 for the first, 0 for none)
 *   copies     how many scrolls stand in it
 * or null where the surface is not flat or has no such cell.
 */
export function flatCell(set) {
  if (!set || set.kind !== 'E' || !(set.r > 0)) return null;
  const rose = !(set.tc && set.tc.lat), r = set.r, c = Math.cos(set.turn || 0), s = Math.sin(set.turn || 0);
  let cell, all;
  if (rose) {
    // (a rosette: all of its copies, and a square about them)
    all = clockCopies(set, () => 1, null, 400);
    let far = 0; for (const k of all) far = Math.max(far, Math.abs(k.p[0]) + r, Math.abs(k.p[1]) + r);
    far *= 1.04; cell = cellOn([-far, -far], [2 * far, 0], [0, 2 * far]);
  } else cell = cellOfCopies(set);
  if (!cell) return null;
  const { o, a, b, det, Li, la, lb } = cell;
  if (!rose) all = copiesInCell(set, cell, la + lb + 2 * set.span);
  const n = Math.max(16, Math.min(512, Math.ceil(Math.max(la, lb) / (0.28 * r)))), grid = new Uint16Array(4 * n * n), poses = [];
  const diag = 0.5 * Math.max(Math.hypot(a[0] + b[0], a[1] + b[1]), Math.hypot(a[0] - b[0], a[1] - b[1])) / n, told = NEAR + diag / r, B = bakeScroll();
  let crowd = 0;
  for (const k of all) {
    // (the copy's own frame from the plane: back to the home copy, then as clocks.js, clockAt)
    const I = invIso('E', k.M), own = (x) => { const h = apply3(I, [x[0], x[1], 1]), ux = (h[0] - set.q[0]) / r, uy = -(h[1] - set.q[1]) / r; return [c * ux + s * uy, -s * ux + c * uy]; };
    const z = own([0, 0]), ex = own([1, 0]), ey = own([0, 1]), m = [ex[0] - z[0], ey[0] - z[0], ex[1] - z[1], ey[1] - z[1]];
    for (let di = rose ? 0 : -1; di <= (rose ? 0 : 1); di++) for (let dj = rose ? 0 : -1; dj <= (rose ? 0 : 1); dj++) {
      const si = (k.si || 0) + di, sj = (k.sj || 0) + dj, sx = si * a[0] + sj * b[0], sy = si * a[1] + sj * b[1];   // (the copy slid by so much)
      const p = [k.p[0] + sx, k.p[1] + sy], [pu, pv] = placeIn(cell, p), ru = ((1 + told) * r * lb) / Math.abs(det), rv = ((1 + told) * r * la) / Math.abs(det);
      const u0 = Math.max(0, Math.floor(n * (pu - ru))), u1 = Math.min(n - 1, Math.floor(n * (pu + ru))), v0 = Math.max(0, Math.floor(n * (pv - rv))), v1 = Math.min(n - 1, Math.floor(n * (pv + rv)));
      let id = 0;
      for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) {
        const fu = (u + 0.5) / n, fv = (v + 0.5) / n, x = o[0] + fu * a[0] + fv * b[0] - sx, y = o[1] + fu * a[1] + fv * b[1] - sy;
        const X = m[0] * x + m[1] * y + z[0], Y = m[2] * x + m[3] * y + z[1];
        if (X * X + Y * Y > (1 + told) * (1 + told) || edgeAt(X, Y, B) > told) continue;
        if (!id) { poses.push([m[0], m[1], z[0] - m[0] * sx - m[1] * sy, k.vi, m[2], m[3], z[1] - m[2] * sx - m[3] * sy, 0]); id = poses.length; }
        let q = 4 * (v * n + u), w = 0;
        while (w < 4 && grid[q + w]) w++;
        if (w < 4) grid[q + w] = id; else crowd++;
      }
    }
  }
  return { periodic: !rose, o, a, b, Li, poses, n, grid, copies: all.length, crowd, r };
}

/** The scrolls of the cell at the place x of the plane (worked out here, for the tests): { inside, vi } or null where there is none. */
export function cellAt(cell, x) {
  let u = cell.Li[0] * (x[0] - cell.o[0]) + cell.Li[1] * (x[1] - cell.o[1]), v = cell.Li[2] * (x[0] - cell.o[0]) + cell.Li[3] * (x[1] - cell.o[1]);
  if (!cell.periodic && (u < 0 || u >= 1 || v < 0 || v >= 1)) return null;
  u -= Math.floor(u); v -= Math.floor(v);
  const X = cell.o[0] + u * cell.a[0] + v * cell.b[0], Y = cell.o[1] + u * cell.a[1] + v * cell.b[1], at = 4 * (Math.floor(v * cell.n) * cell.n + Math.floor(u * cell.n));
  let best = null;
  for (let k = 0; k < 4 && cell.grid[at + k]; k++) { const p = cell.poses[cell.grid[at + k] - 1], d = edgeAt(p[0] * X + p[1] * Y + p[2], p[4] * X + p[5] * Y + p[6]); if (!best || d < best.d) best = { d, vi: p[3] }; }
  return best && { inside: best.d < 0, d: best.d, vi: best.vi };
}

// ---------------------------------------------------------------------------------------------------------------
// The colours are laid one over another as the canvas of the other charts lays them, as stored values: the scroll's ink thin
// on the ground where it is empty and whole where it is full, the outline over both (clocks-paint.js). What goes by a pixel in a moment
// is averaged as light: as stored values a smear is darker than what is smeared, and the picture would lose light when it
// begins to move, and again wherever its way grows long enough for one moment less or more.
/**
 * How full a scroll is at a place of its own frame, for this painter and for the one of the hyperbolic plane (clocks-fold-gl.js).
 *   uKind    what each kind of copy shows now, a row of it (packKinds)
 *   uSpine   the scroll's middle line and its direction, by the part of the band's length (frontAt)
 *   uTotal   the band's length, in reaches; uDPhi: the part of the period that goes by in the exposure
 * scrollFull(p, ux, uy, us, s, v, uA, uB): p the place; ux and uy how far a pixel goes there to the right and up, us how far the
 * picture goes by in this moment; s the part of the band's length the place lies at; v the kind; from uA to uB, steps back from now.
 */
export const SCROLL_FULL_GLSL = `
uniform sampler2D uKind, uSpine;
uniform float uTotal, uDPhi;
float halfSweep(vec2 p, vec2 ux, vec2 uy, vec2 us, float ty, float isFill, float fa, float fb) {
  float fm = 0.5 * (fa + fb), df = (fb - fa) * uTotal;
  float bandDist = isFill > 0.5 ? (fm - ty) * uTotal : (ty - fm) * uTotal;
  if (abs(bandDist) < 0.35 + 0.5 * abs(df)) {
    vec4 f = textureLod(uSpine, vec2(clamp(fm, 0.0, 1.0), 0.5), 0.0);
    float fl = length(f.zw);
    if (fl > 1e-5) f.zw /= fl;
    float pxW = max(1e-6, length(vec2(dot(f.zw, ux), dot(f.zw, uy))) + abs(dot(f.zw, us) - df));
    float d = isFill > 0.5 ? dot(f.xy - p, f.zw) : dot(p - f.xy, f.zw);
    return clamp(d / pxW + 0.5, 0.0, 1.0);
  }
  return bandDist > 0.0 ? 1.0 : 0.0;
}
// (dPhi: the part of the period that goes by in the moment; less than nothing for a copy whose round runs backwards,
//  whose part of the period was later a moment ago. Its front then goes the other way along the band, and from one
//  half of the period into the other through the half's foot and not its end.)
float frontFull(vec2 p, vec2 ux, vec2 uy, vec2 us, float ty, float phNow, float uA, float uB, float dPhi) {
  float aAbs = phNow - uA * dPhi, bAbs = phNow - uB * dPhi;
  float hA = floor(2.0 * aAbs), hB = floor(2.0 * bAbs);
  if (hA == hB) {
    float isFill = mod(hA, 2.0) < 0.5 ? 1.0 : 0.0;
    float fa = clamp(2.0 * (aAbs - 0.5 * hA), 0.0, 1.0), fb = clamp(2.0 * (bAbs - 0.5 * hA), 0.0, 1.0);
    return halfSweep(p, ux, uy, us, ty, isFill, fa, fb);
  }
  float up = bAbs > aAbs ? 1.0 : 0.0, hN = hA + 2.0 * up - 1.0;
  float crossPhi = 0.5 * (hA + up), den = bAbs - aAbs;
  float w1 = clamp((crossPhi - aAbs) / (abs(den) < 1e-9 ? (up > 0.5 ? 1e-9 : -1e-9) : den), 0.0, 1.0), w2 = 1.0 - w1;
  float f1a = clamp(2.0 * (aAbs - 0.5 * hA), 0.0, 1.0);
  float f2b = clamp(2.0 * (bAbs - 0.5 * hN), 0.0, 1.0);
  float fill1 = mod(hA, 2.0) < 0.5 ? 1.0 : 0.0, fill2 = 1.0 - fill1;
  return w1 * halfSweep(p - 0.5 * w2 * us, ux, uy, w1 * us, ty, fill1, f1a, up)
       + w2 * halfSweep(p + 0.5 * w1 * us, ux, uy, w2 * us, ty, fill2, 1.0 - up, f2b);
}
float scrollFull(vec2 p, vec2 ux, vec2 uy, vec2 us, float s, int v, float uA_step, float uB_step) {
  if (uDPhi > 1e-7 && uA_step > uB_step) {
    // (the copy's part of the period, and whether its round runs backwards)
    vec4 k4 = texelFetch(uKind, ivec2(4, v), 0);
    return frontFull(p, ux, uy, us, s, k4.x, uA_step, uB_step, k4.y > 0.5 ? -uDPhi : uDPhi);
  }
  float s0 = texelFetch(uKind, ivec2(0, v), 0).w, s1 = texelFetch(uKind, ivec2(1, v), 0).x;
  if (s1 <= s0) return 0.0;
  // (each front is a straight cut across the band: near it, how far from that cut; farther off, how far along the band)
  float lo = (s - s0) * uTotal, hi = (s1 - s) * uTotal;
  if (abs(lo) < 0.3) { vec4 f = texelFetch(uKind, ivec2(2, v), 0); lo = dot(p - f.xy, f.zw) / max(1e-6, length(vec2(dot(f.zw, ux), dot(f.zw, uy))) + abs(dot(f.zw, us))); } else lo *= 1e3;
  if (abs(hi) < 0.3) { vec4 f = texelFetch(uKind, ivec2(3, v), 0); hi = dot(f.xy - p, f.zw) / max(1e-6, length(vec2(dot(f.zw, ux), dot(f.zw, uy))) + abs(dot(f.zw, us))); } else hi *= 1e3;
  return clamp(clamp(lo + 0.5, 0.0, 1.0) + clamp(hi + 0.5, 0.0, 1.0) - 1.0, 0.0, 1.0);
}
`;
/**
 * One scroll laid over what is there, where a pixel knows its place in the scroll's own frame: for the painter of the hyperbolic plane and for a closed figure that works its scrolls out for itself (skin-scrolls.js).
 * layScroll(c, ground, faint, tint, p, ux, uy, kind, body, edge, dpr, back): faint, tint: how strong a scroll's own ink is laid on the ground where it is empty, and the ink of the outline with its strength (inksOf); p the
 * place, ux and uy how far a pixel goes there to the right and up; body, edge: how much there is of the scroll, and of its outline; dpr: pixels of the picture to a CSS pixel; back: the exposure's beginning and end, in
 * steps back from now.
 */
export const SCROLL_LAID_GLSL = `${SCROLL_FULL_GLSL}
uniform sampler2D uScroll;
/** So much of an ink over what is there. (The picture is kept as a canvas is handed on: how much of the ground is covered, and its colours times that.) */
void lay(inout vec4 c, vec3 ink, float a) { c += (vec4(ink, 1.0) - c) * a; }
void layScroll(inout vec4 c, vec3 ground, float faint, vec4 tint, vec2 p, vec2 ux, vec2 uy, int kind, float body, float edge, float dpr, vec2 back) {
  if (body <= 0.0 || dot(p, p) >= ${(BAKE_HALF * BAKE_HALF).toFixed(4)}) return;
  vec4 t = textureLod(uScroll, p * ${(0.5 / BAKE_HALF).toFixed(8)} + 0.5, 0.0);
  // (the way across the band, and from here to its other edge: scrollsAt, below)
  float h = max(1e-4, length(t.zw)), far = max(2.0 * h + t.x, -t.x), e = t.z / h;
  vec2 n = vec2(sqrt(max(0.0, 0.5 + 0.5 * e)), (t.w < 0.0 ? -1.0 : 1.0) * sqrt(max(0.0, 0.5 - 0.5 * e)));
  float one = max(1e-6, length(vec2(dot(n, ux), dot(n, uy)))), wide = (0.75 + 0.25 * edge) * dpr, half_ = 0.5 * wide * one;
  if (t.x >= half_ + 0.5 * one) return;
  float in_ = clamp(0.5 - t.x / one, 0.0, 1.0) - clamp(0.5 - far / one, 0.0, 1.0);
  if (in_ > 0.0) {
    float full = scrollFull(p, ux, uy, vec2(0.0), t.y, kind, back.x, back.y);
    vec3 ink = texelFetch(uKind, ivec2(0, kind), 0).rgb, bare = texelFetch(uKind, ivec2(5, kind), 0).rgb;
    // (what a front goes by in the exposure is averaged as light, as everything that moves is)
    if (full <= 0.0) lay(c, bare, faint * in_ * body);
    else lay(c, full >= 1.0 ? ink : lightOut(mix(lightIn(mix(ground, bare, faint)), texelFetch(uKind, ivec2(1, kind), 0).yzw, full)), in_ * body);
  }
  float most = min(1.0, wide), line = clamp((half_ + 0.5 * one - abs(t.x)) / one, 0.0, most) + clamp((half_ + 0.5 * one - far) / one, 0.0, most);
  lay(c, tint.rgb, tint.a * edge * min(1.0, line));
}
`;
/** Those inks, as clocks-paint.js has them, and their strengths as a canvas keeps them, in 255ths. */
export const inksOf = (dark) => ({ faint: Math.round(255 * CLOCK_FAINT) / 255, tint: dark ? [1, 1, 1, 107 / 255] : [20 / 255, 30 / 255, 45 / 255, 128 / 255] });
/** And its fronts are told how far they go in the exposure (`still`: the Scrolls; `expo`: clocks-exposure.js). -> from where that goes, in steps back from now */
export function tellFronts(gl, u, { still, expo }) {
  gl.uniform1f(u.uTotal, SCROLL.total); gl.uniform1f(u.uDPhi, still ? 0 : expo.dPhi);
  return still || !(expo.dPhi > 0) ? 0 : 1 + expo.soft;
}
const SCROLLS_GLSL = `${SCROLL_FULL_GLSL}
uniform sampler2D uScroll, uPose;
uniform highp usampler2D uGrid;
uniform vec2 uO, uA, uB;          // the cell: its corner and its sides
uniform float uN;                 // the grid's places a side
uniform vec3 uGround, uTint, uGroundL;      // (uTint: the outline's ink; uGroundL: the ground as light)
uniform float uEmpty, uLineA;     // (uEmpty: how strong a scroll's ink is where it is empty)
/**
 * The picture at the place f of the cell (0 to 1 each way). gx, gy: how far a pixel goes there, as vectors of the plane;
 * slid: how far the plane goes by in this moment; edge, wide: how strong and how wide (device px) the outline is.
 * light: the same as light, its parts averaged as light; go: how much of the pixel's width there is what goes by.
 */
vec3 scrollsAt(vec2 f, vec2 gx, vec2 gy, vec2 slid, float edge, float wide, float uA_step, float uB_step, out vec3 light, out float go) {
  light = uGroundL; go = 0.0;
  uvec4 who = texelFetch(uGrid, ivec2(min(f * uN, vec2(uN - 1.0))), 0);
  if (who.x == 0u) return uGround;
  vec2 x = uO + f.x * uA + f.y * uB;
  vec4 t = vec4(1e9, 0.0, 1.0, 0.0), r0 = vec4(0.0), r1 = vec4(0.0);
  vec2 p = vec2(0.0);
  for (int i = 0; i < 4; i++) {
    uint w = i == 0 ? who.x : i == 1 ? who.y : i == 2 ? who.z : who.w;
    if (w == 0u) break;
    ivec2 at = ivec2(2 * (int(w - 1u) % ${POSES}), int(w - 1u) / ${POSES});
    vec4 a0 = texelFetch(uPose, at, 0), a1 = texelFetch(uPose, at + ivec2(1, 0), 0);
    vec2 q = vec2(dot(a0.xy, x) + a0.z, dot(a1.xy, x) + a1.z);
    vec4 g = textureLod(uScroll, q * ${(0.5 / BAKE_HALF).toFixed(8)} + 0.5, 0.0);
    if (g.x < t.x) { t = g; r0 = a0; r1 = a1; p = q; }
  }
  // (a pixel's width in the scroll's frame, along the way a thing goes across it)
  vec2 ux = vec2(dot(r0.xy, gx), dot(r1.xy, gx)), uy = vec2(dot(r0.xy, gy), dot(r1.xy, gy)), us = vec2(dot(r0.xy, slid), dot(r1.xy, slid));
  // (the way across the band, and from here to the edge on its other side)
  float h = max(1e-4, length(t.zw)), far = max(2.0 * h + t.x, -t.x), e = t.z / h;
  vec2 n = vec2(sqrt(max(0.0, 0.5 + 0.5 * e)), (t.w < 0.0 ? -1.0 : 1.0) * sqrt(max(0.0, 0.5 - 0.5 * e)));
  float still = max(1e-6, length(vec2(dot(n, ux), dot(n, uy)))), px = still + abs(dot(n, us)), half_ = 0.5 * wide * still;
  // (most of the ball is ground, and some of it inside a band with no front near: nothing more is asked there)
  if (t.x > half_ + 0.5 * px) return uGround;
  // (both of the band's edges: in a fast picture more goes by in a moment than the band is wide)
  float body = clamp(0.5 - t.x / px, 0.0, 1.0) - clamp(0.5 - far / px, 0.0, 1.0);
  int v = int(r0.w + 0.5);
  vec4 k0 = texelFetch(uKind, ivec2(0, v), 0);
  vec4 k1 = texelFetch(uKind, ivec2(1, v), 0);
  float full = scrollFull(p, ux, uy, us, t.y, v, uA_step, uB_step);
  vec3 empty = mix(uGround, texelFetch(uKind, ivec2(5, v), 0).rgb, uEmpty), c = mix(uGround, mix(empty, k0.rgb, full), body);
  light = mix(light, mix(lightIn(empty), k1.yzw, full), body);
  // (a line narrower than it is blurred is as much fainter)
  float most = min(1.0, 2.0 * half_ / px), line = wide > 0.0 ? clamp((half_ + 0.5 * px - abs(t.x)) / px, 0.0, most) + clamp((half_ + 0.5 * px - far) / px, 0.0, most) : 0.0;
  go = 1.0 - still / px;
  if (line > 0.0) { light = mix(light, lightIn(mix(c, uTint, uLineA * edge)), line); c = mix(c, uTint, uLineA * edge * line); }
  return c;
}
`;
// The cell at this moment, with no outline (a scroll so small has none), as light where the texture keeps light.
const CELL_FS = `${GLSL_HEAD}${SHUTTER_LIGHT_GLSL}${SCROLLS_GLSL}${SRGB_GLSL}
uniform float uSide, uSrgb, uBackA, uBackB;
out vec4 o;
void main() {
  vec3 l; float go;
  vec3 c = scrollsAt(gl_FragCoord.xy / uSide, uA / uSide, uB / uSide, vec2(0.0), 0.0, 0.0, uBackA, uBackB, l, go);
  o = vec4(uSrgb > 0.5 ? (uDPhi > 1e-7 ? l : srgbToLin(c)) : (uDPhi > 1e-7 ? lightOut(l) : c), 1.0);
}`;
export const BALL_FS = `${GLSL_HEAD}${SHUTTER_LIGHT_GLSL}${SCROLLS_GLSL}${SRGB_GLSL}${BALL_GLSL}${BALL_STEPS_GLSL}${BALL_MOVED_GLSL}
uniform sampler2D uCell;
uniform vec4 uLi;
uniform float uDpr, uStereo, uReach, uPeriodic, uSrgb;
uniform int uChart;               // 1: projective disc (projR in uStereo), 2: Riemann's sphere (stereoR in uStereo)
uniform int uTaps;                // how many moments; 0: the picture stands
uniform float uAt[${TAPS + 1}];       // where each begins, and the last one ends: -1 where the exposure begins, 1 where it ends
uniform float uBack[${TAPS + 1}];     // exposure step offset back from now for clock phase sweep
uniform float uLight[${TAPS}];     // each moment's share of the light
// the picture's place where the exposure begins, in its middle and where it ends: the disc's radius (css px), and the plane's own place on it (the turn and, in the piece's frame, the slide)
uniform vec4 uV[3];               // (its cosine, its sine, 1 or -1 for a mirrored plane, the radius)
uniform vec2 uT[3];
uniform vec2 uMid[3];             // the projective disc's middle, css px from the picture's foot: a zoom about another place takes it along
// ... and of the ball, whose places are told from its anchor's (ball-near.js): its turn from now to there, as uBallTurn has it; how much larger a zoom has made it since, less one, and how far that, or a hand, has taken the anchor's place, px
uniform vec3 uTurns[3];
uniform vec3 uGrow[3];
uniform float uFoot;              // the picture's height, css px
out vec4 o;
vec2 plane(vec4 v, vec2 t) { return vec2(v.x * t.x + v.y * t.y, v.z * (v.x * t.y - v.y * t.x)); }
/**
 * The point of the plane under the pixel px (css px from the left and from the foot) at that time, in the piece's frame, and how far inside of the disc's edge the pixel is. hold: the place is taken no nearer to the edge than so, for a disc
 * that grows or shrinks has a place for a part of the way alone. p: the place on the unit ball, z toward the eye; e: that of the ball where its point stands now, px from the anchor; near: how many px the plane's unit has there.
 */
vec2 under(int j, vec2 px, float hold, out vec3 p, out vec3 e, out float near, out float inside) {
  if (uChart == 1) {
    vec2 at = px - uMid[j];
    float R = uV[j].w, r = length(at);
    inside = R - r;
    at *= min(r, R - hold) / (max(1e-6, r) * R);
    p = e = vec3(at, sqrt(max(1e-4, 1.0 - dot(at, at))));
    near = R * p.z * p.z / uStereo;
    return plane(uV[j], (uStereo / p.z) * at) + uT[j];
  }
  vec2 d = vec2(px.x - uBall0.x, px.y + uBall0.y - uFoot);
  d += uGrow[j].x * d + uGrow[j].yz;
  float room, z, by = 1.0 + uGrow[j].x;
  e = ballAt(d, room, z);
  inside = -ballRim(room);
  if (inside < hold * by) e = ballAt(d - (hold * by - inside) * ballOut(d), room, z);
  p = ballUnit(e, z);
  e = ballTurned(e, p, uTurns[j], 1.0);
  vec2 w = ballPlane(e, near);
  inside /= by; near /= by;
  return plane(uV[j], w) + uT[j];
}
void main() {
  // The way of the plane under this pixel: where it begins, its middle, its end, and between them the curve through the
  // three. (Each moment worked out for itself gave the same picture at a third more of the card's time: the way is that smooth.
  // Where the disc grows or shrinks and the place is off it for a part of the way, it counts as on the rim.)
  vec2 px = gl_FragCoord.xy / uDpr, uv, gx, gy;
  vec3 p, e;
  float near, inA, inB, in1;
  vec2 xa = under(0, px, 0.0, p, e, near, inA), xb = under(2, px, 0.0, p, e, near, inB);
  if (inA < -1.0 && inB < -1.0) { o = vec4(uGround, 1.0); return; }
  vec2 x = under(1, px, 0.0, p, e, near, in1), way = 0.5 * (xb - xa), bend = 0.5 * (xa + xb) - x;
  // how far the plane goes by in a device pixel to the right, and in one up: in the middle of that part of the way in which the place is on the disc
  if (min(inA, inB) < 0.0) { float off; under(1, px, 0.5 * max(0.0, max(inA, inB)), p, e, near, off); }
  if (uChart == 1) {
    float iz = 1.0 / p.z, iz2 = iz * iz, k = (uStereo * iz) / (uV[1].w * uDpr);
    gx = plane(uV[1], k * (vec2(1.0, 0.0) + (p.x * iz2) * p.xy));
    gy = plane(uV[1], k * (vec2(0.0, 1.0) + (p.y * iz2) * p.xy));
  } else {
    // (the px to the right and the one up turn with the ball)
    vec3 right = ballRight(p), upward = ballUpward(p);
    float by = (1.0 + uGrow[1].x) / uDpr;
    gx = plane(uV[1], by * ballStep(e, right + uBall1.x * ballTurned(vec3(0.0), right, uTurns[1], 1.0)));
    gy = plane(uV[1], by * ballStep(e, upward + uBall1.x * ballTurned(vec3(0.0), upward, uTurns[1], 1.0)));
  }
  float size = uReach * near, large = smoothstep(${SMALL.toFixed(1)}, ${LARGE.toFixed(1)}, size * p.z);
  // (the outline as the other charts have it: from nothing at a reach of 5 px to all of it at 8.5. clocks.js, clockEdge)
  float edge = clamp((size - 5.0) / 3.5, 0.0, 1.0), wide = (0.75 + 0.25 * edge) * uDpr;
  float xx = gx.x * gx.x + gy.x * gy.x, xy = gx.x * gx.y + gy.x * gy.y, yy = gx.y * gx.y + gy.y * gy.y, c1 = gx.x * gy.y - gx.y * gy.x;
  vec3 sum = vec3(0.0), one = uGround;
  vec2 x0 = x + uAt[0] * (way + uAt[0] * bend);
  // (how far inside the ball's edge the place is, along such a curve)
  float goes = 0.5 * (inB - inA), curl = 0.5 * (inA + inB) - in1, in0 = in1 + uAt[0] * (goes + uAt[0] * curl);
  for (int j = 0; j < max(1, uTaps); j++) {
    float s1 = uAt[j + 1], s = 0.5 * (uAt[j] + s1), in2 = in1 + s1 * (goes + s1 * curl);
    // (the ball's own edge is spread over its way in the moment, as everything on the ball is)
    float rim = clamp(0.5 * (in0 + in2) * uDpr / (1.0 + abs(in2 - in0) * uDpr) + 0.5, 0.0, 1.0);
    vec2 x1 = x + s1 * (way + s1 * bend), mid = x + s * (way + s * bend), slid = x1 - x0;
    vec3 c = uGround, light = uGroundL;
    uv = vec2(dot(uLi.xy, mid - uO), dot(uLi.zw, mid - uO));
    if (rim > 0.0 && (uPeriodic > 0.5 || (uv.x >= 0.0 && uv.x < 1.0 && uv.y >= 0.0 && uv.y < 1.0))) {
      if (large < 1.0) {
        // (what the pixel takes in is long and thin by the limb, and longer along its way: one ellipse, given to the card by
        // its two axes. By the steps to the right and up the card takes it for a round one where both lie along it)
        float sx = xx + slid.x * slid.x, sy = yy + slid.y * slid.y, so = xy + slid.x * slid.y, hd = 0.5 * (sx - sy), l = sqrt(hd * hd + so * so), l1 = 0.5 * (sx + sy) + l;
        float c2 = gx.x * slid.y - gx.y * slid.x, c3 = gy.x * slid.y - gy.y * slid.x, l2 = (c1 * c1 + c2 * c2 + c3 * c3) / max(1e-30, l1);
        vec2 a = hd >= 0.0 ? vec2(l + hd + 1e-30, so) : vec2(so, l - hd);
        a /= max(1e-30, length(a));
        vec2 b = sqrt(l2) * vec2(-a.y, a.x);
        a *= sqrt(l1);
        vec3 t = textureGrad(uCell, uv, vec2(dot(uLi.xy, a), dot(uLi.zw, a)), vec2(dot(uLi.xy, b), dot(uLi.zw, b))).rgb;
        if (uSrgb > 0.5) { light = t; c = (uTaps == 0 || large > 0.0) ? linToSrgb(t) : t; } else { c = t; light = lightIn(c); }
      }
      if (large > 0.0) {
        vec3 l; float go;
        vec3 v = scrollsAt(uPeriodic > 0.5 ? fract(uv) : uv, gx, gy, slid, edge, wide, uBack[j], uBack[j + 1], l, go);
        c = mix(c, v, large); light = mix(light, mix(lightIn(v), l, go), large);
      }
      c = mix(uGround, c, rim); light = mix(uGroundL, light, rim);
    }
    one = c; sum += uLight[j] * light;
    x0 = x1; in0 = in2;
  }
  o = vec4(uTaps == 0 ? one : lightOut(sum), 1.0);
}`;

/** Far out Play brings the plane back by more than half of 32 of its units (play-laps.js); no step of a picture goes so far. */
const LEAP = 16;

/**
 * `under`: the Clocks' own canvas; this one is laid right over it and shown only while the ball is on it. `scrolls()`: those of
 * the surface that is up, { set, kinds }, or null, for the rehearsal; `ready()`: the ball can be drawn now, and could not before.
 *   prepare()   the ball's context, its programs and its first picture are made ahead, in the turns between pictures
 *   draw({ set, W, H, dpr, G (the chart: euclidGeom), V (the plane's place: the piece's frame to the picture), kinds:
 *          [{ ink, empty, ph }], still, dark, ground: [r, g, b], shutter (the motion setting, in frames: exposure.js), at (the time, ms), tier (the page's quality, 0 the best) })
 *          true if the ball was drawn; false too while what it needs is being made, and the first draw has it made
 *   hide(), isShown(), stats(), forget() (the next picture has none before it)
 *   taps(), steps()   of the last picture's exposure: how many sharp pictures would give the same smear, and its length in
 *          steps of the picture, 1 for an even one and up to 2 with its soft end; 0 where it was sharp
 */
export function createBallPainter(under, { scrolls = () => null, ready = null } = {}) {
  let cv = null, gl = null, shown = false, P = null, T = null, cellOf = null, cell = null, cellStamp = null, was = null, taps = 0, steps = 0, side = 0, srgb = true;
  let fence = null, frameSeq = 0, lastPasses = 1, kBuf = null, cellKindBuf = null, cellKindLen = 0, wasPhBuf = null, wasPhLen = 0;
  const turnsBuf = new Float32Array(9), growBuf = new Float32Array(9), VsBuf = new Float32Array(12), TsBuf = new Float32Array(6), MsBuf = new Float32Array(6), pRawBuf = new Float64Array(6);
  const lightBuf = new Float32Array(TAPS), atBuf = new Float32Array(TAPS + 1), backBuf = new Float32Array(TAPS + 1);
  const tintBuf = new Float32Array(3), groundLBuf = new Float32Array(3);
  const nowCutDefault = { at: [0, 0], light: [1] }, way = { turn: null, spin: 0, dx: 0, dy: 0, grown: 0, mx: 0, my: 0, px: 0, py: 0, far: 0 };
  const stats = { frames: 0, cells: 0, cellDraws: 0, programs: 0, moments: 0, scale: 1 };
  // What the ball needs is never made in a picture of it: the context, the two programs, the scroll's bake and the first draw of
  // both, each in a turn of its own (programs-ahead.js). In the first such picture, all at once, they held it 126 to 224 ms.
  const made = programsAhead({
    context: open, specs: [[QUAD_VS, CELL_FS], [QUAD_VS, BALL_FS]],
    furnish: ([cellP, ballP]) => {
      P = { cell: { p: cellP.prog, at: cellP.u }, ball: { p: ballP.prog, at: ballP.u } }; stats.programs = 2;
      return [bakeStep, furnish, ...rehearsals.map(rehearse)];
    },
  });
  const anew = () => { cellOf = cellStamp = was = null; made.forget(); };
  /** The canvas and its context are let go of (rooms.js): the next picture opens others. */
  function letGo() { anew(); cv.remove(); cv = gl = P = T = fence = null; side = 0; shown = false; }
  function open() {
    if (gl) return askBack(gl);
    if (typeof document === 'undefined' || !under || !under.parentElement) return null;
    cv = document.createElement('canvas');
    cv.className = 'clocks clocks-gl clocks-ball'; cv.setAttribute('aria-hidden', 'true'); cv.hidden = true;
    // (kept between pictures: the page's probe of what is shown looks when it has time. Where it is taken, as an iPad does with a page that was put away, the scrolls are laid until it is given back)
    gl = askKinds(openContext(cv, 'clocks ball', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true }, {
      isUsed: () => shown, letGo, again: ready, lost() { shown = false; cv.hidden = true; if (fence) fence.onContextLost(); anew(); }, back: anew,
    }));
    return gl;
  }
  function furnish() {
    const tex = (min, mag, wrap) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); setTexParams(gl, gl.TEXTURE_2D, min, mag, wrap); return t; };
    T = { vao: gl.createVertexArray(), fbo: gl.createFramebuffer(), scroll: tex(gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE), spine: tex(gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE), pose: tex(gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE), kind: tex(gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE), grid: tex(gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE), cell: null, small: null, smallFbo: gl.createFramebuffer(), smallW: 0, smallH: 0, tex };
    fillScrollTextures(gl, T.scroll, T.spine);
    srgb = probeFormat(gl, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE);
    under.parentElement.insertBefore(cv, under.nextSibling);
    fence = createGpuFenceTracker(gl);
  }
  /** The surface's cell; the ball four pixels wide on the hidden canvas; and the same through the smaller picture. */
  const rehearsals = [(o) => { drawCell(o, (kBuf = packKinds(o.kinds, true, kBuf)), 0, 0); }, picture, (o) => { makeSmall(4, 4); picture({ ...o, part: 0.5 }); }];
  const rehearse = (draw) => () => {
    const now = scrolls();
    if (!now || !lay(now.set)) return;
    sizeCanvas(cv, 4, 4);
    draw({ ...now, W: 4, H: 4, dpr: 1, G: { chartId: RIEMANN_ID, riemannView: I3, Rpx: 2, stereoR: 1, cx: 2, cy: 2, W: 4, H: 4 }, V: [1, 0, 0, 0, 1, 0], still: true, ground: [0, 0, 0], shutter: 0, at: 0 });
    forget();
  };
  /** The cell of this set of scrolls, on the card. */
  function lay(set) {
    if (cellOf === set) return !!cell;
    cellOf = set; cell = flatCell(set); cellStamp = null; was = null; stats.cells++;
    if (!cell) return false;
    const rows = Math.max(1, Math.ceil(cell.poses.length / POSES)), px = new Float32Array(8 * POSES * rows);
    cell.poses.forEach((p, i) => px.set(p, 8 * i));
    gl.bindTexture(gl.TEXTURE_2D, T.pose); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 2 * POSES, rows, 0, gl.RGBA, gl.FLOAT, px);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 2);
    gl.bindTexture(gl.TEXTURE_2D, T.grid); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16UI, cell.n, cell.n, 0, gl.RGBA_INTEGER, gl.UNSIGNED_SHORT, cell.grid);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    // the cell's picture: forty of its points to a scroll's reach, and never more than a thousand a side
    let s = 128; const want = (40 * Math.max(Math.hypot(cell.a[0], cell.a[1]), Math.hypot(cell.b[0], cell.b[1]))) / cell.r;
    while (s < want && s < 1024) s *= 2;
    if (s !== side || !T.cell || T.periodic !== cell.periodic) {
      if (T.cell) gl.deleteTexture(T.cell);
      side = s; T.periodic = cell.periodic; T.cell = T.tex(gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, cell.periodic ? gl.REPEAT : gl.CLAMP_TO_EDGE);
      setAnisotropy(gl, gl.TEXTURE_2D, gl.getExtension('EXT_texture_filter_anisotropic'), 8);
      gl.texImage2D(gl.TEXTURE_2D, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, s, s, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    return true;
  }
  /** What both programs are told of the scrolls. */
  function tell(p, o) {
    gl.useProgram(p.p);
    const at = p.at;
    gl.uniform1i(at.uScroll, bindTex2D(gl, T.scroll, 0));
    gl.uniform1i(at.uPose, bindTex2D(gl, T.pose, 1));
    gl.uniform1i(at.uKind, bindTex2D(gl, T.kind, 2));
    gl.uniform1i(at.uGrid, bindTex2D(gl, T.grid, 3));
    if (at.uSpine !== undefined) gl.uniform1i(at.uSpine, bindTex2D(gl, T.spine, 5));
    gl.uniform2f(at.uO, cell.o[0], cell.o[1]); gl.uniform2f(at.uA, cell.a[0], cell.a[1]); gl.uniform2f(at.uB, cell.b[0], cell.b[1]);
    gl.uniform1f(at.uN, cell.n); gl.uniform1f(at.uTotal, SCROLL.total);
    const gr = o.ground[0] / 255, gg = o.ground[1] / 255, gb = o.ground[2] / 255;
    gl.uniform3f(at.uGround, gr, gg, gb);
    const t0 = o.dark ? 1 : 20 / 255, t1 = o.dark ? 1 : 30 / 255, t2 = o.dark ? 1 : 45 / 255;
    tintBuf[0] = t0; tintBuf[1] = t1; tintBuf[2] = t2;
    groundLBuf[0] = lightIn(gr); groundLBuf[1] = lightIn(gg); groundLBuf[2] = lightIn(gb);
    gl.uniform3fv(at.uTint, tintBuf); gl.uniform3fv(at.uGroundL, groundLBuf);
    // (the strengths as a canvas keeps them, in 255ths: the same colours to the last bit as in the other charts)
    gl.uniform1f(at.uEmpty, Math.round(255 * CLOCK_FAINT) / 255); gl.uniform1f(at.uLineA, (o.dark ? 107 : 128) / 255); gl.uniform1f(at.uSrgb, srgb ? 1 : 0);
  }
  const hide = () => { if (cv && shown) { cv.hidden = true; shown = false; } forget(); taps = steps = 0; };
  /** The smaller picture of a fast stroke. */
  function makeSmall(sw, sh) {
    if (T.small) gl.deleteTexture(T.small);
    T.small = T.tex(gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE); T.smallW = sw; T.smallH = sh;
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, sw, sh);
    attachTex2D(gl, T.smallFbo, T.small);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  /** The way from the picture before to `now`: the ball's turn (null: no ball, or nothing before it), the disc's spin and slide, from its middle
   *  to the place that a zoom was made about (mx, my: a thousand times in the middle is half a million px outside the picture, and goes by
   *  thousands of px in a frame while that place stands) or, of a picture that a hand takes along whole (place-hand.js), that way itself
   *  (px, py), and how far a place of the picture goes in it, css px. The blur comes on by
   *  degrees, as the sphere's does: none at a pixel and a half of it, all of it from three on. */
  function wayTo(now, o) {
    way.turn = null; way.spin = way.dx = way.dy = way.grown = way.mx = way.my = way.px = way.py = way.far = 0;
    if (!(o.shutter > 0 && was && was.chart === now.chart && was.flip === now.flip && was.sr === now.sr && was.w === now.w && was.h === now.h)) return way;
    const { W, H } = o, spin = way.spin = Math.atan2(now.s * was.c - now.c * was.s, now.c * was.c + now.s * was.s);
    const cs = Math.cos(spin), sn = Math.sin(spin);
    const dx = way.dx = now.x - (cs * was.x - sn * was.y);
    const dy = way.dy = now.y - (sn * was.x + cs * was.y);
    // (on the inverted plane Play goes on the plane, and far out brings it back by whole cells, play-laps.js: a leap that is no motion)
    if (o.G.chart === 'inverted' && Math.hypot(dx, dy) > LEAP) return way;
    const grown = now.Rpx / was.Rpx, by = 1 - 1 / grown;
    way.grown = Math.log(grown);
    if (Math.abs(by) > 1e-9) { way.mx = (was.mx - now.mx) / by; way.my = (was.my - now.my) / by; } else { way.px = now.mx - was.mx; way.py = now.my - was.my; }
    const zoomed = radialTravelPx(way.grown, now.Rpx, now.mx, now.my, W, H, -way.mx, -way.my) + Math.hypot(way.px, way.py);
    let far;
    if (now.chart === PROJ_ID) {
      const seen = Math.min(1, (0.5 * Math.hypot(W, H)) / now.Rpx);       // (how much of the disc's radius the picture holds)
      far = (Math.hypot(dx, dy) * now.Rpx) / now.sr + Math.abs(spin) * now.Rpx * seen + zoomed;
      // (a leap is no motion: a new view, a reset)
      if (!(far > 1.5 && Math.abs(spin) < 0.7 && Math.abs(way.grown) < 0.4 && far < 0.8 * Math.hypot(W, H))) far = 0;
    } else {
      const turn = way.turn = turnFrom(was.R, now.R);
      const slide = Math.hypot(dx, dy) + Math.abs(spin) * now.sr;
      // (what the plane goes by itself is told by the largest scale that it has: on the inverted plane that is far outside of the picture, and there it goes by what the picture has)
      far = riemannTurnPx(o.G, was.R, W, H) + (isInverted(o.G) ? Math.hypot(dx, dy) * seenScale(o.G) + Math.abs(spin) * invertedAt(o.G).past : (2 * slide * now.Rpx) / now.sr) + zoomed;
      if (!(far > 1.5 && Math.hypot(...turn) < 0.7 && Math.abs(spin) < 0.7 && Math.abs(way.grown) < 0.4)) far = 0;
    }
    way.far = far;
    return way;
  }
  /** How long the fronts' own motion stands open, in seconds: what the page says, else the time since the picture before, where a front moved in it. */
  function openFor(o) {
    const N = o.kinds.length;
    let phMoved = true;
    if (!Number.isFinite(o.open) && !o.still) {
      phMoved = false;
      if (was && !was.still && wasPhLen === N) {
        for (let v = 0; v < N; v++) if (wasPhBuf[v] !== o.kinds[v].ph) { phMoved = true; break; }
      }
    }
    return (o.still || !(o.shutter > 0)) ? 0
      : Number.isFinite(o.open) ? Math.max(0, o.open)
      : (phMoved && was && !was.still && o.at > was.at && o.at - was.at <= 200)
        ? (o.shutter >= 1 ? (o.at - was.at) / 1000 : Math.min((o.at - was.at) / 1000, o.shutter / 60))
        : 0;
  }
  /** The cell at this moment and its halves down to one point, on unit 4. true where it had to be drawn: the cell's picture is kept while the
   *  kinds, theme and ground are unchanged (every frame of still Scrolls, and paused Clocks). */
  function drawCell(o, k, dPhi, backA) {
    let sameCell = !!cellStamp && cellStamp.dark === o.dark && cellStamp.r === o.ground[0] && cellStamp.g === o.ground[1] && cellStamp.b === o.ground[2] && cellStamp.dPhi === dPhi && cellStamp.backA === backA && cellKindLen === k.length;
    if (sameCell) for (let i = 0; i < k.length; i++) if (cellKindBuf[i] !== k[i]) { sameCell = false; break; }
    if (sameCell) { bindTex2D(gl, T.cell, 4); return false; }
    gl.bindTexture(gl.TEXTURE_2D, T.kind); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, KIND_WIDE, o.kinds.length, 0, gl.RGBA, gl.FLOAT, k);
    tell(P.cell, o); gl.uniform1f(P.cell.at.uSide, side);
    if (P.cell.at.uDPhi !== undefined) gl.uniform1f(P.cell.at.uDPhi, dPhi);
    if (P.cell.at.uBackA !== undefined) gl.uniform1f(P.cell.at.uBackA, backA);
    if (P.cell.at.uBackB !== undefined) gl.uniform1f(P.cell.at.uBackB, 0);
    attachTex2D(gl, T.fbo, T.cell);
    gl.viewport(0, 0, side, side); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    bindTex2D(gl, T.cell, 4); gl.generateMipmap(gl.TEXTURE_2D);
    if (!cellKindBuf || cellKindBuf.length < k.length) cellKindBuf = new Float32Array(k.length);
    cellKindBuf.set(k); cellKindLen = k.length;
    if (!cellStamp) cellStamp = {};
    cellStamp.dark = o.dark; cellStamp.r = o.ground[0]; cellStamp.g = o.ground[1]; cellStamp.b = o.ground[2]; cellStamp.dPhi = dPhi; cellStamp.backA = backA;
    stats.cellDraws++;
    return true;
  }
  /** The disc's radius so far back on the way from the picture before, css px. */
  const radiusAt = (now, back) => (back ? now.Rpx * Math.pow(was.Rpx / now.Rpx, back) : now.Rpx);
  /** Where the picture stood at the beginning of the exposure, its middle and its end (`from` and `to`: how far back on the way), and the plane's slides: the chart's rows and the projective disc's middle, in VsBuf, TsBuf and MsBuf; and
   *  of the ball (`near`: its record) how it has turned and grown since, in turnsBuf and growBuf, told from the record's anchor. */
  function placeBall(now, from, to, near, H) {
    const Vs = VsBuf, Ts = TsBuf, pRaw = pRawBuf, { turn, spin, dx, dy } = way, about = near ? fromAnchor(near, now.mx + way.mx, H - now.my - way.my) : null;
    const baseAng = Math.atan2(now.s, now.c);
    for (let j = 0; j < 3; j++) {
      const back = j === 0 ? from : j === 1 ? 0.5 * (from + to) : to;
      const a = baseAng - back * spin, cb = Math.cos(a), sb = Math.sin(a), Rpx = radiusAt(now, back);
      Vs[4 * j] = cb; Vs[4 * j + 1] = sb; Vs[4 * j + 2] = now.flip; Vs[4 * j + 3] = Rpx;
      if (near) {
        const g = back ? Math.expm1(back * way.grown) : 0;
        for (let i = 0; i < 3; i++) turnsBuf[3 * j + i] = back ? turn[i] * back * now.Rpx : 0;
        growBuf[3 * j] = g; growBuf[3 * j + 1] = back * way.px - g * about[0]; growBuf[3 * j + 2] = back * way.py - g * about[1];
      } else { const less = 1 - Rpx / now.Rpx; MsBuf[2 * j] = now.mx + less * way.mx - back * way.px; MsBuf[2 * j + 1] = now.my + less * way.my - back * way.py; }
      let tx = now.x, ty = now.y;
      if (back) {
        const csb = Math.cos(back * spin), snb = Math.sin(back * spin);
        const qx = now.x - back * dx, qy = now.y - back * dy;
        tx = csb * qx + snb * qy;
        ty = -snb * qx + csb * qy;
      }
      // (on the ball at the anchor's place of the plane)
      if (near) { tx -= near.w0[0]; ty -= near.w0[1]; }
      pRaw[2 * j] = -(cb * tx + sb * ty);
      pRaw[2 * j + 1] = -now.flip * (cb * ty - sb * tx);
    }
    // Fold periodic lattice translation in Float64 so long Play/drag runs keep full Float32 precision in the shader.
    let fx = 0, fy = 0;
    if (cell.periodic) {
      const u2 = cell.Li[0] * (pRaw[4] - cell.o[0]) + cell.Li[1] * (pRaw[5] - cell.o[1]);
      const v2 = cell.Li[2] * (pRaw[4] - cell.o[0]) + cell.Li[3] * (pRaw[5] - cell.o[1]);
      const mi = Math.floor(u2), mj = Math.floor(v2);
      fx = mi * cell.a[0] + mj * cell.b[0];
      fy = mi * cell.a[1] + mj * cell.b[1];
    }
    for (let j = 0; j < 3; j++) { Ts[2 * j] = pRaw[2 * j] - fx; Ts[2 * j + 1] = pRaw[2 * j + 1] - fy; }
  }
  const canDraw = (now = false) => { noteUse(gl); return !!made.ask(ready, now === true) && !gl.isContextLost(); };
  function draw(o) {
    const { W, H, dpr, G } = o, w = Math.round(W * dpr), h = Math.round(H * dpr);
    if (!G || (G.chartId !== PROJ_ID && G.chartId !== RIEMANN_ID) || !(w > 2 && h > 2) || !canDraw() || !lay(o.set)) return false;
    fence.poll();
    sizeCanvas(cv, w, h);
    // (the smaller picture of a fast stroke: made here, with the canvas, and not in the stroke)
    const sw = Math.ceil(SMALLER * w), sh = Math.ceil(SMALLER * h);
    if (scaleOf(w, h, TAPS, dpr, 2) < 1 && (T.smallW !== sw || T.smallH !== sh)) makeSmall(sw, sh);
    picture(o);
    fence.push();
    frameSeq += 1; stats.frames++;
    if (!shown) { cv.hidden = false; shown = true; }
    return true;
  }
  /** The ball on the canvas as it is laid and sized. `o.part`: through the smaller picture, drawn at that part of the canvas's size (the rehearsal's). */
  function picture(o) {
    const { W, H, dpr, G, V } = o, w = cv.width, h = cv.height, chartId = G.chartId;
    gl.bindVertexArray(T.vao); gl.disable(gl.BLEND);
    // -- the disc (Riemann's sphere or the projective disc)
    const isProj = chartId === PROJ_ID, sr = isProj ? G.projR : G.stereoR;
    const now = { chart: chartId, R: G.riemannView, Rpx: G.Rpx, c: V[0], s: V[3], flip: V[0] * V[4] - V[1] * V[3] < 0 ? -1 : 1, x: V[2], y: V[5], mx: G.cx, my: H - G.cy, sr, w, h, still: !!o.still };
    const { far } = wayTo(now, o), openSec = openFor(o), N = o.kinds.length;
    let open = 0, soft = 0, cut = nowCutDefault;
    const period = o.period > 0 ? o.period : (o.set?.period > 0 ? o.set.period : 6);
    const dPhi = openSec > 0 ? openSec / period : 0;
    const maxScale = isProj ? now.Rpx / sr : isInverted(G) ? seenScale(G) : (2 * now.Rpx) / sr;
    const frontFar = dPhi > 0 ? 2 * dPhi * SCROLL.total * cell.r * maxScale : 0;
    const openPhi = dPhi > 0 ? Math.min(1, o.shutter) : 0;
    let openScale = 1, activeFront = false;
    if (far) {
      // (the soft end reaches no further back than the picture really came, and after a rest there is none)
      open = Math.min(1, o.shutter, (far - 1.5) / 1.5);
      const effFar = Math.max(far, frontFar);
      const prevEff = o.at - was.at <= 60 ? Math.max(was.far || 0, was.frontFar || 0) : 0;
      soft = softEnd(effFar, o.shutter, prevEff, Math.min(W, H));
      cut = momentsOf(effFar, open, soft);
      openScale = open > 0 ? openPhi / open : 1;
      activeFront = frontFar > 0;
    } else if (frontFar > 0.25) {
      const prevFront = was && !was.still && o.at - was.at <= 200 ? (was.frontFar || 0) : 0;
      soft = softEnd(frontFar, o.shutter, prevFront, Math.min(W, H));
      cut = momentsOf(frontFar, openPhi, soft);
      activeFront = true;
    }
    const cellDPhi = !far && activeFront ? dPhi : 0, cellBackA = cellDPhi > 0 ? openPhi * (1 + soft) : 0;
    const newCell = drawCell(o, (kBuf = packKinds(o.kinds, o.still, kBuf)), cellDPhi, cellBackA);
    // (where it begins, its middle and its end; a picture that stands has all three here)
    const n = cut.light.length, from = far ? cut.at[0] : 0, to = far ? cut.at[n] : 0;
    const near = isProj ? null : ballOf(G);
    placeBall(now, from, to, near, H);
    tell(P.ball, o);
    const at = P.ball.at;
    if (near) { setBall(gl, at, near); gl.uniform3fv(at.uTurns, turnsBuf); gl.uniform3fv(at.uGrow, growBuf); gl.uniform1f(at.uFoot, H); } else gl.uniform2fv(at.uMid, MsBuf);
    const part = o.part || (far && T.small ? scaleOf(w, h, n, dpr, o.tier) : 1);
    const pw = part < 1 ? Math.min(T.smallW, Math.round(part * w)) : w, ph = part < 1 ? Math.min(T.smallH, Math.round(part * h)) : h;
    gl.uniform1i(at.uCell, 4); gl.uniform4f(at.uLi, cell.Li[0], cell.Li[1], cell.Li[2], cell.Li[3]);
    gl.uniform1f(at.uDpr, (dpr * pw) / w); gl.uniform1f(at.uStereo, sr); gl.uniform1f(at.uReach, cell.r); gl.uniform1f(at.uPeriodic, cell.periodic ? 1 : 0);
    gl.uniform1i(at.uChart, chartId);
    gl.uniform1i(at.uTaps, (far || activeFront) ? n : 0);
    if (at.uDPhi !== undefined) gl.uniform1f(at.uDPhi, activeFront ? dPhi : 0);
    const span = from > to ? from - to : 0;
    for (let i = 0; i < n; i++) lightBuf[i] = cut.light[i];
    for (let i = 0; i <= n; i++) {
      const v = cut.at[i];
      atBuf[i] = span > 0 ? 1 - (2 * (v - to)) / span : 0;
      backBuf[i] = activeFront ? v * openScale : 0;
    }
    gl.uniform1fv(at.uLight, lightBuf); gl.uniform1fv(at.uAt, atBuf);
    if (at.uBack !== undefined) gl.uniform1fv(at.uBack, backBuf);
    gl.uniform4fv(at.uV, VsBuf); gl.uniform2fv(at.uT, TsBuf);
    if (part < 1) gl.bindFramebuffer(gl.FRAMEBUFFER, T.smallFbo);
    gl.viewport(0, 0, pw, ph); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.activeTexture(gl.TEXTURE0);
    if (part < 1) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.smallFbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      gl.blitFramebuffer(0, 0, pw, ph, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    lastPasses = newCell ? 2 : 1;
    // (told as the number of sharp pictures, three quarters of a pixel apart, that would give the same smear: the meter of
    // ghosts asks how far apart they stand. At any pace: a moment here is a smear itself and leaves no gap. Held to 96, as
    // the shutters of separate pictures are, a glide of 80 px a step and more was counted as a comb, every frame a ghost)
    was = { ...now, far, frontFar, at: o.at }; steps = far ? 1 + soft : 0; taps = far ? Math.max(6, Math.ceil((far * open * steps) / 0.75)) : 0; stats.moments = n; stats.scale = pw / w;
    if (!wasPhBuf || wasPhBuf.length < N) wasPhBuf = new Float64Array(N);
    for (let v = 0; v < N; v++) wasPhBuf[v] = o.kinds[v].ph;
    wasPhLen = N;
  }
  function forget() { was = null; wasPhLen = 0; }
  function getGpuMetrics() {
    if (!shown || !gl || !fence) return null;
    const m = fenceMetrics('clocks-ball-gl', fence, frameSeq);
    m.fboPasses = m.drawCalls = lastPasses; m.totalCompiles = m.compiles = stats.programs; m.shutTaps = taps;
    m.renderW = cv.width; m.renderH = cv.height;
    return m;
  }
  return { prepare: canDraw, draw, hide, forget, isShown: () => shown, taps: () => taps, steps: () => steps, getGpuMetrics, stats: () => ({ ...stats, side, copies: cell ? cell.copies : 0, poses: cell ? cell.poses.length : 0, n: cell ? cell.n : 0, crowd: cell ? cell.crowd : 0, srgb }) };
}
