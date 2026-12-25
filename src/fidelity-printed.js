// fidelity-printed.js — how many pixels of the Surface one texel of its print covers, on a printed figure that wears a picture.
//
// His note of Tue 22 Dec 2026, 12:02, of oo in the Surface: "it's actually quite blurry and pixelated". The page's own count
// said one pixel to a texel, sharp, where a texel lay over eleven: it knew the donut's picture alone (fidelity-torus.js). This
// reads the figure as gl3-printed.js draws it: its corners where they stand, and where each of them is read. A print that is a
// rule (skin-print.js) has no texels, and is not asked.
//
//   const read = createPrintMeter()
//   read(sample, W, H) -> { ppt, worstPpt } | null
//        sample: { vp, corners, stride, frame, size }: the camera; the corners of the figure's mesh as they stand, so many
//        numbers to each; the frame the pass draws (torus-print.js, updateRoll); the picture's side, texels. W, H: the canvas,
//        px. ppt: over the figure in sight, by area, across the way a texel is stretched most; worstPpt: 19 parts in 20 of it
//        are under that (its few most stretched triangles say nothing of what an eye sees)
//        or, of one that lies open and that a hand has slid or brought nearer: { lies, frame, size }, how it lies in the pane (printed-unfold.js, printFrame)
//
// Pure: no DOM, no GL.

import { apply, mul } from './hyp.js';
import { isDiscShape } from './printed-shapes.js';

/**
 * What lies open wears a picture of its tile, drawn for that as it lies there by itself, and not again under a hand that brings it nearer (page-open-hand.js). So many pixels of a canvas W wide one texel of it covers where it is
 * drawn largest: at the place of the pane that is nearest the middle of the disc or the globe.
 */
function openPpt({ lies: { kappa, pole, camera, x, y, shift }, frame: { shape: { view }, cell }, size }, W) {
  const R = (x * W) / 2, { reach = 0, lens = 1, pole: worn = 1 } = cell || {};
  if (!kappa) {
    // (from the picture's texels to the pixels, whichever way they are drawn out most)
    const [a, b, , c, d] = camera, [e, f, , g, h] = view, D = (e * h - f * g) * size / R, m = [(a * h - b * g) / D, (b * e - a * f) / D, (c * h - d * g) / D, (d * e - c * f) / D], s = m.reduce((t, v) => t + v * v, 0), det = m[0] * m[3] - m[1] * m[2];
    return Math.sqrt((s + Math.sqrt(Math.max(0, s * s - 4 * det * det))) / 2);
  }
  const off = [x, y].map((k, i) => (Math.max(-1, Math.min(1, shift[i])) - shift[i]) / k), r = Math.min(0.92, off[0] ** 2 + off[1] ** 2), long = kappa < 0 ? R : pole ? (R * (1 - r)) / 2 : R * Math.sqrt(1 - r);
  const read = (u) => {
    const q = apply(view, [2 * u, 0, 1 + kappa * u * u]), w = q[2] + 1 - kappa * u * u, p = [q[0] / w, q[1] / w], far = Math.hypot(...p);
    // (as the sheet is read: gl3-printed.js, sampleAt)
    const k = 0.47 * size * Math.abs(lens) * (worn ? 1 : 2 / (1 + far * far)) * (reach > 0 && far > 1e-6 ? (2 * Math.atanh(Math.min(0.99999, far))) / reach / far : 1) * (cell?.even ? 1 / Math.sqrt(1 + far * far) : 1);
    return p.map((v) => v * k);
  };
  const [from, to] = [read(-1e-3), read(1e-3)];
  return long / (Math.hypot(to[0] - from[0], to[1] - from[1]) / 4e-3);
}

/** How many triangles are looked at, about. */
const SEEN = 700;

/** Where corner i of the closed mesh is read, in texels; `k`: the first of the three numbers of its place, where it is read off a near copy. */
function reader({ shape, near, view, cell }, size, uv) {
  if (!isDiscShape(shape.id)) return (i) => { const p = apply(shape.view, [uv[2 * i], uv[2 * i + 1], 1]); return [size * p[0], size * p[1]]; };
  const { reach = 0, lens = 1 } = cell || {};
  const laid = (q, w) => {
    let x = q[0] / w, y = q[1] / w;
    const r = Math.hypot(x, y);
    if (reach > 0 && r > 1e-6) { const k = Math.min(1, (2 * Math.atanh(Math.min(0.99999, r))) / reach) / r; x *= k; y *= k; }
    return [size * (0.5 + 0.47 * lens * x), size * (0.5 - 0.47 * lens * y)];
  };
  if (near) return (i, k, M) => { const q = apply(M, [near.places[k], near.places[k + 1], near.places[k + 2]]); return laid(q, q[2] + 1); };
  return (i) => { const x = uv[2 * i], y = uv[2 * i + 1], r = x * x + y * y, q = apply(shape.view, [2 * x, 2 * y, 1 + r]); return laid(q, q[2] + 1 - r); };
}

/** Some of the triangles, nine numbers to each: its three corners, and the three places they are read at. */
function take({ frame, size }) {
  const { shape, near, view } = frame, { uv, tri } = shape.mesh.at(1), at = reader(frame, size, uv), step = 3 * Math.max(1, Math.round(tri.length / 3 / SEEN)), out = [];
  const add = (list, i, base, M) => { const c = [list[i], list[i + 1], list[i + 2]]; out.push(...c, ...c.flatMap((j) => at(j, base + 3 * j, M))); };
  if (near) for (const p of near.parts) { const M = mul(view, p.at); for (let i = p.first; i < p.first + p.count; i += step) add(near.tri, i, 3 * p.from, M); }
  else for (let i = 0; i < tri.length; i += step) add(tri, i, 0, null);
  return Float64Array.from(out);
}

/** The areas by how far a texel is stretched there, eight to an octave from a sixteenth of a pixel on. */
const BINS = 120, binOf = (far) => Math.max(0, Math.min(BINS - 1, Math.round(8 * (Math.log2(far) + 4)))), farOf = (bin) => 2 ** (bin / 8 - 4);

export function createPrintMeter() {
  const eye = new Float64Array(16), P = new Float64Array(6), bins = new Float64Array(BINS);
  let taken = new Float64Array(0), of = {}, W0 = 0, H0 = 0, reading = null;
  return (sample, W, H) => {
    if (!sample || !(W > 0 && H > 0 && sample.size > 0)) return null;
    if (sample.lies) { const ppt = openPpt(sample, W); return ppt > 0 && ppt < Infinity ? { ppt, worstPpt: ppt } : null; }
    const { vp, corners, stride, frame, size } = sample, same = of.shape === frame.shape && of.near === frame.near && of.view === frame.view && of.cell === frame.cell && of.size === size;
    let still = same && W === W0 && H === H0;
    for (let i = 0; still && i < 16; i++) still = eye[i] === vp[i];
    if (still) return reading;
    if (!same) { taken = take(sample); of = { shape: frame.shape, near: frame.near, view: frame.view, cell: frame.cell, size }; }
    eye.set(vp); W0 = W; H0 = H;
    // (a figure of the disc is laid the other way round: gl3-shaders.js, front)
    const front = isDiscShape(frame.shape.id) ? -1 : 1;
    let all = 0, sum = 0;
    bins.fill(0);
    triangle: for (let t = 0; t < taken.length; t += 9) {
      for (let c = 0; c < 3; c++) {
        const o = stride * taken[t + c], x = corners[o], y = corners[o + 1], z = corners[o + 2], w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
        if (!(w > 0)) continue triangle;
        P[2 * c] = (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w; P[2 * c + 1] = (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w;
        if (Math.abs(P[2 * c]) > 1 || Math.abs(P[2 * c + 1]) > 1) continue triangle;
      }
      const ux = (P[2] - P[0]) * W / 2, uy = (P[3] - P[1]) * H / 2, vx = (P[4] - P[0]) * W / 2, vy = (P[5] - P[1]) * H / 2, area = front * (ux * vy - uy * vx);
      const px = taken[t + 5] - taken[t + 3], py = taken[t + 6] - taken[t + 4], qx = taken[t + 7] - taken[t + 3], qy = taken[t + 8] - taken[t + 4], D = px * qy - py * qx;
      if (!(area > 0) || !(Math.abs(D) > 1e-12)) continue;
      // (from the picture to the screen: its longer stretch)
      const a = (ux * qy - vx * py) / D, b = (vx * px - ux * qx) / D, c = (uy * qy - vy * py) / D, d = (vy * px - uy * qx) / D, s = a * a + b * b + c * c + d * d, det = a * d - b * c;
      const far = Math.sqrt((s + Math.sqrt(Math.max(0, s * s - 4 * det * det))) / 2);
      all += area; sum += far * area; bins[binOf(far)] += area;
    }
    if (!(all > 0)) return (reading = null);
    let past = 0, k = 0;
    while (k < BINS - 1 && (past += bins[k]) < 0.95 * all) k++;
    return (reading = { ppt: sum / all, worstPpt: Math.max(farOf(k), sum / all) });
  };
}
