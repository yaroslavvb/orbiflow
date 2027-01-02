// The map of carry.js as a picture of one cell, for the card: at each place of the cell, where it goes in the plane.
import { apply, sum } from '../mini/math.js';
import { groundOf } from './net.js';
import choices from './choices.json' with { type: 'json' };
import { PLANES, bestNet, mirrorsOf, pointIn, settle, stop, straightOf, strain, valuesOf } from './carry.js';

/** The cell as the picture has it: the map of the geometry about its middle that keeps angles. */
const flat = (G, [x, y, z]) => (G.kind === 'E' ? [x, y] : [x / (1 + z), y / (1 + z)]);
function boxOf({ G, local, vertices, walls, kind }) {
  const at = vertices.map((v) => { const p = apply(local, v); return v.ideal ? [p[0] / p[2], p[1] / p[2]] : flat(G, p); });
  vertices.forEach((v, i) => { const w = vertices[(i + 1) % vertices.length]; if (kind === 'S' && !v.ideal) for (const t of [0.25, 0.5, 0.75]) at.push(flat(G, apply(local, G.mix(v, w, t)))); });
  if (kind === 'S' && vertices.length < 3) at.push(...[[-1, -1], [1, 1]].map((p) => p.map((x) => x * Math.tan(Math.max(...walls.map((w) => w.distance)) / 2) * 1.5)));
  const low = [0, 1].map((i) => Math.min(...at.map((p) => p[i]))), high = [0, 1].map((i) => Math.max(...at.map((p) => p[i])));
  const size = Math.max(high[0] - low[0], high[1] - low[1]) * 1.02;
  return { x: (low[0] + high[0] - size) / 2, y: (low[1] + high[1] - size) / 2, size };
}

/** Everything about a surface under one of the two planes, made once: the net and the settled map. */
const made = new WeakMap();
export function carried(scene, kind) {
  if (!made.has(scene)) made.set(scene, {});
  const own = made.get(scene);
  if (!(kind in own)) {
    const plane = PLANES[kind], best = scene.vertices.length || scene.kind === 'S' ? bestNet(scene, plane, choices[scene.sig]?.[kind]) : null;
    if (best) {
      const fine = best.net.flags.length > 60 ? 8 : best.net.flags.length > 6 ? 16 : 32;
      const w = settle(scene, best.net, plane, fine, 600), settled = w.at.slice(), straight = straightOf(w);
      w.at.set(straight);
      const before = strain(w);
      w.at.set(settled);
      const most = stop(w);
      own[kind] = { ...best, w, straight, settled: w.at.slice(), most, before, strain: strain(w) };
    } else own[kind] = null;
  }
  return own[kind];
}
export const carries = (scene, kind) => !!carried(scene, kind);

/**
 * That picture: N by N numbers of four, the place in the plane and how far this net has it from the straight one.
 * settled: 0 for the flat triangles as they are, 1 for the map after the averaging. What lies in a flag of the other side is
 * given beyond the mirror VC, so that a pattern with turns alone goes on over the sides of flags as in the plane (net.js, hands).
 */
export function bake(scene, kind, N, settled = 1) {
  const own = carried(scene, kind), { w, net } = own, { G, local, center, reach } = scene, box = boxOf(scene);
  const out = new Float32Array(4 * N * N), plane = PLANES[kind], over = mirrorsOf(plane.corners)[1];
  for (let i = 0; i < w.at.length; i++) w.at[i] = own.straight[i] + settled * (own.settled[i] - own.straight[i]);
  const { motions } = groundOf(scene), step = N / box.size;
  net.flags.forEach(({ corners, side }, f) => {
    const values = valuesOf(w, f), home = w.nodes.map((t) => (t[0] === w.n ? corners[0] : pointIn(G, corners, t)));
    const turned = values.map(([p, q]) => [over[0] * p + over[1] * q + over[2], over[3] * p + over[4] * q + over[5]]);
    const wide = Math.min(6, Math.max(...corners.map((c) => (G.kind === 'H' && -G.form(c, c) < 1e-6 ? 3 : G.dist(c, G.norm(corners.reduce(sum)))))));
    for (const g of motions) {
      if (G.kind !== 'S' && G.dist(apply(g, G.norm(corners.reduce(sum))), center) > (reach || 3) + wide + 0.5) continue;
      const at = home.map((p) => {
        const q = apply(local, apply(g, p));
        const c = -G.form(q, q) < 1e-7 * q[2] * q[2] && G.kind === 'H' ? [q[0] / q[2], q[1] / q[2]] : flat(G, q);
        return [(c[0] - box.x) * step - 0.5, (c[1] - box.y) * step - 0.5];
      });
      if (at.every((p) => p[0] < 0) || at.every((p) => p[1] < 0) || at.every((p) => p[0] > N) || at.every((p) => p[1] > N)) continue;
      const u = side > 0 ? values : turned;
      for (const [i, j, k] of w.cells) fill(out, N, at[i], at[j], at[k], u[i], u[j], u[k]);
    }
  });
  return { numbers: out, box };
}
function fill(out, N, a, b, c, p, q, r) {
  const all = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (!(Math.abs(all) > 1e-12) || Math.abs(all) > 1e9) return;
  const x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - 0.01)), x1 = Math.min(N - 1, Math.floor(Math.max(a[0], b[0], c[0]) + 0.01));
  const y0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - 0.01)), y1 = Math.min(N - 1, Math.floor(Math.max(a[1], b[1], c[1]) + 0.01));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const s = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / all, t = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / all;
    if (s < -1e-3 || t < -1e-3 || s + t > 1.001) continue;
    const i = 4 * (y * N + x);
    out[i] = p[0] + s * (q[0] - p[0]) + t * (r[0] - p[0]); out[i + 1] = p[1] + s * (q[1] - p[1]) + t * (r[1] - p[1]); out[i + 3] = 1;
  }
}
/** How much of the cell the picture covers, which has to be all of it. */
export const covered = (numbers) => { let n = 0; for (let i = 3; i < numbers.length; i += 4) n += numbers[i]; return (4 * n) / numbers.length; };
