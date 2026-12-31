// chart-carrier.js — how the pane's chart carries a point of the model to the screen, for the prints that lay points of
// their own there: the Clocks and the Scrolls (clocks-view.js), and what he drew (draw-view.js). The charts themselves are
// in chart.js, sphere-chart.js and euclid-chart.js.

import { unitPt } from './hyp.js';
import { deepProjectInto } from './hyp-deep-zoom.js';
import { projectSphereInto, isSheetChart } from './sphere-chart.js';
import { projectEuclidInto, isInverted, invertedAt } from './euclid-chart.js';
import { radialMost, radialScales } from './radial-chart.js';
import { isStripGeom, stripOut } from './strip-chart.js';
import { isRingGeom, ringMidway, ringRadiusAt, waistNear } from './ring-chart.js';
import { KLEIN_ID, UHP_ID, BAND_ID, RADIAL_ID, RIEMANN_ID, RING_ID, PROJ_ID } from './chart-ids.js';

/**
 * How a point of the picture's model goes to the screen, with nothing made on the way.
 *   put(P, x, out)   the place of the point P x (P a copy's matrix, x a point of the home copy): out[0], out[1] css
 *                    pixels, out[2] how many pixels a unit of length is there, out[3] how far in front of a limb the
 *                    point stands (negative: behind it). Gives 1 where the chart shows the point; 2 where it is
 *                    behind a limb, and then the place is the point of the limb it is hidden behind; 0 where the
 *                    chart has no place for it.
 *   space(P, x, t)   the point itself, into t
 *   pieces           the chart hides or tears: scrolls are drawn in pieces (see the head of this file)
 *   round            the chart goes all the way round the far point of the ball, the one opposite the eye: the stereographic one, which has it nowhere, for ever farther out, and the equal-area disc, whose whole rim it is. null elsewhere.
 *                    { cx, cy, R: how far from there the farthest place is laid; at: as `put`, but for a place however near to the far point; out(s, z): how far from the middle a point of the ball is, s from the axis of the eye and at the height z;
 *                    dot(o, r): `o`, as `at` told a place, is made that of a round dot there, r in radius (a length of the surface), its middle and its scale; false where none of it is in any picture. One that is no larger than `near`, px, stays;
 *                    far: what is nearer to the middle than this, px, is more than half a radian from the far point }
 *   limb             { cx, cy, R, k }: the circle a globe ends at, and how many pixels a unit of length has there at the most; or null
 *   peirce           the chart's geometry where it is Peirce's square, or null
 *   whole            the chart tears nothing, however long a stretch is in it: every one of the hyperbolic plane, and past 16 times the camera there (draw-ink.js)
 *   inverted         the inverted plane alone (euclid-chart.js, invertedAt), null elsewhere: { x, y, k, past }, where infinity stands and how near to the plane's origin the picture goes. `put` tells the plane's place as out[4] and out[5]
 *   reach(P, x, r, k) how far from its own place P x a scroll may reach on the screen, at most, where it reaches r in
 *                    the model and the chart has k pixels to a unit there. More than r k where the chart shows things
 *                    larger towards the middle: a scroll whose middle is r k outside the picture may still stand in it
 *                    with a good part of itself, and went out (and came in) in one frame while he zoomed (his note of
 *                    Fri 11 Dec 2026, 22:04: it "just appears and disappears").
 *   both(P, x, out)  a radial view alone (radial-chart.js), null elsewhere: it has two scales at a place, and presses a far copy to a
 *                    thin one along the radius. How many px a unit has there [along the radius, across it]; `put` tells the lesser, and these two as out[4] and out[5]
 *                    The geodesic strip (strip-chart.js) is told as one of them, whose first scale goes straight off its line: rim.way says that way, [right, down], the same at every
 *                    place, and there is no rim to be cut at
 *   swings           a stretch that is long on the surface may go far out of its way between its two ends: in those views, and on a tube's ring (ring-chart.js), where it may go all the way round
 *   tube             that ring alone, null elsewhere: { len, repeats, start }, what goes round it (ring-copies.js), and the place of its waist nearest to the pane's middle, [x, y], for where its own middle is nothing stands; and midway(a, b), where it shows the
 *                    middle of the straight way between two places
 *   number           what tells such a chart from another one beside its size and its place: the view's own number, or how much of the waist goes round the ring; '' elsewhere
 * The pane's own projections (chart.js, sphere-chart.js, euclid-chart.js), read once for the frame. null where the
 * pane has none of them.
 */
export function carrier(disc, kind) {
  const fine = (out) => Number.isFinite(out[0]) && Number.isFinite(out[1]) && Math.abs(out[0]) < 1e7 && Math.abs(out[1]) < 1e7;
  const t = [0, 0, 0];
  const at = (P, x) => { t[0] = P[0] * x[0] + P[1] * x[1] + P[2] * x[2]; t[1] = P[3] * x[0] + P[4] * x[1] + P[5] * x[2]; t[2] = P[6] * x[0] + P[7] * x[1] + P[8] * x[2]; };
  const space = (P, x, o) => { at(P, x); o[0] = t[0]; o[1] = t[1]; o[2] = t[2]; };
  const base = { put: null, space, pieces: false, round: null, limb: null, rim: null, peirce: null, both: null, swings: false, tube: null, number: '', inverted: null, reach: (P, x, r, k) => r * k };
  // (a point behind a limb: the point of the limb it is hidden behind)
  const hide = (out, cx, cy, R, x, y) => { const r = Math.sqrt(x * x + y * y); if (r > 1e-6) { out[0] = cx + (R * x) / r; out[1] = cy - (R * y) / r; } else { out[0] = cx + R; out[1] = cy; } return 2; };
  if (kind === 'H' && typeof disc.hypGeom === 'function') {
    const G = disc.hypGeom();
    // (a step s towards the middle makes things e^s larger at most: in the disc, in the half-plane, and, for the
    // larger of its two scales, which is k √z at the height z, in Klein's chart)
    const reach = (P, x, r, k) => {
      const far = k * (Math.exp(r) - 1);
      // (by the rim of the deep camera's Klein the frame is a near one, and its z not the chart's: k √z out of k alone)
      if (G.deep) return G.deep.mode === 3 ? Math.cbrt((k * k) / G.deep.kap) * (Math.exp(r) - 1) : far;
      return G.chartId === KLEIN_ID ? far * Math.sqrt(Math.max(1, P[6] * x[0] + P[7] * x[1] + P[8] * x[2])) : far;
    };
    let put;
    if (G.deep) {
      const pTmp = [0, 0, 1];
      put = (P, x, out) => {
        const x0 = x[0], x1 = x[1], x2 = x[2];
        const px = P[0] * x0 + P[1] * x1 + P[2] * x2, py = P[3] * x0 + P[4] * x1 + P[5] * x2;
        pTmp[0] = px; pTmp[1] = py; pTmp[2] = Math.sqrt(1 + px * px + py * py);
        deepProjectInto(G.deep, G.W, G.H, pTmp, out);
        out[3] = 1;
        return fine(out) ? 1 : 0;
      };
      return { ...base, uhp: false, rim: null, reach, put, whole: true };
    }
    if (G.chartId === UHP_ID) {
      const { cosA, sinA, S, cx, y0 } = G;
      put = Math.abs(sinA) < 1e-12 && cosA > 0
        ? (P, x, out) => {
          const x0 = x[0], x1 = x[1], x2 = x[2];
          const px = P[0] * x0 + P[1] * x1 + P[2] * x2, py = P[3] * x0 + P[4] * x1 + P[5] * x2;
          const d = Math.sqrt(1 + px * px + py * py) - py, k = S / (d > 1e-9 ? d : 1e-9);
          const ox = cx + k * px, oy = y0 - k;
          out[0] = ox; out[1] = oy; out[2] = k; out[3] = 1;
          return ox > -1e7 && ox < 1e7 && oy > -1e7 && oy < 1e7 ? 1 : 0;
        }
        : (P, x, out) => {
          const x0 = x[0], x1 = x[1], x2 = x[2];
          const px = P[0] * x0 + P[1] * x1 + P[2] * x2, py = P[3] * x0 + P[4] * x1 + P[5] * x2;
          const pz = Math.sqrt(1 + px * px + py * py);
          const rx = cosA * px - sinA * py, ry = sinA * px + cosA * py;
          const d = pz - ry, k = S / (d > 1e-9 ? d : 1e-9);
          const ox = cx + k * rx, oy = y0 - k;
          out[0] = ox; out[1] = oy; out[2] = k; out[3] = 1;
          return ox > -1e7 && ox < 1e7 && oy > -1e7 && oy < 1e7 ? 1 : 0;
        };
    } else if (G.chartId === KLEIN_ID) {
      const { cx, cy, Rpx } = G;
      put = (P, x, out) => {
        const x0 = x[0], x1 = x[1], x2 = x[2];
        const px = P[0] * x0 + P[1] * x1 + P[2] * x2, py = P[3] * x0 + P[4] * x1 + P[5] * x2;
        const z = Math.sqrt(1 + px * px + py * py), invZ = 1 / (z > 1 ? z : 1);
        const ox = cx + Rpx * px * invZ, oy = cy - Rpx * py * invZ;
        out[0] = ox; out[1] = oy; out[2] = (Rpx * invZ) / Math.sqrt(z > 1 ? z : 1); out[3] = 1;
        return ox > -1e7 && ox < 1e7 && oy > -1e7 && oy < 1e7 ? 1 : 0;
      };
    } else if (G.chartId === BAND_ID) {
      const { cx, cy, S, upright } = G;
      put = (P, x, out) => {
        const x0 = x[0], x1 = x[1], x2 = x[2];
        const px = P[0] * x0 + P[1] * x1 + P[2] * x2, py = P[3] * x0 + P[4] * x1 + P[5] * x2;
        const c = Math.hypot(1, py), bx = Math.asinh(px / c), by = Math.atan(py), k = S / c;
        const ox = upright ? cx - S * by : cx + S * bx;
        const oy = upright ? cy - S * bx : cy - S * by;
        out[0] = ox; out[1] = oy; out[2] = k; out[3] = 1;
        return ox > -1e7 && ox < 1e7 && oy > -1e7 && oy < 1e7 ? 1 : 0;
      };
    } else if (isStripGeom(G)) {
      const { cx, cy, Rpx, S, upright } = G;
      put = (P, x, out) => {
        at(P, x);
        const c = Math.sqrt(1 + t[1] * t[1]), along = S * Math.asinh(t[0] / c), off = S * Math.asinh(t[1]);
        const ox = upright ? cx - off : cx + along, oy = upright ? cy - along : cy - off;
        out[0] = ox; out[1] = oy; out[2] = S / c; out[3] = 1; out[4] = S; out[5] = S / c;
        return ox > -1e7 && ox < 1e7 && oy > -1e7 && oy < 1e7 ? 1 : 0;
      };
      const both = (P, x, out) => { at(P, x); out[0] = S; out[1] = S / Math.sqrt(1 + t[1] * t[1]); return out; };
      return { ...base, uhp: false, rim: { cx, cy, Rpx, klein: false, view: G, way: stripOut(G) }, reach: (P, x, r) => r * S, both, swings: true, number: G.ra, put, whole: true };
    } else if (isRingGeom(G)) {
      const { cx, cy, Rpx, rn } = G, grows = 1 + rn;
      put = (P, x, out) => {
        at(P, x);
        const c = Math.sqrt(1 + t[1] * t[1]), a = rn * Math.asinh(t[0] / c), r = ringRadiusAt(G, Math.atan(t[1]));
        out[0] = cx + r * Math.sin(a); out[1] = cy - r * Math.cos(a); out[2] = (r * rn) / c; out[3] = 1;
        return 1;
      };
      // (over a way s its scale grows to e^(s (1 + rn)) of what it is, at the most; and nothing of the ring is farther off than it is wide)
      return { ...base, uhp: false, reach: (P, x, r, k) => Math.min(2 * Rpx, (k * Math.expm1(grows * r)) / grows), swings: true, tube: { len: G.len, repeats: G.repeats, start: waistNear(G, G.W / 2, G.H / 2), midway: (a, b) => ringMidway(G, a, b) }, number: G.ra, put, whole: true };
    } else if (G.chartId === RADIAL_ID) {
      const { cx, cy, Rpx, rk, ra, rn } = G, two = [0, 0];
      put = (P, x, out) => {
        at(P, x); radialScales(rk, rn, Math.sqrt(t[0] * t[0] + t[1] * t[1]), two);
        const along = Rpx * two[0], across = Rpx * two[1], ox = cx + across * t[0], oy = cy - across * t[1];
        out[0] = ox; out[1] = oy; out[2] = along < across ? along : across; out[3] = 1; out[4] = along; out[5] = across;
        return ox > -1e7 && ox < 1e7 && oy > -1e7 && oy < 1e7 ? 1 : 0;
      };
      const both = (P, x, out) => { at(P, x); radialScales(rk, rn, Math.sqrt(t[0] * t[0] + t[1] * t[1]), out); out[0] *= Rpx; out[1] *= Rpx; return out; };
      return { ...base, uhp: false, rim: { cx, cy, Rpx, klein: false, view: G }, reach: (P, x, r) => { at(P, x); return r * Rpx * radialMost(rk, ra, Math.asinh(Math.sqrt(t[0] * t[0] + t[1] * t[1])), r); }, both, swings: true, number: ra, put, whole: true };
    } else {
      const { cx, cy, Rpx } = G;
      put = (P, x, out) => {
        const x0 = x[0], x1 = x[1], x2 = x[2];
        const px = P[0] * x0 + P[1] * x1 + P[2] * x2, py = P[3] * x0 + P[4] * x1 + P[5] * x2;
        const k = Rpx / (1 + Math.sqrt(1 + px * px + py * py));
        const ox = cx + k * px, oy = cy - k * py;
        out[0] = ox; out[1] = oy; out[2] = k; out[3] = 1;
        return ox > -1e7 && ox < 1e7 && oy > -1e7 && oy < 1e7 ? 1 : 0;
      };
    }
    return { ...base, uhp: G.chartId === UHP_ID, rim: G.chartId !== UHP_ID && G.chartId !== BAND_ID ? { cx: G.cx, cy: G.cy, Rpx: G.Rpx, klein: G.chartId === KLEIN_ID } : null, reach, put, whole: true };
  }
  if (kind === 'S' && typeof disc.sphereGeom === 'function') {
    const G = disc.sphereGeom(), chart = disc.sphereChart;
    if (chart === 'globe') {
      const R = G.Rpx, cx = G.cx, cy = G.cy;
      return {
        ...base, pieces: true, limb: { cx, cy, R, k: R },
        put: (P, x, out) => { at(P, x); out[2] = R; out[3] = t[2]; if (t[2] < 0) return hide(out, cx, cy, R, t[0], t[1]); out[0] = cx + R * t[0]; out[1] = cy - R * t[1]; return 1; },
      };
    }
    if (isSheetChart(chart)) {
      return { ...base, pieces: true, peirce: G, put: (P, x, out) => { at(P, x); projectSphereInto(G, t, out); out[3] = 1; return fine(out) ? 1 : 0; } };
    }
    if (chart === 'projdisc') {
      const R = G.Rpx, cx = G.cx, cy = G.cy;
      return {
        ...base, pieces: true, limb: { cx, cy, R, k: R },
        put: (P, x, out) => {
          at(P, x);
          if (t[2] < 0) { out[2] = R; out[3] = t[2]; return hide(out, cx, cy, R, t[0], t[1]); }
          const k = R / (1 + t[2]);
          out[0] = cx + k * t[0]; out[1] = cy - k * t[1]; out[2] = k; out[3] = t[2];
          return 1;
        },
      };
    }
    // (the two that go round the far point. `put` has no place for what stands close by it: on the one that is far off the picture, on the other in the last half px of its rim. Who lays what reaches over it asks `round`)
    const near = chart === 'lambert' ? -0.995 : -0.9995, disk = chart === 'lambert' ? { cx: G.cx, cy: G.cy, R: G.Rpx, k: 0.5 * G.Rpx } : null;
    // (a round dot gets small by the rim of the disc as by a globe's edge: so far from the edge it stands, by the disc's radius)
    const place = (o) => { projectSphereInto(G, t, o); o[3] = disk ? Math.sqrt(0.5 * (1 + t[2])) : 1; return Number.isFinite(o[0]) && Number.isFinite(o[1]) ? 1 : 0; };
    const R = disk ? G.Rpx : G.S * Math.sqrt((1 - near) / (1 + near)), out = disk
      ? (s, z) => { const l = Math.sqrt(s * s + z * z); return R * Math.sqrt((l - z) / (2 * l)); }
      : (s, z) => Math.min(R, G.S * (z < 0 ? (Math.sqrt(s * s + z * z) - z) / Math.max(s, 1e-12) : s / (Math.sqrt(s * s + z * z) + z)));
    const atFar = (P, x, o) => {
      at(P, x);
      if (t[2] >= near) return place(o);
      const r = out(Math.sqrt(t[0] * t[0] + t[1] * t[1]), t[2]), a = Math.atan2(t[1], t[0]);
      o[0] = G.cx + r * Math.cos(a); o[1] = G.cy - r * Math.sin(a); o[2] = disk ? disk.k : G.S / (1 + near); o[3] = disk ? Math.sqrt(Math.max(0, 0.5 * (1 + t[2]))) : 1;
      return 1;
    };
    // (a round dot of the ball is one on the stereographic map, too: by the far point a far larger one than its middle says, that stands farther out, and with that point in it, all that lies outside of a circle, far beside the picture)
    const dot = (o, r) => {
      const u = o[0] - G.cx, v = o[1] - G.cy, q = (Math.hypot(u, v) * Math.tan(0.5 * r)) / G.S;
      if (q > 0.95) return false;
      if (q > 0.125) { const k = 1 + (Math.min(1, 8 * q - 1) * q * q) / (1 - q * q); o[0] = G.cx + k * u; o[1] = G.cy + k * v; o[2] *= k; }
      return true;
    };
    const round = { cx: G.cx, cy: G.cy, R, out, at: atFar, dot: disk ? () => true : dot, near: disk ? Infinity : 0.25 * G.S, far: out(Math.sin(0.5), -Math.cos(0.5)) };
    return { ...base, pieces: true, limb: disk, round, put: (P, x, o) => { at(P, x); return t[2] < near ? 0 : place(o); } };
  }
  if (kind === 'E' && disc.euclidChart !== 'plane' && typeof disc.euclidGeom === 'function') {
    const G = disc.euclidGeom();
    if (G.chartId === RIEMANN_ID) {
      // (the plane on Riemann's sphere, seen as a globe: euclid-chart.js, projectEuclidInto, with the far side told apart)
      const R = G.riemannView, sr = G.stereoR, Rp = G.Rpx, cx = G.cx, cy = G.cy, inverted = isInverted(G) ? invertedAt(G) : null;
      return {
        ...base, inverted, whole: !!inverted, pieces: true, limb: { cx, cy, R: Rp, k: ((0.82 * Rp) / sr) * (1 + Math.hypot(R[2], R[5])) },
        put: (P, x, out) => {
          at(P, x);
          const ax = t[0] / sr, ay = t[1] / sr, a2 = ax * ax + ay * ay, inv = 1 / (1 + a2), qx = 2 * ax * inv, qy = 2 * ay * inv, qz = (1 - a2) * inv;
          const s0 = R[0] * qx + R[1] * qy + R[2] * qz, s1 = R[3] * qx + R[4] * qy + R[5] * qz, s2 = R[6] * qx + R[7] * qy + R[8] * qz;
          out[2] = ((2 * Rp) / sr) * inv * (0.82 + 0.18 * Math.max(0, s2)); out[3] = s2; if (inverted) { out[4] = t[0]; out[5] = t[1]; }
          if (s2 < 0) return hide(out, cx, cy, Rp, s0, s1);
          out[0] = cx + Rp * s0; out[1] = cy - Rp * s1;
          return 1;
        },
      };
    }
    const ring = G.chartId === RING_ID ? G : null;
    // (the plane as a disc: its larger scale, across the way to the middle, at the nearest place the scroll reaches)
    const reach = G.chartId === PROJ_ID ? (P, x, r) => {
      at(P, x);
      return (r * G.Rpx) / Math.hypot(G.projR, Math.max(0, Math.hypot(t[0], t[1]) - r));
    } : base.reach;
    return { ...base, ring, reach, put: (P, x, out) => { at(P, x); projectEuclidInto(G, t, out); out[3] = 1; return fine(out) && out[2] > 0 ? 1 : 0; } };
  }
  if (kind === 'E') {
    // (the plane as it lies: a place and a scale, read off two points)
    const o = disc.toScreen([0, 0, 1]), e = disc.toScreen([1, 0, 1]);
    if (!o || !e) return null;
    const sc = e[0] - o[0];
    return { ...base, rigid: true, put: (P, x, out) => { at(P, x); out[0] = o[0] + sc * t[0]; out[1] = o[1] - sc * t[1]; out[2] = sc; out[3] = 1; return fine(out) ? 1 : 0; } };
  }
  return null;
}

/**
 * How far in front of the limb (`put`'s out[3]) the middle of a scroll that reaches r stands at least, on a globe of
 * the sphere, while any of it may show: a globe scroll fits inside this spherical cap, including the small
 * differences between its levels of detail. −Infinity on the other charts.
 */
export const capAt = (kind, limb, r) => (kind === 'S' && limb && r < 1.5 ? -Math.sin(Math.min(1.5, r * 1.02)) - 1e-6 : -Infinity);

/**
 * What a hand on the picture asks of its chart, C the carrier (or null) and `placeAt(x, y)` the pane's own way back from the screen:
 *   scaleAt(p)   how many px a unit has at the point p of the picture; 0 where the chart does not show it. In a radial view, which has two scales there, their mean, as Klein's disc tells it
 *   radial       null but in such a view: { middle: [x, y] of the picture, way: the geodesic strip's own (carrier, both), scalesAt(p): [along the radius, across it], placeAt, midway(a, b): where the middle of the straight way between two
 *                places is seen, [x, y] } (draw-hand.js). A tube's ring, which bends a line too, has the last two of them alone
 */
export function underHand(C, placeAt) {
  const I = [1, 0, 0, 0, 1, 0, 0, 0, 1], o = [0, 0, 0, 0], scalesAt = C?.both ? (p) => C.both(I, p, [0, 0]) : null, midway = (a, b) => { C.put(I, unitPt(a.map((v, i) => v + b[i])), o); return [o[0], o[1]]; };
  return {
    scaleAt: (p) => { if (!C || !C.put(I, p, o)) return 0; if (!scalesAt) return o[2]; const [a, b] = scalesAt(p); return Math.sqrt(a * b); },
    radial: scalesAt ? { middle: [C.rim.cx, C.rim.cy], way: C.rim.way ?? null, scalesAt, placeAt, midway } : C?.tube ? { placeAt, midway: C.tube.midway } : null,
  };
}

/** Is all of the ink of a copy outside of the picture, W by H, and a little more: ink that reaches r from the place p of the piece? T: the piece to the picture's plane, at: what `put` said of p, which stands before the limb. */
export function isOutside(C, T, p, at, r, W, H) {
  let rad = C.reach(T, p, r, at[2]);
  if (C.inverted) {
    // (there it comes no nearer to infinity than its farthest place does, and the other way it goes farther out than its scale says: without end where the plane's origin is in it)
    const { k, past } = C.inverted, far = Math.hypot(at[4], at[5]);
    if (k / (far + r) > past + 12) return true;
    rad = r < far ? (rad * far) / (far - r) : Infinity;
  }
  rad += 12;
  return at[0] + rad < 0 || at[0] - rad > W || at[1] + rad < 0 || at[1] - rad > H;
}
