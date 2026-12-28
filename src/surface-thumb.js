// surface-thumb.js: a small picture of a drawing of a surface, for the key and its board (pure: bytes, no page, no GL).
//
// The stage has one WebGL picture, and it is the one in front. The board shows every drawing at once, each some
// sixty pixels across: they are drawn here, from the same mesh, by the same eye (the stage's home), in the same inks
// and with the same light (gl3-shaders.js, shade), a triangle at a time into a depth buffer. A drawing costs 5 to 15 ms once.

import { meshOf, rimsOf, seamsOf, homeEye, MODEL_R } from './surface-mesh.js';
import { RAIL } from './gl3-mesh.js';
import { lerp, smoothstep } from './gl-math.js';
import { CORD, SEAM } from './gl3-model.js';

/** Sixteen steps between nothing and all, spread over 4 x 4 parts. */
const FADES = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

/**
 * The picture of a drawing (surface-shapes.js): size x size pixels, RGBA, clear where the drawing is not.
 * inks: { front, back, mirror, cord } as the stage has them (each [r, g, b] from 0 to 1). over: how many times finer it is
 * drawn before it is brought down to size (its edges are smooth by that).
 */
export function thumbOf(shape, size, inks, over = 3) {
  const W = Math.max(1, Math.round(size)) * over, mesh = meshOf(shape), { pos, nrm, tri } = mesh, n = pos.length / 3;
  const { e, r, up } = homeEye(), s = (0.47 * W) / MODEL_R, half = W / 2;
  const l0 = [e[0] + 0.75 * up[0] - 0.5 * r[0], e[1] + 0.75 * up[1] - 0.5 * r[1], e[2] + 0.75 * up[2] - 0.5 * r[2]], ll = Math.hypot(l0[0], l0[1], l0[2]), L = [l0[0] / ll, l0[1] / ll, l0[2] / ll];
  const h0 = [L[0] + e[0], L[1] + e[1], L[2] + e[2]], hl = Math.hypot(h0[0], h0[1], h0[2]), H = [h0[0] / hl, h0[1] / hl, h0[2] / hl];
  const X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n), I = new Float32Array(n), S = new Float32Array(n);
  for (let i = 0, o = 0; i < n; i++, o += 3) {
    const px = pos[o], py = pos[o + 1], pz = pos[o + 2];
    X[i] = half + s * (r[0] * px + r[1] * py + r[2] * pz);
    Y[i] = half - s * (up[0] * px + up[1] * py + up[2] * pz);
    Z[i] = e[0] * px + e[1] * py + e[2] * pz;
    // (lit from the side it is seen from, as the stage lights it)
    let nx = nrm[o], ny = nrm[o + 1], nz = nrm[o + 2];
    const facing = nx * e[0] + ny * e[1] + nz * e[2];
    if (facing < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const wrap = 0.5 + 0.5 * (nx * L[0] + ny * L[1] + nz * L[2]), dim = lerp(1, 0.7, 1 - smoothstep(0, 0.42, Math.abs(facing)));
    I[i] = (0.6 + 0.46 * wrap) * dim;
    S[i] = Math.pow(Math.max(0, nx * H[0] + ny * H[1] + nz * H[2]), 48) * 0.16 * dim;
  }
  const depth = new Float32Array(W * W).fill(-Infinity), rgb = new Float32Array(3 * W * W), hit = new Uint8Array(W * W);
  const two = shape.sides === 2 && !shape.closed, front = inks.front, back = inks.back || inks.front, { left } = mesh;
  for (let k = 0; k < tri.length; k += 3) {
    const a = tri[k], b = tri[k + 1], c = tri[k + 2];
    const ax = X[a], ay = Y[a], bx = X[b], by = Y[b], cx = X[c], cy = Y[c];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue;
    // (y runs down the picture: a triangle that runs counter-clockwise for the eye has a negative area here)
    const base = two && area > 0 ? back : front;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(W - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5;
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5;
        const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area, w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area, w2 = 1 - w0 - w1;
        if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
        // (of an end that fades so many of a pixel's parts are drawn as there is of it left)
        if (left && w0 * left[a] + w1 * left[b] + w2 * left[c] < FADES[(y & 3) * 4 + (x & 3)]) continue;
        const z = w0 * Z[a] + w1 * Z[b] + w2 * Z[c], q = y * W + x;
        if (z <= depth[q]) continue;
        depth[q] = z; hit[q] = 1;
        const i = w0 * I[a] + w1 * I[b] + w2 * I[c], sp = w0 * S[a] + w1 * S[b] + w2 * S[c];
        rgb[3 * q] = base[0] * i + sp; rgb[3 * q + 1] = base[1] * i + sp; rgb[3 * q + 2] = base[2] * i + sp;
      }
    }
  }
  // the rims and the lines where it passes through itself: red, where the sheet does not hide them
  const red = inks.mirror || [0.85, 0.23, 0.2];
  const line = (pts, closed, rad, col = red) => {
    const R = Math.max(0.75 * over, rad * s), m = pts.length;
    for (let j = 0; j < (closed ? m : m - 1); j++) {
      const p = pts[j], q = pts[(j + 1) % m];
      const steps = Math.max(1, Math.ceil((s * Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])) / Math.max(1, R * 0.7)));
      for (let t = 0; t <= steps; t++) {
        const f = t / steps, wx = lerp(p[0], q[0], f), wy = lerp(p[1], q[1], f), wz = lerp(p[2], q[2], f);
        const cx = half + s * (r[0] * wx + r[1] * wy + r[2] * wz), cy = half - s * (up[0] * wx + up[1] * wy + up[2] * wz), cz = e[0] * wx + e[1] * wy + e[2] * wz + rad;
        for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(W - 1, Math.ceil(cy + R)); y++) for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(W - 1, Math.ceil(cx + R)); x++) {
          const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d2 = dx * dx + dy * dy;
          if (d2 > R * R) continue;
          const k = y * W + x, z = cz - rad * (d2 / (R * R));
          if (z <= depth[k]) continue;
          depth[k] = z; hit[k] = 1;
          const lit = 0.78 + 0.3 * (1 - d2 / (R * R));
          rgb[3 * k] = col[0] * lit; rgb[3 * k + 1] = col[1] * lit; rgb[3 * k + 2] = col[2] * lit;
        }
      }
    }
  };
  if (!(shape.ends && left)) for (const rim of rimsOf(mesh)) line(rim.points, true, shape.ends ? CORD : RAIL, shape.ends ? inks.cord || front : red);
  for (const seam of seamsOf(shape)) line(seam.points, seam.closed, SEAM);
  // down to size
  const N = W / over, out = new Uint8ClampedArray(4 * N * N), all = over * over;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let cr = 0, cg = 0, cb = 0, ca = 0;
    for (let v = 0; v < over; v++) for (let u = 0; u < over; u++) {
      const q = (y * over + v) * W + x * over + u;
      if (!hit[q]) continue;
      ca++; cr += rgb[3 * q]; cg += rgb[3 * q + 1]; cb += rgb[3 * q + 2];
    }
    const o = 4 * (y * N + x);
    if (!ca) continue;
    out[o] = (255 * cr) / ca; out[o + 1] = (255 * cg) / ca; out[o + 2] = (255 * cb) / ca; out[o + 3] = (255 * ca) / all;
  }
  return out;
}
