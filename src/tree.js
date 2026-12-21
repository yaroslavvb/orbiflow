// tree.js — hyperbolic orbifolds as trees of pairs of pants and their tile walks.

import { I3, mul, mulAll, mulInto, apply, applyInto, inv, invInto, tx, rot, ROT_PI, toDisc, mdot, unitPt, toOrigin, fromOrigin, dist, ORIGIN, tidy, reflect, det, horo, footOn } from './hyp.js';
import { hexagon, exists } from './pants.js';
import { defineFlag, flag } from './flags.js';

defineFlag('uhp.frustumPrune', true, { desc: 'Prune hyperbolic tile walks and scene extraction to the visible Upper Half-Plane viewport frustum' });

const TW_HALF = 0.5;
const FLIP_X = [-1, 0, 0, 0, 1, 0, 0, 0, 1], FLIP_Y = [1, 0, 0, 0, -1, 0, 0, 0, 1];
export const LEN_MIN = 0.6, LEN_MAX = 7;
export const LEN_FLOOR = 0.05, LEN_CEIL = 13;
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
  if (st.mirrorDouble === 'half-funnel' || st.mirrorDouble === 'poly') return firstNonFlat(st);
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

function addCollarChain(st, topEnd, cs, arcIdx, visStep) {
  const first = st.corners.length;
  st.corners.push(...cs);
  let last = { k: first };
  for (let j = 1; j < cs.length; j++) {
    const id = st.nextCut++, vis = visStep ? visStep() : 0;
    st.cuts[id] = { len: ARC0, tw: j === cs.length - 1 ? 0.25 : 0, vis, arc: arcIdx };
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
    const o = orders;
    orders = o.orders || []; H = o.handles ?? o.H ?? 0; mirrors = o.mirrors ?? o.B ?? 0; funnels = o.funnels ?? o.F ?? 0;
    cross = o.cross ?? o.X ?? 0; halfFunnels = o.halfFunnels || 0;
    showArcs = !!o.showArcs; halfFunnelLayout = o.halfFunnelLayout || null; colorSym = o.colorSym || null;
  } else if (typeof opts === 'number') {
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
    corners: [], crowns: [], pants: [], cuts: {}, root: 0, view: I3.slice(), nextCut: 1, born: 0,
  };

  if (hf > 0) {
    st.mirrorDouble = 'half-funnel'; st.B = 1; st.F = 0; st.halfFunnels = hf;
    const cs = nonFunnelMirrors.length ? nonFunnelMirrors[0] : [], ends = [];
    const pushHF = (hIdx) => { const id = st.nextCut++; st.cuts[id] = { len: FUNNEL0, tw: 0, vis: id, mir: hIdx, open: 1, halfFunnel: hIdx }; ends.push({ c: id }); };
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
    buildFanChain(st, ends, () => { const id = st.nextCut++; st.cuts[id] = { len: ARC0, tw: 0, vis: ++st.born, arc: 0 }; return id; });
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
      const cs = list[0], m = cs.length, ends = cs.map((_, j) => ({ k: j }));
      st.corners = cs.slice();
      st.crowns = [{ neck: 0, corners: cs.map((_, j) => j) }];
      if (m === 3) st.pants.push(ends);
      else {
        const T = tangential(cs);
        if (m <= 8) {
          buildFanChain(st, ends, (j) => { const id = st.nextCut++; st.cuts[id] = { len: 2 * T.gap(j, m - 1), tw: 0, vis: ++st.born, arc: 0 }; return id; });
        } else {
          buildBalancedTree(st, ends, (lo, hi) => { const id = st.nextCut++; st.cuts[id] = { len: 2 * T.gap((lo - 1 + m) % m, hi), tw: 0, vis: ++st.born, arc: 0 }; return id; });
        }
      }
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
    const hidden = () => { const id = st.nextCut++; st.cuts[id] = { len: HIDDEN0, tw: 0, vis: 0 }; return id; };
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
  else {
    const T = tangential(orders);
    if (n <= 8) buildFanChain(st, coneEnds, (j) => { const id = st.nextCut++; st.cuts[id] = { len: 2 * T.gap(j, n - 1), tw: 0, vis: 0 }; return id; });
    else buildBalancedTree(st, coneEnds, (lo, hi) => { const id = st.nextCut++; st.cuts[id] = { len: 2 * T.gap((lo - 1 + n) % n, hi), tw: 0, vis: 0 }; return id; });
  }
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
  const beside = (sg) => unitPt([ch * foot[0] + sg * sh * l.n[0], ch * foot[1] + sg * sh * l.n[1], ch * foot[2] + sg * sh * l.n[2]]);
  return !!(funnelAt(geo, beside(1)) || funnelAt(geo, beside(-1)));
}

function alignToVertical(pt, l) {
  const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
  const W = toOrigin(footOn(pt, l.n)), Y = apply(W, l.to);
  if (!Y.every(Number.isFinite)) return null;
  const a = wrap(Math.PI / 2 - Math.atan2(Y[1], Y[0]));
  return mul(rot(Math.abs(a) <= Math.PI / 2 ? a : wrap(a + Math.PI)), W);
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

export const cloneState = (st) => ({ orders: st.orders.slice(), H: st.H || 0, B: st.B || 0, F: st.F || 0, X: st.X || 0, halfFunnels: st.halfFunnels || 0, mirrorDouble: st.mirrorDouble || null, elementary: st.elementary || null, corners: (st.corners || []).slice(), crowns: (st.crowns || []).map((c) => (c ? { neck: c.neck, corners: c.corners.slice() } : c)), pants: st.pants.map((p) => p.map((e) => ({ ...e }))), cuts: Object.fromEntries(Object.entries(st.cuts).map(([k, v]) => [k, { ...v }])), root: st.root, view: st.view.slice(), nextCut: st.nextCut, born: st.born });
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

/**
 * Everything the pictures need of a state. cross(c) says which cuts a walk over tiles may cross (default: all).
 *   hex[y], M[y] (where pants y stands), nb[y][par] = [{ M, y, par, via }] the tiles next to a tile of pants y
 *   (multiply the tile's motion by M on the right); via = { seam } or { cut }.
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
  const hex = st.pants.map((p) => hexagon(p.map((e) => endSpec(st, e))));
  const nb = st.pants.map(() => [[], []]);
  const glueOf = {};
  const Ci = hex.map((H) => toOrigin(H.centre)), C = Ci.map(inv);
  const pushMirrorNb = (y, i, c, extra) => {
    const Rf = reflect(hex[y].end[i].n), Rc = reflect(apply(Ci[y], hex[y].end[i].n)), via = { mirror: c, i, ...extra };
    nb[y][0].push({ M: Rf, Mc: Rc, y, par: 0, via }); nb[y][1].push({ M: Rf, Mc: Rc, y, par: 1, via });
  };
  const pushCrossNb = (y, i, c, extra) => {
    const L = st.cuts[c].len, Ki = hex[y].end[i].K, G = mulAll(Ki, tx(L / 2), ROT_PI, inv(Ki)), Gc = mulAll(Ci[y], G, C[y]), via = { cross: c, i, ...extra };
    nb[y][0].push({ M: G, Mc: Gc, y, par: 1, via }); nb[y][1].push({ M: G, Mc: Gc, y, par: 0, via });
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
      glueOf[y + ':' + i] = mulAll(Ki, tx(s), ROT_PI, Kji);
      const Ac = mul(Ci[y], Ki), Bc = mul(Kji, C[o.y]);
      for (let m = -2; m <= 2; m++) {
        const u = s + m * L;
        const cands = [{ D: ROT_PI, par: 0, lo: u - L / 2, hi: u }, { D: FLIP_Y, par: 1, lo: u, hi: u + L / 2 }];
        for (const cd of cands) {
          if (Math.min(cd.hi, L / 2) - Math.max(cd.lo, 0) > eps) nb[y][0].push({ M: mulAll(Ki, tx(u), cd.D, Kji), Mc: mul(mul(Ac, mul(tx(u), cd.D)), Bc), y: o.y, par: cd.par, via: { cut: e.c, i, m, d: cd.par } });
          if (Math.min(cd.hi, 0) - Math.max(cd.lo, -L / 2) > eps) nb[y][1].push({ M: mulAll(Ki, tx(-u), FLIP_X, cd.D, Kji), Mc: mul(mul(Ac, mulAll(tx(-u), FLIP_X, cd.D)), Bc), y: o.y, par: cd.par, via: { cut: e.c, i, m, d: cd.par } });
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
  return { st, hex, nb, M, sides, home, corner, glueOf, C, Ci, hc, open: cuffs.some(Boolean) ? cuffs : null, cam: I3.slice(), camEpoch: 0, camPrev: null, _expectedView: st.view.slice(), _expectedRoot: st.root, _cutsVer: st._cutsVer || 0 };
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
    const i = via.i, L = st.cuts[via.cross].len, Ki = H.end[i].K, G = mulAll(Ki, tx(L / 2), ROT_PI, inv(Ki));
    return { M: G, Mc: mulAll(Ci[y], G, C[y]), y, par: 1 - par };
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

// ---------------------------------------------------------------------------------------------------------------
// a set of tiles, looked up by where their centre lies in the disc (flat open-addressing typed-array hash table)

const TS_Q = 262144;
function tsHash(ix, iy, tag) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(tag, 1597334677)) | 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b | 0);
  h ^= h >>> 13;
  return h;
}

export class TileSet {
  constructor(initialCap = 256) {
    let cap = 64;
    while (cap < initialCap) cap <<= 1;
    this.cap = cap;
    this.mask = cap - 1;
    this.limit = (cap * 0.625) | 0;
    this.gen = 1;
    this.n = 0;
    this.slotGen = new Int32Array(cap);
    this.slotIx = new Int32Array(cap);
    this.slotIy = new Int32Array(cap);
    this.slotTag = new Int32Array(cap);
    this.slotIdx = new Int32Array(cap);
    this.slotX = new Float64Array(cap);
    this.slotW = new Float64Array(cap);
  }
  /** How loosely a place of height z (cosh of its distance from the origin) may be matched: what rounding leaves of it, with room. */
  static slack(z) { return Math.max(1e-6, 4e-13 * z * z); }

  /** O(1) reset using generation tags. */
  clear() {
    this.n = 0;
    this.gen++;
    if (this.gen >= 0x7fffffff) {
      this.slotGen.fill(0);
      this.gen = 1;
    }
  }

  _grow() {
    const oldCap = this.cap, oldGen = this.slotGen, oldIx = this.slotIx, oldIy = this.slotIy;
    const oldTag = this.slotTag, oldIdx = this.slotIdx, oldX = this.slotX, oldW = this.slotW;
    const g = this.gen;
    const cap = oldCap << 1;
    this.cap = cap;
    this.mask = cap - 1;
    this.limit = (cap * 0.625) | 0;
    const slotGen = this.slotGen = new Int32Array(cap);
    const slotIx = this.slotIx = new Int32Array(cap);
    const slotIy = this.slotIy = new Int32Array(cap);
    const slotTag = this.slotTag = new Int32Array(cap);
    const slotIdx = this.slotIdx = new Int32Array(cap);
    const slotX = this.slotX = new Float64Array(cap);
    const slotW = this.slotW = new Float64Array(cap);
    const mask = this.mask;
    for (let i = 0; i < oldCap; i++) {
      if (oldGen[i] !== g) continue;
      const ix = oldIx[i], iy = oldIy[i], tag = oldTag[i];
      let s = tsHash(ix, iy, tag) & mask;
      while (slotGen[s] === g) s = (s + 1) & mask;
      slotGen[s] = g;
      slotIx[s] = ix; slotIy[s] = iy; slotTag[s] = tag; slotIdx[s] = oldIdx[i];
      slotX[s] = oldX[i]; slotW[s] = oldW[i];
    }
  }

  _probeXYZ(y, par, c0, c1, c2, near) {
    const k = 1 / (1 + c2), x = c0 * k, w = c1 * k;
    if (!Number.isFinite(x + w)) return -2147483648;
    const fx = x * TS_Q, fy = w * TS_Q, ix = Math.floor(fx), iy = Math.floor(fy), tag = y * 2 + par;
    const tol = 1e-10 + (near < 0.02 ? near : 0.02) * (1 - x * x - w * w), tq = tol * TS_Q;
    const g = this.gen, mask = this.mask;
    const slotGen = this.slotGen, slotIx = this.slotIx, slotIy = this.slotIy, slotTag = this.slotTag, slotX = this.slotX, slotW = this.slotW;
    const h0 = tsHash(ix, iy, tag);
    let s0 = h0 & mask;
    while (slotGen[s0] === g) {
      if (slotIx[s0] === ix && slotIy[s0] === iy && slotTag[s0] === tag && Math.abs(slotX[s0] - x) < tol && Math.abs(slotW[s0] - w) < tol) return s0;
      s0 = (s0 + 1) & mask;
    }
    const rx = fx - ix, ry = fy - iy;
    if (rx < tq || rx >= 1 - tq || ry < tq || ry >= 1 - tq) {
      const x0 = rx < tq ? -1 : 0, x1 = rx >= 1 - tq ? 1 : 0, y0 = ry < tq ? -1 : 0, y1 = ry >= 1 - tq ? 1 : 0;
      for (let dx = x0; dx <= x1; dx++) for (let dy = y0; dy <= y1; dy++) {
        if (dx === 0 && dy === 0) continue;
        const cx = ix + dx, cy = iy + dy;
        let s = tsHash(cx, cy, tag) & mask;
        while (slotGen[s] === g) {
          if (slotIx[s] === cx && slotIy[s] === cy && slotTag[s] === tag && Math.abs(slotX[s] - x) < tol && Math.abs(slotW[s] - w) < tol) return s;
          s = (s + 1) & mask;
        }
      }
    }
    this._px = x; this._pw = w; this._pix = ix; this._piy = iy; this._ptag = tag; this._ph0 = h0;
    return ~s0;
  }

  findIdxXYZ(y, par, c0, c1, c2, near = 1e-6) {
    const s = this._probeXYZ(y, par, c0, c1, c2, near);
    return s >= 0 ? this.slotIdx[s] : -1;
  }

  hasXYZ(y, par, c0, c1, c2, near = 1e-6) {
    return this._probeXYZ(y, par, c0, c1, c2, near) >= 0;
  }

  has(y, par, c, near = 1e-6) {
    return this.hasXYZ(y, par, c[0], c[1], c[2], near);
  }

  addIdxXYZ(y, par, c0, c1, c2, near = 1e-6, idx = 0) {
    const p = this._probeXYZ(y, par, c0, c1, c2, near);
    if (p >= 0 || p === -2147483648) return false;
    let s0 = ~p;
    const g = this.gen;
    if (this.n >= this.limit) {
      this._grow();
      const m2 = this.mask, sg2 = this.slotGen;
      s0 = this._ph0 & m2;
      while (sg2[s0] === g) s0 = (s0 + 1) & m2;
    }
    this.slotGen[s0] = g;
    this.slotIx[s0] = this._pix; this.slotIy[s0] = this._piy; this.slotTag[s0] = this._ptag; this.slotIdx[s0] = idx;
    this.slotX[s0] = this._px; this.slotW[s0] = this._pw;
    this.n++;
    return true;
  }

  /**
   * true if the tile was new (and is now remembered). Two places are the same if they are within about `near` of each
   * other (a distance; a millionth unless said). A walk that reaches far gives its far tiles more: a place 10 away is
   * known to seven digits at best (TileSet.slack), and a tile not recognised is walked again, with all behind it.
   */
  add(y, par, c, near = 1e-6) {
    return this.addIdxXYZ(y, par, c[0], c[1], c[2], near, 0);
  }

  addXYZ(y, par, c0, c1, c2, near = 1e-6) {
    return this.addIdxXYZ(y, par, c0, c1, c2, near, 0);
  }

  updateIdx(y, par, c0, c1, c2, oldIdx, newIdx) {
    const k = 1 / (1 + c2), x = c0 * k, w = c1 * k;
    const ix = Math.floor(x * TS_Q), iy = Math.floor(w * TS_Q), tag = y * 2 + par;
    const g = this.gen, mask = this.mask, slotGen = this.slotGen, slotIx = this.slotIx, slotIy = this.slotIy, slotTag = this.slotTag, slotIdx = this.slotIdx;
    let s = tsHash(ix, iy, tag) & mask;
    while (slotGen[s] === g) {
      if (slotIx[s] === ix && slotIy[s] === iy && slotTag[s] === tag && slotIdx[s] === oldIdx) {
        slotIdx[s] = newIdx;
        return true;
      }
      s = (s + 1) & mask;
    }
    return false;
  }

  deleteAt(y, par, c0, c1, c2, idx) {
    const k = 1 / (1 + c2), x = c0 * k, w = c1 * k;
    const ix = Math.floor(x * TS_Q), iy = Math.floor(w * TS_Q), tag = y * 2 + par;
    const g = this.gen, mask = this.mask, slotGen = this.slotGen, slotIx = this.slotIx, slotIy = this.slotIy, slotTag = this.slotTag, slotIdx = this.slotIdx;
    const slotX = this.slotX, slotW = this.slotW;
    let s = tsHash(ix, iy, tag) & mask;
    while (slotGen[s] === g) {
      if (slotIx[s] === ix && slotIy[s] === iy && slotTag[s] === tag && slotIdx[s] === idx) {
        let i = s, j = s;
        for (;;) {
          slotGen[i] = 0;
          for (;;) {
            j = (j + 1) & mask;
            if (slotGen[j] !== g) { this.n--; return true; }
            const r = tsHash(slotIx[j], slotIy[j], slotTag[j]) & mask;
            if (((j - r) & mask) >= ((j - i) & mask)) break;
          }
          slotGen[i] = g;
          slotIx[i] = slotIx[j]; slotIy[i] = slotIy[j]; slotTag[i] = slotTag[j]; slotIdx[i] = slotIdx[j];
          slotX[i] = slotX[j]; slotW[i] = slotW[j];
          i = j;
        }
      }
      s = (s + 1) & mask;
    }
    return false;
  }
}

/** How far along the waist of an elementary surface (the line y = 0) the foot of the point p lies. */
const alongWaist = (p) => Math.asinh(p[0] / Math.hypot(1, p[1]));
/** The k-th power of the glide along the waist of f×, whose length is L. */
const glide = (L, k) => (((k % 2) + 2) % 2 ? mul(tx((k * L) / 2), FLIP_Y) : tx((k * L) / 2));

/** Periodic deck elements for elementary 2-funnel cylinders (ff, f*, f×) within hyperbolic reach R of the picture origin. */
export function elementaryTiles(geo, R = 6, max = 800) {
  const st = geo.st, elem = st.elementary, L = st.cuts[1].len, V = st.view;
  const s0 = alongWaist(apply(inv(V), ORIGIN));
  const step = elem === 'fx' ? L / 2 : L;
  const k0 = Math.round(s0 / step);
  const span = Math.min(Math.floor(max / 2), Math.ceil((R + L + 2) / Math.max(0.05, step)) + 2);
  const out = [];
  for (let k = k0 - span; k <= k0 + span; k++) {
    if (elem === 'ff') {
      const M = mul(V, tx(k * L));
      out.push({ y: 0, par: 0, M, Mc: M, k });
    } else if (elem === 'f*') {
      const M0 = mul(V, tx(k * L)), M1 = mul(V, mul(tx(k * L), FLIP_Y));
      out.push({ y: 0, par: 0, M: M0, Mc: M0, k }, { y: 0, par: 1, M: M1, Mc: M1, k });
    } else {
      const M = mul(V, glide(L, k));
      out.push({ y: 0, par: ((k % 2) + 2) % 2, M, Mc: M, k });
    }
  }
  return out;
}

/** The tile the page stands on: where a walk starts that is given no other. */
const rootTile = (geo) => ({ y: geo.st.root, par: 0, M: geo.M[geo.st.root] });
/** Is this step of a walk (its name, an entry's `via`) across a cut that `cross` does not let it cross? */
const barred = (via, cross) => (via.mirror !== undefined ? !cross(via.mirror) : via.cross !== undefined ? !cross(via.cross) : via.cut !== undefined && !cross(via.cut));

const _twSeenPool = [];
/** The radius of the largest hexagon of the surface. */
export function geoMaxHexR(geo) {
  let r = geo._maxHexR;
  if (r === undefined) {
    r = 0;
    for (let y = 0; y < geo.hc.length; y++) {
      if (geo.hc[y].radius > r) r = geo.hc[y].radius;
    }
    geo._maxHexR = r;
  }
  return r;
}

/**
 * The window of the band (chart.js), for the same walks: `xHalf` to either side along its line, `maxDen` up and down (the
 * height of a place over the line, as sinh of its distance), and `slack`, how far from its middle a tile may reach. The
 * tests are those of the half-plane's window with other numbers in them: `den` is a place's height z itself, and what is
 * held under maxDen is its distance from the line. A tile's middle at (a, n, z) is let in where a <= T z + sh, T the tanh
 * of xHalf: it is then within `slack` of the upright line at xHalf, or on this side of it.
 */
function bandWindow(xHalf, slack, maxDen, coreZ) {
  const T = Math.tanh(xHalf);
  return { band: true, cosA: 1, sinA: 0, xHalf, slack, xMin: -T, xMax: T, maxDen, sh: Math.sinh(slack) / Math.cosh(xHalf), coreZ };
}

/**
 * Normalize a UHP viewport frustum spec into fast hyperboloid-space rejection bounds:
 *   den = cz - ry <= maxDen  AND  xMin * den - sh <= rx <= xMax * den + sh
 * where (rx, ry) = rot(uhpAngle) * (cx, cy).
 * Accepts either a pre-normalized { cosA, sinA, xMin, xMax, maxDen, sh } or a raw viewport
 * { cosA, sinA, xMin, xMax, yMin, yMax, padR } or [xMin, xMax, yMin, yMax].
 * Returns null when `uhp.frustumPrune` is off or no finite bounds apply.
 */
function normalizeUhpFrustum(raw, geo) {
  if (!raw || !flag('uhp.frustumPrune')) return null;
  if (raw.band) return bandWindow(raw.xHalf, raw.slack, raw.maxDen, raw.coreZ || 0);
  let cosA = 1, sinA = 0, xMin = -Infinity, xMax = Infinity, maxDen = Infinity, sh = 0, coreZ = 0;
  if (Array.isArray(raw)) {
    xMin = Number.isFinite(raw[0]) ? raw[0] : -Infinity;
    xMax = Number.isFinite(raw[1]) ? raw[1] : Infinity;
    const yMin = raw[2] > 0 ? raw[2] : 0;
    const padR = geoMaxHexR(geo) + 0.6;
    maxDen = yMin > 0 ? Math.exp(padR) / yMin : Infinity;
    sh = Math.sinh(padR);
  } else {
    cosA = Number.isFinite(raw.cosA) ? raw.cosA : 1;
    sinA = Number.isFinite(raw.sinA) ? raw.sinA : 0;
    if (Number.isFinite(raw.xMin)) xMin = raw.xMin;
    else if (Number.isFinite(raw.uMax)) xMin = -raw.uMax;
    if (Number.isFinite(raw.xMax)) xMax = raw.xMax;
    else if (Number.isFinite(raw.uMax)) xMax = raw.uMax;
    if (Number.isFinite(raw.maxDen) && Number.isFinite(raw.sh)) {
      maxDen = raw.maxDen;
      sh = raw.sh;
    } else {
      const yMin = raw.yMin > 0 ? raw.yMin : 0;
      const padR = (Number.isFinite(raw.padR) ? raw.padR : 0.6) + geoMaxHexR(geo);
      maxDen = Number.isFinite(raw.maxDen) ? raw.maxDen : (yMin > 0 ? Math.exp(padR) / yMin : Infinity);
      sh = Number.isFinite(raw.sh) ? raw.sh : Math.sinh(padR);
    }
    if (Number.isFinite(raw.coreZ) && raw.coreZ > 0) coreZ = raw.coreZ;
  }
  if (!Number.isFinite(maxDen) && !Number.isFinite(xMin) && !Number.isFinite(xMax)) return null;
  return { cosA, sinA, xMin, xMax, maxDen, sh, coreZ };
}

/** The numbers of a walk with no such window. */
const NO_FRUSTUM = { cosA: 0, sinA: 0, xMin: -Infinity, xMax: Infinity, maxDen: Infinity, sh: 0, coreZ: 0, band: false };

function uhpPointInFrustum(uf, cx, cy, cz) {
  if (uf.coreZ > 0 && cz <= uf.coreZ) return true;
  const rx = uf.cosA * cx - uf.sinA * cy;
  const ry = uf.sinA * cx + uf.cosA * cy;
  const den = uf.band ? cz : cz - ry;
  return (uf.band ? Math.abs(ry) : den) <= uf.maxDen && rx >= uf.xMin * den - uf.sh && rx <= uf.xMax * den + uf.sh;
}

function uhpFrustumCovers(prev, next) {
  if (!prev && !next) return true;
  if (!prev || !next || !prev.band !== !next.band) return false;
  if (prev.band) return next.xHalf <= prev.xHalf + 0.04 && next.slack <= prev.slack + 0.04 && next.maxDen <= prev.maxDen * 1.04 && (next.coreZ || 0) <= (prev.coreZ || 0) * 1.02 + 1e-6;
  return Math.abs(prev.cosA - next.cosA) < 1e-5
    && Math.abs(prev.sinA - next.sinA) < 1e-5
    && next.xMin >= prev.xMin - 0.04
    && next.xMax <= prev.xMax + 0.04
    && next.maxDen <= prev.maxDen * 1.04
    && next.sh <= prev.sh * 1.04 + 0.04
    && (next.coreZ || 0) <= (prev.coreZ || 0) * 1.02 + 1e-6;
}

function uhpFrustumEqual(a, b) {
  if (!a && !b) return true;
  if (!a || !b || !a.band !== !b.band) return false;
  if (a.band) return Math.abs(a.xHalf - b.xHalf) < 0.02 && Math.abs(a.slack - b.slack) < 0.02 && Math.abs(a.maxDen - b.maxDen) <= 0.02 * Math.max(1, a.maxDen) && Math.abs((a.coreZ || 0) - (b.coreZ || 0)) <= 0.02 * Math.max(1, a.coreZ || 0);
  return Math.abs(a.cosA - b.cosA) < 1e-5
    && Math.abs(a.sinA - b.sinA) < 1e-5
    && Math.abs(a.xMin - b.xMin) < 0.02
    && Math.abs(a.xMax - b.xMax) < 0.02
    && Math.abs(a.maxDen - b.maxDen) <= 0.02 * Math.max(1, a.maxDen)
    && Math.abs(a.sh - b.sh) < 0.02
    && Math.abs((a.coreZ || 0) - (b.coreZ || 0)) <= 0.02 * Math.max(1, a.coreZ || 0);
}

/**
 * The tiles whose centre has height at most zmax (cosh of its distance from the picture's centre), walking from the
 * tile `from` (default: the standing root). `cross` (optional) says which cuts the walk may cross.
 * `uhpFrustum` (optional) prunes BFS subtrees outside the visible Upper Half-Plane viewport frustum.
 */
export function tilesWithin(geo, zmax, { from = null, cross = null, max = 60000, uhpFrustum = null } = {}) {
  if (geo.st.elementary) {
    const R = Math.acosh(Math.max(1, zmax));
    return elementaryTiles(geo, R, max).filter((t) => t.M[8] <= zmax * (1 + 1e-9));
  }
  const start = from || rootTile(geo);
  const seen = _twSeenPool.pop() || new TileSet(512);
  seen.clear();
  const out = [start], hex = geo.hex, nb = geo.nb;
  try {
    const s0 = hex[start.y].centre, sM = start.M;
    const scx = sM[0] * s0[0] + sM[1] * s0[1] + sM[2] * s0[2];
    const scy = sM[3] * s0[0] + sM[4] * s0[1] + sM[5] * s0[2];
    const scz = sM[6] * s0[0] + sM[7] * s0[1] + sM[8] * s0[2];
    let uf = normalizeUhpFrustum(uhpFrustum, geo);
    if (uf && !uhpPointInFrustum(uf, scx, scy, scz)) uf = null;
    const { cosA: uCos, sinA: uSin, xMin: uXMin, xMax: uXMax, maxDen: uMaxDen, sh: uSh, coreZ: uCoreZ, band: uBand = false } = uf || NO_FRUSTUM;
    seen.addXYZ(start.y, start.par, scx, scy, scz);
    for (let q = 0; q < out.length && out.length < max; q++) {
      const t = out[q], list = nb[t.y][t.par], a = t.M;
      const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7], a8 = a[8];
      for (let k = 0; k < list.length; k++) {
        const r = list[k];
        if (cross && barred(r.via, cross)) continue;
        let rc = r._rc;
        if (!rc) {
          const c0 = hex[r.y].centre, rm = r.M;
          rc = r._rc = [
            rm[0] * c0[0] + rm[1] * c0[1] + rm[2] * c0[2],
            rm[3] * c0[0] + rm[4] * c0[1] + rm[5] * c0[2],
            rm[6] * c0[0] + rm[7] * c0[1] + rm[8] * c0[2],
          ];
        }
        const cz = a6 * rc[0] + a7 * rc[1] + a8 * rc[2];
        if (cz > zmax) continue;
        const cx = a0 * rc[0] + a1 * rc[1] + a2 * rc[2];
        const cy = a3 * rc[0] + a4 * rc[1] + a5 * rc[2];
        if (uf && cz > uCoreZ) {
          const rx = uCos * cx - uSin * cy;
          const ry = uSin * cx + uCos * cy;
          const den = uBand ? cz : cz - ry;
          if ((uBand ? Math.abs(ry) : den) > uMaxDen || rx < uXMin * den - uSh || rx > uXMax * den + uSh) continue;
        }
        if (!seen.addXYZ(r.y, r.par, cx, cy, cz)) continue;
        out.push({ y: r.y, par: r.par, M: mul(a, r.M) });
      }
    }
  } finally {
    if (_twSeenPool.length < 4) _twSeenPool.push(seen);
  }
  return out;
}

function ensureGapData(H) {
  const m = H.verts.length;
  const vx = new Float64Array(m), vy = new Float64Array(m), vz = new Float64Array(m);
  const nx = new Float64Array(m), ny = new Float64Array(m), nz = new Float64Array(m);
  const sc = new Float64Array(m);
  for (let k = 0; k < m; k++) {
    const v = H.verts[k], v1 = H.verts[k + 1 < m ? k + 1 : 0], n = H.sides[k].n;
    vx[k] = v[0]; vy[k] = v[1]; vz[k] = v[2];
    nx[k] = n[0]; ny[k] = n[1]; nz[k] = n[2];
    sc[k] = -(v[0] * v1[0] + v[1] * v1[1] - v[2] * v1[2]);
  }
  H.sideCosh = sc;
  H.zs = new Float64Array(m + 1);
  H._vx = vx; H._vy = vy; H._vz = vz;
  H._nx = nx; H._ny = ny; H._nz = nz;
  H._m = m;
}

function coshGapRow(H, m6, m7, m8, zmax = Infinity, shmax = 0) {
  if (H.maxCoshR !== undefined && m8 > zmax * H.maxCoshR + shmax * H.maxSinhR) return Infinity;
  if (!H._vx) ensureGapData(H);
  const m = H._m, zs = H.zs, vx = H._vx, vy = H._vy, vz = H._vz;
  const nx = H._nx, ny = H._ny, nz = H._nz, sc = H.sideCosh;
  let inside = !H.flat, best = Infinity;
  for (let k = 0; k < m; k++) {
    const z = m6 * vx[k] + m7 * vy[k] + m8 * vz[k];
    zs[k] = z;
    if (z < best) best = z;
  }
  zs[m] = zs[0];
  for (let k = 0; k < m; k++) {
    // (s: sinh of how far the centre is beyond the side's line; then the foot of the perpendicular is sqrt(1 + s^2) high)
    const s = -(m6 * nx[k] + m7 * ny[k] + m8 * nz[k]);
    if (s > 1e-12) inside = false;
    const w = Math.sqrt(1 + s * s), lim = sc[k] * w * (1 + 1e-12);
    if (zs[k] <= lim && zs[k + 1] <= lim && w < best) best = w;
  }
  return inside ? 1 : best;
}

/** Fast boolean predicate equivalent to `coshGapRow(H, m6, m7, m8, zmax, shmax) <= zmax` (for `zmax >= 1`). */
function coshGapLe(H, m6, m7, m8, zmax, shmax) {
  if (H.maxCoshR !== undefined && m8 > zmax * H.maxCoshR + shmax * H.maxSinhR) return false;
  if (!H._vx) ensureGapData(H);
  const m = H._m, zs = H.zs, vx = H._vx, vy = H._vy, vz = H._vz;
  for (let k = 0; k < m; k++) {
    const z = m6 * vx[k] + m7 * vy[k] + m8 * vz[k];
    if (z <= zmax) return true;
    zs[k] = z;
  }
  zs[m] = zs[0];
  const nx = H._nx, ny = H._ny, nz = H._nz, sc = H.sideCosh;
  const shLim = shmax * (1 + 1e-12) + 1e-12;
  let inside = !H.flat;
  for (let k = 0; k < m; k++) {
    const s = -(m6 * nx[k] + m7 * ny[k] + m8 * nz[k]);
    if (s > 1e-12) inside = false;
    if (s <= shLim && s >= -shLim) {
      const w = Math.sqrt(1 + s * s);
      if (w <= zmax) {
        const lim = sc[k] * w * (1 + 1e-12);
        if (zs[k] <= lim && zs[k + 1] <= lim) return true;
      }
    }
  }
  return inside && 1 <= zmax;
}

/**
 * cosh of how far the tile of hexagon H carried by M is from the picture's centre (1 if the centre lies in it).
 * Exact, and cheap: a corner's distance is its height, and the foot of the perpendicular on a side lies on the side
 * if neither end of the side is farther from it than the side is long.
 */
export function coshGap(H, M, zmax = Infinity, shmax = 0) {
  return coshGapRow(H, M[6], M[7], M[8], zmax, shmax);
}

function fillZLim(hc, zmax, shmax, scale = 1, out = null) {
  const nY = hc.length, arr = out && out.length >= nY ? out : new Float64Array(nY);
  for (let y = 0; y < nY; y++) {
    const H = hc[y];
    arr[y] = H.maxCoshR !== undefined ? (zmax * H.maxCoshR + shmax * H.maxSinhR) * scale : Infinity;
  }
  return arr;
}

/** The heights a picture that moves lets in, from its front (rFront) round to its back, rSpan nearer, in 33 steps: made once for a cull and kept on it (zLut, their cosh; shLut, their sinh). */
export function cullByDirection(dirCull, rFront, rSpan) {
  if (!dirCull.zLut) {
    const zLut = new Float64Array(33), shLut = new Float64Array(33);
    for (let i = 0; i <= 32; i++) {
      const rr = rFront - (rSpan * i) / 32;
      zLut[i] = Math.cosh(rr);
      shLut[i] = Math.sinh(rr);
    }
    dirCull.zLut = zLut;
    dirCull.shLut = shLut;
  }
  return dirCull;
}

const _tnSeenPool = [];
let _zLimFrontBuf = new Float64Array(16);
export function tilesNear(geo, R, { from = null, max = 60000, dirCull = null, uhpFrustum = null } = {}) {
  if (geo.st.elementary) return elementaryTiles(geo, dirCull ? dirCull.rFront : R, max);
  const start = from || tileHere(geo) || rootTile(geo);
  const zFront = dirCull ? dirCull.zFront : Math.cosh(R), shFront = Math.sqrt(Math.max(0, zFront * zFront - 1));
  const seen = _tnSeenPool.pop() || new TileSet(512);
  seen.clear();
  const rFront = dirCull ? dirCull.rFront : R, rBack = dirCull ? dirCull.rBack : R, rSpan = rFront - rBack;
  const ux = dirCull ? dirCull.ux : 0, uy = dirCull ? dirCull.uy : 0, stats = dirCull ? dirCull.stats : null;
  let zLut = null, shLut = null;
  if (dirCull && rSpan > 1e-6) ({ zLut, shLut } = cullByDirection(dirCull, rFront, rSpan));
  const hc = geo.hc, nb = geo.nb, Ci = geo.Ci;
  _zLimFrontBuf = fillZLim(hc, zFront, shFront, 1 + 1e-9, _zLimFrontBuf);
  const zLimFront = _zLimFrontBuf;
  // (the walk carries every tile by the frame at its centre, geo.nb's Mc: see geometry)
  const firstMc = mul(start.M, geo.C[start.y]);
  let uf = normalizeUhpFrustum(uhpFrustum, geo);
  if (uf && !uhpPointInFrustum(uf, firstMc[2], firstMc[5], firstMc[8])) uf = null;
  const { cosA: uCos, sinA: uSin, xMin: uXMin, xMax: uXMax, maxDen: uMaxDen, sh: uSh, coreZ: uCoreZ, band: uBand = false } = uf || NO_FRUSTUM;
  const first = { y: start.y, par: start.par, M: start.M, Mc: firstMc }, out = [first];
  try {
    seen.addXYZ(first.y, first.par, firstMc[2], firstMc[5], firstMc[8]);
    for (let q = 0; q < out.length && out.length < max; q++) {
      const t = out[q], list = nb[t.y][t.par], a = t.Mc;
      const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7], a8 = a[8];
      for (let k = 0; k < list.length; k++) {
        const r = list[k], b = r.Mc, ry = r.y, H = hc[ry];
        const b2 = b[2], b5 = b[5], b8 = b[8];
        const cz = a6 * b2 + a7 * b5 + a8 * b8;
        let localZmax = zFront, shLoc = shFront, backFrac = 0;
        let cx = 0, cy = 0, haveXY = false;
        if (zLut && cz > 2.2) {
          cx = a0 * b2 + a1 * b5 + a2 * b8;
          cy = a3 * b2 + a4 * b5 + a5 * b8;
          haveXY = true;
          const r2 = cx * cx + cy * cy;
          if (r2 > 1e-18) {
            const dot = cx * ux + cy * uy;
            if (!(dot > 0 && dot * dot >= 0.04 * r2)) {
              const dir = dot / Math.sqrt(r2);
              backFrac = dir <= -1 ? 1 : (0.2 - dir) / 1.2;
              const li = (backFrac * 32 + 0.5) | 0;
              localZmax = zLut[li];
              shLoc = shLut[li];
            }
          }
        }
        if (backFrac === 0) {
          if (cz > zLimFront[ry]) continue;
        } else if (H.maxCoshR !== undefined) {
          const zLim = (localZmax * H.maxCoshR + shLoc * H.maxSinhR) * (1 + 1e-9);
          if (cz > zLim) {
            if (stats && cz <= zLimFront[ry]) stats.culledTrailing++;
            continue;
          }
        }
        if (uf && cz > uCoreZ) {
          if (!haveXY) {
            cx = a0 * b2 + a1 * b5 + a2 * b8;
            cy = a3 * b2 + a4 * b5 + a5 * b8;
            haveXY = true;
          }
          const rx = uCos * cx - uSin * cy;
          const ryU = uSin * cx + uCos * cy;
          const den = uBand ? cz : cz - ryU;
          if ((uBand ? Math.abs(ryU) : den) > uMaxDen || rx < uXMin * den - uSh || rx > uXMax * den + uSh) continue;
        }
        if (!haveXY) {
          cx = a0 * b2 + a1 * b5 + a2 * b8;
          cy = a3 * b2 + a4 * b5 + a5 * b8;
        }
        if (!seen.addXYZ(ry, r.par, cx, cy, cz, TileSet.slack(cz))) continue;
        const b0 = b[0], b1 = b[1], b3 = b[3], b4 = b[4], b6 = b[6], b7 = b[7];
        const m6 = a6 * b0 + a7 * b3 + a8 * b6;
        const m7 = a6 * b1 + a7 * b4 + a8 * b7;
        if (stats && backFrac > 0) {
          const gap = coshGapRow(H, m6, m7, cz, localZmax, shLoc);
          if (!(gap <= localZmax)) {
            if (gap <= zFront) stats.culledTrailing++;
            continue;
          }
        } else if (!coshGapLe(H, m6, m7, cz, localZmax, shLoc)) {
          continue;
        }
        const m0 = a0 * b0 + a1 * b3 + a2 * b6;
        const m1 = a0 * b1 + a1 * b4 + a2 * b7;
        const m3 = a3 * b0 + a4 * b3 + a5 * b6;
        const m4 = a3 * b1 + a4 * b4 + a5 * b7;
        const Mc = [m0, m1, cx, m3, m4, cy, m6, m7, cz];
        const ci = Ci[ry];
        const c0 = ci[0], c1 = ci[1], c2 = ci[2], c3 = ci[3], c4 = ci[4], c5 = ci[5], c6 = ci[6], c7 = ci[7], c8 = ci[8];
        const M = [
          m0 * c0 + m1 * c3 + cx * c6, m0 * c1 + m1 * c4 + cx * c7, m0 * c2 + m1 * c5 + cx * c8,
          m3 * c0 + m4 * c3 + cy * c6, m3 * c1 + m4 * c4 + cy * c7, m3 * c2 + m4 * c5 + cy * c8,
          m6 * c0 + m7 * c3 + cz * c6, m6 * c1 + m7 * c4 + cz * c7, m6 * c2 + m7 * c5 + cz * c8,
        ];
        out.push({ y: ry, par: r.par, M, Mc });
      }
    }
  } finally {
    if (_tnSeenPool.length < 4) _tnSeenPool.push(seen);
  }
  return out;
}

/**
 * Local tile walk around an arbitrary hyperboloid point `pt` (radius `R`, up to `max` tiles).
 * Read-only on `geo`: uses `toOrigin(pt)` so BFS distance checks and `TileSet` dedup operate
 * near the origin with full precision even near the UHP real axis. Returns `null` if `pt`
 * cannot be located or the walk hits `max` so callers can fall back to a full scene walk.
 */
export function tilesAroundPoint(geo, pt, R, max = 320) {
  if (!geo || !pt || geo.st.elementary) return null;
  const outFun = geo.open ? {} : null;
  const start = locate(geo, pt, null, 2000, null, 1e-9, false, null, outFun) || (outFun && outFun.funnel) || null;
  if (!start) return null;
  const T = toOrigin(pt), Ti = inv(T);
  const zR = Math.cosh(R), shR = Math.sinh(R);
  const hc = geo.hc, nb = geo.nb, Ci = geo.Ci;
  const zLim = fillZLim(hc, zR, shR, 1 + 1e-9);
  const firstTMc = mul(T, mul(start.M, geo.C[start.y]));
  const seen = _tnSeenPool.pop() || new TileSet(512);
  seen.clear();
  const out = [{ y: start.y, par: start.par, M: start.M, TMc: firstTMc }];
  try {
    seen.addXYZ(start.y, start.par, firstTMc[2], firstTMc[5], firstTMc[8]);
    for (let q = 0; q < out.length; q++) {
      const t = out[q], list = nb[t.y][t.par], a = t.TMc;
      const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7], a8 = a[8];
      for (let k = 0; k < list.length; k++) {
        const r = list[k], b = r.Mc, ry = r.y, H = hc[ry];
        const b2 = b[2], b5 = b[5], b8 = b[8];
        const cz = a6 * b2 + a7 * b5 + a8 * b8;
        if (cz > zLim[ry]) continue;
        const b0 = b[0], b1 = b[1], b3 = b[3], b4 = b[4], b6 = b[6], b7 = b[7];
        const m6 = a6 * b0 + a7 * b3 + a8 * b6;
        const m7 = a6 * b1 + a7 * b4 + a8 * b7;
        if (!coshGapLe(H, m6, m7, cz, zR, shR)) continue;
        const cx = a0 * b2 + a1 * b5 + a2 * b8;
        const cy = a3 * b2 + a4 * b5 + a5 * b8;
        if (!seen.addXYZ(ry, r.par, cx, cy, cz, TileSet.slack(cz))) continue;
        if (out.length >= max) return null;
        const m0 = a0 * b0 + a1 * b3 + a2 * b6;
        const m1 = a0 * b1 + a1 * b4 + a2 * b7;
        const m3 = a3 * b0 + a4 * b3 + a5 * b6;
        const m4 = a3 * b1 + a4 * b4 + a5 * b7;
        const TMc = [m0, m1, cx, m3, m4, cy, m6, m7, cz];
        const Mc = mul(Ti, TMc);
        out.push({ y: ry, par: r.par, M: mul(Mc, Ci[ry]), TMc });
      }
    }
  } finally {
    if (_tnSeenPool.length < 4) _tnSeenPool.push(seen);
  }
  return out;
}

const sameMat9 = (a, b) => !!(a && b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3] && a[4] === b[4] && a[5] === b[5] && a[6] === b[6] && a[7] === b[7] && a[8] === b[8]);
export const AHEAD_MARGIN = 0.3;

/**
 * Incremental directional-frontier tiler. Maintains active tiles + boundary frontier in an anchor frame,
 * re-anchoring when relView[8] > cosh(3.0) or topology changes, evicting trailing tiles with hysteresis R + 0.15,
 * and seeding BFS only from leading-hemisphere boundary tiles.
 */
export function createIncrementalTiler() {
  let activeSet = new TileSet(1024);
  let active = [];
  let ahead = null;             // (a set of tiles being made ahead of the next change of anchor: makeAhead)
  let spareSet = null;
  const queue = [];
  const evicted = [];
  const tilePool = [];
  let geoRef = null;
  let RRef = NaN;
  let lastViewR = NaN;
  let maxRef = 60000;
  let anchorCam = null;
  let anchorRel = null;
  let prevCam = null;
  let prevRelIn = null;
  let prevRoot = -1;
  let prevRootM = null;
  let prevEpoch = 0;
  let prevFrustum = null;
  let travelDist = 0;
  // (the number of the anchor the tiles are laid from: whoever keeps anything in its coordinates, as the scene keeps
  // its marks (pattern.js), asks this before using them, because the walk that moved the anchor may have been another's)
  let anchorNo = 0;
  let maxHexR = 0;
  const relView = new Float64Array(9);
  const stepMat = new Float64Array(9);
  const stepInv = new Float64Array(9);
  const _inv = new Float64Array(9);
  const _rel2 = new Float64Array(9);

  function copy9(dst, src) {
    dst[0] = src[0]; dst[1] = src[1]; dst[2] = src[2];
    dst[3] = src[3]; dst[4] = src[4]; dst[5] = src[5];
    dst[6] = src[6]; dst[7] = src[7]; dst[8] = src[8];
  }

  function acquireTile(y, par, needM) {
    const t = tilePool.pop();
    if (t) {
      t.y = y;
      t.par = par;
      if (needM && !t.M) t.M = [0, 0, 0, 0, 0, 0, 0, 0, 0];
      t.inView = true;
      t.isBoundary = false;
      t.bMask = 0;
      // The two scene caches mark independent walks on the same pooled tile.
      t._featEpoch = 0;
      t._lineEpoch = 0;
      t.feats = null;
      return t;
    }
    return {
      y, par,
      Ma: [0, 0, 0, 0, 0, 0, 0, 0, 0],
      Mca: [0, 0, 0, 0, 0, 0, 0, 0, 0],
      Mc: [0, 0, 0, 0, 0, 0, 0, 0, 0],
      M: needM ? [0, 0, 0, 0, 0, 0, 0, 0, 0] : null,
      cx: 0, cy: 0, cz: 0,
      inView: true, isBoundary: false, bMask: 0, _featEpoch: 0, _lineEpoch: 0, feats: null,
    };
  }

  function releaseTile(t) {
    t.feats = null;
    if (tilePool.length < 20000) tilePool.push(t);
  }

  function releaseActive() {
    for (let i = 0; i < active.length; i++) releaseTile(active[i]);
    active.length = 0;
  }

  function reset() {
    activeSet.clear();
    releaseActive();
    queue.length = 0;
    evicted.length = 0;
    geoRef = null;
    RRef = NaN;
    lastViewR = NaN;
    anchorCam = null;
    anchorRel = null;
    prevCam = null;
    prevRelIn = null;
    prevRoot = -1;
    prevRootM = null;
    prevEpoch = 0;
    prevFrustum = null;
    travelDist = 0;
    dropAhead();
  }

  function expandAheadFrustum(uf) {
    if (!uf) return null;
    const chA = Math.cosh(AHEAD_MARGIN), shA = Math.sinh(AHEAD_MARGIN);
    const scale = Math.exp(AHEAD_MARGIN);
    const coreZ = uf.coreZ > 0 ? Math.cosh(Math.acosh(Math.max(1, uf.coreZ)) + AHEAD_MARGIN) : 0;
    if (uf.band) return bandWindow(uf.xHalf + AHEAD_MARGIN, uf.slack, uf.maxDen * scale, coreZ);
    return {
      cosA: uf.cosA,
      sinA: uf.sinA,
      xMin: Number.isFinite(uf.xMin) ? Math.min(uf.xMin * scale - 0.4, uf.xMin - 0.6) : -Infinity,
      xMax: Number.isFinite(uf.xMax) ? Math.max(uf.xMax * scale + 0.4, uf.xMax + 0.6) : Infinity,
      maxDen: uf.maxDen * scale,
      sh: uf.sh * chA + shA * Math.sqrt(1 + uf.sh * uf.sh),
      coreZ,
    };
  }

  function fullRebuild(geo, R, max, relViewIn, needM, why = '', uf = null) {
    dropAhead();
    activeSet.clear();
    releaseActive();
    queue.length = 0;
    evicted.length = 0;
    maxHexR = geoMaxHexR(geo);
    const start = tileHere(geo) || rootTile(geo);
    walk(geo, start, R, max, needM, activeSet, active, uf);
    if (!geo.cam) geo.cam = I3.slice();
    anchorNo++;
    anchorCam = geo.cam.slice();
    prevCam = anchorCam.slice();
    anchorRel = relViewIn ? relViewIn.slice() : I3.slice();
    prevRelIn = relViewIn ? relViewIn.slice() : null;
    prevRoot = geo.st.root;
    prevRootM = geo.st.view.slice();
    prevEpoch = geo.camEpoch || 0;
    prevFrustum = uf ? { ...uf } : null;
    travelDist = 0;
    geoRef = geo;
    RRef = R;
    lastViewR = R;
    maxRef = max;
    relView.set(I3);
    const out = [];
    for (let i = 0; i < active.length; i++) if (active[i].inView) out.push(active[i]);
    return { tiles: out, rebuilt: true, why, reused: 0, added: out.length, evicted: 0, relView: I3 };      // (why: what made a walk inside the frame necessary, for whoever asks what a slow frame was doing)
  }

  function initBfs(job, geo, walkR, startY, startPar, startM, uf) {
    job.zmax = Math.cosh(walkR);
    job.shmax = Math.sinh(walkR);
    job.zLimByY = fillZLim(geo.hc, job.zmax, job.shmax, 1);
    const first = acquireTile(startY, startPar, job.needM);
    mulInto(first.Mca, startM, geo.C[startY]);
    copy9(first.Ma, startM);
    copy9(first.Mc, first.Mca);
    if (job.needM) copy9(first.M, first.Ma);
    const fx = first.Mc[2], fy = first.Mc[5], fz = first.Mc[8];
    first.cx = fx; first.cy = fy; first.cz = fz;
    let useUf = uf;
    if (useUf && !uhpPointInFrustum(useUf, fx, fy, fz)) useUf = null;
    job.useUf = useUf;
    const uCoreZ = useUf ? useUf.coreZ : 0;
    job.uCoreNearZ = uCoreZ > 0 ? Math.cosh(Math.acosh(Math.max(1, uCoreZ)) + 2 * geoMaxHexR(geo) + 0.15) : 0;
    first.inView = coshGapLe(geo.hc[startY], first.Mc[6], first.Mc[7], fz, job.zmax, job.shmax);
    job.set.addIdxXYZ(first.y, first.par, fx, fy, fz, TileSet.slack(fz), 0);
    job.list.push(first);
    job.q = 0;
  }

  function advanceBfs(job, sliced, deadline) {
    const { geo, list: into, set, max, needM, zmax, shmax, zLimByY, useUf, uCoreNearZ } = job;
    const hc = geo.hc, nb = geo.nb, Ci = geo.Ci;
    const { cosA: uCos, sinA: uSin, xMin: uXMin, xMax: uXMax, maxDen: uMaxDen, sh: uSh, coreZ: uCoreZ, band: uBand = false } = useUf || NO_FRUSTUM;
    let q = job.q, processed = 0;
    for (; q < into.length && into.length < max; q++) {
      const t = into[q], list = nb[t.y][t.par], a = t.Mca;
      const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7], a8 = a[8];
      let bMask = 0;
      for (let k = 0; k < list.length; k++) {
        const r = list[k], b = r.Mc, ry = r.y;
        const b2 = b[2], b5 = b[5], b8 = b[8];
        const cz = a6 * b2 + a7 * b5 + a8 * b8;
        if (cz > zLimByY[ry]) { bMask |= 1; continue; }
        let cx = 0, cy = 0, haveXY = false;
        if (useUf && cz > uCoreZ) {
          cx = a0 * b2 + a1 * b5 + a2 * b8;
          cy = a3 * b2 + a4 * b5 + a5 * b8;
          haveXY = true;
          const rx = uCos * cx - uSin * cy;
          const ryU = uSin * cx + uCos * cy;
          const den = uBand ? cz : cz - ryU;
          const coreBit = cz <= uCoreNearZ ? 1 : 0;
          if ((uBand ? Math.abs(ryU) : den) > uMaxDen) { bMask |= 2 | coreBit; continue; }
          if (rx < uXMin * den - uSh) { bMask |= 4 | coreBit; continue; }
          if (rx > uXMax * den + uSh) { bMask |= 8 | coreBit; continue; }
        }
        const b0 = b[0], b1 = b[1], b3 = b[3], b4 = b[4], b6 = b[6], b7 = b[7];
        const m6 = a6 * b0 + a7 * b3 + a8 * b6;
        const m7 = a6 * b1 + a7 * b4 + a8 * b7;
        if (!coshGapLe(hc[ry], m6, m7, cz, zmax, shmax)) { bMask |= 1; continue; }
        if (!haveXY) {
          cx = a0 * b2 + a1 * b5 + a2 * b8;
          cy = a3 * b2 + a4 * b5 + a5 * b8;
        }
        const idx = into.length;
        if (!set.addIdxXYZ(ry, r.par, cx, cy, cz, TileSet.slack(cz), idx)) continue;
        const m0 = a0 * b0 + a1 * b3 + a2 * b6;
        const m1 = a0 * b1 + a1 * b4 + a2 * b7;
        const m3 = a3 * b0 + a4 * b3 + a5 * b6;
        const m4 = a3 * b1 + a4 * b4 + a5 * b7;
        const nt = acquireTile(ry, r.par, needM);
        const dMca = nt.Mca, dMc = nt.Mc, dMa = nt.Ma;
        dMca[0] = m0; dMca[1] = m1; dMca[2] = cx; dMca[3] = m3; dMca[4] = m4; dMca[5] = cy; dMca[6] = m6; dMca[7] = m7; dMca[8] = cz;
        dMc[0] = m0; dMc[1] = m1; dMc[2] = cx; dMc[3] = m3; dMc[4] = m4; dMc[5] = cy; dMc[6] = m6; dMc[7] = m7; dMc[8] = cz;
        const ci = Ci[ry];
        const c0 = ci[0], c1 = ci[1], c2 = ci[2], c3 = ci[3], c4 = ci[4], c5 = ci[5], c6 = ci[6], c7 = ci[7], c8 = ci[8];
        dMa[0] = m0 * c0 + m1 * c3 + cx * c6; dMa[1] = m0 * c1 + m1 * c4 + cx * c7; dMa[2] = m0 * c2 + m1 * c5 + cx * c8;
        dMa[3] = m3 * c0 + m4 * c3 + cy * c6; dMa[4] = m3 * c1 + m4 * c4 + cy * c7; dMa[5] = m3 * c2 + m4 * c5 + cy * c8;
        dMa[6] = m6 * c0 + m7 * c3 + cz * c6; dMa[7] = m6 * c1 + m7 * c4 + cz * c7; dMa[8] = m6 * c2 + m7 * c5 + cz * c8;
        if (needM) copy9(nt.M, dMa);
        nt.cx = cx; nt.cy = cy; nt.cz = cz;
        into.push(nt);
        if (into.length >= max) break;
      }
      if (bMask) { t.isBoundary = true; t.bMask = bMask; }
      if (sliced && (++processed & 63) === 0 && performance.now() >= deadline) {
        job.q = q + 1;
        return false;
      }
    }
    job.q = q;
    for (let u = q; u < into.length; u++) { into[u].isBoundary = true; into[u].bMask = 15; }
    return true;
  }

  function walk(geo, start, R, max, needM, set, into, uf = null) {
    const job = { geo, max, needM, set, list: into, q: 0, zmax: 0, shmax: 0, zLimByY: null, useUf: null, uCoreNearZ: 0 };
    initBfs(job, geo, R, start.y, start.par, start.M, uf);
    advanceBfs(job, false, Infinity);
  }

  const Z_AHEAD_FITS = Math.cosh(AHEAD_MARGIN - 0.02), Z_AHEAD_AT = Math.cosh(1.45), TRAVEL_AHEAD_AT = 3.0;

  function dropAhead() {
    const job = ahead;
    ahead = null;
    if (!job || !job.list) return;
    for (let i = 0; i < job.list.length; i++) releaseTile(job.list[i]);
    job.list = null;
    if (!spareSet && job.set) spareSet = job.set;
  }

  function makeAhead(geo, R, max, needM, cam, defer, warm, uf = null) {
    if (ahead) dropAhead();
    const start = tileHere(geo) || rootTile(geo);
    const sm = start.M, aheadUf = expandAheadFrustum(uf);
    const job = ahead = {
      geo, R, max, needM, y: start.y, par: start.par,
      M: [sm[0], sm[1], sm[2], sm[3], sm[4], sm[5], sm[6], sm[7], sm[8]],
      cam: cam.slice(), uf: uf ? { ...uf } : null, aheadUf, set: null, list: null, done: false,
      stage: 0, q: 0, warmIdx: 0, zmax: 0, shmax: 0, zLimByY: null, useUf: null, uCoreNearZ: 0,
    };
    const stepAhead = (remainingMs) => {
      if (ahead !== job) return false;
      const sliced = Number.isFinite(remainingMs) && remainingMs > 0 && typeof performance !== 'undefined';
      const deadline = sliced ? performance.now() + Math.min(3.0, remainingMs) : Infinity;

      if (job.stage === 0) {
        job.set = spareSet || new TileSet(1024);
        spareSet = null;
        job.set.clear();
        job.list = [];
        initBfs(job, geo, R + AHEAD_MARGIN, job.y, job.par, job.M, aheadUf);
        job.stage = 1;
      }

      if (job.stage === 1) {
        if (!advanceBfs(job, sliced, deadline)) return true;
        job.stage = 2;
        if (sliced && warm && performance.now() >= deadline) return true;
      }

      if (job.stage === 2) {
        if (warm) {
          const into = job.list;
          let wi = job.warmIdx, wCount = 0;
          for (; wi < into.length; wi++) {
            warm(geo, into[wi]);
            if (sliced && (++wCount & 31) === 0 && performance.now() >= deadline) {
              job.warmIdx = wi + 1;
              return true;
            }
          }
          job.warmIdx = wi;
        }
        job.stage = 3;
        job.done = true;
      }
      return false;
    };
    defer(stepAhead);
    return job;
  }

  /** The set made ahead becomes the set: its anchor is where the view stood when it was asked for, `rel` the way from there to here. */
  function takeAhead(rel) {
    const job = ahead;
    ahead = null;
    releaseActive();
    spareSet = activeSet;
    activeSet = job.set;
    active = job.list;
    anchorNo++;
    anchorCam = job.cam;
    RRef = job.R;
    relView.set(rel);
    travelDist = Math.acosh(Math.max(1, rel[8]));
  }

  /**
   * The page's own view as the tiles count it (geo.cam), moved on by what the page's motion (st.view) has moved by since
   * the last step where nobody moved it: the camera. Or the reason why the tiles cannot follow the view, in words.
   */
  function cameraNow(geo) {
    if (!geo.cam) return 'no view to go by';
    const ep = geo.camEpoch || 0;
    if (ep !== prevEpoch) {
      if (ep !== prevEpoch + 1 || !geo.camPrev) return 'the view was set anew';
      const invP = inv(geo.camPrev);
      anchorCam = tidy(mul(anchorCam, invP));
      prevCam = tidy(mul(prevCam, invP));
      if (ahead) ahead.cam = tidy(mul(ahead.cam, invP));
      prevEpoch = ep;
    }
    if (geo._expectedRoot === geo.st.root && sameMat9(geo._expectedView, geo.st.view)) return geo.cam;
    if (geo.st.root !== prevRoot || !prevRootM) return 'the view was set anew';
    mulInto(stepMat, geo.st.view, invInto(_inv, prevRootM));
    if (!(stepMat[8] <= Math.cosh(1.2) && det(stepMat) > 0)) return 'the view jumped';
    const cam = tidy(mul(stepMat, prevCam));
    geo.cam = cam.slice();
    geo._expectedView = geo.st.view.slice();
    geo._expectedRoot = geo.st.root;
    return cam;
  }

  /** The view the tiles stand at now, for the next step to go from. */
  function noteView(geo, R, relViewIn, curCam) {
    lastViewR = R;
    if (relViewIn) prevRelIn = relViewIn.slice();
    else prevCam = curCam.slice();
    prevRoot = geo.st.root;
    prevRootM = geo.st.view.slice();
  }

  /** The tiles in view where nothing moved: those of the step before, asked again if the reach is another. */
  function tilesStill(geo, R, rViewChanged) {
    const out = [];
    if (rViewChanged) {
      const zView = Math.cosh(R), shView = Math.sinh(R), hc = geo.hc;
      for (let i = 0; i < active.length; i++) {
        const t = active[i], mc = t.Mc;
        const ok = coshGapLe(hc[t.y], mc[6], mc[7], mc[8], zView, shView);
        t.inView = ok;
        if (ok) out.push(t);
      }
    } else {
      for (let i = 0; i < active.length; i++) if (active[i].inView) out.push(active[i]);
    }
    return out;
  }

  // Pure SO(2) rotation about the hyperbolic origin on Disc/Klein: every tile's hyperbolic distance to the
  // origin is strictly invariant, so rotate Mc (and M) rows 0..1 in-place without coshGapRow, eviction, or BFS.
  function tilesTurned(geo, R, rViewChanged, needM) {
    const cRaw = 0.5 * (stepMat[0] + stepMat[4]);
    const sRaw = 0.5 * (stepMat[3] - stepMat[1]);
    const invL = 1 / Math.hypot(cRaw, sRaw);
    const rc = cRaw * invL, rs = sRaw * invL;
    const hc = geo.hc, Ci = geo.Ci;
    const zView = rViewChanged ? Math.cosh(R) : 0;
    const shView = rViewChanged ? Math.sinh(R) : 0;
    const out = [];
    for (let i = 0; i < active.length; i++) {
      const t = active[i], mc = t.Mc;
      const m0 = mc[0], m1 = mc[1], m2 = mc[2], m3 = mc[3], m4 = mc[4], m5 = mc[5];
      mc[0] = rc * m0 - rs * m3; mc[1] = rc * m1 - rs * m4; mc[2] = rc * m2 - rs * m5;
      mc[3] = rs * m0 + rc * m3; mc[4] = rs * m1 + rc * m4; mc[5] = rs * m2 + rc * m5;
      t.cx = mc[2]; t.cy = mc[5];
      if (needM) {
        if (!t.M) {
          t.M = [0, 0, 0, 0, 0, 0, 0, 0, 0];
          mulInto(t.M, mc, Ci[t.y]);
        } else {
          const tm = t.M;
          const u0 = tm[0], u1 = tm[1], u2 = tm[2], u3 = tm[3], u4 = tm[4], u5 = tm[5];
          tm[0] = rc * u0 - rs * u3; tm[1] = rc * u1 - rs * u4; tm[2] = rc * u2 - rs * u5;
          tm[3] = rs * u0 + rc * u3; tm[4] = rs * u1 + rc * u4; tm[5] = rs * u2 + rc * u5;
        }
      }
      if (rViewChanged) t.inView = coshGapLe(hc[t.y], mc[6], mc[7], mc[8], zView, shView);
      if (t.inView) out.push(t);
    }
    return out;
  }

  // Hysteresis for zoom-in/out: keep covered radius RRef pinned across modest zoom-in (up to 0.85) so
  // zooming in and back out reuses active tiles with 0 rebuilds; when R grows past RRef by <= 1.5,
  // expand incrementally from existing boundary tiles (with +0.25 headroom) instead of fullRebuild.
  const R_SHRINK_HYST = 0.85;
  const R_GROW_MAX = 1.5;
  const R_GROW_PAD = 0.25;

  function update(geo, R, relViewIn = null, dirVecIn = null, { max = 60000, needM = true, defer = null, warm = null, uhpFrustum = null } = {}) {
    if (geo.st.elementary) {
      const tiles = elementaryTiles(geo, R, max);
      return { tiles, rebuilt: true, reused: 0, added: tiles.length, evicted: 0, relView: I3 };
    }
    const uf = normalizeUhpFrustum(uhpFrustum, geo);
    const sameGeo = geoRef === geo && maxRef === max && active.length > 0;
    const fNeedRebuild = prevFrustum && !uf
      ? true
      : (prevFrustum && uf && !uhpFrustumCovers(prevFrustum, uf));
    const fShrank = !fNeedRebuild && (
      (!prevFrustum && !!uf)
      || (prevFrustum && uf && !uhpFrustumEqual(prevFrustum, uf))
    );
    const rShrinkDrop = sameGeo && R < RRef - R_SHRINK_HYST;
    let rGrew = sameGeo && !fNeedRebuild && R > RRef + 1e-12 && (R - RRef) <= R_GROW_MAX && active.length < max;
    const rViewChanged = !(Math.abs(R - lastViewR) <= 1e-12);
    if (!sameGeo || fNeedRebuild || (R > RRef + 1e-12 && !rGrew)) {
      const why = geoRef !== geo ? (geoRef ? 'the shape changed' : 'the first walk')
        : R > RRef + 1e-12 ? 'the reach changed'
        : fNeedRebuild ? 'the frustum changed'
        : 'the tiles were let go';
      return fullRebuild(geo, R, max, relViewIn, needM, why, uf);
    }
    if (rShrinkDrop) {
      RRef = R;
      if (ahead && ahead.R < R - 1e-6) dropAhead();
    } else if (rGrew) {
      RRef = R <= 7.4 ? Math.min(7.4, R + R_GROW_PAD) : R;
      if (ahead && ahead.R < R - 1e-6) dropAhead();
    }
    if (fShrank) {
      prevFrustum = uf ? { ...uf } : null;
      if (ahead && !uhpFrustumCovers(ahead.aheadUf, uf)) dropAhead();
    }

    let curCam = null;
    if (relViewIn) {
      if (!prevRelIn) return fullRebuild(geo, R, max, relViewIn, needM, 'no view to go by', uf);
      mulInto(relView, relViewIn, invInto(_inv, anchorRel));
      mulInto(stepMat, relViewIn, invInto(_inv, prevRelIn));
    } else {
      curCam = cameraNow(geo);
      if (typeof curCam === 'string') return fullRebuild(geo, R, max, null, needM, curCam, uf);
      mulInto(relView, curCam, invInto(_inv, anchorCam));
      mulInto(stepMat, curCam, invInto(_inv, prevCam));
    }

    invInto(stepInv, stepMat);
    const stepDist = Math.acosh(Math.max(1, stepInv[8]));
    if (!(stepDist <= 1.2) || det(stepMat) <= 0) {
      return fullRebuild(geo, R, max, relViewIn, needM, 'the view jumped', uf);
    }

    const stepTrans = Math.hypot(stepMat[2], stepMat[5]);
    const stepRot = Math.abs(stepMat[0] - 1) + Math.abs(stepMat[1]);
    const sameReach = !rShrinkDrop && !rGrew && !fShrank;
    const still = sameReach && stepTrans < 1e-11 && stepRot < 1e-11 && (!rViewChanged || !uf);
    if (still || (sameReach && stepTrans < 1e-9 && !uf && relView[8] <= Math.cosh(3.0))) {
      const out = still ? tilesStill(geo, R, rViewChanged) : tilesTurned(geo, R, rViewChanged, needM);
      noteView(geo, R, relViewIn, curCam);
      return { tiles: out, rebuilt: false, reused: out.length, added: 0, evicted: 0, relView };
    }

    travelDist += stepDist;
    // A set made ahead (makeAhead) is taken as soon as it is there: the further the view goes on, the more of its margin is used up.
    let swapped = false;
    if (ahead && ahead.done) {
      if (curCam && ahead.geo === geo && ahead.R >= R - 1e-6 && ahead.max === max && ahead.needM === needM && ((!ahead.aheadUf && !uf) || (ahead.aheadUf && uf && uhpFrustumCovers(ahead.aheadUf, uf)))) {
        mulInto(_rel2, curCam, invInto(_inv, ahead.cam));
        if (_rel2[8] <= Z_AHEAD_FITS) { takeAhead(_rel2); swapped = true; rGrew = false; }
      }
      if (!swapped) dropAhead();
    }
    // Re-anchor cleanly via fullRebuild when relView drifts beyond cosh(3.0) or cumulative path exceeds 5.0 units
    if (relView[8] > Math.cosh(3.0) || travelDist > 5.0) {
      return fullRebuild(geo, R, max, relViewIn, needM, 'the view had gone 3 from where the tiles were walked, with no set made ahead', uf);
    }

    const rCov = RRef;
    const zCov = Math.cosh(rCov), shCov = Math.sinh(rCov);
    const zView = Math.cosh(R), shView = Math.sinh(R);
    const rEvict = rCov + 0.15, zEvict = Math.cosh(rEvict), shEvict = Math.sinh(rEvict);
    const maxCenterGap = geo.open || cusped(geo.st) ? Math.cosh(2.2) : 1 + 1e-5;
    const shCenter = Math.sqrt(Math.max(0, maxCenterGap * maxCenterGap - 1));
    const rv0 = relView[0], rv1 = relView[1], rv2 = relView[2];
    const rv3 = relView[3], rv4 = relView[4], rv5 = relView[5];
    const rv6 = relView[6], rv7 = relView[7], rv8 = relView[8];
    const hc = geo.hc, nb = geo.nb, Ci = geo.Ci;
    const zEvictLim = fillZLim(hc, zEvict, shEvict, 1);
    const zCenterLim = fillZLim(hc, maxCenterGap, shCenter, 1);
    const { cosA: uCos, sinA: uSin, xMin: uXMin, xMax: uXMax, maxDen: uMaxDen, sh: uSh, coreZ: uCoreZ, band: uBand = false } = uf || NO_FRUSTUM;
    const evBand = uBand ? bandWindow(uf.xHalf + 0.15, uf.slack + 0.1, uf.maxDen, 0) : null;
    const evCoreZ = uCoreZ > 0 ? Math.cosh(Math.acosh(Math.max(1, uCoreZ)) + 0.15) : 0;
    const uCoreNearZ = uCoreZ > 0 ? Math.cosh(Math.acosh(Math.max(1, uCoreZ)) + 2 * maxHexR + 0.15) : 0;
    const evXMin = evBand ? evBand.xMin : uf ? (Number.isFinite(uXMin) ? uXMin - 0.12 : -Infinity) : -Infinity;
    const evXMax = evBand ? evBand.xMax : uf ? (Number.isFinite(uXMax) ? uXMax + 0.12 : Infinity) : Infinity;
    const evMaxDen = uf ? uMaxDen * 1.161834242728283 : Infinity;
    const evSh = evBand ? evBand.sh : uf ? uSh * 1.161834242728283 + 0.15 : 0;

    evicted.length = 0;
    let write = 0, reusedCount = 0, minGap = Infinity;
    for (let i = 0; i < active.length; i++) {
      const t = active[i], a = t.Mca, ty = t.y, H = hc[ty];
      const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7], a8 = a[8];
      const m8 = rv6 * a2 + rv7 * a5 + rv8 * a8;
      if (m8 > zEvictLim[ty]) {
        activeSet.deleteAt(ty, t.par, a2, a5, a8, i);
        evicted.push(t);
        continue;
      }
      const mc2 = rv0 * a2 + rv1 * a5 + rv2 * a8;
      const mc5 = rv3 * a2 + rv4 * a5 + rv5 * a8;
      let inFrustum = true;
      if (uf) {
        if (m8 <= uCoreZ) {
          inFrustum = true;
        } else {
          const rx = uCos * mc2 - uSin * mc5;
          const ryU = uSin * mc2 + uCos * mc5;
          const den = uBand ? m8 : m8 - ryU, far = uBand ? Math.abs(ryU) : den;
          if (m8 > evCoreZ && (far > evMaxDen || rx < evXMin * den - evSh || rx > evXMax * den + evSh)) {
            activeSet.deleteAt(ty, t.par, a2, a5, a8, i);
            evicted.push(t);
            continue;
          }
          inFrustum = far <= uMaxDen && rx >= uXMin * den - uSh && rx <= uXMax * den + uSh;
        }
      }
      const m6 = rv6 * a0 + rv7 * a3 + rv8 * a6;
      const m7 = rv6 * a1 + rv7 * a4 + rv8 * a7;
      let inRad;
      if (!H.flat && m8 <= zView && m8 > zCenterLim[ty]) {
        inRad = true;
      } else {
        const g = coshGapRow(H, m6, m7, m8, zEvict, shEvict);
        if (g > zEvict) {
          activeSet.deleteAt(ty, t.par, a2, a5, a8, i);
          evicted.push(t);
          continue;
        }
        if (g < minGap) minGap = g;
        inRad = g <= zView;
      }
      const mc = t.Mc;
      mc[0] = rv0 * a0 + rv1 * a3 + rv2 * a6;
      mc[1] = rv0 * a1 + rv1 * a4 + rv2 * a7;
      mc[2] = mc2;
      mc[3] = rv3 * a0 + rv4 * a3 + rv5 * a6;
      mc[4] = rv3 * a1 + rv4 * a4 + rv5 * a7;
      mc[5] = mc5;
      mc[6] = m6; mc[7] = m7; mc[8] = m8;
      t.inView = inRad && inFrustum;
      if (t.inView) reusedCount++;
      if (needM) {
        if (!t.M) t.M = [0, 0, 0, 0, 0, 0, 0, 0, 0];
        mulInto(t.M, mc, Ci[ty]);
      }
      if (write !== i) {
        activeSet.updateIdx(ty, t.par, a2, a5, a8, i, write);
        active[write] = t;
      }
      write++;
    }
    active.length = write;

    if (active.length === 0 || !(minGap <= maxCenterGap)) {
      return fullRebuild(geo, R, max, relViewIn, needM, 'the middle of the view had no tile', uf);
    }

    // Mark surviving neighbors of evicted tiles as boundary seeds
    for (let eIdx = 0; eIdx < evicted.length; eIdx++) {
      const e = evicted[eIdx], list = nb[e.y][e.par], a = e.Mca;
      const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7], a8 = a[8];
      for (let k = 0; k < list.length; k++) {
        const r = list[k], b = r.Mc;
        const b2 = b[2], b5 = b[5], b8 = b[8];
        const cz = a6 * b2 + a7 * b5 + a8 * b8;
        const cx = a0 * b2 + a1 * b5 + a2 * b8;
        const cy = a3 * b2 + a4 * b5 + a5 * b8;
        const nIdx = activeSet.findIdxXYZ(r.y, r.par, cx, cy, cz, TileSet.slack(cz));
        if (nIdx >= 0) {
          active[nIdx].isBoundary = true;
          active[nIdx].bMask |= 15;
        }
      }
      releaseTile(e);
    }
    const evictedCount = evicted.length;
    evicted.length = 0;

    // Seed directional frontier BFS from leading-hemisphere / entering-frustum boundary tiles (+ safety band)
    const qx = dirVecIn ? dirVecIn[0] : stepInv[2];
    const qy = dirVecIn ? dirVecIn[1] : stepInv[5];
    const qLen = Math.hypot(qx, qy);
    const ux = qLen > 1e-12 ? qx / qLen : 0;
    const uy = qLen > 1e-12 ? qy / qLen : 0;
    const cosSafety = -Math.min(1.0, 0.25 + (2 * maxHexR) / Math.max(1, shCov));
    const zInner = Math.cosh(Math.max(1.5, rCov - 2 * maxHexR));

    queue.length = 0;
    const existingCount = active.length;
    if (rGrew) {
      // Radial reach grew: seed every boundary tile (all 360 degrees) so BFS expands only the new outer annulus.
      for (let i = 0; i < existingCount; i++) {
        if (active[i].isBoundary) queue.push(active[i]);
      }
    } else if (uf && !uBand && !swapped && !rShrinkDrop && !fShrank && (stepDist > 1e-11 || stepRot > 1e-11)) {
      const si0 = stepInv[0], si1 = stepInv[1], si2 = stepInv[2];
      const si3 = stepInv[3], si4 = stepInv[4], si5 = stepInv[5];
      const si6 = stepInv[6], si7 = stepInv[7], si8 = stepInv[8];
      const qn0 = stepMat[0] * uSin + stepMat[1] * uCos + stepMat[2];
      const qn1 = stepMat[3] * uSin + stepMat[4] * uCos + stepMat[5];
      const qn2 = stepMat[6] * uSin + stepMat[7] * uCos + stepMat[8];
      const isBorel = Math.abs(qn2 - (uSin * qn0 + uCos * qn1)) < 1e-7 * Math.max(1, Math.abs(qn2));
      const denSlack = isBorel ? 0 : Math.max(1e-6, stepDist * 2.5 * maxHexR);
      const uSlack = isBorel ? 1e-9 : Math.max(1e-6, stepDist * 2.5 * maxHexR);
      for (let i = 0; i < existingCount; i++) {
        const t = active[i];
        if (!t.isBoundary) continue;
        const bm = t.bMask || 15;
        const tcx = t.Mc[2], tcy = t.Mc[5], tcz = t.Mc[8];
        const pz = si6 * tcx + si7 * tcy + si8 * tcz;
        if ((bm & 1) && (tcz < zInner || tcz <= pz + 1e-9 || (qLen > 1e-12 && (ux * tcx + uy * tcy) >= cosSafety * Math.hypot(tcx, tcy)))) {
          queue.push(t);
          continue;
        }
        if (bm & 14) {
          const px = si0 * tcx + si1 * tcy + si2 * tcz;
          const py = si3 * tcx + si4 * tcy + si5 * tcz;
          const rx = uCos * tcx - uSin * tcy;
          const ryU = uSin * tcx + uCos * tcy;
          const den = tcz - ryU;
          const prx = uCos * px - uSin * py;
          const pryU = uSin * px + uCos * py;
          const pden = pz - pryU;
          if ((bm & 2) && (isBorel ? den < pden - 1e-9 : den <= pden * (1 + denSlack))) {
            queue.push(t);
            continue;
          }
          if ((bm & 4) && (rx - uXMin * den >= prx - uXMin * pden - uSlack * den || rx * pden >= prx * den - uSlack * den * pden)) {
            queue.push(t);
            continue;
          }
          if ((bm & 8) && (uXMax * den - rx >= uXMax * pden - prx - uSlack * den || rx * pden <= prx * den + uSlack * den * pden)) {
            queue.push(t);
            continue;
          }
        }
      }
    } else {
      for (let i = 0; i < existingCount; i++) {
        const t = active[i];
        if (!t.isBoundary) continue;
        if (!uf && qLen > 1e-12 && t.cz >= zInner) {
          const cLen = Math.hypot(t.cx, t.cy);
          if (cLen > 1e-12 && (ux * t.cx + uy * t.cy) / cLen < cosSafety) continue;
        }
        queue.push(t);
      }
    }

    let addedCount = 0;
    let qHead = 0;
    for (; qHead < queue.length && active.length < max; qHead++) {
      const t = queue[qHead], list = nb[t.y][t.par], a = t.Mca;
      const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7], a8 = a[8];
      let bMask = 0;
      for (let k = 0; k < list.length; k++) {
        const r = list[k], b = r.Mc, ry = r.y;
        const b2 = b[2], b5 = b[5], b8 = b[8];
        const acz = a6 * b2 + a7 * b5 + a8 * b8;
        const acx = a0 * b2 + a1 * b5 + a2 * b8;
        const acy = a3 * b2 + a4 * b5 + a5 * b8;
        const slack = TileSet.slack(acz);
        if (activeSet.hasXYZ(ry, r.par, acx, acy, acz, slack)) continue;
        const cm8 = rv6 * acx + rv7 * acy + rv8 * acz;
        let cm2 = 0, cm5 = 0, haveCmXY = false;
        if (uf && cm8 > uCoreZ) {
          cm2 = rv0 * acx + rv1 * acy + rv2 * acz;
          cm5 = rv3 * acx + rv4 * acy + rv5 * acz;
          haveCmXY = true;
          const rx = uCos * cm2 - uSin * cm5;
          const ryU = uSin * cm2 + uCos * cm5;
          const den = uBand ? cm8 : cm8 - ryU;
          const coreBit = cm8 <= uCoreNearZ ? 1 : 0;
          if ((uBand ? Math.abs(ryU) : den) > uMaxDen) { bMask |= 2 | coreBit; continue; }
          if (rx < uXMin * den - uSh) { bMask |= 4 | coreBit; continue; }
          if (rx > uXMax * den + uSh) { bMask |= 8 | coreBit; continue; }
        }
        const b0 = b[0], b1 = b[1], b3 = b[3], b4 = b[4], b6 = b[6], b7 = b[7];
        const am0 = a0 * b0 + a1 * b3 + a2 * b6;
        const am1 = a0 * b1 + a1 * b4 + a2 * b7;
        const am3 = a3 * b0 + a4 * b3 + a5 * b6;
        const am4 = a3 * b1 + a4 * b4 + a5 * b7;
        const am6 = a6 * b0 + a7 * b3 + a8 * b6;
        const am7 = a6 * b1 + a7 * b4 + a8 * b7;
        const cm6 = rv6 * am0 + rv7 * am3 + rv8 * am6;
        const cm7 = rv6 * am1 + rv7 * am4 + rv8 * am7;
        if (!coshGapLe(hc[ry], cm6, cm7, cm8, zCov, shCov)) { bMask |= 1; continue; }
        const idx = active.length;
        if (!activeSet.addIdxXYZ(ry, r.par, acx, acy, acz, slack, idx)) continue;
        const tile = acquireTile(ry, r.par, needM);
        const dMca = tile.Mca, dMc = tile.Mc;
        dMca[0] = am0; dMca[1] = am1; dMca[2] = acx;
        dMca[3] = am3; dMca[4] = am4; dMca[5] = acy;
        dMca[6] = am6; dMca[7] = am7; dMca[8] = acz;
        dMc[0] = rv0 * am0 + rv1 * am3 + rv2 * am6;
        dMc[1] = rv0 * am1 + rv1 * am4 + rv2 * am7;
        dMc[2] = haveCmXY ? cm2 : (rv0 * acx + rv1 * acy + rv2 * acz);
        dMc[3] = rv3 * am0 + rv4 * am3 + rv5 * am6;
        dMc[4] = rv3 * am1 + rv4 * am4 + rv5 * am7;
        dMc[5] = haveCmXY ? cm5 : (rv3 * acx + rv4 * acy + rv5 * acz);
        dMc[6] = cm6; dMc[7] = cm7; dMc[8] = cm8;
        mulInto(tile.Ma, dMca, Ci[ry]);
        if (needM) mulInto(tile.M, dMc, Ci[ry]);
        tile.cx = dMc[2]; tile.cy = dMc[5]; tile.cz = cm8;
        tile.inView = rCov <= R + 1e-12 ? true : coshGapLe(hc[ry], cm6, cm7, cm8, zView, shView);
        tile.isBoundary = true; tile.bMask = 15;
        active.push(tile);
        queue.push(tile);
        addedCount++;
        if (active.length >= max) break;
      }
      if (active.length < max) {
        if (bMask) { t.isBoundary = true; t.bMask = bMask; }
        else { t.isBoundary = false; t.bMask = 0; }
      }
    }

    const out = [];
    for (let i = 0; i < active.length; i++) {
      const t = active[i];
      t.cx = t.Mc[2]; t.cy = t.Mc[5]; t.cz = t.Mc[8];
      if (t.inView) out.push(t);
    }
    noteView(geo, R, relViewIn, curCam);
    if (defer && curCam && !ahead && (relView[8] > Z_AHEAD_AT || travelDist > TRAVEL_AHEAD_AT)) makeAhead(geo, rCov, max, needM, curCam, defer, warm, uf);
    return { tiles: out, rebuilt: false, swapped, reused: reusedCount, added: addedCount, evicted: evictedCount, relView };
  }

  return { update, reset, fullRebuild, makeAhead, get anchorNo() { return anchorNo; } };
}

/**
 * Standalone plain-function entrypoint for `fullRebuild`: walks all tiles reaching within `R` of the picture origin
 * without going through `update()`'s incremental frontier diffing. Pass `{ tiler }` to reuse an existing tiler's
 * tile pool and TileSet across calls, or omit to allocate a fresh one.
 */
export function fullRebuild(geo, R, { max = 60000, relViewIn = null, needM = false, why = '', tiler = null } = {}) {
  const t = tiler || createIncrementalTiler();
  return t.fullRebuild(geo, R, max, relViewIn, needM, why);
}

/**
 * Standalone plain-function entrypoint for `makeAhead`: builds the ahead tile set (radius `R + AHEAD_MARGIN`) and
 * optionally warms each tile via `warm(geo, tile)`. Defaults to synchronous execution (`defer = fn => fn()`) so
 * callers and benchmarks can time and inspect the completed job directly.
 */
export function makeAhead(geo, R, { max = 60000, needM = false, cam = null, defer = null, warm = null, tiler = null } = {}) {
  const t = tiler || createIncrementalTiler();
  return t.makeAhead(geo, R, max, needM, cam || geo.cam || I3, defer || ((fn) => fn()), warm);
}

export function tilesIncremental(geo, R, relView = null, dirVec = null, opts = {}) {
  if (!geo._tiler) geo._tiler = createIncrementalTiler();
  return geo._tiler.update(geo, R, relView, dirVec, opts).tiles;
}

/** The motion of even parity that stands for a tile at one of its ends: the tile's own, or its mirror image in a seam at that end. */
export const evenAt = (geo, t, i) => (t.par === 0 ? t.M : mul(t.M, geo.hex[t.y].refl[(i + 1) % 3]));

/** How far the point x lies beyond the farthest of the sides of the tile of hexagon H carried by M (the sinh of it); 0 if beyond none. (The chord where a hexagon with a cusp is cut off for measuring is no side of it.) */
function beyondSides(H, M, x) {
  applyInto(_locV, invInto(_locInv, M), x);
  let far = 0;
  for (let k = 0; k < H.sides.length; k++) {
    const s = H.sides[k];
    if (s.chord === undefined) {
      const d = mdot(_locV, s.n);
      if (d > far) far = d;
    }
  }
  return far;
}

const _locatePool = [], _locM = new Float64Array(9), _locInv = new Float64Array(9), _locV = new Float64Array(3);
/**
 * In an OPEN FUNNEL no tile holds x, and a walk for one would go through all its `max` tiles to say so. So: a tile
 * with an open cuff that x lies beyond ends the walk at once (beyond that line there is no tile at all: this whoever
 * asks). And for one who gives `out`: a tile whose open cuff x lies ON ends the walk once two dozen tiles in a row
 * have come no nearer to x than the nearest before them (the walk takes the nearest tile first: by then it has been
 * all round x), and out is told out.funnel (that tile) and out.end (which of its ends the cuff is). (Without `out`
 * the walk goes on to its end, as it always did: a cut's arc that ends on a cuff asks for a tile of one piece
 * there, whichever comes.)
 */
/** The tile that holds the point x (walking from `from`); null if none is found within `max` tiles. accept(tile): of the tiles that hold x (on a border there are several), take one that passes. A pair of pants squeezed onto a segment holds no point but those of its segment; it is looked at only with flatOk. cross(c): the cuts the walk may cross (a piece that has both ends of a handle meets copies of itself across the waist: only a walk that stays inside knows which copy a tile belongs to). */
export function locate(geo, x, from = null, max = 4000, accept = null, tol = 1e-9, flatOk = false, cross = null, out = null) {
  if (geo.st.elementary) return null;
  const startM = from ? from.M : geo.M[geo.st.root];
  const highAlt = Math.abs(startM[8]) > 512;
  const start = from ? { y: from.y, par: from.par, M: from.M, rel: I3 } : { y: geo.st.root, par: 0, M: startM, rel: I3 };
  const seen = _locatePool.pop() || new TileSet(512);
  seen.clear();
  try {
    const heap = [], push = (t, d) => { t.d = d; let i = heap.length; heap.push(t); while (i > 0) { const p = (i - 1) >> 1; if (heap[p].d <= heap[i].d) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let m = i; const l = 2 * i + 1, r = l + 1; if (l < heap.length && heap[l].d < heap[m].d) m = l; if (r < heap.length && heap[r].d < heap[m].d) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    applyInto(_locV, startM, geo.hex[start.y].centre);
    if (highAlt) seen.add(start.y, start.par, _locV, TileSet.slack(_locV[2]));
    else seen.add(start.y, start.par, _locV);
    const scoreOf = (tM, H, centreDist) => {
      if (!highAlt || (H.flat && !flatOk)) return centreDist;
      const maxD = beyondSides(H, tM, x);
      return (maxD > 1 ? Math.asinh(maxD) : maxD) + 1e-10 * centreDist;
    };
    push(start, scoreOf(startM, geo.hex[start.y], -mdot(_locV, x)));
    let count = 0, edge = null, left = 0, best = Infinity;
    while (heap.length && count++ < max) {
      const t = pop(), H = geo.hex[t.y], op = geo.open ? geo.open[t.y] : null;
      if (t.d < best - 1e-12) { best = t.d; left = 24; }
      const near = highAlt ? Math.max(tol, 1e-12 * Math.abs(t.M[8]) * Math.max(1, Math.abs(x[2]))) : tol;
      let haveLoc = false;
      if (flatOk || !H.flat) {
        applyInto(_locV, invInto(_locInv, t.M), x);
        haveLoc = true;
        let inside = true;
        // (all of the tile: where a hexagon with a cusp is cut off for measuring, its chord, is no side of it)
        for (let k = 0; k < H.sides.length; k++) { const s = H.sides[k]; if (s.chord === undefined && mdot(_locV, s.n) > near) { inside = false; break; } }
        if (inside && (!accept || accept(t))) return t;
      }
      if (op) {
        if (!haveLoc) applyInto(_locV, invInto(_locInv, t.M), x);
        for (let k = 0; k < op.length; k++) {
          const i = op[k], s = mdot(_locV, H.end[i].n);
          if (s < -near) { if (out) { out.funnel = t; out.end = i; } return null; }
          if (out && s <= near && !edge) edge = { t, i };
        }
      }
      if (edge && --left < 0) break;
      const list = geo.nb[t.y][t.par];
      for (let k = 0; k < list.length; k++) {
        const r = list[k];
        if (cross && barred(r.via, cross)) continue;
        if (highAlt) {
          mulInto(_locM, t.rel, r.M);
          const nRel = Math.abs(_locM[8]) > 512 ? tidyHigh(_locM) : _locM.slice();
          const nM = mul(startM, nRel);
          applyInto(_locV, nM, geo.hex[r.y].centre);
          if (seen.add(r.y, r.par, _locV, TileSet.slack(_locV[2]))) {
            push({ y: r.y, par: r.par, rel: nRel, M: nM }, scoreOf(nM, geo.hex[r.y], -mdot(_locV, x)));
          }
        } else {
          const nM = mulInto(_locM, t.M, r.M).slice();
          applyInto(_locV, nM, geo.hex[r.y].centre);
          if (seen.add(r.y, r.par, _locV)) {
            push({ y: r.y, par: r.par, M: nM }, -mdot(_locV, x));
          }
        }
      }
    }
    if (edge && out) { out.funnel = edge.t; out.end = edge.i; }
    return null;
  } finally {
    _locatePool.push(seen);
  }
}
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
const plain = (q) => (det(q.M) > 0) === (q.par === 0);
/** Is the point x on the border of the tile t that holds it: within `near` of one of its sides? (Then another tile holds it too.) */
const atBorder = (geo, t, x, near = 1e-7) => { const loc = apply(inv(t.M), x); return geo.hex[t.y].sides.some((s) => s.chord === undefined && mdot(loc, s.n) > -near); };
/** Re-orthonormalize SO(2,1) from row 2 (ORIGIN image) without cosh^2 cancellation at high cusp altitudes. */
export function tidyHigh(M) {
  if (Math.abs(M[8]) <= 512) return tidy(M);
  const Mi = inv(M);
  const p = unitPt([Mi[2], Mi[5], Mi[8]]);
  const t = apply(toOrigin(p), [Mi[0], Mi[3], Mi[6]]);
  const R = rot(Math.atan2(t[1], t[0]));
  if (det(Mi) < 0) { R[1] = -R[1]; R[4] = -R[4]; }
  return inv(mul(fromOrigin(p), R));
}

/** The tile under the middle of the picture, mirror image or not (the walks that list what is drawn set out from it), or null (in an open funnel there is none: funnelAt). */
export const tileHere = (geo, from = null) => {
  if (geo.st.elementary) return null;
  const maxSteps = (geo.st.view && Math.abs(geo.st.view[8]) > 512) ? 16000 : 4000;
  return locate(geo, ORIGIN, from, maxSteps, null, 1e-9, false, null, geo.open ? {} : null);
};
/** Stand the tree on the tile that holds the picture's centre, so that numbers stay small. The pattern does not change. */
export function reroot(st, geo = null) {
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
  const maxSteps = highAlt ? 16000 : 4000;
  const h = highAlt ? geo._originRel : null;
  const hintFrom = (h && h.root === st.root && geo.M && geo.M[h.root])
    ? { y: h.y, par: h.par, M: tidyHigh(mul(geo.M[h.root], h.rel)) }
    : null;
  let t = (hintFrom && locate(geo, ORIGIN, hintFrom, maxSteps, null, 1e-9, false, null, out))
    || locate(geo, ORIGIN, null, maxSteps, null, 1e-9, false, null, out);
  if (!t && out.funnel) {
    // In an open funnel no tile is under the middle: the page stands on the tile at the foot of the middle on the
    // funnel's cuff (with two cone points of order 2 and a funnel, 22f, every tile is a segment of the cuff's own
    // line, and the middle is in the funnel wherever it is: that is the tile it always stands on).
    const ft = out.funnel, n = apply(ft.M, geo.hex[ft.y].end[out.end].n), foot = footOn(ORIGIN, n);
    t = locate(geo, foot, ft, 4000, plain, 1e-7, true, null, {}) || locate(geo, foot, ft, 4000, null, 1e-7, true, null, {});
  }
  if (!t) return st;
  if (!out.funnel && !plain(t) && atBorder(geo, t, ORIGIN)) t = locate(geo, ORIGIN, null, 4000, plain) || t;
  // (tidy: a motion reached by a long walk back from far away is no longer exactly a motion; make it one again)
  const oldView = st.view;
  if (t.par === 0) { st.root = t.y; st.view = tidyHigh(t.M); }
  else {
    st.root = t.y;
    const H = geo.hex[t.y];
    let bestM = mul(t.M, H.refl[2]);
    // At high altitude (deep inside a cusp), refl[2] can reflect across the far bottom seam away from ORIGIN;
    // prefer whichever self-seam (y===t.y, par===0) keeps ORIGIN closest to the root tile.
    if (Math.abs(t.M[8]) > 512 && geo.nb && geo.nb[t.y] && geo.nb[t.y][1]) {
      let bestErr = beyondSides(H, bestM, ORIGIN);
      for (const r of geo.nb[t.y][1]) {
        if (r.y !== t.y || r.par !== 0) continue;
        const cand = mul(t.M, r.M);
        const err = beyondSides(H, cand, ORIGIN);
        if (err < bestErr - 1e-6) { bestErr = err; bestM = cand; }
      }
    }
    st.view = tidyHigh(bestM);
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

/** Set a cut's twist. The side of the cut that holds the picture's centre stays where it is. */
export function setTwist(st, c, tw) {
  if (!st.cuts[c] || isMirror(st, c) || isCross(st, c) || isArc(st, c) || st.elementary) return st;
  st.cuts[c].tw = Math.max(-TW_HALF, Math.min(TW_HALF, tw));
  st._cutsVer = (st._cutsVer || 0) + 1;
  return st;
}

/** Set a cut's length. If the standing pair of pants has that cut, the cut's line stays where it is. */
export function setLength(st, c, len) {
  len = Math.max(LEN_FLOOR, Math.min(LEN_CEIL, len));
  if (st.elementary || !st.pants.length) {
    if (st.cuts[c]) st.cuts[c].len = len;
    st._cutsVer = (st._cutsVer || 0) + 1;
    return st;
  }
  const i = st.pants[st.root].findIndex((e) => e.c === Number(c) || e.c === c);
  if (i < 0) {
    if (st.cuts[c]) st.cuts[c].len = len;
    st._cutsVer = (st._cutsVer || 0) + 1;
    return st;
  }
  const before = hexagon(st.pants[st.root].map((e) => endSpec(st, e))).end[i].K;
  st.cuts[c].len = len;
  const after = hexagon(st.pants[st.root].map((e) => endSpec(st, e))).end[i].K;
  st.view = mulAll(st.view, before, inv(after));
  st._cutsVer = (st._cutsVer || 0) + 1;
  return st;
}

/** True when deferred cut changes mutated m.st.cuts without refreshing m.geo yet. */
export function isGeoStale(m) {
  return !!(m && m.st && m.geo && (m.st._cutsVer || 0) !== (m.geo._cutsVer || 0));
}

/** Move the picture: the motion V is applied to everything. */
export function moveView(st, V) {
  const next = mul(V, st.view);
  st.view = st.elementary ? tubeView(st, next) : tidyHigh(next);
  return st;
}

// On a tube the hand can travel arbitrarily far along the waist. Subtract
// whole turns only to preserve orientation (two glides on f×). Never multiply two
// large, cancelling translations to recover it from an old address. The
// second column is the waist normal. Its foot and tangent give the frame at
// the nearest point, and row 3 gives the signed distance along the waist.
export function tubeView(st, V, flip = det(V) < 0) {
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
 * A piece's ends are its cone points and the visible cuts on its rim.
 */
export function pieces(st) {
  if (st.elementary) return { of: [], list: [{ pants: [], ends: [{ c: 1 }] }] };
  const { sides } = incidence(st);
  const of = new Array(st.pants.length).fill(-1), list = [];
  for (let y0 = 0; y0 < st.pants.length; y0++) {
    if (of[y0] >= 0) continue;
    const id = list.length, piece = { pants: [], ends: [] }, todo = [y0];
    of[y0] = id;
    while (todo.length) {
      const y = todo.pop();
      piece.pants.push(y);
      const next = [];
      for (const e of st.pants[y]) {
        if (e.f !== undefined) piece.ends.push({ f: e.f });
        else if (e.k !== undefined || e.twin) piece.collar = true;       // (a crown's collar: listed, and marked: nothing in it is cut)
        else if (st.cuts[e.c].vis) piece.ends.push(e.s !== undefined ? { c: e.c, s: e.s } : { c: e.c });
        else for (const s of sides[e.c]) if (of[s.y] < 0) { of[s.y] = id; next.push(s.y); }
      }
      for (let k = next.length - 1; k >= 0; k--) todo.push(next[k]);
    }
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
