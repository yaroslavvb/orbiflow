// euclid-prints.js — the commas and the weaves of a flat group.

import { apply } from './hyp.js';
import { move } from './flat.js';
import { figureOn, kaleidoOn, isMotif } from './motifs.js';
import { TAU, PARTS, buildCommaPoly } from './sphere.js';
import { gcd } from './tc-group.js';
import { smooth } from './gl-math.js';
import { modelOfEuclid } from './euclid-model.js';
import { collarsEuclid } from './euclid-collars.js';
import { defaultEuclid } from './euclidean.js';

// ---------------------------------------------------------------------------------------------------------------
// Commas

const ROSETTE_COMMA = 2.4;
const mapCommaE = (r, phi) => [r * Math.cos(phi), r * Math.sin(phi), 1];

function commaPolysE(order, size) {
  const rh = 0.6 * size, a = Math.min(0.38 * rh, (1.9 * rh) / order), sweep = Math.min(2.0, (0.94 * TAU) / order);
  return Array.from({ length: order }, (_, k) => buildCommaPoly({ rh, a, phi0: 0, sweep, N: 12, base: (TAU * k) / order, hand: 1, rDecay: 0.08, mapPt: mapCommaE }));
}

function kaleidoPolysE(order, size) {
  const w = Math.PI / order, rh = 0.6 * size, a = Math.min(0.34 * rh, 0.22 * rh * w), phi0 = 1.25 * (a / rh), sweep = Math.max(0.05, w - 2 * phi0);
  const out = [];
  for (let k = 0; k < order; k++) {
    const base = (TAU * k) / order;
    out.push(buildCommaPoly({ rh, a, phi0, sweep, N: 10, base, hand: 1, rDecay: 0.08, mapPt: mapCommaE }));
    out.push(buildCommaPoly({ rh, a, phi0, sweep, N: 10, base, hand: -1, rDecay: 0.08, mapPt: mapCommaE }));
  }
  return out;
}

/**
 * Commas for any extended Euclidean wallpaper or frieze:
 *   { frames: [mat3 per feature], polys: [[poly, ...] | null per feature], size: [number per feature], usesRims: [bool per feature] }
 * Point features attach to sc.cones (byF[f]); band features (when no point features exist, or as band commas)
 * attach to sc.rims (r.f === f), where det(r.T) = -1 automatically mirrors/glides the comma chirality!
 */
export function commasEuclid(st, style = 'commas') {
  const m = modelOfEuclid(st);
  const cols = collarsEuclid(st, 1, null, { own: 1, raw: true });
  const ID = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const frames = [], polys = [], size = [], usesRims = [], under = [];
  const hasPoints = m.pointSites.length > 0;
  // (a print of motifs.js: the same places and sizes, its own figure there and the figure's dark edge under it)
  const motif = isMotif(style);
  const cone = (order, sz) => { if (!motif) { polys.push(commaPolysE(order, sz)); under.push(null); return; } const got = figureOn(style, order, sz, 'E'); polys.push(got.polys); under.push(got.under); };
  const corner = (order, sz) => { if (!motif) { polys.push(kaleidoPolysE(order, sz)); under.push(null); return; } const got = kaleidoOn(style, order, sz, 'E'); polys.push(got.polys); under.push(got.under); };
  // (the plane with no symmetry at all: one comma, in the dot's colour, where the picture's own point stands)
  if (m.rosette && m.rosette.n < 2 && !m.rosette.mirror) {
    cone(1, ROSETTE_COMMA);
    return { frames: [ID], polys, size: [ROSETTE_COMMA], usesRims: [false], lone: true, under };
  }

  m.features.forEach((feat, f) => {
    const col = cols[f];
    if (!col || feat.siteKind === 'none') {
      frames.push(ID); polys.push(null); under.push(null); size.push(0); usesRims.push(false);
      return;
    }
    const minWall = Math.min(col.room ? col.room.own : 0.6, col.room ? col.room.oth : 0.6);
    // (a rosette is its one figure: it is drawn large, about the one point there is)
    const sz = m.rosette ? ROSETTE_COMMA : Math.max(0.16, Math.min(0.65, 0.72 * minWall));
    if (feat.siteKind === 'point') {
      frames.push(ID);
      if (feat.kind === 'corner') corner(feat.order, sz);
      else if (feat.kind === 'cone') cone(feat.order, sz);
      else cone(1, sz);                                                     // (a lattice point of the torus o: one figure a cell)
      size.push(sz);
      usesRims.push(false);
    } else {
      // Band feature: draw a band comma on pure-band groups (**, *x, xx, ii, ix, i*, *ii)
      // so the comma's symmetry matches the exact wallpaper/frieze group without cluttering cone groups.
      if (hasPoints) {
        frames.push(ID); polys.push(null); under.push(null); size.push(0); usesRims.push(false);
      } else {
        const offY = m.rosette ? 0.42 * ROSETTE_COMMA : Math.max(0.12, Math.min(0.5, 0.52 * minWall));
        const bSz = m.rosette ? 0.62 * ROSETTE_COMMA : Math.max(0.14, Math.min(0.45, 0.68 * offY));
        frames.push(move(0, offY));
        cone(1, bSz);
        size.push(bSz);
        usesRims.push(true);
      }
    }
  });
  return { frames, polys, size, usesRims, under };
}

// ---------------------------------------------------------------------------------------------------------------
// Weave (shortest primitive lattice geodesics for wallpapers, periodic strip bands for friezes)

// Keep a winding's colour and paint order when two lengths cross. The
// eight directions modulo 7 fit the eight inks: (a,b) has direction (p,q)
// when aq-bp is divisible by 7. Two different visible bands cannot share
// one: their parallelogram has area at most (1.9 * shortest)^2, less than
// seven lattice cells (each has area >= sqrt(3)/2 * shortest^2).
// Order these directions once by the lengths on the starting wallpaper.
const weaveDirections = new Map();
function directionsOf(key) {
  if (!weaveDirections.has(key)) {
    const { v1, v2 } = modelOfEuclid(defaultEuclid(key));
    const length = ([a, b]) => Math.hypot(a * v1[0] + b * v2[0], a * v1[1] + b * v2[1]);
    const axes = [[0, 1], [1, 0], [1, -1], [1, 1], [1, -2], [1, 2], [2, -1], [2, 1]];
    weaveDirections.set(key, axes.sort((a, b) => length(a) - length(b)));
  }
  return weaveDirections.get(key);
}

/**
 * The ways that make a weave of the bands, whatever the Length and the Twist. A band grows thinner as its way grows longer than the shortest (`share`, by how many times: full, and then by
 * degrees nothing), and on a cell drawn out long all of them but the shortest were gone: bands side by side, with nothing across them. (Until Fri 25 Dec 2026 22∗ and 22× opened so; until
 * Sun 27 Dec each of the other shapes that has a Length came to it as that was slid, 2222 from 2.6 on.)
 *
 * The shortest way has a full band, and so has the shortest of those that cross it: the two sides of the cell where that is a rectangle. The one that crosses it on the other side, so that
 * the first way halves the angle between them, has as much of one as the cell leans over: none where it is upright, and all where it leans by half a step, for there the two are as long as
 * each other. So under a Twist one of them leaves as the other comes, by degrees; and on a rhombic cell, where they are each other's mirror image, there are always both.
 *
 * But where a cell that can be twisted is longer than it is high, the short way leans over at each step of the slider, and what stands most nearly square to it is one way after another:
 * seventy of them from 0 to 0.5 at Length 5. There the cut's own way crosses it (v1), which lies still: all of it where none of the others has more than half of a band.
 *
 * { of(a, b): the least share of a full band that the way a v1 + b v2 has, most: how large a and b are at the most in the ways that have one }
 */
export function waysAcross(v1, v2, share, twists = false) {
  const dot = (p, q) => p.v[0] * q.v[0] + p.v[1] * q.v[1], less = (p, q, n) => ({ v: p.v.map((x, i) => x - n * q.v[i]), at: p.at.map((x, i) => x - n * q.at[i]) }), isCut = (p) => p.at[1] === 0;
  const cut = { v: v1, at: [1, 0] };
  let first = cut, across = { v: v2, at: [0, 1] }, lean = 0;                                                    // (Gauss's reduction of the lattice's two sides)
  for (let k = 0; k < 60; k++) {
    if (dot(first, first) > dot(across, across)) [first, across] = [across, first];
    lean = dot(first, across) / dot(first, first);
    const n = Math.round(lean);
    if (!n) break;
    across = less(across, first, n);
  }
  const other = less(across, first, lean < 0 ? -1 : 1), next = isCut(across) ? other : across;
  const ways = (twists && !isCut(first) ? [[first, 1], [cut, Math.min(1, 2 - 2 * share(Math.sqrt(dot(next, next) / dot(first, first))))]] : [[first, 1], [across, 1], [other, smooth(2 * Math.abs(lean))]])
    .filter(([, least]) => least > 0).map(([{ at: [a, b] }, least]) => ({ a, b, least }));
  return {
    of: (a, b) => ways.find((w) => (w.a === a && w.b === b) || (w.a === -a && w.b === -b))?.least ?? 0,
    most: [Math.max(...ways.map((w) => Math.abs(w.a))), Math.max(...ways.map((w) => Math.abs(w.b)))],
  };
}
/** The share of a full band that a way has which is x times as long as the shortest: all of it up to fade0, narrowing smoothly to nothing at cut. */
export const shareOf = ({ cut, fade0 }, x) => 1 - smooth((x - fade0) / (cut - fade0));
/** Half the width of the band along the way `c` of the weave W; no less than what the weave needs of it so that it is one (waysAcross; weave-across.js), and no more where the way crosses itself among others that do not. */
export const halfOf = (W, c) => W.W0 * Math.max(c.least ?? 0, c.simple === false && W.opt?.simple ? 0 : shareOf(W, c.len / W.lmin));

export function weaveEuclid(st, opts = {}) {
  const m = modelOfEuclid(st);
  const CUT = opts.CUT || 1.9, FADE0 = opts.FADE0 || 1.35, MARGIN = opts.MARGIN === undefined ? 0.2 : opts.MARGIN, W0 = opts.W0 || 0.055;
  const reach = CUT + MARGIN;

  if (m.rosette) {
    return {
      kind: 'E', key: st.key, frieze: null, opt: { CUT, FADE0, MARGIN, W0 },
      CUT, MARGIN, W0, cut: CUT, fade0: FADE0, stale: 0, capped: null, fresh: true,
      lmin: 1, D: 1, classes: [],
      walk: { L: 0, tiles: 0, round: 0, passes: 1, ms: 0, dropped: 0, rough: 0 },
    };
  }

  if (m.frieze) {
    const h = 0.5 * m.L;
    const classes = [
      { key: 'axis', len: m.L, len0: m.L, simple: true, glide: false, mirror: false, v: [m.L, 0], yList: [0], color: PARTS[0], born: false, lost: false },
      { key: 'band', len: m.L * 1.15, len0: m.L * 1.15, simple: true, glide: false, mirror: false, v: [m.L, 0], yList: [0.5 * h, -0.5 * h], color: PARTS[1], born: false, lost: false },
    ];
    if (m.key === '*ii' || m.key === '2*i' || m.key === '*22i') {
      classes.push({ key: 'rung', len: m.L * 1.25, len0: m.L * 1.25, simple: true, glide: false, mirror: true, v: [0, m.L], xStep: 0.5 * m.L, yMin: -h, yMax: h, color: PARTS[2], born: false, lost: false });
    }
    return {
      kind: 'E', key: st.key, frieze: st.frieze, opt: { CUT, FADE0, MARGIN, W0 },
      CUT, MARGIN, W0, cut: CUT, fade0: FADE0, stale: 0, capped: null, fresh: true,
      lmin: m.L, D: m.L * m.L, classes,
      walk: { L: m.L * reach, tiles: 0, round: 0, passes: 1, ms: 0, dropped: 0, rough: 0 },
    };
  }

  const v1 = m.v1, v2 = m.v2, D = m.det, ways = waysAcross(v1, v2, (x) => shareOf({ cut: CUT, fade0: FADE0 }, x), m.dim === 2);
  const axes = m.dim ? directionsOf(m.key) : null;
  const first = Math.min(Math.hypot(v1[0], v1[1]), Math.hypot(v2[0], v2[1]));
  const far = reach * first * (1 + 1e-9);
  const A = Math.max(ways.most[0], Math.min(12, Math.ceil((far * Math.hypot(v2[0], v2[1])) / D) + 1));
  const B = Math.max(ways.most[1], Math.min(12, Math.ceil((far * Math.hypot(v1[0], v1[1])) / D) + 1));
  const list = [];
  for (let a = 0; a <= A; a++) {
    for (let b = a === 0 ? 1 : -B; b <= B; b++) {
      if (gcd(a, b) !== 1) continue;
      const v = [a * v1[0] + b * v2[0], a * v1[1] + b * v2[1]];
      const len = Math.hypot(v[0], v[1]), least = ways.of(a, b);
      if (len <= far || least) {
        // Spacing between parallel bands in the orbifold's tiling
        const sub = m.pgOrder >= 6 ? 2 : m.pgOrder >= 4 ? 2 : 1;
        // (the glide of the Klein bottle goes half a repeat along its axis and turns the two sides over. So the bands across the
        // axis come twice in a repeat, and those that slant and cross it an odd number of times stand a quarter of a step aside:
        // it lays one way of them on the other. Until Fri 25 Dec 2026 all went through the points of the repeat, as on a torus,
        // and it laid three ways of the four where there was no band)
        const klein = m.key === 'xx', across = klein && a === 0, aside = klein && a !== 0 && b % 2 !== 0 ? 0.25 : 0;
        list.push({
          key: a + ',' + b, len, len0: len, simple: true, glide: false, mirror: false,
          layer: axes ? axes.findIndex(([p, q]) => (a * q - b * p) % 7 === 0) : null,
          cut: st.key === 'o' && a === 1 && b === 0 ? 1 : undefined,
          v, step: D / ((across ? 2 : sub) * len), aside,
          born: false, lost: false, least,
        });
      }
    }
  }
  list.sort((p, q) => p.len - q.len);
  const lmin = list.length ? list[0].len : 1;
  const kept = list.filter((c) => c.least || c.len <= reach * lmin * (1 + 1e-9));
  kept.forEach((c, idx) => { c.color = PARTS[c.layer ?? (idx % PARTS.length)]; });
  // Keep the mathematical list shortest first, independent of the painter.
  const drawOrder = axes && kept.map((_, i) => i).sort((i, j) => kept[i].layer - kept[j].layer);
  return {
    kind: 'E', key: st.key, frieze: null, opt: { CUT, FADE0, MARGIN, W0 },
    CUT, MARGIN, W0, cut: CUT, fade0: FADE0, stale: 0, capped: null, fresh: true,
    lmin, D, classes: kept, drawOrder,
    walk: { L: far, tiles: 0, round: 0, passes: 1, ms: 0, dropped: 0, rough: 0 },
  };
}

/** Has the way `c` of a flat weave a line that runs through both places of the plane? A strip has its rows and its rungs, a wallpaper the lines of a way side by side. */
export function runsThrough(c, [x, y], [u, v]) {
  const near = (a, b) => Math.abs(a - b) < 1e-3;
  if (c.yList) return c.yList.some((l) => near(y, l) && near(v, l));
  if (c.xStep) { const l = c.xStep * Math.round(x / c.xStep); return near(x, l) && near(u, l); }
  const across = (p, q) => (c.v[0] * q - c.v[1] * p) / c.len, l = c.step * (Math.round(across(x, y) / c.step - c.aside) + c.aside);
  return near(across(x, y), l) && near(across(u, v), l);
}

/**
 * Visible weave lines in picture coordinates within radius R of the place `at`, matching weave.js `linesFlat` format:
 *   [{ p: [x, y, 1], t: [tx, ty], k, j?, color, half, a?, b? }]   (j: which of its way's lines, side by side, it is)
 */
export function linesWeaveEuclid(st, W, R = 4, at = [0, 0]) {
  const V = st.view, a = V[0], b = V[1], c = V[3], d = V[4], dt = a * d - b * c, x = V[2] - at[0], y = V[5] - at[1];
  const ox = (b * y - d * x) / dt, oy = (c * x - a * y) / dt;
  const out = [];

  W.classes.forEach((_, i) => {
    const k = W.drawOrder ? W.drawOrder[i] : i, cls = W.classes[k], half = halfOf(W, cls);
    if (!(half > 0)) return;

    if (W.frieze) {
      if (cls.yList) {
        const t = [a, c];
        for (const y0 of cls.yList) {
          const p = apply(V, [ox, y0, 1]);
          if (Math.hypot(p[0], p[1]) <= R + 1) out.push({ p, t, k, color: cls.color, half });
        }
      } else if (cls.xStep) {
        const t = [b, d];
        const jMin = Math.floor((ox - R - 1) / cls.xStep), jMax = Math.ceil((ox + R + 1) / cls.xStep);
        for (let j = jMin; j <= jMax; j++) {
          const x0 = j * cls.xStep;
          const pA = apply(V, [x0, cls.yMin, 1]), pB = apply(V, [x0, cls.yMax, 1]);
          const p = [0.5 * (pA[0] + pB[0]), 0.5 * (pA[1] + pB[1]), 1];
          out.push({ p, t, k, color: cls.color, half, a: pA, b: pB });
        }
      }
      return;
    }

    const ux = cls.v[0] / cls.len, uy = cls.v[1] / cls.len, nx = -uy, ny = ux;
    const step = cls.step || W.D / cls.len;
    const co = nx * ox + ny * oy;
    const t = [a * ux + b * uy, c * ux + d * uy];
    const np = [a * nx + b * ny, c * nx + d * ny];
    const aside = cls.aside || 0, jMin = Math.ceil((co - R) / step - aside), jMax = Math.floor((co + R) / step - aside);
    for (let j = jMin; j <= jMax; j++) {
      const e = (j + aside) * step - co;
      out.push({ p: [at[0] + e * np[0], at[1] + e * np[1], 1], t, k, j, color: cls.color, half });
    }
  });
  return out;
}
