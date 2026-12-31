// euclidean.js — the 16 Euclidean wallpaper groups (except 2222 in flat.js), 7 frieze groups (period L = 2), and rosettes: a
// surface's state, made, slid, cut, moved, picked and written into an address. Pure math, no DOM; homogeneous [x, y, 1] and
// 3x3 row-major isometries. (The groups themselves: euclid-model.js. A rosette's and a frieze's measures: euclid-rosette.js.
// What the pattern shows: euclid-scene.js, euclid-collars.js, euclid-prints.js.)

import { mul } from './hyp.js';
import { AREA, move, FLAT_LEN_MIN, FLAT_LEN_MAX, wrapTwFlat, reshapeFlat } from './flat.js';
import { fine } from './sphere.js';
import { metaOf, euclidKey, featuresOfKey, modelOfEuclid } from './euclid-model.js';
import { FRIEZE_PERIOD, AXIS_KEEP, BAND, rosetteMiddle, ROSETTE_REACH, rosetteLocked, rosetteHold, rosetteOfKey } from './euclid-rosette.js';

export { AREA };

// ---------------------------------------------------------------------------------------------------------------
// State construction & editing

export function defaultEuclid(sig) {
  const key = euclidKey(sig);
  if (!key) throw new Error('defaultEuclid: not an extended Euclidean orbifold');
  const meta = metaOf(key);
  const st = {
    kind: 'E', key,
    ...(meta.rosette ? { rosette: key } : {}),
    frieze: meta.frieze ? key : null,
    iuc: meta.iuc, dim: meta.dim, len: meta.len0, tw: 0,
    L: meta.frieze ? FRIEZE_PERIOD : meta.len0,
    orders: (meta.orders || []).slice(),
    handles: meta.handles || 0,
    mirrors: (meta.mirrors || []).map((m) => m.slice()),
    cross: meta.cross || 0,
    view: move(0, 0),
  };
  recentreEuclid(st);
  return st;
}

export function featuresEuclid(st) {
  return featuresOfKey(st.key);
}

export function rangeEuclid(st) {
  const meta = metaOf(st.key);
  return meta ? { lo: meta.lo, hi: meta.hi } : { lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX };
}

export function setLengthEuclid(st, len, at) {
  const meta = metaOf(st.key);
  if (!meta || meta.dim === 0 || !Number.isFinite(len)) return st;
  reshapeFlat(st, { len: Math.max(Math.min(meta.lo, st.len), Math.min(Math.max(meta.hi, st.len), len)) }, at);
  st.L = st.len;
  return st;
}

export function setTwistEuclid(st, tw, at) {
  const meta = metaOf(st.key);
  if (!meta || !meta.hasTwist || !Number.isFinite(tw)) return st;
  // Both ends of the slider describe the same lattice, with different
  // winding coordinates. Keep the chosen frame, including on reopening.
  return reshapeFlat(st, { tw: tw >= -0.5 && tw <= 0.5 ? tw : wrapTwFlat(tw) }, at);
}

export function cutsEuclid(st) {
  const meta = metaOf(st.key);
  if (!meta || meta.dim === 0) return [];
  const key = st.key;
  if (key === 'o') {
    return [{
      id: 1, len: st.len, tw: st.tw, hasTwist: true, fixed: true, o: 0,
      kind: 'handle', label: 'Handle waist',
      parts: [[0], [1]], sides: [['c1-'], ['c1+']],
    }];
  }
  const labels = {
    '**':    { kind: 'mirror', label: 'Mirrors ∗₁, ∗₂', mir: 0, sides: [['c1', 'c2'], []] },
    '*x':    { kind: 'mirror', label: 'Mirror ∗ / ×',   mir: 0, sides: [['c1', 'c2'], []] },
    xx:      { kind: 'cross',  label: 'Crosscaps ×₁, ×₂', cross: 0, sides: [['c1', 'c2'], []] },
    '22*':   { kind: 'mirror', label: 'Mirror ∗',       mir: 0, sides: [['c1'], ['f0', 'f1']] },
    '22x':   { kind: 'cross',  label: 'Crosscap ×',     cross: 0, sides: [['c1'], ['f0', 'f1']] },
    '*2222': { kind: 'arc',    label: 'Rectangle side', arc: 0, sides: [['k0', 'k1'], ['k2', 'k3']] },
    '2*22':  { kind: 'arc',    label: 'Mirror stretch', arc: 0, sides: [['k0', 'k1'], ['f0']] },
  };
  const info = labels[key];
  return [{
    id: 1, len: st.len, tw: 0, hasTwist: false, fixed: true,
    ...info,
    parts: [[0], [1]],
  }];
}

const BALL3_E = [{ ends: [{ f: 0 }, { f: 1 }, { f: 2 }], shape: 'ball' }];
const PIECE_FNS = {
  o:     () => [{ ends: [{ c: 1, s: 0 }, { c: 1, s: 1 }], shape: 'ball' }],
  '**':  (L) => [{ ends: [], shape: 'tube', tube: { variant: 'annulus', len: L, height: AREA / L, mirrors: 2 } }],
  '*x':  (L) => [{ ends: [], shape: 'tube', tube: { variant: 'mobius', len: L, height: AREA / L, mirrors: 1 } }],
  xx:    (L) => [{ ends: [{ c: 1, kind: 'cross', len: L }, { c: 2, kind: 'cross', len: L }], shape: 'ball' }],
  '22*': () => [{ ends: [{ f: 0 }, { f: 1 }, { c: 1 }], shape: 'ball' }],
  '22x': (L) => [{ ends: [{ f: 0 }, { f: 1 }, { c: 1, kind: 'cross', len: L }], shape: 'ball' }],
  // (its first corner stands at the lower left, as in the pattern: so the side from there to the second one is the wide one, as long as the Length says)
  '*2222': (a) => [{ ends: [], shape: 'plate', plate: { corners: [2, 2, 2, 2], first: 3, aspect: a / (AREA / a), arcs: [{ len: a }] } }],
  '2*22':  (a) => [{ ends: [], shape: 'plate', plate: { corners: [2, 2], interiorCones: [2], aspect: a / ((2 * AREA) / a), arcs: [{ len: a }] } }],
  '*632': () => [{ ends: [], shape: 'plate', plate: { corners: [6, 3, 2] } }],
  632:    () => BALL3_E, 442: () => BALL3_E, 333: () => BALL3_E,
  '*442': () => [{ ends: [], shape: 'plate', plate: { corners: [4, 4, 2] } }],
  '4*2':  () => [{ ends: [], shape: 'plate', plate: { corners: [2], interiorCones: [4] } }],
  '*333': () => [{ ends: [], shape: 'plate', plate: { corners: [3, 3, 3] } }],
  '3*3':  () => [{ ends: [], shape: 'plate', plate: { corners: [3], interiorCones: [3] } }],
  ii:     (L) => [{ ends: [], shape: 'tube', tube: { variant: 'hyperboloid', sub: 'ii', len: L, open: 2, flat: true } }],
  ix:     (L) => [{ ends: [], shape: 'tube', tube: { variant: 'mobius', sub: 'ix', len: L, mirrors: 0, open: 1 } }],
  'i*':   (L) => [{ ends: [], shape: 'tube', tube: { variant: 'strip', sub: 'i*', len: L, mirrors: 1, open: 1 } }],
  '*ii':  (L) => [{ ends: [], shape: 'tube', tube: { variant: 'strip', sub: '*ii', len: L, mirrors: 2, open: 2 } }],
  '22i':  (L) => [{ ends: [{ f: 0 }, { f: 1 }], shape: 'tube', tube: { variant: 'strip', sub: '22i', len: L, cones: [2, 2], open: 1 } }],
  '2*i':  (L) => [{ ends: [{ f: 0 }], shape: 'tube', tube: { variant: 'strip', sub: '2*i', len: L, cones: [2], mirrors: 1, open: 1 } }],
  '*22i': (L) => [{ ends: [], shape: 'tube', tube: { variant: 'strip', sub: '*22i', len: L, corners: [2, 2], mirrors: 1, open: 1 } }],
};
export function piecesEuclid(st) {
  const fn = PIECE_FNS[st.key];
  if (fn) return fn(st.len);
  const ro = rosetteOfKey(st.key);
  if (ro) return [{ ends: ro.mirror || ro.n < 2 ? [] : [{ f: 0 }], shape: 'tube', tube: { variant: 'rosette', sub: st.key, n: ro.n, mirror: ro.mirror, len: st.len, open: 1 } }];
  return [{ ends: [], shape: 'ball' }];
}

export function panEuclid(st, from, to) {
  if (!from || !to) return st;
  const dx = to[0] - from[0], dy = to[1] - from[1];
  if (!Number.isFinite(dx + dy)) return st;
  st.view = mul(move(dx, dy), st.view);
  return st;
}

export function fenceEuclid(st, halfW = 2.35, halfH = 2.35) {
  if (st.rosette) {
    const [px, py] = rosetteMiddle(st.view);
    const [qx, qy] = rosetteHold(px, py, rosetteLocked(st.rosette) ? 0 : ROSETTE_REACH);
    if (Math.abs(qx - px) < 1e-12 && Math.abs(qy - py) < 1e-12) return null;
    st.view = st.view.slice();
    st.view[2] += qx - px;
    st.view[5] += qy - py;
    return st.view;
  }
  if (!st.frieze || isStripAslant(st.view)) return null;
  const hH = Number.isFinite(halfH) && halfH > 0 ? halfH : 2.35;
  const lim = Math.max(AXIS_KEEP * hH, hH - BAND * 0.5 * (st.L || FRIEZE_PERIOD));
  const y = st.view[5];
  if (!(Math.abs(y) > lim)) return null;
  st.view = st.view.slice();
  st.view[5] = y > 0 ? lim : -lim;
  return st.view;
}

// A strip lies level, its own line in the middle of the pane, but for the half turn of a mark that is tapped and while it goes level after one (strip-level.js). V: its view.
/** Is it aslant, and how far, radians, the shorter way? And does it lie level where it is to? */
const isStripAslant = (V) => Math.abs(V[3]) > 1e-9;
export const stripLean = (V) => { const a = Math.atan2(V[3], V[0]); return a - Math.PI * Math.round(a / Math.PI); };
export const isStripLevel = (V) => !isStripAslant(V) && Math.abs(V[5]) < 1e-9;
/** V laid level, the shorter way, about the place where the strip's line crosses the middle one: as an address has it, too, whatever it is about just then. */
export function stripLevel(V) {
  const lean = stripLean(V), way = Math.sign(V[0] * Math.cos(lean) + V[3] * Math.sin(lean));
  return [way, 0, V[2] + V[5] * Math.tan(lean / 2), 0, way * Math.sign(V[0] * V[4] - V[1] * V[3]), 0, 0, 0, 1];
}

export function recentreEuclid(st) {
  const m = modelOfEuclid(st);
  st.view = move(-m.center[0], -m.center[1]);
  return st;
}

// ---------------------------------------------------------------------------------------------------------------
// Picking & URL state encoding / decoding

export function pickEuclid(st, sc, x, rC = 0.42, rL = 0.14) {
  if (!sc || !x) return null;
  let best = null;
  for (const c of sc.cones || []) {
    const d = Math.hypot(c.p[0] - x[0], c.p[1] - x[1]);
    if (d < rC && (!best || d < best.d)) best = { d, hit: { f: c.f } };
  }
  if (!best) {
    for (const l of sc.lines || []) {
      if (l.c === undefined) continue;
      const d = Math.abs((x[0] - l.p[0]) * -l.t[1] + (x[1] - l.p[1]) * l.t[0]);
      if (d < rL && (!best || d < best.d)) best = { d, hit: { c: l.c } };
    }
  }
  return best ? best.hit : null;
}

/** A length or a twist as an address says it, to five places. */
export const num = (v) => String(Math.round(v * 1e5) / 1e5);
/**
 * And as it is read. opens: the one that the surface opens with. Where an address says that one so rounded, it is that one to its last digit: whoever asked whether a surface stood as it opens was told no by the sixth, and until
 * Fri 25 Dec 2026 the horns of ∞∞∞∞ were thinner under Plain once the page had been loaded again.
 */
export const numOf = (text, opens) => (text === num(opens) ? opens : Number(text));

/** size(x, opens): how a number of it is written, where the surface opens with that one (model.js, encode). */
export function encodeEuclid(st, size = num) {
  const meta = metaOf(st.key);
  if (!meta || meta.dim === 0) return '';
  if (meta.hasTwist) return `&e=${size(st.len, meta.len0)}_${size(st.tw, 0)}`;
  return `&e=${size(st.len, meta.len0)}`;
}

export function decodeEuclid(st, q) {
  if (!q) return st;
  const e = typeof q.get === 'function' ? q.get('e') : q.e;
  if (e) {
    const parts = String(e).split('_'), len = numOf(parts[0], st.len), tw = numOf(parts[1], st.tw);
    // (a link that names no place was made where the plane's own first point stands as the surface opens, for no Length moved that until Sun 27 Dec 2026: it opens there still)
    if (Number.isFinite(len)) { const { view } = st; setLengthEuclid(st, len); st.view = view; }
    if (Number.isFinite(tw)) setTwistEuclid(st, tw);
  }
  const v = typeof q.get === 'function' ? q.get('v') : q.v;
  if (v) applyViewEuclid(st, v);
  return st;
}

export function viewTokenEuclid(st) {
  if (!st.view || !st.view.every(Number.isFinite)) return '';
  const V = st.frieze ? stripLevel(st.view) : st.view;
  return `${fine(V[2])}_${fine(V[5])}_${fine(Math.atan2(V[3], V[0]))}` + (V[0] * V[4] - V[1] * V[3] < 0 ? '_f' : '');
}

export function applyViewEuclid(st, token) {
  const t = String(token || '').split('_'), n = t.map(Number);
  if (t.length < 3 || !n.slice(0, 3).every(Number.isFinite)) return false;
  const c = Math.cos(n[2]), s = Math.sin(n[2]), f = t[3] === 'f' ? -1 : 1;
  st.view = [c, -s * f, n[0], s, c * f, n[1], 0, 0, 1];
  // (a link of before Wed 30 Dec 2026 may have a strip aslant, made in the middle of a turn)
  if (st.frieze) st.view = stripLevel(st.view);
  return true;
}
