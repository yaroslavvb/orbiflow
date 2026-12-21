// clocks-view.js — Clocks and Scrolls on their shared canvas (clocks.js has what is drawn and why).
//
// A canvas of its own under the pattern's marks: every copy of the surface's piece that the picture shows gets its
// scroll, laid as an outline of points of the model and carried to the screen point by point (so a scroll far out in
// the disc is the disc's picture of a scroll, and one on the globe the globe's). Drawn at every frame while the print
// is up: all the empty scrolls, then the full parts, one path for each kind of copy, then the outlines.
//
// The count of copies under an assignment is the Jets' own (tc-kernel.js): the picture is carried into the piece's
// frame with the copy the middle stands on kept count of (tcViewInto), so that a pan across many tiles, or a switch
// to the Jets and back, changes no copy's colour or time.
//
// A scroll is drawn in one of two ways, by the chart (his notes of Fri 11 Dec 2026: 11:43, "I want to avoid this
// kind of sharp angles"; 11:54, on the globe of 2∗, "things are appearing and disappearing"):
//   whole    where the chart shows a scroll in one piece (the disc, the half plane, Klein's disc; the flat plane,
//            its projective disc and a frieze's ring): the outline as one smooth closed curve through its points,
//            and the full part as a stretch of that same curve, cut across at the two fronts.
//   pieces   where a chart hides a part of it or tears it (the globe's far side and the Riemann sphere's; the
//            stereographic chart's far pole; Peirce's square, which shows the sphere over and over in tiles turned
//            against one another): the band as the rungs of a ladder, each small four-sided piece drawn where the
//            chart puts it, cut off at a limb and laid in every tile. No scroll is left out because one of its
//            points is not shown.

import { apply3, mul3, invIso } from './tc-group.js';
import { createFigureAudit } from './figure-pop.js';
import { tcGroup, tcLocate, tcViewInto } from './tc-kernel.js';
import { isGeoStale } from './tree.js';
import { clockInk } from './ink-palette.js';
export { clockInk };
import { projectInto } from './chart.js';
import { deepProjectInto } from './hyp-deep-zoom.js';
import { projectSphereInto, s2ToPeirce, peirceVisibleTiles, PEIRCE_TILE, PEIRCE_K } from './sphere-chart.js';
import { projectSphereCompat, drawSphereDiscRim } from './sphere-draw.js';
import { projectEuclidInto, EUCLID_RING_COPIES } from './euclid-chart.js';
import { FRIEZE_PERIOD } from './euclidean.js';
const DEFAULT_RING_HALF = 0.5 * EUCLID_RING_COPIES * FRIEZE_PERIOD;
import { buildClocks, clockCopies, walkPlaces, clockPhase, clockBack, clockColour, fillRungs, fillShare, fillSweep, fillSweepBack, sweepRungs, emptyRgbOf, clockMixRgb, SCROLLS, CLOCK_NODES, CLOCK_PERIOD, CLOCK_DOT, CLOCK_WHOLE, CLOCK_EDGED, clockBody, clockEdge, clockRimRing, clockRimColor } from './clocks.js';
import { drawClockMesh, warmClockMesh, CLOCK_DOT_BATCH } from './clocks-mesh-gl.js';
import { isRingOrder } from './marks.js';
import { createClocksShutter } from './clocks-shutter-gl.js';
import { createBallPainter } from './clocks-ball-gl.js';
import { exposureSpan } from './chain-gl-geom.js';
import { softEnd } from './exposure.js';

/** Cached computed background colour lookup behind a canvas parent chain (shared with draw-view.js). */
export function createGroundBehind(canvas) {
  const grounds = {};
  const rgbs = {};
  return {
    get(dark) {
      const k = dark ? 'd' : 'l';
      if (grounds[k] === undefined) {
        let c = '';
        if (typeof getComputedStyle === 'function') {
          for (let el = canvas.parentElement; el && !c; el = el.parentElement) {
            const b = getComputedStyle(el).backgroundColor;
            if (b && b !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(b)) c = b;
          }
        }
        grounds[k] = c;
        const m = c.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/);
        rgbs[k] = m ? [+m[1], +m[2], +m[3]] : null;
      }
      return grounds[k];
    },
    rgb(dark) {
      this.get(dark);
      return rgbs[dark ? 'd' : 'l'];
    },
    clear() {
      for (const k of Object.keys(grounds)) delete grounds[k];
      for (const k of Object.keys(rgbs)) delete rgbs[k];
    },
  };
}

// What is drawn of a copy goes by its size on the screen alone (its reach, in css pixels), the same whether the
// picture stands or moves: his note of Fri 11 Dec 2026, 11:54, "when I'm scrolling things are appearing and
// disappearing", was also the copies that the first version left out while the picture moved.
const MOST = 2400;          // copies drawn at most
// (a scroll smaller than CLOCK_DOT, 4.2 px, is a round dot, one of CLOCK_WHOLE, 6 px, or more the scroll alone; its
// outline grows from nothing at 5 px to its whole strength at CLOCK_EDGED, 8.5 px: clocks.js, clockBody and clockEdge)
const DOT_FULL = 1.7;       // a dot is at its full strength from this size on, and fades away below it
const LEAST_PX = 0.5;       // nothing smaller than this is drawn, nor walked beyond: a dot is gone by here
const SIZES = 24;           // a canvas fills a path in one strength: the scrolls from CLOCK_DOT to CLOCK_EDGED are laid by size, in this many steps
const FLAT_PX = 14;         // a scroll smaller than this is drawn with straight sides: its points are under a pixel and a half apart
const FIT_PX = 48;          // a scroll smaller than this may be carried to the screen by six of its places (see `fit`)
const FIT_TOL = 0.3;        // ... where that puts a seventh place within this many pixels of where the chart does
const SLID_PX = 9;          // a scroll smaller than this, which that map bends by less than SLID_BEND of its reach, is laid as the
const SLID_BEND = 0.1;      // scroll's own outline, stretched and slid (under a pixel off at its tips, on a figure 18 pixels across at most)
const FADES = 16;           // how many strengths a dot can have
const WALK_PAD = 140;       // the copies are walked this far beyond the picture's edge, and down to WALK_LEAST of the least
const WALK_LEAST = 0.7;     // size drawn, so that the walk need not be made again until the picture has moved by REWALK_PX
const REWALK_PX = WALK_PAD / 2;
const UHP_PAD = 240;        // wider UHP walk margin cuts fast Play x16 rewalk frequency nearly in half while keeping 50% safety room (n-1213-085638)
const UHP_REWALK = UHP_PAD / 2;
const walkPad = (r, span, scale, side, basePad = WALK_PAD) => r * scale + basePad + Math.min(1.5 * side, 2 * (span || 0) * scale);
const CUT_ROOM = 1.4;       // where the walk stopped at MOST, dots are gone by this many times the largest size it left out
const AUDIT_PX = 2.5;       // a copy this large that one walk has and the next has not, in the picture, is counted (state().pops)
// At distance d on the Poincaré disc the local scale can grow by exp(d).
// Spend half the margin between the walk's smallest dot and a visible
// jump, leaving room for the next swipe frame. M[8] is cosh(d).
const DISC_REWALK_Z = Math.cosh(0.5 * Math.log(AUDIT_PX / (WALK_LEAST * LEAST_PX)));
// A walk stopped by MOST has only CUT_ROOM between its smallest retained
// centre and the drawing threshold. Refresh before an omitted dot can
// grow through it. For the Klein projection put() scales as z^(-3/2).
const CAPPED_DISC_Z = Math.cosh(Math.log(CUT_ROOM));
const CAPPED_KLEIN_Z = Math.cosh(Math.log(CUT_ROOM) * 2 / 3);
const TAU = 2 * Math.PI;
const css = (c, a = 1) => `rgba(${Math.round(255 * c[0])},${Math.round(255 * c[1])},${Math.round(255 * c[2])},${a})`;
const FULL_RUNS = SCROLLS.map((M) => Object.freeze([0, M.rl.length - 1]));
const onH = (q) => [q[0], q[1], Math.sqrt(1 + q[0] * q[0] + q[1] * q[1])];
const fix0 = (kind, q) => (kind === 'H' ? onH(q) : q);

/** Which of the scroll's outlines a scroll of this reach (css pixels) is drawn with: SCROLLS[1] (72 points along its line) down to SCROLLS[4] (12). */
const lodOf = (px) => (px > 48 ? 1 : px >= 9 ? 2 : px >= CLOCK_WHOLE ? 3 : 4);
/** Which of the SIZES steps a scroll of this reach is laid in, and the reach that stands for the step. */
const sizeOf = (px) => Math.max(0, Math.min(SIZES - 1, Math.floor((SIZES * (px - CLOCK_DOT)) / (CLOCK_EDGED - CLOCK_DOT))));
const sizePx = (b) => CLOCK_DOT + ((b + 0.5) * (CLOCK_EDGED - CLOCK_DOT)) / SIZES;

/**
 * How a point of the picture's model goes to the screen, with nothing made on the way.
 *   put(P, x, out)   the place of the point P x (P a copy's matrix, x a point of the home copy): out[0], out[1] css
 *                    pixels, out[2] how many pixels a unit of length is there, out[3] how far in front of a limb the
 *                    point stands (negative: behind it). Gives 1 where the chart shows the point; 2 where it is
 *                    behind a limb, and then the place is the point of the limb it is hidden behind; 0 where the
 *                    chart has no place for it.
 *   space(P, x, t)   the point itself, into t
 *   pieces           the chart hides or tears: scrolls are drawn in pieces (see the head of this file)
 *   limb             { cx, cy, R }: the circle a globe ends at, or null
 *   peirce           the chart's geometry where it is Peirce's square, or null
 *   reach(P, x, r, k) how far from its own place P x a scroll may reach on the screen, at most, where it reaches r in
 *                    the model and the chart has k pixels to a unit there. More than r k where the chart shows things
 *                    larger towards the middle: a scroll whose middle is r k outside the picture may still stand in it
 *                    with a good part of itself, and went out (and came in) in one frame while he zoomed (his note of
 *                    Fri 11 Dec 2026, 22:04: it "just appears and disappears").
 * The pane's own projections (chart.js, sphere-chart.js, euclid-chart.js), read once for the frame. null where the
 * pane has none of them.
 */
export function carrier(disc, kind) {
  const fine = (out) => Number.isFinite(out[0]) && Number.isFinite(out[1]) && Math.abs(out[0]) < 1e7 && Math.abs(out[1]) < 1e7;
  const t = [0, 0, 0];
  const at = (P, x) => { t[0] = P[0] * x[0] + P[1] * x[1] + P[2] * x[2]; t[1] = P[3] * x[0] + P[4] * x[1] + P[5] * x[2]; t[2] = P[6] * x[0] + P[7] * x[1] + P[8] * x[2]; };
  const space = (P, x, o) => { at(P, x); o[0] = t[0]; o[1] = t[1]; o[2] = t[2]; };
  const base = { put: null, space, pieces: false, limb: null, rim: null, peirce: null, reach: (P, x, r, k) => r * k };
  // (a point behind a limb: the point of the limb it is hidden behind)
  const hide = (out, cx, cy, R, x, y) => { const r = Math.sqrt(x * x + y * y); if (r > 1e-6) { out[0] = cx + (R * x) / r; out[1] = cy - (R * y) / r; } else { out[0] = cx + R; out[1] = cy; } return 2; };
  if (kind === 'H' && typeof disc.hypGeom === 'function') {
    const G = disc.hypGeom();
    // (a step s towards the middle makes things e^s larger at most: in the disc, in the half-plane, and, for the
    // larger of its two scales, which is k √z at the height z, in Klein's chart)
    const reach = (P, x, r, k) => {
      const far = k * (Math.exp(r) - 1);
      return G.chartId === 2 ? far * Math.sqrt(Math.max(1, P[6] * x[0] + P[7] * x[1] + P[8] * x[2])) : far;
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
        return Number.isFinite(out[0]) && Number.isFinite(out[1]) && Math.abs(out[0]) < 1e7 && Math.abs(out[1]) < 1e7 ? 1 : 0;
      };
      return { ...base, uhp: false, rim: null, reach, put };
    }
    if (G.chartId === 1) {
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
    } else if (G.chartId === 2) {
      const { cx, cy, Rpx } = G;
      put = (P, x, out) => {
        const x0 = x[0], x1 = x[1], x2 = x[2];
        const px = P[0] * x0 + P[1] * x1 + P[2] * x2, py = P[3] * x0 + P[4] * x1 + P[5] * x2;
        const z = Math.sqrt(1 + px * px + py * py), invZ = 1 / (z > 1 ? z : 1);
        const ox = cx + Rpx * px * invZ, oy = cy - Rpx * py * invZ;
        out[0] = ox; out[1] = oy; out[2] = (Rpx * invZ) / Math.sqrt(z > 1 ? z : 1); out[3] = 1;
        return ox > -1e7 && ox < 1e7 && oy > -1e7 && oy < 1e7 ? 1 : 0;
      };
    } else if (G.chartId === 4) {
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
    return { ...base, uhp: G.chartId === 1, rim: G.chartId !== 1 && G.chartId !== 4 ? { cx: G.cx, cy: G.cy, Rpx: G.Rpx, klein: G.chartId === 2 } : null, reach, put };
  }
  if (kind === 'S' && typeof disc.sphereGeom === 'function') {
    const G = disc.sphereGeom(), chart = disc.sphereChart;
    if (chart === 'globe') {
      const R = G.Rpx, cx = G.cx, cy = G.cy;
      return {
        ...base, pieces: true, limb: { cx, cy, R },
        put: (P, x, out) => { at(P, x); out[2] = R; out[3] = t[2]; if (t[2] < 0) return hide(out, cx, cy, R, t[0], t[1]); out[0] = cx + R * t[0]; out[1] = cy - R * t[1]; return 1; },
      };
    }
    if (chart === 'peirce') {
      return { ...base, pieces: true, peirce: G, put: (P, x, out) => { at(P, x); projectSphereInto(G, t, out); out[3] = 1; return fine(out) ? 1 : 0; } };
    }
    if (chart === 'projdisc') {
      const R = G.Rpx, cx = G.cx, cy = G.cy;
      return {
        ...base, pieces: true, limb: { cx, cy, R },
        put: (P, x, out) => {
          at(P, x);
          if (t[2] < 0) { out[2] = R; out[3] = t[2]; return hide(out, cx, cy, R, t[0], t[1]); }
          const k = R / (1 + t[2]);
          out[0] = cx + k * t[0]; out[1] = cy - k * t[1]; out[2] = k; out[3] = t[2];
          return 1;
        },
      };
    }
    if (chart === 'lambert') {
      const R = G.Rpx, cx = G.cx, cy = G.cy;
      return {
        ...base, pieces: true, limb: { cx, cy, R },
        put: (P, x, out) => {
          at(P, x);
          if (t[2] < -0.995) return 0;
          projectSphereCompat(G, t, out);
          out[3] = 1;
          return Number.isFinite(out[0]) && Number.isFinite(out[1]) ? 1 : 0;
        },
      };
    }
    // (stereographic: the point opposite the middle is nowhere, and what lies close to it is far off the picture)
    return { ...base, pieces: true, put: (P, x, out) => { at(P, x); if (t[2] < -0.9995) return 0; projectSphereInto(G, t, out); out[3] = 1; return Number.isFinite(out[0]) && Number.isFinite(out[1]) ? 1 : 0; } };
  }
  if (kind === 'E' && disc.euclidChart !== 'plane' && typeof disc.euclidGeom === 'function') {
    const G = disc.euclidGeom();
    if (G.chartId === 2) {
      // (the plane on Riemann's sphere, seen as a globe: euclid-chart.js, projectEuclidInto, with the far side told apart)
      const R = G.riemannView, sr = G.stereoR, Rp = G.Rpx, cx = G.cx, cy = G.cy;
      return {
        ...base, pieces: true, limb: { cx, cy, R: Rp },
        put: (P, x, out) => {
          at(P, x);
          const ax = t[0] / sr, ay = t[1] / sr, a2 = ax * ax + ay * ay, inv = 1 / (1 + a2), qx = 2 * ax * inv, qy = 2 * ay * inv, qz = (1 - a2) * inv;
          const s0 = R[0] * qx + R[1] * qy + R[2] * qz, s1 = R[3] * qx + R[4] * qy + R[5] * qz, s2 = R[6] * qx + R[7] * qy + R[8] * qz;
          out[2] = ((2 * Rp) / sr) * inv * (0.82 + 0.18 * Math.max(0, s2)); out[3] = s2;
          if (s2 < 0) return hide(out, cx, cy, Rp, s0, s1);
          out[0] = cx + Rp * s0; out[1] = cy - Rp * s1;
          return 1;
        },
      };
    }
    const ring = G.chartId === 3 ? G : null;
    // (the plane as a disc: its larger scale, across the way to the middle, at the nearest place the scroll reaches)
    const reach = G.chartId === 1 ? (P, x, r) => {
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

// Peirce's map of the sphere, from a table. The map itself (sphere-chart.js, s2ToPeirce) is an elliptic integral
// worked out anew for every point, a fortieth of a millisecond each: an outline of three hundred points is eight
// milliseconds, and while the sphere is turned every outline is carried again at every frame. A point of the upper
// eighth of the sphere is a place w in a quarter of the unit disc, and the map is smooth in w away from the two
// branch points on that quarter's rim. So its values are kept on a grid of w, each cell's corners worked out when a
// point first falls in it, and a point is carried by the four corners of its cell. Next to a branch point, and next
// to the equator (where the cell's corners would lie beyond it), the map itself is used.
const PT_N = 112, PT = new Float32Array(2 * (PT_N + 1) * (PT_N + 1)).fill(NaN), ptq = [0, 0, 0], ptz = [0, 0];
function peirceCorner(i, j) {
  const k = 2 * (j * (PT_N + 1) + i);
  if (PT[k] !== PT[k]) {
    const wr = i / PT_N, wi = j / PT_N, m = 1 + wr * wr + wi * wi;
    ptq[0] = (2 * wr) / m; ptq[1] = (2 * wi) / m; ptq[2] = (2 - m) / m;
    s2ToPeirce(ptq, ptz);
    PT[k] = ptz[0]; PT[k + 1] = ptz[1];
  }
  return k;
}
/** s2ToPeirce(p, out), from the table where the table is good. */
export function peirceOf(p, out) {
  const x = p[0], y = p[1], z = p[2], a = x < 0 ? -x : x, b = y < 0 ? -y : y, c = z < 0 ? -z : z;
  const inv = 1 / (1 + c), wr = a * inv, wi = b * inv, fi = wr * PT_N, fj = wi * PT_N, i = Math.floor(fi), j = Math.floor(fj);
  // (the cell's far corner must lie inside the equator, and the point away from the branch points w = 1 and w = i)
  const far = ((i + 1) * (i + 1) + (j + 1) * (j + 1)) / (PT_N * PT_N);
  if (!(far < 0.985) || i < 0 || j < 0 || (1 - wr) * (1 - wr) + wi * wi < 0.004 || wr * wr + (1 - wi) * (1 - wi) < 0.004) return s2ToPeirce(p, out);
  const k00 = peirceCorner(i, j), k10 = peirceCorner(i + 1, j), k01 = peirceCorner(i, j + 1), k11 = peirceCorner(i + 1, j + 1), tx = fi - i, ty = fj - j;
  let u = (1 - tx) * (1 - ty) * PT[k00] + tx * (1 - ty) * PT[k10] + (1 - tx) * ty * PT[k01] + tx * ty * PT[k11];
  let v = (1 - tx) * (1 - ty) * PT[k00 + 1] + tx * (1 - ty) * PT[k10 + 1] + (1 - tx) * ty * PT[k01 + 1] + tx * ty * PT[k11 + 1];
  // (the lower half of the sphere is the upper one turned over, as in s2ToPeirce)
  if (z < 0) { const t = u; u = PEIRCE_K - v; v = PEIRCE_K - t; }
  out[0] = x < 0 ? -u : u; out[1] = y < 0 ? -v : v;
  return out;
}

function ptInPoly(px, py, pts, n) {
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = pts[2 * i], yi = pts[2 * i + 1];
    const xj = pts[2 * j], yj = pts[2 * j + 1];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function polyDist(px, py, pts, n) {
  if (n < 3) return Infinity;
  if (ptInPoly(px, py, pts, n)) return 0;
  let best2 = Infinity;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const ax = pts[2 * j], ay = pts[2 * j + 1];
    const bx = pts[2 * i], by = pts[2 * i + 1];
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 > 1e-12 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const ex = ax + t * dx - px, ey = ay + t * dy - py;
    const d2 = ex * ex + ey * ey;
    if (d2 < best2) best2 = d2;
  }
  return Math.sqrt(best2);
}

// ---------------------------------------------------------------------------------------------------------------
// The smooth outline. Through the points P_0 … P_{n−1} of an outline on the screen goes one closed curve with no
// corner: between each point and the next an arc that leaves the one along the line from the point before it to the
// point after it, and comes into the other likewise (a cubic arc, which a canvas draws exactly; the curve that
// Catmull and Rom gave their names to). It passes through every point, so a scroll drawn with fewer points is the
// same scroll, and its round ends and its coil are round at any size. The place s round the outline (a point's
// number, or a place between two) is on the arc from the point floor(s). A stretch of the curve between two places
// is drawn by the same arcs, the first and the last cut short.

/** The whole smooth outline of the points pts (x, y pairs; n of them) into the path g. */
function smoothAll(g, pts, n) {
  g.moveTo(pts[0], pts[1]);
  for (let i = 0; i < n; i++) {
    const h = i ? i - 1 : n - 1, j = i + 1 < n ? i + 1 : 0, k = j + 1 < n ? j + 1 : 0;
    const x1 = pts[2 * i], y1 = pts[2 * i + 1], x2 = pts[2 * j], y2 = pts[2 * j + 1];
    g.bezierCurveTo(x1 + (x2 - pts[2 * h]) / 6, y1 + (y2 - pts[2 * h + 1]) / 6, x2 - (pts[2 * k] - x1) / 6, y2 - (pts[2 * k + 1] - y1) / 6, x2, y2);
  }
  // (the last arc ends where the first began. No closePath here or anywhere in this file: in Chrome, closing a
  // figure of a path that already holds thousands of figures takes time by the length of the whole path, and a
  // frame's paths took a third of a second to build. A fill closes each figure by itself; a stroked outline ends on
  // its first point, under round caps.)
}

/**
 * The part from t0 to t1 (0 <= t0 <= t1 <= 1) of one arc of the smooth outline, into the path g: the arc from
 * (x0, y0) to (x3, y3) that bends toward (x1, y1) and (x2, y2). `first`: a stretch begins with this arc, with a line
 * to the part's first point (or, with `start`, a move to it). A stretch draws its whole arcs after the first itself:
 * this is too long for the script engine to inline, and a call of it for every arc took twice the time.
 */
function cubicPiece(g, x0, y0, x1, y1, x2, y2, x3, y3, t0, t1, first, start) {
  if (first) {
    const u = 1 - t0, c0 = u * u * u, c1 = 3 * t0 * u * u, c2 = 3 * t0 * t0 * u, c3 = t0 * t0 * t0, x = c0 * x0 + c1 * x1 + c2 * x2 + c3 * x3, y = c0 * y0 + c1 * y1 + c2 * y2 + c3 * y3;
    if (start) g.moveTo(x, y); else g.lineTo(x, y);
  }
  if (!(t1 > t0)) return;
  if (t0 === 0 && t1 === 1) { g.bezierCurveTo(x1, y1, x2, y2, x3, y3); return; }
  // (the part of the arc between t0 and t1 is an arc of the same kind; its four points are the arc's own "blossom"
  // at (t0, t0, t1), (t0, t1, t1) and (t1, t1, t1), after the point it starts from)
  const u0 = 1 - t0, u1 = 1 - t1;
  const a0 = u0 * u0 * u1, a1 = 2 * t0 * u0 * u1 + u0 * u0 * t1, a2 = t0 * t0 * u1 + 2 * t0 * u0 * t1, a3 = t0 * t0 * t1;
  const b0 = u0 * u1 * u1, b1 = t0 * u1 * u1 + 2 * u0 * t1 * u1, b2 = 2 * t0 * t1 * u1 + u0 * t1 * t1, b3 = t0 * t1 * t1;
  const e0 = u1 * u1 * u1, e1 = 3 * t1 * u1 * u1, e2 = 3 * t1 * t1 * u1, e3 = t1 * t1 * t1;
  g.bezierCurveTo(
    a0 * x0 + a1 * x1 + a2 * x2 + a3 * x3, a0 * y0 + a1 * y1 + a2 * y2 + a3 * y3,
    b0 * x0 + b1 * x1 + b2 * x2 + b3 * x3, b0 * y0 + b1 * y1 + b2 * y2 + b3 * y3,
    e0 * x0 + e1 * x1 + e2 * x2 + e3 * x3, e0 * y0 + e1 * y1 + e2 * y2 + e3 * y3,
  );
}

/**
 * The stretch of the smooth outline from the place a to the place b (a <= b, counted on round the outline), into the
 * path g; it begins with a line to its first point (or, with `start`, a move to it). `lo`, `hi`: where the chart
 * shows a part of the outline only, the first and the last of its points that the curve may lean on (an arc at the
 * end of that part leaves along its own chord, not toward a point the chart has put elsewhere).
 */
function smoothRun(g, pts, n, a, b, start, lo = -Infinity, hi = Infinity) {
  let first = true;
  for (let s = Math.floor(a); first || s < b; s++) {
    const t0 = s < a ? a - s : 0, t1 = s + 1 > b ? Math.max(t0, b - s) : 1;
    const i = ((s % n) + n) % n, j = i + 1 < n ? i + 1 : 0, h = s - 1 < lo ? i : i ? i - 1 : n - 1, k = s + 2 > hi ? j : j + 1 < n ? j + 1 : 0;
    // the arc's four points: its ends, and the two it bends toward
    const x0 = pts[2 * i], y0 = pts[2 * i + 1], x3 = pts[2 * j], y3 = pts[2 * j + 1];
    const x1 = x0 + (x3 - pts[2 * h]) / 6, y1 = y0 + (y3 - pts[2 * h + 1]) / 6, x2 = x3 - (pts[2 * k] - x0) / 6, y2 = y3 - (pts[2 * k + 1] - y0) / 6;
    if (!first && t0 === 0 && t1 === 1) g.bezierCurveTo(x1, y1, x2, y2, x3, y3);
    else cubicPiece(g, x0, y0, x1, y1, x2, y2, x3, y3, t0, t1, first, start);
    first = false;
  }
}

/** The same stretch with straight sides: for a scroll so small that a curve between two of its points is under a pixel long. */
function flatRun(g, pts, n, a, b, start) {
  const s = Math.floor(a), f = a - s, i = ((s % n) + n) % n, j = i + 1 < n ? i + 1 : 0;
  const x = pts[2 * i] + f * (pts[2 * j] - pts[2 * i]), y = pts[2 * i + 1] + f * (pts[2 * j + 1] - pts[2 * i + 1]);
  if (start) g.moveTo(x, y); else g.lineTo(x, y);
  for (let q = s + 1; q < b; q++) { const k = ((q % n) + n) % n; g.lineTo(pts[2 * k], pts[2 * k + 1]); }
  if (!(b > a)) return;
  const e = Math.floor(b), fe = b - e, i2 = ((e % n) + n) % n, j2 = i2 + 1 < n ? i2 + 1 : 0;
  g.lineTo(pts[2 * i2] + fe * (pts[2 * j2] - pts[2 * i2]), pts[2 * i2 + 1] + fe * (pts[2 * j2 + 1] - pts[2 * i2 + 1]));
}

// A scroll that passes behind a limb (the globe's, Riemann's sphere's). A point of it that is hidden has its place
// on the limb, on the line from the middle through it. Between two hidden points the outline follows the limb, the
// short way round: what is drawn is then the part of the scroll that the globe shows, ending at the limb, whether
// the scroll is cut by it once or many times. `back[i]`: the point i is hidden. `limb`: { cx, cy, R }.
const turnTo = (a, b) => { let d = b - a; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; };
/** Whether the place s of the outline is hidden (both points it lies between are), and then its angle on the limb. */
function limbPlace(pts, n, s, back, limb, out) {
  const e = Math.floor(s), t = s - e, i = ((e % n) + n) % n, j = i + 1 < n ? i + 1 : 0;
  if (!back[i] || (t > 0 && !back[j])) return false;
  const ai = Math.atan2(pts[2 * i + 1] - limb.cy, pts[2 * i] - limb.cx);
  out[0] = t > 0 ? ai + t * turnTo(ai, Math.atan2(pts[2 * j + 1] - limb.cy, pts[2 * j] - limb.cx)) : ai;
  return true;
}
/** Along the limb from the angle a to the angle b, the short way. */
function limbArc(g, limb, a, b) {
  const d = turnTo(a, b);
  if (Math.abs(d) > 1e-9) g.arc(limb.cx, limb.cy, limb.R, a, a + d, d < 0);
}
/** smoothRun for such a scroll: the smooth outline where it is shown, the limb where it is hidden. */
function limbRun(g, pts, n, a, b, start, back, limb) {
  let first = true;
  for (let s = Math.floor(a); first || s < b; s++) {
    const t0 = s < a ? a - s : 0, t1 = s + 1 > b ? Math.max(t0, b - s) : 1;
    const i = ((s % n) + n) % n, j = i + 1 < n ? i + 1 : 0;
    const x0 = pts[2 * i], y0 = pts[2 * i + 1], x3 = pts[2 * j], y3 = pts[2 * j + 1];
    if (back[i] && back[j]) {
      const ai = Math.atan2(y0 - limb.cy, x0 - limb.cx), d = turnTo(ai, Math.atan2(y3 - limb.cy, x3 - limb.cx)), A0 = ai + t0 * d, A1 = ai + t1 * d;
      if (first) { first = false; const x = limb.cx + limb.R * Math.cos(A0), y = limb.cy + limb.R * Math.sin(A0); if (start) g.moveTo(x, y); else g.lineTo(x, y); }
      if (t1 > t0 && Math.abs(A1 - A0) > 1e-9) g.arc(limb.cx, limb.cy, limb.R, A0, A1, d < 0);
      continue;
    }
    // (an arc leans on the points before and after it where they are shown; toward a hidden one it leaves along its own chord)
    const h0 = i ? i - 1 : n - 1, k0 = j + 1 < n ? j + 1 : 0, h = back[h0] || back[i] ? i : h0, k = back[k0] || back[j] ? j : k0;
    const x1 = x0 + (x3 - pts[2 * h]) / 6, y1 = y0 + (y3 - pts[2 * h + 1]) / 6, x2 = x3 - (pts[2 * k] - x0) / 6, y2 = y3 - (pts[2 * k + 1] - y0) / 6;
    if (!first && t0 === 0 && t1 === 1) g.bezierCurveTo(x1, y1, x2, y2, x3, y3);
    else cubicPiece(g, x0, y0, x1, y1, x2, y2, x3, y3, t0, t1, first, start);
    first = false;
  }
}

/** The scroll's own outline in its own frame, for each fineness: its points as one array (x, y pairs), and as a closed path with straight sides. */
let canonPts = null, canonP = null;
function canonPoints() {
  if (!canonPts) canonPts = SCROLLS.map((M) => { const a = new Float32Array(2 * M.n); for (let i = 0; i < M.n; i++) { a[2 * i] = M.poly[i][0]; a[2 * i + 1] = M.poly[i][1]; } return a; });
  return canonPts;
}
function canonPaths() {
  if (!canonP && typeof Path2D === 'function') canonP = canonPoints().map((a, lod) => { const q = new Path2D(); flatAll(q, a, SCROLLS[lod].n); return q; });
  return canonP;
}

/** The whole outline of a small scroll, with straight sides (ending on its first point: see smoothAll). */
function flatAll(g, pts, n) {
  g.moveTo(pts[0], pts[1]);
  for (let i = 1; i < n; i++) g.lineTo(pts[2 * i], pts[2 * i + 1]);
  g.lineTo(pts[0], pts[1]);
}

/** Smooth circular rim merge band for closed hyperbolic disc/Klein views (matching clocks-mesh-gl.js). */
function paintRimRing2D(g, ring, rgb) {
  const { cx, cy, Rpx, rStart, stops } = ring;
  if (!(Rpx > 0) || !stops || !stops.length) return;
  g.save();
  g.beginPath();
  g.arc(cx, cy, Rpx, 0, TAU);
  if (rStart > 0.5) {
    g.moveTo(cx + rStart, cy);
    g.arc(cx, cy, rStart, 0, TAU, true);
  }
  const span = Rpx - rStart;
  if (span > 1e-3 && typeof g.createRadialGradient === 'function') {
    const grad = g.createRadialGradient(cx, cy, rStart, cx, cy, Rpx);
    for (const s of stops) {
      const t = Math.max(0, Math.min(1, (s.r - rStart) / span));
      grad.addColorStop(t, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${s.w})`);
    }
    g.fillStyle = grad;
  } else {
    g.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
  }
  g.fill();
  g.restore();
}

/**
 * deps: { canvas, getModel(), getBase() (the surface's own piece), getPlan(model, base) → { tc } | null (the
 * assignment's plan on it), getDisc(), rawToPiece(model, base) (hyperbolic: the picture into the piece's frame,
 * unfolded), foldedToPiece(model, base) (the same, folded: where no assignment is on), dark(), pop(detail) (a copy
 * came or went at once: the page's meter of pops), redraw() (ask the pane for a picture) }.
 *   setOn(on, still)   Scrolls stays full and only redraws with the pane. Clocks runs its own timer.
 *   sync()        the pane drew in this frame: draw again now, so that marks and scrolls are one picture
 *   paintInto(g)  the pane asks for the scrolls on a canvas of its own, to pass them through the picture's shutter
 *                 with everything else that moves (disc.js): the canvas here stays empty until the pane draws again
 *   seek(t|null)  stand at the time t (seconds); null: run again
 *   state(most)   for the checks; `most`: how many of the copies' places at most (400)
 */
export function createClocksView(deps) {
  const canvas = deps.canvas;
  const none = { setOn() {}, sync() {}, seek() {}, pause() {}, pausedAt: () => null, paintInto: () => false, isOn: () => false, shuttered: () => false, ground: () => '', state: () => ({ on: false }) };
  none.painter = ({ setOn }) => clocksPainter(none, { setOn });   // (a row of the pane's painters: clocksPainter, at the end of this file)
  if (!canvas || typeof canvas.getContext !== 'function') return none;
  const ctx = canvas.getContext('2d');
  let on = false, still = false, raf = 0, t0 = 0, held = null;
  let set = null, setFor = null, copies = [], copyView = null, last = { copies: 0, drawn: 0, dots: 0, ms: 0, classes: [] }, lastCls = null;
  let laid = null, laidSet = null;         // (the scrolls' places on the screen, for the view that is up)
  let copiesPose = null, laidPose = null;
  const fScratch = new Float64Array(14), coScratch = new Float64Array(12), w3Scratch = [0, 0, 0, 0], o4Scratch = [0, 0, 0, 0], q3Scratch = [0, 0, 0], zbScratch = [0, 0], pmScratch = new Float64Array(9), auditQScratch = [0, 0, 0], walkTaken = new Set();
  const sameViewPose = (p, W, H, zoom, chartKey, T, ox, oy) => {
    if (!p || p.W !== W || p.H !== H || p.zoom !== zoom || p.chartKey !== chartKey) return false;
    if (Math.abs(p.ox - ox) >= 5e-5 || Math.abs(p.oy - oy) >= 5e-5) return false;
    const m = p.T;
    for (let i = 0; i < 9; i++) if (Math.abs(m[i] - T[i]) >= 5e-6) return false;
    return true;
  };
  const saveViewPose = (p, W, H, zoom, chartKey, T, ox, oy) => {
    const out = p || { W: 0, H: 0, zoom: 0, chartKey: '', T: new Float64Array(9), ox: 0, oy: 0 };
    out.W = W; out.H = H; out.zoom = zoom; out.chartKey = chartKey; out.ox = ox; out.oy = oy;
    for (let i = 0; i < 9; i++) out.T[i] = T[i];
    return out;
  };
  const spare = new Map(), take = (len) => { const b = spare.get(len); return b && b.length ? b.pop() : new Float32Array(len); };
  const spareBytes = new Map(), takeBytes = (len) => { const b = spareBytes.get(len); return b && b.length ? b.pop() : new Uint8Array(len); };
  let stamps = 0, pops = 0, popLast = null, lost = 0;         // (lost: audits that could not lay two walks over one another)
  const neighbourhood = {};
  const figures = deps.pop && createFigureAudit(deps.layoutCheck);
  let rehearsing = false;
  let walked = null;                                     // (the last walk: its picture's size and chart, and where its middle was, as a point of the piece's frame)
  let lifts = null;                                      // (Peirce's square: each copy's outline in the square's own plane, kept while the sphere is not turned)
  let baked = 0, bakedNow = false;                       // (the time of the last picture the pane took through its shutter; 0: the canvas here has the picture)
  // (the sphere's shutter, which is the Clocks' own, and the picture it is given: clocks-shutter-gl.js)
  const shutter = createClocksShutter(canvas);
  let own = false, ownSharp = false, ownMarks = false, srcCv = null, why = '', ownTaps = 0;  // (own: the picture is on the shutter's canvas; why: why the last frame was not put there)
  // (the shutter's last frame: its exposure's length in steps, its way in CSS px, and when it was drawn. The soft end
  // of the next frame's exposure reaches no further back than that way: exposure.js)
  let ownSteps = 1, shutTravelPx = 0, shutAt = -Infinity, shutSharpOk = false;
  // (and the painter of a flat surface on Riemann's sphere and the projective disc, with a canvas and a shutter of its own: clocks-ball-gl.js)
  const ball = createBallPainter(canvas);
  // (what does not change while the picture stands, kept as two pictures: the empty scrolls under the colour, their outlines over it)
  const layer = () => (typeof document !== 'undefined' ? document.createElement('canvas') : null);
  let under = null, over = null, keptFor = null;
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  // (the frame's own time, the same for everything drawn in it, so that the colour moves on by one frame's worth at
  // every frame however long the frame's work took: his note of Fri 11 Dec 2026, 11:48, "visible jerkiness")
  const clock = () => (typeof document !== 'undefined' && document.timeline && typeof document.timeline.currentTime === 'number' ? document.timeline.currentTime : now());
  const time = () => (held !== null ? held : (clock() - t0) / 1000);
  let animPrevMs = -Infinity, animCurrMs = -Infinity, cachedExpo = null, syncMotionOpen = 0, syncMotionMs = -Infinity;
  const resetAnimClock = () => { animPrevMs = animCurrMs = -Infinity; cachedExpo = null; };
  function holdAt(t) {
    if (t != null) { held = Number(t) || 0; resetAnimClock(); }
    else if (held !== null) { t0 = clock() - held * 1000; held = null; resetAnimClock(); }
  }
  function clocksExposure(W, H, maxPx) {
    if (rehearsing || still || held !== null) {
      if (!rehearsing) resetAnimClock();
      return { open: 0, dPhi: 0, soft: 0, nSlices: 0 };
    }
    const shutter = deps.shutterFrames ? deps.shutterFrames() : 2;
    if (!(shutter > 0)) { resetAnimClock(); return { open: 0, dPhi: 0, soft: 0, nSlices: 0 }; }
    const frameMs = clock();
    if (cachedExpo && cachedExpo.ms === frameMs && cachedExpo.maxPx === maxPx && cachedExpo.shutter === shutter) {
      return cachedExpo;
    }
    if (frameMs !== animCurrMs) {
      animPrevMs = (frameMs > animCurrMs && frameMs - animCurrMs <= 200) ? animCurrMs : -Infinity;
      animCurrMs = frameMs;
    }
    const stepSec = (animPrevMs > -Infinity && animCurrMs > animPrevMs) ? (animCurrMs - animPrevMs) / 1000 : 0;
    const open = (syncMotionMs === frameMs && syncMotionOpen > 0)
      ? syncMotionOpen
      : (stepSec > 0 ? (shutter >= 1 ? stepSec : Math.min(stepSec, shutter / 60)) : 0);
    const dPhi = set && set.period > 0 ? open / set.period : 0;
    const maxFrontPx = 2 * dPhi * SCROLLS[1].total * maxPx;
    const prevFrontPx = cachedExpo && frameMs - cachedExpo.ms <= 200 ? cachedExpo.maxFrontPx : 0;
    const soft = maxFrontPx > 0 ? softEnd(maxFrontPx, shutter, prevFrontPx, Math.min(W, H)) : 0;
    const sweepPx = maxFrontPx * (1 + soft);
    const nSlices = sweepPx >= 0.25 ? Math.max(4, Math.min(24, Math.ceil(sweepPx / 0.75))) : 0;
    return (cachedExpo = { ms: frameMs, open, dPhi, soft, nSlices, maxFrontPx, maxPx, shutter });
  }

  /** The picture's frame against the piece's: { toPicM (a point of the piece's frame to the picture), toPieceM }. */
  function frames(m, base, tc) {
    if (m.kind === 'H') {
      let T;
      if (tc) T = tcViewInto(tc, deps.rawToPiece(m, base)); else T = deps.foldedToPiece(m, base);
      if (!T) return null;
      const Ti = invIso('H', T);
      return { toPicM: Ti, toPieceM: T, toPic: (x) => onH(apply3(Ti, x)), toPiece: (p) => onH(apply3(T, p)) };
    }
    const V = m.st.view, Vi = invIso(m.kind === 'S' ? 'S' : 'E', V);
    return { toPicM: V, toPieceM: Vi, toPic: (x) => apply3(V, x), toPiece: (p) => apply3(Vi, p) };
  }

  const slidPool = [], itemPool = [];
  /** The arrays of points of a layout that is done with, for the next one to use. */
  function giveBack(L) {
    if (!L) return;
    if (L.slid) for (let i = 0; i < L.slid.length; i++) {
      const list = L.slid[i];
      if (!list) continue;
      for (let j = 0; j < list.length && slidPool.length < 4000; j++) slidPool.push(list[j]);
    }
    for (const lists of [L.items, L.flats, ...L.faint]) for (const list of lists) for (const it of list || []) {
      for (const a of [it.pts, it.pts3]) {
        if (!a) continue;
        let b = spare.get(a.length);
        if (!b) spare.set(a.length, (b = []));
        if (b.length < 4000) b.push(a);
      }
      // Recycle only records made by the plain path. Some clipped globe records
      // also have no pts3, but carry a limb or a back mask into the next chart.
      if (it.back) {
        const b = spareBytes.get(it.back.length);
        if (b) { if (b.length < 4000) b.push(it.back); } else spareBytes.set(it.back.length, [it.back]);
        it.back = null;
      }
      if (typeof it.flat === 'boolean' && itemPool.length < 4000) { it.pts = null; it.runs = null; itemPool.push(it); }
    }
  }

  /** What there is to draw: { m, disc, F (frames) } with `set` made for it; or null, and `last.problem` says why. */
  function scene({ W, H }) {
    const m = deps.getModel(), disc = deps.getDisc();
    last = { copies: 0, drawn: 0, dots: 0, ms: 0, classes: [], kind: m ? m.kind : null, problem: '', pops, baked: baked > 0 };
    if (!on || !m || !disc || m.kind === 'B' || !(W > 2) || !(H > 2)) return null;
    if (isGeoStale(m)) { last.problem = 'stale geo'; return null; }
    const base = deps.getBase();
    if (!base || base.kind !== m.kind) return null;
    const grp = tcGroup(base);
    if (!grp) { last.problem = 'no generators'; return null; }
    // (the Scrolls take the assignment's colours as the Clocks do: his note of Sat 12 Dec 2026, 22:00. Its times they
    // leave alone: paint, below)
    const plan = deps.getPlan(m, base), tc = plan && plan.tc ? plan.tc : null;
    if (!set || setFor !== base || set.tc !== (tc || set.tc) || (!!tc) !== set.on) {
      const flat = base.kind === 'E' && !base.rosette ? { e1: base.e1, e2: base.e2, inv: base.inv, frieze: !!base.frieze, stripHalf: base.stripHalf || 0, scrollAngle: base.scrollAngle } : null;
      set = buildClocks(grp, tc, flat, !!(base.rosette || base.hasFunnel)); setFor = base; copiesPose = null; laidPose = null; resetAnimClock();
    }
    if (!set) { last.problem = 'no room'; return null; }
    const F = frames(m, base, tc);
    const closed = m.kind === 'H' && !base.hasFunnel && !(base.allCusps && base.allCusps.length > 0) && !(m.st && (m.st.cusps > 0 || m.st.halfCusps > 0));
    return F ? { m, disc, F, closed } : null;
  }

  /**
   * The copies and their places on the screen for the picture as it is now: { W, H, dark, kind } with `laid` set,
   * or null where there is nothing to draw. The places are worked out once for a view and kept while it stands;
   * while the picture is moved they are worked out at every frame, the same copies in the same way.
   */
  function prepare(size = paneSize(), mesh = false) {
    const t1 = now(), { W, H } = size, at = scene(size);
    if (!at) return null;
    const { m, disc, F } = at;
    const kind = set.kind, dark = deps.dark ? !!deps.dark() : true;
    const chart = kind === 'S' ? disc.sphereChart : '';
    const C = carrier(disc, kind);
    if (!C) { last.problem = 'no chart'; return null; }
    const peirce = C.peirce, limb = C.limb;
    // Torn/non-spherical piece charts (e.g. Riemann sphere in E) stay on the 2D path renderer.
    if (mesh && C.pieces && kind !== 'S') return null;

    // -- the copies the picture shows: walked from the copy under the middle. The walk is kept while the picture
    // moves a little (the copies it found are a margin wider than the picture, and smaller than what is drawn), and
    // made again when the picture has moved by REWALK_PX, or has another size, zoom or chart.
    // These camera moves change the projection without changing the model's matrix.
    const projection = kind === 'H' && disc.chart === 'uhp' ? disc.uhpAngle
      : kind === 'E' && disc.euclidChart === 'riemann' ? disc.riemannView : '';
    const deepNow = kind === 'H' && typeof disc.deep === 'function' ? disc.deep() : null;
    const deepKey = deepNow ? `|d${deepNow.mode}_${deepNow.logZ.toFixed(4)}_${deepNow.h0Px.toFixed(1)}_${deepNow.nx.toFixed(4)}_${deepNow.ny.toFixed(4)}` : '';
    const chartKey = (disc.chart || '') + '|' + (disc.sphereChart || '') + '|' + (disc.euclidChart || '') + '|' + projection + deepKey;
    const zoom = deepNow ? deepNow.logZ : (disc.zoom || 1), ox = peirce ? peirce.ox : 0, oy = peirce ? peirce.oy : 0;
    const w3 = w3Scratch, PM = pmScratch, T = F.toPicM;
    // (a copy's matrix in the picture: the picture's matrix times the copy's, with nothing made on the way)
    const inPic = (M) => { for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) PM[3 * i + j] = T[3 * i] * M[j] + T[3 * i + 1] * M[3 + j] + T[3 * i + 2] * M[6 + j]; return PM; };
    const travelBefore = kind === 'H' && deps.cameraTravel ? deps.cameraTravel() : null, popsBefore = pops;
    const isHypDisc = kind === 'H' && disc.chart === 'disc' && !deepNow;
    if (!sameViewPose(copiesPose, W, H, zoom, chartKey, T, ox, oy)) {
      const pv = typeof disc.paintView === 'function' ? disc.paintView() : null;
      const midX = pv ? pv.cx : W / 2, midY = pv ? pv.cy : H / 2, rpx = pv ? pv.Rpx : 0;
      copiesPose = saveViewPose(copiesPose, W, H, zoom, chartKey, T, ox, oy);
      // In the Poincaré disc, reuse the walked copy neighborhood across moderate zoom/pan steps
      // within the WALK_PAD / WALK_LEAST margin instead of rewalking 2400 copies on every wheel tick.
      const stand = isHypDisc
        ? W + '|' + H + '|' + chartKey
        : W + '|' + H + '|' + zoom + '|' + chartKey + '|' + midX.toFixed(1) + '|' + rpx.toFixed(1);
      let again = !walked || walked.stand !== stand || walked.set !== set;
      if (!again && isHypDisc) {
        const zPrev = walked.zoom || 1;
        if ((zPrev < 4 && zoom >= 4) || (zPrev >= 4 && zoom < 4)) again = true;
        else if (zoom > zPrev && zoom / zPrev >= 1.35) again = true;
        else if (zoom < zPrev) {
          const outLimit = 1 + Math.min(0.25, (0.5 * REWALK_PX) / Math.max(100, walked.rpx || rpx || 300));
          if (zPrev / Math.max(1e-6, zoom) >= outLimit) again = true;
        }
        if (!again && Math.hypot(midX - (walked.midX ?? midX), midY - (walked.midY ?? midY)) > REWALK_PX) again = true;
      }
      const walkBasePad = C.uhp ? UHP_PAD : WALK_PAD, rewalkLim = C.uhp ? UHP_REWALK : REWALK_PX;
      if (!again && C.ring) {
        again = !!(set.on && Math.abs(T[2] - (walked.ringTx || 0)) > 0.25);
      } else if (!again && walked.ref) {
        const s0 = disc.toScreen(fix0(kind, F.toPic(walked.ref)));
        again = !s0 || ((s0[0] - midX) * (s0[0] - midX) + (s0[1] - midY) * (s0[1] - midY)) > rewalkLim * rewalkLim;
      }
      // A small mirrored tile can fold back to the centre repeatedly. Its
      // position then says little about the motion of the visible copies.
      // Refresh the walk before their travel exhausts the off-screen margin.
      if (!again && kind === 'H' && walked.ref && deps.cameraTravel) {
        const travel = travelBefore;
        if (C.rim && walked.cut) again = travel[8] >= (C.rim.klein ? CAPPED_KLEIN_Z : CAPPED_DISC_Z);
        else again = disc.chart === 'disc' && travel[8] >= DISC_REWALK_Z;
        // In the half-plane a drag translates and scales the picture.
        // A short trip of the centre can bring in an entire strip at one
        // edge. Map the new viewport back to the previous walk. Its
        // corners bound every side under the affine half-plane drag.
        if (walked.corners) {
          const back = invIso('H', travel);
          for (const p of walked.corners) {
            if (!C.put(back, p, w3)) { again = true; break; }
            // The margin narrows towards the horizon. Leave half for the next step.
            const pad = 0.5 * walkPad(set.r, set.span, w3[2], Math.max(W, H), walkBasePad);
            if (w3[0] < -pad || w3[0] > W + pad || w3[1] < -pad || w3[1] > H + pad) {
              again = true;
              break;
            }
          }
        }
        if (!again) {
          const at = apply3(walked.toPic, walked.ref);
          const screen = disc.toScreen(onH(apply3(travel, at)));
          again = !screen || ((screen[0] - midX) * (screen[0] - midX) + (screen[1] - midY) * (screen[1] - midY)) >= walkBasePad * walkBasePad;
        }
      }
      if (again) {
        walkTaken.clear();
        const taken = walkTaken, side = Math.max(W, H);
        const eNegR = Math.exp(-set.r), uhpDownK = 1 - eNegR, uhpUpK = Math.exp(set.r) - 1, uhpXK = Math.sinh(set.r);
        const uhpStepDownK = eNegR * (1 - Math.exp(-(set.span || 0))), span2 = 2 * (set.span || 0);
        // (from the copy in the middle of the picture; on a frieze's ring at 12 o'clock on the ring midline, avoiding
        // the centre hole; on Riemann's sphere from more places, for the plane's infinity may stand in the middle,
        // where every copy is too small to draw: walkPlaces, clocks.js)
        const seeds = [];
        let ref = null;
        if (kind !== 'S') {
          const places = C.ring ? [[C.ring.cx, C.ring.cy - C.ring.ringMid]] : walkPlaces(W, H, limb);
          // The controls can leave the disc well to one side. Start at
          // the same centre used to measure travel, even with a pane open.
          if (!C.ring && (C.rim || pv)) places[0] = [midX, midY];
          // At strong zoom a single tile can exceed the viewport; also seed the viewport corners
          // so any neighbouring scroll intruding at an edge is reached directly without vanishing.
          if (!C.ring && !limb && (disc.zoom || 1) >= 4) {
            const uhpBottom = C.uhp
              ? Math.min(H - 2, disc.hypGeom().y0 - 0.005 * disc.hypGeom().S) : H - 2;
            const bot = Math.max(2, uhpBottom);
            places.push([2, 2], [W - 2, 2], [W - 2, bot], [2, bot]);
          }
          places.forEach(([x, y], i) => {
            const mid = disc.toPoint(x, y);
            if (!mid || !mid.p) return;
            const p = F.toPiece(mid.p), loc = tcLocate(set.tc, p);
            if (!i) ref = p;
            seeds.push({ M: loc.g, vi: loc.vi });
          });
        }
        const ringHalf = C.ring ? (C.ring.ringHalf || DEFAULT_RING_HALF) : DEFAULT_RING_HALF;
        const seedQ = C.ring ? (seeds[0] ? apply3(seeds[0].M, set.q) : set.q) : null;
        const ringX0 = C.ring
          ? ((set.on && ref ? 0 : (T[0] * seedQ[0] + T[1] * seedQ[1] + T[2] * seedQ[2])) + 1.37e-3)
          : 0;
        // how large a copy is drawn (its reach, css pixels), or 0 where the picture has no use for it
        const wanted = (M, centre) => {
          if (kind === 'S') return 1;
          if (C.ring) {
            const dxRing = (T[0] * centre[0] + T[1] * centre[1] + T[2] * centre[2]) - ringX0;
            if (dxRing < -ringHalf || dxRing >= ringHalf) return 0;
          }
          const st = C.put(T, centre, w3);
          if (!st) return 0;
          const sx = w3[0], sy = w3[1], px = set.r * w3[2];
          if (!(px >= WALK_LEAST * LEAST_PX)) return 0;
          // (behind a limb: wanted while the scroll may still reach round to the front)
          if (st === 2 && limb && !(w3[3] > -(1.2 * px) / limb.R - 0.02)) return 0;
          // (the margin: the scroll's own reach — including hyperbolic/Klein conformal growth — the room a walk is
          // kept for, and how far the next copy's scroll may stand, so that even at extreme zoom an off-screen copy
          // whose scroll reaches into the viewport is kept and walked through)
          if (C.uhp) {
            // In UHP a hyperbolic ball of radius r at height k above the horizon reaches k*(1-e^-r) down,
            // k*(e^r-1) up, and k*sinh(r) sideways. Using the exact downward bound prevents runaway walks upward.
            const k = w3[2], dDown = k * uhpDownK, dUp = k * uhpUpK, dX = k * uhpXK;
            const padDown = dDown + walkBasePad + Math.min(1.5 * side, k * uhpStepDownK);
            const padUp = dUp + walkBasePad + Math.min(Math.max(1.5 * side, 2 * dUp), span2 * k);
            const padX = dX + walkBasePad + Math.min(Math.max(1.5 * side, 2 * dX), span2 * k);
            if (!(sx > -padX && sx < W + padX && sy > -padDown && sy < H + padUp)) return 0;
          } else {
            const far = Math.max(px, C.reach(T, centre, set.r, w3[2]));
            const pad = far + walkBasePad + Math.min(Math.max(1.5 * side, 2 * far), span2 * w3[2]);
            if (!(sx > -pad && sx < W + pad && sy > -pad && sy < H + pad)) return 0;
          }
          // (a chart that winds the plane round, as a frieze's ring does, shows many copies at one place: one of them is drawn)
          if (!C.ring) {
            const spot = Math.round(sx * 2) * 65536 + Math.round(sy * 2);
            if (taken.has(spot)) return 0;
            if (kind === 'H' && px >= 1.5) {
              const spot2 = Math.floor(sx * 2) * 65536 + Math.floor(sy * 2);
              if (taken.has(spot2)) return 0;
              taken.add(spot2);
            }
            taken.add(spot);
          }
          return px;
        };
        const was = walked, list = clockCopies(set, wanted, seeds, MOST, neighbourhood, true);
        const cam = kind === 'H' && deps.cameraMark ? deps.cameraMark() : null;
        // (on the plane as it lies every copy is one size, and a size to go by would leave out all of them at once: in a
        // picture under 370 px the finest wallpapers had no scroll at all at the least zoom. The walk stops at the farthest there)
        walked = { stand, W, H, set, ref, ringTx: T[2], list, chartKey, zoom, midX, midY, rpx, cut: list.cut && !C.rigid ? CUT_ROOM * list.least : 0, toPic: Array.from(T), serial: cam ? cam.serial : 0 };
        if (kind === 'H' && (disc.chart === 'uhp' || disc.chart === 'band')) {
          // The horizon itself has no finite inverse. Step just inside
          // the chart, past the v = .004 numerical limit of unproject. (The band has one at its head as well.)
          const G = disc.hypGeom();
          if (disc.chart === 'band' && G.upright) {
            const left = Math.max(0, G.xLeft + 0.005 * G.S), right = Math.min(W, G.xRight - 0.005 * G.S);
            walked.corners = was?.stand === stand && was.corners ? was.corners : [
              disc.toPoint(left, 0).p, disc.toPoint(right, 0).p,
              disc.toPoint(left, H).p, disc.toPoint(right, H).p,
            ];
          } else {
            const bottom = Math.min(H, G.y0 - 0.005 * G.S), top = disc.chart === 'band' ? Math.max(0, G.yTop + 0.005 * G.S) : 0;
            walked.corners = was?.stand === stand && was.corners ? was.corners : [
              disc.toPoint(0, top).p, disc.toPoint(W, top).p,
              disc.toPoint(0, bottom).p, disc.toPoint(W, bottom).p,
            ];
          }
        }
        // -- the audit: a copy large enough to see, inside the picture, that one walk has and the other has not,
        // came or went at once. Counted, and told to the page's meter of pops.
        //
        // Which copy of the last walk is which of this one: on the plane and the sphere a copy keeps its place in
        // the piece's frame. On the hyperbolic plane the picture is stood on another tile now and then, and the
        // frame with it; there the last walk's copies are carried here by the picture's own motion since (the
        // page's count of it, cameraMark): where a copy stood in the picture then, moved as the picture has moved,
        // is where it stands now, and that place read in this walk's frame is the copy's place here.
        if (was && was.set === set && was.chartKey === chartKey && was.W === W && was.H === H && kind !== 'S' && !C.ring && (kind !== 'H' || (cam && cam.serial === was.serial))) {
          const here = kind === 'H' ? mul3(mul3(invIso('H', T), cam.M), was.toPic) : null, there = here ? invIso('H', here) : null;
          const sameFrame = !here || (
            Math.abs(here[0] - 1) < 1e-6 && Math.abs(here[4] - 1) < 1e-6 && Math.abs(here[8] - 1) < 1e-6
            && Math.abs(here[1]) < 1e-6 && Math.abs(here[2]) < 1e-6 && Math.abs(here[5]) < 1e-6
          );
          const carriedInto = (X, p, o) => {
            if (!X) return p;
            const x = X[0] * p[0] + X[1] * p[1] + X[2] * p[2], y = X[3] * p[0] + X[4] * p[1] + X[5] * p[2];
            o[0] = x; o[1] = y; o[2] = Math.sqrt(1 + x * x + y * y);
            return o;
          };
          let gone = 0, most = 0, looked = 0;
          const seenAt = (p) => {
            const st = C.put(T, p, w3);
            if (st !== 1) return 0;
            const px = set.r * w3[2];
            return px >= AUDIT_PX && w3[0] > 0 && w3[0] < W && w3[1] > 0 && w3[1] < H ? px : 0;
          };
          const least = Math.max(walked.cut, was.cut || 0);
          // clockCopies.has() tests coordinates. At large z a small hyperbolic
          // distance can span many coordinate cells, so test distance too.
          const oldCut = kind === 'H' && C.rim && was.stand === stand && copyView ? Math.max(LEAST_PX, was.cut) : 0;
          const accountedFor = (lst, q, node) => {
            if (sameFrame && node && lst.hasNode && lst.hasNode(node)) return true;
            if (lst.has(q)) return true;
            if (kind !== 'H') return false;
            // A fast pan can bring hundreds of dots up from below the rim's
            // drawing cutoff. Test a candidate gain in the last displayed
            // pose (a walk can span several frames) before the linear search.
            // Even a perfect match there would not have drawn this copy.
            if (lst === was.list && oldCut && C.put(copyView, q, w3) === 1 && set.r * w3[2] <= oldCut) return true;
            const lim = 0.02 * Math.max(1, q[2]);
            for (let i = 0; i < lst.length; i++) {
              const p = lst[i].p, dx = p[0] - q[0], dy = p[1] - q[1], dz = p[2] - q[2];
              if (Math.abs(dx) < lim && Math.abs(dy) < lim && (dx * dx + dy * dy - dz * dz) < 0.0004) return true;
            }
            return false;
          };
          for (const c of list) {
            const px = seenAt(c.p);
            if (!(px > least)) continue;
            looked++;
            if (!accountedFor(was.list, sameFrame ? c.p : carriedInto(there, c.p, auditQScratch), c.e)) { gone++; most = Math.max(most, px); }
          }
          const gained = gone;
          // An empty walk can align without checking a single visible copy.
          // If the last copy disappears, only the previous walk supplies one.
          let eligible = looked > 0;
          // (and those of the last walk that would be seen now: where each stands in this walk's frame)
          for (const c of was.list) {
            const p = sameFrame ? c.p : carriedInto(here, c.p, auditQScratch);
            const px = seenAt(p);
            if (!(px > least)) continue;
            eligible = true;
            if (!accountedFor(list, p, c.e)) { gone++; most = Math.max(most, px); }
          }
          // Many unmatched copies suggest a failed alignment. Count that gap in
          // coverage separately, without claiming every copy on screen jumped.
          const aligned = gone <= Math.max(6, 0.3 * looked);
          if (!rehearsing) deps.copyCheck?.(aligned, eligible);
          if (!aligned) lost++;
          else if (gone) {
            const change = { copies: gone, gained, lost: gone - gained, px: +most.toFixed(1) };
            pops += gone; popLast = { ...change, at: now() };
            if (!rehearsing) deps.pop?.({ kind: 'clocks-copies', ...change, px: most });
          }
        }
      }
      // Keep the walk in its own frame. Use the single scratch matrix for each copy below instead of
      // allocating a matrix and wrapper for every copy in every frame. Only state() needs the view later.
      copies = walked.list;
      copyView = Array.from(T);
    }
    // (dots are gone by the least size drawn; where the walk stopped at MOST, by what it left out and some room)
    const cutScale = (isHypDisc && walked.zoom > 0) ? Math.max(1, zoom / walked.zoom) : 1;
    const leastPx = Math.max(LEAST_PX, (walked.cut || 0) * cutScale), dotFull = Math.max(DOT_FULL, 2.2 * leastPx);

    const tWalk = now();
    // -- where the scrolls stand on the screen: worked out once for a view, since they do not move while it stands
    if (!laid || !sameViewPose(laidPose, W, H, zoom, chartKey, T, ox, oy) || laidSet !== set || laid.mesh !== mesh) {
      laidPose = saveViewPose(laidPose, W, H, zoom, chartKey, T, ox, oy); laidSet = set;
      const audit = figures && !rehearsing && !C.pieces && (kind === 'E' || travelBefore);
      if (figures && !rehearsing && !audit) figures.reset();
      // (the last layout's arrays of points are used again: while the picture is dragged a layout is made at every
      // frame, and hundreds of new arrays a frame are work for the browser's own housekeeping)
      giveBack(laid);
      const N0 = set.N, rim = Math.max(W, H), P2 = !mesh && typeof Path2D === 'function';
      const mk = () => (P2 ? new Path2D() : null);
      laid = {
        // (both: scrolls drawn whole, filled and stroked; fill and edge: the pieces of scrolls drawn in pieces; sizes: the
        // same three for the scrolls smaller than CLOCK_EDGED, one set for each step of their size; faint: for each kind
        // of copy, the scrolls drawn in pieces that are not all there yet, by that step)
        both: mk(), sizes: [], fill: mk(), edge: mk(), pole: mk(), poled: false, items: Array.from({ length: N0 }, () => []), faint: Array.from({ length: N0 }, () => []),
        // (the scrolls drawn with straight sides, by kind of copy: their full parts change by a fraction of a pixel
        // from frame to frame, and are kept as one path for each kind while that fraction is small: see paint)
        flats: Array.from({ length: N0 }, () => []), flatKept: Array.from({ length: N0 }, () => null),
        // (and those laid as the scroll's own outline stretched and slid: { lod, mat })
        slid: Array.from({ length: N0 }, () => []),
        instances: mesh && C.rigid ? Array.from({ length: N0 }, () => []) : null,
        mesh, dotList: mesh ? Array.from({ length: N0 }, () => []) : null,
        dots: Array.from({ length: N0 }, () => []), drawn: 0, dotted: 0, fitted: 0, parts: 0,
        rimRing: at.closed && C.rim && set.cover > 0 ? clockRimRing(C.rim, set.r, leastPx, dotFull, W, H) : null,
        rimCover: set.cover || 0,
        frames: 0, stamp: ++stamps, leastPx, maxPx: 0,
      };
      const f = fScratch, o4 = o4Scratch, q3 = q3Scratch, zb = zbScratch, canon = canonPaths(), co = coScratch;
      const uhpDownL = C.uhp ? 1 - Math.exp(-set.r) : 0, uhpUpL = C.uhp ? Math.exp(set.r) - 1 : 0, uhpXL = C.uhp ? Math.sinh(set.r) : 0;
      const tiles = peirce ? peirceVisibleTiles(peirce, 3.2 * (PEIRCE_TILE / 2)) : null;
      // (Peirce's square: the outlines in the square's own plane stay while the sphere is not turned; a drag there slides the tiles)
      const liftKey = peirce ? F.toPicM.map((x) => x.toFixed(6)).join(',') : '';
      if (peirce && (!lifts || lifts.key !== liftKey || lifts.set !== set)) lifts = { key: liftKey, set, of: new Map() };
      // (where a scroll of this size is laid: with all the others, or with those of its own step)
      const laidIn = (px) => {
        if (px >= CLOCK_EDGED || mesh) return laid;
        const b = sizeOf(px);
        return laid.sizes[b] || (laid.sizes[b] = { both: mk(), fill: mk(), edge: mk(), body: clockBody(sizePx(b)), line: limb ? clockBody(sizePx(b)) : clockEdge(sizePx(b)) });
      };
      // (a scroll drawn in pieces that is not all there yet has its full part filled in its own strength)
      const itemsOf = (vi, px) => { if (mesh || px >= CLOCK_WHOLE) return laid.items[vi]; const b = sizeOf(px), kind = laid.faint[vi]; return kind[b] || (kind[b] = []); };
      const dotAt = mesh
        ? (vi, sx, sy, px, strength) => {
          const fade = Math.max(0, Math.min(FADES - 1, Math.ceil(FADES * strength) - 1));
          const r = px > 1.2 ? 0.5 * px : 0.6;
          laid.dotList[vi].push(sx, sy, r, (fade + 1) / FADES);
          laid.dotted++;
        }
        : (vi, sx, sy, px, strength) => {
          // (a round dot, half the scroll's reach across at least, in one of FADES strengths)
          const fade = Math.max(0, Math.min(FADES - 1, Math.ceil(FADES * strength) - 1)), kind = laid.dots[vi];
          const path = kind[fade] || (kind[fade] = mk()), r = px > 1.2 ? 0.5 * px : 0.6;
          if (path) { path.moveTo(sx + r, sy); path.arc(sx, sy, r, 0, TAU); }
          laid.dotted++;
        };
      // A globe scroll fits inside this spherical cap, including the small
      // differences between its levels of detail. Cull only wholly hidden caps.
      const behind = kind === 'S' && limb && set.r < 1.5 ? -Math.sin(Math.min(1.5, set.r * 1.02)) - 1e-6 : -Infinity;
      for (let ci = 0; ci < copies.length; ci++) {
        // Most copies size down to a dot or miss the pane. Project the
        // centre the walk already has before composing a whole matrix.
        const c = copies[ci], st0 = C.put(T, c.p, o4);
        if (!st0 || o4[3] < behind) continue;
        const sx = o4[0], sy = o4[1], px = set.r * o4[2];
        if (!(px >= leastPx)) continue;
        if (!C.pieces && (sx < 0 || sx > W || sy < 0 || sy > H)) {
          if (C.uhp) {
            const k = o4[2], dDown = k * uhpDownL, dUp = k * uhpUpL, dX = k * uhpXL;
            if (sx < -dX || sx > W + dX || sy < -dDown || sy > H + dUp) continue;
          } else {
            const far = C.reach(T, c.p, set.r, o4[2]);
            if (sx < -far || sx > W + far || sy < -far || sy > H + far) continue;
          }
        }
        // (a dot alone under CLOCK_DOT, and gone at leastPx; from there to CLOCK_WHOLE it goes as its scroll comes)
        const body = clockBody(px), dot = body < 1 && st0 === 1 ? (1 - body) * Math.min(1, (px - leastPx) / (dotFull - leastPx)) : 0;
        if (dot > 0 && !(laid.instances && body > 0)) {
          if (peirce) {
            // (a dot in every tile that shows it: the tiles of one kind are slid copies, those of the other turned half round)
            peirceOf((C.space(T, c.p, q3), q3), zb);
            for (const tl of tiles) {
              const x = peirce.cx + peirce.S * ((tl.even ? tl.m * PEIRCE_TILE + zb[0] : tl.m * PEIRCE_TILE - zb[0]) + peirce.ox), y = peirce.cy - peirce.S * ((tl.even ? tl.n * PEIRCE_TILE + zb[1] : tl.n * PEIRCE_TILE - zb[1]) + peirce.oy);
              if (x > -px && x < W + px && y > -px && y < H + px) dotAt(c.vi, x, y, px, dot);
            }
          } else dotAt(c.vi, sx, sy, px, dot);
        }
        if (!(body > 0)) continue;
        const P = inPic(c.M);
        if (laid.instances) {
          // On the ordinary plane, each copy of a given phase is an
          // isometry of one scroll. Measure its axes in screen pixels.
          if (!C.put(P, set.nodes[1], o4)) continue;
          const a = (o4[0] - sx) / px, b = (o4[1] - sy) / px;
          if (!C.put(P, set.nodes[3], o4)) continue;
          const copies = laid.instances[c.vi];
          if (!copies.length) {
            const mat = { a: px, b: 0, c: 0, d: px, e: 0, f: 0 };
            laid.slid[c.vi].push({ lod: px > 240 ? 0 : lodOf(px), px, mat });
            if (dot > 0) laid.dotList[c.vi].push(0, 0, dotR(px), dot);
          }
          copies.push(a, (o4[0] - sx) / px, sx, b, (o4[1] - sy) / px, sy);
          if (audit) figures.add(ci, sx, sy, px);
          if (px > laid.maxPx) laid.maxPx = px;
          laid.drawn++; laid.fitted++;
          continue;
        }
        if (!C.pieces) {
          // ---- a scroll drawn whole: its outline carried to the screen, then one smooth curve through it
          // Use the finest outline (SCROLLS[0]) above 240 px on both 2D and WebGL so strong zoom matches across rest and motion.
          const lod = px > 240 ? 0 : lodOf(px), src = set.bodies[lod], n = src.length;
          let ok = true, done = false, pts = null;
          if (px <= FIT_PX) {
            // A scroll that is not large: seven places of its frame are carried to the screen (CLOCK_NODES). The map of
            // the second order through the first six puts the seventh somewhere; where that is within FIT_TOL of where
            // the chart puts it, the outline goes by that map (a fifth to a twentieth of the points to carry), and
            // where it is not, point by point. On the flat plane the map is the chart itself.
            const maxR2 = (0.25 * rim) * (0.25 * rim);
            for (let k = 0; k < 7 && ok; k++) {
              if (C.put(P, set.nodes[k], o4) !== 1) { ok = false; break; }
              if (k) { const dx = o4[0] - f[0], dy = o4[1] - f[1]; if (dx * dx + dy * dy > maxR2) { ok = false; break; } }
              f[2 * k] = o4[0]; f[2 * k + 1] = o4[1];
            }
            if (ok) {
              const a = CLOCK_NODES[5][0], own = canonPoints()[lod], cx = CLOCK_NODES[6][0], cy = CLOCK_NODES[6][1];
              let miss = 0;
              for (let d = 0; d < 2; d++) {
                const c0 = f[d], c1 = (f[2 + d] - f[4 + d]) / 2, c3 = (f[2 + d] + f[4 + d]) / 2 - c0, c2 = (f[6 + d] - f[8 + d]) / 2, c4 = (f[6 + d] + f[8 + d]) / 2 - c0;
                const c5 = (f[10 + d] - c0 - (c1 + c2) * a) / (a * a) - c3 - c4;
                co[6 * d] = c0; co[6 * d + 1] = c1; co[6 * d + 2] = c2; co[6 * d + 3] = c3; co[6 * d + 4] = c4; co[6 * d + 5] = c5;
                miss = Math.max(miss, Math.abs(c0 + c1 * cx + c2 * cy + c3 * cx * cx + c4 * cy * cy + c5 * cx * cy - f[12 + d]));
              }
              // A small scroll that the map hardly bends (its second-order part moves no point by SLID_BEND of the
              // scroll's reach): the scroll's own outline, stretched and slid to its place by the browser in one
              // step, with no point of it carried here. Most of the scrolls of a fine tiling are such, hundreds in
              // a frame.
              if (miss <= FIT_TOL && px < SLID_PX && canon && Math.abs(co[3]) + Math.abs(co[4]) + Math.abs(co[5]) < SLID_BEND * px && Math.abs(co[9]) + Math.abs(co[10]) + Math.abs(co[11]) < SLID_BEND * px) {
                let sl = slidPool.length ? slidPool.pop() : null;
                if (!sl) sl = { lod: 0, mat: { a: 0, b: 0, c: 0, d: 0, e: 0, f: 0 }, px: 0 };
                sl.lod = lod; sl.px = px;
                sl.mat.a = co[1]; sl.mat.b = co[7]; sl.mat.c = co[2]; sl.mat.d = co[8]; sl.mat.e = co[0]; sl.mat.f = co[6];
                const path = laidIn(px).both;
                if (path) path.addPath(canon[lod], sl.mat);
                laid.slid[c.vi].push(sl);
                if (px > laid.maxPx) laid.maxPx = px;
                laid.drawn++; laid.fitted++;
                continue;
              }
              if (miss <= FIT_TOL) {
                pts = take(2 * n);
                const a0 = co[0], a1 = co[1], a2 = co[2], a3 = co[3], a4 = co[4], a5 = co[5], b0 = co[6], b1 = co[7], b2 = co[8], b3 = co[9], b4 = co[10], b5 = co[11];
                for (let i = 0, e = 2 * n; i < e; i += 2) {
                  const x = own[i], y = own[i + 1], xx = x * x, yy = y * y, xy = x * y;
                  pts[i] = a0 + a1 * x + a2 * y + a3 * xx + a4 * yy + a5 * xy;
                  pts[i + 1] = b0 + b1 * x + b2 * y + b3 * xx + b4 * yy + b5 * xy;
                }
                done = true; laid.fitted++;
              }
            }
            ok = true;
          }
          if (!done) {
            pts = take(2 * n);
            // On a continuous chart even a long projected edge is valid at high zoom.
            for (let i = 0; i < n; i++) {
              if (C.put(P, src[i], o4) !== 1) { ok = false; break; }
              pts[2 * i] = o4[0]; pts[2 * i + 1] = o4[1];
            }
          }
          if (!ok) { const b = spare.get(2 * n); if (b) b.push(pts); else spare.set(2 * n, [pts]); continue; }
          if (audit) figures.add(ci, sx, sy, px);
          const flat = px < FLAT_PX, runs0 = FULL_RUNS[lod], targetList = (flat ? laid.flats : laid.items)[c.vi];
          const path0 = P2 ? laidIn(px).both : null;
          if (path0) { if (flat) flatAll(path0, pts, n); else smoothAll(path0, pts, n); }
          let it = itemPool.length ? itemPool.pop() : null;
          if (!it) it = { lod: 0, px: 0, pts: null, runs: null, flat: false };
          it.lod = lod; it.px = px; it.pts = pts; it.runs = runs0; it.flat = flat;
          targetList.push(it);
          if (px > laid.maxPx) laid.maxPx = px;
          laid.drawn++;
          continue;
        }
        // ---- a scroll drawn in pieces: every point where the chart puts it, with what is hidden told apart. One
        // that fills the picture is drawn with the finest outline: a chart that hides and tears also bends.
        const lod = (px > 240 || (mesh && kind === 'S' && set.r >= 0.45 && px > 80)) ? 0 : lodOf(px), M = SCROLLS[lod], src = set.bodies[lod], n = src.length;
        if (peirce) {
          // The outline in the square's own plane, point after point along the ladder, each the nearest of its
          // places to the one before (the left ends from rung to rung, each right end from its left one): what is
          // near on the sphere stays near in the plane, whichever tiles the scroll lies over.
          //
          // Except round the chart's four branch points (on the sphere's equator, where the square's plane shows
          // a full turn of the sphere as a half turn): a piece of the band that lies over one, or close by, has no
          // one place in the plane. Those pieces (`near`) are cut into small cells, the smaller the closer to the
          // point, and each cell is put where the chart puts it, by itself.
          const keyL = ci + '|' + lod;
          let LL = lifts.of.get(keyL);
          if (!LL) {
            const L = new Float32Array(2 * n), X = new Float32Array(3 * n), rungs = M.rl.length, near = new Uint8Array(rungs), cells = [];
            for (let i = 0; i < n; i++) { C.space(P, src[i], q3); X[3 * i] = q3[0]; X[3 * i + 1] = q3[1]; X[3 * i + 2] = q3[2]; }
            const at = (i) => ((i % n) + n) % n;
            // (the nearest of a point's places in the plane to the place (pu, pv), into zb)
            const place = (q, pu, pv) => {
              peirceOf(q, zb);
              const u0 = zb[0], v0 = zb[1], m0 = Math.round(pu / PEIRCE_TILE), n0 = Math.round(pv / PEIRCE_TILE);
              let bd = Infinity;
              for (let dm = -1; dm <= 1; dm++) for (let dn = -1; dn <= 1; dn++) {
                const mm = m0 + dm, nn = n0 + dn, even = ((mm + nn) & 1) === 0;
                const u = even ? mm * PEIRCE_TILE + u0 : mm * PEIRCE_TILE - u0, v = even ? nn * PEIRCE_TILE + v0 : nn * PEIRCE_TILE - v0;
                const d = (u - pu) * (u - pu) + (v - pv) * (v - pv);
                if (d < bd) { bd = d; zb[0] = u; zb[1] = v; }
              }
            };
            const lift = (i, from) => {
              q3[0] = X[3 * i]; q3[1] = X[3 * i + 1]; q3[2] = X[3 * i + 2];
              if (from < 0) peirceOf(q3, zb); else place(q3, L[2 * from], L[2 * from + 1]);
              L[2 * i] = zb[0]; L[2 * i + 1] = zb[1];
            };
            lift(M.tip, -1);
            for (let k = 1; k < rungs; k++) {
              const li = at(M.tip + k), ri = at(M.tip - k);
              lift(li, at(M.tip + k - 1));
              if (ri !== li) lift(ri, li);
            }
            // how near a place of the sphere is to a branch point: the least of its distances to the four (as chords)
            const toBranch = (x, y, z) => Math.sqrt(Math.min((1 - Math.abs(x)) * 2, (1 - Math.abs(y)) * 2));
            const pa = [0, 0, 0], pb = [0, 0, 0], pc = [0, 0, 0], pd = [0, 0, 0], cz = [0, 0, 0, 0, 0, 0, 0, 0];
            // (the point of a piece at the part s along it and t across it, into o)
            const inPiece = (ia, ib, ic, id, sg, tt, o) => {
              const wa = (1 - sg) * (1 - tt), wb = sg * (1 - tt), wc = sg * tt, wd = (1 - sg) * tt;
              let x = wa * X[3 * ia] + wb * X[3 * ib] + wc * X[3 * ic] + wd * X[3 * id], y = wa * X[3 * ia + 1] + wb * X[3 * ib + 1] + wc * X[3 * ic + 1] + wd * X[3 * id + 1], z = wa * X[3 * ia + 2] + wb * X[3 * ib + 2] + wc * X[3 * ic + 2] + wd * X[3 * id + 2];
              const l = Math.sqrt(x * x + y * y + z * z) || 1;
              o[0] = x / l; o[1] = y / l; o[2] = z / l;
            };
            const cut = (k, ia, ib, ic, id, s0, s1, t0, t1, depth, edge) => {
              inPiece(ia, ib, ic, id, s0, t0, pa); inPiece(ia, ib, ic, id, s1, t0, pb); inPiece(ia, ib, ic, id, s1, t1, pc); inPiece(ia, ib, ic, id, s0, t1, pd);
              const mx = pa[0] + pb[0] + pc[0] + pd[0], my = pa[1] + pb[1] + pc[1] + pd[1], mz = pa[2] + pb[2] + pc[2] + pd[2], ml = Math.sqrt(mx * mx + my * my + mz * mz) || 1;
              const size = Math.max(
                Math.sqrt((pa[0] - pc[0]) * (pa[0] - pc[0]) + (pa[1] - pc[1]) * (pa[1] - pc[1]) + (pa[2] - pc[2]) * (pa[2] - pc[2])),
                Math.sqrt((pb[0] - pd[0]) * (pb[0] - pd[0]) + (pb[1] - pd[1]) * (pb[1] - pd[1]) + (pb[2] - pd[2]) * (pb[2] - pd[2]))
              );
              const gap = toBranch(mx / ml, my / ml, mz / ml);
              if (depth < 22 && gap < 2.2 * size) {
                // (in two, across its longer way: the pieces of a band are long across it and short along it)
                const along = Math.sqrt((pa[0] - pb[0]) * (pa[0] - pb[0]) + (pa[1] - pb[1]) * (pa[1] - pb[1]) + (pa[2] - pb[2]) * (pa[2] - pb[2]))
                  + Math.sqrt((pd[0] - pc[0]) * (pd[0] - pc[0]) + (pd[1] - pc[1]) * (pd[1] - pc[1]) + (pd[2] - pc[2]) * (pd[2] - pc[2]));
                const across = Math.sqrt((pa[0] - pd[0]) * (pa[0] - pd[0]) + (pa[1] - pd[1]) * (pa[1] - pd[1]) + (pa[2] - pd[2]) * (pa[2] - pd[2]))
                  + Math.sqrt((pb[0] - pc[0]) * (pb[0] - pc[0]) + (pb[1] - pc[1]) * (pb[1] - pc[1]) + (pb[2] - pc[2]) * (pb[2] - pc[2]));
                if (along > across) { const sm = 0.5 * (s0 + s1); cut(k, ia, ib, ic, id, s0, sm, t0, t1, depth + 1, edge); cut(k, ia, ib, ic, id, sm, s1, t0, t1, depth + 1, edge); } else { const tm = 0.5 * (t0 + t1); cut(k, ia, ib, ic, id, s0, s1, t0, tm, depth + 1, edge); cut(k, ia, ib, ic, id, s0, s1, tm, t1, depth + 1, edge); }
                return;
              }
              if (gap < 2.2 * size) {
                // (the last cell, on the branch point itself: a small square about the point's own place in the
                // plane, as far out as the cell's corners stand from it. The band covers all round such a point.)
                const bx = Math.abs(mx) > Math.abs(my), bp = [bx ? Math.sign(mx) : 0, bx ? 0 : Math.sign(my), 0];
                s2ToPeirce(bp, zb);
                const zu = zb[0], zv = zb[1];
                let far2 = 0;
                for (const q of [pa, pb, pc, pd]) { place(q, zu, zv); far2 = Math.max(far2, Math.abs(zb[0] - zu), Math.abs(zb[1] - zv)); }
                cells.push(zu - far2, zv - far2, zu + far2, zv - far2, zu + far2, zv + far2, zu - far2, zv + far2, k + s0, k + s1, 0, 0);
                return;
              }
              // (the cell's four corners in the plane: the first where the chart's own square has it, the others near it)
              inPiece(ia, ib, ic, id, s0, t0, pa); peirceOf(pa, zb); cz[0] = zb[0]; cz[1] = zb[1];
              inPiece(ia, ib, ic, id, s1, t0, pb); place(pb, cz[0], cz[1]); cz[2] = zb[0]; cz[3] = zb[1];
              inPiece(ia, ib, ic, id, s1, t1, pc); place(pc, cz[2], cz[3]); cz[4] = zb[0]; cz[5] = zb[1];
              inPiece(ia, ib, ic, id, s0, t1, pd); place(pd, cz[0], cz[1]); cz[6] = zb[0]; cz[7] = zb[1];
              cells.push(cz[0], cz[1], cz[2], cz[3], cz[4], cz[5], cz[6], cz[7], k + s0, k + s1, edge && t0 === 0 ? 1 : 0, edge && t1 === 1 ? 1 : 0);
            };
            for (let k = 0; k + 1 < rungs; k++) {
              const ia = at(M.tip + k), ib = at(M.tip + k + 1), ic = at(M.tip - k - 1), id = at(M.tip - k);
              const mx = X[3 * ia] + X[3 * ib] + X[3 * ic] + X[3 * id], my = X[3 * ia + 1] + X[3 * ib + 1] + X[3 * ic + 1] + X[3 * id + 1], mz = X[3 * ia + 2] + X[3 * ib + 2] + X[3 * ic + 2] + X[3 * id + 2], ml = Math.sqrt(mx * mx + my * my + mz * mz) || 1;
              const size = Math.max(
                Math.sqrt((X[3 * ia] - X[3 * ic]) ** 2 + (X[3 * ia + 1] - X[3 * ic + 1]) ** 2 + (X[3 * ia + 2] - X[3 * ic + 2]) ** 2),
                Math.sqrt((X[3 * ib] - X[3 * id]) ** 2 + (X[3 * ib + 1] - X[3 * id + 1]) ** 2 + (X[3 * ib + 2] - X[3 * id + 2]) ** 2)
              );
              if (toBranch(mx / ml, my / ml, mz / ml) < 1.7 * size) near[k] = 1;
            }
            // (the pieces next to those are drawn both ways, as stretches of the band and in cells, so that the two
            // meet with no gap; their sides are the band's)
            for (let k = 0; k + 1 < rungs; k++) if (!near[k] && ((k > 0 && near[k - 1] === 1) || (k + 2 < rungs && near[k + 1] === 1))) near[k] = 2;
            for (let k = 0; k + 1 < rungs; k++) if (near[k]) cut(k, at(M.tip + k), at(M.tip + k + 1), at(M.tip - k - 1), at(M.tip - k), 0, 1, 0, 1, 0, near[k] === 1);
            LL = { L, near, cells: Float32Array.from(cells) };
            lifts.of.set(keyL, LL);
          }
          const L = LL.L, far = 0.3 * peirce.S * PEIRCE_TILE;
          let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
          for (let i = 0; i < n; i++) { u0 = Math.min(u0, L[2 * i]); u1 = Math.max(u1, L[2 * i]); v0 = Math.min(v0, L[2 * i + 1]); v1 = Math.max(v1, L[2 * i + 1]); }
          const cellsOn = [];
          for (const tl of tiles) {
            const mu = tl.m * PEIRCE_TILE, nv = tl.n * PEIRCE_TILE, sg = tl.even ? 1 : -1;
            const bx = peirce.cx + peirce.S * (mu + peirce.ox), by = peirce.cy - peirce.S * (nv + peirce.oy), kx = peirce.S * sg, ky = -peirce.S * sg;
            // (the cells round the branch points, each where this tile shows it)
            const Cc = LL.cells;
            for (let q = 0; q < Cc.length; q += 12) {
              const x0 = bx + kx * Cc[q], y0 = by + ky * Cc[q + 1];
              if (x0 < -80 || x0 > W + 80 || y0 < -80 || y0 > H + 80) continue;
              cellsOn.push(x0, y0, bx + kx * Cc[q + 2], by + ky * Cc[q + 3], bx + kx * Cc[q + 4], by + ky * Cc[q + 5], bx + kx * Cc[q + 6], by + ky * Cc[q + 7], Cc[q + 8], Cc[q + 9], Cc[q + 10], Cc[q + 11]);
            }
            const xa = bx + kx * u0, xb = bx + kx * u1, ya = by + ky * v0, yb = by + ky * v1;
            if (Math.max(xa, xb) < 0 || Math.min(xa, xb) > W || Math.max(ya, yb) < 0 || Math.min(ya, yb) > H) continue;
            const pts = take(2 * n);
            for (let i = 0; i < n; i++) { pts[2 * i] = bx + kx * L[2 * i]; pts[2 * i + 1] = by + ky * L[2 * i + 1]; }
            const runs = layPieces(laidIn(px), M, pts, null, far, LL.near);
            if (!runs.length) continue;
            itemsOf(c.vi, px).push({ lod, px, pts, runs });
            if (px > laid.maxPx) laid.maxPx = px;
            laid.drawn++;
          }
          if (cellsOn.length) {
            const cs = Float32Array.from(cellsOn), { fill: g, edge: e } = laidIn(px);
            for (let q = 0; q < cs.length; q += 12) {
              if (Math.abs(cs[q] - cs[q + 4]) + Math.abs(cs[q + 1] - cs[q + 5]) > far) { cs[q + 8] = cs[q + 9] = -1; continue; }   // (a cell the chart tears: left out)
              if (e && cs[q + 10]) { e.moveTo(cs[q], cs[q + 1]); e.lineTo(cs[q + 2], cs[q + 3]); }
              if (e && cs[q + 11]) { e.moveTo(cs[q + 6], cs[q + 7]); e.lineTo(cs[q + 4], cs[q + 5]); }
              // (each corner most of a pixel out from the cell's middle: neighbouring cells, which the chart bends a
              // little differently, then overlap by a hair instead of leaving a hairline between them)
              const mx = 0.25 * (cs[q] + cs[q + 2] + cs[q + 4] + cs[q + 6]), my = 0.25 * (cs[q + 1] + cs[q + 3] + cs[q + 5] + cs[q + 7]);
              for (let v = 0; v < 8; v += 2) { const dx = cs[q + v] - mx, dy = cs[q + v + 1] - my, l = Math.sqrt(dx * dx + dy * dy) || 1; cs[q + v] += (0.8 * dx) / l; cs[q + v + 1] += (0.8 * dy) / l; }
              if (g) { g.moveTo(cs[q], cs[q + 1]); g.lineTo(cs[q + 2], cs[q + 3]); g.lineTo(cs[q + 4], cs[q + 5]); g.lineTo(cs[q + 6], cs[q + 7]); }
            }
            itemsOf(c.vi, px).push({ lod, px, cells: cs, kept: null });
          }
          continue;
        }
        const pts = take(2 * n), pts3 = mesh && kind === 'S' && chart === 'globe' ? take(3 * n) : null, back = takeBytes(n);
        let shown = 0;
        for (let i = 0; i < n; i++) {
          const st = C.put(P, src[i], o4);
          pts[2 * i] = o4[0]; pts[2 * i + 1] = o4[1];
          if (pts3) { C.space(P, src[i], q3); pts3[3 * i] = q3[0]; pts3[3 * i + 1] = q3[1]; pts3[3 * i + 2] = q3[2]; }
          back[i] = st === 1 ? 0 : st === 2 ? 1 : 2;
          if (st === 1) shown++;
        }
        if (!shown) {
          const b = spare.get(2 * n);
          if (b) b.push(pts); else spare.set(2 * n, [pts]);
          if (pts3) { const b3 = spare.get(3 * n); if (b3) b3.push(pts3); else spare.set(3 * n, [pts3]); }
          continue;
        }
        if (limb && chart !== 'lambert') {
          // (behind a limb: the whole ladder is one stretch, and what is hidden of it lies along the limb)
          const whole = kind === 'S' && shown === n;
          const use3d = !!(pts3 && (!whole || set.r >= 0.45));
          if (pts3 && !use3d) { const b3 = spare.get(3 * n); if (b3) b3.push(pts3); else spare.set(3 * n, [pts3]); }
          const it = { lod, px, pts, pts3: use3d ? pts3 : null, runs: [0, M.rl.length - 1], back: whole ? null : back, limb };
          const L = laidIn(px);
          if (!mesh && !whole) layLimb(L, M, it);
          if (whole && L.fill) {
            // A fully visible globe scroll has the same cubic outline for its empty band and its edge.
            // Start at the same tip and keep each in drawing order so translucent neighbours blend once.
            const path = new Path2D();
            smoothRun(path, pts, n, M.tip, M.tip + n, true);
            L.fill.addPath(path);
            L.edge.addPath(path);
          }
          itemsOf(c.vi, px).push(it);
          if (px > laid.maxPx) laid.maxPx = px;
          laid.drawn++;
          continue;
        }
        const runs = layPieces(laidIn(px), M, pts, back, chart === 'lambert' ? 0.65 * limb.R : Math.max(4 * rim, 2 * px));
        if (!runs.length) continue;
        itemsOf(c.vi, px).push({ lod, px, pts, runs });
        if (px > laid.maxPx) laid.maxPx = px;
        laid.drawn++;
      }
      if (audit) {
        const fault = figures.finish(walked, T, C, W, H, travelBefore, travelBefore && deps.cameraTravel(), popsBefore !== pops);
        if (fault) deps.pop(fault);
      }
    }
    return { W, H, dark, kind, chart, discClip: (chart === 'projdisc' || chart === 'lambert') ? limb : null, t1, tWalk, tLay: now(), copies: copies.length };
  }

  /**
   * A scroll drawn in pieces: which stretches of its ladder the chart shows, as pairs of rungs [from, to, from, to…]
   * (`runs`), with the empty band of each stretch laid into L.fill and its two sides into L.edge. `back`: for each
   * point of the outline, 0 shown, 1 behind a limb (its place is then on the limb), 2 nowhere; null: all shown.
   * `far`: a piece of the band with a side longer than this is torn by the chart, and left out (0: none is).
   * `skip`: the pieces that are drawn some other way (Peirce's square: in cells, round a branch point).
   * A piece of the band, between a rung and the next, is drawn where one of its corners at least is shown and none
   * is nowhere; a side of it, where one of its two ends is shown.
   */
  function layPieces(L, M, pts, back, far, skip = null) {
    const n = M.n, tip = M.tip, last = M.rl.length - 1, runs = [];
    const at = (i) => ((i % n) + n) % n;
    let from = -1;
    for (let k = 0; k <= last; k++) {
      let ok = k < last && !(skip && skip[k] === 1);
      if (ok) {
        const a = at(tip + k), b = at(tip + k + 1), c = at(tip - k - 1), d = at(tip - k);
        if (back && ((back[a] && back[b] && back[c] && back[d]) || back[a] === 2 || back[b] === 2 || back[c] === 2 || back[d] === 2)) ok = false;
        else if (far > 0) {
          const ax = pts[2 * a], ay = pts[2 * a + 1], bx = pts[2 * b], by = pts[2 * b + 1], cx = pts[2 * c], cy = pts[2 * c + 1], dx = pts[2 * d], dy = pts[2 * d + 1];
          if (Math.abs(ax - bx) + Math.abs(ay - by) > far || Math.abs(ax - dx) + Math.abs(ay - dy) > far || Math.abs(cx - bx) + Math.abs(cy - by) > far || Math.abs(cx - dx) + Math.abs(cy - dy) > far) ok = false;
        }
      }
      if (ok) { if (from < 0) from = k; } else if (from >= 0) { runs.push(from, k); from = -1; }
    }
    const g = L.fill, e = L.edge;
    for (let r = 0; r < runs.length; r += 2) {
      const ka = runs[r], kb = runs[r + 1];
      if (g) band(g, { pts }, M, ka, kb, ka, kb);
      if (!e) continue;
      // the two sides: on each, the stretches whose steps have an end shown
      for (let side = 0; side < 2; side++) {
        const lo = side ? (kb === last ? -Infinity : tip - kb) : (ka === 0 ? -Infinity : tip + ka), hi = side ? (ka === 0 ? Infinity : tip - ka) : (kb === last ? Infinity : tip + kb);
        let open = -1;
        for (let k = ka; k <= kb; k++) {
          // (the step from the rung k to the next, on this side: from the place p to the place q round the outline)
          const p = side ? tip - k - 1 : tip + k, q = p + 1;
          const seen = k < kb && !(back && back[at(p)] && back[at(q)]);
          if (seen) { if (open < 0) open = k; } else if (open >= 0) {
            if (side) smoothRun(e, pts, n, tip - k, tip - open, true, lo, hi); else smoothRun(e, pts, n, tip + open, tip + k, true, lo, hi);
            open = -1;
          }
        }
      }
    }
    return runs;
  }

  /**
   * The band between the places x0 and x1 of a scroll's ladder, as one closed shape into the path g: along the left
   * side from the one to the other, across, and back along the right side. [ka, kb]: the stretch of the ladder that
   * the chart shows, which the shape lies in. `it`: the scroll as laid ({ pts, flat, back, limb }).
   */
  function band(g, it, M, x0, x1, ka, kb) {
    const n = M.n, tip = M.tip, last = M.rl.length - 1, pts = it.pts;
    if (it.flat) { flatRun(g, pts, n, tip + x0, tip + x1, true); flatRun(g, pts, n, tip - x1, tip - x0, false); return; }
    if (it.back && it.limb) {
      // (where a front's two ends are both hidden, the front itself is: the shape goes on along the limb there)
      const back = it.back, limb = it.limb, la = [0], lb = [0];
      limbRun(g, pts, n, tip + x0, tip + x1, true, back, limb);
      if (limbPlace(pts, n, tip + x1, back, limb, la) && limbPlace(pts, n, tip - x1, back, limb, lb)) limbArc(g, limb, la[0], lb[0]);
      limbRun(g, pts, n, tip - x1, tip - x0, false, back, limb);
      if (limbPlace(pts, n, tip - x0, back, limb, la) && limbPlace(pts, n, tip + x0, back, limb, lb)) limbArc(g, limb, la[0], lb[0]);
      return;
    }
    smoothRun(g, pts, n, tip + x0, tip + x1, true, ka === 0 ? -Infinity : tip + ka, kb === last ? Infinity : tip + kb);
    smoothRun(g, pts, n, tip - x1, tip - x0, false, kb === last ? -Infinity : tip - kb, ka === 0 ? Infinity : tip - ka);
  }

  /**
   * A scroll that passes behind a limb: its empty band into L.fill (what the globe shows of it), and into L.edge
   * its two sides where they are shown: each stretch of a side whose steps have an end in front of the limb.
   */
  function layLimb(L, M, it) {
    const n = M.n, tip = M.tip, last = M.rl.length - 1, back = it.back, pts = it.pts, e = L.edge, limb = it.limb;
    const at = (i) => ((i % n) + n) % n;
    // The point of the globe that is farthest from the eye, right behind the middle of the limb: does the scroll lie
    // over it? Where it does, the hidden part of the outline goes all the way round the limb, and what the outline
    // then encloses on the screen is everything but the scroll. It lies over it where a rung with both ends hidden
    // passes through the middle of the limb: where its two ends, on the limb, stand opposite one another. `it.pole`:
    // that place on the ladder. (A front that has passed it has the far point in the full part: `band`'s callers
    // then turn the shape inside out, by drawing the whole limb with it.)
    const ang = (i) => Math.atan2(pts[2 * i + 1] - limb.cy, pts[2 * i] - limb.cx);
    for (let k = 0; k < last && it.pole === undefined; k++) {
      const a = at(tip + k), b = at(tip + k + 1), c = at(tip - k - 1), d = at(tip - k);
      if (!(back[a] && back[b] && back[c] && back[d])) continue;
      // (how far apart the two ends of the rung stand on the limb, from this rung to the next: it passes a half turn?)
      const la = ang(a), ra = ang(d), d0 = turnTo(ra, la), d1 = d0 + turnTo(la, ang(b)) - turnTo(ra, ang(c));
      for (const half of [Math.PI, -Math.PI]) {
        if ((d0 - half) * (d1 - half) <= 0 && d1 !== d0) { it.pole = k + (half - d0) / (d1 - d0); break; }
      }
    }
    if (it.pole !== undefined && L.pole) { band(L.pole, it, M, 0, last, 0, last); L.pole.moveTo(limb.cx + limb.R, limb.cy); L.pole.arc(limb.cx, limb.cy, limb.R, 0, TAU); L.poled = true; } else if (L.fill) band(L.fill, it, M, 0, last, 0, last);
    if (!e) return;
    // (round the outline once, from the foot's tip: the steps with an end shown, in stretches)
    let open = -1;
    for (let q = 0; q <= n; q++) {
      const seen = q < n && !(back[at(tip + q)] && back[at(tip + q + 1)]);
      if (seen) { if (open < 0) open = q; } else if (open >= 0) { limbRun(e, pts, n, tip + open, tip + q, true, back, it.limb); open = -1; }
    }
  }

  /**
   * What each kind of copy shows at the time t: its part of the period, its colour, and (`spans`) between which two
   * places on each ladder it is full. Halfway through its period a band is full, and every scroll of the still print
   * stands there, whatever offset in time its copy has.
   */
  function kindsAt(t, spans = false, expo = null) {
    const cls = [], phases = [], inks = [];
    const useSweep = !!(expo && expo.dPhi > 1e-6 && expo.nSlices > 0);
    for (let v = 0; v < set.N; v++) {
      // Several group elements can have the same offset or show the same colour.
      // Only the offset moves the fill front, and which way time runs. Keep the class order for painting.
      const back = !still && clockBack(set, v), offset = (still || !set.m ? 0 : 2 * set.vals[v].t) + (back ? 1 : 0), colour = clockColour(set, v);
      if (!phases[offset]) {
        const ph = still ? 0.5 : clockPhase(set, v, t);
        if (useSweep) {
          const sw = (back ? fillSweepBack : fillSweep)(ph, expo.dPhi, expo.soft, expo.nSlices);
          phases[offset] = {
            ph,
            part: sw.part,
            span: spans ? SCROLLS.map((M) => fillRungs(ph, M)) : null,
            sweep: spans ? SCROLLS.map((M) => sweepRungs(sw, M)) : null,
          };
        } else {
          phases[offset] = { ph, part: fillShare(ph), span: spans ? SCROLLS.map((M) => fillRungs(ph, M)) : null, sweep: null };
        }
      }
      const { ph, part, span, sweep } = phases[offset];
      const ink = inks[colour] ??= clockInk(set.n, colour);
      cls.push({ ph, ink, part, colour, span, sweep, back });
    }
    return cls;
  }

  /** The picture, from what `prepare` laid, onto the canvas g (css pixels). `layers`: the two kept pictures may be used. */
  function paint(g, pr, layers, target = null) {
    const { W, H, dark, kind } = pr, tLay = now();
    // -- what each kind of copy shows now: its colour, and between which two places on its ladder it is full
    const t = still ? CLOCK_PERIOD / 2 : time(), N = set.N;
    const expo = clocksExposure(W, H, laid.maxPx || 0);
    const cls = kindsAt(t, true, expo);
    if (target) {
      const { gl, dst, w, h, flip, bg } = target;
      if (!drawClockMesh(gl, dst, w, h, flip, pr, laid, cls, bg)) return false;
      finishPaint(pr, cls, t, tLay, false);
      return true;
    }
    // the empty scrolls, the full parts in each kind's colour, then every scroll's outline over both. While the
    // picture stands, the empty scrolls and the outlines are the same at every frame: each is drawn once into a
    // picture of its own and laid down from there (a path of thousands of sides is filled and stroked once, not
    // sixty times a second: his note of Fri 11 Dec 2026, 11:48, the Clocks jerking on his phone). While it moves
    // they are drawn straight, since the next frame has other places.
    g.lineJoin = 'round'; g.lineCap = 'round';
    const tint = (a) => (dark ? `rgba(255,255,255,${a})` : `rgba(20,30,45,${a})`), emptyA = dark ? 0.10 : 0.09, lineA = dark ? 0.42 : 0.5;
    const edges = (h) => {
      h.lineJoin = 'round'; h.lineCap = 'round';
      for (const s of [laid, ...laid.sizes]) {
        const line = s === laid ? 1 : s ? s.line : 0;
        if (!(line > 0)) continue;
        h.strokeStyle = tint(lineA * line); h.lineWidth = 0.75 + 0.25 * line;
        if (s.both) h.stroke(s.both);
        if (s.edge) h.stroke(s.edge);
      }
    };
    // (laid.pole: a scroll that lies over a globe's far point, drawn inside out; see layLimb)
    // SC7: when still (Scrolls), full-size scrolls (s === laid, body === 1) are wholly covered by the opaque fill below.
    const empties = (h) => {
      for (const s of still ? laid.sizes : [laid, ...laid.sizes]) {
        if (!s) continue;
        h.fillStyle = tint(emptyA * (s === laid ? 1 : s.body));
        if (s.both) h.fill(s.both);
        if (s.fill) h.fill(s.fill);
        if (s.poled) h.fill(s.pole, 'evenodd');
      }
    };
    let kept = false;
    if (!still && layers && laid.frames > 0 && laid.both && (under || (under = layer())) && (over || (over = layer()))) {
      const dpr = canvas.width / Math.max(1, W), keepKey = laid.stamp + '|' + (dark ? 1 : 0) + '|' + canvas.width + 'x' + canvas.height;
      if (keptFor !== keepKey) {
        for (const [cv, lay] of [[under, empties], [over, edges]]) {
          if (cv.width !== canvas.width || cv.height !== canvas.height) { cv.width = canvas.width; cv.height = canvas.height; }
          const h = cv.getContext('2d');
          h.setTransform(1, 0, 0, 1, 0, 0); h.clearRect(0, 0, cv.width, cv.height); h.setTransform(dpr, 0, 0, dpr, 0, 0);
          lay(h);
        }
        keptFor = keepKey;
      }
      kept = true;
    }
    const clipDisc = !!(pr.discClip && typeof g.save === 'function' && typeof g.clip === 'function' && typeof g.restore === 'function');
    if (clipDisc) {
      g.save();
      g.beginPath();
      g.arc(pr.discClip.cx, pr.discClip.cy, pr.discClip.R, 0, TAU);
      g.clip();
    }
    if (laid.rimRing && typeof g.arc === 'function') {
      const rgb = clockRimColor(cls, dark, groundRgb(dark), laid.rimCover);
      if (rgb) paintRimRing2D(g, laid.rimRing, rgb);
    }
    if (kept) g.drawImage(under, 0, 0, W, H); else empties(g);
    const emptyRgb = emptyRgbOf(groundRgb(dark), dark);
    const frontFactor = 2 * expo.dPhi * (1 + expo.soft) * SCROLLS[1].total;
    const flatSweep = frontFactor * FLAT_PX >= 0.35;
    for (let v = 0; v < N; v++) {
      const k = cls[v], dotsV = laid.dots[v], flats = laid.flats[v] || [], slid = laid.slid[v] || [];
      if ((flats.length || slid.length) && typeof Path2D === 'function') {
        if (k.sweep && flatSweep) {
          const sw0 = k.sweep[0];
          for (let si = 0; si < sw0.slices.length; si++) {
            const paths = [], into = (px) => { const b = px < CLOCK_WHOLE ? sizeOf(px) : SIZES; return paths[b] || (paths[b] = new Path2D()); };
            for (const it of flats) {
              const M = SCROLLS[it.lod], sl = k.sweep[it.lod].slices[si];
              if (!sl) continue;
              const pad = it.px >= CLOCK_WHOLE ? 0.35 * (sl.r1 - sl.r0) : 0;
              const lo = sl.dir < 0 ? Math.max(0, sl.r0 - pad) : sl.r0;
              const hi = sl.dir > 0 ? Math.min(M.rl.length - 1, sl.r1 + pad) : sl.r1;
              if (hi > lo + 1e-9) band(into(it.px), it, M, lo, hi, 0, M.rl.length - 1);
            }
            if (slid.length) {
              const own = SCROLLS.map((M, lod) => {
                const sl = k.sweep[lod].slices[si];
                if (!sl || !(sl.r1 > sl.r0 + 1e-9)) return null;
                const q = new Path2D();
                band(q, { pts: canonPoints()[lod], flat: true }, M, sl.r0, sl.r1, 0, M.rl.length - 1);
                return q;
              });
              for (const it of slid) if (own[it.lod]) into(it.px).addPath(own[it.lod], it.mat);
            }
            const mix = clockMixRgb(emptyRgb, k.ink, sw0.slices[si].a);
            for (let b = 0; b <= SIZES; b++) if (paths[b]) { g.fillStyle = css(mix, b === SIZES ? 1 : clockBody(sizePx(b))); g.fill(paths[b]); }
          }
          const paths = [], into = (px) => { const b = px < CLOCK_WHOLE ? sizeOf(px) : SIZES; return paths[b] || (paths[b] = new Path2D()); };
          for (const it of flats) {
            const M = SCROLLS[it.lod];
            for (const [lo, hi] of k.sweep[it.lod].solids) if (hi > lo + 1e-9) band(into(it.px), it, M, lo, hi, 0, M.rl.length - 1);
          }
          if (slid.length) {
            const own = SCROLLS.map((M, lod) => {
              const slds = k.sweep[lod].solids;
              if (!slds.length) return null;
              const q = new Path2D();
              for (const [lo, hi] of slds) if (hi > lo + 1e-9) band(q, { pts: canonPoints()[lod], flat: true }, M, lo, hi, 0, M.rl.length - 1);
              return q;
            });
            for (const it of slid) if (own[it.lod]) into(it.px).addPath(own[it.lod], it.mat);
          }
          for (let b = 0; b <= SIZES; b++) if (paths[b]) { g.fillStyle = css(k.ink, b === SIZES ? 1 : clockBody(sizePx(b))); g.fill(paths[b]); }
        } else {
          // The small scrolls of this kind, drawn with straight sides. Their fronts move a fraction of a pixel a
          // frame (the largest of them is FLAT_PX in reach, some fifty pixels of band, which the colour runs along in
          // three seconds), so their full parts are worked out once for each hundred-and-twentieth of the period
          // and filled from one kept path until the next: while the picture stands, one frame in three.
          // (one path for the scrolls that are all there, the last, and one for each step of size below them)
          const stepKey = Math.floor(120 * k.ph);
          let kp = laid.flatKept[v];
          if (!kp || kp.step !== stepKey) {
            const paths = [], into = (px) => { const b = px < CLOCK_WHOLE ? sizeOf(px) : SIZES; return paths[b] || (paths[b] = new Path2D()); };
            for (const it of flats) {
              const span = k.span[it.lod];
              if (span && span[1] > span[0] + 1e-9) band(into(it.px), it, SCROLLS[it.lod], span[0], span[1], 0, SCROLLS[it.lod].rl.length - 1);
            }
            if (slid.length) {
              // (the full part of the scroll's own outline, once for each fineness, then stretched and slid to every such scroll)
              const own = SCROLLS.map((M, lod) => { const span = k.span[lod]; if (!span || !(span[1] > span[0] + 1e-9)) return null; const q = new Path2D(); band(q, { pts: canonPoints()[lod], flat: true }, M, span[0], span[1], 0, M.rl.length - 1); return q; });
              for (const it of slid) if (own[it.lod]) into(it.px).addPath(own[it.lod], it.mat);
            }
            kp = laid.flatKept[v] = { step: stepKey, paths };
          }
          for (let b = 0; b <= SIZES; b++) if (kp.paths[b]) { g.fillStyle = css(k.ink, b === SIZES ? 1 : clockBody(sizePx(b))); g.fill(kp.paths[b]); }
        }
      }
      for (let b = -1; b < laid.faint[v].length; b++) {
        const bodyA = b < 0 ? 1 : clockBody(sizePx(b));
        const items = b < 0 ? laid.items[v] : laid.faint[v][b], ink = css(k.ink, bodyA);
        if (!items || !items.length) continue;
        const sw0 = k.sweep ? k.sweep[0] : null;
        if (sw0 && sw0.slices.length) {
          for (let si = 0; si < sw0.slices.length; si++) {
            const sliceCol = css(clockMixRgb(emptyRgb, k.ink, sw0.slices[si].a), bodyA);
            let any = false, overSlice = null;
            g.beginPath();
            for (const it of items) {
              const M = SCROLLS[it.lod], sl = k.sweep[it.lod].slices[si];
              if (!sl) continue;
              if (it.cells) {
                const cs = it.cells;
                for (let q = 0; q < cs.length; q += 12) {
                  const s0 = cs[q + 8], s1 = cs[q + 9], lo = Math.max(sl.r0, s0), hi = Math.min(sl.r1, s1);
                  if (!(hi > lo + 1e-9) || !(s1 > s0)) continue;
                  const fa = (lo - s0) / (s1 - s0), fb = (hi - s0) / (s1 - s0);
                  const ax = cs[q], ay = cs[q + 1], bx = cs[q + 2], by = cs[q + 3], cx = cs[q + 4], cy = cs[q + 5], dx = cs[q + 6], dy = cs[q + 7];
                  g.moveTo(ax + fa * (bx - ax), ay + fa * (by - ay)); g.lineTo(ax + fb * (bx - ax), ay + fb * (by - ay));
                  g.lineTo(dx + fb * (cx - dx), dy + fb * (cy - dy)); g.lineTo(dx + fa * (cx - dx), dy + fa * (cy - dy));
                  any = true;
                }
                continue;
              }
              if (frontFactor * (it.px || 0) < 0.4) continue;
              const pad = b < 0 ? 0.35 * (sl.r1 - sl.r0) : 0;
              const sLo = sl.dir < 0 ? Math.max(0, sl.r0 - pad) : sl.r0;
              const sHi = sl.dir > 0 ? Math.min(M.rl.length - 1, sl.r1 + pad) : sl.r1;
              for (let r = 0; r < it.runs.length; r += 2) {
                const lo = Math.max(sLo, it.runs[r]), hi = Math.min(sHi, it.runs[r + 1]);
                if (!(hi > lo + 1e-9)) continue;
                if (it.pole !== undefined && it.pole > lo && it.pole < hi) { (overSlice || (overSlice = [])).push(it, M, lo, hi); continue; }
                band(g, it, M, lo, hi, it.runs[r], it.runs[r + 1]);
                any = true;
              }
            }
            if (any) { g.fillStyle = sliceCol; g.fill(); }
            for (let q = 0; overSlice && q < overSlice.length; q += 4) {
              const it = overSlice[q], lim = it.limb;
              g.beginPath();
              band(g, it, overSlice[q + 1], overSlice[q + 2], overSlice[q + 3], 0, overSlice[q + 1].rl.length - 1);
              g.moveTo(lim.cx + lim.R, lim.cy); g.arc(lim.cx, lim.cy, lim.R, 0, TAU);
              g.fillStyle = sliceCol; g.fill('evenodd');
            }
          }
        }
        let over0 = null, kept0 = null;
        g.beginPath();
        for (const it of items) {
          const span = k.span[it.lod], M = SCROLLS[it.lod], runs = it.runs;
          const sw = k.sweep ? k.sweep[it.lod] : null;
          const useStaticSpan = !sw || (!it.cells && frontFactor * (it.px || 0) < 0.4);
          const solids = useStaticSpan ? (span ? [span] : []) : sw.solids;
          if (!solids.length) continue;
          if (it.cells) {
            // (cells round a branch point: of each, the part between the two fronts; a cell runs from the place
            // cs[q + 8] to the place cs[q + 9] along the band, its first two corners on the one side of it)
            const cs = it.cells;
            // The cells of the pieces that are full from end to end are the same from frame to frame until a front
            // comes to the next rung: they are kept as one path (it.kept) and filled from there; the cells of the
            // two pieces the fronts are in go into the frame's own path.
            const solid = solids[0];
            const fullLo = Math.ceil(solid[0] - 1e-9), fullHi = Math.floor(solid[1] + 1e-9);
            if (fullHi > fullLo && typeof Path2D === 'function') {
              if (!it.kept || it.kept.lo !== fullLo || it.kept.hi !== fullHi) {
                const path = new Path2D();
                for (let q = 0; q < cs.length; q += 12) {
                  const s0 = cs[q + 8], s1 = cs[q + 9];
                  if (!(s1 > s0) || s0 < fullLo - 1e-6 || s1 > fullHi + 1e-6) continue;
                  path.moveTo(cs[q], cs[q + 1]); path.lineTo(cs[q + 2], cs[q + 3]); path.lineTo(cs[q + 4], cs[q + 5]); path.lineTo(cs[q + 6], cs[q + 7]);
                }
                it.kept = { lo: fullLo, hi: fullHi, path };
              }
              (kept0 || (kept0 = [])).push(it.kept.path);
            }
            for (const [rLo, rHi] of solids) {
              for (let q = 0; q < cs.length; q += 12) {
                const s0 = cs[q + 8], s1 = cs[q + 9], lo = Math.max(rLo, s0), hi = Math.min(rHi, s1);
                if (!(hi > lo + 1e-9) || !(s1 > s0)) continue;
                if (fullHi > fullLo && s0 >= fullLo - 1e-6 && s1 <= fullHi + 1e-6) continue;       // (in the kept path)
                const fa = (lo - s0) / (s1 - s0), fb = (hi - s0) / (s1 - s0);
                const ax = cs[q], ay = cs[q + 1], bx = cs[q + 2], by = cs[q + 3], cx = cs[q + 4], cy = cs[q + 5], dx = cs[q + 6], dy = cs[q + 7];
                g.moveTo(ax + fa * (bx - ax), ay + fa * (by - ay)); g.lineTo(ax + fb * (bx - ax), ay + fb * (by - ay));
                g.lineTo(dx + fb * (cx - dx), dy + fb * (cy - dy)); g.lineTo(dx + fa * (cx - dx), dy + fa * (cy - dy));
              }
            }
            continue;
          }
          // (of each stretch of the ladder that the chart shows, the part between the two fronts)
          for (const [rLo, rHi] of solids) {
            for (let r = 0; r < runs.length; r += 2) {
              const lo = Math.max(rLo, runs[r]), hi = Math.min(rHi, runs[r + 1]);
              if (!(hi > lo + 1e-9)) continue;
              // (the full part lies over a globe's far point: it is drawn by itself, inside out)
              if (it.pole !== undefined && it.pole > lo && it.pole < hi) { (over0 || (over0 = [])).push(it, M, lo, hi); continue; }
              band(g, it, M, lo, hi, runs[r], runs[r + 1]);
            }
          }
        }
        g.fillStyle = ink;
        g.fill();
        if (kept0) for (const path of kept0) g.fill(path);
        for (let q = 0; over0 && q < over0.length; q += 4) {
          const it = over0[q], lim = it.limb;
          g.beginPath();
          band(g, it, over0[q + 1], over0[q + 2], over0[q + 3], 0, over0[q + 1].rl.length - 1);
          g.moveTo(lim.cx + lim.R, lim.cy); g.arc(lim.cx, lim.cy, lim.R, 0, TAU);
          g.fill('evenodd');
        }
      }
      // (a dot is as strong as its scroll is full, and fainter the smaller it is)
      if (laid.dotted) for (let b = 0; dotsV && b < FADES; b++) {
        if (!dotsV[b]) continue;
        g.fillStyle = css(k.ink, (0.25 + 0.75 * k.part) * ((b + 1) / FADES));
        g.fill(dotsV[b]);
      }
    }
    if (kept) g.drawImage(over, 0, 0, W, H); else edges(g);
    if (clipDisc) {
      g.restore();
      if (layers && (pr.chart === 'projdisc' || pr.chart === 'lambert')) {
        drawSphereDiscRim(g, pr.discClip.cx, pr.discClip.cy, pr.discClip.R, pr.dark, pr.chart === 'projdisc');
      }
    }
    if (layers) laid.frames++;
    finishPaint(pr, cls, t, tLay, kept);
  }
  function finishPaint(pr, cls, t, tLay, kept) {
    const { kind } = pr;
    lastCls = cls;
    last = {
      ...last, mesh: laid.mesh, ball: false, copies: pr.copies, drawn: laid.drawn, dots: laid.dotted, fitted: laid.fitted, ms: now() - pr.t1, kind, problem: '', t, period: CLOCK_PERIOD, n: set.n, m: set.m, index: set.N, reach: set.r,
      least: laid.leastPx, cut: walked ? walked.cut : 0, pops, popLast, lost, baked: baked > 0, kept,
      parts: [pr.tWalk - pr.t1, pr.tLay - pr.tWalk, now() - tLay],
    };
  }

  /** The colour that shows behind this canvas (the stage's own ground), found once for each of the two themes. */
  const groundCache = createGroundBehind(canvas);
  const groundBehind = (dark) => groundCache.get(dark);
  const groundRgb = (dark) => groundCache.rgb(dark);
  // A native source has the same opaque stage and full resolution as
  // paintInto. Canvas remains the fallback for other charts and contexts.
  function meshOnto(size, gl, dst, w, h, flip) {
    if (!on || !gl.createVertexArray) return false;
    const pr = prepare(size, true);
    if (!pr) return false;
    const bg = groundRgb(pr.dark);
    return !!bg && paint(null, pr, false, { gl, dst, w, h, flip, bg });
  }
  function paintMesh(gl, dst, w, h, flip = false) {
    const size = paneSize();
    if (!meshOnto(size, gl, dst, w, h, flip)) return false;
    clear(size, true);
    if (!flip) {
      shutter.hide(); ball.hide();
      baked = now(); bakedNow = true; own = false; ownSharp = false;
    }
    return true;
  }
  // The Clocks canvas exactly overlays the pattern. Use the pane's cached size once for both clear
  // and prepare, avoiding layout reads after resizing the backing canvas.
  function paneSize() {
    const disc = deps.getDisc(), rect = disc && disc.rect();
    return rect ? { W: Math.round(rect.width), H: Math.round(rect.height) } : { W: 0, H: 0 };
  }
  /** The canvas here, at the picture's size, and empty. */
  function clear({ W, H }, forShutter = false) {
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    // The first frame through either shutter empties this canvas. Until the sharp
    // picture returns, clearing it again only damages a full-size compositor layer.
    if (forShutter && baked > 0) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
  }

  /** One frame of a flat surface on Riemann's sphere or the projective disc, on the ball's own canvas. true if it was drawn there. */
  function drawBall(size) {
    const m = deps.getModel(), disc = deps.getDisc();
    if (!m || m.kind !== 'E' || !disc || (disc.euclidChart !== 'riemann' && disc.euclidChart !== 'proj') || typeof disc.euclidGeom !== 'function') return false;
    const t1 = now(), dark = deps.dark ? !!deps.dark() : true, bg = groundRgb(dark), at = bg && scene(size);
    if (!at) return false;
    const t = still ? CLOCK_PERIOD / 2 : time(), cls = kindsAt(t), tLay = now();
    const expo = clocksExposure(size.W, size.H, 0);
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    if (!ball.draw({ set, W: size.W, H: size.H, dpr, G: disc.euclidGeom(), V: at.F.toPicM, kinds: cls, still, dark, ground: bg, shutter: deps.shutterFrames ? deps.shutterFrames() : 0, open: expo.open, period: set.period, at: t1, tier: deps.getTier ? deps.getTier() : 0 })) return false;
    const b = ball.stats();
    lastCls = cls;
    last = {
      ...last, mesh: true, ball: true, moments: b.moments, scale: b.scale, copies: b.copies, drawn: b.copies, fitted: 0, ms: now() - t1, t, period: CLOCK_PERIOD, n: set.n, m: set.m, index: set.N, reach: set.r, least: 0, cut: 0, popLast, lost, kept: false,
      parts: [0, tLay - t1, now() - tLay],
    };
    return true;
  }

  /** One frame on the canvas here. */
  function draw() {
    if (isGeoStale(deps.getModel?.())) { last = { ...last, problem: 'stale geo' }; return; }
    lastDrawAt = clock();
    const size = paneSize(), had = ball.isShown();
    if (drawBall(size)) {
      if (!had) { clear(size); copies = []; copiesPose = null; laidPose = null; }          // (nothing stands under the ball's canvas)
      baked = 0; own = false; ownSharp = false;
      shutter.hide();
      return;
    }
    ball.hide();
    clear(size);
    baked = 0; own = false; ownSharp = false;
    shutter.hide();
    const pr = prepare(size);
    if (pr) paint(ctx, pr, true);
  }

  /**
   * One frame through the sphere's shutter: the picture as the eye has it while the sphere turns (the globe, the
   * stereographic chart) or Peirce's square slides. `motion`: what the page says of the frame's motion ({ kind: 'S',
   * omega: the turn a second, as a vector in the picture's frame; peirceVel: the square's slide a second; open: for
   * how long the shutter stands open, seconds }). true if the frame was drawn that way.
   */
  function sphereShutter(motion, overlay) {
    // (the step before this one, if the shutter drew it and the frame is the next: a frame the shutter did not draw,
    // and one over 60 ms after the last, count as rest, and after rest an exposure has no soft end)
    const at = now(), stepBefore = at - shutAt <= 60 ? shutTravelPx : 0;
    shutTravelPx = 0; shutAt = at; shutSharpOk = !motion;
    why = !motion ? 'no motion' : motion.kind !== 'S' ? 'not a sphere\'s motion' : !(motion.open > 0) ? 'shutter shut' : '';
    if (why) return false;
    const disc = deps.getDisc(), G = disc && disc.sphereGeom ? disc.sphereGeom() : null;
    if (!G) { why = 'no chart'; return false; }
    // (the turn a second: sphere-gl.js, sphereDeltaOmega, { wx, wy, wz, radPerSec }. And the time the shutter counts
    // for, as the pane's own sphere has it: half of a shutter that stands open longer than a frame)
    const chart = disc.sphereChart, om = motion.omega, w = om && om.radPerSec > 0 ? om.radPerSec : 0;
    // (the shutter's way is the frame's own step, the turn the picture really made since the frame before it: a
    // frame that came late has a longer way, none is longer than what was travelled, and a shutter set to less
    // than a frame is shorter than the step. One reading for every shutter: exposureSpan, chain-gl-geom.js)
    const open = exposureSpan(motion);
    if (open > 0) { syncMotionOpen = open; syncMotionMs = clock(); }
    let mode = 2, travel = 0, axis = null, angle = 0, slide = null;
    if (chart === 'peirce') {
      // (the sphere itself turning in Peirce's square: no shutter here for that)
      if (w * open * G.S > 0.75 || !motion.peirceVel) { shutSharpOk = w * open * G.S > 0.75; why = 'the sphere turns in the square'; return false; }
      slide = [G.S * motion.peirceVel[0] * open, -G.S * motion.peirceVel[1] * open];
      travel = Math.sqrt(slide[0] * slide[0] + slide[1] * slide[1]);
    } else {
      if (!(w > 1e-9)) { why = 'no turn'; return false; }
      mode = chart === 'globe' ? 0 : chart === 'projdisc' ? 3 : chart === 'lambert' ? 4 : 1;
      angle = w * open;
      axis = [om.wx / w, om.wy / w, om.wz / w];
      travel = angle * (mode === 0 ? G.Rpx : (mode === 3 || mode === 4 ? G.Rpx * 0.5 : G.S));
    }
    shutSharpOk = travel >= 0.6;
    if (!(travel >= 1.5)) { why = 'under a pixel and a half of travel'; return false; }
    shutTravelPx = travel;
    // (the blur comes on by degrees, as the pane's does: none at a pixel and a half of travel, all of it from three on)
    const ramp = Math.min(1, (travel - 1.5) / 1.5);
    const size = paneSize();
    clear(size, true); ball.hide();
    // (the exposure's soft end, as the rule asks at this step, this shutter setting and this picture's size)
    const frames = motion.shutter >= 0 ? motion.shutter : motion.open / (motion.frameT > 0 ? motion.frameT : 1 / 60);
    const soft = softEnd(travel, frames, stepBefore, Math.min(size.W, size.H));
    const most = mode === 1 ? travel * 0.5 * (1 + (G.rVis || 1) ** 2) : (mode === 3 ? 2 * travel : travel);
    const taps = Math.max(6, Math.min(96, Math.ceil((most * ramp * (1 + soft)) / 0.75)));
    const scale = (mode === 0 || mode === 3 || mode === 4) ? G.Rpx : G.S;
    const opts = {
      W: size.W, H: size.H, mode, geom: [G.cx, G.cy, scale], axis, angle: angle * ramp,
      slide: slide ? [slide[0] * ramp, slide[1] * ramp] : null, taps, soft,
    };
    // The globe has its own shutter. At phone sizes, resolving another
    // multisampled buffer cost more than the upload on the Pixel. The
    // iPads benefit from avoiding the full image transfer above 1 MP.
    if (canvas.width * canvas.height >= 1_000_000 &&
        shutter.blur({ ...opts, src: canvas, paintMesh, overlay })) {
      baked = now(); own = true; ownSharp = false; ownMarks = !!overlay; why = ''; ownTaps = shutter.moments(); ownSteps = 1 + soft;
      return true;
    }
    const pr = prepare(size);
    if (!pr || typeof document === 'undefined') return false;
    if (!srcCv) srcCv = document.createElement('canvas');
    if (srcCv.width !== canvas.width || srcCv.height !== canvas.height) { srcCv.width = canvas.width; srcCv.height = canvas.height; }
    const g = srcCv.getContext('2d'), dpr = canvas.width / Math.max(1, pr.W);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bg = groundBehind(pr.dark);
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, pr.W, pr.H); } else g.clearRect(0, 0, pr.W, pr.H);
    paint(g, pr, false);
    if (overlay) g.drawImage(overlay, 0, 0, pr.W, pr.H);
    const done = shutter.blur({ ...opts, src: srcCv });
    if (!done) { why = 'the shutter\'s canvas would not draw'; return false; }
    baked = now(); own = true; ownSharp = false; ownMarks = !!overlay; why = ''; ownTaps = shutter.moments(); ownSteps = 1 + soft;
    return true;
  }
  function sphereSharpGL() {
    if (canvas.width * canvas.height < 1_000_000) return false;
    const size = paneSize();
    clear(size, true); ball.hide();
    if (!shutter.present({ W: size.W, H: size.H, src: canvas, paintMesh })) return false;
    lastDrawAt = clock(); baked = 0; own = false; ownSharp = true; ownMarks = false; ownTaps = 0; ownSteps = 0;
    return true;
  }

  // On WebKit, linking both programs and checking the multisample target
  // on the first drag can cost two frames. Prepare them in separate idle
  // turns, without changing clock time or revealing either canvas. And in a
  // third the moving picture itself, once for a surface, a chart and a size:
  // its first laying took 10 to 15 ms more than the next ones (new arrays,
  // code not run before), and it was the first turn that paid them (his note
  // of Fri 11 Dec 2026, 11:24: "I rotated and there was some jitteriness in
  // the beginning").
  let warmTimer = 0, rehearsed = {};
  /** The mesh of the picture as it stands, onto a picture nobody sees. What stands on the canvases, and its layout, stay. */
  function rehearse(gl, dst, w, h) {
    const keep = [laid, laidPose, laidSet, last, lastCls];
    laid = null; laidPose = null; rehearsing = true;
    try { return meshOnto(paneSize(), gl, dst, w, h, false); } finally { rehearsing = false; giveBack(laid); [laid, laidPose, laidSet, last, lastCls] = keep; }
  }
  function cancelWarm() {
    if (warmTimer) { clearTimeout(warmTimer); warmTimer = 0; }
  }
  function warmAtRest(o) {
    if (!o?.rest || o.motion || !set || (!last.drawn && !last.dots)) return;
    const disc = deps.getDisc(), chain = disc?.getChainGL?.();
    if (!chain?.isReady()) return;
    const sphere = o.kind === 'S';
    // The disc can draw ordinary marks in the mesh pass. Ring badges need the overlay.
    const hasRingOrd = !!(o.marks && o.orders?.some(isRingOrder) && o.scene?.cones?.length);
    const hasRungs = !!(o.marks && o.kind === 'H' && o.scene?.rungs?.length);
    const marksOverlay = o.marks && (o.chart === 'ring' ? hasRingOrd : (o.kind !== 'H' || o.orders?.some(isRingOrder)));
    if (!sphere && ((o.kind !== 'H' && o.chart !== 'plane' && o.chart !== 'ring') || o.over || marksOverlay || hasRungs || o.preview ||
        (o.kind !== 'H' && o.names?.some(Boolean)) || o.sel?.cones?.size || o.sel?.cuts?.size || o.mark?.size || o.scene?.funnels?.length)) return;
    const source = sphere ? canvas : disc.canvas;
    const { width, height } = source;
    const mesh = !sphere || width * height >= 1_000_000;
    const scene = [width, height, disc.chart, disc.sphereChart, disc.euclidChart].join('|');
    const size = paneSize();
    function warm(step) {
      warmTimer = 0;
      if (!on || baked || !chain.isReady() || disc.moving() || disc.holding() ||
          width !== source.width || height !== source.height || canvas.checkVisibility?.() === false) return;
      try {
        if (step === 2) {
          rehearsed = { set, scene };
          if (sphere) shutter.rehearse(width, height, rehearse, disc.sphereChart === 'globe', size.W, size.H); else chain.prepareMeshTarget(width, height, rehearse);
          return;
        }
        if (!step) groundBehind(deps.dark ? !!deps.dark() : true);
        if (sphere) {
          if (!shutter.warm(width, height, step > 0, !mesh && disc.sphereChart === 'globe', size.W, size.H) && !step) return;
        } else {
          const warmDots = last.dots >= CLOCK_DOT_BATCH;
          chain.prepareMeshTarget(width, height, step ? (gl, target, w, h) => warmClockMesh(gl, target, w, h, warmDots) : null);
        }
        if (mesh && (!step || rehearsed.set !== set || rehearsed.scene !== scene)) warmTimer = setTimeout(() => warm(step + 1), 32);
      } catch { /* An unavailable target keeps the normal draw-time fallback. */ }
    }
    warmTimer = setTimeout(() => warm(0), 48);
  }

  // (while the picture moves the pane draws at every frame and the scrolls are drawn with it, in sync(): the frame's
  // own turn then draws nothing more. One drawing a frame, whichever of the two comes first in it. And while the
  // pane has the scrolls in its own picture, blurred by the shutter, nothing is drawn here: the pane draws a sharp
  // picture when the motion ends, and the scrolls come back with it. Should it not, they come back by themselves.)
  let syncedAt = -Infinity, lastDrawAt = -Infinity, idleAnimating = false;      // (when the scrolls were drawn last: shown, below)
  const BAKED_MOST = 220;
  const reqTick = (fn) => (typeof deps.requestFrame === 'function' ? deps.requestFrame(fn) : requestAnimationFrame(fn));
  const cancelTick = (id) => (typeof deps.cancelFrame === 'function' ? deps.cancelFrame(id) : cancelAnimationFrame(id));
  const endIdleAnim = () => { if (idleAnimating) { idleAnimating = false; if (typeof deps.onIdle === 'function') deps.onIdle(); } };
  const tick = (t) => {
    raf = 0;
    if (!on) { endIdleAnim(); return; }
    // Only skip this tick when sync() already drew in the *same* animation frame (not a prior frame
    // where loop ran after tick in ahead.js's flush, which otherwise drops a frame when zooming/motion stops: n-1212-195919).
    const frameT = clock(), hasTimeline = typeof document !== 'undefined' && document.timeline && typeof document.timeline.currentTime === 'number';
    const stale = isGeoStale(deps.getModel?.());
    if (hasTimeline ? frameT === syncedAt : Math.abs(frameT - syncedAt) < 4) { syncedAt = -Infinity; idleAnimating = false; }
    else if (baked > 0) {
      // (the pane has not drawn for a while: it is asked for its sharp picture, and the scrolls come back with it, in
      // sync(). They are not drawn here over the pane's blurred picture of them. Only if it does not come at all.)
      if (now() - baked > BAKED_MOST) { if (deps.redraw) deps.redraw(); if (!stale && now() - baked > 4 * BAKED_MOST) draw(); }
    } else if (!stale && !still && held === null && deps.isShown?.() !== false && !deps.paneAnimating?.()) {
      // The colour has its own animation loop while the pattern stands still. It draws in the frames
      // that are pictures by the page's pacer. Never gate sync(), an explicit seek, or recovery of the
      // sharp picture above.
      if (!deps.pictureDue || deps.pictureDue(t)) {
        draw();
        idleAnimating = true;
        if (typeof deps.onFrame === 'function') deps.onFrame(t);
      }
    } else {
      endIdleAnim();
    }
    if (!still || baked) raf = reqTick(tick);
    else endIdleAnim();
  };
  function setOn(want, staticFill = false) {
    want = !!want;
    if (want === on && staticFill === still) return;
    cancelWarm();
    if (raf) { cancelTick(raf); raf = 0; }
    endIdleAnim();
    on = want;
    resetAnimClock();
    if (figures) figures.reset();
    still = staticFill;
    canvas.hidden = !on;
    baked = 0; bakedNow = false; own = false; ownSharp = false;
    shutter.hide(); ball.hide();
    if (on) {
      syncedAt = -Infinity;
      lastDrawAt = -Infinity;
      copiesPose = laidPose = null;
      if (!still) {
        if (!t0) t0 = clock();
        if (!raf) raf = reqTick(tick);
      }
    } else {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }
  return {
    setOn, paintMesh, isOn: () => on,
    /** The pane has drawn (`o`: what it was asked to draw): the scrolls for that same frame. */
    sync: (o) => {
      if (!on) return;
      cancelWarm();
      syncedAt = clock();
      if (o?.motion?.open > 0) { syncMotionOpen = exposureSpan(o.motion); syncMotionMs = syncedAt; }
      // A static print needs only the sharp-frame recovery after a shutter.
      if (still && !raf && (bakedNow || o?.motion)) raf = reqTick(tick);
      if (baked > 0 && bakedNow) { bakedNow = false; return; }              // (they are in the pane's own picture)
      if (o && o.kind === 'S' && sphereShutter(o.motion, o.sphereOverlay)) {
        // Leave the sharp layer intact when the shutter cannot draw.
        if (o.sphereOverlay) {
          const cv = o.sphereOverlay, ctx = cv.getContext('2d');
          ctx.save(); ctx.resetTransform(); ctx.clearRect(0, 0, cv.width, cv.height); ctx.restore();
        }
        return;
      }           // (or through the sphere's shutter)
      if (o && o.kind === 'S' && !o.rest && shutSharpOk && sphereSharpGL()) return;
      draw();
      warmAtRest(o);
    },
    /** Whether the scrolls now stand on the sphere's shutter's canvas (the page tells its meters that a blur is on). */
    shuttered: () => (on && own && baked > 0 ? ownTaps : on && ball.isShown() ? ball.taps() : 0),
    shutterPasses: () => (ball.isShown() ? 1 : shutter.passes()),
    ballStats: ball.stats,
    getGpuMetrics: () => (on && ball.isShown() ? ball.getGpuMetrics() : (on && shutter.isShown() ? shutter.getGpuMetrics() : null)),
    exposedMarks: () => on && own && baked > 0 && ownMarks,
    /** The length of that shutter's exposure, in steps of the picture: 1 the even step, up to 2 with its soft end. */
    shutterSteps: () => (on && own && baked > 0 ? ownSteps : on && ball.isShown() ? ball.steps() : 0),
    /**
     * The scrolls onto the pane's own canvas g (its transform set for css pixels), for the pane to blur with the
     * rest of the moving picture. true if they were drawn there: the canvas here is then left empty.
     */
    paintInto: (g) => {
      if (!on) return false;
      const pr = prepare();
      if (!pr) return false;
      g.save();
      // (the pane's shutter is made for a picture with no see-through parts: an empty scroll's faint tint came out
      // of it a third as strong. So the picture goes in on the ground that shows behind this canvas, and is the
      // same picture to the last pixel as the one that stands here while nothing moves.)
      const bg = groundBehind(pr.dark);
      if (bg) { g.fillStyle = bg; g.fillRect(0, 0, pr.W, pr.H); }
      paint(g, pr, false);
      g.restore();
      clear(pr, true);
      shutter.hide(); ball.hide();
      baked = now(); bakedNow = true; own = false; ownSharp = false;
      return true;
    },
    // A key press holds the frame already on screen. Unlike a seek it does not need a redraw.
    pause: (paused, at) => {
      const shown = on && !still && (Number.isFinite(lastDrawAt) || baked > 0);
      // A paused link without a saved time opens on the full scrolls.
      if (at === undefined && shown) at = last.t;
      holdAt(paused ? at ?? CLOCK_PERIOD / 2 : null);
    },
    pausedAt: () => held,
    /** The scrolls' own time now, in seconds: the held one where they stand (what the pencil's copies that run backwards come by: fluid-loop.js). */
    time: () => time(),
    seek: (t) => { holdAt(t); if (on && !(baked > 0)) draw(); else if (on && deps.redraw) deps.redraw(); return time(); },
    /**
     * For the checks: what is drawn, and the scrolls' places. `at`: up to 400 copies as { x, y (css pixels of the
     * canvas), px (the scroll's reach there), vi }.
     */
    /** The colour behind the canvas, for whoever compares this canvas with the pane's own picture (the page's probe). */
    ground: () => groundBehind(deps.dark ? !!deps.dark() : true),
    state: (most = 400) => {
      const laidAs = !last.ball && laid ? [laid.slid, laid.flats, [...laid.items, ...laid.faint.flat()]].map((lists) => lists.reduce((a, l) => a + (l ? l.length : 0), 0)) : [0, 0, 0];
      const classes = lastCls ? lastCls.map((k, v) => ({ vi: v, colour: k.colour, phase: k.ph, ...(k.back ? { back: true } : null), ink: k.ink.map((x) => Math.round(255 * x)) })) : [];
      return {
        on, still, held: !still && held !== null, ...last, laidAs, classes, baked: baked > 0, shutter: baked > 0 ? (own ? 'own' : ownSharp ? '' : 'pane') : '', why,
        at: on && set ? copies.slice(0, most).map((c) => {
          const disc = deps.getDisc(), p = (set.kind === 'H' ? onH : (x) => x)(apply3(mul3(copyView, c.M), set.q)), s = disc ? disc.toScreen(p) : null;
          return s ? { x: s[0], y: s[1], px: disc.unitAt ? set.r / disc.unitAt(p) : 0, vi: c.vi } : null;
        }).filter(Boolean) : [],
      };
    },
    /** Nearest visible scroll to screen point (lx, ly): { vi, colour, rgb, dist, x, y } or null. */
    nearestAt: (lx, ly) => {
      if (!on || !Number.isFinite(lx) || !Number.isFinite(ly)) return null;
      const size = paneSize(), at = scene(size);
      if (!at || !set) return null;
      const { m, disc, F } = at, kind = set.kind;
      const isBall = m.kind === 'E' && (disc.euclidChart === 'riemann' || disc.euclidChart === 'proj') && typeof disc.euclidGeom === 'function';
      if (!isBall && (!copies.length || !copyView)) prepare(size);
      const C = carrier(disc, kind);
      if (!C) return null;
      const T = !isBall && copyView ? copyView : F.toPicM;
      const PM = pmScratch;
      const inPic = (M) => {
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) PM[3 * i + j] = T[3 * i] * M[j] + T[3 * i + 1] * M[3 + j] + T[3 * i + 2] * M[6 + j];
        return PM;
      };
      const src = set.bodies[3], vn = src.length;
      const pts = new Float32Array(2 * vn), vis = new Uint8Array(vn);
      const maxDim = Math.max(size.W, size.H);
      let bestVi = -1, bestDist = Infinity, bestX = lx, bestY = ly;

      const considerList = (list) => {
        if (C.peirce) {
          const Prc = C.peirce, tiles = peirceVisibleTiles(Prc, 3.2 * (PEIRCE_TILE / 2));
          const place = (q, pu, pv) => {
            peirceOf(q, zbScratch);
            const u0 = zbScratch[0], v0 = zbScratch[1];
            const m0 = Math.round(pu / PEIRCE_TILE), n0 = Math.round(pv / PEIRCE_TILE);
            let bd = Infinity;
            for (let dm = -1; dm <= 1; dm++) for (let dn = -1; dn <= 1; dn++) {
              const mm = m0 + dm, nn = n0 + dn, even = ((mm + nn) & 1) === 0;
              const u = even ? mm * PEIRCE_TILE + u0 : mm * PEIRCE_TILE - u0;
              const v = even ? nn * PEIRCE_TILE + v0 : nn * PEIRCE_TILE - v0;
              const d = (u - pu) * (u - pu) + (v - pv) * (v - pv);
              if (d < bd) { bd = d; zbScratch[0] = u; zbScratch[1] = v; }
            }
          };
          for (let ci = 0; ci < list.length; ci++) {
            const c = list[ci];
            peirceOf((C.space(T, c.p, q3Scratch), q3Scratch), zbScratch);
            const u0 = zbScratch[0], v0 = zbScratch[1];
            for (let ti = 0; ti < tiles.length; ti++) {
              const tl = tiles[ti];
              const uc = tl.even ? tl.m * PEIRCE_TILE + u0 : tl.m * PEIRCE_TILE - u0;
              const vc = tl.even ? tl.n * PEIRCE_TILE + v0 : tl.n * PEIRCE_TILE - v0;
              const sx = Prc.cx + Prc.S * (uc + Prc.ox), sy = Prc.cy - Prc.S * (vc + Prc.oy);
              const dc = Math.hypot(lx - sx, ly - sy);
              const bound = Math.max(4, 3.5 * set.r * Prc.S);
              if (bound <= 0.25 * maxDim && dc - bound > bestDist) continue;
              const P = inPic(c.M);
              let pu = uc, pv = vc;
              for (let i = 0; i < vn; i++) {
                C.space(P, src[i], q3Scratch);
                place(q3Scratch, pu, pv);
                pu = zbScratch[0]; pv = zbScratch[1];
                pts[2 * i] = Prc.cx + Prc.S * (pu + Prc.ox);
                pts[2 * i + 1] = Prc.cy - Prc.S * (pv + Prc.oy);
              }
              const d = polyDist(lx, ly, pts, vn);
              if (d < bestDist) { bestDist = d; bestVi = c.vi; bestX = sx; bestY = sy; }
            }
          }
          return;
        }
        const behind = kind === 'S' && C.limb && set.r < 1.5 ? -Math.sin(Math.min(1.5, set.r * 1.02)) - 1e-6 : -Infinity;
        for (let ci = 0; ci < list.length; ci++) {
          const c = list[ci], st0 = C.put(T, c.p, o4Scratch);
          if (!st0) continue;
          if (C.limb && o4Scratch[3] < behind && o4Scratch[3] < -0.25) continue;
          const sx = o4Scratch[0], sy = o4Scratch[1], px = set.r * o4Scratch[2];
          if (!(px >= LEAST_PX * 0.5)) continue;
          const dc = Math.hypot(lx - sx, ly - sy);
          const bound = Math.max(2, 2.8 * px);
          if (px <= 0.25 * maxDim && dc - bound > bestDist) continue;
          if (px < CLOCK_DOT && st0 === 1) {
            const d = Math.max(0, dc - 0.5 * px);
            if (d < bestDist) { bestDist = d; bestVi = c.vi; bestX = sx; bestY = sy; }
            continue;
          }
          const P = inPic(c.M);
          let visCount = 0;
          for (let i = 0; i < vn; i++) {
            const st = C.put(P, src[i], o4Scratch);
            const okPt = st === 1;
            vis[i] = okPt ? 1 : 0;
            if (okPt) visCount++;
            pts[2 * i] = o4Scratch[0]; pts[2 * i + 1] = o4Scratch[1];
          }
          let d = Infinity;
          if (visCount === vn) {
            d = polyDist(lx, ly, pts, vn);
          } else if (visCount > 0) {
            for (let i = 0, j = vn - 1; i < vn; j = i++) {
              if (vis[i] && vis[j]) {
                const ax = pts[2 * j], ay = pts[2 * j + 1], bx = pts[2 * i], by = pts[2 * i + 1];
                const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
                let t = l2 > 1e-12 ? ((lx - ax) * dx + (ly - ay) * dy) / l2 : 0;
                if (t < 0) t = 0; else if (t > 1) t = 1;
                const s = Math.hypot(ax + t * dx - lx, ay + t * dy - ly);
                if (s < d) d = s;
              } else if (vis[i]) {
                const s = Math.hypot(pts[2 * i] - lx, pts[2 * i + 1] - ly);
                if (s < d) d = s;
              }
            }
          } else if (st0 === 1) {
            d = Math.max(0, dc - 0.5 * px);
          }
          if (d < bestDist) { bestDist = d; bestVi = c.vi; bestX = sx; bestY = sy; }
        }
      };

      if (isBall) {
        let pt = disc.toPoint(lx, ly);
        if (!pt) {
          const G = disc.euclidGeom(), dx = lx - G.cx, dy = ly - G.cy, len = Math.hypot(dx, dy) || 1;
          const r = Math.max(1, (G.Rpx || 100) - 1);
          pt = disc.toPoint(G.cx + (r * dx) / len, G.cy + (r * dy) / len);
        }
        if (pt && pt.p) {
          const x0 = F.toPiece(pt.p), loc = tcLocate(set.tc, x0);
          const rad = 3.2 * ((set.span || 0) + set.r);
          const near = clockCopies(set, (_M, p) => (Math.hypot(p[0] - x0[0], p[1] - x0[1]) <= rad ? 1 : 0), { M: loc.g, vi: loc.vi }, 48);
          considerList(near);
          if (bestVi < 0) { bestVi = loc.vi; bestDist = 0; }
        }
      } else {
        considerList(copies);
      }

      if (bestVi < 0) return null;
      const colour = clockColour(set, bestVi);
      return { vi: bestVi, colour, rgb: clockInk(set.n, colour), dist: bestDist, x: bestX, y: bestY };
    },
    /** The Clocks as a row of the pane's painters, of this view's members (clocksPainter, at the end of this file). */
    painter({ setOn }) { return clocksPainter(this, { setOn }); },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The Clocks as a row of the pane's painters (the registry the painters' lane P2 makes, src/pane-painters.js;
// docs/reports/refactor/design/spec-painters.md, sections 2 and 3, lane C). page.js wraps the pane's draw, blurInfo and
// renderPath for the Clocks in a block of its own ("const paneDraw = disc.draw"); the row is that block's lines, kept
// here with the Clocks, for the pane to ask as it asks its other painters, so that page.js registers the row and
// replaces nothing (the painters' lane P3). The lines are page.js's at 25ee6ed8 (2135-2159), word for word but for
// what each member is handed: `b` and `p`, the pane's own answers; `setOn` for page.js's clocksSync; `o` and #c2 from
// the frame's record, f.o and f.c2, for the draw's `o` and $('c2'). test/clocks-row.test.js holds them to git's lines
// (test/legacy/clocks-row.mjs).

/**
 * The `clocks` row, made of a Clocks view's members (createClocksView's, or any record of the same members), each
 * looked up when it is asked, as page.js asks them. `setOn`: the page's word on whether the Clocks are up (page.js,
 * clocksSync), said after every draw of the pane.
 *   name, layer       'clocks', 'under': their canvas lies under the pane's
 *   path(p)           the pane's word for its last picture (p) as the Clocks have it: '2d-blur' while their own
 *                     shutter holds the scrolls (renderPath)
 *   caps()            whether the Clocks are on: the pane is lent their painting (lend) only then, before it draws
 *   draw(plan, f, d)  after every draw of the pane, whether caps() said on or not: the sphere's marks laid open over
 *                     the scrolls (#c2, f.c2), the page's word, and the scrolls for that frame (sync); `o` is f.o.
 *                     It answers true: it did its part
 *   drew(b)           what the pane says it drew (b) as the Clocks have it while their own shutter is on (blurInfo)
 *   warm, release     null: the Clocks warm themselves at rest, inside sync (warmAtRest), and hold nothing to let go
 *   lend              into: the scrolls onto the pane's own canvas (paintInto); mesh: the scrolls as a mesh, through
 *                     the pane's shutter (paintMesh)
 */
export function clocksPainter(clocksView, { setOn }) {
  return {
    name: 'clocks',
    path: (p) => (clocksView.shuttered() ? '2d-blur' : p),
    layer: 'under',
    caps: () => clocksView.isOn(),
    draw: (plan, f, d) => {
      const o = f.o;
      // The sphere's canvas above the scrolls contains only the transparent
      // marks, names and rim. Expose them along with the scrolls.
      if (o?.kind === 'S' && o.underPaint && (o.marks || o.names?.some(Boolean))) o.sphereOverlay = f.c2;
      setOn(); clocksView.sync(o);
      return true;
    },
    drew: (b) => {
      const taps = clocksView.shuttered();
      if (!taps) return b;
      const marked = clocksView.exposedMarks();
      // (the moments stand over the exposure's whole length, so over one step there are that many fewer)
      const steps = clocksView.shutterSteps() || 1;
      return { ...b, blurActive: true, blurTaps: taps, effectiveTaps: Math.max(1, Math.floor(taps / steps)), blurPasses: clocksView.shutterPasses(), blurSteps: steps, marksInTex: marked, drewCones: marked };
    },
    warm: null,
    release: null,
    lend: { into: clocksView.paintInto, mesh: clocksView.paintMesh },
  };
}
