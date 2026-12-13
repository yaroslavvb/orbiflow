// prints.js — cell-based prints (rings, pebbles, ripples) derived from feature Voronoi/collar radii.
// Each entry is `{ strands: true, reach }` containing strands (`open`, `h`, `i0`, `look`, `rib`, `wmax`, `half`, `level`).

import { rims, collars, OVERLAP } from './pattern.js';
import { areaOf } from './tree.js';
import { AREA } from './flat.js';
import { COLORS } from './signature.js';
import { modelOfEuclid, rippleStepEuclid } from './euclidean.js';
import { rippleStepSphere, sceneSphere } from './sphere.js';
import { spherePebbles, bandPebbles } from './pebbles.js';
import { det } from './vendor/sym/geom.js';

/** How far a pebble comes towards its cell's walls (1: all the way; the mail goes 1.08 of it). */
export const PEBBLE = 0.9;
/** How many rings a feature has if its cell is a disc of its share of the surface; and how many any feature has at most. */
export const RIPPLES = 3, RIPPLES_MAX = 14;
/** A cusp's rings go on down the cusp, each shorter than the last: this many are drawn below the horocycle it is measured from. */
export const RIPPLES_DOWN = 4;
/** What an open funnel counts for in the surface's area when the ripples' step is worked out, in units of 2 pi. */
export const FUNNEL_SHARE = 0.5;
/** Two neighbouring bands' fills overlap by this much across their line (no hairline of the ground between them). */
const SEAM = 0.004;

/**
 * The step between two ripples: a third of the radius of the disc that has a feature's share of the surface's area.
 * The area is the same for every shape of a surface, so no slider changes the step: under a slider the rings keep
 * their radii, and only how far each goes round its feature changes.
 */
export function rippleStep(model) {
  if (model.kind === 'B') return 0.25;
  if (model.kind === 'S') return rippleStepSphere(model.st);
  if (model.kind === 'E') return model.euclid ? rippleStepEuclid(model.st) : Math.sqrt(AREA / 4 / Math.PI) / RIPPLES;
  const st = model.st;
  if (st.elementary) {
    const share = st.F || 1;
    return Math.acosh(1 + (2 * Math.PI * FUNNEL_SHARE * share) / 2 / (2 * Math.PI)) / RIPPLES;
  }
  const mirrors = Array.from({ length: st.B || 0 }, (_, k) => ((st.crowns || [])[k] ? st.crowns[k].corners.map((j) => st.corners[j]) : []));
  const area = st.mirrorDouble === 'poly' || st.mirrorDouble === 'cone-crown'
    ? areaOf(st.orders, 0, [st.corners || []])
    : st.mirrorDouble === 'half-funnel'
    ? areaOf([], 0, st.corners && st.corners.length ? [st.corners] : [], 0, st.halfFunnels || 0)
    : areaOf(st.orders, st.H || 0, mirrors, st.X || 0, st.halfFunnels || 0);
  const feats = st.mirrorDouble === 'poly'
    ? (st.corners || []).length
    : st.mirrorDouble === 'half-funnel'
    ? (st.halfFunnels || 0) + (st.corners || []).length
    : st.mirrorDouble === 'cone-crown'
    ? st.orders.length + (st.corners || []).length
    : st.orders.length + 2 * (st.H || 0) + mirrors.length + (st.X || 0);
  // (an open funnel has no area to share: it is counted for FUNNEL_SHARE of 2 pi, the same whatever its cuff's
  // length. Without it 22f, whose two cone points lie on the funnel's cuff with no area between, had the step 0.)
  const fShare = (st.F || 0) + 0.5 * (st.halfFunnels || 0);
  return Math.acosh(1 + Math.max(1e-6, area + 2 * Math.PI * FUNNEL_SHARE * fShare) / Math.max(1, feats) / (2 * Math.PI)) / RIPPLES;
}

const entry = (strands, reach) => Object.assign(strands, { strands: true, reach });
const most = (rs) => { let t = 0; for (const x of rs) if (x > t) t = x; return t; };
const least = (rs) => { let t = Infinity; for (const x of rs) if (x < t) t = x; return Number.isFinite(t) ? t : 0; };

/** rings: one ring, as far off as the feature's link of mail comes nearest to it. */
function ringOf(info) {
  const r = least(info.rs), m = info.open ? info.n + 1 : info.n, pts = new Array(m);
  for (let k = 0; k < m; k++) pts[k] = info.pt(k, r);
  const seam = info.open ? { prev: info.pt(-1, r), next: info.pt(info.n + 1, r) } : {};
  return entry([Object.assign(pts, { open: info.open, h: info.gap(r), i0: info.i0, ...seam })], info.reach(r));
}

/** pebbles: the rounded cell, filled; and its rim as a thin line. */
function pebbleOf(info, hyperbolic) {
  const rs = info.round(info.rs), rib = 0.014;
  // On long cells, averaging the radii can take a shoulder past the wall
  // (24 twos: 101.6% of the wall distance). Keep a rim's width in reserve
  // along each ray. Draw the whole curve in together so it stays smooth.
  if (hyperbolic && !info.open) {
    let scale = 1;
    for (let k = 0; k < info.n; k++) {
      const limit = Math.max(info.rs[k], info.rs[k] / PEBBLE - rib);
      if (rs[k] > limit) scale = Math.min(scale, limit / rs[k]);
    }
    if (scale < 1) for (let k = 0; k < info.n; k++) rs[k] *= scale;
  }
  const top = most(rs), m = info.open ? info.n + 1 : info.n, rim = new Array(m);
  for (let k = 0; k < m; k++) rim[k] = info.pt(k, rs[k % info.n]);
  const body = rim.slice(), h = info.gap(0.7 * top);
  const seam = info.open ? { prev: info.pt(-1, rs[info.n - 1]), next: info.pt(info.n + 1, rs[1 % info.n]) } : {};
  // (a band's or a cusp's cell: from its rim back along the feature itself. A band's goes a hair beyond its line.)
  if (info.open) for (let k = info.n; k >= 0; k--) body.push(info.pt(k, info.kind === 'band' ? info.floor - SEAM : info.floor));
  return entry([
    Object.assign(body, { open: false, look: 'fill', h, half: info.open ? m : 0, ...seam }),
    Object.assign(rim, { open: info.open, look: 'edge', h, i0: info.i0, rib, wmax: 1.5, ...seam }),
  ], info.reach(top));
}

function cellOutlineOf(info) {
  const top = most(info.rs), m = info.open ? info.n + 1 : info.n, rim = new Array(m);
  for (let k = 0; k < m; k++) rim[k] = info.pt(k, info.rs[k % info.n]);
  const h = info.gap(Math.max(0.15, top));
  const seam = info.open ? { prev: info.pt(-1, info.rs[info.n - 1]), next: info.pt(info.n + 1, info.rs[1 % info.n]) } : {};
  return Object.assign([
    Object.assign(rim, { open: info.open, look: 'edge', h, i0: info.i0, rib: 0.011, wmax: 1.25, ...seam }),
  ], { strands: true, reach: info.reach(top), outlineOnly: true });
}

export function isOutlineOnlyCollar(collar) {
  if (!collar || !collar.length) return false;
  if (collar.outlineOnly) return true;
  for (let i = 0; i < collar.length; i++) {
    const c = collar[i];
    if (!c) continue;
    if (c.outlineOnly) return true;
    const strands = c.strands ? c : [c];
    for (let j = 0; j < strands.length; j++) {
      if (strands[j] && strands[j].look === 'edge' && strands.length === 1) return true;
    }
  }
  return false;
}

export function voronoiOutlineOf(model, starts) {
  if (!model || model.kind === 'B') return [];
  if (model.kind === 'E' && model.euclid && model.st && model.st.rosette) return [];
  const raw = model.kind === 'H'
    ? rims(model, starts, 1, { own: 1, make: cellOutlineOf })
    : collars(model, 1, starts, { own: 1, make: cellOutlineOf });
  if (Array.isArray(raw)) raw.outlineOnly = true;
  return raw;
}

/**
 * Where a closed or open run of n rays reaches beyond rho: [[a, b], ...] in rays (no whole numbers at the ends: a
 * run ends between two rays, where the reach, taken straight between them, is rho), or [[0, n, true]] for all of a
 * closed run. For an open run the ray n is the first ray again (the next turn's), and runs end there.
 */
export function runsBeyond(rs, n, rho, closed) {
  const v = (k) => rs[((k % n) + n) % n] - rho, out = [];
  let k0 = 0, start = null;
  if (closed) {
    k0 = -1;
    for (let k = 0; k < n; k++) if (!(v(k) > 0)) { k0 = k; break; }
    if (k0 < 0) return [[0, n, true]];
  } else if (v(0) > 0) {
    start = 0;
  }
  for (let i = 1; i <= n; i++) {
    const k = k0 + i, a = v(k - 1), b = v(k);
    if (!(a > 0) && b > 0) start = k - 1 + a / (a - b);
    else if (a > 0 && !(b > 0) && start !== null) { out.push([start, k - 1 + a / (a - b)]); start = null; }
  }
  if (!closed && start !== null) out.push([start, n]);
  return out;
}

/** ripples: the rings of radius delta, 2 delta, ... about the feature, each as far round as the cell reaches. */
const rippleOf = (delta) => (info) => {
  const { n, rs, open } = info, top = most(rs), strands = [];
  const J = Math.min(RIPPLES_MAX, Math.ceil(top / delta - 1e-9) - 1);
  for (let j = info.kind === 'cusp' ? -RIPPLES_DOWN : 1; j <= J; j++) {
    const rho = j * delta, h = info.gap(rho);
    for (const [a, b, whole] of runsBeyond(rs, n, rho, !open)) {
      if (whole) {
        const pts = new Array(n);
        for (let k = 0; k < n; k++) pts[k] = info.pt(k, rho);
        strands.push(Object.assign(pts, { open: false, h, level: j, look: 'plain', rib: RIPPLE_RIB, wmax: RIPPLE_W }));
        continue;
      }
      const k1 = Math.ceil(a - 1e-9), k2 = Math.floor(b + 1e-9), pts = [], lead = k1 - a > 1e-6;
      if (lead) pts.push(info.pt(a, rho));
      for (let k = k1; k <= k2; k++) pts.push(info.pt(k, rho));
      if (b - k2 > 1e-6) pts.push(info.pt(b, rho));
      if (pts.length < 2) continue;
      // (counted as the feature's rim is, so that a picture that draws it with fewer points takes the same ones
      // wherever a turn begins; the point before the first whole ray is one more)
      strands.push(Object.assign(pts, { open: true, h, level: j, look: 'plain', rib: RIPPLE_RIB, wmax: RIPPLE_W, i0: info.i0 === undefined ? undefined : info.i0 + k1 - (lead ? 1 : 0) }));
    }
  }
  return entry(strands, info.reach(Math.max(0, Math.min(top, J * delta))));
};
/** A ripple's line: half its width on the surface, and its width on the screen at most (px). */
export const RIPPLE_RIB = 0.016, RIPPLE_W = 3.2;

/** The prints made here, in the order the page lists them. */
export const CELL_PRINTS = ['pebbles', 'rings', 'ripples'];

/**
 * A print made of the cells: kind is 'rings', 'pebbles' or 'ripples'. starts: as rims (hyperbolic: by the feature's
 * key) or collars (flat: by the cone point's number) take it. Returns what they return, with the print's entries:
 * { key: entry } (hyperbolic) or [entry, ...] (flat).
 */
/**
 * Return true if Euclidean feature `f` has a flipped non-corner point site (`site.flip && !site.corner`)
 * whose Voronoi cell shares a positive-length edge with an unflipped (`!site.flip`) copy of the same feature.
 */
function hasAdjacentFlippedPointSite(m, f) {
  if (!m || m.rosette || m.frieze || (m.bandSites && m.bandSites.length > 0)) return false;
  const pts = m.pointSites || [];
  let hasBase = false, hasFlip = false;
  for (let i = 0; i < pts.length; i++) {
    const s = pts[i];
    if (s.f !== f) continue;
    if (s.flip && !s.corner) hasFlip = true;
    else if (!s.flip) hasBase = true;
  }
  if (!hasBase || !hasFlip) return false;
  const shifts = [];
  for (let i = -2; i <= 2; i++) {
    for (let j = -2; j <= 2; j++) {
      const tx = i * m.v1[0] + (m.v2 ? j * m.v2[0] : 0);
      const ty = i * m.v1[1] + (m.v2 ? j * m.v2[1] : 0);
      for (let k = 0; k < pts.length; k++) {
        const s = pts[k];
        shifts.push({ f: s.f, flip: !!s.flip, corner: !!s.corner, x: s.x + tx, y: s.y + ty, home: i === 0 && j === 0 });
      }
    }
  }
  for (let i = 0; i < shifts.length; i++) {
    const a = shifts[i];
    if (!a.home || a.f !== f || a.flip) continue;
    for (let j = 0; j < shifts.length; j++) {
      const b = shifts[j];
      if (b === a || b.f !== f || !b.flip || b.corner) continue;
      const mx = 0.5 * (a.x + b.x);
      const my = 0.5 * (a.y + b.y);
      const dab = 0.5 * Math.hypot(a.x - b.x, a.y - b.y);
      let blocked = false;
      for (let k = 0; k < shifts.length; k++) {
        const c = shifts[k];
        if (c === a || c === b) continue;
        if (Math.hypot(mx - c.x, my - c.y) <= dab + 1e-4) {
          blocked = true;
          break;
        }
      }
      if (!blocked) return true;
    }
  }
  return false;
}

/**
 * Tag Euclidean Pebble entries with a distinct `flipColor` whenever a `site.flip && !site.corner`
 * point site shares its feature index `f` with an adjacent `flip: false` point site (e.g. `3*3`, `2*22`),
 * so touching pebbles across a mirror never share the same color in 2D or WebGL2.
 */
function tagFlipColors(out, hasFlip) {
  let nextSlot = out.length;
  for (let f = 0; f < out.length; f++) {
    const entry = out[f];
    if (entry && hasFlip(f)) {
      entry.flipColor = COLORS[nextSlot % COLORS.length];
      nextSlot++;
    }
  }
}

/**
 * Tag Euclidean Pebble entries with a distinct `flipColor` whenever a `site.flip && !site.corner`
 * point site shares its feature index `f` with an adjacent `flip: false` point site (e.g. `3*3`, `2*22`),
 * so touching pebbles across a mirror never share the same color in 2D or WebGL2.
 */
function tagEuclidPebbleFlipColors(model, out) {
  const m = modelOfEuclid(model.st);
  const mAlt = model.st && model.st.key === '2*22' ? modelOfEuclid({ ...model.st, len: 1.4 }) : null;
  tagFlipColors(out, (f) => hasAdjacentFlippedPointSite(m, f) || (mAlt && hasAdjacentFlippedPointSite(mAlt, f)));
}

function hasAdjacentFlippedSphereSite(sc, f) {
  const cones = sc && sc.cones;
  if (!cones || !cones.length) return false;
  for (let i = 0; i < cones.length; i++) {
    const a = cones[i];
    if (!a || a.f !== f || a.corner || !a.p || !a.T || det(a.T) < 0) continue;
    for (let j = 0; j < cones.length; j++) {
      const b = cones[j];
      if (!b || b === a || b.f !== f || b.corner || !b.p || !b.T || det(b.T) >= 0) continue;
      const mx = a.p[0] + b.p[0], my = a.p[1] + b.p[1], mz = a.p[2] + b.p[2];
      const ml = Math.hypot(mx, my, mz);
      if (ml < 1e-6) continue;
      const ux = mx / ml, uy = my / ml, uz = mz / ml;
      const dMid = ux * a.p[0] + uy * a.p[1] + uz * a.p[2];
      let blocked = false;
      for (let k = 0; k < cones.length; k++) {
        const c = cones[k];
        if (!c || c === a || c === b || !c.p) continue;
        if (ux * c.p[0] + uy * c.p[1] + uz * c.p[2] > dMid + 1e-4) {
          blocked = true;
          break;
        }
      }
      if (!blocked) return true;
    }
  }
  return false;
}

function tagSpherePebbleFlipColors(model, out) {
  const sc = sceneSphere({ ...model.st, view: [1, 0, 0, 0, 1, 0, 0, 0, 1] });
  tagFlipColors(out, (f) => hasAdjacentFlippedSphereSite(sc, f));
}

export function printOf(model, starts, kind) {
  if (model.kind === 'B') return [];
  const run = (overlap, opts) => (model.kind === 'H' ? rims(model, starts, overlap, opts) : collars(model, overlap, starts, opts));
  if (kind === 'rings') return run(OVERLAP, { raw: true, make: ringOf });
  if (kind === 'pebbles') {
    const sparse = model.kind === 'S' && spherePebbles(model.st, PEBBLE);
    const out = sparse || run(PEBBLE, { own: PEBBLE, make: info => {
      if (info.kind === 'band' && (model.kind === 'E' || model.st.elementary)) {
        return bandPebbles(info, model.st.key === 'ii' ? 2 : 4);
      }
      return pebbleOf(info, model.kind === 'H');
    } });
    if (model.kind === 'E' && model.euclid && Array.isArray(out)) {
      tagEuclidPebbleFlipColors(model, out);
    } else if (model.kind === 'S' && Array.isArray(out)) {
      tagSpherePebbleFlipColors(model, out);
    }
    return out;
  }
  if (kind === 'ripples') return run(1, { own: 1, raw: true, make: rippleOf(rippleStep(model)) });
  throw new Error('printOf: no print called ' + kind);
}
