// bad.js — Thurston's bad 2-orbifolds, the ones that no geometry covers: the four compact families (p, pq with p ≠ q, *p,
// *pq with p ≠ q) and the signatures with a cusp that cost less than 2 (∞, p∞, *∞, *p∞), for orders 2..99.
//
//   badSpec(sig)                  which of them a signature is and what is said of it, or null for every good orbifold
//   defaultBad(sig)               its state, for model.js
//   featuresBad(st), piecesBad(st)   its features, and the pieces of its figure
//
// Its picture in the pattern's pane is bad-diagram.js.

import { COLORS, LETTERS, orderText } from './signature.js';
import { cleanConwayStr, copySigFields } from './sphere.js';
import { gcd } from './tc-group.js';

export { badDiagram } from './bad-diagram.js';

const frac = (n, d = 1) => { const g = gcd(n, d); return { n: n / g, d: d / g }; };
const fadd = (a, b) => frac(a.n * b.d + b.n * a.d, a.d * b.d);
const fsub = (a, b) => frac(a.n * b.d - b.n * a.d, a.d * b.d);
const fText = (f) => (f.d === 1 ? String(f.n) : `${f.n}/${f.d}`);

const validOrder = (p) => p === Infinity || (Number.isInteger(p) && p >= 2 && p <= 99);

/** The orders that `str` writes one after another, those of two figures in brackets; null where it is no such list. */
function readOrders(str) {
  const out = [];
  for (let i = 0; i < str.length; i++) {
    let word = str[i];
    if (word === '(') {
      const end = str.indexOf(')', i + 1);
      if (end < 0) return null;
      word = str.slice(i + 1, end); i = end;
    } else if (!/[2-9∞]/.test(word)) return null;
    const p = word === '∞' ? Infinity : Number(word);
    if (!validOrder(p)) return null;
    out.push(p);
  }
  return out;
}

function normalizeSig(sig) {
  if (!sig) return null;
  if (typeof sig !== 'string') return copySigFields(sig);
  const s = cleanConwayStr(sig).replace(/infinity|inf/gi, '∞').replace(/[iI]/g, '∞');
  if (!s || s === '1' || /[fF|ox]/.test(s)) return null;
  const [first, ...rest] = s.split('*');
  if (rest.length > 1) return null;
  const orders = readOrders(first), mirrors = rest.map(readOrders);
  return orders && mirrors.every(Boolean) ? copySigFields({ orders, mirrors }) : null;
}

/** The smallest r that makes a hyperbolic triangle of 1/p, 1/q and 1/r: 1/r < 1 - 1/p - 1/q = (pq - p - q)/pq. */
function hypThird(p, q) {
  const num = p * q - p - q;
  return num <= 0 ? 7 : Math.max(2, Math.floor((p * q) / num) + 1);
}

// ---------------------------------------------------------------------------------------------------------------
// What is said of each family: its type and its key, what it is called, why nothing covers it, and sound surfaces near
// it to try (`tries`; one said twice is shown once). p and q are its orders, the smaller first, and chi is its Euler
// characteristic in words.

function teardrop(p) {
  const ps = orderText(p);
  return {
    type: 'cone', key: ps, title: `Teardrop ${ps}`,
    explanation: `Closing the ${p}-sheeted cover around the order-${p} cone point forces ${p} sheets to collide (${p} × 360° ≠ 360°) at the smooth opposite pole, so no constant-curvature tiling exists.`,
    tries: [ps + '•', ps + ps, ps + '*', ps + '×', '22' + ps],
  };
}
function spindle(p, q) {
  const ps = orderText(p), qs = orderText(q), third = `${ps}${qs}${orderText(hypThird(p, q))}`;
  return {
    type: 'cones', key: ps + qs, title: `Spindle ${ps}${qs}`,
    explanation: `The order-${p} pole requires ${p} lifted sheets while the order-${q} pole requires ${q} sheets (${p} ≠ ${q}), so the developing map cannot close simultaneously at both poles.`,
    tries: [ps + ps, qs + qs, p === 2 ? '22' + qs : third, third],
  };
}
const puncture = () => ({
  type: 'cusp', key: '∞', title: 'Once-punctured sphere ∞',
  explanation: 'A sphere with a single puncture (χ = 1 > 0) admits no complete constant-curvature metric or discrete universal-cover tiling.',
  tries: ['∞∞', '∞*', '∞×', '22∞'],
});
function conedPuncture(p, chi) {
  const ps = orderText(p);
  return {
    type: 'cusp', key: ps + '∞', title: `Coned puncture ${ps}∞`,
    explanation: `An order-${p} cone point paired with a single cusp (χ = ${chi} > 0) has no universal-cover tiling on S², E², or H².`,
    tries: ['∞∞', ps + ps, p === 2 ? '22∞' : `2${ps}∞`, '23∞'],
  };
}
function mirrorTeardrop(p) {
  const ps = orderText(p);
  return {
    type: 'corner', key: '*' + ps, title: `Mirror teardrop ∗${ps}`,
    explanation: `Reflecting across the mirror around the π/${p} corner requires ${2 * p} sheets to close, which collides along the smooth opposite mirror arc.`,
    tries: ['*' + ps + '•', '*' + ps + ps, ps + '*', '*22' + ps],
  };
}
function mirrorSpindle(p, q) {
  const ps = orderText(p), qs = orderText(q), third = `*${ps}${qs}${orderText(hypThird(p, q))}`;
  return {
    type: 'corners', key: '*' + ps + qs, title: `Mirror spindle ∗${ps}${qs}`,
    explanation: `Corner ∗${p} requires ${2 * p} reflected sheets while corner ∗${q} requires ${2 * q} sheets (${p} ≠ ${q}), preventing any constant-curvature kaleidoscope tiling.`,
    tries: p === 2 ? ['2*' + qs, '*22', '*' + qs + qs, '*22' + qs, third] : ['*' + ps + ps, '*' + qs + qs, third],
  };
}
const idealTeardrop = () => ({
  type: 'cusp-mirror', key: '*∞', title: 'Ideal mirror teardrop ∗∞',
  explanation: 'A mirror disc with a single ideal corner at infinity (χ = 1/2 > 0) has no complete constant-curvature tiling.',
  tries: ['*∞∞', '∞*', '2*∞', '*22∞'],
});
function cornerAndIdeal(p, chi) {
  const ps = orderText(p);
  return {
    type: 'cusp-mirror', key: '*' + ps + '∞', title: `Mirror corner + ideal ∗${ps}∞`,
    explanation: `A mirror disc with one order-${p} corner and one ideal corner (χ = ${chi} > 0) admits no constant-curvature tiling.`,
    tries: ['*∞∞', p === 2 ? '2*∞' : `${ps}*∞`, p === 2 ? '*22∞' : `*2${ps}∞`, '*23∞'],
  };
}

/**
 * Which bad orbifold is `sig`? null for every good one, spherical, Euclidean or hyperbolic. chi = 2 - cost, in Conway's
 * count.
 *
 * A bad one has one or two cone points and no mirror, or one mirror with one or two corners and no cone point. Cone
 * points beside a mirror are never bad: p* is a good sphere (C_ph), and p*q costs 2.5 - 1/p - 1/(2q), which is less
 * than 2 for 2*q (D_qd) and 3*2 (T_h) alone, both of them good spheres; 3*3, 4*2, 2*∞ and ∞* cost 2 and are flat, and
 * the others are hyperbolic.
 */
export function badSpec(sig) {
  const s = normalizeSig(sig);
  if (!s || s.trivial || s.handles > 0 || s.cross > 0 || s.funnels > 0 || s.halfFunnels > 0 || s.mirrors.length > 1) return null;
  const mirrored = s.mirrors.length === 1;
  if (mirrored && s.orders.length) return null;
  const list = (mirrored ? s.mirrors[0] : s.orders).slice().sort((a, b) => a - b), [p, q] = list;
  if (!list.every(validOrder) || (list.length !== 1 && list.length !== 2)) return null;

  let costFrac = frac(mirrored ? 1 : 0);
  const each = mirrored ? 2 : 1;                                        // (a corner costs half of what a cone point does)
  for (const o of list) costFrac = fadd(costFrac, o === Infinity ? frac(1, each) : frac(o - 1, each * o));
  const chiFrac = fsub(frac(2), costFrac), chiText = fText(chiFrac);
  // (pp and *pp are good spheres, and what costs 2 is flat)
  if (!(chiFrac.n > 0) || p === q) return null;

  const says = mirrored
    ? (p === Infinity ? idealTeardrop() : q === undefined ? mirrorTeardrop(p) : q === Infinity ? cornerAndIdeal(p, chiText) : mirrorSpindle(p, q))
    : (p === Infinity ? puncture() : q === undefined ? teardrop(p) : q === Infinity ? conedPuncture(p, chiText) : spindle(p, q));
  return {
    chi: chiFrac.n / chiFrac.d, chiFrac, chiText, costFrac, costText: fText(costFrac),
    type: says.type, key: says.key, orders: mirrored ? [] : list, mirrors: mirrored ? [list] : [],
    title: says.title, explanation: says.explanation, tries: [...new Set(says.tries)],
  };
}

// ---------------------------------------------------------------------------------------------------------------
// State, features, 3D pieces

export function defaultBad(sig) {
  const spec = badSpec(sig);
  if (!spec) throw new Error('defaultBad: not a Thurston bad orbifold');
  return { kind: 'B', key: spec.key, spec, orders: spec.orders.slice(), mirrors: spec.mirrors.map((m) => m.slice()) };
}

export function featuresBad(st) {
  const { orders, mirrors } = st.spec;
  return mirrors.length
    ? mirrors[0].map((p, k) => ({ i: k, key: 'k' + k, end: { k }, kind: p === Infinity ? 'ideal-corner' : 'corner', order: p, name: '∗' + orderText(p), color: COLORS[k] }))
    : orders.map((p, f) => ({ i: f, key: 'f' + f, end: { f }, kind: p === Infinity ? 'cusp' : 'cone', order: p, name: LETTERS[f] + orderText(p), color: COLORS[f] }));
}

/**
 * Its figure (Contract E, of figure.js):
 *   p, ∞        -> 1-spike teardrop / 1-horn ball
 *   pq, p∞      -> 2-spike spindle / spike+horn ball
 *   *p, *∞      -> 1-corner / 1-tongue mirror plate
 *   *pq, *p∞    -> 2-corner / corner+tongue mirror lens plate
 */
export function piecesBad(st) {
  const { orders, mirrors } = st.spec;
  return mirrors.length ? [{ ends: [], shape: 'plate', plate: { corners: mirrors[0].slice() } }] : [{ ends: orders.map((_, f) => ({ f })), shape: 'ball' }];
}
