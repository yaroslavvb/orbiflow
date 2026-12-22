// render3d-lines.js — the lines and the markers of the 3D pane (render3d.js) as numbers: packed for the card, LINE_STRIDE of
// them for each segment and MARKER_STRIDE for each marker, and the segments laid on the screen for the labels that keep
// clear of them. Pure: no DOM, no GL.

import { INK, hexToRgb } from '../folding/palette.js';

export const LINE_STRIDE = 24;     // floats per line segment instance
export const MARKER_STRIDE = 10;   // floats per marker instance
const DASH_PERIOD = 0.055;         // default dash period, in units of the reference frame radius

/**
 * Pack polylines into per-segment instances: prev(3) a(3) b(3) next(3) rgba(4) [width, xray, sA, sB] [dashOn, dashPeriod].
 * prev === a / next === b marks a free end (round cap); otherwise the joint is shared out between the two segments.
 * sA, sB: arc length (world) at the two ends. Consecutive duplicate points and non-finite points are dropped.
 * A line of one point is a dot: one segment from it to itself.
 *   dashUnit   reference length for the default dash pattern (the frame radius)
 *   pxWorld    world length of one css px at zoom 1 (to keep dashes longer than the line is wide)
 * state = { data: Float32Array, pts: Float32Array, cum: Float32Array } is grown as needed; returns the segment count.
 */
export function packLines(lines, dashUnit, pxWorld, state) {
  state.xray = false;
  let cap = 0, longest = 0;
  for (const L of lines) {
    const k = L && L.points ? (L.points.length / 3) | 0 : 0;
    cap += k; if (k > longest) longest = k;
  }
  if (state.data.length < cap * LINE_STRIDE) state.data = new Float32Array(Math.max(cap * LINE_STRIDE, state.data.length * 2));
  if (state.pts.length < longest * 3) { state.pts = new Float32Array(longest * 3 * 2); state.cum = new Float32Array(longest * 2 + 1); }
  const data = state.data, P = state.pts, cum = state.cum;
  let o = 0;
  for (const L of lines) {
    if (!L || !L.points) continue;
    const src = L.points, n = (src.length / 3) | 0;
    const width = L.width == null ? 3 : +L.width, alpha = L.alpha == null ? 1 : +L.alpha;
    if (!(n > 0) || !(width > 0) || !(alpha > 0)) continue;
    const col = L.color || INK_RGB, xray = L.xray == null ? 0.35 : +L.xray;
    // distinct, finite points and cumulative length
    let k = 0;
    for (let i = 0, j = 0; i < n; i++, j += 3) {
      const x = src[j], y = src[j + 1], z = src[j + 2];
      if (!Number.isFinite(x + y + z)) continue;
      if (k > 0) {
        const dx = x - P[3 * k - 3], dy = y - P[3 * k - 2], dz = z - P[3 * k - 1], d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 1e-20) continue;
        cum[k] = cum[k - 1] + Math.sqrt(d2);
      } else cum[0] = 0;
      P[3 * k] = x; P[3 * k + 1] = y; P[3 * k + 2] = z; k++;
    }
    if (k === 0) continue;
    if (xray > 0) state.xray = true;
    let on = 0, period = 0;
    if (L.dashed) {
      const wWorld = width * pxWorld;
      period = Math.max(DASH_PERIOD * dashUnit, 3.2 * wWorld); on = Math.max(0.55 * period - wWorld, 0.02 * period);
      if (!(period > 0)) { on = 0; period = 0; }
    }
    const f0 = L.fade && L.fade[1] > L.fade[0] ? +L.fade[0] : 0, f1 = L.fade && L.fade[1] > L.fade[0] ? +L.fade[1] : 0;
    const segs = k === 1 ? 1 : k - 1;
    for (let i = 0; i < segs; i++) {
      const ib = k === 1 ? 0 : i + 1, ip = i > 0 ? i - 1 : i, inx = i + 2 < k ? i + 2 : ib;
      data[o] = P[3 * ip]; data[o + 1] = P[3 * ip + 1]; data[o + 2] = P[3 * ip + 2];
      data[o + 3] = P[3 * i]; data[o + 4] = P[3 * i + 1]; data[o + 5] = P[3 * i + 2];
      data[o + 6] = P[3 * ib]; data[o + 7] = P[3 * ib + 1]; data[o + 8] = P[3 * ib + 2];
      data[o + 9] = P[3 * inx]; data[o + 10] = P[3 * inx + 1]; data[o + 11] = P[3 * inx + 2];
      data[o + 12] = col[0]; data[o + 13] = col[1]; data[o + 14] = col[2]; data[o + 15] = alpha;
      data[o + 16] = width; data[o + 17] = xray; data[o + 18] = cum[i]; data[o + 19] = cum[ib];
      data[o + 20] = on; data[o + 21] = period; data[o + 22] = f0; data[o + 23] = f1;
      o += LINE_STRIDE;
    }
  }
  return o / LINE_STRIDE;
}

/** Pack markers ({ p, color, alpha, size, shape: 0 dot | 1 ring | 2 square, xray }) into instances: p(3) rgba(4) size shape xray. state.data is grown as needed. */
export function packMarkers(list, state) {
  if (state.data.length < list.length * MARKER_STRIDE) state.data = new Float32Array(Math.max(list.length * MARKER_STRIDE, 2 * state.data.length));
  const d = state.data;
  list.forEach((mk, i) => {
    const o = i * MARKER_STRIDE;
    d[o] = mk.p[0]; d[o + 1] = mk.p[1]; d[o + 2] = mk.p[2];
    d[o + 3] = mk.color[0]; d[o + 4] = mk.color[1]; d[o + 5] = mk.color[2]; d[o + 6] = mk.alpha;
    d[o + 7] = mk.size; d[o + 8] = mk.shape; d[o + 9] = mk.xray;
  });
}

/**
 * The packed line segments (packLines' data, `count` of them) on a W x H css-px canvas seen through pv (proj * view):
 * out.segs gets [ax, ay, bx, by, hw, weight] per segment — the ends in css px, hw = half the width, weight = alpha
 * (× 0.6 for a dashed line). A segment with an end behind the eye is left out. Returns the number written.
 */
export function projectSegments(data, count, pv, W, H, out) {
  if (!out.segs || out.segs.length < 6 * count) out.segs = new Float32Array(Math.max(6 * count, out.segs ? 2 * out.segs.length : 0));
  const s = out.segs;
  let k = 0;
  for (let i = 0, o = 0; i < count; i++, o += LINE_STRIDE) {
    const ax = data[o + 3], ay = data[o + 4], az = data[o + 5], bx = data[o + 6], by = data[o + 7], bz = data[o + 8];
    const aw = pv[3] * ax + pv[7] * ay + pv[11] * az + pv[15], bw = pv[3] * bx + pv[7] * by + pv[11] * bz + pv[15];
    if (!(aw > 1e-6 && bw > 1e-6)) continue;
    s[k] = ((pv[0] * ax + pv[4] * ay + pv[8] * az + pv[12]) / aw * 0.5 + 0.5) * W;
    s[k + 1] = (0.5 - (pv[1] * ax + pv[5] * ay + pv[9] * az + pv[13]) / aw * 0.5) * H;
    s[k + 2] = ((pv[0] * bx + pv[4] * by + pv[8] * bz + pv[12]) / bw * 0.5 + 0.5) * W;
    s[k + 3] = (0.5 - (pv[1] * bx + pv[5] * by + pv[9] * bz + pv[13]) / bw * 0.5) * H;
    s[k + 4] = 0.5 * data[o + 16];
    s[k + 5] = data[o + 15] * (data[o + 21] > 0 ? 0.6 : 1);
    if (!Number.isFinite(s[k] + s[k + 1] + s[k + 2] + s[k + 3])) continue;
    k += 6;
  }
  return k / 6;
}

export const INK_RGB = hexToRgb(INK);
