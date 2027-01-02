// model.js — one surface (hyperbolic, Euclidean, spherical, or bad), behind one set of verbs for the page.
//
//   const m = makeModel([3, 3, 3, 3]);          m.kind is 'H', 'E', 'S', or 'B'
//   makeModel({ orders: [3, 3], handles: 1 })   o33: a handle is two features, its ends o- and o+
//   makeModel('*532')                           spherical icosahedral mirror triangle
//   makeModel('o')                              flat torus (extended Euclidean)
//   makeModel('23')                             Thurston bad spindle orbifold
//   featuresOf(m)    the features in the order of their colours: [{ i, key, end, kind, name, color }]
//   cutsOf(m)        the cuts/sliders active on the surface, oldest first
//   piecesOf(m)      Contract E 3D piece descriptors: ball | plate | tube
//   canCutM / preview / doCut / doJoin, setLen / setTw / rangeOf, pan / shift / fence, encode / decode

import { I3, FLIP_Y, mul, inv, flipOf, tx, rot, apply, slide, dist, fromDisc, posOf, matDiff, ORIGIN, tidyHigh } from './hyp.js';
import { parseSignature, classifySignature, orderText, sigTextOf, sigTokenOf, COLORS, LETTERS } from './signature.js';
import { keyOf, cloneState, defaultState, geometry, reposition, pieces, partOf, partKeys, hold, isGeoStale, setLength, setTwist, moveView, reroot, tubeView, cusped, funnelled, funnelAt, checkState, centreView, homeRoot, isCross, mirrorsIn, advanceStar238cPerm, LEN_MIN, LEN_MAX, LEN_FLOOR, LEN_CEIL } from './tree.js';
import { tileHere, locate } from './tile-locate.js';
import { goTo, hasGone, toldFrom, turnHold } from './slider-hold.js';
import { canCut, findArc, cut, join, CUT_LEN_MAX } from './carve.js';
import { hasOwnMap, windsItself } from './body-chain.js';
import { combine3, inv3, sameMat9 } from './gl-math.js';
import {
  isFlat, defaultFlat, piecesFlat, canCutFlat, findArcFlat, cutFlat, joinFlat,
  setLengthFlat, setTwistFlat, move, modelOf, FLAT_LEN_MIN, FLAT_LEN_MAX,
} from './flat.js';
import { defaultEuclid, featuresEuclid, cutsEuclid, piecesEuclid, setLengthEuclid, setTwistEuclid, rangeEuclid, panEuclid, fenceEuclid, recentreEuclid, encodeEuclid, decodeEuclid, viewTokenEuclid, applyViewEuclid, num, numOf } from './euclidean.js';
import {
  defaultSphere, featuresSphere, piecesSphere,
  panSphere, recentreSphere, standSphere, viewTokenSphere, applyViewSphere, subNum, twinNum,
} from './sphere.js';
import { defaultBad, featuresBad, piecesBad, badDiagram } from './bad.js';
import { tcCutAnew, tcStandAgain, tcStanding, tcToldAnew } from './tc-kernel.js';

export { parseSignature, orderText, COLORS, badDiagram };

/** Normalize string, array, or parsed-signature input into a parsed signature object. */
function normalizeSig(sig) {
  if (typeof sig === 'string') {
    const r = parseSignature(sig);
    if (r.error !== undefined) throw new Error('makeModel: ' + (r.error || 'bad signature'));
    return r;
  }
  if (Array.isArray(sig)) return { orders: sig.slice(), handles: 0, mirrors: [] };
  if (sig && typeof sig === 'object') {
    return {
      orders: (sig.orders || []).slice(),
      handles: sig.handles || 0,
      mirrors: (sig.mirrors || []).map((c) => c.slice()),
      ...(sig.funnels ? { funnels: sig.funnels } : {}),
      ...(sig.cross ? { cross: sig.cross } : {}),
      ...(sig.halfFunnels ? { halfFunnels: sig.halfFunnels } : {}),
      ...(sig.trivial ? { trivial: true } : {}),
      ...(sig.bad ? { bad: true } : {}),
      ...(sig.frieze ? { frieze: sig.frieze } : {}),
      ...(sig.rosette ? { rosette: true } : {}),
      ...(sig.colorSym ? { colorSym: sig.colorSym } : {}),
      ...(sig.kind ? { kind: sig.kind } : {}),
    };
  }
  throw new Error('makeModel: expected a signature');
}

/** Are two lists of pairs of pants the same, end for end? */
export function samePants(a, b) {
  const end = (e) => (e.f !== undefined ? 'f' + e.f : e.k !== undefined ? 'k' + e.k : 'c' + e.c + (e.s !== undefined ? 's' + e.s : '')) + (e.twin ? 't' : '');
  const say = (pp) => pp.map((p) => p.map(end).join(' ')).join('|');
  return a.length === b.length && say(a) === say(b);
}

/**
 * A model of any orbifold signature across all four geometries:
 *   'H' — hyperbolic (tree.js: standard, crosscaps, mirror polygons, cone-crowns, two-border, half-funnels, elementary)
 *   'E' — Euclidean (2222 on flat.js untouched; 16 other wallpapers + 7 friezes on euclidean.js with euclid: true;
 *         and the rosettes n• and ∗n•, the groups that keep a point of the plane: st.rosette is their key)
 *   'S' — spherical (sphere.js: 14 famous + 7 axial families n=2..99 + bare sphere 1)
 *   'B' — Thurston bad orbifolds (bad.js: teardrops, bad spindles, bad mirrors & sub-2 cusps)
 */
export function makeModel(sig) {
  const obj = normalizeSig(sig);
  const cls = classifySignature(obj);
  if (obj.bad || cls.kind === 'B') return { kind: 'B', st: defaultBad(obj), _rev: 0 };
  if (cls.kind === 'S') return { kind: 'S', st: defaultSphere(obj), _rev: 0 };
  if (cls.kind === 'E') {
    const H = obj.handles || 0, B = (obj.mirrors || []).length, F = obj.funnels || 0, X = obj.cross || 0, hf = obj.halfFunnels || 0;
    if (!H && !B && !F && !X && !hf && isFlat(obj.orders)) return { kind: 'E', st: defaultFlat(), _rev: 0 };
    return { kind: 'E', euclid: true, st: defaultEuclid(obj), _rev: 0 };
  }
  const st = defaultState(obj);
  st.home = st.root;                 // (the pair of pants it is built standing on: where Centre stands it again, recentre)
  if (!st.elementary) reroot(st);
  return { kind: 'H', st, geo: geometry(st), _rev: 0 };
}

export const refresh = (m) => { if (m.kind === 'H') m.geo = geometry(m.st); m._rev = (m._rev || 0) + 1; return m; };
export const refreshView = (m) => { if (m.kind === 'H') m.geo = m.geo ? reposition(m.geo, m.st) : geometry(m.st); return m; };
/** How many open funnels (they are the first of the state's mirrors). */
export const funnelsOf = (m) => (m.kind === 'H' ? m.st.F || 0 : 0);

export function sigOf(m) {
  if (m.kind === 'B') {
    return { orders: m.st.orders.slice(), handles: 0, mirrors: m.st.mirrors.map((c) => c.slice()), bad: true, kind: 'B' };
  }
  if (m.kind === 'S') {
    return {
      orders: m.st.orders.slice(),
      handles: 0,
      mirrors: m.st.mirrors.map((c) => c.slice()),
      ...(m.st.cross ? { cross: m.st.cross } : {}),
      ...(m.st.trivial ? { trivial: true } : {}),
      kind: 'S',
    };
  }
  if (m.kind === 'E') {
    if (!m.euclid) return { orders: m.st.orders.slice(), handles: 0, mirrors: [] };
    return {
      orders: m.st.orders.slice(),
      handles: m.st.handles || 0,
      mirrors: m.st.mirrors.map((c) => c.slice()),
      ...(m.st.cross ? { cross: m.st.cross } : {}),
      ...(m.st.frieze ? { frieze: m.st.frieze } : {}),
      ...(m.st.rosette ? { rosette: true } : {}),
      kind: 'E',
    };
  }
  const mirrors = mirrorsIn(m.st).slice(m.st.F || 0);
  return {
    orders: m.st.orders.slice(),
    handles: m.st.H || 0,
    mirrors,
    ...(m.st.F ? { funnels: m.st.F } : {}),
    ...(m.st.X ? { cross: m.st.X } : {}),
    ...(m.st.halfFunnels ? { halfFunnels: m.st.halfFunnels } : {}),
    ...(m.st.colorSym ? { colorSym: m.st.colorSym } : {}),
  };
}

export const sigText = (m) => sigTextOf(sigOf(m));
/** The signature as an address writes it: Spacesheep-safe [A-Za-z0-9_.*] (round-tripable by parseSignature). */
export const sigToken = (m) => sigTokenOf(sigOf(m));

/**
 * The features, in the order of their colours: cone points, handle ports (o- / o+), mirrors, funnels, crowns,
 * crosscaps, half-funnels, and (on mirror-double polygons / Euclidean / spherical / bad orbifolds) corners.
 * Each { i, key, end, kind, name, color }.
 */
export function featuresOf(m) {
  if (m.kind === 'B') return featuresBad(m.st);
  if (m.kind === 'S') return featuresSphere(m.st);
  if (m.kind === 'E' && m.euclid) return featuresEuclid(m.st);
  if (m.kind === 'E') {
    return m.st.orders.map((p, f) => ({
      i: f, key: 'f' + f, end: { f }, kind: 'cone', order: p,
      name: (LETTERS[f] || 'P') + orderText(p), color: COLORS[f % COLORS.length],
    }));
  }

  const st = m.st, out = [];
  if (st.elementary) tubeFeatures(st, out);
  else {
    // Cone points & cusps
    st.orders.forEach((p, f) => {
      out.push({ key: 'f' + f, end: { f }, kind: p === Infinity ? 'cusp' : 'cone', order: p, name: (LETTERS[f] || 'P') + orderText(p) });
    });
    if (st.mirrorDouble) polygonFeatures(st, out);
    else cutFeatures(st, out);
  }
  out.forEach((x, i) => { x.i = i; x.color = COLORS[i % COLORS.length]; });
  return out;
}

/** The cuts that carry a mark (o, cross, halfFunnel), in the order of the marks: [[id, cut], ...]. */
const cutsMarked = (st, mark) => Object.entries(st.cuts).filter(([, c]) => c[mark] !== undefined).sort((a, b) => a[1][mark] - b[1][mark]);

/** Is this place a corner, at a finite place or at the rim? */
export const isCorner = (x) => x.kind === 'corner' || x.kind === 'ideal-corner';

/** A tube's features: the two funnels of its one curve, or the mirror or the crosscap that curve is. */
function tubeFeatures(st, out) {
  if (st.elementary === 'ff') {
    out.push({ key: 'c1-', end: { c: 1, s: 0 }, kind: 'funnel', mir: 0, cut: 1, name: 'f₁' });
    out.push({ key: 'c1+', end: { c: 1, s: 1 }, kind: 'funnel', mir: 1, cut: 1, name: 'f₂' });
  } else if (st.elementary === 'f*') {
    // (funnelToo: the surface flares out from this one curve, and its funnel has no curve of its own. zipword.js
    // reads it: the funnel is a rim of the patch all the same)
    out.push({ key: 'c1', end: { c: 1 }, kind: 'mirror', mir: 0, cut: 1, name: '∗', funnelToo: true });
  } else {
    out.push({ key: 'c1', end: { c: 1 }, kind: 'cross', cross: 0, cut: 1, name: '×', funnelToo: true });
  }
}

/** The corners of a mirror's polygon, and what stands on it besides: its half-funnels, or the other border of a ring. */
function polygonFeatures(st, out) {
  // Individual corners (k0, k1, ...) — matches pattern.js rims() keys for mirrorDouble surfaces
  // (two corners of one order are told apart by a number, ∗2₁ ∗2₂, as the flat and the round surfaces' are: a name
  //  is one corner's alone wherever it is chosen, in Play's list, in Reload's and beside a generator)
  const corners = st.corners || [];
  corners.forEach((p, k) => {
    out.push({
      key: 'k' + k, end: { k },
      kind: p === Infinity ? 'ideal-corner' : 'corner',
      order: p, corner: k, name: '∗' + orderText(p) + twinNum(corners, k),
      // (which mirror it lies on: ∗2∗3 has two mirrors with a corner each. zipword.js reads it)
      mirrorOf: Math.max(0, (st.crowns || []).findIndex((c) => c && (c.corners || []).includes(k))),
    });
  });
  if (st.mirrorDouble === 'half-funnel') {
    const hfs = cutsMarked(st, 'halfFunnel');
    for (const [id, c] of hfs) {
      out.push({
        key: 'c' + id, end: { c: Number(id) }, kind: 'halfFunnel',
        halfFunnel: c.halfFunnel, cut: Number(id),
        name: '|' + (hfs.length > 1 ? subNum(c.halfFunnel + 1) : ''),
      });
    }
  } else if (st.mirrorDouble === 'two-border') {
    // 1-crown + 1 plain border (*, f, ×): c1 is the plain border rim
    const c1 = st.cuts[1];
    if (c1 && c1.crown === undefined) {
      if (c1.open) out.push({ key: 'c1', end: { c: 1 }, kind: 'funnel', mir: c1.mir, cut: 1, name: 'f' });
      else if (c1.mir !== undefined) out.push({ key: 'c1', end: { c: 1 }, kind: 'mirror', mir: c1.mir, cut: 1, name: '∗' });
      else if (c1.cross !== undefined) out.push({ key: 'c1', end: { c: 1 }, kind: 'cross', cross: c1.cross, cut: 1, name: '×' });
    }
  }
}

/** The features a standard surface's cuts stand for: handle ports, mirrors/funnels/crowns, crosscaps. */
function cutFeatures(st, out) {
  for (const [id, c] of cutsMarked(st, 'o')) {
    for (const s of [0, 1]) {
      out.push({
        key: 'c' + id + (s ? '+' : '-'), end: { c: Number(id), s }, kind: 'port',
        o: c.o, cut: Number(id), name: 'o' + (st.H > 1 ? subNum(c.o + 1) : '') + (s ? '⁺' : '⁻'),
      });
    }
  }
  const mirrors = Object.entries(st.cuts)
    .filter(([, c]) => c.mir !== undefined || c.crown !== undefined)
    .sort((a, b) => (a[1].mir ?? a[1].crown) - (b[1].mir ?? b[1].crown));
  const plain = mirrors.filter(([, c]) => c.mir !== undefined && !c.open), flared = mirrors.filter(([, c]) => c.open);
  const nth = (list, c) => (list.length > 1 ? subNum(list.filter(([, q]) => q.mir <= c.mir).length) : '');
  for (const [id, c] of mirrors) {
    if (c.open) {
      out.push({ key: 'c' + id, end: { c: Number(id) }, kind: 'funnel', mir: c.mir, cut: Number(id), name: 'f' + nth(flared, c) });
    } else if (c.mir !== undefined) {
      out.push({ key: 'c' + id, end: { c: Number(id) }, kind: 'mirror', mir: c.mir, cut: Number(id), name: '∗' + nth(plain, c) });
    } else {
      const { corners } = st.crowns[c.crown], orders = corners.map((j) => st.corners[j]);
      out.push({ key: 'c' + id, end: { c: Number(id) }, kind: 'crown', crown: c.crown, cut: Number(id), corners: corners.slice(), orders, name: '∗' + orders.map(orderText).join('') });
    }
  }
  const crowns = out.filter((x) => x.kind === 'crown'), base = crowns.map((x) => x.name);
  crowns.forEach((x, i) => { x.name = '∗' + twinNum(base, i) + base[i].slice(1); });
  const crosses = cutsMarked(st, 'cross');
  for (const [id, c] of crosses) {
    out.push({
      key: 'c' + id, end: { c: Number(id) }, kind: 'cross',
      cross: c.cross, cut: Number(id), name: '×' + (crosses.length > 1 ? subNum(c.cross + 1) : ''),
    });
  }
}

/** Feature keys in feature order: cones (f), corners (k), then cut-backed features (c, o- before o+). */
const keyGroup = (s) => (s[0] === 'f' ? 0 : s[0] === 'k' ? 1 : 2);
const byFeature = (a, b) => {
  const ga = keyGroup(a), gb = keyGroup(b);
  if (ga !== gb) return ga - gb;
  return parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10) || (a.endsWith('-') ? -1 : b.endsWith('-') ? 1 : 0);
};

/** Is this one of cutsOf a cut that was made: not a handle's waist, a mirror or a crown's neck, which are there from the start? */
export const madeCut = (c) => c.o === undefined && c.mir === undefined && c.crown === undefined;
export function cutsOf(m) {
  const rev = m._rev || 0;
  if (m._cutsCache && m._cutsRev === rev && m._cutsSt === m.st) return m._cutsCache;
  let res;
  if (m.kind === 'B' || m.kind === 'S') {
    res = [];
  } else if (m.kind === 'E') {
    if (m.euclid) res = cutsEuclid(m.st);
    else res = m.st.vis ? [{
      id: 1, len: m.st.len, tw: m.st.tw, born: m.st.vis,
      parts: [m.st.pair.slice().sort(), m.st.other.slice().sort()],
      sides: [m.st.pair.slice().sort().map((f) => 'f' + f), m.st.other.slice().sort().map((f) => 'f' + f)],
    }] : [];
  } else {
    const st = m.st;
    res = Object.entries(st.cuts).filter(([, c]) => c.vis).map(([id, c]) => {
      const cid = Number(id);
      let sides = partKeys(st, id).map((side) => side.sort(byFeature));
      if (st.elementary === 'ff') sides = [['c1-'], ['c1+']];
      else if (st.mirrorDouble === 'two-border' && c.crown !== undefined) {
        const cr = (st.crowns || []).filter(Boolean);
        if (cr.length >= 2) sides = [cr[0].corners.map((k) => 'k' + k), cr[1].corners.map((k) => 'k' + k)];
      }
      const twoCrown = st.mirrorDouble === 'two-border' && c.crown !== undefined;
      return {
        id: cid, len: c.len, tw: c.tw, born: c.vis,
        parts: partOf(st, id), sides,
        ...(c.o !== undefined ? { o: c.o } : {}),
        ...(c.mir !== undefined ? { mir: c.mir } : {}),
        ...(c.open ? { open: 1 } : {}),
        ...(c.cross !== undefined ? { cross: c.cross } : {}),
        ...(c.arc !== undefined ? { arc: c.arc } : {}),
        ...(c.halfFunnel !== undefined ? { halfFunnel: c.halfFunnel } : {}),
        ...(c.elementary ? { elementary: c.elementary } : {}),
        ...(c.crown !== undefined && !twoCrown ? { crown: c.crown, corners: st.crowns[c.crown].corners.map((j) => st.corners[j]) } : {}),
        ...(twoCrown ? { twoCrown: true } : {}),
      };
    }).sort((a, b) => a.born - b.born);
  }
  m._cutsCache = res;
  m._cutsRev = rev;
  m._cutsSt = m.st;
  return res;
}

/** The ends of a surface that are neither points nor bells nor handles': a mirror without corners, a cross-cap, an end that runs on for ever. */
const LINES = new Set(['mirror', 'cross', 'end']), owned = new WeakMap();
const ownEnds = (m) => { if (!owned.has(m.st)) owned.set(m.st, featuresOf(m).filter((x) => LINES.has(x.kind)).map(({ key, end, kind }) => ({ key, end, kind }))); return owned.get(m.st); };

/** Contract E 3D piece descriptors across all four geometries (ball | plate | tube). A tube and a plate, which have no list of ends as a ball has, are told which of the surface's are their `own` (end-spots.js). */
export function piecesOf(m) {
  if (m.kind === 'B') return piecesBad(m.st);
  const own = ownEnds(m), pieces = piecesBy(m);
  return own.length ? pieces.map((p) => (p.shape === 'tube' || p.shape === 'plate' ? { ...p, own } : p)) : pieces;
}
function piecesBy(m) {
  if (m.kind === 'S') return piecesSphere(m.st);
  if (m.kind === 'E') return m.euclid ? piecesEuclid(m.st) : piecesFlat(m.st);

  const st = m.st;
  const tube = (variant, more) => [{ ends: [], shape: 'tube', tube: { variant, len: st.cuts[1].len, ...more } }];
  const plate = (more) => [{ ends: [], shape: 'plate', plate: { corners: st.corners.slice(), ...more, arcs: Object.values(st.cuts).some((c) => c.arc !== undefined) } }];
  if (st.elementary === 'ff') return tube('hyperboloid', { cutId: 1, flare: true, open: 2 });
  if (st.elementary === 'f*') return tube('annulus', { cutId: 1, flare: true, mirrors: 1 });
  if (st.elementary) return tube('mobius', { cutId: 1, flare: true });
  if (st.mirrorDouble === 'poly') return plate();
  if (st.mirrorDouble === 'cone-crown') return plate({ interiorCones: [{ f: 0, order: st.orders[0] }] });
  if (st.mirrorDouble === 'half-funnel') return plate({ halfFunnels: cutsMarked(st, 'halfFunnel').map(([id, c]) => ({ id: Number(id), len: c.len })) });
  if (st.mirrorDouble === 'two-border') {
    const [corners = st.corners.slice(), corners2] = (st.crowns || []).filter(Boolean).map((cr) => cr.corners.map((j) => st.corners[j]));
    if (corners2) return tube('annulus', { tw: st.cuts[1].tw || 0, cutId: 1, corners, corners2, mirrors: 2 });
    if (st.X === 1) return tube('mobius', { cutId: 1, corners, mirror: true });
    if (st.F === 1) return tube('annulus', { cutId: 1, corners, flare: true, mirrors: 1 });
    return tube('annulus', { cutId: 1, corners, mirrors: 2 });
  }

  return pieces(st).list.filter((p) => !p.collar).map((p) => ({
    ends: p.ends.map((e) => (e.c !== undefined && isCross(st, e.c) ? { ...e, kind: 'cross' } : e)),
  }));
}

export function canCutM(m, x, y) {
  if (m.kind === 'B') return { ok: false, why: 'bad orbifolds have no geometric structure to cut' };
  if (m.kind === 'S') return { ok: false, why: 'spherical orbifolds are rigid: there is nothing to cut' };
  if (m.kind === 'E') {
    if (m.euclid) return { ok: false, why: m.st.frieze ? 'friezes are rigid strips: there is nothing to cut' : 'this flat surface has no pair-of-pants cut' };
    return canCutFlat(m.st, x, y);
  }
  return canCut(m.st, x, y);
}

/** What Cut would do with x and y: { ok, why } or { ok: true, a, b, line | (p, t), len }, in the picture's coordinates. other: the cut that goes another way, by its number (carve.js, Two ways). */
export function preview(m, x, y, other = 0) {
  const can = canCutM(m, x, y);
  if (!can.ok) return { ok: false, why: can.why };
  try {
    if (m.kind === 'E') {
      const A = findArcFlat(m.st, x, y), mid = [(A.a[0] + A.b[0]) / 2, (A.a[1] + A.b[1]) / 2], d = Math.hypot(A.b[0] - A.a[0], A.b[1] - A.a[1]);
      const t = [(A.b[0] - A.a[0]) / d, (A.b[1] - A.a[1]) / d], h = 1 / A.len;      // the waist lies half the pillow's height (2 / len) / 2 above the fold
      const r = { ok: !A.tooLong, a: A.a, b: A.b, len: A.len, p: [mid[0] - t[1] * h, mid[1] + t[0] * h, 1], t };
      if (A.tooLong) r.why = 'the cut round these two would be ' + A.len.toFixed(1) + ' long: more than this page goes to';
      return r;
    }
    const A = findArc(m.st, x, y, m.geo, undefined, undefined, other);
    // (an end that is a cusp: the arc is drawn on from its horocycle towards the ideal point, far enough to reach the rim of any picture)
    const on = (p, X) => (X ? combine3(Math.exp(-9), p, Math.sinh(9), X) : p);
    const r = { ok: !A.tooLong, a: on(A.a, A.ax), b: on(A.b, A.bx), len: A.len, line: A.line };
    if (A.tooLong) r.why = 'the cut round these two would be ' + A.len.toFixed(1) + ' long: more than this page goes to (' + CUT_LEN_MAX + ')';
    return r;
  } catch (e) { return { ok: false, why: e.message.replace(/^carve: /, '') }; }
}

/** The surface is told by another state, and its view as it was. (A Join, and a cut that was made before, leave the pairs of pants as they are: the copies are counted on. `fresh`: a cut that has made others) */
function takeState(m, st, fresh = false) {
  const { st: was, geo } = m;
  m.st = st;
  refresh(m);
  if (fresh && m.kind === 'H' && geo) tcCutAnew(was, geo.M, st, m.geo.M); else tcStandAgain(st, tcStanding(was));
}
/** Make the cut. Returns { id, fresh }; throws with a reason when it cannot be made. (other: as in preview) */
export function doCut(m, x, y, other = 0) {
  if (m.kind === 'B' || m.kind === 'S' || (m.kind === 'E' && m.euclid)) {
    throw new Error('doCut: ' + canCutM(m, x, y).why);
  }
  const r = m.kind === 'E' ? cutFlat(m.st, x, y) : cut(m.st, x, y, { other });
  const its = m.kind === 'H' && r.fresh && r.st.cuts[r.id], from = its && wayTo(m, x, y, other, its.way);
  if (from) its.from = from;
  takeState(m, r.st, r.fresh);
  return { id: r.id, fresh: r.fresh };
}

export function doJoin(m, id) {
  if (m.kind === 'B' || m.kind === 'S' || (m.kind === 'E' && m.euclid)) return;
  takeState(m, m.kind === 'E' ? joinFlat(m.st) : join(m.st, id));
}

export function rangeOf(m) {
  if (m.kind === 'E') return m.euclid ? rangeEuclid(m.st) : { lo: FLAT_LEN_MIN, hi: FLAT_LEN_MAX };
  return { lo: LEN_MIN, hi: LEN_MAX };
}

/**
 * The tile that stands at the place `at` of the picture, the middle of its pane, is the one that the picture is told from, and what a slider leaves there is chosen (slider-hold.js); or it was before, and nothing but sliders has
 * moved the picture since, though the page may have stood it on another tile (settle): then that hold goes on.
 */
export function holdStill(m, at) {
  const { st } = m, was = st._held, goesOn = !!was && dist(was.at, at) < 1e-6;
  if (m.kind !== 'H' || st.elementary || (goesOn && was.view === st.view)) return;
  if (isGeoStale(m)) refresh(m);
  // (asked of the hold first, for to find that no tile is the one of before takes a walk over four thousand: 5 to 13 ms at the first step after a hand had moved the picture, on a fast machine. Found Mon 28 Dec 2026)
  if (goesOn && !hasGone(was, st.view) && restand(m, was.view, was.root, 1e-5)) { st._held = { ...was, view: st.view, now: st.view, step: null, stood: null }; return; }
  if (hold(st, at).beyond > 1e-9) { settle(m, at); hold(st, at); }
}
/** The page itself has turned the picture by S about that place, as it lays the band's line level (page-charts.js): what is held goes round with it. */
export const turnHeld = (m, S) => turnHold(m.st._held, S);
/** A cut's Length and its Twist, as a slider sets them: what stands at the place `at` of the picture stays where it is. `defer`: the geometry is made up by the next frame. */
export function setLen(m, id, v, defer = false, at = ORIGIN) {
  if (m.kind === 'B' || m.kind === 'S') return;
  m._rev = (m._rev || 0) + 1;
  if (m.kind === 'E') { if (m.euclid) setLengthEuclid(m.st, v, at); else setLengthFlat(m.st, v, at); return; }
  holdStill(m, at);
  setLength(m.st, id, v, at);
  if (!defer) refresh(m);
}

export function setTw(m, id, v, defer = false, at = ORIGIN) {
  if (m.kind === 'B' || m.kind === 'S') return;
  m._rev = (m._rev || 0) + 1;
  if (m.kind === 'E') { if (m.euclid) setTwistEuclid(m.st, v, at); else setTwistFlat(m.st, v, at); return; }
  holdStill(m, at);
  setTwist(m.st, id, v);
  if (!defer) refresh(m);
}

const originHint = (m) => {
  const g = m.geo, h = g && g._originRel;
  if (!h || h.root !== m.st.root || !g.M || !g.M[h.root] || Math.abs(g.M[h.root][8]) > 64) return null;
  const M = tidyHigh(mul(g.M[h.root], h.rel));
  return M.every(Number.isFinite) ? { y: h.y, par: h.par, M } : null;
};
const saveOriginHint = (m, t) => {
  const g = m.geo, r = m.st.root;
  if (!g || !t || !g.M || !g.M[r]) return;
  if (Math.abs(g.M[r][8]) > 64) { g._originRel = null; return; }
  const rel = (t.y === r && t.par === 0 && matDiff(t.M, g.M[r]) < 1e-6)
    ? I3.slice()
    : tidyHigh(mul(inv(g.M[r]), t.M));
  if (rel.every(Number.isFinite)) g._originRel = { y: t.y, par: t.par, rel, root: r };
};
/** The tile the picture's middle is in, looked for first where it was last found. */
const tileAtMiddle = (m) => {
  const t = tileHere(m.geo, originHint(m)) || tileHere(m.geo);
  if (t) saveOriginHint(m, t);
  return t;
};
/** The open funnel the picture's middle is in, if it is in one. */
const funnelAtMiddle = (m) => {
  const fa = funnelAt(m.geo, ORIGIN, originHint(m));
  if (fa && fa.t) saveOriginHint(m, fa.t);
  return fa;
};

/** This is the view that `cam` stands for: the tile lists step on from their last one while they find it here (tiler.js, update). */
const expectView = (m) => { m.geo._expectedView = m.st.view.slice(); m.geo._expectedRoot = m.st.root; };
/**
 * The page's own view stands again, after a picture that was drawn from another place, with the same tile at its root (torus-print.js, through): the camera, which the tiles were counted by there, comes back with it. Until Fri 25 Dec 2026 it
 * stayed, the next step of a hand was added to it, and the Pattern at the end of Unfold had the marks of another place.
 */
export function comeBack(m) {
  const { st, geo } = m;
  if (m.kind !== 'H' || !geo?.cam || !geo._expectedView || geo._expectedRoot !== st.root || sameMat9(geo._expectedView, st.view)) return;
  geo.cam = tidyHigh(mul(mul(st.view, inv3(geo._expectedView)), geo.cam));
  expectView(m);
}
/** The picture is put where the view says, told from the same tile, and its geometry expects it there, so that the tiles laid so far are kept (tile-set.js, TileSet). */
export function standAt(m, view) { goTo(m.st, view); stands(m); }
const stands = (m) => { refreshView(m); if (m.geo) expectView(m); };
/** The picture that stands there by another name: its view is told from the tile `root`, and on *238c in that one's colours. (Both name one picture, as after a hand has gone and come back: open-hand.js) */
export function nameView(m, { view, root, perm }) {
  const was = m.kind === 'H' && m.geo ? m.geo.M : null, before = m.st.view;
  if (m.kind === 'H') { m.st.root = root; if (perm) m.st.colorPerm = perm.slice(); if (m.geo) m.geo._originRel = null; }
  m.st.view = view.slice(); stands(m);
  if (was) toldAnew(m, before, was);
}
/**
 * What `act` finds while the view stands as `name` says, in another picture than the one of now; and then all is as it was, the copy that it stood on with it (tc-kernel.js). By nameView alone, there and back, that was counted on
 * from the one picture to the other: beside a slid tile, as another print or another chart was taken, all the colours changed in half of the views (Fri 25 Dec 2026).
 */
export function whileNamed(m, name, act) {
  const { st } = m, { view, root, colorPerm, _held } = st, stood = tcStanding(st);
  // (where the tile lists expect the picture, and where its middle was last found)
  const { _expectedView, _expectedRoot, _originRel } = m.geo || {};
  st._held = null;
  nameView(m, name);
  try { return act(); } finally {
    st._held = _held;
    // (the view itself and no copy of it: the open figure takes another one for a picture that has moved, and is laid anew, torus-print.js, standShape)
    st.view = view;
    if (m.kind === 'H') st.root = root;
    if (st.colorPerm !== colorPerm) st.colorPerm = colorPerm;
    refreshView(m);
    if (m.geo) Object.assign(m.geo, { _expectedView, _expectedRoot, _originRel });
    tcStandAgain(st, stood);
  }
}
/** Where the middle of the root tile stands in the picture. Within ROOT_NEAR (its height, a cosh) the view stays told from that tile; beyond, settle finds a nearer one. */
export const rootAt = (m) => apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre);
export const ROOT_NEAR = Math.cosh(2.2);

function advanceCam(m, S) {
  if (!m.geo) return;
  const c = tidyHigh(mul(S, m.geo.cam || I3));
  if (c[8] > 50) {
    m.geo.camPrev = c;
    m.geo.cam = I3.slice();
    m.geo.camEpoch = (m.geo.camEpoch || 0) + 1;
  } else {
    m.geo.cam = c;
  }
  expectView(m);
}

const applyHyperMotion = (m, S) => {
  const { view: was, _held } = m.st;
  moveView(m.st, S);
  if (!m.st.view.every(Number.isFinite)) { Object.assign(m.st, { view: was, _held }); return false; }
  refreshView(m);
  // (a tube's view is told by whole turns round it: tree.js, tubeView)
  if (m.st.elementary) tcToldAnew(m.st, [mul(S, was)], m.geo);
  advanceCam(m, S);
  return true;
};

/** Slide the picture so that the point at `from` comes to `to` (disc, plane, or sphere coordinates). */
export function pan(m, from, to) {
  if (m.kind === 'B') return;
  if (m.kind === 'S') { panSphere(m.st, from, to); return; }
  if (m.kind === 'E') {
    if (m.euclid) { panEuclid(m.st, from, to); return; }
    m.st.view = mul(move(to[0] - from[0], to[1] - from[1]), m.st.view);
    return;
  }
  const a = fromDisc(from[0], from[1]), b = fromDisc(to[0], to[1]), d = dist(a, b);
  if (!(d > 1e-12) || !Number.isFinite(d) || !(a[2] >= 1) || !(b[2] >= 1)) return;
  applyHyperMotion(m, slide(a, b));
}

/** Move the picture by a motion of the picture: what was at x comes to S x. */
export function shift(m, S) {
  if (m.kind === 'H' && S.every(Number.isFinite)) applyHyperMotion(m, S);
}

/** Max depth into a cusp horocycle (standard Poincaré disc vs deeper UHP view). */
export const CUSP_DEPTH_MAX = 2;
export const CUSP_DEPTH_MAX_UHP = 12.0;

/** Slide the picture by d towards the direction of x: the motion made, or null. */
function slideToward(m, x, d) {
  const phi = Math.atan2(x[1], x[0]), C = mul(mul(rot(phi), tx(d)), rot(-phi));
  return applyHyperMotion(m, C) ? C : null;
}

/** Hold the picture's middle out of the depths of a cusp, open funnel, or frieze open band. */
export function fence(m, halfW = 2.35, halfH = 2.35, cuspMax = CUSP_DEPTH_MAX) {
  if (m.kind === 'E' && m.euclid) return fenceEuclid(m.st, halfW, halfH) ? true : null;
  if (m.kind !== 'H' || !m.st.view.every(Number.isFinite)) return null;
  if (funnelled(m.st)) {
    const fa = funnelAtMiddle(m);
    if (fa && fa.depth > FUNNEL_DEPTH_MAX) return slideToward(m, fa.n, -(fa.depth - FUNNEL_DEPTH_MAX));
    if (fa) return null;
  }
  if (!cusped(m.st)) return null;
  const t = tileAtMiddle(m);
  if (!t) return null;
  const H = m.geo.hex[t.y];
  for (let i = 0; i < 3; i++) {
    if (H.end[i].kind !== 'cusp') continue;
    const X = apply(t.M, H.end[i].X), depth = depthIn(X);
    if (depth > cuspMax) return slideToward(m, X, depth - cuspMax);
  }
  return null;
}

export const FUNNEL_DEPTH_MAX = 1.5;

export function funnelDepth(m) {
  if (m.kind !== 'H' || !funnelled(m.st) || !m.st.view.every(Number.isFinite)) return -Infinity;
  const fa = funnelAtMiddle(m);
  return fa ? fa.depth : -Infinity;
}

export function placed(m) {
  if (m.kind !== 'H') return true;
  if (!m.st.view.every(Number.isFinite)) return false;
  if (m.st.elementary) return true;
  return !!(tileAtMiddle(m) || (funnelled(m.st) && funnelAtMiddle(m)));
}

/** How deep the picture's middle is below the cusp's own horocycle, which X stands for (hyp.js); negative above it. */
export const depthIn = (X) => -Math.log(Math.max(1e-15, X[2]));
/** Of the cusps the tile t runs into, the ideal point of the one that the picture's middle is deepest in; null: it runs into none. */
export function deepestCusp(geo, t) {
  const H = geo.hex[t.y];
  let best = null, deep = -Infinity;
  for (let i = 0; i < 3; i++) {
    if (H.end[i].kind !== 'cusp') continue;
    const X = apply(t.M, H.end[i].X), d = depthIn(X);
    if (d > deep) { deep = d; best = X; }
  }
  return best;
}
export function cuspDepth(m) {
  if (m.kind !== 'H' || !cusped(m.st) || !m.st.view.every(Number.isFinite)) return -Infinity;
  const t = tileAtMiddle(m), X = t && deepestCusp(m.geo, t);
  return X ? depthIn(X) : -Infinity;
}

export function settle(m, at = ORIGIN) {
  if (m.kind !== 'H' || m.st.elementary) return;
  const { view } = m.st, was = m.geo?.M;
  reroot(m.st, m.geo, at); stands(m);
  toldAnew(m, view, was);
}
/** The picture is the same and told from another tile than when it stood at `view`, with its pairs of pants at `was`. What it stands on under "Time + Color" is counted on, and what a slider holds goes along (slider-hold.js). */
function toldAnew({ st, geo }, view, was) {
  if (st._held?.now === view && st.view !== view) st._held = toldFrom(st._held, st.view, tcStanding(st));
  tcToldAnew(st, was, geo);
}

/** Re-express the current view from `root`/`view` if it locates the same tile within `eps` (prevents exponential play drift). */
export function restand(m, view, root, eps = 1e-4) {
  if (m.kind !== 'H' || !m.geo || !view || view.length !== 9 || !view.every(Number.isFinite) || !m.st.view.every(Number.isFinite)) return false;
  const st = m.st, { M } = m.geo;
  if (st.elementary) {
    // (a tube has one tile, laid along its line by whole lengths: two views are one picture if they wrap to the same)
    const wrap = (v) => reroot({ ...st, view: v.slice() }).view;
    if (!(matDiff(wrap(st.view), wrap(view)) < eps)) return false;
    st.view = view.slice(); refreshView(m);
    tcToldAnew(st, M, m.geo);
    expectView(m);
    return true;
  }
  if (!Number.isInteger(root) || root < 0 || root >= st.pants.length) return false;
  const was = { view: st.view, root: st.root, hint: m.geo._originRel, colorPerm: st.colorPerm ? st.colorPerm.slice() : null }, at = apply(was.view, m.geo.hex[was.root].centre);
  st.view = view.slice(); st.root = root; refreshView(m); m.geo._originRel = null;
  // (of the tiles that hold the middle of the old one, on a border there are several: the old one itself is asked for)
  const same = (q) => q.y === was.root && q.par === 0 && matDiff(q.M, was.view) < eps;
  if (!locate(m.geo, at, null, 4000, same, 1e-7, true)) { st.view = was.view; st.root = was.root; st.colorPerm = was.colorPerm; refreshView(m); m.geo._originRel = was.hint; return false; }
  if (st.colorSym === 'star238c') advanceStar238cPerm(st, m.geo, was.view, st.view);
  toldAnew(m, was.view, M);
  expectView(m);
  return true;
}

export function recentre(m) {
  if (m.kind === 'B') return;
  if (m.kind === 'S') { recentreSphere(m.st); return; }
  if (m.kind === 'E') {
    if (m.euclid) { recentreEuclid(m.st); return; }
    const p = modelOf(m.st).pts;
    m.st.view = move(-(p[0][0] + p[1][0] + p[2][0] + p[3][0]) / 4, -(p[0][1] + p[1][1] + p[2][1] + p[3][1]) / 4);
    return;
  }
  // Stand on st.home when defined (e.g., center pair of high-genus trees or non-flat pair of *2223).
  m.st.root = Number.isInteger(m.st.home) && m.st.home >= 0 && m.st.home < m.st.pants.length ? m.st.home : homeRoot(m.st);
  if (m.st.colorSym) m.st.colorPerm = [0, 1, 2];
  centreView(m.st);
  if (!m.st.elementary) reroot(m.st);
  refreshView(m);
  tcStandAgain(m.st, null);
  forgetCam(m);
}
/** The surface as it stands at home. */
export const atHome = (m) => { const home = { ...m, st: { ...m.st } }; recentre(home); return home; };
/** Does the pattern stand as its surface opens, or so near to that (the greatest number of the motion from there)? By whichever tile the picture is told from. */
export function standsAsItOpens(m, near = 1e-6) {
  const { st } = atHome(m);
  return (m.kind === 'H' ? matDiff(mul(m.geo.M[st.root], inv(st.view)), I3) : matDiff(st.view, m.st.view)) < near;
}
/**
 * Invalidate cached viewport tile set after a non-incremental recenter/jump. The epoch goes on by one, with no way back
 * from it (camPrev): the next step makes the camera anew, and a list of tiles that nobody had asked for in between
 * took that step for a step from where it last stood. (Centre and then Play in a print the GPU draws by itself, which
 * asks for no list: the marks the page listed were those of the place before Centre. Found Sat 12 Dec 2026.)
 */
export function forgetCam(m) {
  if (m.geo) { m.geo.cam = null; m.geo.camPrev = null; m.geo.camEpoch = (m.geo.camEpoch || 0) + 1; m.geo._expectedView = null; m.geo._expectedRoot = -1; }
}

// ---- the address: enough to come back to the same shape and the same cuts

/**
 * The address's own names for the ends (single char per end for figure-layout.js layoutToken / layoutFrom).
 */
export function endTokens(m) {
  if (m.kind === 'B' || m.kind === 'S') {
    const n = (m.st.orders || []).length;
    return {
      of: (e) => (e.f !== undefined ? (e.f < 10 ? String(e.f) : String.fromCharCode(90 - (e.f - 10))) : e.x !== undefined ? 'x' : 'a'),
      end: (ch) => {
        if (/^[0-9]$/.test(ch)) return Number(ch) < n ? { f: Number(ch) } : null;
        if (/^[M-Z]$/.test(ch)) { const idx = 10 + (90 - ch.charCodeAt(0)); return idx < n ? { f: idx } : null; }
        if (ch === 'x') return { kind: 'cross', x: 0 };
        return null;
      },
    };
  }
  if (m.kind === 'E') {
    if (!m.euclid) {
      return { of: (e) => (e.f !== undefined ? String(e.f) : 'a'), end: (ch) => (/^[0-3]$/.test(ch) ? { f: Number(ch) } : ch === 'a' && m.st.vis ? { c: 1 } : null) };
    }
    const n = (m.st.orders || []).length;
    return {
      of: (e) => (e.f !== undefined ? String(e.f) : e.c !== undefined ? (e.s === 1 ? String.fromCharCode(64 + e.c) : String.fromCharCode(96 + e.c)) : 'x'),
      end: (ch) => {
        if (/^[0-9]$/.test(ch)) return Number(ch) < n ? { f: Number(ch) } : null;
        if (ch === 'a') return m.st.key === 'o' ? { c: 1, s: 0 } : { c: 1 };
        if (ch === 'A' && m.st.key === 'o') return { c: 1, s: 1 };
        if (ch === 'b' && m.st.key === 'xx') return { c: 2 };
        return null;
      },
    };
  }
  const ids = Object.keys(m.st.cuts).map(Number).sort((a, b) => a - b);
  const letter = new Map(ids.map((id, i) => [id, String.fromCharCode(97 + i)]));
  const n = m.st.orders.length;
  return {
    of: (e) => {
      if (e.f !== undefined) return e.f < 10 ? String(e.f) : String.fromCharCode(90 - (e.f - 10));
      const ch = letter.get(Number(e.c));
      if (!ch) return '';
      return e.s === 1 ? ch.toUpperCase() : ch;
    },
    end: (ch) => {
      if (/^[0-9]$/.test(ch)) return Number(ch) < n ? { f: Number(ch) } : null;
      if (/^[A-Z]$/.test(ch)) {
        const id = ids[ch.charCodeAt(0) - 65], c = id === undefined ? null : m.st.cuts[id];
        if (c && c.vis && c.o !== undefined) return { c: id, s: 1 };
        const fi = 10 + (90 - ch.charCodeAt(0));
        if (fi < n) return { f: fi };
        return null;
      }
      const id = ids[ch.charCodeAt(0) - 97], c = id === undefined ? null : m.st.cuts[id];
      if (!c || !c.vis) return null;
      if (c.o !== undefined) return { c: id, s: 0 };
      return { c: id };
    },
  };
}

/**
 * What is chosen, as an address says it (`s=`): each end by its letter (endTokens), or, where that would not bring it back, by its place in the row of features: '.0', '.1', … A corner of a mirror has no letter, nor has the
 * mirror of a ball, nor either end of a tube. Until Fri 25 Dec 2026 a reload let go of all these, and on a triangle of mirrors it put the scissors away with them.
 */
export function chosenWords(m, sel) {
  const tok = endTokens(m), row = featuresOf(m), is = (a, b) => !!a && keyOf(a) === keyOf(b);
  return sel.map((e) => { const ch = tok.of(e), i = row.findIndex((x) => is(x.end, e)); return is(tok.end(ch), e) ? ch : i >= 0 && i < 36 ? '.' + i.toString(36) : ''; }).join('');
}
/** The ends that such words name, two at the most. */
export function chosenOf(m, words) {
  const tok = endTokens(m), row = featuresOf(m);
  return (String(words).match(/\.?[^.]/g) ?? []).map((w) => (w[0] === '.' ? row[parseInt(w[1], 36)]?.end : tok.end(w))).filter(Boolean).slice(-2);
}

/** The state that a surface opens with, for the last few that were asked for. */
const opened = new Map();
function asOpened(m, k = sigToken(m)) {
  if (!opened.has(k)) { opened.set(k, makeModel(sigOf(m)).st); if (opened.size > 6) opened.delete(opened.keys().next().value); }
  return opened.get(k);
}
/**
 * How the print is wound about the cuts of the shape, as an address says it (`wound=`) where its Lengths and Twists alone would have it otherwise: cut by cut the Twist that each was made with, and ~ behind it where the cut goes over the other of two
 * sides (body-chain.js). '' for every other surface, and for one that nobody has cut.
 */
export const woundWord = (m) => (m.kind !== 'H' || m.st.elementary || wentWord(m) || (hasOwnMap(m.st) && isCutAsOpened(m) ? !isMoved(m.st) : windsItself(m.st, isCutAsOpened(m))) ? '' : windingWord(m.st));
/** Has a hand moved the print on a shape that it knows the winding of? (On oo and ooo as they open a page that has the numbers alone lays it by another map: with a handle 1.6 times as long and half a turn round 28 % of oo showed another place in its link. And one that has read the word, and has no shape yet, says it again) */
const isMoved = ({ cuts }) => Object.values(cuts).some((x) => x.tw0 !== undefined && (x.len0 === undefined || Math.abs(x.tw - x.tw0) > 1e-4 || Math.abs(x.len - x.len0) > 1e-4));
const windingWord = ({ cuts }) => Object.values(cuts).map((x) => (x.tw0 === undefined ? '' : r3(x.tw0) + (x.way < 0 ? '~' : ''))).join('_').replace(/_+$/, '');
/** And as it is read: the cuts of an address are numbered as it lists them. */
function windAs(st, word) {
  String(word || '').split('_').forEach((said, i) => { const [, tw, over] = /^(-?\d{0,2}(?:\.\d+)?)(~?)$/.exec(said) ?? []; if (tw && st.cuts[i + 1]) Object.assign(st.cuts[i + 1], { tw0: Number(tw), way: over ? -1 : 0 }); });
}
const r3 = (x) => String(Math.round(x * 1e3) / 1e3);
/**
 * A cut that is made on a shape that a hand has slid lies where it was the shortest on the shape as that stood, and no numbers tell where that is: 2223, slid by a twentieth of a turn along one cut, joined, and cut across it, had the new cut on its other side in
 * the page of its link half the time, until Thu 31 Dec 2026. So such a cut remembers the way to it, and the address says that (`from=`): the pairs of pants, the cuts and the winding of the shape before it, and the two ends that it was made about; and behind these the
 * same of the shape before that one, where that was cut so too. The page that it opens goes this way once more (body-map.js, wentOn). '' where the shape has no such cut; the last of them has the whole way.
 */
export const wentWord = ({ st }) => Object.values(st.cuts ?? {}).reduce((word, x) => x.from || word, '');
/** (one that nobody has made, and of which no shape has said how it is wound, is as the surface opens: with the Pattern alone in front there is no shape yet) */
const isSlid = (x, opens = {}) => Math.abs(x.tw - (x.tw0 ?? opens.tw)) > 1e-4 || Math.abs(x.len - (x.len0 ?? opens.len)) > 1e-4;
/** Is the surface cut as it opens, wherever its sliders stand? */
const isCutAsOpened = (m) => samePants(m.st.pants, asOpened(m).pants);
/** The cuts that a hand has slid, of the piece that the two are ends of. */
function slidAbout(m, x, y) {
  const { ok, piece, P } = canCut(m.st, x, y), opens = isCutAsOpened(m) ? asOpened(m).cuts : {};
  return ok ? P.list[piece].pants.flatMap((p) => m.st.pants[p]).filter(({ c }) => c !== undefined && isSlid(m.st.cuts[c], opens[c])).map(({ c }) => m.st.cuts[c]) : [];
}
/** Does a hidden cut lean that lies in it? The ways round the two are not as long as each other by twos then (carve.js, Two ways). A cut on its border turns it as it is. */
export const leansAbout = (m, x, y) => slidAbout(m, x, y).some((c) => !c.vis);
/** That word for a cut about x and y of the shape m, that way round them; '' where nothing has been slid in the piece that the two are ends of. (Nor may the shape have been cut before, where there are two ways: which of them is the first goes by the hexagons that it has then. And a longer way is told always) */
function wayTo(m, x, y, other, way) {
  const had = wentWord(m);
  if (!had && way !== -2 && (isCutAsOpened(m) || !way) && !slidAbout(m, x, y).length) return '';
  const [, p, c] = /&p=([^&]*)&c=([^&]*)/.exec(encode(m));
  return [p, c, windingWord(m.st), chosenWords(m, [x, y]) + '~'.repeat(other), ...(had ? [had] : [])].join();
}
/** The shape before that cut of m, and cut(): what the cut makes of it, in the words of m, whose cuts are numbered in the same order. Null where there is no such cut, or the word does not lead to m. */
export function beforeCut(m) {
  const word = wentWord(m), [p, c, wound, s, ...older] = word.split(','), before = word ? decode(`k=${sigToken(m)}&p=${p}&c=${c}&wound=${wound}&from=${older.join()}`) : null, ends = before?.kind === 'H' && s ? chosenOf(before, s) : [];
  if (ends.length !== 2) return null;
  return { before, cut() {
    const after = { ...before };
    try { doCut(after, ...ends, /~*$/.exec(s)[0].length); } catch { return null; }
    const st = cloneState(after.st), ids = Object.keys(m.st.cuts).map(Number), to = new Map(Object.keys(st.cuts).map((id, i) => [Number(id), ids[i]]));
    if (to.size !== ids.length) return null;
    for (const e of st.pants.flat()) if (e.c !== undefined) e.c = to.get(e.c);
    for (const crown of st.crowns) if (crown?.neck) crown.neck = to.get(crown.neck);
    st.cuts = Object.fromEntries(Object.entries(st.cuts).map(([id, x]) => [to.get(Number(id)), x]));
    return { ...after, st, geo: geometry(st) };
  } };
}
/**
 * exact: each Length and Twist to its last digit, as an address has them beside a hand's part and with "Time + Color" (page-address.js). With five places a tile eight units away lay a px beside its place in the page that the address opened, and
 * one twelve away twenty-eight. And which of the copies that are equally near comes first on Unfold's way is told by those digits: with five, and with ten, 3333 had every ninth of them elsewhere there.
 * (One that the surface opens with has its five all the same: it is read as that one, to the last digit. numOf)
 */
export function encode(m, exact = false) {
  const k = sigToken(m), size = exact ? (x, opens) => (x === opens ? num : String)(x) : num;
  if (m.kind === 'B' || m.kind === 'S') return `k=${k}`;
  if (m.kind === 'E') {
    if (m.euclid) return `k=${k}${encodeEuclid(m.st, size)}`;
    return `k=${k}&e=${m.st.pair.join('')}.${m.st.other.join('')}_${size(m.st.len)}_${size(m.st.tw)}_${m.st.vis | 0}`;
  }
  const st = m.st;
  if (st.elementary) return `k=${k}&c=${size(st.cuts[1].len)}_0_1`;
  const ids = Object.keys(st.cuts).map(Number).sort((a, b) => a - b);
  const mark = (q) => (
    q.o !== undefined ? '_o' + q.o
      : q.halfFunnel !== undefined ? '_h' + q.halfFunnel
      : q.mir !== undefined ? '_m' + q.mir
      : q.cross !== undefined ? '_x' + q.cross
      : q.crown !== undefined ? '_c' + q.crown
      : q.arc !== undefined ? '_a' + q.arc
      : ''
  );
  const first = exact ? asOpened(m, k).cuts : {}, c = ids.map((id, i) => `${size(st.cuts[id].len, first[i + 1]?.len)}_${size(st.cuts[id].tw, first[i + 1]?.tw)}_${st.cuts[id].vis | 0}` + mark(st.cuts[id])).join('/');
  const useExtendedP = !!st.mirrorDouble || st.orders.length > 10 || ids.length + (st.corners || []).length > 26;
  let p;
  if (useExtendedP) {
    const idxOf = new Map(ids.map((id, i) => [id, i + 1]));
    const tok = (e) => {
      if (e.f !== undefined) return 'f' + e.f + (e.twin ? 't' : '');
      if (e.k !== undefined) return 'k' + e.k;
      const cid = idxOf.get(e.c) ?? e.c;
      return 'c' + cid + (e.twin ? 't' : e.s === 0 ? 'm' : e.s === 1 ? 'p' : '');
    };
    p = st.pants.map((pp) => pp.map(tok).join('-')).join('.');
  } else {
    const letter = new Map(ids.map((id, i) => [id, String.fromCharCode(97 + i)]));
    p = st.pants.map((pp) => pp.map((e) => (
      e.f !== undefined ? String(e.f)
        : e.k !== undefined ? String.fromCharCode(122 - e.k)
        : e.s === 1 || e.twin ? letter.get(e.c).toUpperCase()
        : letter.get(e.c)
    )).join('')).join('.');
  }
  return `k=${k}&p=${p}&c=${c}`;
}

export function viewToken(m) {
  if (m.kind === 'B') return '';
  if (m.kind === 'S') return viewTokenSphere(m.st);
  if (m.kind === 'E') return viewTokenEuclid(m.st);
  const V = m.st.view;
  if (!V.every(Number.isFinite)) return '';
  const flip = flipOf(V) < 0, P = flip ? mul(V, FLIP_Y) : V;
  const p = posOf(P), d = Math.acosh(Math.max(1, p[2])), phi = d > 1e-9 ? Math.atan2(p[1], p[0]) : 0;
  // (how the tile lies turned: far off, by which way the picture's middle lies from it. By what is left of the view once it is slid home that had no digit any more eleven units on: a link made as deep in a cusp of ∞∞∞ opened turned by up to
  // half a turn, and no swipe up led out. Until Wed 30 Dec 2026)
  const R = d > 8 ? null : mul(inv(mul(rot(phi), tx(d))), P), turn = R ? Math.atan2(R[3], R[0]) : Math.atan2(-P[7], P[6]);
  const finer = (v) => String(Math.round(v * 1e10) / 1e10);
  return `${m.st.root}_${finer(phi)}_${finer(d)}_${finer(turn)}` + (flip ? '_f' : '');
}

export function applyView(m, token) {
  if (m.kind === 'B') return false;
  if (m.kind === 'S') return applyViewSphere(m.st, token);
  if (m.kind === 'E') return applyViewEuclid(m.st, token);
  const t = String(token || '').split('_'), n = t.map(Number);
  const flip = t.length === 5 && t[4] === 'f';
  const canFlip = !!(m.st.B || m.st.X || m.st.mirrorDouble || m.st.elementary === 'f*' || m.st.elementary === 'fx');
  const rootOk = m.st.elementary ? n[0] === 0 : (Number.isInteger(n[0]) && n[0] >= 0 && n[0] < m.st.pants.length);
  if ((t.length !== 4 && !flip) || !n.slice(0, 4).every(Number.isFinite) || !rootOk || !(n[2] >= 0 && n[2] < 40) || (flip && !canFlip)) return false;
  m.st.root = n[0];
  const P = mul(mul(rot(n[1]), tx(n[2])), rot(n[3]));
  const V = flip ? mul(P, FLIP_Y) : P;
  m.st.view = m.st.elementary ? tubeView(m.st, V, flip) : tidyHigh(V);
  refresh(m);
  return true;
}

/**
 * A model from an address, or null if it names none. What nobody can make out beside the name leaves the surface as it opens. (Until Fri 25 Dec 2026 a word of its shape that broke off, e=0 on 2222 or p=1-2 on 3333, took the
 * surface with it, and the page opened its own first one.)
 */
export function decode(text) {
  try {
    const q = new URLSearchParams(String(text || '').replace(/^#/, '')), sig = parseSignature(q.get('k') || '');
    if (!sig.orders) return null;
    try { return modelAt(sig, q); } catch { return makeModel(sig); }
  } catch { return null; }
}
/** A Twist as an address has it, a half at the most. (Of a half a cut leaves a hair more, tree.js, wrapTw: that is its own, for the last digits say in which generators an assignment is told) */
const twistIn = (tw) => (Math.abs(tw) < 0.5 + 1e-9 ? tw : Math.max(-0.5, Math.min(0.5, tw)));
function modelAt(sig, q) {
  const m = makeModel(sig), v = q.get('v');
  if (m.kind === 'H') return decodeHyp(m, sig, q);
  if (m.euclid) { decodeEuclid(m.st, q); return m; }
  const e = m.kind === 'E' && q.get('e');
  if (e) {
    const [who, len, tw, vis] = e.split('_'), [pair, other] = who.split('.').map((s) => [...s].map(Number));
    if ([...pair, ...other].sort().join('') !== '0123') return m;
    Object.assign(m.st, { pair, other, len: Math.max(FLAT_LEN_MIN, Math.min(FLAT_LEN_MAX, Number(len))), tw: twistIn(Number(tw)), vis: Number(vis) | 0, born: Number(vis) | 0 });
    m._rev = (m._rev || 0) + 1;
    if (!Number.isFinite(m.st.len + m.st.tw)) return makeModel(sig);
    recentre(m);
  }
  // (two of the ball's charts have a stand of their own: the view an address gives is told from there)
  if (m.kind === 'S') standSphere(m.st, (q.get('chart') || '').trim().toLowerCase());
  if (v) applyView(m, v);
  return m;
}

function decodeHyp(m, sig, q) {
  const p = q.get('p'), c = q.get('c'), v = q.get('v');
  if (m.st.elementary) {
    const len = c ? Number(c.split('_')[0]) : NaN;
    if (Number.isFinite(len)) m.st.cuts[1].len = Math.max(LEN_FLOOR, Math.min(LEN_CEIL, len));
    refresh(m);
  } else if (p) {
    const st = decodeState(m.st, sig, p, c);
    if (!st) return m;
    windAs(st, q.get('wound'));
    // (the last of the cuts has the way to them)
    if (/^[\w.~/,-]+$/.test(q.get('from') || '')) Object.assign(Object.values(st.cuts).at(-1) ?? {}, { from: q.get('from') });
    m = { kind: 'H', st, geo: geometry(st), _rev: 0 };
  }
  if (!v) return m;
  applyView(m, v);
  if (!placed(m)) { recentre(m); return m; }
  const cuspMax = q.get('chart') === 'uhp' ? CUSP_DEPTH_MAX_UHP : CUSP_DEPTH_MAX;
  for (let k = 0; k < 3 && fence(m, 2.35, 2.35, cuspMax); k++) { if (!m.st.elementary) reroot(m.st, m.geo); refresh(m); }
  return m;
}

/** The state that an address's pairs of pants and cuts describe, or null if they do not fit. `opens` is the state its signature opens with. */
function decodeState(opens, sig, pants, cuts) {
  const F = sig.funnels || 0, X = sig.cross || 0, hf = sig.halfFunnels || 0;
  const md = opens.mirrorDouble || null;
  const st = {
    orders: sig.orders.slice(), H: sig.handles || 0,
    B: hf > 0 ? 1 : F + (sig.mirrors || []).length, F: hf > 0 ? 0 : F, X, halfFunnels: hf,
    mirrorDouble: md, elementary: null,
    ...(sig.colorSym ? { colorSym: sig.colorSym, colorPerm: [0, 1, 2] } : {}),
    corners: [], crowns: [], pants: [], cuts: {},
    root: 0, view: [1, 0, 0, 0, 1, 0, 0, 0, 1], nextCut: 1, born: 0,
  };
  (sig.mirrors || []).forEach((cs, k) => {
    if (cs.length) {
      const idx = hf > 0 ? k : F + k;
      st.crowns[idx] = { neck: 0, corners: cs.map((_, j) => st.corners.length + j) };
      st.corners.push(...cs);
    }
  });
  const list = cuts ? cuts.split(/[,/]/) : [];
  list.forEach((t, i) => decodeCut(st, i + 1, t, opens.cuts[i + 1]));
  // For two-border with 2 crowns, both crowns share neck c1
  if (md === 'two-border' && st.cuts[1]) {
    for (const cr of st.crowns) if (cr && !cr.neck) cr.neck = 1;
  }
  st.nextCut = list.length + 1;
  for (const pp of pants.split('.')) {
    st.pants.push(pp.includes('-') ? pp.split('-').map(decodeEnd) : [...pp].map((ch) => decodeEndChar(st, ch)));
  }
  if (st.pants.some((pp) => pp.length !== 3) || Object.values(st.cuts).some((x) => !Number.isFinite(x.len + x.tw)) || checkState(st)) return null;
  if (md) st.root = opens.root;
  // Keep default home pair when decoded pants match default pants, so reloaded URL centers identically.
  else if (Number.isInteger(opens.home) && opens.home >= 0 && opens.home < st.pants.length && samePants(st.pants, opens.pants)) st.root = opens.home;
  st.home = st.root;
  // (a link to a surface that nobody has cut: tree.js, LONG)
  st.asOpened = samePants(st.pants, opens.pants) && Object.entries(st.cuts).every(([id, c]) => c.len <= LEN_MAX || Math.abs(c.len - opens.cuts[id]?.len) < 1e-4);
  centreView(st);
  reroot(st);
  return st;
}

/** One cut, `len_tw_vis` and then what it is, as `encode` marks it: o handle, h half-funnel, m mirror or funnel, x crosscap, c crown, a arc. first: the cut of that number as the surface opens (numOf). */
function decodeCut(st, id, text, first) {
  const [len, tw, vis, mark] = text.split('_'), [, what, digits] = /^([ohmxca])(\d+)$/.exec(mark || '') || [], k = Number(digits);
  const cut = st.cuts[id] = { len: Math.max(LEN_FLOOR, Math.min(LEN_CEIL, numOf(len, first?.len))), tw: twistIn(numOf(tw, first?.tw)), vis: Number(vis) | 0 };
  if (what === 'h' || what === 'm' || what === 'x') cut.tw = 0;
  if (what === 'o') cut.o = k;
  else if (what === 'h') { cut.halfFunnel = k; cut.mir = k; cut.open = 1; }
  else if (what === 'm') { cut.mir = k; if (k < st.F) cut.open = 1; }
  else if (what === 'x') cut.cross = k;
  else if (what === 'c' && st.crowns[k]) { cut.crown = k; st.crowns[k].neck = id; }
  else if (what === 'a') cut.arc = k;
  if (what === 'a') { if (!st.mirrorDouble) cut.vis = 0; }
  else if (what && (what !== 'c' || cut.crown !== undefined)) cut.vis = Math.max(1, cut.vis);
  st.born = Math.max(st.born, cut.vis);
}

/** An end of a pair of pants in the longer spelling (f3, f3t, k2, c1, c1t, c1m, c1p). */
function decodeEnd(tok) {
  if (/^f\d+t?$/.test(tok)) return tok.endsWith('t') ? { f: Number(tok.slice(1, -1)), twin: 1 } : { f: Number(tok.slice(1)) };
  if (/^k\d+$/.test(tok)) return { k: Number(tok.slice(1)) };
  if (/^c\d+[tmp]?$/.test(tok)) {
    const last = tok[tok.length - 1];
    if (last === 't') return { c: Number(tok.slice(1, -1)), twin: 1 };
    if (last === 'm') return { c: Number(tok.slice(1, -1)), s: 0 };
    if (last === 'p') return { c: Number(tok.slice(1, -1)), s: 1 };
    return { c: Number(tok.slice(1)) };
  }
  throw new Error('decode: bad end token ' + tok);
}

/** An end in the shorter spelling: one character, a digit for a cone point and a letter for a cut or a corner. */
function decodeEndChar(st, ch) {
  if (/[0-9]/.test(ch)) return { f: Number(ch) };
  const id = ch.toLowerCase().charCodeAt(0) - 96;
  if (!st.cuts[id] && ch === ch.toLowerCase() && 122 - ch.charCodeAt(0) < st.corners.length) return { k: 122 - ch.charCodeAt(0) };
  if (st.cuts[id] && st.cuts[id].crown !== undefined) return ch === ch.toLowerCase() ? { c: id } : { c: id, twin: 1 };
  return st.cuts[id] && st.cuts[id].o !== undefined ? { c: id, s: ch === ch.toLowerCase() ? 0 : 1 } : { c: id };
}
