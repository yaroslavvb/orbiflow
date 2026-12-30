// fluid-spark-births.js — where the sparks of a step come up, how fast and in what colour: each packet of a jet or a well that
// throws some (jet-packets.js), scattered round its nozzle.

import { SPARK_N, SPARK_EMITTERS } from './fluid-shaders-sim.js';
import { onSheet } from './fluid-sheets.js';
import { sheetsOf } from './tc-inks.js';

/** `deps`: how the pool asks its engine (fluid-sparks-gl.js): the piece of surface and the box of its grid. */
export function createSparkBirths(deps) {
  // The sparks that wait for the next step, four numbers each: the place on the grid (0 to 1), 0 (its age), and its emitter and heading.
  const rows = new Float32Array(SPARK_N * 4);
  let waiting = 0;
  // ... and by emitter: how hard it throws, its sparks' colour and their radius
  const kick = new Float32Array(SPARK_EMITTERS);
  const tint = new Float32Array(SPARK_EMITTERS * 4);
  const size = new Float32Array(SPARK_EMITTERS);

  let seed = 0x2545F491;
  function rand() {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // Where the spark at hand comes up on the grid: written by the two below.
  const at = { u: 0, w: 0 };
  /** The place ox, oy (on the surface) from the nozzle at x0, y0 of the torus; false off a frieze's strip. */
  function onTorus(d, x0, y0, ox, oy) {
    const inv = d.inv;
    at.u = x0 + inv[0] * ox + inv[1] * oy;
    at.w = y0 + inv[2] * ox + inv[3] * oy;
    at.u -= Math.floor(at.u);
    if (d.frieze) return !(at.w < 0.05 || at.w > 0.95);
    at.w -= Math.floor(at.w);
    return true;
  }
  /** The same from the nozzle at x0, y0 of Poincaré's disc, on the sheet `s` of so many `sheets` where the piece has any (fluid-sheets.js); false outside the grid's box. */
  function onDisc({ domCx, domCy, domHx, domHy }, sheets, s, x0, y0, ox, oy) {
    const lam = 2 / Math.max(0.03, 1 - x0 * x0 - y0 * y0);
    const px = x0 + ox / lam;
    const py = y0 + oy / lam;
    at.u = (px - domCx) / (2 * domHx) + 0.5;
    at.w = (py - domCy) / (2 * domHy) + 0.5;
    const isIn = at.u > 0.004 && at.u < 0.996 && at.w > 0.004 && at.w < 0.996 && !(px * px + py * py > 0.98);
    if (sheets) [at.u, at.w] = onSheet(sheets, s, at.u, at.w);
    return isIn;
  }

  function spawn(pkt) {
    const d = deps.getDomain();
    if (!d || pkt.kind !== d.kind || d.kind === 'S') return;
    const e = pkt.sparkFrom | 0;
    if (!(e >= 0 && e < SPARK_EMITTERS)) return;
    const n = Math.min(64, pkt.sparks | 0);
    const rho = Number.isFinite(pkt.sparkRho) ? pkt.sparkRho : (pkt.dyeRadius || pkt.radius || d.splatRadius || 0.1);
    const spread = Number.isFinite(pkt.sparkSpread) ? pkt.sparkSpread : 0.5;
    const rgb = pkt.sparkTint || [1, 1, 1];
    kick[e] = Number.isFinite(pkt.sparkKick) ? pkt.sparkKick : 0;
    tint[4 * e] = rgb[0]; tint[4 * e + 1] = rgb[1]; tint[4 * e + 2] = rgb[2]; tint[4 * e + 3] = 1;
    size[e] = Number.isFinite(pkt.sparkSize) && pkt.sparkSize > 0 ? pkt.sparkSize : 0.19 * (pkt.radius || d.splatRadius || 0.1);
    // (the place on the grid's own plane where the ink is laid, jet-packets.js, inkPlaces, and the way its stream goes)
    const flat = d.kind === 'E';
    let x0, y0, v;
    if (flat) {
      if (!pkt.uv) return;
      [x0, y0] = pkt.inkUv || pkt.uv;
      v = pkt.v;
    } else {
      const c0 = pkt.copies && pkt.copies[0], q = c0 && (c0.ink || c0.q);
      if (!q) return;
      const k = 1 / (1 + q[2]);
      x0 = q[0] * k; y0 = q[1] * k; v = c0.v;
    }
    // (a well throws them outwards, all round)
    const th0 = !pkt.sparkRadial && v && Math.hypot(v[0], v[1]) > 1e-9 ? Math.atan2(v[1], v[0]) : null;
    const box = deps.getDomBox();
    const TWO_PI = 2 * Math.PI;
    for (let i = 0; i < n; i++) {
      if (waiting >= SPARK_N) break;
      const rr = rho * Math.sqrt(rand());
      const ph = TWO_PI * rand();
      const ox = rr * Math.cos(ph);
      const oy = rr * Math.sin(ph);
      let th = th0 === null ? ph : th0 + spread * (2 * rand() - 1);
      if (!(flat ? onTorus(d, x0, y0, ox, oy) : onDisc(box, sheetsOf(d), pkt.copies[0].s, x0, y0, ox, oy))) continue;
      th -= TWO_PI * Math.floor(th / TWO_PI);
      const o = 4 * waiting++;
      rows[o] = at.u;
      rows[o + 1] = at.w;
      rows[o + 2] = 0;
      rows[o + 3] = 8 * e + th;
    }
  }

  return { rows, kick, tint, size, spawn, count: () => waiting, forget() { waiting = 0; } };
}
