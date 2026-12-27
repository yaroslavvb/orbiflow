// euclid-model.js — each flat group with its name read and its shape laid: its lattice, its cone points, corners,
// mirrors and rims, of area 2 (a frieze of period 2), as two lengths and two twists ask.

import { AREA, FLAT_LEN_MIN, FLAT_LEN_MAX } from './flat.js';
import { coneDefs, cornerDefs, rimDef, featList, cleanConwayStr, copySigFields } from './sphere.js';
import { FRIEZE_PERIOD, ROSETTE_CELL, WP_SET, FZ_SET, rosetteOfKey, rosetteKey } from './euclid-rosette.js';

const SQRT2 = Math.SQRT2;
const SQRT3 = Math.sqrt(3);

const META = {
  o:      { dim: 2, len0: SQRT2, lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: true,  iuc: 'p1',   pg: 1,  orders: [], mirrors: [], cross: 0, handles: 1 },
  '**':   { dim: 1, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'pm',   pg: 2,  orders: [], mirrors: [[], []] },
  '*x':   { dim: 1, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'cm',   pg: 2,  orders: [], mirrors: [[]], cross: 1 },
  xx:     { dim: 1, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'pg',   pg: 2,  orders: [], mirrors: [], cross: 2 },
  '22*':  { dim: 1, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'pmg',  pg: 4,  orders: [2, 2], mirrors: [[]] },
  '22x':  { dim: 1, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'pgg',  pg: 4,  orders: [2, 2], mirrors: [], cross: 1 },
  '*2222':{ dim: 1, len0: SQRT2, lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'pmm',  pg: 4,  orders: [], mirrors: [[2, 2, 2, 2]] },
  '2*22': { dim: 1, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'cmm',  pg: 4,  orders: [2], mirrors: [[2, 2]] },
  '*632': { dim: 0, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'p6m',  pg: 12, orders: [], mirrors: [[6, 3, 2]] },
  '632':  { dim: 0, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'p6',   pg: 6,  orders: [6, 3, 2], mirrors: [] },
  '*442': { dim: 0, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'p4m',  pg: 8,  orders: [], mirrors: [[4, 4, 2]] },
  '442':  { dim: 0, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'p4',   pg: 4,  orders: [4, 4, 2], mirrors: [] },
  '4*2':  { dim: 0, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'p4g',  pg: 8,  orders: [4], mirrors: [[2]] },
  '*333': { dim: 0, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'p3m1', pg: 6,  orders: [], mirrors: [[3, 3, 3]] },
  '333':  { dim: 0, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'p3',   pg: 3,  orders: [3, 3, 3], mirrors: [] },
  '3*3':  { dim: 0, len0: 2,     lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX, hasTwist: false, iuc: 'p31m', pg: 6,  orders: [3], mirrors: [[3]] },
  ii:     { dim: 0, len0: FRIEZE_PERIOD, lo: FRIEZE_PERIOD, hi: FRIEZE_PERIOD, hasTwist: false, iuc: 'p1',   frieze: true, orders: [Infinity, Infinity], mirrors: [] },
  ix:     { dim: 0, len0: FRIEZE_PERIOD, lo: FRIEZE_PERIOD, hi: FRIEZE_PERIOD, hasTwist: false, iuc: 'p11g', frieze: true, orders: [Infinity], mirrors: [], cross: 1 },
  'i*':   { dim: 0, len0: FRIEZE_PERIOD, lo: FRIEZE_PERIOD, hi: FRIEZE_PERIOD, hasTwist: false, iuc: 'p1m1', frieze: true, orders: [Infinity], mirrors: [[]] },
  '*ii':  { dim: 0, len0: FRIEZE_PERIOD, lo: FRIEZE_PERIOD, hi: FRIEZE_PERIOD, hasTwist: false, iuc: 'pm11', frieze: true, orders: [], mirrors: [[Infinity, Infinity]] },
  '22i':  { dim: 0, len0: FRIEZE_PERIOD, lo: FRIEZE_PERIOD, hi: FRIEZE_PERIOD, hasTwist: false, iuc: 'p112', frieze: true, orders: [2, 2, Infinity], mirrors: [] },
  '2*i':  { dim: 0, len0: FRIEZE_PERIOD, lo: FRIEZE_PERIOD, hi: FRIEZE_PERIOD, hasTwist: false, iuc: 'p2mg', frieze: true, orders: [2], mirrors: [[Infinity]] },
  '*22i': { dim: 0, len0: FRIEZE_PERIOD, lo: FRIEZE_PERIOD, hi: FRIEZE_PERIOD, hasTwist: false, iuc: 'p2mm', frieze: true, orders: [], mirrors: [[2, 2, Infinity]] },
};

const ROSETTE_META = { dim: 0, len0: ROSETTE_CELL, lo: ROSETTE_CELL, hi: ROSETTE_CELL, hasTwist: false, rosette: true };
export function metaOf(key) {
  if (META[key]) return META[key];
  const ro = rosetteOfKey(key);
  return ro ? {
    ...ROSETTE_META, iuc: (ro.mirror ? 'D' : 'C') + ro.n, pg: ro.mirror ? 2 * ro.n : ro.n,
    orders: !ro.mirror && ro.n >= 2 ? [ro.n] : [],
    mirrors: ro.mirror ? [ro.n >= 2 ? [ro.n] : []] : [],
  } : undefined;
}

/** How much smaller than 2222's a wallpaper's plane is drawn (disc.js, D.setCellScale): where its cell is wider than the 4 units of area that 2222's has, so that each has a cell as large on the screen. */
export function cellScaleOf(m) {
  const det = m.kind === 'E' && m.euclid ? modelOfEuclid(m.st).det : 0;
  return det > 4.01 ? 2 / Math.sqrt(det) : 1;
}

export function frameE(x, y, ang = 0, flip = false) {
  const c = Math.cos(ang), s = Math.sin(ang);
  return flip ? [c, s, x, s, -c, y, 0, 0, 1] : [c, -s, x, s, c, y, 0, 0, 1];
}

export function invE(M) {
  const a = M[0], b = M[1], tx = M[2], c = M[3], d = M[4], ty = M[5];
  return [a, c, -(a * tx + c * ty), b, d, -(b * tx + d * ty), 0, 0, 1];
}

// ---------------------------------------------------------------------------------------------------------------
// Classification: euclidKey(sig)

function normalizeSig(sig) {
  if (!sig) return null;
  if (typeof sig === 'string') {
    const rm = /^([*∗＊⋆✱⁎sS])?\s*(?:([1-9])|\((\d{1,2})\)|\.(\d{1,2}))?\s*[.•∙●·]$/.exec(sig.trim());
    if (rm) {
      const n = rm[2] ? Number(rm[2]) : rm[3] ? Number(rm[3]) : rm[4] ? Number(rm[4]) : 1;
      return n >= 1 ? { directKey: rosetteKey(n, !!rm[1]) } : null;
    }
    const s = cleanConwayStr(sig).replace(/infinity|inf/gi, '∞').replace(/[iI]/g, '∞');
    if (s === '2222') return null;
    if (WP_SET.has(s)) return { directKey: s };
    const asF = s.replace(/∞/g, 'i');
    if (FZ_SET.has(asF)) return { directKey: asF };
    if (/[fF|]/.test(s) || s === '1' || !s) return null;
    const parts = s.split('*'), head = parts[0], tails = parts.slice(1);
    const countCh = (ch) => (head.match(ch) || []).length + tails.reduce((n, t) => n + (t.match(ch) || []).length, 0);
    const readOrds = (str) => [...str.replace(/[ox]/g, '')].map((ch) => (ch === '∞' ? Infinity : Number(ch)));
    const orders = readOrds(head), mirrors = tails.map(readOrds);
    if (orders.some((p) => !(p === Infinity || (Number.isInteger(p) && p >= 2)))) return null;
    if (mirrors.some((m) => m.some((p) => !(p === Infinity || (Number.isInteger(p) && p >= 2))))) return null;
    return { orders, handles: countCh(/o/g), mirrors, cross: countCh(/x/g), funnels: 0, halfFunnels: 0 };
  }
  if (sig.rosette) {
    const mirror = (sig.mirrors || []).length > 0;
    const n = mirror ? ((sig.mirrors[0] || [])[0] || 1) : ((sig.orders || [])[0] || 1);
    return Number.isInteger(n) && n >= 1 && n <= 99 ? { directKey: rosetteKey(n, mirror) } : null;
  }
  return { ...copySigFields(sig), frieze: sig.frieze || null };
}

/**
 * Identify which of the 16 Euclidean wallpapers (excluding 2222) or 7 Euclidean friezes `sig` is, or null.
 * Returns null for 2222 (handled by flat.js), hyperbolic, spherical, and bad orbifolds.
 */
export function euclidKey(sig) {
  const s = normalizeSig(sig);
  if (!s) return null;
  if (s.directKey) return s.directKey;
  if (s.trivial || s.funnels > 0 || s.halfFunnels > 0) return null;
  const { orders, handles, mirrors, cross } = s;
  const hasInf = orders.includes(Infinity) || mirrors.some((m) => m.includes(Infinity));

  if (hasInf) {
    if (handles > 0) return null;
    const ordDesc = orders.slice().sort((a, b) => (a === b ? 0 : a === Infinity ? 1 : b === Infinity ? -1 : a - b));
    if (mirrors.length === 0) {
      if (cross === 0 && ordDesc.length === 2 && ordDesc[0] === Infinity && ordDesc[1] === Infinity) return 'ii';
      if (cross === 1 && ordDesc.length === 1 && ordDesc[0] === Infinity) return 'ix';
      if (cross === 0 && ordDesc.length === 3 && ordDesc[0] === 2 && ordDesc[1] === 2 && ordDesc[2] === Infinity) return '22i';
      return null;
    }
    if (mirrors.length === 1 && cross === 0) {
      const m = mirrors[0].slice().sort((a, b) => (a === b ? 0 : a === Infinity ? 1 : b === Infinity ? -1 : a - b));
      if (ordDesc.length === 1 && ordDesc[0] === Infinity && m.length === 0) return 'i*';
      if (ordDesc.length === 0 && m.length === 2 && m[0] === Infinity && m[1] === Infinity) return '*ii';
      if (ordDesc.length === 1 && ordDesc[0] === 2 && m.length === 1 && m[0] === Infinity) return '2*i';
      if (ordDesc.length === 0 && m.length === 3 && m[0] === 2 && m[1] === 2 && m[2] === Infinity) return '*22i';
    }
    return null;
  }

  // Wallpapers (no Infinity)
  if (handles === 1 && orders.length === 0 && mirrors.length === 0 && cross === 0) return 'o';
  if (handles > 0) return null;

  const cones = orders.slice().sort((a, b) => b - a);
  const stars = mirrors.map((m) => m.slice().sort((a, b) => b - a));
  const cKey = cones.join(',');

  if (mirrors.length === 0) {
    if (cross === 2 && cones.length === 0) return 'xx';
    if (cross === 1 && cKey === '2,2') return '22x';
    if (cross === 0) {
      if (cKey === '2,2,2,2') return null; // stays in flat.js
      if (cKey === '6,3,2') return '632';
      if (cKey === '4,4,2') return '442';
      if (cKey === '3,3,3') return '333';
    }
    return null;
  }

  if (mirrors.length === 2 && cross === 0 && cones.length === 0 && stars[0].length === 0 && stars[1].length === 0) {
    return '**';
  }

  if (mirrors.length === 1) {
    const mKey = stars[0].join(',');
    if (cross === 1 && cones.length === 0 && mKey === '') return '*x';
    if (cross > 0) return null;
    if (cKey === '2,2' && mKey === '') return '22*';
    if (cones.length === 0) {
      if (mKey === '2,2,2,2') return '*2222';
      if (mKey === '6,3,2') return '*632';
      if (mKey === '4,4,2') return '*442';
      if (mKey === '3,3,3') return '*333';
    }
    if (cKey === '2' && mKey === '2,2') return '2*22';
    if (cKey === '4' && mKey === '2') return '4*2';
    if (cKey === '3' && mKey === '3') return '3*3';
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// Exact geometric realizations (AREA = 2 for all 16 wallpapers; period L = 2 for all 7 friezes)

const cutRim = (c, kind, name) => ({ ...rimDef(c, kind, name), cut: 1 });
const openDef = (e, f, name, more) => ({ key: 'e' + e, end: { f }, kind: 'end', order: Infinity, name, siteKind: 'band', ...more });
const onMirror = { onMirror: true };
// What a group has besides its cone points and its corners: a handle's two ports, its rims, a frieze's open ends.
const OTHER_DEFS = {
  o: [
    { key: 'c1-', end: { c: 1, s: 0 }, kind: 'port', o: 0, cut: 1, name: 'o⁻', siteKind: 'point' },
    { key: 'c1+', end: { c: 1, s: 1 }, kind: 'port', o: 0, cut: 1, name: 'o⁺', siteKind: 'none' },
  ],
  '**': [cutRim(1, 'mirror', '∗₁'), cutRim(2, 'mirror', '∗₂')],
  '*x': [cutRim(1, 'mirror', '∗'), cutRim(2, 'cross', '×')],
  xx: [cutRim(1, 'cross', '×₁'), cutRim(2, 'cross', '×₂')],
  '22*': [cutRim(1, 'mirror', '∗')],
  '22x': [cutRim(1, 'cross', '×')],
  ii: [openDef(0, 0, '∞₁'), openDef(1, 1, '∞₂')],
  ix: [rimDef(1, 'cross', '×'), openDef(0, 0, '∞')],
  'i*': [rimDef(1, 'mirror', '∗'), openDef(0, 0, '∞')],
  '*ii': [rimDef(1, 'mirror', '∗'), openDef(0, 0, '∞₁', onMirror), openDef(1, 1, '∞₂', onMirror)],
  '22i': [openDef(0, 2, '∞')],
  '2*i': [rimDef(1, 'mirror', '∗'), openDef(0, 1, '∞', onMirror)],
  '*22i': [openDef(0, 0, '∞', onMirror)],
};
const rosetteDefs = ({ n, mirror }) => [
  ...(mirror && n < 2 ? [rimDef(1, 'mirror', '∗')] : []),
  { key: 'e0', end: { f: mirror || n > 1 ? 1 : 0 }, kind: 'end', order: Infinity, name: '•', siteKind: 'none', rosette: true, onMirror: mirror },
];

const FEATURES = new Map();
/** The features of a group, in the order of their colours: its cone points, its corners, then the others. */
export function featuresOfKey(key) {
  let list = FEATURES.get(key);
  if (!list) {
    const { orders, mirrors, rosette } = metaOf(key), finite = (ps) => ps.filter(Number.isFinite);
    const others = rosette ? rosetteDefs(rosetteOfKey(key)) : OTHER_DEFS[key] || [];
    FEATURES.set(key, list = featList([...coneDefs(finite(orders)), ...cornerDefs(finite(mirrors.flat())), ...others]));
  }
  return list;
}

const bandPair = (f, x, y, ang, span, bounded, kind) => [
  { f, x, y, ang, flip: false, span, bounded, kind },
  { f, x, y, ang, flip: true, span, bounded, kind },
];
/** The two sides of a crosscap's line at the height y: the other side is half a length along. */
const crossPair = (f, y, L) => [
  { f, x: 0, y, ang: 0, flip: false, span: L, bounded: false, kind: 'cross' },
  { f, x: 0.5 * L, y, ang: 0, flip: true, span: L, bounded: false, kind: 'cross' },
];

/** The wallpaper groups whose cell can change its shape: by its cut's length L, and by the twist tw for `o`. */
function layMovable(key, L, tw) {
  let v1, v2, pointSites = [], bandSites = [], mirrorLines = [], glideLines = [], waistLines = [], transLines = [], center = [0, 0];

  if (key === 'o') {
    const h = AREA / L, s = tw * L;
    v1 = [L, 0]; v2 = [s, h];
    pointSites = [{ f: 0, x: 0, y: 0, ang: 0, flip: false, corner: false, port: true, order: 0 }];
    waistLines = [{ x: 0.5 * L, y: 0.5 * h, tx: v1[0], ty: v1[1], c: 1 }];
    transLines = [{ x: 0.5 * L, y: 0.5 * h, tx: v2[0], ty: v2[1], c: 1 }];
  } else if (key === '**') {
    const h = AREA / L;
    v1 = [L, 0]; v2 = [0, 2 * h];
    bandSites = [...bandPair(0, 0, 0, 0, L, false, 'mirror'), ...bandPair(1, 0, h, 0, L, false, 'mirror')];
    mirrorLines = [{ x: 0, y: 0, tx: 1, ty: 0, c: 1 }, { x: 0, y: h, tx: 1, ty: 0, c: 2 }];
    center = [0.5 * L, 0.5 * h];
  } else if (key === '*x') {
    const h = AREA / L;
    v1 = [L, 0]; v2 = [0.5 * L, 2 * h];
    bandSites = [...bandPair(0, 0, 0, 0, L, false, 'mirror'), ...crossPair(1, h, L)];
    mirrorLines = [{ x: 0, y: 0, tx: 1, ty: 0, c: 1 }];
    glideLines = [{ x: 0, y: h, tx: 1, ty: 0, c: 2 }];
    center = [0.25 * L, 0.5 * h];
  } else if (key === 'xx') {
    const h = AREA / L;
    v1 = [L, 0]; v2 = [0, 2 * h];
    bandSites = [...crossPair(0, 0, L), ...crossPair(1, h, L)];
    glideLines = [{ x: 0, y: 0, tx: 1, ty: 0, c: 1 }, { x: 0, y: h, tx: 1, ty: 0, c: 2 }];
    center = [0.5 * L, 0.5 * h];
  } else if (key === '22*') {
    const h = AREA / L;
    v1 = [L, 0]; v2 = [0, 4 * h];
    pointSites = [
      { f: 0, x: 0, y: h, ang: 0, flip: false, corner: false, port: false, order: 2 },
      { f: 0, x: 0, y: 3 * h, ang: 0, flip: true, corner: false, port: false, order: 2 },
      { f: 1, x: 0.5 * L, y: h, ang: 0, flip: false, corner: false, port: false, order: 2 },
      { f: 1, x: 0.5 * L, y: 3 * h, ang: 0, flip: true, corner: false, port: false, order: 2 },
    ];
    bandSites = [...bandPair(2, 0, 0, 0, L, false, 'mirror'), ...bandPair(2, 0, 2 * h, 0, L, false, 'mirror')];
    mirrorLines = [{ x: 0, y: 0, tx: 1, ty: 0, c: 1 }, { x: 0, y: 2 * h, tx: 1, ty: 0, c: 1 }];
    glideLines = [{ x: 0, y: 0, tx: 0, ty: 1 }, { x: 0.5 * L, y: 0, tx: 0, ty: 1 }];
    center = [0.25 * L, 0.5 * h];
  } else if (key === '22x') {
    const h = AREA / L;
    v1 = [L, 0]; v2 = [0, 4 * h];
    pointSites = [
      { f: 0, x: 0, y: 0, ang: 0, flip: false, corner: false, port: false, order: 2 },
      { f: 0, x: 0.5 * L, y: 2 * h, ang: 0, flip: true, corner: false, port: false, order: 2 },
      { f: 1, x: 0.5 * L, y: 0, ang: 0, flip: false, corner: false, port: false, order: 2 },
      { f: 1, x: 0, y: 2 * h, ang: 0, flip: true, corner: false, port: false, order: 2 },
    ];
    bandSites = [...crossPair(2, h, L), ...crossPair(2, 3 * h, L)];
    glideLines = [
      { x: 0, y: h, tx: 1, ty: 0, c: 1 }, { x: 0, y: 3 * h, tx: 1, ty: 0, c: 1 },
      { x: 0.25 * L, y: 0, tx: 0, ty: 1 }, { x: 0.75 * L, y: 0, tx: 0, ty: 1 },
    ];
    center = [0.25 * L, 0.5 * h];
  } else {
    const isCmm = key === '2*22', a = L, b = ((isCmm ? 2 : 1) * AREA) / a;
    v1 = isCmm ? [a, b] : [2 * a, 0]; v2 = isCmm ? [-a, b] : [0, 2 * b];
    pointSites = isCmm ? [
      { f: 0, x: 0.5 * a, y: 0.5 * b, ang: 0, flip: false, corner: false, port: false, order: 2 },
      { f: 0, x: -0.5 * a, y: 0.5 * b, ang: 0, flip: true, corner: false, port: false, order: 2 },
      { f: 1, x: 0, y: 0, ang: 0, flip: false, corner: true, port: false, order: 2 },
      { f: 2, x: a, y: 0, ang: 0, flip: false, corner: true, port: false, order: 2 },
    ] : [
      { f: 0, x: 0, y: 0, ang: 0, flip: false, corner: true, port: false, order: 2 },
      { f: 1, x: a, y: 0, ang: 0, flip: false, corner: true, port: false, order: 2 },
      { f: 2, x: a, y: b, ang: 0, flip: false, corner: true, port: false, order: 2 },
      { f: 3, x: 0, y: b, ang: 0, flip: false, corner: true, port: false, order: 2 },
    ];
    mirrorLines = [{ x: 0, y: 0, tx: 1, ty: 0 }, { x: 0, y: b, tx: 1, ty: 0 }, { x: 0, y: 0, tx: 0, ty: 1 }, { x: a, y: 0, tx: 0, ty: 1 }];
    center = isCmm ? [0.25 * a, 0.25 * b] : [0.5 * a, 0.5 * b];
  }
  return { v1, v2, pointSites, bandSites, mirrorLines, glideLines, waistLines, transLines, center };
}

/** The wallpaper groups with one shape only, on the triangular or the square lattice. */
function layRigid(key) {
  let v1, v2, pointSites, mirrorLines = [], glideLines = [], center;
  const triGrid = (scale) => {
    const a = Math.sqrt((scale * AREA) / SQRT3);
    const tv1 = [a, 0], tv2 = [0.5 * a, 0.5 * a * SQRT3];
    const c3a = [(tv1[0] + tv2[0]) / 3, (tv1[1] + tv2[1]) / 3], c3b = [2 * c3a[0], 2 * c3a[1]];
    return { a, tv1, tv2, c3a, c3b };
  };

  if (key === '*632' || key === '632') {
    const mir = key === '*632', { a, tv1, tv2, c3a, c3b } = triGrid(mir ? 24 : 12);
    v1 = tv1; v2 = tv2;
    pointSites = [
      { f: 0, x: 0, y: 0, ang: 0, flip: false, corner: mir, port: false, order: 6 },
      { f: 1, x: c3a[0], y: c3a[1], ang: Math.PI / 6, flip: false, corner: mir, port: false, order: 3 },
      { f: 1, x: c3b[0], y: c3b[1], ang: Math.PI / 2, flip: false, corner: mir, port: false, order: 3 },
      { f: 2, x: 0.5 * v1[0], y: 0.5 * v1[1], ang: 0, flip: false, corner: mir, port: false, order: 2 },
      { f: 2, x: 0.5 * v2[0], y: 0.5 * v2[1], ang: Math.PI / 3, flip: false, corner: mir, port: false, order: 2 },
      { f: 2, x: 0.5 * (v1[0] + v2[0]), y: 0.5 * (v1[1] + v2[1]), ang: (2 * Math.PI) / 3, flip: false, corner: mir, port: false, order: 2 },
    ];
    if (mir) {
      for (let k = 0; k < 6; k++) { const ang = (k * Math.PI) / 6; mirrorLines.push({ x: 0, y: 0, tx: Math.cos(ang), ty: Math.sin(ang) }); }
      for (let k = 0; k < 3; k++) {
        const ang = (k * Math.PI) / 3 + Math.PI / 2;
        const mx = k === 0 ? 0.5 * v1[0] : k === 1 ? 0.5 * v2[0] : 0.5 * (v1[0] + v2[0]);
        const my = k === 0 ? 0.5 * v1[1] : k === 1 ? 0.5 * v2[1] : 0.5 * (v1[1] + v2[1]);
        mirrorLines.push({ x: mx, y: my, tx: Math.cos(ang), ty: Math.sin(ang) });
      }
    }
    center = [0.25 * a, a / (6 * SQRT3)];
  } else if (key === '*442' || key === '442' || key === '4*2') {
    const a = Math.sqrt((key === '442' ? 4 : 8) * AREA), s2 = Math.SQRT1_2;
    v1 = [a, 0]; v2 = [0, a];
    if (key === '4*2') {
      pointSites = [
        { f: 0, x: 0, y: 0, ang: 0, flip: false, corner: false, port: false, order: 4 },
        { f: 0, x: 0.5 * a, y: 0.5 * a, ang: Math.PI / 2, flip: true, corner: false, port: false, order: 4 },
        { f: 1, x: 0.5 * a, y: 0, ang: Math.PI / 4, flip: false, corner: true, port: false, order: 2 },
        { f: 1, x: 0, y: 0.5 * a, ang: Math.PI / 4, flip: false, corner: true, port: false, order: 2 },
      ];
      mirrorLines = [{ x: 0.5 * a, y: 0, tx: s2, ty: -s2 }, { x: 0.5 * a, y: 0, tx: s2, ty: s2 }];
      glideLines = [{ x: 0.25 * a, y: 0, tx: 0, ty: 1 }, { x: 0.75 * a, y: 0, tx: 0, ty: 1 }, { x: 0, y: 0.25 * a, tx: 1, ty: 0 }, { x: 0, y: 0.75 * a, tx: 1, ty: 0 }];
    } else {
      const mir = key === '*442';
      pointSites = [
        { f: 0, x: 0, y: 0, ang: 0, flip: false, corner: mir, port: false, order: 4 },
        { f: 1, x: 0.5 * a, y: 0.5 * a, ang: 0, flip: false, corner: mir, port: false, order: 4 },
        { f: 2, x: 0.5 * a, y: 0, ang: 0, flip: false, corner: mir, port: false, order: 2 },
        { f: 2, x: 0, y: 0.5 * a, ang: Math.PI / 2, flip: false, corner: mir, port: false, order: 2 },
      ];
      if (mir) mirrorLines = [{ x: 0, y: 0, tx: 1, ty: 0 }, { x: 0, y: 0.5 * a, tx: 1, ty: 0 }, { x: 0, y: 0, tx: 0, ty: 1 }, { x: 0.5 * a, y: 0, tx: 0, ty: 1 }, { x: 0, y: 0, tx: s2, ty: s2 }, { x: 0, y: 0, tx: s2, ty: -s2 }];
    }
    center = [0.25 * a, 0.25 * a];
  } else {
    const { tv1, tv2, c3a, c3b } = triGrid(key === '333' ? 6 : 12);
    v1 = tv1; v2 = tv2;
    if (key === '3*3') {
      pointSites = [
        { f: 0, x: c3a[0], y: c3a[1], ang: 0, flip: false, corner: false, port: false, order: 3 },
        { f: 0, x: c3b[0], y: c3b[1], ang: 0, flip: true, corner: false, port: false, order: 3 },
        { f: 1, x: 0, y: 0, ang: 0, flip: false, corner: true, port: false, order: 3 },
      ];
      mirrorLines = [{ x: 0, y: 0, tx: 1, ty: 0 }, { x: 0, y: 0, tx: Math.cos(Math.PI / 3), ty: Math.sin(Math.PI / 3) }, { x: 0, y: 0, tx: Math.cos((2 * Math.PI) / 3), ty: Math.sin((2 * Math.PI) / 3) }];
    } else {
      const mir = key === '*333', ang = mir ? Math.PI / 6 : 0;
      pointSites = [
        { f: 0, x: 0, y: 0, ang, flip: false, corner: mir, port: false, order: 3 },
        { f: 1, x: c3a[0], y: c3a[1], ang, flip: false, corner: mir, port: false, order: 3 },
        { f: 2, x: c3b[0], y: c3b[1], ang, flip: false, corner: mir, port: false, order: 3 },
      ];
      if (mir) mirrorLines = [{ x: 0, y: 0, tx: Math.cos(Math.PI / 6), ty: Math.sin(Math.PI / 6) }, { x: 0, y: 0, tx: Math.cos(Math.PI / 2), ty: Math.sin(Math.PI / 2) }, { x: 0, y: 0, tx: Math.cos((5 * Math.PI) / 6), ty: Math.sin((5 * Math.PI) / 6) }];
    }
    center = [0.5 * c3a[0], 0.5 * c3a[1]];
  }
  return { v1, v2, pointSites, mirrorLines, glideLines, center };
}

/** A frieze: the strip of period L between the two open lines y = ±L/2. */
function layFrieze(key, L) {
  const h = 0.5 * L;
  let bandSites, pointSites = [], mirrorLines = [], glideLines = [], transLines = [], center = [0, 0];
  const openLines = [{ x: 0, y: h, tx: 1, ty: 0, side: 1 }, { x: 0, y: -h, tx: 1, ty: 0, side: -1 }];
  // the feature `top` on the upper open line and `bottom` on the lower one
  const openPair = (top, bottom = top, x = 0, xBottom = x) => [
    { f: top, x, y: h, ang: 0, flip: true, span: L, bounded: false, kind: 'end' },
    { f: bottom, x: xBottom, y: -h, ang: 0, flip: false, span: L, bounded: false, kind: 'end' },
  ];
  const vertMirrorLines = () => [
    { x: 0, y: 0, tx: 0, ty: 1, bounded: true, yMin: -h, yMax: h },
    { x: 0.5 * L, y: 0, tx: 0, ty: 1, bounded: true, yMin: -h, yMax: h },
  ];
  const vertMirrorBands = (f) => [
    ...bandPair(f, 0, 0, Math.PI / 2, L, true, 'mirror'),
    ...bandPair(f, 0.5 * L, 0, Math.PI / 2, L, true, 'mirror'),
  ];

  if (key === 'ii') {
    bandSites = openPair(0, 1);
    transLines = [{ x: 0, y: 0, tx: L, ty: 0 }];
  } else if (key === 'ix') {
    bandSites = [...crossPair(0, 0, L), ...openPair(1, 1, 0, 0.5 * L)];
    glideLines = [{ x: 0, y: 0, tx: 1, ty: 0 }];
  } else if (key === 'i*') {
    bandSites = [...bandPair(0, 0, 0, 0, L, false, 'mirror'), ...openPair(1)];
    mirrorLines = [{ x: 0, y: 0, tx: 1, ty: 0 }];
  } else if (key === '*ii') {
    bandSites = [...vertMirrorBands(0), ...openPair(1, 2, 0.25 * L)];
    mirrorLines = vertMirrorLines();
    center = [0.25 * L, 0];
  } else if (key === '22i') {
    pointSites = [{ f: 0, x: 0, y: 0, ang: 0, flip: false, corner: false, port: false, order: 2 }, { f: 1, x: 0.5 * L, y: 0, ang: Math.PI / 2, flip: false, corner: false, port: false, order: 2 }];
    bandSites = openPair(2);
    center = [0.25 * L, 0];
  } else if (key === '2*i') {
    pointSites = [{ f: 0, x: 0.25 * L, y: 0, ang: 0, flip: false, corner: false, port: false, order: 2 }, { f: 0, x: 0.75 * L, y: 0, ang: 0, flip: true, corner: false, port: false, order: 2 }];
    bandSites = [...vertMirrorBands(1), ...openPair(2, 2, 0, 0.5 * L)];
    mirrorLines = vertMirrorLines(); glideLines = [{ x: 0, y: 0, tx: 1, ty: 0 }]; center = [0.25 * L, 0];
  } else {
    pointSites = [{ f: 0, x: 0, y: 0, ang: 0, flip: false, corner: true, port: false, order: 2 }, { f: 1, x: 0.5 * L, y: 0, ang: 0, flip: false, corner: true, port: false, order: 2 }];
    bandSites = openPair(2);
    mirrorLines = [{ x: 0, y: 0, tx: 1, ty: 0 }, ...vertMirrorLines()]; center = [0.25 * L, 0];
  }
  return { v1: [L, 0], v2: null, pointSites, bandSites, mirrorLines, glideLines, transLines, openLines, center };
}

/** A rosette: its one point, or its one mirror, in the middle of a square cell that nothing repeats. */
function layRosette({ n, mirror }) {
  const S = ROSETTE_CELL, c = 0.5 * S, mirrorLines = [];
  if (mirror) {
    for (let k = 0; k < n; k++) { const a = Math.PI / 2 + (Math.PI * k) / n; mirrorLines.push({ x: c, y: c, tx: Math.cos(a), ty: Math.sin(a), ...(n < 2 ? { c: 1 } : {}) }); }
  }
  const alone = mirror && n < 2;
  return {
    v1: [S, 0], v2: [0, S], mirrorLines, center: [c, c],
    pointSites: alone ? [] : [{ f: 0, x: c, y: c, ang: mirror ? Math.PI / 2 : 0, flip: false, corner: mirror, port: n < 2, order: n < 2 ? 0 : n }],
    bandSites: alone ? bandPair(0, c, c, Math.PI / 2, S, false, 'mirror') : [],
  };
}

/**
 * Compute exact Euclidean geometry for state `st`:
 *   lattice: { v1, v2, det, area, pgOrder } (v2 is null for friezes)
 *   features: feature descriptors
 *   pointSites: [{ f, x, y, ang, flip, corner, port, order }] in one primitive cell
 *   bandSites: [{ f, x, y, ang, flip, span, bounded, kind }] in one primitive cell
 *   mirrorLines: [{ x, y, tx, ty, bounded?, yMin?, yMax?, c? }] in one primitive cell
 *   glideLines: [{ x, y, tx, ty, c? }] in one primitive cell
 *   waistLines: [{ x, y, tx, ty, c }] in one primitive cell
 *   openLines: [{ x, y, tx, ty, side }] (frieze open-end guide lines y = +-L/2)
 *   tileFrames: [{ M, flip }] (point-group / cell tiles in one primitive cell, for commas & checks)
 *   center: [cx, cy] default view center in model coordinates
 */
export function modelOfEuclid(st) {
  const key = st.key, L = st.len, tw = st.tw || 0;
  const meta = metaOf(key), frieze = !!meta.frieze;
  const rosette = meta.rosette ? rosetteOfKey(key) : null;
  const {
    v1, v2, center, pointSites, bandSites = [], mirrorLines, glideLines = [], waistLines = [], transLines = [], openLines = [],
  } = rosette ? layRosette(rosette) : frieze ? layFrieze(key, L) : meta.dim ? layMovable(key, L, tw) : layRigid(key);
  const pgOrder = meta.pg || 1;
  const det = v2 ? Math.abs(v1[0] * v2[1] - v1[1] * v2[0]) : 0;
  const area = rosette ? 0 : v2 ? det / pgOrder : 0;

  return {
    key, frieze, iuc: meta.iuc, dim: meta.dim,
    L, tw, v1, v2, det, area, pgOrder,
    features: featuresOfKey(key), pointSites, bandSites, mirrorLines, glideLines, waistLines, transLines, openLines, center,
    ...(rosette ? { rosette: { n: rosette.n, mirror: rosette.mirror, cell: ROSETTE_CELL } } : {}),
  };
}
