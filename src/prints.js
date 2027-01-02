// prints.js — cell-based prints (rings, pebbles, ripples) derived from feature Voronoi/collar radii.
// Each entry is `{ strands: true, reach }` containing strands (`open`, `h`, `i0`, `look`, `rib`, `wmax`, `half`, `level`).

import { rims, collars, scene, OVERLAP, CUSP_DEEP } from './pattern.js';
import { areaOf, mirrorsIn } from './tree.js';
import { AREA } from './flat.js';
import { COLORS } from './signature.js';
import { featuresOf } from './model.js';
import { I3, offAxis } from './hyp.js';
import { crownCells } from './crown-cells.js';
import { modelOfEuclid } from './euclid-model.js';
import { rippleStepEuclid } from './euclid-collars.js';
import { rippleStepSphere, sceneSphere } from './sphere.js';
import { spherePebbles, bandPebbles } from './pebbles.js';
import { subtilingOf } from './subtiling.js';
import { pantsOf } from './pants-print.js';
import { triskeleOf } from './triskele.js';
import { wheelsOf } from './wheels.js';
import { checkerboardOf } from './checkerboard.js';
import { det } from './vendor/sym/geom.js';

/** How far a pebble comes towards its cell's walls (1: all the way; the mail goes 1.08 of it). */
export const PEBBLE = 0.85;
/** How many rings a feature has if its cell is a disc of its share of the surface; and how many any feature has at most. */
export const RIPPLES = 3, RIPPLES_MAX = 14;
/** A cusp's rings go on down the cusp, each shorter than the last: this many are drawn below the horocycle it is measured from. */
const RIPPLES_DOWN = 4;
/** What an open funnel counts for in the surface's area when the ripples' step is worked out, in units of 2 pi. */
const FUNNEL_SHARE = 0.5;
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
  const mirrors = mirrorsIn(st);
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

/** A cell's rim, at the radius rs[k] along its ray k; an open cell's ends on its first ray again, a turn on. */
function rimOf(info, rs) {
  const m = info.open ? info.n + 1 : info.n, rim = new Array(m);
  for (let k = 0; k < m; k++) rim[k] = info.pt(k, rs[k % info.n]);
  return rim;
}
/** ... and the points beyond an open rim's two ends, by which the curve through it runs on into the next. */
const seamOf = (info, rs) => (info.open ? { prev: info.pt(-1, rs[info.n - 1]), next: info.pt(info.n + 1, rs[1 % info.n]) } : {});

/** pebbles: the rounded cell, filled; and its rim as a thin line. */
function pebbleOf(info) {
  const rs = info.round(info.rs), rib = 0.014, gap = 1.6 * rib;
  const floor = info.floor || 0;
  // On long cells, averaging the radii can take a shoulder past the wall
  // (24 twos: 101.6% of the wall distance); on tight cells, even PEBBLE * wall
  // can sit within the stroke width. Keep both PEBBLE and `gap` inside the wall
  // along each ray while scaling the smooth shape uniformly. (In a cell so narrow
  // that this gap would be most of it, a quarter of the room, as pebbles.js,
  // sphereStone: until Fri 25 Dec 2026 no stone was left on 22n past order 69.)
  if (info.kind !== 'cusp') {
    let scale = 1;
    for (let k = 0; k < info.n; k++) {
      const span = info.rs[k] - floor;
      if (!(span > 0)) continue;
      const wall = floor + span / PEBBLE;
      const limit = Math.max(floor, Math.min(info.rs[k], wall - Math.min(gap, 0.25 * (wall - floor))));
      if (rs[k] > limit && rs[k] > floor) scale = Math.min(scale, (limit - floor) / (rs[k] - floor));
    }
    if (scale < 1) for (let k = 0; k < info.n; k++) rs[k] = floor + (rs[k] - floor) * scale;
  }
  const top = most(rs), rim = rimOf(info, rs), body = rim.slice(), h = info.gap(0.7 * top), seam = seamOf(info, rs);
  const cuspE = info.kind === 'cusp' ? Math.exp(least(rs) - CUSP_DEEP) : 0;
  // (a band's or a cusp's cell: from its rim back along the feature itself. A band's goes a hair beyond its line.)
  if (info.open) for (let k = info.n; k >= 0; k--) body.push(info.pt(k, info.kind === 'band' ? info.floor - SEAM : info.floor));
  return entry([
    Object.assign(body, { open: false, look: 'fill', h, half: info.open ? rim.length : 0, ...(cuspE > 0 ? { cuspE } : {}), ...seam }),
    Object.assign(rim, { open: info.open, look: 'edge', h, i0: info.i0, rib, wmax: 1.5, ...seam }),
  ], info.reach(top));
}

/**
 * pebbles, of a crown (`info`: its neck, seen from outside): its stone goes on past the neck to its mirrors, and each of their corners has a stone of its own, put into
 * `corners` by its key (crown-cells.js). Until Fri 25 Dec 2026 the stone was cut off along the neck, and all that lies past it was black: half of the disc on 22∗∞.
 */
function crownPebble(model, info, corners) {
  const { inside, corners: cells } = crownCells(model, info.cut, info.side, PEBBLE), stone = pebbleOf(info);
  // (inward from the neck, or from the curve past it that the rest of the stone is measured from: on 22∗∞ the cone points lie on the neck itself)
  const along = (k) => { const p = info.pt(k, info.deep); return Math.atanh(p[0] / p[2]); }, from = info.deep - SEAM;
  const inner = pebbleOf({ ...info, rs: Array.from({ length: info.n }, (_, k) => inside(along(k))), gap: (r) => info.gap(r + info.deep), reach: (r) => r, pt: (k, r) => offAxis(along(k), -Math.max(r, from)) });
  for (const x of cells) corners[x.key] = pebbleOf(x);
  // (twice as much ground as before, and most copies of it a few pixels large: those are laid with a light mesh, chain-gl-geom.js)
  for (const s of [stone, inner, ...cells.map((x) => corners[x.key])].flat()) if (s.look === 'fill') s.light = true;
  return entry([...stone, ...inner], Math.max(stone.reach, inner.reach));
}

function cellOutlineOf(info) {
  const top = most(info.rs), rim = rimOf(info, info.rs), h = info.gap(Math.max(0.15, top)), seam = seamOf(info, info.rs);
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
const RIPPLE_RIB = 0.016, RIPPLE_W = 3.2;

/** The prints made here, in the order the page lists them. */
export const CELL_PRINTS = ['pebbles', 'rings', 'ripples'];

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

function h2EdgeTouches(sites, lines, i, j) {
  const a = sites[i].p, b = sites[j].p;
  const sx = a[0] + b[0], sy = a[1] + b[1], sz = a[2] + b[2];
  const sm = sz * sz - sx * sx - sy * sy;
  if (sm <= 1e-9) return false;
  const invS = 1 / Math.sqrt(sm);
  const u = [sx * invS, sy * invS, sz * invS];
  const dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2];
  const vx0 = u[1] * dz - u[2] * dy;
  const vy0 = u[2] * dx - u[0] * dz;
  const vz0 = -(u[0] * dy - u[1] * dx);
  const vn = vx0 * vx0 + vy0 * vy0 - vz0 * vz0;
  if (vn <= 1e-12) return false;
  const invV = 1 / Math.sqrt(vn);
  const v = [vx0 * invV, vy0 * invV, vz0 * invV];
  let lo = -1, hi = 1;
  for (let k = 0; k < sites.length; k++) {
    if (k === i || k === j) continue;
    const c = sites[k].p;
    const rx = a[0] - c[0], ry = a[1] - c[1], rz = a[2] - c[2];
    const A = u[0] * rx + u[1] * ry - u[2] * rz;
    const B = v[0] * rx + v[1] * ry - v[2] * rz;
    if (Math.abs(B) < 1e-12) {
      if (A < -1e-9) return false;
    } else if (B > 0) {
      const lim = -A / B;
      if (lim > lo) lo = lim;
    } else {
      const lim = -A / B;
      if (lim < hi) hi = lim;
    }
    if (hi - lo <= 1e-5) return false;
  }
  if (lines.length) {
    const tMid = 0.5 * (lo + hi);
    const s = 1 / Math.sqrt(Math.max(1e-9, 1 - tMid * tMid));
    const xm = [(u[0] + tMid * v[0]) * s, (u[1] + tMid * v[1]) * s, (u[2] + tMid * v[2]) * s];
    const chA = -(xm[0] * a[0] + xm[1] * a[1] - xm[2] * a[2]);
    const shA = Math.sqrt(Math.max(0, chA * chA - 1));
    for (let li = 0; li < lines.length; li++) {
      const ln = lines[li].n;
      const shL = Math.abs(xm[0] * ln[0] + xm[1] * ln[1] - xm[2] * ln[2]) / Math.sqrt(Math.max(1e-12, ln[0] * ln[0] + ln[1] * ln[1] - ln[2] * ln[2]));
      if (shL < shA - 1e-4) return false;
    }
  }
  return hi - lo > 1e-5;
}

function tagHypPebbleFlipColors(model, out, feats, slot) {
  const st = model && model.st;
  if (!st || !(st.B > 0 || st.X > 0 || st.halfFunnels > 0 || st.mirrorDouble)) return;
  const coneFeats = feats.filter((ft) => ft.kind === 'cone' && out[ft.key]);
  if (!coneFeats.length) return;
  const bandCuts = new Set(
    feats.filter((ft) => ft.kind === 'mirror' || ft.kind === 'cross' || ft.kind === 'funnel' || ft.kind === 'port')
      .map((ft) => ft.cut).filter((x) => x !== undefined),
  );
  const scByRoot = new Map();
  let nextSlot = slot;
  for (const ft of coneFeats) {
    const home = model.geo && model.geo.home && model.geo.home[ft.i];
    const rootY = home && Number.isInteger(home.y) ? home.y : (st.root || 0);
    let cached = scByRoot.get(rootY);
    if (!cached) {
      const sc = scene({ ...model, st: { ...st, root: rootY, view: I3.slice() } }, 3.2, { cache: false, skipSegs: true });
      const sites = [];
      for (const c of (sc.cones || [])) sites.push({ f: c.f, p: c.p, flip: det(c.T) < 0, corner: false });
      for (const c of (sc.corners || [])) {
        if (sites.some((s) => Math.hypot(s.p[0] - c.p[0], s.p[1] - c.p[1], s.p[2] - c.p[2]) < 1e-6)) continue;
        const fIdx = c.f !== undefined ? c.f : feats.findIndex((x) => x.end && x.end.k === c.k);
        sites.push({ f: fIdx, p: c.p, flip: det(c.T) < 0, corner: true });
      }
      for (const c of (sc.cusps || [])) sites.push({ f: c.f, p: c.p, flip: det(c.F) < 0, corner: false });
      const lines = (sc.lines || []).filter((l) => l.mirror || l.cross || (l.c !== undefined && bandCuts.has(l.c)));
      cached = { sites, lines };
      scByRoot.set(rootY, cached);
    }
    const { sites, lines } = cached;
    let needsFlip = false;
    for (let i = 0; i < sites.length && !needsFlip; i++) {
      const a = sites[i];
      if (a.corner || a.flip || a.f !== ft.i || a.p[2] > 2.6) continue;
      for (let j = 0; j < sites.length; j++) {
        const b = sites[j];
        if (b.corner || !b.flip || b.f !== ft.i) continue;
        if (h2EdgeTouches(sites, lines, i, j)) { needsFlip = true; break; }
      }
    }
    if (needsFlip) {
      out[ft.key].flipColor = COLORS[nextSlot % COLORS.length];
      nextSlot++;
    }
  }
}

/**
 * A crown's stone lies along its own mirror image, so its two hands have an ink each; and each of its corners' stones, which go into `out` here, has one of its own. These
 * are the inks behind the features': the same at every shape, where a cone point has a second one only while two of its stones touch. The answer: which ink comes next.
 */
function tagCrownColors(out, feats, corners) {
  const keys = Object.keys(corners).sort((a, b) => a.slice(1) - b.slice(1));
  let slot = feats.length;
  if (keys.length) for (const ft of feats) if (ft.kind === 'crown' && out[ft.key]) out[ft.key].flipColor = COLORS[slot++ % COLORS.length];
  for (const key of keys) { const color = COLORS[slot++ % COLORS.length]; for (const s of (out[key] = corners[key])) s.color = color; }
  return slot;
}

function tagBandPebbleColors(entries) {
  let nextSlot = entries.length;
  for (let f = 0; f < entries.length; f++) {
    if (entries[f] && entries[f].flipColor) nextSlot++;
  }
  for (let f = 0; f < entries.length; f++) {
    const entry = entries[f];
    if (!entry || !entry.bandStones) continue;
    const cA = COLORS[f % COLORS.length];
    let cB = COLORS[nextSlot % COLORS.length];
    if (cB === cA) cB = COLORS[(nextSlot + 1) % COLORS.length];
    nextSlot++;
    for (let i = 0; i + 1 < entry.length; i += 2) {
      const even = ((i >> 1) & 1) === 0;
      const col = even ? cA : cB;
      const flipCol = even ? cB : cA;
      entry[i].color = col;
      entry[i].flipColor = flipCol;
      entry[i + 1].color = col;
      entry[i + 1].flipColor = flipCol;
    }
  }
}

/**
 * A print made of the cells: kind is 'rings', 'pebbles' or 'ripples'. starts: as rims (hyperbolic: by the feature's
 * key) or collars (flat: by the cone point's number) take it. Returns what they return, with the print's entries:
 * { key: entry } (hyperbolic) or [entry, ...] (flat). opts: what a print takes beyond its name (the Pants' `cut`).
 */
export function printOf(model, starts, kind, opts = null) {
  if (model.kind === 'B') return [];
  const run = (overlap, opts) => (model.kind === 'H' ? rims(model, starts, overlap, opts) : collars(model, overlap, starts, opts));
  if (kind === 'rings') return run(OVERLAP, { raw: true, make: ringOf });
  if (kind === 'pebbles') {
    const corners = {}, sparse = model.kind === 'S' && spherePebbles(model.st, PEBBLE);
    const out = sparse || run(PEBBLE, { own: PEBBLE, make: info => {
      if (info.kind === 'band' && (model.kind === 'E' || model.st.elementary)) {
        return bandPebbles(info, model.st.key === 'ii' ? 2 : 4);
      }
      if (info.side && !model.st.mirrorDouble && model.st.cuts[info.cut].crown !== undefined) return crownPebble(model, info, corners);
      return pebbleOf(info);
    } });
    if (model.kind === 'E' && model.euclid && Array.isArray(out)) {
      if (model.st && model.st.key === 'o' && out[0]) {
        out[0].cosetColors = [COLORS[0], COLORS[1], COLORS[2], COLORS[3]];
      }
      tagEuclidPebbleFlipColors(model, out);
      tagBandPebbleColors(out);
    } else if (model.kind === 'S' && Array.isArray(out)) {
      if (!sparse) tagSpherePebbleFlipColors(model, out);
    } else if (model.kind === 'H' && out && typeof out === 'object') {
      const feats = featuresOf(model);
      tagHypPebbleFlipColors(model, out, feats, tagCrownColors(out, feats, corners));
      tagBandPebbleColors(feats.map((x) => out[x.key] || null));
    }
    return out;
  }
  if (kind === 'quotient') return subtilingOf(model, starts);
  // (the Pants layer: every pair of pants in its own colour, in the cut `opts.cut` names: pants-print.js)
  if (kind === 'pants') return pantsOf(model, opts && opts.cut);
  // (the Pinwheels: a badge at every special point, in the colour of its copy's hand: wheels.js)
  if (kind === 'wheels') return wheelsOf(model);
  // (the Checkerboard: every tile whole, in the colour of its hand: checkerboard.js)
  if (kind === 'checker') return checkerboardOf(model);
  // (the Triskele: arms that wind from eye to eye, and leaves between them: triskele.js)
  if (kind === 'triskele') return triskeleOf(model);
  if (kind === 'ripples') return run(1, { own: 1, raw: true, make: rippleOf(rippleStep(model)) });
  throw new Error('printOf: no print called ' + kind);
}
