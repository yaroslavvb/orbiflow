// unfold-handle-cell.js — a surface with handles or cross-caps, cut open (unfold-handle.js): its key, its cell and the
// tile of the plane it is (a book of two leaves), the middle lines of its handles, from the mouths of the closed ball out,
// and the cell laid in rings. Pure: no DOM, no WebGL.

import { form, onSheet, mul, apply, inv, matEquals, meet, reflection, rotation, toDisc, toKlein, fromKlein, dist, motionOf, lineThrough, polygonArea, angleAt } from './vendor/folding/hyperbolic/h2.js';
import { tangentialPolygon, rimPoint, towardRim, TIP_DEPTH } from './vendor/folding/hyperbolic/kaleido.js';
import { axesOf } from './vendor/folding/hyperbolic/orbifolds.js';
import { ringPoint, ringTriangles } from './vendor/folding/fan.js';
import { twiceArea } from './vendor/folding/geom.js';
import { tx } from './hyp.js';
import { PI } from './unfold-scene.js';

/** An angle without its whole turns, in (−π, π]. */
export const wrap = (a) => { let x = a % (2 * PI); if (x > PI) x -= 2 * PI; else if (x <= -PI) x += 2 * PI; return x; };

export const HANDLE = Object.freeze({
  depth: 0.27, round: 0.42, hole: 1.8, lean: (48 * PI) / 180, bend: 1.7, round0: 0.4, inward: 0.55, open: 0.5, plump: 0.56, book: 0.6, seconds: 7.6,
  handlesMost: 8, sidesMost: 44, orderMost: 99,
});
/** A handle's middle line is a table of so many steps. */
export const NF = 48;

// ---- the key ---------------------------------------------------------------------------------------------------------
const KEY = /^h:(o+)(x*)((?:(?:\d+|i)(?:\.(?:\d+|i))*)?)((?:\*(?:(?:\d+|i)(?:\.(?:\d+|i))*)?)*)(f*)$/;
const KEY_MIX = /^h:((?:(?:\d+|i)(?:\.(?:\d+|i))*)?)((?:\*(?:(?:\d+|i)(?:\.(?:\d+|i))*)?)*)(f*)(x+)$/;
export const listOrders = (s) => (s ? s.split('.').map((x) => (x === 'i' ? Infinity : Number(x))) : []);
export const lettersOf = (list) => list.map((x) => (x === Infinity ? 'i' : String(x))).join('.');
/** The parts that a key's letters spell. */
const spelled = (handles, cross, cones, mirrors, funnels) => ({
  handles: handles.length,
  ...(cross ? { cross: cross.length } : {}),
  cones: listOrders(cones),
  ...(mirrors ? { mirrors: mirrors.slice(1).split('*').map(listOrders) } : {}),
  ...(funnels ? { funnels: funnels.length } : {}),
});

/** { handles, cones, cross?, mirrors?, funnels? } of a handle key, or null. */
export function handleParts(key) {
  const m = typeof key === 'string' ? KEY.exec(key) : null;
  return m && spelled(m[1], m[2], m[3], m[4], m[5]);
}

/** { handles, cones, cross?, mirrors?, funnels? } of any book-fold key (handles >= 1 or cross >= 1), or null. */
function bookParts(key) {
  const h = handleParts(key), m = !h && typeof key === 'string' ? KEY_MIX.exec(key) : null;
  return h || (m && spelled('', m[4], m[1], m[2], m[3]));
}

const validOrder = (n) => n === Infinity || (Number.isInteger(n) && n >= 2 && n <= HANDLE.orderMost);

/**
 * Is there a cell for these parts? It is not made to say so: the page asks as a name is typed, in the Pattern too. (Whatever fits has its cell: 25,877 names of
 * handles, cross-caps, cones, rims and funnels were tried on Wed 23 Dec 2026.)
 */
function fits(p) {
  if (!p) return false;
  const { handles: g, cones, cross: c = 0, mirrors = [], funnels: f = 0 } = p;
  const mirrorSides = mirrors.reduce((s, ms) => {
    const ax = axesOf(ms)[0];
    return ax ? s + 2 + ax.side.length : Infinity;
  }, 0);
  const deficit = 2 * g - 2 + c + f + mirrors.length
    + cones.reduce((s, n) => s + (n === Infinity ? 1 : 1 - 1 / n), 0)
    + 0.5 * mirrors.reduce((s, cs) => s + cs.reduce((a, x) => a + (x === Infinity ? 1 : 1 - 1 / x), 0), 0);
  return (g >= 1 || c >= 1) && Math.max(g, c, f) <= HANDLE.handlesMost && deficit > 1e-9
    && cones.every(validOrder) && mirrors.every((cs) => cs.every(validOrder))
    && 4 * g + 2 * c + 2 * f + cones.length + mirrorSides <= HANDLE.sidesMost;
}

const worlds = new Map();
function buildCachedBookWorld(key, parts) {
  if (worlds.has(key)) return worlds.get(key);
  let W = null;
  try { W = fits(parts) ? makeWorld(key, parts) : null; } catch { W = null; }
  worlds.set(key, W);
  return W;
}

/** The geometry of a handle key (made once), or null: the cell, the tile, the mouths. */
export function handleWorld(key) {
  const parts = handleParts(key);
  return parts ? buildCachedBookWorld(key, parts) : null;
}

/** The geometry of any book-fold key (handles >= 1 or cross >= 1), or null. */
export function bookWorld(key) {
  const parts = bookParts(key);
  return parts ? buildCachedBookWorld(key, parts) : null;
}

export const canUnfoldBook = (key) => fits(bookParts(key));

/** The key of a book-fold surface with signature `sig` (handles >= 1, or cross >= 1 with g === 0), or null. */
export function bookUnfoldKey(sig) {
  if (!sig || sig.bad || sig.trivial || sig.halfFunnels || sig.frieze || sig.rosette) return null;
  const g = sig.handles | 0, c = sig.cross | 0, f = sig.funnels | 0, orders = sig.orders || [], mirrors = sig.mirrors || [];
  if (!(g >= 1 || c >= 1) || c < 0 || f < 0) return null;
  if (!orders.every(validOrder) || !mirrors.every((cs) => Array.isArray(cs) && cs.every(validOrder))) return null;
  const rim = lettersOf(orders) + mirrors.map((cs) => '*' + lettersOf(cs)).join('') + 'f'.repeat(f), x = 'x'.repeat(c);
  const key = 'h:' + (g >= 1 ? 'o'.repeat(g) + x + rim : rim + x);
  return canUnfoldBook(key) ? key : null;
}

/**
 * The key of a handle surface with signature `sig` (model.js, sigOf), or null: no handle, half-funnels, flat torus,
 * or non-symmetric mirror corners. Covers handles with optional cross-caps, funnels, symmetric mirrors, cones, and cusps.
 */
export const handleUnfoldKey = (sig) => (sig && (sig.handles | 0) >= 1 ? bookUnfoldKey(sig) : null);

export const canUnfoldHandle = (key) => typeof key === 'string' && key.charCodeAt(0) === 104 && key.charCodeAt(2) === 111 && fits(handleParts(key));

// ---- the cell and the tile ---------------------------------------------------------------------------------------------
const MIRROR_Y = Object.freeze(reflection([1, 0, 0]));       // the reflection in the y axis: the hinge's
const flipX = (p) => [-p[0], p[1], p[2]];                    // (and a point's image by it)

export const isMouth = (sd) => sd.type === 'cuff' || sd.type === 'cross';
const isOpen = (sd) => sd.type === 'open';
const isMirror = (sd) => sd.type === 'mirror';
/** Does the side sd, beside the hinge and square to it (st: the order of the corner between them), run on into its own mirror image. */
const canMerge = (sd, st) => st === 2 && (sd.type === 'cuff' || sd.type === 'open' || sd.type === 'mirror');
export const CROSSCAP_THB = 0.48, CROSSCAP_DOUBLE_FROM = 0.97;

/**
 * The sides of the cell round its rim, counter-clockwise (matching figure.js): handles (cuff a, inner, cuff b, outer),
 * cones/cusps (outer), funnels (open, outer), mirrors (mirror sides from Q to P, outer), cross-caps (cross, outer).
 * Pure handle+cone surfaces (`legacy`) keep the cone-before-handle order so their tiles and prints stay identical.
 * mirrorAxes: the axis each mirror is cut along: the first that axesOf finds, or the one that the parts name themselves (`axes`:
 * skin-ball.js, whose cell only has to have as many corners as the mirror). Null for a mirror with none.
 */
function rimSides(parts, legacy) {
  const g = parts.handles | 0, c = parts.cross || 0, cones = parts.cones || [], f = parts.funnels || 0, mirrors = parts.mirrors || [];
  const sides = [], mirrorAxes = parts.axes || mirrors.map((cs) => axesOf(cs)[0]), side = (type, unit, role, start = 2, more = null) => sides.push({ type, start, cone: -1, unit, role, ...more });
  if (!mirrorAxes.every(Boolean)) return null;
  const spikes = () => cones.forEach((n, i) => side('outer', -1, '', n, { cone: i }));
  if (legacy && !c && !f) spikes();
  for (let u = 0; u < g; u++) { side('cuff', u, 'a'); side('inner', u, ''); side('cuff', u, 'b'); side('outer', u, ''); }
  if (!legacy || c || f) spikes();
  for (let j = 0; j < f; j++) { side('open', g + j, 'f'); side('outer', g + j, ''); }
  mirrorAxes.forEach((ax, r) => {
    const unit = g + f + r, half = (n) => (n > 2 ? n / 2 : 0);
    side('mirror', unit, 'm', ax.q, { mirror: r, cornerOrder: half(ax.q) });
    for (const n of ax.side) side('mirror', unit, 'm', n, { mirror: r, cornerOrder: n });
    side('outer', unit, '', ax.p, { cornerOrder: half(ax.p) });
  });
  for (let j = 0; j < c; j++) { side('cross', g + f + mirrors.length + j, 'x'); side('outer', g + f + mirrors.length + j, ''); }
  return { sides, mirrorAxes };
}
/** The outer side a surface with no handle is hinged along: one between two corners of the plane, beside sides that run on over it. −1: none. */
function bestHinge(sides, ideal) {
  const k = sides.length;
  let best = -1, most = -Infinity;
  for (let s = 0; s < k; s++) {
    if (sides[s].type !== 'outer') continue;
    const sp = sides[(s + k - 1) % k], sn = sides[(s + 1) % k];
    let score = (!ideal[s] ? 50 : 0) + (!ideal[(s + 1) % k] ? 50 : 0);
    if (canMerge(sp, sides[s].start)) score += 20;
    if (canMerge(sn, sn.start)) score += 20;
    if (sp.type !== 'cross') score += 10;
    if (sn.type !== 'cross') score += 10;
    if (score > most) { most = score; best = s; }
  }
  return best;
}
/** Each cut's partner, set in place: the edge the copy across this one touches us with. Wv: the tile's corners. */
function pairCuts(edges, Wv) {
  const ne = edges.length, cuts = edges.map((_, e) => e).filter((e) => edges[e].kind === 'cut');
  const mid = (e) => { const a = Wv[e], b = Wv[(e + 1) % ne]; return onSheet([a[0] + b[0], a[1] + b[1], a[2] + b[2]]); };
  for (const e of cuts) {
    const back = inv(edges[e].g), m = apply(back, mid(e));
    const nearest = (among) => {
      let best = -1, bd = Infinity;
      for (const f of among) { const d = dist(m, mid(f)); if (d < bd) { bd = d; best = f; } }
      return { best, bd };
    };
    const { best } = nearest(cuts.filter((f) => matEquals(edges[f].g, back, 1e-3))), any = best < 0 ? nearest(cuts) : null;
    edges[e].partner = !any ? best : any.bd >= 2e-2 ? -1 : any.best;
  }
}

/**
 * The cell's openings: the mouths of its handles and cross-caps, its funnels' waists and its mirrors' rims, each where it lies in the
 * cell and, by Rc, in the picture of the closed ball; and how deep a strip along each of them reaches into the cell.
 */
function openingsOf({ k, sides, normals: N, verts: V, rho }, Rc, mirrors, mirrorAxes) {
  const mouths = [], funnels = [], mirrorList = [], lenOf = (s) => dist(V[s], V[(s + 1) % k]);
  for (let s = 0; s < k; s++) {
    if (isOpen(sides[s])) {
      const va = V[s], vb = V[(s + 1) % k], mid = onSheet([va[0] + vb[0], va[1] + vb[1], va[2] + vb[2]]);
      const da = toDisc(apply(Rc, va)), db = toDisc(apply(Rc, vb)), md = toDisc(apply(Rc, mid));
      funnels.push({ index: funnels.length, side: s, unit: sides[s].unit, n: N[s], va, vb, len: lenOf(s), mid, midDisc: md, azA: Math.atan2(da[1], da[0]), azB: Math.atan2(db[1], db[0]) });
      continue;
    }
    if (!isMouth(sides[s])) continue;
    const a = sides[s].role === 'a', Pin = a ? V[(s + 1) % k] : V[s], Pout = a ? V[s] : V[(s + 1) % k];
    mouths.push({ index: mouths.length, side: s, type: sides[s].type, unit: sides[s].unit, role: sides[s].role, n: N[s], Pin, Pout, len: lenOf(s), mid: onSheet([Pin[0] + Pout[0], Pin[1] + Pout[1], Pin[2] + Pout[2]]) });
  }
  for (let r = 0; r < mirrors.length; r++) {
    const ms = [];
    for (let s = 0; s < k; s++) if (sides[s].type === 'mirror' && sides[s].mirror === r) ms.push(s);
    const firstSide = ms[0], lastSide = ms[ms.length - 1], va = V[firstSide], vb = V[(lastSide + 1) % k];
    const da = toDisc(apply(Rc, va)), db = toDisc(apply(Rc, vb));
    const partsM = ms.map((s, idx) => ({ side: s, n: N[s], va: V[s], vb: V[(s + 1) % k], len: lenOf(s), s0: idx / ms.length, s1: (idx + 1) / ms.length }));
    const mMid = partsM[partsM.length >> 1], mp = onSheet([mMid.va[0] + mMid.vb[0], mMid.va[1] + mMid.vb[1], mMid.va[2] + mMid.vb[2]]);
    mirrorList.push({
      index: r, unit: sides[firstSide].unit, sides: ms, firstSide, lastSide, parts: partsM,
      va, vb, midDisc: toDisc(apply(Rc, mp)), azA: Math.atan2(da[1], da[0]), azB: Math.atan2(db[1], db[0]),
      ax: mirrorAxes[r], corners: mirrors[r],
    });
  }
  const depth = HANDLE.depth * Math.min(...mouths.map((m) => m.len));
  const fDepth = funnels.length ? Math.min(0.35 * rho, 0.35 * Math.min(...funnels.map((fn) => Math.min(lenOf((fn.side + k - 1) % k), lenOf((fn.side + 1) % k))))) : 0;
  const mDepth = mirrorList.length ? Math.min(0.35 * rho, 0.35 * Math.min(...mirrorList.map((mr) => Math.min(lenOf((mr.firstSide + k - 1) % k), lenOf((mr.lastSide + 1) % k))))) : 0;
  return { mouths, funnels, mirrorList, depth, fDepth, mDepth };
}
/**
 * The tile's corners: the cell's off the hinge (and those of the hinge that no side runs on over), then their mirror images. VA, xiA: the
 * cell's in the tile's frame. -> { spec, straight: the sides at both ends of the hinge run on over it }
 */
function tileCorners({ k, sides, hinge, ideal: idealCell }, VA, xiA) {
  const at = (i) => ((hinge + i) % k + k) % k;
  const mergePrev = canMerge(sides[at(k - 1)], sides[hinge].start);
  const mergeNext = canMerge(sides[at(1)], sides[at(1)].start);
  // (i: the cell's corner, counted from the hinge; side: the cell's side that leaves it; over: the corner's mirror image)
  const spec = [], corner = (i, side, over, mirrored, merged) => {
    const v = VA[at(i)], xi = xiA[at(i)];
    spec.push({ v: over ? flipX(v) : v, ideal: idealCell[at(i)], xi: over && xi ? flipX(xi) : xi, side: at(side), mirrored, merged });
  };
  if (!mergeNext) corner(1, 1, false, false, false);
  for (let i = 2; i <= k - 2; i++) corner(i, i, false, false, false);
  corner(k - 1, k - 1, false, false, mergePrev);
  if (!mergePrev) corner(0, k - 1, false, true, false);
  for (let i = k - 1; i >= 3; i--) corner(i, i - 1, true, true, false);
  corner(2, 1, true, !mergeNext, mergeNext);
  return { spec, straight: mergePrev && mergeNext };
}
/**
 * The tile's edges, one for each of its corners (spec), with the element that has the copy across it (g); and the handles' sides (units). A, NA:
 * the tile's frame, and the cell's normals in it; g, f, nm: how many handles, funnels and mirrors there are.
 */
function tileEdges({ k, sides, touch }, spec, A, NA, { g, f, nm }) {
  const RS = NA.map((n) => reflection(n));
  // the axis of each handle: the line through the middle of the circle and the middle of the stretch under it
  const axis = [], unitOf = [];
  for (let u = 0; u < g; u++) {
    const inner = sides.findIndex((s) => s.type === 'inner' && s.unit === u);
    axis.push(reflection(apply(A, lineThrough([0, 0, 1], touch[inner]))));
    unitOf.push({ inner, a: (inner + k - 1) % k, b: (inner + 1) % k });
  }
  // the perpendicular bisector of each cross-cap mouth (its touch point is its midpoint, since both corners are pi/2)
  const crossBisector = new Map();
  for (let s = 0; s < k; s++) if (sides[s].type === 'cross') crossBisector.set(s, reflection(apply(A, lineThrough([0, 0, 1], touch[s]))));
  const conj = (m) => mul(MIRROR_Y, mul(m, MIRROR_Y));
  // the colour of a cut, one for each closed curve the surface is cut along: the first handle's cuff 0, the rim 1,
  // then each handle's cuff and the stretch under it, then each cross-cap.
  const hueOf = (s) => (sides[s].type === 'outer' ? (g ? 1 : 0) : sides[s].type === 'cross' ? (g ? g + sides[s].unit - f - nm : 1 + sides[s].unit - f - nm) : sides[s].unit === 0 ? 0 : 2 * sides[s].unit + (sides[s].type === 'cuff' ? 0 : 1));
  const pairOf = (s) => {                                       // the copy across the cell's own side s
    const sd = sides[s];
    if (sd.type === 'mirror') return RS[s];
    if (sd.type === 'cross') return mul(mul(RS[s], crossBisector.get(s)), MIRROR_Y);
    if (sd.type !== 'cuff') return mul(RS[s], MIRROR_Y);
    return mul(RS[s], axis[sd.unit]);
  };
  const edges = [];
  for (let e = 0; e < spec.length; e++) {
    const { side: s, mirrored, merged } = spec[e];
    const sd = sides[s], isOp = isOpen(sd), isMir = isMirror(sd), isCross = sd.type === 'cross';
    const gm = isOp ? null : mirrored ? conj(pairOf(s)) : pairOf(s);
    const normal = mirrored ? flipX(NA[s]) : NA[s].slice();
    edges.push({
      g: gm, kind: isOp ? 'open' : isMir ? 'mirror' : 'cut', motion: isOp ? { kind: 'open' } : motionOf(gm),
      partner: isOp || isMir ? e : -1, cls: isOp || isMir ? -1 : sd.type === 'cuff' ? 0 : isCross ? 2 : 1,
      hue: isOp || isMir ? -1 : hueOf(s), normal, flip: isCross || isMir ? 1 : 0,
      side: s, mirrored, merged, type: sd.type, unit: sd.unit, ...(isMir ? { mirror: sd.mirror } : {}),
    });
  }
  return { edges, units: unitOf };
}
/** The puff of the closed ball over a point of the cell: 0 on the rim's outer and inner stretches, open at mouths, mirrors, and funnel waists. */
function puffOver({ k, sides, normals: N, verts: V }) {
  const seams = [];
  for (let s = 0; s < k; s++) if (!isMouth(sides[s]) && !isOpen(sides[s]) && !isMirror(sides[s])) seams.push({ n: N[s], far: Math.max(...V.map((v) => Math.asinh(Math.max(0, form(v, N[s]))))) });
  return (u) => {
    let h = 1;
    for (const s of seams) { const d = Math.asinh(form(u, s.n)); if (!(d > 0)) return 0; h *= Math.sqrt(d / s.far); }
    return h;
  };
}

export function makeWorld(key, parts) {
  const g = parts.handles | 0, c = parts.cross || 0, cones = parts.cones || [], nc = cones.length, f = parts.funnels || 0, mirrors = parts.mirrors || [];
  // (a cell made for a figure, whose parts name the mirrors' axes even where there are none, has its ends in the figure's order)
  const legacy = !parts.axes && g >= 1 && !mirrors.length && cones.every(Number.isFinite), rim = rimSides(parts, legacy);
  if (!rim) return null;
  const { sides, mirrorAxes } = rim, k = sides.length, poly = tangentialPolygon(sides.map((s) => s.start)), rho = poly.inradius, N = poly.normals;
  const idealCell = sides.map((s) => s.start === Infinity), hasIdeal = idealCell.some(Boolean);
  const xiCell = N.map((n, i) => (idealCell[i] ? rimPoint(N[(i + k - 1) % k], n) : null));
  const V = N.map((n, i) => (idealCell[i] ? towardRim([0, 0, 1], xiCell[i], TIP_DEPTH) : meet(N[(i + k - 1) % k], n)));
  const VK = V.map((v) => toKlein(v));
  const ch = Math.cosh(rho), sh = Math.sinh(rho);
  // where each side touches the circle: its direction from the middle, and the point
  const psi = N.map((n) => Math.atan2(-n[1], -n[0])), touch = psi.map((a) => [sh * Math.cos(a), sh * Math.sin(a), ch]);
  const hinge = g < 1 ? bestHinge(sides, idealCell) : legacy && !c && !f ? nc + 1 : 1;
  if (hinge < 0) return null;
  // the tile's frame: the hinge on the y axis, where it touches the circle at the origin, the cell to its left
  const A = mul(tx(-rho), rotation(-psi[hinge])), Rc = rotation(-psi[hinge]);
  const VA = V.map((v) => apply(A, v)), NA = N.map((n) => apply(A, n));
  const xiA = xiCell.map((x) => { if (!x) return null; const p = apply(A, x); return [p[0] / p[2], p[1] / p[2], 1]; });
  const cell = { k, sides, normals: N, verts: V, VK, rho, psi, touch, hinge, depth: 0, ideal: idealCell, hasIdeal, xi: xiCell };
  const { mouths, funnels, mirrorList, depth, fDepth, mDepth } = openingsOf(cell, Rc, mirrors, mirrorAxes);
  cell.depth = depth;
  const { spec, straight } = tileCorners(cell, VA, xiA);
  const ne = spec.length, Wv = spec.map((q) => (q.ideal ? towardRim([0, 0, 1], q.xi, TIP_DEPTH) : q.v));
  const { edges, units } = tileEdges(cell, spec, A, NA, { g, f, nm: mirrors.length });
  pairCuts(edges, Wv);
  const idealD = spec.map((q) => q.ideal), xiD = spec.map((q) => q.xi), cuspedD = idealD.some(Boolean);
  const angles = (!cuspedD && straight)
    ? Wv.map((w, i) => angleAt(Wv[(i + ne - 1) % ne], w, Wv[(i + 1) % ne]))
    : Wv.map((_, i) => (idealD[i] ? 0 : Math.acos(Math.max(-1, Math.min(1, -form(edges[(i + ne - 1) % ne].normal, edges[i].normal))))));
  const centre = [0, 0, 1];
  const body = cuspedD ? Math.max(rho, ...Wv.filter((_, i) => !idealD[i]).map((w) => dist(centre, w))) : 0;
  const O = { id: key, ...(f ? { opened: true } : {}) };
  const D = {
    O, seed: centre, poly: Wv.map((w) => toKlein(w)), verts: Wv, edges, angles,
    area: polygonArea(angles), centre, radius: Math.max(...Wv.map((w) => dist(centre, w))),
    ...(cuspedD ? { cusped: true, ideal: idealD, xi: xiD, body } : {}),
    contains(p, eps = 1e-9) { for (const e of edges) if (form(p, e.normal) < -eps) return false; return true; },
  };
  const profile = puffOver(cell);
  const crosses = mouths.filter((m) => m.type === 'cross');
  const W = { key, parts, cell, sides, mouths, crosses, funnels, mirrors: mirrorList, units, depth, fDepth, mDepth, rho, A, Rc, VA, NA, D, O, profile, H: 0, height: null, shape: shapeOf(g, c, cones, f, mirrors.length) };
  // the puff's top is the ball's: `plump` inradii over the paper (a coarse fan's points find the profile's own top)
  const F = fan(W, 18);
  let top = 0;
  for (let v = 0; v < F.count; v++) top = Math.max(top, profile(fromKlein(F.P[2 * v], F.P[2 * v + 1])));
  W.H = top > 0 ? (HANDLE.plump * rho) / top : 0;
  W.height = (u) => W.H * profile(u);
  designHandles(W);
  return W;
}
const shapeOf = (g, c, cones, f = 0, nm = 0) => {
  const parts = [];
  if (g) parts.push(g === 1 ? 'a handle' : g + ' handles');
  if (c) parts.push(c === 1 ? 'a cross-cap' : c + ' cross-caps');
  if (f) parts.push(f === 1 ? 'a funnel' : f + ' funnels');
  if (nm) parts.push(nm === 1 ? 'a mirror' : nm + ' mirrors');
  const fin = cones.filter(Number.isFinite).length, cusp = cones.length - fin;
  if (fin) parts.push(fin === 1 ? 'a spike' : fin + ' spikes');
  if (cusp) parts.push(cusp === 1 ? 'a cusp' : cusp + ' cusps');
  return 'ball with ' + (parts.length <= 2 ? parts.join(' and ') : parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1]);
};

// ---- the handles' middle lines, in the picture of the closed ball -----------------------------------------------------
// The closed ball is seen from its own middle: a point u of the cell lies at toDisc(Rc u) (Rc: the turn that brings
// the hinge to the right), lifted off the paper by its puff. There every handle is its own mirror image in its axis.
/** A mouth's strip: the point of its middle line at the depth d, where it lies in the picture and which way out is. */
export function stripAt(W, M, d, out) {
  const cd = Math.cosh(d), sd = Math.sinh(d), m = M.mid, n = M.n, R = W.Rc;
  const px = cd * m[0] + sd * n[0], py = cd * m[1] + sd * n[1], pw = cd * m[2] + sd * n[2];
  const tx = -(sd * m[0] + cd * n[0]), ty = -(sd * m[1] + cd * n[1]), tw = -(sd * m[2] + cd * n[2]);
  const qx = R[0] * px + R[1] * py, qy = R[3] * px + R[4] * py, ux = R[0] * tx + R[1] * ty, uy = R[3] * tx + R[4] * ty, kk = 1 / (1 + pw);
  out.x = qx * kk; out.y = qy * kk;
  const dx = ux * kk - qx * tw * kk * kk, dy = uy * kk - qy * tw * kk * kk;
  out.al = Math.atan2(dy, dx); out.v = Math.hypot(dx, dy);
  return out;
}
function designHandles(W) {
  const { cell, mouths, depth } = W, tmp = { x: 0, y: 0, al: 0, v: 0 };
  const disc = (u) => toDisc(apply(W.Rc, u));
  for (const M of mouths) {
    M.c0x = new Float64Array(NF + 1); M.c0y = new Float64Array(NF + 1); M.a0 = new Float64Array(NF + 1); M.k0 = new Float64Array(NF + 1);
    for (let i = 0; i <= NF; i++) {
      const f = i / NF, d = depth * (1 - f) * (1 - f);
      stripAt(W, M, d, tmp);
      M.c0x[i] = tmp.x; M.c0y[i] = tmp.y; M.k0[i] = tmp.v * 2 * depth * (1 - f);
      M.a0[i] = i ? M.a0[i - 1] + wrap(tmp.al - M.a0[i - 1]) : tmp.al;
    }
    const qi = disc(M.Pin), qo = disc(M.Pout), wx = qo[0] - qi[0], wy = qo[1] - qi[1];
    M.foot = Math.hypot(wx, wy);
    // (which way round the outer side lies from the way out)
    M.sN = Math.cos(M.a0[0]) * wy - Math.sin(M.a0[0]) * wx >= 0 ? 1 : -1;
    M.r = (HANDLE.round * M.foot) / 2;
  }
  for (let u = 0; u < W.units.length; u++) {
    const U = W.units[u], Ma = mouths.find((m) => m.side === U.a), Mb = mouths.find((m) => m.side === U.b);
    const ang = cell.psi[U.inner] - cell.psi[cell.hinge], o = [Math.cos(ang), Math.sin(ang)];
    const P0 = [Ma.c0x[0], Ma.c0y[0]], P3 = [Mb.c0x[0], Mb.c0y[0]];
    let ex = [P3[0] - P0[0], P3[1] - P0[1]];
    const along = ex[0] * o[0] + ex[1] * o[1];
    ex = [ex[0] - along * o[0], ex[1] - along * o[1]];
    const al = Math.hypot(ex[0], ex[1]) / 2;
    ex = [ex[0] / (2 * al), ex[1] / (2 * al)];
    const Ou = [(P0[0] + P3[0]) / 2, (P0[1] + P3[1]) / 2];
    const na = [Math.cos(Ma.a0[0]), Math.sin(Ma.a0[0])];
    const gam = Math.atan2(-(na[0] * ex[0] + na[1] * ex[1]), na[0] * o[0] + na[1] * o[1]);
    const gu = Math.min(gam, HANDLE.lean), r = (Ma.r + Mb.r) / 2;
    const kap = (1 + Math.sin(gu)) / Math.cos(gu), yb = Math.tanh(W.rho / 2) - (Ou[0] * o[0] + Ou[1] * o[1]);
    // The middle line of half a, in the handle's own axes (x from a's foot toward b's, y along the axis): it sets
    // out from the foot's middle at the angle gu off the axis (the foot's own way out is at gam: where gam is more,
    // the tube leaves its mouth at a slant, as a tube may leave a wall), goes straight for S, and turns with the
    // radius R2 until it runs across the axis at the height Ha.
    const inward = HANDLE.inward * Math.max(0, (Ma.foot + Mb.foot) / 4 - r);
    let Ha = Math.max(yb + HANDLE.hole * 2 * r + r + inward, al * kap), S = 0, R2 = 0;
    for (let it = 0; it < 60; it++) {
      S = Math.max(0, (Ha - al * kap) / (Math.cos(gu) + Math.sin(gu) * kap)); R2 = (al + S * Math.sin(gu)) / Math.cos(gu);
      if (R2 - inward >= HANDLE.bend * r) break;
      Ha *= 1.06;
    }
    const len2 = R2 * (PI / 2 + gu), L = S + len2, phi1 = PI / 2 + gu;
    const local = (s, out) => {
      if (s <= S) { out[0] = -al + s * Math.cos(phi1); out[1] = s * Math.sin(phi1); out[2] = phi1; return out; }
      const p = phi1 - (s - S) / R2;
      out[0] = -al + S * Math.cos(phi1) + R2 * (Math.sin(phi1) - Math.sin(p)); out[1] = S * Math.sin(phi1) + R2 * (Math.cos(p) - Math.cos(phi1)); out[2] = p;
      return out;
    };
    const q = [0, 0, 0];
    for (const [M, sgn] of [[Ma, 1], [Mb, -1]]) {
      const f64 = () => new Float64Array(NF + 1);
      M.p1x = f64(); M.p1y = f64(); M.a1 = f64(); M.L = L;
      for (let i = 0; i <= NF; i++) {
        local((i / NF) * L, q);
        const x = sgn * q[0], y = q[1], hx = sgn * Math.cos(q[2]), hy = Math.sin(q[2]);
        M.p1x[i] = Ou[0] + x * ex[0] + y * o[0]; M.p1y[i] = Ou[1] + x * ex[1] + y * o[1];
        const raw = Math.atan2(hx * ex[1] + hy * o[1], hx * ex[0] + hy * o[0]);
        M.a1[i] = i ? M.a1[i - 1] + wrap(raw - M.a1[i - 1]) : M.a0[0] + wrap(raw - M.a0[0]);
      }
      M.T0x = f64(); M.T0y = f64(); M.T1x = f64(); M.T1y = f64();
      M.Cx = f64(); M.Cy = f64(); M.al = f64(); M.at = -1;
      lineAt(M, 0, M.T0x, M.T0y, null);
      lineAt(M, 1, M.T1x, M.T1y, null);
    }
    U.apex = [Ou[0] + Ha * o[0], Ou[1] + Ha * o[1]]; U.r = r; U.o = o; U.gamma = gam; U.lean = gam - gu; U.R2 = R2; U.len = L; U.height = Ha;
    Ma.r = Mb.r = r; Ma.inward = Mb.inward = inward;
  }
  for (const M of W.crosses) {
    const f64 = () => new Float64Array(NF + 1);
    const aFoot = M.a0[0], cx0 = M.c0x[0], cy0 = M.c0y[0], ca0 = Math.cos(aFoot), sa0 = Math.sin(aFoot);
    const L = Math.hypot(M.c0x[NF] - cx0, M.c0y[NF] - cy0);
    M.p1x = f64(); M.p1y = f64(); M.a1 = f64(); M.L = L; M.inward = 0;
    for (let i = 0; i <= NF; i++) {
      const f = i / NF;
      M.p1x[i] = cx0 + f * L * ca0; M.p1y[i] = cy0 + f * L * sa0; M.a1[i] = aFoot;
    }
    M.T0x = f64(); M.T0y = f64(); M.T1x = f64(); M.T1y = f64();
    M.Cx = f64(); M.Cy = f64(); M.al = f64(); M.at = -1;
    lineAt(M, 0, M.T0x, M.T0y, null);
    lineAt(M, 1, M.T1x, M.T1y, null);
    const thB = CROSSCAP_THB, R_cap = M.r / Math.sin(thB), H_cap = 0.95 * M.r, k_cap = 0.56 * M.r;
    const axBase = R_cap * (1 - Math.cos(thB)) + H_cap;
    M.cross = { thB, R_cap, H_cap, k_cap, dir: [ca0, sa0], axMin: axBase - k_cap, axMax: axBase + k_cap };
  }
}
/** A half handle's middle line when the share e of it is out: the trapezoid sums of its heading and pace. */
function lineAt(M, e, X, Y, A) {
  let ax = M.a0[0] + e * (M.a1[0] - M.a0[0]), kx = (1 - e) * M.k0[0] + e * M.L;
  X[0] = M.c0x[0]; Y[0] = M.c0y[0];
  if (A) A[0] = ax;
  for (let i = 1; i <= NF; i++) {
    const a = M.a0[i] + e * (M.a1[i] - M.a0[i]), kk = (1 - e) * M.k0[i] + e * M.L;
    X[i] = X[i - 1] + (0.5 / NF) * (kx * Math.cos(ax) + kk * Math.cos(a));
    Y[i] = Y[i - 1] + (0.5 / NF) * (kx * Math.sin(ax) + kk * Math.sin(a));
    if (A) A[i] = a;
    ax = a; kx = kk;
  }
}
export function setHandles(W, e) {
  for (const M of W.mouths) {
    if (M.at === e) continue;
    M.at = e;
    lineAt(M, e, M.Cx, M.Cy, M.al);
    for (let i = 0; i <= NF; i++) {
      M.Cx[i] += (1 - e) * (M.c0x[i] - M.T0x[i]) + e * (M.p1x[i] - M.T1x[i]);
      M.Cy[i] += (1 - e) * (M.c0y[i] - M.T0y[i]) + e * (M.p1y[i] - M.T1y[i]);
    }
  }
}

// ---- the mesh --------------------------------------------------------------------------------------------------------
export const alongSide = (x) => (1 - Math.cos(PI * x)) / 2;

/** The cell in N rings (fan.js): ring j at the share frac[j] of the way out to rimFn(side, share of it), with room for `extra` points after its own. */
export function buildFanMesh(k, N, frac, rimFn, extra) {
  const count = 1 + (k * N * (N + 1)) / 2, P = new Float64Array(2 * (count + extra)), id = ringPoint(k);
  for (let j = 1; j <= N; j++) for (let i = 0; i < k; i++) for (let m = 0; m < j; m++) {
    const q = rimFn(i, alongSide(m / j)), r = frac[j], o = 2 * id(j, i, m);
    P[o] = r * q[0]; P[o + 1] = r * q[1];
  }
  const tri = [];
  const add = (a, b, c) => {
    if (twiceArea(P, a, b, c) >= 0) tri.push(a, b, c); else tri.push(a, c, b);
  };
  for (const [a, b, c] of ringTriangles(k, N)) add(a, b, c);
  return { count, P, tri, id, add };
}

export function fan(W, N, extraVerts = 0, useXi = false) {
  const { cell } = W, k = cell.k, VK = cell.VK, kr = Math.tanh(cell.rho), frac = new Float64Array(N + 1), pc = Math.tanh(cell.rho / 2);
  const vtx = (i) => (useXi && cell.ideal && cell.ideal[i] ? [cell.xi[i][0], cell.xi[i][1]] : VK[i]);
  for (let j = 0; j <= N; j++) { const p = pc * (j / N); frac[j] = j === N ? 1 : (2 * p) / (1 + p * p) / kr; }
  return buildFanMesh(k, N, frac, (i, s) => {
    const a = vtx(i), b = vtx((i + 1) % k);
    return [a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1])];
  }, extraVerts);
}
