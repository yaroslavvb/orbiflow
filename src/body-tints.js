// body-tints.js — the colours that the bare figure has on its ends, for the shape that is cut (body-figure.js) under Plain. Pure: no DOM, no WebGL.
//
// Under Plain the page's own figure is drawn bare (gl3-figure.js). A cone point's tip is in its feature's colour there, a cusp's horn, a funnel's bell and a half funnel's skirt too, and a neck has a pale band round it. (His note of
// Fri 11 Dec 2026, 22:59, was about a bell without its colour.) The shape that the scissors cut is a mesh of its own on the same figure, and had the two colours of the surface's sides alone: at the press of the scissors all of that
// went at a stroke, and did not come back (found and mended Thu 24 Dec 2026).
//
// An end is told here by where it is on the closed shape, and by no triangle. The card is given the place of each point on that, wherever its piece stands by now (gl3-printed.js, tinted), and asks for each pixel how near
// an end it is, as the bare figure's own program does. So an edge is a clean line on any mesh, and as soft or as sharp as the bare figure has it.
//
//   tintsOf(pose, colorOf) -> [{ key, kind, at, way, by, ink }]     the ends of the bare figure `pose` (figure.js) that have a colour; colorOf(key): a feature's, '#rrggbb'
//        kind   TINT.tip    a cone point on a ball: `at` the ball's middle, by [one over the angle of its foot, how far off it reaches]
//               TINT.thorn  one on a plate, which is no ball: `at` its foot's middle, by [one over its foot's radius, how high it is]
//               TINT.horn   a cusp on a ball: by [the ball's radius, one over its height, the cosine of the angle that it keeps within];  TINT.spire: one on a plate: by [–, one over its height, its foot's radius]
//               TINT.neck   a neck, a funnel's waist, a half funnel's mouth: along its axis `way` a pale band stands from by[0] to by[1], and past that, where by[3] is 1, all is in the end's colour; by[2]: so wide it is at most
//               TINT.cross  where a cross-cap passes through itself: past by[1] along the axis, and nearer to it than by[0], by[2] of a mirror's red
//        ink    the colour as one number, 0xrrggbb; INK: that of a neck's band, RED: a mirror's
//   tintTable(tints, chosen) -> { n, at, way, by }                  the same as the card is told it, four numbers a row. An end that is chosen has its ring lit

import { skirtOf, tubePlace } from './rim.js';

export const TINT = Object.freeze({ tip: 1, thorn: 2, horn: 3, spire: 4, neck: 5, cross: 6 });
/** The most ends with a colour that the card is told of: as many as a ball has room for (gl3-figure.js, MAXE). */
export const TINTS = 48;
/** How thick the ring in ink is that the bare figure has round a waist, half of it: on a tube, on a half funnel's mouth and round a tube of two mirrors (gl3-mesh.js, CUFF). */
const CUFF = 0.03, MOUTH = 0.021, WAIST = 0.02;
/** A neck's band is so much of its way from the foot to the rim (gl3-shaders.js: vT.x < 0.17). */
const BAND = 0.17;
/** The gap between a neck and the cup of a crown that stands on it, and how high the pale foot of that cup is (rim.js, cupOf; gl3-mesh.js, emitCrown). */
const CUP_GAP = 0.17, CUP_FOOT = 0.03;
/** The red about a cross-cap's line: as far from its axis as the foot is wide, and so much of what it stands out beside that (gl3-mesh.js, emitCrosscap: as far down it as 0.085 of the way; as a ring, which is a hair wider one way there and a hair narrower the other). */
const CROSS = { foot: 0.085 ** 0.72, puff: 0.12 * Math.sin(0.085 * Math.PI), much: 0.95 };
const FAR = 1e3, INK = -1, RED = -2;

/** How far along its axis a neck's band begins: the profile of gl3-figure.js, neckRings, at that share of its way. */
function bandFrom(R, { thB, rimH, rimR, blend = 0 }) {
  const t = 1 - BAND, x0 = R * Math.cos(thB), y0 = R * Math.sin(thB), dx = rimH - x0, dy = rimR - y0, L = Math.hypot(dx, dy);
  let x1 = L > 1e-6 ? dx / L : Math.sin(thB), y1 = L > 1e-6 ? dy / L : -Math.cos(thB);
  x1 += (1 - x1) * blend; y1 *= 1 - blend;
  const l = Math.hypot(x1, y1) || 1;
  return (2 * t ** 3 - 3 * t * t + 1) * x0 + (t ** 3 - 2 * t * t + t) * Math.sin(thB) * L + (3 * t * t - 2 * t ** 3) * rimH + (t ** 3 - t * t) * (x1 / l) * L;
}

export function tintsOf(pose, colorOf) {
  const out = [], put = (key, kind, at, way, by) => { const c = colorOf(key); out.push({ key, kind, at, way, by: [...by, 0, 0, 0, 0].slice(0, 4), ink: kind === TINT.cross ? RED : c ? parseInt(c.slice(1), 16) : INK }); };
  for (const p of pose.pieces) {
    for (const e of p.ends || []) {
      if (e.kind === 'spike') { if (e.cusp) put(e.key, TINT.horn, p.c, e.dir, [p.R, 1 / e.h, Math.cos(1.4 * e.th0)]); else put(e.key, TINT.tip, p.c, e.dir, [1 / e.th0, p.R + 1.02 * e.h]); continue; }
      if (e.kind === 'cross') { put(e.key, TINT.cross, p.c, e.dir, [p.R * Math.sin(CROSS.foot * e.thB) + CROSS.puff * e.rc, p.R * Math.cos(e.thB), CROSS.much]); continue; }
      if (!Number.isFinite(e.rimR + e.rimH + e.thB)) continue;
      const bell = !!(e.flare && e.bell), wide = 1.5 * e.rimR;
      put(e.key, TINT.neck, p.c, e.dir, [bandFrom(p.R, e), e.rimH, bell ? Math.max(wide, 1.05 * e.bell.wide * e.rimR) : wide, +bell]);
      if (e.kind === 'crown') put(e.key, TINT.neck, p.c, e.dir, [e.rimH + CUP_GAP, e.rimH + CUP_GAP + CUP_FOOT, wide]);
    }
    if (p.plate) {
      for (const ic of p.plate.interiorCones || []) if (ic.f !== undefined) put('f' + ic.f, ic.cusp ? TINT.spire : TINT.thorn, ic.base, ic.dir || [0, 1, 0], ic.cusp ? [0, 1 / ic.h, 1.3 * ic.r0] : [1 / ic.r0, 1.1 * ic.h]);
      for (const hf of p.plate.halfFunnels || []) put(hf.key, TINT.neck, p.c, [-hf.rHat[0], 0, hf.rHat[1]], [hf.R_hf - MOUTH, hf.R_hf + MOUTH, 1.15 * skirtOf(hf).at(1), 1]);
    }
    if (p.tube) {
      const tb = p.tube, { turn, put: on } = tubePlace(p), mid = on([0, 0, 0]);
      // (the ring at the waist of f∗23 hangs a hair low: gl3-mesh.js, emitAnnulus)
      for (const f of tb.funnels || []) if (f.way) put(f.key, TINT.neck, mid, turn([0, 0, f.way]), [...(tb.body ? [-1.6 * CUFF, 0.4 * CUFF] : [0, CUFF]), FAR, 1]);
      if (tb.variant === 'annulus' && tb.style !== 'funnel' && tb.corners2?.length) put('', TINT.neck, mid, turn([0, 0, 1]), [-WAIST, WAIST, FAR]);
    }
  }
  return out.slice(0, TINTS);
}

export function tintTable(tints, chosen = () => false) {
  const n = tints.length, at = new Float32Array(4 * n), way = new Float32Array(4 * n), by = new Float32Array(4 * n);
  tints.forEach((x, i) => { at.set([...x.at, x.kind], 4 * i); way.set([...x.way, x.ink], 4 * i); by.set(x.by, 4 * i); if (x.key && chosen(x.key)) by[4 * i + 3] += 2; });
  return { n, at, way, by };
}
