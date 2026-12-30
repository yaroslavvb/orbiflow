// tree.js — hyperbolic orbifolds as trees of pairs of pants: a surface's state and its shape, its cuts and their
// lengths, its pieces. (Its tiles: tile-walk.js finds them, tile-locate.js the one that holds a point, tiler.js keeps them.)

import { I3, mul, mulAll, apply, inv, tx, rot, ROT_PI, FLIP_X, FLIP_Y, toDisc, mdot, mcross, unitPt, toOrigin, dist, ORIGIN, reflect, det, flipOf, horo, horoFoot, horoFrame, posOf, footOn, footOf, frameAt, tidy, tidyHigh } from './hyp.js';
import { hexagon, exists } from './pants.js';
import { defineFlag } from './flags.js';
import { combine3, wrapTurn } from './gl-math.js';
import { alongWaist, glide, tilesWithin } from './tile-walk.js';
import { beyondSides, locate } from './tile-locate.js';
import { goTo, heldView, holdOf } from './slider-hold.js';

// (read by tile-walk.js; defined here, so that the page's list of flags keeps its order)
defineFlag('uhp.frustumPrune', true, { desc: 'Prune hyperbolic tile walks and scene extraction to the visible Upper Half-Plane viewport frustum' });

const TW_HALF = 0.5;
export const LEN_MIN = 0.6, LEN_MAX = 7;
/** And what an address may say of one. (A cut leaves hidden ones up to 14 long. Until Sat 26 Dec 2026 the most was 13, and of the surfaces that were cut two or three times 1 in 50 came back as another one when the page was loaded again) */
export const LEN_FLOOR = 0.05, LEN_CEIL = 17;
/**
 * A cut longer than any slider makes it, visible or not, leaves long thin tiles on either side: what is told by them is told with care (geometry, `long`). But not on a surface as it opens (`asOpened`: nobody has cut it):
 * with ten cone points and more it has such cuts of its own, nothing is astray there, and the offsets of a link hang on the last digits.
 */
const LONG = LEN_MAX, isLong = (st) => !st.asOpened && Object.values(st.cuts).some((c) => c.len > LONG);
export const wrapTw = (t) => { let r = t - Math.round(t); if (r <= -0.5 + 1e-12) r += 1; return Math.abs(r) < 1e-13 ? 0 : r; };

export const keyOf = (e) => (e.f !== undefined ? 'f' + e.f : e.k !== undefined ? 'k' + e.k : 'c' + e.c + (e.twin ? '~' : e.s === 0 ? '-' : e.s === 1 ? '+' : ''));

const mirrorsOf = (B) => (Array.isArray(B) ? B : Array.from({ length: B || 0 }, () => []));
const deficit = (orders, H = 0, B = 0, X = 0, halfFunnels = 0) => {
  const ms = mirrorsOf(B), hf = halfFunnels || 0;
  const mirrorCost = hf > 0
    ? Math.max(1, ms.length) + hf / 2 + ms.reduce((s, cs) => s + cs.reduce((t, m) => t + (1 - 1 / m) / 2, 0), 0)
    : ms.reduce((s, cs) => s + 1 + cs.reduce((t, m) => t + (1 - 1 / m) / 2, 0), 0);
  return orders.reduce((s, p) => s + 1 - 1 / p, 0) + 2 * H + (X || 0) + mirrorCost - 2;
};

export function isHyperbolic(orders, H = 0, B = 0, F = 0, X = 0, halfFunnels = 0) {
  if (orders && !Array.isArray(orders) && typeof orders === 'object') {
    const o = orders, f = o.funnels ?? o.F ?? 0;
    const ms = [...Array.from({ length: f }, () => []), ...mirrorsOf(o.mirrors ?? o.B ?? 0)];
    return isHyperbolic(o.orders || [], o.handles ?? o.H ?? 0, ms, f, o.cross ?? o.X ?? 0, o.halfFunnels || 0);
  }
  const ms = mirrorsOf(B), hf = halfFunnels || 0, x = X || 0, f = F || 0;
  const d = deficit(orders, H, ms, x, hf);
  if (hf > 0) return d > 1e-12;
  const feats = orders.length + 2 * H + x + ms.length;
  if (feats >= 3) return d > (f > 0 ? -1e-12 : 1e-12);
  if (feats === 2 && f > 0 && orders.length === 0 && H === 0) return d >= -1e-12;
  if (ms.some((cs) => cs.length > 0)) return d > 1e-12;
  return false;
}
export const areaOf = (orders, H = 0, B = 0, X = 0, halfFunnels = 0) => 2 * Math.PI * deficit(orders, H, B, X, halfFunnels);
/** The corners of each mirror, in the order of the mirrors: [] for a mirror with none. */
export const mirrorsIn = (st) => Array.from({ length: st.B || 0 }, (_, k) => ((st.crowns || [])[k] ? st.crowns[k].corners.map((j) => st.corners[j]) : []));
/** The area of one copy of a surface, the plane's own unit: the smaller it is, the more of them a picture holds. */
export const areaOfState = (st) => areaOf(st.orders || [], st.H || 0, mirrorsIn(st), st.X || 0, st.halfFunnels || 0);
export const WAIST0 = 2.0;
const HIDDEN0 = 3.6;
export const MIRROR0 = 2.4;
const NECK0 = 2.4, ARC0 = 2.4;
export const CROSS0 = 2.4;
export const FUNNEL0 = 2.4;

export function tangential(orders) {
  const al = orders.map((p) => Math.PI / (2 * p));
  const sum = (r) => al.reduce((s, a) => s + Math.asin(Math.min(1, Math.cos(a) / Math.cosh(r))), 0);
  let lo = 0, hi = 30;
  for (let it = 0; it < 200; it++) { const mid = (lo + hi) / 2; if (sum(mid) > Math.PI) lo = mid; else hi = mid; }
  const r = (lo + hi) / 2, phi = al.map((a) => Math.asin(Math.min(1, Math.cos(a) / Math.cosh(r))));
  const theta = [0];
  for (let i = 1; i < orders.length; i++) theta.push(theta[i - 1] + phi[i - 1] + phi[i]);
  const touch = theta.map((t, i) => t + phi[i]);
  const gap = (i, j) => { const c = Math.sinh(r) ** 2 - Math.cosh(r) ** 2 * Math.cos(touch[i] - touch[j]); return Math.acosh(Math.max(1, c)); };
  return { r, phi, theta, touch, gap };
}

function firstNonFlat(st) {
  for (let y = 0; y < st.pants.length; y++) {
    if (!hexagon(st.pants[y].map((e) => endSpec(st, e))).flat) return y;
  }
  return 0;
}

export function homeRoot(st) {
  if (st.elementary || !st.mirrorDouble) return 0;
  if (seamsMirror(st)) return firstNonFlat(st);
  const top = st.pants.findIndex((p) => p[1].twin && ((p[0].f !== undefined && p[1].f === p[0].f) || (p[0].c !== undefined && p[1].c === p[0].c)));
  if (st.mirrorDouble === 'cone-crown') return top >= 0 && !hexagon(st.pants[top].map((e) => endSpec(st, e))).flat ? top : firstNonFlat(st);
  return top >= 0 ? top : 0;
}

export function middlePair(st) {
  const n = st.pants.length;
  if (n < 3) return 0;
  const curves = st.pants.map((p) => p.filter((e) => e.c !== undefined).map((e) => e.c));
  const near = st.pants.map(() => []);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (curves[i].some((c) => curves[j].includes(c))) { near[i].push(j); near[j].push(i); }
  const farthest = (from) => {
    const d = new Array(n).fill(-1), q = [from];
    d[from] = 0;
    let far = 0;
    for (let h = 0; h < q.length; h++) for (const y of near[q[h]]) if (d[y] < 0) { d[y] = d[q[h]] + 1; far = d[y]; q.push(y); }
    return q.length === n ? far : Infinity;
  };
  let best = 0, least = farthest(0);
  for (let y = 1; y < n; y++) { const f = farthest(y); if (f < least) { least = f; best = y; } }
  return best;
}

export function standsMid(st, y = st ? st.root : 0) {
  return !!(st && st.H > 0 && st.F > 0 && !st.orders.length && !st.mirrorDouble && !st.elementary && !(st.corners && st.corners.length)
    && st.H + st.B + st.X <= 5 && y !== 0 && y === middlePair(st));
}

/** A new cut of st, by its record: its number. */
const newCut = (st, cut) => { const id = st.nextCut++; st.cuts[id] = cut; return id; };

function buildBalancedTree(st, units, makeCut, leftLean = false) {
  const buildSub = (lo, hi) => {
    if (lo === hi) return units[lo];
    const mid = leftLean ? (lo + hi - 1) >> 1 : (lo + hi) >> 1;
    const L = buildSub(lo, mid), R = buildSub(mid + 1, hi);
    const id = makeCut(lo, hi);
    st.pants.push([L, R, { c: id }]);
    return { c: id };
  };
  const n = units.length, a = Math.floor(n / 3), b = Math.floor((2 * n) / 3);
  const g0 = buildSub(0, a - 1), g1 = buildSub(a, b - 1), g2 = buildSub(b, n - 1);
  st.root = st.pants.length;
  st.pants.push([g0, g1, g2]);
}

function buildFanChain(st, units, makeCut) {
  const n = units.length;
  if (n === 3) { st.pants.push([units[0], units[1], units[2]]); return; }
  let c = makeCut(1);
  st.pants.push([units[0], units[1], { c }]);
  for (let j = 2; j <= n - 3; j++) { const d = makeCut(j); st.pants.push([{ c }, units[j], { c: d }]); c = d; }
  st.pants.push([{ c }, units[n - 2], units[n - 1]]);
}

/** Part the cones or corners of a ring, each cut as long as the ring's tangential polygon says: in a chain of eight or fewer, else in a balanced tree. `cutOf` gives the record of a cut of that length. */
function partRing(st, ends, orders, cutOf) {
  const n = ends.length, T = tangential(orders);
  const cut = (i, j) => newCut(st, cutOf(2 * T.gap(i, j)));
  if (n <= 8) buildFanChain(st, ends, (j) => cut(j, n - 1));
  else buildBalancedTree(st, ends, (lo, hi) => cut((lo - 1 + n) % n, hi));
}

function addCollarChain(st, topEnd, cs, arcIdx, visStep) {
  const first = st.corners.length;
  st.corners.push(...cs);
  let last = { k: first };
  for (let j = 1; j < cs.length; j++) {
    const id = newCut(st, { len: ARC0, tw: j === cs.length - 1 ? 0.25 : 0, vis: visStep ? visStep() : 0, arc: arcIdx });
    st.pants.push([last, { k: first + j }, { c: id }]);
    last = { c: id };
  }
  const topIdx = st.pants.length;
  st.pants.push([topEnd, { ...topEnd, twin: 1 }, last]);
  return { first, topIdx };
}

export function defaultState(orders, H = 0, mirrors = 0, funnels = 0, opts = null, halfFunnelsArg = 0) {
  let cross = 0, halfFunnels = 0, showArcs = false, halfFunnelLayout = null, colorSym = null;
  if (orders && !Array.isArray(orders) && typeof orders === 'object') {
    opts = orders;
    orders = opts.orders || []; H = opts.handles ?? opts.H ?? 0; mirrors = opts.mirrors ?? opts.B ?? 0; funnels = opts.funnels ?? opts.F ?? 0;
  }
  if (typeof opts === 'number') {
    cross = opts; halfFunnels = halfFunnelsArg || 0;
  } else if (opts && typeof opts === 'object') {
    cross = opts.cross ?? opts.X ?? 0; halfFunnels = opts.halfFunnels || 0;
    showArcs = !!opts.showArcs; halfFunnelLayout = opts.halfFunnelLayout || null; colorSym = opts.colorSym || null;
  }
  const n = orders.length, F = funnels || 0, X = cross || 0, hf = halfFunnels || 0;
  const nonFunnelMirrors = mirrorsOf(mirrors), list = [...Array.from({ length: F }, () => []), ...nonFunnelMirrors], B = list.length;
  if (!isHyperbolic(orders, H, list, F, X, hf)) throw new Error('defaultState: not a hyperbolic surface');
  const st = {
    orders: orders.slice(), H, B, F, X, halfFunnels: hf, mirrorDouble: null, elementary: null,
    ...(colorSym ? { colorSym, colorPerm: [0, 1, 2] } : {}),
    corners: [], crowns: [], pants: [], cuts: {}, root: 0, view: I3.slice(), nextCut: 1, born: 0, asOpened: true,
  };

  if (hf > 0) {
    st.mirrorDouble = 'half-funnel'; st.B = 1; st.F = 0; st.halfFunnels = hf;
    const cs = nonFunnelMirrors.length ? nonFunnelMirrors[0] : [], ends = [];
    const pushHF = (hIdx) => ends.push({ c: newCut(st, { len: FUNNEL0, tw: 0, vis: st.nextCut, mir: hIdx, open: 1, halfFunnel: hIdx }) });
    if (Array.isArray(halfFunnelLayout) && halfFunnelLayout.length) {
      let hIdx = 0;
      for (const tok of halfFunnelLayout) {
        if (tok === '|') pushHF(hIdx++);
        else { ends.push({ k: st.corners.length }); st.corners.push(tok); }
      }
      st.born = hIdx;
    } else {
      cs.forEach((c, j) => { st.corners.push(c); ends.push({ k: j }); });
      for (let j = 0; j < hf; j++) pushHF(j);
      st.born = hf;
    }
    if (st.corners.length) st.crowns = [{ neck: 0, corners: st.corners.map((_, j) => j) }];
    buildFanChain(st, ends, () => newCut(st, { len: ARC0, tw: 0, vis: ++st.born, arc: 0 }));
    st.root = firstNonFlat(st);
    return centreView(st);
  }

  const feats = n + 2 * H + X + B;
  if (feats === 2 && F > 0 && n === 0 && H === 0 && !list.some((cs) => cs.length > 0)) {
    const elem = F === 2 ? 'ff' : X === 1 ? 'fx' : 'f*';
    st.elementary = elem;
    st.cuts[1] = elem === 'ff'
      ? { len: FUNNEL0, tw: 0, vis: 1, mir: 0, open: 1, elementary: 'ff' }
      : elem === 'f*'
      ? { len: MIRROR0, tw: 0, vis: 1, mir: 0, elementary: 'f*' }
      : { len: CROSS0, tw: 0, vis: 1, cross: 0, elementary: 'fx' };
    st.nextCut = 2; st.born = 1; st.view = I3.slice();
    return st;
  }

  if (feats < 3 && list.some((cs) => cs.length > 0)) {
    if (n === 0 && H === 0 && X === 0 && B === 1) {
      st.mirrorDouble = 'poly';
      const cs = list[0], ends = cs.map((_, j) => ({ k: j }));
      st.corners = cs.slice();
      st.crowns = [{ neck: 0, corners: cs.map((_, j) => j) }];
      if (cs.length === 3) st.pants.push(ends);
      else partRing(st, ends, cs, (len) => ({ len, tw: 0, vis: ++st.born, arc: 0 }));
      st.root = firstNonFlat(st);
      return centreView(st);
    }

    if (n === 1 && H === 0 && X === 0 && B === 1) {
      st.mirrorDouble = 'cone-crown';
      const cs = list[0];
      st.crowns = [{ neck: 0, corners: cs.map((_, j) => j) }];
      const { topIdx } = addCollarChain(st, { f: 0 }, cs, 0, () => ++st.born);
      st.root = hexagon(st.pants[topIdx].map((e) => endSpec(st, e))).flat ? firstNonFlat(st) : topIdx;
      return centreView(st);
    }

    st.mirrorDouble = 'two-border';
    const crownIndices = [];
    for (let k = 0; k < B; k++) if (list[k].length) crownIndices.push(k);
    st.nextCut = 2; st.born = 1;
    if (crownIndices.length === 1) {
      const ci = crownIndices[0], cs = list[ci];
      st.cuts[1] = X === 1 ? { len: CROSS0, tw: 0, vis: 1, cross: 0 }
        : F === 1 ? { len: FUNNEL0, tw: 0, vis: 1, mir: 0, open: 1 }
        : { len: MIRROR0, tw: 0, vis: 1, mir: 1 - ci };
      st.crowns[ci] = { neck: 1, corners: cs.map((_, j) => j) };
      st.root = addCollarChain(st, { c: 1 }, cs, ci, () => ++st.born).topIdx;
    } else {
      st.cuts[1] = { len: NECK0, tw: 0, vis: 1, crown: 0 };
      crownIndices.forEach((ci, idx) => {
        const cs = list[ci], { first, topIdx } = addCollarChain(st, { c: 1 }, cs, ci, () => ++st.born);
        st.crowns[ci] = { neck: 1, corners: cs.map((_, j) => first + j) };
        if (idx === 0) st.root = topIdx;
      });
    }
    return centreView(st);
  }

  if (H > 0 || B > 0 || X > 0) {
    for (let k = 0; k < H; k++) st.cuts[k + 1] = { len: WAIST0, tw: 0, vis: k + 1, o: k };
    for (let k = 0; k < B; k++) st.cuts[H + k + 1] = list[k].length ? { len: NECK0, tw: 0, vis: H + k + 1, crown: k } : k < F ? { len: FUNNEL0, tw: 0, vis: H + k + 1, mir: k, open: 1 } : { len: MIRROR0, tw: 0, vis: H + k + 1, mir: k };
    for (let k = 0; k < X; k++) st.cuts[H + B + k + 1] = { len: CROSS0, tw: 0, vis: H + B + k + 1, cross: k };
    st.nextCut = H + B + X + 1; st.born = H + B + X;
    const hidden = () => newCut(st, { len: HIDDEN0, tw: 0, vis: 0 });
    const ends = (k) => [{ c: k + 1, s: 0 }, { c: k + 1, s: 1 }];
    const plain = [];
    for (let f = 0; f < n; f++) plain.push({ f });
    for (let k = 0; k < B; k++) plain.push({ c: H + k + 1 });
    for (let k = 0; k < X; k++) plain.push({ c: H + B + k + 1 });
    if (H + plain.length >= 3) {
      const units = [];
      for (let k = 0; k < H; k++) { const c = hidden(); st.pants.push([...ends(k), { c }]); units.push({ c }); }
      units.push(...plain);
      const M = units.length;
      if (M <= 5) buildFanChain(st, units, hidden);
      else buildBalancedTree(st, units, hidden, true);
      if (H > 0 && F > 0 && M <= 5 && !n && !list.some((cs) => cs && cs.length)) st.root = middlePair(st);
    } else if (H === 2) { const c = hidden(); st.pants.push([...ends(0), { c }], [{ c }, ...ends(1)]); }
    else st.pants.push([...ends(0), plain[0]]);
    for (let k = 0; k < B; k++) {
      const cs = list[k], neck = H + k + 1;
      if (!cs.length) continue;
      const { first } = addCollarChain(st, { c: neck }, cs, k, showArcs ? () => ++st.born : null);
      st.crowns[k] = { neck, corners: cs.map((_, j) => first + j) };
    }
    return centreView(st);
  }

  // Pure cone sphere (H = 0, B = 0, X = 0, n >= 3)
  const coneEnds = orders.map((_, f) => ({ f }));
  if (n === 3) st.pants.push(coneEnds);
  else partRing(st, coneEnds, orders, (len) => ({ len, tw: 0, vis: 0 }));
  return centreView(st);
}

function halfTurnView(st, geo) {
  if (st.orders.length !== 3 || st.H || st.B || st.F || st.X || st.halfFunnels || st.mirrorDouble || st.elementary || (st.corners && st.corners.length)) return null;
  const f2 = st.orders.indexOf(2), fi = st.orders.indexOf(Infinity);
  if (f2 < 0 || fi < 0 || !(st.orders[3 - f2 - fi] > 2)) return null;
  const V = toOrigin(conePoint(geo, f2));
  const h = geo.home[fi], X = apply(V, apply(geo.M[h.y], geo.hex[h.y].end[h.i].X));
  return mul(rot(Math.PI / 2 - Math.atan2(X[1], X[0])), V);
}

function kaleidoscopeView(st, geo) {
  if (st.mirrorDouble !== 'poly') return null;
  const cs = st.corners || [], m = cs.length;
  if (m < 3) return null;
  for (let k = 0; k < m; k++) if (!geo.corner[k]) return null;
  const at = (k) => { const h = geo.corner[k], e = geo.hex[h.y].end[h.i]; return apply(geo.M[h.y], e.kind === 'cusp' ? e.X : e.P); };
  let mid = -1, up = 0;
  if (m === 3 && cs.includes(2) && cs.includes(Infinity) && cs[3 - cs.indexOf(2) - cs.indexOf(Infinity)] > 2) { mid = cs.indexOf(2); up = cs.indexOf(Infinity); }
  else {
    for (let k = 0; k < m; k++) if (cs[k] !== Infinity && (mid < 0 || cs[k] > cs[mid])) mid = k;
    if (mid >= 0) { const next = (mid + 1) % m, prev = (mid + m - 1) % m; up = cs[prev] > cs[next] ? prev : next; }
  }
  let V;
  if (mid >= 0) V = toOrigin(at(mid));
  else { const c = [0, 0, 0]; for (let k = 0; k < m; k++) { const X = at(k); c[0] += X[0]; c[1] += X[1]; c[2] += X[2]; } V = toOrigin(unitPt(c)); }
  const X = apply(V, at(up));
  return mul(rot(Math.PI / 2 - Math.atan2(X[1], X[0])), V);
}

export function closedLines(geo, reach = 5.5) {
  const st = geo.st;
  if (st.elementary) return [];
  const root = st.root, M0i = inv(geo.M[root]), byLine = new Map();
  const kept = (g, a, b) => {
    const A = g.slice(), B = g.slice();
    A[0] -= a; A[4] -= a; A[8] -= a; B[0] -= b; B[4] -= b; B[8] -= b;
    const P = mul(A, B);
    let k = 0, top = -1;
    for (let j = 0; j < 3; j++) { const h = Math.abs(P[j]) + Math.abs(P[3 + j]) + Math.abs(P[6 + j]); if (h > top) { top = h; k = j; } }
    return [P[k], P[3 + k], P[6 + k]];
  };
  for (const t of tilesWithin(geo, Math.cosh(reach))) {
    if (t.y !== root || t.par !== 0) continue;
    let g = mul(t.M, M0i);
    if (det(g) < 0) g = mul(g, g);
    const tr = g[0] + g[4] + g[8];
    if (!(tr > 3 + 1e-7) || !Number.isFinite(tr)) continue;
    const len = Math.acosh((tr - 1) / 2), lam = Math.exp(len);
    const to = kept(g, 1, 1 / lam), from = kept(g, 1, lam), n = kept(g, lam, 1 / lam);
    const nn = mdot(n, n);
    if (!(Math.abs(to[2]) > 1e-12) || !(Math.abs(from[2]) > 1e-12) || !(nn > 1e-12)) continue;
    const e1 = [to[0] / to[2], to[1] / to[2], 1], e0 = [from[0] / from[2], from[1] / from[2], 1], h = 1 / Math.sqrt(nn);
    const a1 = Math.atan2(e1[1], e1[0]), a0 = Math.atan2(e0[1], e0[0]);
    const key = (a1 < a0 ? [a1, a0] : [a0, a1]).map((a) => Math.round(a * 1e7)).join(':');
    const had = byLine.get(key);
    if (!had || len < had.len - 1e-9) byLine.set(key, { len, n: [n[0] * h, n[1] * h, n[2] * h], to: e1, from: e0 });
  }
  return [...byLine.values()];
}
export const MID = { NEAR: 0.25, LONG: 6.9, REACH: 7 };
export function bodyLine(geo) {
  let best = null;
  for (const l of closedLines(geo, MID.REACH)) {
    const off = Math.abs(Math.asinh(mdot(ORIGIN, l.n)));
    if (off > MID.NEAR || l.len > MID.LONG || alongFunnel(geo, l)) continue;
    if (!best || l.len < best.len - 1e-6 || (l.len < best.len + 1e-6 && off < best.off - 1e-6)) best = { ...l, off };
  }
  return best;
}
export function lineUnder(geo) {
  let best = null;
  for (const l of closedLines(geo, MID.REACH)) {
    if (Math.abs(mdot(ORIGIN, l.n)) > 1e-6 || alongFunnel(geo, l)) continue;
    if (!best || l.len < best.len - 1e-9) best = l;
  }
  return best;
}
export function alongFunnel(geo, l, mid = ORIGIN) {
  if (!funnelled(geo.st)) return false;
  const foot = footOn(mid, l.n), ch = Math.cosh(0.08), sh = Math.sinh(0.08);
  const beside = (sg) => unitPt(combine3(ch, foot, sg * sh, l.n));
  return !!(funnelAt(geo, beside(1)) || funnelAt(geo, beside(-1)));
}

function alignToVertical(pt, l) {
  const W = toOrigin(footOn(pt, l.n)), Y = apply(W, l.to);
  if (!Y.every(Number.isFinite)) return null;
  const a = wrapTurn(Math.PI / 2 - Math.atan2(Y[1], Y[0]));
  return mul(rot(Math.abs(a) <= Math.PI / 2 ? a : wrapTurn(a + Math.PI)), W);
}

function funnelView(st, geo, V) {
  if (!funnelled(st) || cusped(st) || st.elementary) return null;
  const mid = apply(inv(V), ORIGIN);
  if (standsMid(st)) {
    const l = bodyLine(geometry({ ...st, view: V }));
    const A = l && alignToVertical(ORIGIN, l);
    if (A) return mul(A, V);
  }
  for (const reach of [5.5, 7]) {
    const lines = closedLines(geo, reach).map((l) => ({ ...l, off: Math.abs(mdot(mid, l.n)) })).sort((a, b) => (Math.abs(a.len - b.len) > 1e-6 ? a.len - b.len : a.off - b.off));
    for (const l of lines.slice(0, 24)) {
      if (alongFunnel(geo, l, mid)) continue;
      const A = alignToVertical(mid, l);
      if (A) return A;
    }
  }
  return null;
}

export function centreView(st) {
  st.view = I3.slice();
  if (st.elementary) return st;
  const geo = geometry(st);
  const up = halfTurnView(st, geo) || kaleidoscopeView(st, geo);
  if (up) { st.view = up; return st; }
  const c = [0, 0, 0];
  for (let f = 0; f < st.orders.length; f++) { const p = conePoint(geo, f); c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }
  if (!st.orders.length) { const p = apply(geo.M[st.root], geo.hex[st.root].centre); c[0] = p[0]; c[1] = p[1]; c[2] = p[2]; }
  st.view = toOrigin(unitPt(c));
  const onLine = funnelView(st, geo, st.view);
  if (onLine) st.view = onLine;
  return st;
}

export const cloneState = (st) => ({ orders: st.orders.slice(), H: st.H || 0, B: st.B || 0, F: st.F || 0, X: st.X || 0, halfFunnels: st.halfFunnels || 0, mirrorDouble: st.mirrorDouble || null, elementary: st.elementary || null, corners: (st.corners || []).slice(), crowns: (st.crowns || []).map((c) => (c ? { neck: c.neck, corners: c.corners.slice() } : c)), pants: st.pants.map((p) => p.map((e) => ({ ...e }))), cuts: Object.fromEntries(Object.entries(st.cuts).map(([k, v]) => [k, { ...v }])), root: st.root, view: st.view.slice(), nextCut: st.nextCut, born: st.born, asOpened: !!st.asOpened });
/** Is the cut c a handle's waist? A mirror? A crosscap? An arc? A half-funnel? All are there for good. */
export const isWaist = (st, c) => !!st.cuts[c] && st.cuts[c].o !== undefined;
export const isMirror = (st, c) => !!st.cuts[c] && st.cuts[c].mir !== undefined;
export const isCross = (st, c) => !!st.cuts[c] && st.cuts[c].cross !== undefined;
export const isArc = (st, c) => !!st.cuts[c] && st.cuts[c].arc !== undefined;
export const isHalfFunnel = (st, c) => !!st.cuts[c] && st.cuts[c].halfFunnel !== undefined;
export const isElementary = (st) => !!st.elementary;
/** Is the cut c a crown's neck? */
const isCrown = (st, c) => !!st.cuts[c] && st.cuts[c].crown !== undefined;
/** Is the cut c an open funnel's cuff (a mirror that reflects nothing)? Has the surface a funnel? */
export const isFunnel = (st, c) => !!st.cuts[c] && !!st.cuts[c].open;
export const funnelled = (st) => (st.F || 0) > 0 || (st.halfFunnels || 0) > 0;
/**
 * Has the surface a cusp: a cone point of order infinity, or a CORNER of order infinity (two lines of a mirror that
 * run to one point of the rim and never meet: half of a cusp)? Either way some of its tiles reach the rim.
 */
export const cusped = (st) => st.orders.includes(Infinity) || (st.corners || []).includes(Infinity);
/** Are the seams of all its pants mirrors: a polygon of mirrors, with half-funnels or without? */
export const seamsMirror = (st) => st.mirrorDouble === 'poly' || st.mirrorDouble === 'half-funnel';
/** Is this a pair of pants of a crown's collar (it has a corner, or the neck's twin, for an end)? */
export const inCollar = (pp) => pp.some((e) => e.k !== undefined || e.twin);

// ---------------------------------------------------------------------------------------------------------------
export const endSpec = (st, e) => (e.f !== undefined ? { cone: st.orders[e.f] } : e.k !== undefined ? { cone: st.corners[e.k] } : { cuff: st.cuts[e.c].len });

/** Where each cut and each cone point sits: sides[c] = [{ y, i }, { y, i }] (a waist's side s at sides[c][s]), home[f] = { y, i }. */
export function incidence(st) {
  const sides = {}, home = [];
  const corner = [];
  st.pants.forEach((p, y) => p.forEach((e, i) => {
    if (e.twin) { /* the twin end of a symmetric top pants: no separate home or side */ }
    else if (e.f !== undefined) home[e.f] = { y, i };
    else if (e.k !== undefined) corner[e.k] = { y, i };
    else if (e.s !== undefined) (sides[e.c] = sides[e.c] || [])[e.s] = { y, i };
    else (sides[e.c] = sides[e.c] || []).push({ y, i });
  }));
  return { sides, home, corner };
}

/** Across the cut c from its side at the end i of pants y: the other side's { y, i } (`sides` as incidence gives it). */
export const acrossCut = (sides, c, y, i) => (sides[c][0].y === y && sides[c][0].i === i ? sides[c][1] : sides[c][0]);

export function checkState(st) {
  if (st.elementary) {
    if (!['ff', 'f*', 'fx'].includes(st.elementary)) return 'unknown elementary surface: ' + st.elementary;
    const c1 = st.cuts && st.cuts[1];
    if (!c1 || !(c1.len > 0) || !Number.isFinite(c1.len) || c1.tw !== 0) return 'elementary surface needs a valid length-only waist cut';
    return null;
  }
  const { sides, home } = incidence(st);
  for (let f = 0; f < st.orders.length; f++) if (!home[f]) return `cone point ${f} is on no pair of pants`;
  for (const c of Object.keys(st.cuts)) { const want = isMirror(st, c) || isCross(st, c) ? 1 : 2; if (!sides[c] || sides[c].length !== want || sides[c].some((x) => !x)) return `cut ${c} has ${sides[c] ? sides[c].filter(Boolean).length : 0} sides`; }
  for (const c of Object.keys(sides)) if (!st.cuts[c]) return `an end names the unknown cut ${c}`;
  for (const p of st.pants) for (const e of p) if (e.c !== undefined && !e.twin && (e.s !== undefined) !== isWaist(st, e.c)) return `the cut ${e.c} is ${isWaist(st, e.c) ? 'a waist: its ends have sides' : 'no waist: its ends have no sides'}`;
  const H = st.H || 0, B = st.B || 0, X = st.X || 0, hf = st.halfFunnels || 0;
  if (!st.mirrorDouble) {
    if (Object.values(st.cuts).filter((c) => c.o !== undefined).length !== H) return `${H} handles, but not ${H} waists`;
    if (Object.values(st.cuts).filter((c) => c.mir !== undefined || c.crown !== undefined).length !== B) return `${B} mirrors, but not ${B} cuts that are mirrors or the necks of crowns`;
    if (Object.values(st.cuts).filter((c) => c.cross !== undefined).length !== X) return `${X} crosscaps, but not ${X} crosscap cuts`;
    if (st.pants.length !== Math.max(1, st.orders.length + 2 * H + B + X - 2) + (st.corners || []).length) return `${st.pants.length} pairs of pants for ${st.orders.length} cone points, ${H} handles, ${B} mirrors, ${X} crosscaps and ${(st.corners || []).length} corners`;
  } else if (st.mirrorDouble === 'poly') {
    if (st.pants.length !== Math.max(1, (st.corners || []).length - 2)) return `${st.pants.length} pairs of pants for ${(st.corners || []).length} polygon corners`;
  } else if (st.mirrorDouble === 'half-funnel') {
    if (st.pants.length !== Math.max(1, hf + (st.corners || []).length - 2)) return `${st.pants.length} pairs of pants for ${hf} half-funnels and ${(st.corners || []).length} corners`;
  } else if (st.mirrorDouble === 'cone-crown' || st.mirrorDouble === 'two-border') {
    if (st.pants.length !== (st.corners || []).length) return `${st.pants.length} pairs of pants for ${(st.corners || []).length} crown corners`;
  }
  for (const p of st.pants) if (p.some((e) => e.twin) && !(p[1].twin && !p[0].twin && ((p[0].c !== undefined && p[0].c === p[1].c) || (p[0].f !== undefined && p[0].f === p[1].f)))) return 'a collar\'s top pair of pants must be [neck, its twin, the rest]';
  for (const p of st.pants) if (!exists(p.map((e) => endSpec(st, e)))) return 'a pair of pants that does not exist';
  // connected
  const seen = new Set([0]), todo = [0];
  while (todo.length) { const y = todo.pop(); for (const e of st.pants[y]) if (e.c !== undefined && !e.twin) for (const s of sides[e.c]) if (!seen.has(s.y)) { seen.add(s.y); todo.push(s.y); } }
  if (seen.size !== st.pants.length) return 'the pairs of pants do not hang together';
  return null;
}

function spreadRootMatrices(st, sides, glueOf) {
  const M = new Array(st.pants.length).fill(null);
  M[st.root] = st.view.slice();
  const todo = [st.root];
  while (todo.length) {
    const y = todo.shift();
    for (let i = 0; i < 3; i++) {
      const e = st.pants[y][i];
      if (e.c === undefined || e.twin || st.cuts[e.c].mir !== undefined || st.cuts[e.c].cross !== undefined) continue;
      const o = acrossCut(sides, e.c, y, i);
      if (M[o.y]) continue;
      M[o.y] = mul(M[y], glueOf[y + ':' + i]);
      todo.push(o.y);
    }
  }
  return M;
}
/** Where every pair of pants of this geometry stands in the picture that has the pair `root` at `view`: told from there, from cut to cut. */
export const pantsFrom = ({ st, sides, glueOf }, root, view) => spreadRootMatrices({ ...st, root, view }, sides, glueOf);

/** FLIP_X, and after it D: the one of the two ways to lie across a cut, or the other. */
const turned = (D) => (D === ROT_PI ? FLIP_Y : ROT_PI);
/**
 * The steps across a cut from the end i of pants y to the end o.i of pants o.y, on a surface with long tiles: step(u, D) -> { M, Mc }, as in geo.nb; u: how far along the
 * cut from the one's in-foot the other's stands, D: how it lies there. From in-foot to in-foot that is a product of motions as long as the cut and longer, and of a cut
 * 14 long the fourth place was wrong. So it goes from the foot of the one middle on the cut's line to the foot of the other, and only what is left between the two is made a motion.
 */
function acrossLong(hex, C, Ci, y, i, o) {
  const foot = (y, i) => {
    const { K, n } = hex[y].end[i], v = apply(inv(K), hex[y].centre), line = apply(Ci[y], n), p = footOf(line);
    return { F: frameAt(p, mcross(line, p)), s: Math.asinh(v[0] / Math.sqrt(1 + v[1] * v[1])) };                // (the line from there on, in the frame at the middle; and how far from the in-foot that is)
  };
  const A = foot(y, i), B = foot(o.y, o.i), Bi = inv(B.F);
  return (u, D) => { const Mc = mulAll(A.F, tx(D === ROT_PI ? u - A.s - B.s : u - A.s + B.s), D, Bi); return { M: mulAll(C[y], Mc, Ci[o.y]), Mc }; };
}

/** The step through a cross-cap L long, the end i of pants y: { M, Mc }. */
function through({ hex, C, Ci, long }, y, i, L) {
  if (long) return acrossLong(hex, C, Ci, y, i, { y, i })(L / 2, ROT_PI);
  const Ki = hex[y].end[i].K, G = mulAll(Ki, tx(L / 2), ROT_PI, inv(Ki));
  return { M: G, Mc: mulAll(Ci[y], G, C[y]) };
}

/**
 * Everything the pictures need of a state. cross(c) says which cuts a walk over tiles may cross (default: all).
 *   hex[y], M[y] (where pants y stands), nb[y][par] = [{ M, y, par, via }] the tiles next to a tile of pants y
 *   (multiply the tile's motion by M on the right); via = { seam } or { cut }. long: it has long tiles.
 */
export function geometry(st) {
  if (st.elementary) {
    return {
      st, elementary: st.elementary, len: st.cuts[1].len, hex: [], nb: [], M: [st.view.slice()],
      sides: {}, home: [], corner: [], glueOf: {}, C: [], Ci: [], hc: [], open: null,
      cam: I3.slice(), camEpoch: 0, camPrev: null, _expectedView: st.view.slice(), _expectedRoot: 0,
      _cutsVer: st._cutsVer || 0,
    };
  }
  const { sides, home, corner } = incidence(st);
  const long = isLong(st), hex = st.pants.map((p) => hexagon(p.map((e) => endSpec(st, e)), long));
  const nb = st.pants.map(() => [[], []]);
  const glueOf = {};
  const Ci = hex.map((H) => toOrigin(H.centre)), C = Ci.map(inv);
  const pushMirrorNb = (y, i, c, extra) => {
    const Rf = reflect(hex[y].end[i].n), Rc = reflect(apply(Ci[y], hex[y].end[i].n)), via = { mirror: c, i, ...extra };
    nb[y][0].push({ M: Rf, Mc: Rc, y, par: 0, via }); nb[y][1].push({ M: Rf, Mc: Rc, y, par: 1, via });
  };
  const pushCrossNb = (y, i, c, extra) => {
    const step = through({ hex, C, Ci, long }, y, i, st.cuts[c].len), via = { cross: c, i, ...extra };
    nb[y][0].push({ ...step, y, par: 1, via }); nb[y][1].push({ ...step, y, par: 0, via });
  };

  for (let y = 0; y < st.pants.length; y++) {
    const H = hex[y];
    for (let k = 0; k < 3; k++) { const Mc = reflect(apply(Ci[y], H.w[k])); nb[y][0].push({ M: H.refl[k], Mc, y, par: 1, via: { seam: k } }); nb[y][1].push({ M: H.refl[k], Mc, y, par: 0, via: { seam: k } }); }
    for (let i = 0; i < 3; i++) {
      const e = st.pants[y][i];
      if (e.c === undefined || e.twin) continue;
      if (st.cuts[e.c].mir !== undefined) { if (!st.cuts[e.c].open) pushMirrorNb(y, i, e.c); continue; }
      if (st.cuts[e.c].cross !== undefined) { pushCrossNb(y, i, e.c); continue; }
      const cut = st.cuts[e.c], L = cut.len, o = acrossCut(sides, e.c, y, i);
      const HB = hex[o.y], s = L / 2 + cut.tw * L, Ki = H.end[i].K, Kji = inv(HB.end[o.i].K), eps = 1e-9 * L;
      const far = long ? acrossLong(hex, C, Ci, y, i, o) : null;
      glueOf[y + ':' + i] = far ? far(s, ROT_PI).M : mulAll(Ki, tx(s), ROT_PI, Kji);
      const Ac = mul(Ci[y], Ki), Bc = mul(Kji, C[o.y]);
      for (let m = -2; m <= 2; m++) {
        const u = s + m * L;
        const cands = [{ D: ROT_PI, par: 0, lo: u - L / 2, hi: u }, { D: FLIP_Y, par: 1, lo: u, hi: u + L / 2 }];
        for (const cd of cands) {
          if (Math.min(cd.hi, L / 2) - Math.max(cd.lo, 0) > eps) nb[y][0].push({ ...(far ? far(u, cd.D) : { M: mulAll(Ki, tx(u), cd.D, Kji), Mc: mul(mul(Ac, mul(tx(u), cd.D)), Bc) }), y: o.y, par: cd.par, via: { cut: e.c, i, m, d: cd.par } });
          if (Math.min(cd.hi, 0) - Math.max(cd.lo, -L / 2) > eps) nb[y][1].push({ ...(far ? far(-u, turned(cd.D)) : { M: mulAll(Ki, tx(-u), FLIP_X, cd.D, Kji), Mc: mul(mul(Ac, mulAll(tx(-u), FLIP_X, cd.D)), Bc) }), y: o.y, par: cd.par, via: { cut: e.c, i, m, d: cd.par } });
        }
      }
    }
  }
  for (let y = 0; y < st.pants.length; y++) {
    if (!st.pants[y][1].twin || st.pants[y][1].c === undefined) continue;
    const c = st.pants[y][1].c, cut = st.cuts[c], flipC = reflect(apply(Ci[y], [1, 0, 0]));
    if (cut.mir !== undefined) { if (!cut.open) pushMirrorNb(y, 1, c, { twin: 1 }); }
    else if (cut.cross !== undefined) pushCrossNb(y, 1, c, { twin: 1 });
    else for (const par of [0, 1]) for (const r of nb[y][par].slice()) if (r.via.cut !== undefined && String(r.via.cut) === String(c)) nb[y][par].push({ M: mul(FLIP_X, r.M), Mc: mul(flipC, r.Mc), y: r.y, par: r.par, via: { mirror: c, twin: 1, m: r.via.m, d: r.via.d } });
  }
  const M = spreadRootMatrices(st, sides, glueOf);
  const hc = hex.map((H, y) => {
    const verts = H.verts.map((v) => apply(Ci[y], v));
    let maxCoshR = 1;
    for (let k = 0; k < verts.length; k++) if (verts[k][2] > maxCoshR) maxCoshR = verts[k][2];
    maxCoshR *= 1 + 1e-10;
    const maxSinhR = Math.sqrt(Math.max(0, maxCoshR * maxCoshR - 1));
    return {
      verts, sides: H.sides.map((sd) => ({ n: apply(Ci[y], sd.n) })), flat: H.flat, radius: H.radius, maxCoshR, maxSinhR,
      end: H.end.map((e) => (e.kind === 'cone' ? { kind: 'cone', P: apply(Ci[y], e.P) } : e.kind === 'cusp' ? { kind: 'cusp', X: apply(Ci[y], e.X) } : { kind: 'cuff', n: apply(Ci[y], e.n) })),
    };
  });
  const cuffs = st.pants.map((p) => { const a = []; p.forEach((e, i) => { if (e.c !== undefined && st.cuts[e.c].open) a.push(i); }); return a.length ? a : null; });
  return { st, hex, nb, M, sides, home, corner, glueOf, C, Ci, hc, open: cuffs.some(Boolean) ? cuffs : null, long, cam: I3.slice(), camEpoch: 0, camPrev: null, _expectedView: st.view.slice(), _expectedRoot: st.root, _cutsVer: st._cutsVer || 0 };
}

export function reposition(geo, st) {
  if (!geo || geo.st !== st) return geometry(st);
  if (st.elementary) { geo.M = [st.view.slice()]; geo.len = st.cuts[1].len; return geo; }
  if (!geo.M || geo.M.length !== st.pants.length) return geometry(st);
  geo.M = spreadRootMatrices(st, geo.sides, geo.glueOf);
  return geo;
}

/**
 * One step of a walk over tiles, made from its name: the `via` of an entry of geo.nb[y][par], as geometry() writes it
 * ({ seam } | { mirror, i } | { cross, i } | { cut, i, m, d } | { mirror, twin: 1, m, d }). It is the motion geometry() lists under
 * that name for the numbers geo was made of, and it is given also when the tile across no longer touches this one:
 * along a cut the tiles across stand at L / 2 + tw L + m L for every m, and geo.nb lists those that share a piece of
 * the side just now. So a word of such names stands for one motion of the pattern whatever the lengths and twists are
 * (weave.js keeps a closed curve by the word of the steps round it while a slider moves). One more name, { flip: 1 }:
 * a collar's top pair of pants turned over in its own mirror, which is no neighbour but the tile itself.
 * -> { M, Mc, y, par }, as in geo.nb.
 */
export function stepOf(geo, y, par, via) {
  const { st, hex, sides, C, Ci } = geo, H = hex[y];
  if (via.seam !== undefined) return { M: H.refl[via.seam], Mc: reflect(apply(Ci[y], H.w[via.seam])), y, par: 1 - par };
  if (via.flip) return { M: FLIP_X, Mc: reflect(apply(Ci[y], [1, 0, 0])), y, par };
  if (via.cross !== undefined) {
    return { ...through(geo, y, via.i, st.cuts[via.cross].len), y, par: 1 - par };
  }
  if (via.twin) {
    if (via.i !== undefined && via.mirror !== undefined) return { M: reflect(H.end[via.i].n), Mc: reflect(apply(Ci[y], H.end[via.i].n)), y, par };
    const r = stepOf(geo, y, par, { cut: st.pants[y][0].c, i: 0, m: via.m, d: via.d });
    return { M: mul(FLIP_X, r.M), Mc: mul(reflect(apply(Ci[y], [1, 0, 0])), r.Mc), y: r.y, par: r.par };
  }
  const i = via.i;
  if (via.mirror !== undefined) return { M: reflect(H.end[i].n), Mc: reflect(apply(Ci[y], H.end[i].n)), y, par };
  const e = st.pants[y][i], cut = st.cuts[e.c], L = cut.len, o = acrossCut(sides, e.c, y, i);
  const Ki = H.end[i].K, Kji = inv(hex[o.y].end[o.i].K), u = L / 2 + cut.tw * L + via.m * L, D = via.d ? FLIP_Y : ROT_PI;
  if (geo.long) return { ...acrossLong(hex, C, Ci, y, i, o)(par === 0 ? u : -u, par === 0 ? D : turned(D)), y: o.y, par: via.d };
  const Ac = mul(Ci[y], Ki), Bc = mul(Kji, C[o.y]);
  if (par === 0) return { M: mulAll(Ki, tx(u), D, Kji), Mc: mul(mul(Ac, mul(tx(u), D)), Bc), y: o.y, par: via.d };
  return { M: mulAll(Ki, tx(-u), FLIP_X, D, Kji), Mc: mul(mul(Ac, mulAll(tx(-u), FLIP_X, D)), Bc), y: o.y, par: via.d };
}

/**
 * The cone point f where the standing pants put it (one of its copies). A cusp is no point of the plane: what stands
 * for it here is the middle of the arc of its horocycle of length 1 that its hexagon holds.
 */
export const conePoint = (geo, f) => { const h = geo.home[f], e = geo.hex[h.y].end[h.i]; return apply(geo.M[h.y], e.kind === 'cusp' ? cuspMiddle(e) : e.P); };
/** The middle of the arc of a cusp's horocycle of length 1 that its hexagon holds. */
export const cuspMiddle = (e) => apply(mul(e.K, horo(0.25)), ORIGIN);
/** Does the end e, which stands for the first one's mirror image, show a border of its own: a mirror or a crosscap of a surface with two? */
export const twinBorder = (st, e) => !!(e.twin && st.mirrorDouble === 'two-border' && e.c !== undefined && (st.cuts[e.c].mir !== undefined || st.cuts[e.c].cross !== undefined));

/** The motion of even parity that stands for a tile at one of its ends: the tile's own, or its mirror image in a seam at that end. */
export const evenAt = (geo, t, i) => (t.par === 0 ? t.M : mul(t.M, geo.hex[t.y].refl[(i + 1) % 3]));

/**
 * Is the point x of the picture in an open funnel: beyond its cuff, or on it where no tile holds x? Then
 * { t, i, n, depth, foot }: a tile that has that cuff for its end i, the cuff's line in the picture (n: towards the
 * pattern), how far beyond it x lies, and the foot of x on the cuff. null if a tile holds x, or none is found.
 */
export function funnelAt(geo, x = ORIGIN, from = null) {
  if (geo.st.elementary) {
    const nUp = apply(geo.st.view, [0, 1, 0]);
    const sd = mdot(x, nUp);
    const n = sd > 0 ? [-nUp[0], -nUp[1], -nUp[2]] : nUp;
    return { t: null, i: 0, n, depth: Math.asinh(Math.abs(sd)), foot: footOn(x, n) };
  }
  if (!funnelled(geo.st)) return null;
  const out = {};
  if (locate(geo, x, from, 4000, null, 1e-9, false, null, out) || !out.funnel) return null;
  const t = out.funnel, n = apply(t.M, geo.hex[t.y].end[out.end].n);
  return { t, i: out.end, n, depth: Math.asinh(Math.max(0, -mdot(x, n))), foot: footOn(x, n) };
}

/** Is the tile q no mirror image? (Its motion keeps the plane's hand exactly when it is a front hexagon.) */
const plain = (q) => (flipOf(q.M) > 0) === (q.par === 0);
/** Is the point x on the border of the tile t that holds it: within `near` of one of its sides? (Then another tile holds it too.) */
const atBorder = (geo, t, x, near = 1e-7) => { const loc = apply(inv(t.M), x); return geo.hex[t.y].sides.some((s) => s.chord === undefined && mdot(loc, s.n) > -near); };

/** The frame of a tile near the picture's middle made a motion again. Of a long tile what is put right at the origin of its own frame, which lies far off it, is wrong here: so what stands in the middle stays there. */
export const neatTile = (geo, M) => (geo.long ? inv(tidy(inv(M))) : tidyHigh(M));
const cuspFrames = new WeakMap();
/** The cusp at the end `i` of the tile H, in a frame that heads along the cusp's horocycle of length 1 and has the cusp to its right (`Ki`: into it): how far along it the tile's own middle line runs there, and how far it is once round. */
function cuspFrame(H, i) {
  const { X } = H.end[i];
  let c = cuspFrames.get(X);
  if (!c) {
    const K = horoFrame(horoFoot(H.centre, X), X), Ki = inv(K);
    // (the two of its sides that run into the cusp are mirrors, and once round is over both of them)
    const [a, b] = [0, 1, 2].filter((k) => k !== i).map((k) => { const q = apply(Ki, apply(H.refl[k], posOf(K))); return q[0] / (q[1] + q[2]) / 2; });
    cuspFrames.set(X, (c = { Ki, mid: (a + b) / 2, round: 2 * Math.abs(a - b) }));
  }
  return c;
}
/**
 * Deep in a cusp of the tile that the page stands on: stand on the copy of it under `at` by reckoning. Where the cusp lies in the picture, how deep the middle is and how far along the horocycle say the view, and whole rounds of the
 * cusp are taken from the last of them. → false: the middle is not so deep.
 * A walk goes from copy to copy there, thousands of them for a finger's step, and multiplies the view by where it came to. That took the digits by which the picture knows which way the cusp lies: from eight deep on it was turned at each
 * step, by up to half a radian, and nine swipes into the cusp of 9∞9 in the half-plane led to an empty pane that no swipe led out of (Wed 30 Dec 2026).
 */
function standInCusp(st, geo, at) {
  const H = geo.hex[st.root], V = st.view;
  let end = -1, N = null;
  for (let i = 0; i < 3; i++) if (H.end[i].kind === 'cusp') { const X = apply(V, H.end[i].X); if (!N || X[2] < N[2]) { end = i; N = X; } }
  if (!N || !(N[2] > 0 && N[2] < Math.exp(-5))) return false;
  const { Ki, mid, round } = cuspFrame(H, end), back = inv(V), along = (p) => apply(Ki, apply(back, p))[0] / -mdot(p, N);
  const rounds = Math.round((along(at) - mid) / round), C = (1 / N[2] + N[2]) / 2, S = (1 / N[2] - N[2]) / 2;
  const upright = mul([1, 0, 0, 0, C, S, 0, S, C], mul(horo(rounds * round - along(ORIGIN)), Ki));
  st.view = mul(rot(Math.atan2(N[1], N[0]) + Math.PI / 2), flipOf(V) < 0 ? mul(FLIP_X, upright) : upright);
  geo._originRel = null;
  return true;
}
/** Stand the tree on the tile that holds the picture's centre, or the place `at` of it, so that numbers stay small. The pattern does not change. */
export function reroot(st, geo = null, at = ORIGIN) {
  if (st.elementary) {
    const L = st.cuts[1].len, p = apply(inv(st.view), ORIGIN);
    const s = alongWaist(p);
    if (st.elementary === 'fx') {
      st.view = tidyHigh(mul(st.view, glide(L, Math.round(s / (L / 2)))));
    } else {
      const k = Math.round(s / L);
      let V = mul(st.view, tx(k * L));
      if (st.elementary === 'f*' && p[1] < 0) V = mul(V, FLIP_Y);
      st.view = tidyHigh(V);
    }
    return st;
  }
  geo = geo || geometry(st);
  // With a mirror the plane holds mirror images of every tile, and beyond a mirror's line there is nothing else, as
  // far as one cares to go: so the page stands on whatever tile is under the middle, an image or not, and the view
  // then turns the plane over (st.view with a negative determinant: everything drawn from it comes out mirrored, as
  // it is there). Until Mon 30 Nov 2026 it stood on plain tiles only, was left behind beyond a mirror, and the
  // picture was lost after a few swipes (his report: "everything disappeared", v=0_0_NaN_NaN).
  // Of the tiles that hold the middle, one that is no mirror image is taken: on a border there are several. Inside a
  // tile there is no other to look for. Until Wed 2 Dec 2026 it was looked for all the same, and under a mirror image
  // that walk went through its 4000 tiles and found none: 5 to 8 ms each time, on half of the plane of every surface
  // with a mirror, and at every step of a drag where the tiles are long (22*3, 22*∞: the page stands anew at each
  // step there). A drag there lost frames (script 12 to 19 ms a frame where 3333 has 5).
  const out = {};
  const highAlt = !!(st.view && Math.abs(st.view[8]) > 512);
  if (highAlt && standInCusp(st, geo, at)) return st;
  const maxSteps = highAlt ? 16000 : 4000;
  const h = highAlt ? geo._originRel : null;
  const hintFrom = (h && h.root === st.root && geo.M && geo.M[h.root])
    ? { y: h.y, par: h.par, M: tidyHigh(mul(geo.M[h.root], h.rel)) }
    : null;
  let t = (hintFrom && locate(geo, at, hintFrom, maxSteps, null, 1e-9, false, null, out))
    || locate(geo, at, null, maxSteps, null, 1e-9, false, null, out);
  if (!t && out.funnel) {
    // In an open funnel no tile is under the middle: the page stands on the tile at the foot of the middle on the
    // funnel's cuff (with two cone points of order 2 and a funnel, 22f, every tile is a segment of the cuff's own
    // line, and the middle is in the funnel wherever it is: that is the tile it always stands on).
    const ft = out.funnel, n = apply(ft.M, geo.hex[ft.y].end[out.end].n), foot = footOn(at, n);
    t = locate(geo, foot, ft, 4000, plain, 1e-7, true, null, {}) || locate(geo, foot, ft, 4000, null, 1e-7, true, null, {});
  }
  if (!t) return st;
  if (!out.funnel && !plain(t) && atBorder(geo, t, at)) t = locate(geo, at, null, 4000, plain) || t;
  // (tidy: a motion reached by a long walk back from far away is no longer exactly a motion; make it one again)
  const oldView = st.view;
  if (t.par === 0) { st.root = t.y; st.view = neatTile(geo, t.M); }
  else {
    st.root = t.y;
    const H = geo.hex[t.y];
    let bestM = mul(t.M, H.refl[2]);
    // At high altitude (deep inside a cusp), refl[2] can reflect across the far bottom seam away from ORIGIN;
    // prefer whichever self-seam (y===t.y, par===0) keeps ORIGIN closest to the root tile.
    if (Math.abs(t.M[8]) > 512 && geo.nb && geo.nb[t.y] && geo.nb[t.y][1]) {
      let bestErr = beyondSides(H, bestM, at);
      for (const r of geo.nb[t.y][1]) {
        if (r.y !== t.y || r.par !== 0) continue;
        const cand = mul(t.M, r.M);
        const err = beyondSides(H, cand, at);
        if (err < bestErr - 1e-6) { bestErr = err; bestM = cand; }
      }
    }
    st.view = neatTile(geo, bestM);
  }
  if (st.colorSym === 'star238c') advanceStar238cPerm(st, geo, oldView, st.view);
  return st;
}

/** Apply a single non-normal 3-color right-swap (`1`: swap 0<->1, `2`: swap 1<->2, `0`: id) to `perm`. */
export function applyColorSwap(perm, swap) {
  if (swap === 1) return [perm[1], perm[0], perm[2]];
  if (swap === 2) return [perm[0], perm[2], perm[1]];
  return [perm[0], perm[1], perm[2]];
}

/**
 * Assign 3-color coset swaps `[swap0, swap1, swap2]` to 3 *238 mirror matrices geometrically by pairwise angles:
 * opposite 3-corner (pi/3) -> 0 (e), opposite 8-corner (pi/8) -> 1 (0 1), opposite 2-corner (pi/2) -> 2 (1 2).
 */
export function star238cWallSwapsFromMats(mats) {
  if (!mats || mats.length !== 3) return [0, 0, 0];
  const swaps = [0, 0, 0];
  const targets = [
    { targetAngle: Math.PI / 3, swap: 0 },
    { targetAngle: Math.PI / 8, swap: 1 },
    { targetAngle: Math.PI / 2, swap: 2 },
  ];
  const pairs = [
    [0, 1, 2],
    [0, 2, 1],
    [1, 2, 0],
  ];
  const pairAngles = pairs.map(([i, j, opp]) => {
    const a = mats[i], b = mats[j];
    const tr = (a[0] * b[0] + a[1] * b[3] + a[2] * b[6])
      + (a[3] * b[1] + a[4] * b[4] + a[5] * b[7])
      + (a[6] * b[2] + a[7] * b[5] + a[8] * b[8]);
    const cos2t = Math.max(-1, Math.min(1, 0.5 * (tr - 1)));
    return { opp, angle: 0.5 * Math.acos(cos2t) };
  });
  const usedPairs = new Set();
  for (const { targetAngle, swap } of targets) {
    let bestIdx = -1;
    let bestErr = Infinity;
    for (let k = 0; k < pairAngles.length; k++) {
      if (usedPairs.has(k)) continue;
      const err = Math.abs(pairAngles[k].angle - targetAngle);
      if (err < bestErr) {
        bestErr = err;
        bestIdx = k;
      }
    }
    if (bestIdx >= 0) {
      usedPairs.add(bestIdx);
      swaps[pairAngles[bestIdx].opp] = swap;
    }
  }
  return swaps;
}

/**
 * Update `st.colorPerm` across a view rebase `oldView -> newView` in *238c so rendered 3-coloring stays globally fixed.
 */
export function advanceStar238cPerm(st, geo, oldView, newView) {
  if (!st || st.colorSym !== 'star238c' || !geo || !geo.hex || !geo.hex[0]) return;
  const h = geo.hex[0];
  if (!h.refl || h.refl.length !== 3 || !h.sides || h.sides.length !== 3) return;
  const gamma = mul(inv(oldView), newView);
  let q = apply(gamma, h.centre);
  const swaps = star238cWallSwapsFromMats(h.refl);
  const sideNormals = h.refl.map((r) => {
    let bestN = null;
    for (let s = 0; s < 3; s++) {
      const n = h.sides[s].n;
      const rn = apply(r, n);
      if (Math.hypot(rn[0] + n[0], rn[1] + n[1], rn[2] + n[2]) < 1e-4) {
        bestN = mdot(h.centre, n) <= 0 ? n : [-n[0], -n[1], -n[2]];
        break;
      }
    }
    return bestN;
  });
  if (sideNormals.some((n) => !n)) return;
  let perm = (st.colorPerm || [0, 1, 2]).slice();
  for (let step = 0; step < 96; step++) {
    let bestI = -1;
    let bestDot = 1e-9;
    for (let i = 0; i < 3; i++) {
      const d = mdot(q, sideNormals[i]);
      if (d > bestDot) {
        bestDot = d;
        bestI = i;
      }
    }
    if (bestI < 0) break;
    q = apply(h.refl[bestI], q);
    perm = applyColorSwap(perm, swaps[bestI]);
  }
  st.colorPerm = perm;
}

// ---------------------------------------------------------------------------------------------------------------
// moving a coordinate

/** Set a cut's twist. The tile that the picture is told from stays where it is. */
export function setTwist(st, c, tw) {
  if (!st.cuts[c] || isMirror(st, c) || isCross(st, c) || isArc(st, c) || st.elementary) return st;
  st.cuts[c].tw = Math.max(-TW_HALF, Math.min(TW_HALF, tw));
  st._cutsVer = (st._cutsVer || 0) + 1;
  return st;
}

/** The hexagon of the tile that the picture is told from. */
const rootHex = (st) => hexagon(st.pants[st.root].map((e) => endSpec(st, e)), isLong(st));
/** What a slider is to leave where it is (slider-hold.js): of the tile that the picture is told from, by how near its sides stand to the place `at` of the picture. */
export function hold(st, at = ORIGIN) {
  st._held = { at, root: st.root, view: st.view, now: st.view, ...holdOf(rootHex(st), st.view, at) };
  return st._held;
}
/**
 * Set a cut's length. What stands nearest to the place `at` of the picture stays where it is, by one hold for as long as nothing but sliders has moved the picture. (Until Sun 27 Dec 2026 the line of the slider's own cut
 * stayed, or beside a cut longer than any slider makes the foot of a seam that was nearest. Either may lie two to five from the middle, and at one Length in eight what stood there went by a tenth at a hundredth of the slider.)
 */
export function setLength(st, c, len, at = ORIGIN) {
  const cut = st.cuts[c];
  if (!cut) return st;
  const was = cut.len, held = st.elementary ? null : st._held?.view === st.view ? st._held : hold(st, at);
  cut.len = Math.max(LEN_FLOOR, Math.min(LEN_CEIL, len));
  st._cutsVer = (st._cutsVer || 0) + 1;
  // (a tube has no tile: the place on its waist under the middle stays, at the same share of the way round)
  if (st.elementary) { st.view = tubeAt(st, at, cut.len, was); st.heldAt = at; }
  else if (st.pants[st.root].some((e) => String(e.c) === String(c))) held.view = held.now = st.view = heldView(held, rootHex(st));
  return st;
}
/** How a tube lies that is `len` long round, for one of a length of `was` that lies as the view says: the place on its waist under `at` stands in both. */
export const tubeAt = ({ view }, at, len, was) => mul(view, tx(alongWaist(apply(inv(view), at)) * (1 - len / was)));

/** True when deferred cut changes mutated m.st.cuts without refreshing m.geo yet. */
export function isGeoStale(m) {
  return !!(m && m.st && m.geo && (m.st._cutsVer || 0) !== (m.geo._cutsVer || 0));
}

/** Move the picture: the motion V is applied to everything. */
export function moveView(st, V) {
  const next = mul(V, st.view);
  goTo(st, st.elementary ? tubeView(st, next) : tidyHigh(next));
  return st;
}

// On a tube the hand can travel arbitrarily far along the waist. Subtract
// whole turns only to preserve orientation (two glides on f×). Never multiply two
// large, cancelling translations to recover it from an old address. The
// second column is the waist normal. Its foot and tangent give the frame at
// the nearest point, and row 3 gives the signed distance along the waist.
export function tubeView(st, V, flip = flipOf(V) < 0) {
  const L = st.cuts[1].len, h = Math.hypot(1, V[7]);
  const t = Math.asinh(V[6] / h), turns = Math.round(t / L);
  if (!turns) return tidyHigh(V);
  const x = V[1] / h, y = V[4] / h, k = flip ? -1 : 1;
  const foot = [k * y, V[1], x * V[7], -k * x, V[4], y * V[7], 0, V[7], h];
  return tidyHigh(mul(foot, tx(t - turns * L)));
}

// ---------------------------------------------------------------------------------------------------------------
// the pieces the visible cuts part the surface into

/**
 * pieces(st) -> { of: [piece index of each pair of pants], list: [{ pants: [y], ends: [{ f } | { c }] }] }
 * A piece's ends are its cone points and the visible cuts on its rim, in the order they come round its front (skin-map.js, frontOf): the walk goes on into the
 * next pair of pants where it meets the cut between them, and not after its own ends, so that the figure, which has its ends in this order, can wear the pattern.
 * A piece with no ends but its handles' has them in the order it always had, every pair of pants' own before the next one's: the three hoops of Klein's surface
 * (figure-hoops.js) go round the ball by it.
 */
export function pieces(st) {
  if (st.elementary) return { of: [], list: [{ pants: [], ends: [{ c: 1 }] }] };
  const { sides } = incidence(st);
  const of = new Array(st.pants.length).fill(-1), list = [];
  const ofHandles = (y, seen) => {
    seen.add(y);
    const p = st.pants[y].filter((e) => e.c !== undefined), shown = p.filter((e) => st.cuts[e.c].vis).map((e) => ({ c: e.c, s: e.s }));
    return [...shown, ...p.filter((e) => !st.cuts[e.c].vis).flatMap((e) => sides[e.c].flatMap((s) => (seen.has(s.y) ? [] : ofHandles(s.y, seen))))];
  };
  for (let y0 = 0; y0 < st.pants.length; y0++) {
    if (of[y0] >= 0) continue;
    const id = list.length, piece = { pants: [], ends: [] };
    /** The pair of pants y, from the side after `from` round to the one before it. */
    const walk = (y, from) => {
      of[y] = id;
      piece.pants.push(y);
      const p = st.pants[y];
      for (let k = 1; k <= p.length; k++) {
        const e = p[(from + k) % p.length];
        if (e.f !== undefined) piece.ends.push({ f: e.f });
        else if (e.k !== undefined || e.twin) piece.collar = true;       // (a crown's collar: listed, and marked: nothing in it is cut)
        else if (st.cuts[e.c].vis) piece.ends.push(e.s !== undefined ? { c: e.c, s: e.s } : { c: e.c });
        else for (const s of sides[e.c]) if (of[s.y] < 0) walk(s.y, s.i);
      }
    };
    walk(y0, 2);
    if (piece.ends.every((e) => e.s !== undefined)) piece.ends = ofHandles(y0, new Set());
    piece.pants.sort((a, b) => a - b);
    list.push(piece);
  }
  return { of, list };
}

/**
 * The features on each side of a cut, by key: [[key, ...], [key, ...]], the side of sides[c][0] first. A feature is a
 * cone point or one end of a handle (no walk goes through a handle's waist: with the waists open the surface is a
 * sphere with holes, and the cut parts it). For a waist itself: its two ends.
 */
export function partKeys(st, c) {
  if (st.elementary) return [['c' + c], []];
  if (isWaist(st, c)) return [['c' + c + '-'], ['c' + c + '+']];
  if (isMirror(st, c) || isCrown(st, c) || isCross(st, c)) return [['c' + c], []];
  const { sides } = incidence(st);
  const walk = (y0) => {
    const seen = new Set([y0]), todo = [y0], out = [];
    while (todo.length) {
      const y = todo.pop();
      for (const e of st.pants[y]) {
        if (e.twin) continue;
        if (e.k !== undefined) { if (st.mirrorDouble) out.push('k' + e.k); continue; }
        if (e.f !== undefined || e.s !== undefined || isMirror(st, e.c) || isCrown(st, e.c) || isCross(st, e.c)) out.push(keyOf(e));
        else if (String(e.c) !== String(c)) for (const s of sides[e.c]) if (!seen.has(s.y)) { seen.add(s.y); todo.push(s.y); }
      }
    }
    return out.sort();
  };
  return [walk(sides[c][0].y), walk(sides[c][1].y)];
}
/** The cone points on each side of a cut: [[f, ...], [f, ...]], the side of sides[c][0] first. */
export const partOf = (st, c) => partKeys(st, c).map((side) => side.filter((k) => k[0] === 'f').map((k) => Number(k.slice(1))).sort((x, y) => x - y));

export { dist, toDisc, rot, tx, ROT_PI };
