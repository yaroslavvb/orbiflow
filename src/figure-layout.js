// figure-layout.js — the layout: a tree of pieces hung on their cuts (its shape is at the head of figure.js), made from
// a view of the model, mixed on the way to another, and written into an address.

import { clamp, lerp } from './gl-math.js';
import { V, I3, perp, slerp, carry, childFrame, placeHomes, relax, mobOf } from './figure-homes.js';
import { TAU, wrapPi, keyOf, bodyR, rhoOf, isCrossEnd, footOf } from './figure-sizes.js';

export const cutMap = (view) => Object.fromEntries((view && view.cuts ? view.cuts : []).map((c) => [c.id, c]));
const copyOf = (x) => (x && typeof x === 'object' ? { ...x } : x), copiesOf = (xs) => (Array.isArray(xs) ? xs.map(copyOf) : xs);
const cloneSpec = (s) => (s ? {
  ...s, corners: Array.isArray(s.corners) ? s.corners.slice() : s.corners, halfFunnels: copiesOf(s.halfFunnels), interiorCones: copiesOf(s.interiorCones), arcs: copiesOf(s.arcs), cones: copiesOf(s.cones),
  boundary: Array.isArray(s.boundary) ? s.boundary.map((x) => ({ ...x })) : s.boundary,
} : null);
/** (vectors are never changed in place, so a copy of a layout may share them) */
export const cloneLayout = (L) => ({ root: L.root, next: L.next, pieces: Object.fromEntries(Object.entries(L.pieces).map(([id, p]) => [id, { ...p, ends: p.ends.map((e) => ({ ...e })), ...(p.spec ? { spec: cloneSpec(p.spec) } : {}) }])), cuts: Object.fromEntries(Object.entries(L.cuts).map(([id, c]) => [id, { ...c, lens: c.lens ? { ...c.lens } : null }])) });
export const isUp = (p, e) => p.parent !== null && e.c === p.parent;
export const isBall = (p) => !p.shape || p.shape === 'ball';
/** The cut at an end of the piece `id` with another piece hanging on it there, or null. */
const hangsAt = (L, id, e) => { const c = e.c === undefined ? null : L.cuts[e.c]; return c && c.a === id && L.pieces[c.b] ? c : null; };
/** A cut that is still pinching: it has its lens and is not open yet. */
export const isPinching = (c) => c.sep < 1 && c.lens;

/** Stand a piece's ends: at their homes, as far as their feet allow. */
function stand(L, view, p) {
  if (!p.ends.length) return;
  const P = relax(p.ends.map((e) => e.h), p.ends.map((e) => footOf(view, L.cuts, p.R, e)), mobOf(p));
  p.ends.forEach((e, i) => { e.fr = carry(e.hf, e.h, P[i]); e.d = P[i]; });
}
/** Extract a normalized plate/tube spec from a model piece descriptor (accepts flat fields or nested piece.plate / piece.tube). */
function specOfPiece(mp) {
  if (!mp || (mp.shape !== 'plate' && mp.shape !== 'tube')) return null;
  const src = mp.shape === 'plate' ? (mp.plate && typeof mp.plate === 'object' ? { ...mp, ...mp.plate } : mp) : (mp.tube && typeof mp.tube === 'object' ? { ...mp, ...mp.tube } : mp);
  return cloneSpec(src);
}
export const isFlag = (v) => v !== undefined && v !== false;
const newCutRec = (id, len, extra) => ({ id, a: -1, b: -1, roll: 0, base: 0, rho: rhoOf(len), len, sep: 1, lens: null, ...extra });
/** Register special non-tree cuts (waist, cross-cap, mirror, crown). Returns true if handled. */
function classifySpecialCut(cuts, e, mc) {
  if (e.s !== undefined) { cuts[e.c] = cuts[e.c] || newCutRec(e.c, mc ? mc.len : 2, { waist: true }); return true; }
  if (e.kind === 'cross' || (mc && isFlag(mc.cross))) {
    const cl = mc && Number.isFinite(mc.len) ? mc.len : (Number.isFinite(e.len) ? e.len : 2.4);
    cuts[e.c] = newCutRec(e.c, cl, { cross: true });
    return true;
  }
  if (mc && mc.mir !== undefined) { cuts[e.c] = newCutRec(e.c, mc.len, { mirror: true, flare: !!mc.open }); return true; }
  if (mc && mc.crown !== undefined) { cuts[e.c] = newCutRec(e.c, mc.len, { crown: mc.corners.slice() }); return true; }
  return false;
}
export function mapPieceCones(endCones, explicitCones, orders, prefix) {
  if (!Array.isArray(explicitCones)) {
    return endCones.map((e) => ({ f: e.f, key: e.key, order: orders[e.f] !== undefined ? orders[e.f] : (e.order || 2) }));
  }
  return explicitCones.map((x, i) => {
    const fDef = endCones[i] ? endCones[i].f : (orders[i] !== undefined ? i : undefined);
    if (typeof x === 'number') return { order: x, f: fDef, key: fDef !== undefined ? 'f' + fDef : prefix + i };
    const f = x.f !== undefined ? x.f : fDef;
    return { ...x, f, order: x.order ?? (f !== undefined && orders[f] !== undefined ? orders[f] : 2), key: x.key || (f !== undefined ? 'f' + f : prefix + i) };
  });
}
/** Everything as it is at rest: every piece's size, every neck's width, every cut open and turned by its twist. */
export function settle(L, view) {
  const cm = cutMap(view);
  for (const c of Object.values(L.cuts)) {
    const m = cm[c.id];
    if (m) { c.rho = rhoOf(m.len); c.len = m.len; c.roll = (c.base || 0) - TAU * (m.tw || 0); }
    c.sep = 1; c.lens = null;
  }
  const vps = (view && view.pieces) || [];
  for (const p of Object.values(L.pieces)) {
    const mp = vps[p.mi !== undefined ? p.mi : 0];
    if (p.shape === 'plate' || p.shape === 'tube') {
      if (mp && mp.shape === p.shape) p.spec = specOfPiece(mp);
      p.R = 1.15;
      continue;
    }
    const mpEnds = mp && mp.ends ? mp.ends : [];
    for (const e of p.ends) {
      const me = mpEnds.find((x) => keyOf(x) === e.key);
      if (me && Number.isFinite(me.len)) e.len = me.len;
      if (isCrossEnd(e, L.cuts)) {
        if (e.c === undefined) e.rho = rhoOf(e.len ?? 2.4);
        else if (L.cuts[e.c] && !cm[e.c] && Number.isFinite(e.len)) { L.cuts[e.c].len = e.len; L.cuts[e.c].rho = rhoOf(e.len); }
      }
    }
    p.R = bodyR(p.ends.length); stand(L, view, p);
  }
  return L;
}
/** After a Cut or a Join the twists may read differently (the same surface, other coordinates): no piece turns for that. */
export function rebase(L, view) {
  const cm = cutMap(view);
  for (const c of Object.values(L.cuts)) { const m = cm[c.id]; if (m) c.base = c.roll + TAU * (m.tw || 0); }
  return L;
}

export function build(view) {
  const L = { root: 0, next: 0, pieces: {}, cuts: {} };
  if (!view || !view.pieces || !view.pieces.length) return L;
  const cm = cutMap(view);
  // the root: the piece with the most ends (the first of them)
  let r = 0;
  view.pieces.forEach((p, i) => { if ((p.ends ? p.ends.length : 0) > (view.pieces[r].ends ? view.pieces[r].ends.length : 0)) r = i; });
  const idOf = new Map(), todo = [[r, null]];
  while (todo.length) {
    const [mi, parentCut] = todo.shift(), id = L.next++;
    idOf.set(mi, id);
    const mp = view.pieces[mi], shape = mp.shape || 'ball';
    let ends = (mp.ends || []).map((e) => ({ key: keyOf(e), ...e }));
    if (parentCut !== null) { const i0 = ends.findIndex((e) => e.c === parentCut); if (i0 >= 0) ends = ends.slice(i0).concat(ends.slice(0, i0)); }
    const spec = specOfPiece(mp);
    L.pieces[id] = { id, parent: parentCut, ends, R: shape === 'ball' ? bodyR(ends.length) : 1.15, mi, ...(shape !== 'ball' ? { shape, spec } : {}) };
    if (parentCut !== null) L.cuts[parentCut].b = id;
    if (shape !== 'ball') continue;
    for (const e of ends) {
      if (e.c === undefined) { if (isCrossEnd(e, L.cuts)) e.rho = rhoOf(e.len ?? 2.4); continue; }
      if (e.c === parentCut) continue;
      if (classifySpecialCut(L.cuts, e, cm[e.c])) continue;
      const other = view.pieces.findIndex((q, j) => j !== mi && (q.ends || []).some((x) => x.c === e.c));
      if (other < 0) continue;
      L.cuts[e.c] = newCutRec(e.c, cm[e.c] ? cm[e.c].len : 2.6, { a: id });
      todo.push([other, e.c]);
    }
  }
  // also register non-ball cuts (arcs, half-funnels, tube length sliders) so mix/retarget track them
  for (const mc of view.cuts || []) {
    if (L.cuts[mc.id]) continue;
    if (isFlag(mc.arc) || isFlag(mc.halfFunnel) || Object.values(L.pieces).some((p) => p.shape === 'plate' || p.shape === 'tube')) {
      L.cuts[mc.id] = { id: mc.id, ...(isFlag(mc.arc) ? { arc: true } : {}), ...(isFlag(mc.halfFunnel) ? { halfFunnel: true } : {}), aux: true, a: -1, b: -1, roll: 0, base: 0, rho: rhoOf(mc.len ?? 2.4), len: mc.len ?? 2.4, sep: 1, lens: null };
    }
  }
  L.root = idOf.get(r);
  // every ball piece's ends on its ring (or staggered rings when > 10)
  for (const p of Object.values(L.pieces)) if (isBall(p)) placeHomes(view, L.cuts, p);
  return settle(L, view);
}

/** The same pieces, with the model's current lengths and twists. */
export function retarget(L0, view) { return settle(cloneLayout(L0), view); }

/** Between two layouts of the same tree (every end along its great circle, every roll the short way round). */
export function mix(A, B, t) {
  const L = cloneLayout(B);
  for (const id of Object.keys(L.pieces)) {
    const pa = A.pieces[id], p = L.pieces[id];
    if (!pa) continue;
    p.R = lerp(pa.R, p.R, t);
    if (p.shape === 'plate' || p.shape === 'tube') {
      if (pa.spec && p.spec) {
        if (Number.isFinite(pa.spec.aspect) && Number.isFinite(p.spec.aspect)) p.spec.aspect = lerp(pa.spec.aspect, p.spec.aspect, t);
        if (Number.isFinite(pa.spec.len) && Number.isFinite(p.spec.len)) p.spec.len = lerp(pa.spec.len, p.spec.len, t);
      }
      continue;
    }
    for (const e of p.ends) {
      const ea = pa.ends.find((x) => x.key === e.key);
      if (!ea) continue;
      const d = slerp(ea.d, e.d, t), f0 = carry(ea.fr, ea.d, d), f1 = carry(e.fr, e.d, d);
      e.fr = V.turn(f0, d, Math.atan2(V.dot(V.cross(f0, f1), d), V.dot(f0, f1)) * t); e.d = d;
    }
  }
  for (const id of Object.keys(L.cuts)) {
    const ca = A.cuts[id], cb = B.cuts[id], c = L.cuts[id];
    if (!ca) continue;
    c.roll = ca.roll + wrapPi(cb.roll - ca.roll) * t; c.rho = lerp(ca.rho, cb.rho, t); c.sep = lerp(ca.sep, cb.sep, t);
    if (Number.isFinite(ca.len) && Number.isFinite(cb.len)) c.len = lerp(ca.len, cb.len, t);
    c.lens = cb.lens || ca.lens;
  }
  return L;
}

// Compact base-36 layout encoding (tree, end order, homes/fronts, cut bases); settle() derives the rest.
const B36 = 46656;                                                        // three digits in base 36
const b36 = (q) => (((Math.round(q) % B36) + B36) % B36).toString(36).padStart(3, '0');
/** A unit vector in six characters: its angle from z (both poles exact) and its angle round z. */
const packDir = (v) => Math.min(B36 - 1, Math.max(0, Math.round((Math.acos(clamp(v[2], -1, 1)) / Math.PI) * (B36 - 1)))).toString(36).padStart(3, '0') + b36(((Math.atan2(v[1], v[0]) + Math.PI) / TAU) * B36);
function unpackDir(t) {
  const a = parseInt(t.slice(0, 3), 36), b = parseInt(t.slice(3, 6), 36);
  if (!Number.isFinite(a) || !Number.isFinite(b)) throw new Error('figure: not a direction');
  const th = (a / (B36 - 1)) * Math.PI, ph = (b / B36) * TAU - Math.PI;
  return [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
}
/** A front in three characters: the angle of f about h, counted from a direction that h alone gives (h as it is read back). */
function packFront(hText, f) { const h = unpackDir(hText), e1 = perp(h), e2 = V.cross(h, e1); return b36((Math.atan2(V.dot(f, e2), V.dot(f, e1)) / TAU) * B36); }
function unpackFront(hText, t) { const h = unpackDir(hText), e1 = perp(h), e2 = V.cross(h, e1), q = parseInt(t, 36); if (!Number.isFinite(q)) throw new Error('figure: not a front'); const a = (q / B36) * TAU; return V.norm(V.add(V.scale(e1, Math.cos(a)), V.scale(e2, Math.sin(a)))); }
/** An end's place in nine characters (home, then front), and back. */
const packEnd = (e) => { const h = packDir(e.h); return h + packFront(h, e.hf); };
const PLACE = 9;
/**
 * A layout at rest, as text: its pieces from the root outward, each "ends-neck-places" (the ends by the names
 * `name` gives them, in their order; which of them is the neck to the parent piece, x for the root; nine
 * characters an end: home, then front), parted by dots; then _ and each cut's name with its base.
 */
export function layoutToken(L, name) {
  if (!L || !L.pieces[L.root]) return '';
  for (const p of Object.values(L.pieces)) if (!isBall(p) || !p.ends.length) return '';
  const order = [];
  const go = (id) => { order.push(id); for (const e of L.pieces[id].ends) { const c = hangsAt(L, id, e); if (c) go(c.b); } };
  go(L.root);
  const pieces = order.map((id) => { const p = L.pieces[id], up = p.ends.findIndex((e) => isUp(p, e)); return p.ends.map(name).join('') + '-' + (up < 0 ? 'x' : String(up)) + '-' + p.ends.map(packEnd).join(''); });
  const cuts = Object.values(L.cuts).filter((c) => !c.aux).map((c) => [name(c.waist ? { c: c.id, s: 0 } : { c: c.id }), c]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([ch, c]) => ch + b36(((c.base || 0) / TAU) * B36)).join('');
  return pieces.join('.') + '_' + cuts;
}
/** The layout a layoutToken describes, for this view; null if it is not one of this view's (then build() it). */
export function layoutFrom(view, token, endOf) {
  try {
    const [body, bases = ''] = String(token || '').split('_'), groups = body.split('.'), cm = cutMap(view);
    if (!body || groups.length !== view.pieces.length) return null;
    if (view.pieces.some((p) => !isBall(p) || !(p.ends && p.ends.length))) return null;
    const L = { root: 0, next: 0, pieces: {}, cuts: {} }, used = new Set();
    for (const g of groups) {
      const [names, up, data] = g.split('-');
      if (!names || data === undefined || data.length !== PLACE * names.length) return null;
      const ends = [...names].map((ch, i) => {
        const e = endOf(ch);
        if (!e) throw new Error('figure: no such end');
        const at = data.slice(PLACE * i, PLACE * i + 6);
        return { key: keyOf(e), ...e, h: unpackDir(at), hf: unpackFront(at, data.slice(PLACE * i + 6, PLACE * i + PLACE)) };
      });
      // one of the model's pieces, each once
      const keys = ends.map((e) => e.key).sort().join(), mi = view.pieces.findIndex((q, i) => !used.has(i) && (q.ends || []).map(keyOf).sort().join() === keys);
      if (mi < 0) return null;
      used.add(mi);
      const id = L.next++, neck = up === 'x' ? null : ends[Number(up)];
      if (up !== 'x' && (!neck || neck.c === undefined || neck.s !== undefined)) return null;
      if ((up === 'x') !== (id === 0)) return null;
      L.pieces[id] = { id, parent: neck ? neck.c : null, ends, R: bodyR(ends.length) };
    }
    for (const p of Object.values(L.pieces)) for (const e of p.ends) {
      if (e.c === undefined) continue;
      const mc = cm[e.c];
      if (!mc) return null;
      if (classifySpecialCut(L.cuts, e, mc)) continue;
      const c = L.cuts[e.c] = L.cuts[e.c] || newCutRec(e.c, mc.len);
      if (p.parent === e.c) c.b = p.id; else c.a = p.id;
    }
    // every other cut has a piece on either side, and every piece hangs from the root
    for (const c of Object.values(L.cuts)) if (!c.waist && !c.mirror && !c.crown && !c.cross && !c.aux && (c.a < 0 || c.b < 0 || L.pieces[c.b].parent !== c.id)) return null;
    for (let i = 0; i + 4 <= bases.length; i += 4) { const e = endOf(bases[i]), q = parseInt(bases.slice(i + 1, i + 4), 36); if (e && e.c !== undefined && L.cuts[e.c] && Number.isFinite(q)) L.cuts[e.c].base = (q / B36) * TAU; }
    settle(L, view);
    if (Object.keys(frames(L)).length !== groups.length) return null;
    return L;
  } catch { return null; }
}

/** Every piece's own frame in space, by id. */
export function frames(L) {
  const out = {};
  const go = (id, F) => { out[id] = F; for (const e of L.pieces[id].ends) { const c = hangsAt(L, id, e); if (c) go(c.b, childFrame(F, e, c.roll)); } };
  if (L.pieces[L.root]) go(L.root, I3);
  return out;
}
