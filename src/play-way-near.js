// play-way-near.js — which line or point of the pattern a way of Play means: of all its copies, the one nearest the middle
// of the picture. Each comes with what the pattern itself says of it, so that no digit is lost on the way.
//
//   coneFeaturesOf(m)                    the points with an order, as the ways name them
//   pointsIn(m, R, orderAt)              those of the picture, as far as R from its middle
//   refineFrameToPatternLine(m, fr, …)   a line's frame, held to the pattern's own numbers
//   itemOf(list, param), horoFeature(meta, param)   what the number in a way's id stands for (play-ways.js, meta)
//   cachedGeodesicPeriod(m, F, kind)     how long a closed line is; 0 where it does not close
//   pickMirrorLine, pickOrbitTarget, pickCutTarget   the mirror, the point, the cut
//   mirrorNear(m), glideNear(m, item), cuspNear(m, f)   the picture's own, where the surface's group names no generator for the way
//   horoStep(m, X)                       how far it is round a point at infinity until the pattern stands as it stood
//   stepsAlong(m, { base, grp }, line)   the slides and the glides of a flat surface along a line of the picture

import { findLocalPatternLine, frameOfLine, findGeodesicPeriod, UPRIGHT } from './play-line.js';
import { inSenseOf, lineAt } from './play-keep.js';
import { apply, inv, mcross, mul, ORIGIN, unitLn } from './hyp.js';
import { tilesWithin } from './tile-walk.js';
import { seamsMirror } from './tree.js';
import { featuresOf, encode, cutsOf } from './model.js';
import { scene } from './pattern.js';
import { marked, isPort } from './marks.js';
import { cuspReach } from './weave.js';
import { picToDomMatrix } from './fluid-domain.js';
import { seenIso, toPicIso } from './play-iso.js';
import { flipsIso } from './tc-group.js';
import { homeSteps, slideOf } from './gen-names.js';
import { linesAbout } from './play-weave.js';
import { copyNear } from './place-target.js';

export function coneFeaturesOf(m) {
  if (!m || m.kind === 'B') return [];
  const items = [];
  if (m.kind === 'H') {
    const cones = seamsMirror(m.st) ? [] : m.st.orders || [];
    cones.forEach((ord, f) => { if (marked(ord)) items.push({ source: 'cone', key: f, order: ord }); });
    (m.st.corners || []).forEach((ord, k) => { if (marked(ord)) items.push({ source: 'corner', key: k, order: ord }); });
  } else {
    featuresOf(m).forEach((ft, f) => {
      if ((ft.kind === 'cone' || ft.kind === 'corner') && marked(ft.order)) items.push({ source: 'cone', key: f, order: ft.order });
    });
  }
  return items;
}

/** The points with an order that stand in the picture, as far as R from its middle: { p, order, id, f, k }. Those of one id are alike. orderAt(f): the order of the feature f (page-pick.js). */
export function pointsIn(m, R, orderAt) {
  const sc = scene(m, R, { cache: false, skipSegs: true }), out = [];
  const add = (c, order, id) => { if (marked(order)) out.push({ p: c.p, order, id, f: c.f, k: c.k }); };
  for (const c of sc.cones) if (!isPort(c)) add(c, orderAt(c.f), 'f' + c.f);
  if (m.kind === 'H') for (const c of sc.corners) if (!c.ideal) add(c, m.st.corners[c.k], 'k' + c.k);
  return out;
}

export function refineFrameToPatternLine(m, fr, kind, tol = 1e-3) {
  if (!fr || !fr.F || !m || m.kind !== 'H' || m.st.elementary) return fr;
  const hit = findLocalPatternLine(m, fr.F, fr.Fi || inv(fr.F), kind, tol);
  if (!hit) return fr;
  const { F, Fi } = inSenseOf(frameOfLine(hit.n), fr.F);
  return { F, Fi };
}

export const itemOf = (list, param) => (param !== null ? list[param] : list[0]);

/** The cusp that a horocycle's way is named after, by its feature's number; null: whichever is nearest. */
export const horoFeature = (meta, param) => (param !== null && meta.horos[param] ? meta.horos[param].f : null);

/** Of a list, the one that is least far, the first of equals. far(x): how far it is, Infinity where it is not meant. Null: there is none. */
export function nearestOf(list, far) {
  let best = null, least = Infinity;
  for (const x of list || []) {
    const d = far(x);
    if (d < least) { least = d; best = x; }
  }
  return best;
}

/** How far a flat line's own point is from the middle. */
const offMiddle = (l) => (l.p ? Math.hypot(l.p[0], l.p[1]) : 0);

/** A heading of the flat picture, of length 1. */
export function unitDir(t) {
  const h = Math.hypot(t[0], t[1]) || 1;
  return [t[0] / h, t[1] / h];
}

/** The axis of the mirror nearest the middle, as tc-group.js's describeIso gives one: { dir } on a flat surface, else the mirror's normal. */
export function mirrorNear(m) {
  const sc = scene(m, 4, { cache: false });
  if (m.kind === 'S') { const mr = nearestOf(sc.mirrors, (x) => Math.abs(x.n[2])); return mr && [mr.n[0], mr.n[1], mr.n[2]]; }
  if (m.kind === 'E') { const l = nearestOf(sc.lines, (x) => (x.mirror && x.t ? offMiddle(x) : Infinity)); return l && { dir: unitDir(l.t) }; }
  const line = nearestOf(sc.lines, (x) => (x.mirror && x.n ? Math.abs(x.n[2]) : Infinity));
  if (line) return line.n;
  const sides = (sc.segs || []).filter((sg) => Array.isArray(sg) && sg.length >= 2).map((sg) => unitLn(mcross(sg[0], sg[1])));
  return nearestOf(sides, (n) => Math.abs(n[2]));
}

/** The cusp nearest the middle of the picture, the feature f's or any (f null); null on a surface that has none. */
export const cuspNear = (m, f) => (m.st.orders.includes(Infinity) ? copyNear(m, 6, (sc) => nearestOf(sc.ideal, (c) => (f === null || c.f === f ? c.X[2] : Infinity))) : null);

/** How far a slide goes round the ideal point X until the pattern stands as it stood: the least step of the cusp there; 0 where none is found among the tiles as far as `reach`. */
export function horoStep(m, X, reach = 4.5) {
  if (!m || m.kind !== 'H' || !m.geo || m.st.elementary || !X || !(X[2] > 1e-9)) return 0;
  const Mi = inv(m.st.view);
  let best = Infinity;
  for (const t of tilesWithin(m.geo, reach)) {
    if (t.y !== m.st.root || t.par !== 0) continue;
    const G = mul(t.M, Mi);
    if (Math.abs(G[0] + G[4] + G[8] - 3) > 1e-4) continue;
    const gx = apply(G, X);
    const k = gx[2] / X[2];
    if (!(k > 0.5 && k < 2)) continue;
    if (Math.hypot(gx[0] - k * X[0], gx[1] - k * X[1]) > 1e-3 * (1 + Math.abs(gx[2]))) continue;
    const s = Math.sqrt(Math.max(0, 2 * (G[8] - 1))) / X[2];
    if (s > 0.05 && s < best) best = s;
  }
  return Number.isFinite(best) ? best : 0;
}

/**
 * The slides of a flat surface that go along the line { t, p } of the picture (p: a point of it; none where it goes through the middle), and the glides whose axis it is: { d, isGlide }, d how far each goes. Told by the group itself
 * (getTcBase), for the pace of Play (play-legs.js) and for the glide that is lit.
 */
export function stepsAlong(m, { base, grp }, { t, p }) {
  if (!grp) return [];
  // (its list of elements lies about its own piece, which a hand may have pulled far out of the picture: they are told of the copy of that which stands nearest the middle. Until Tue 29 Dec 2026 none was found two or three pieces away, and
  //  Play went twice as fast there along the glides of 4∗2, and up and down on 22×)
  const far = homeSteps(m, base, grp.p0), { Vi } = picToDomMatrix(m, base), P = { Vi: far ? mul(slideOf(base, far.map((n) => -n)), Vi) : Vi }, [x, y] = p || ORIGIN, NIL = 1e-4;
  return grp.els.map((el) => {
    const M = toPicIso(m, P, el), dx = M[0] * x + M[1] * y + M[2] - x, dy = M[3] * x + M[4] * y + M[5] - y;
    const keeps = Math.hypot(M[0] * t[0] + M[1] * t[1] - t[0], M[3] * t[0] + M[4] * t[1] - t[1], dx * t[1] - dy * t[0]) < NIL;
    return { d: keeps ? Math.abs(dx * t[0] + dy * t[1]) : 0, isGlide: flipsIso('E', M) };
  }).filter(({ d }) => d > NIL);
}

export function createWayPicks({ deps, view, weaves, getTcBase }) {
  const periodCache = new Map();

  function cachedGeodesicPeriod(m, F, lockKind) {
    if (!m || m.kind !== 'H' || !F) return 0;
    const fKey = `${Math.round(F[0] * 1e5)},${Math.round(F[1] * 1e5)},${Math.round(F[2] * 1e5)},${Math.round(F[3] * 1e5)},${Math.round(F[4] * 1e5)},${Math.round(F[5] * 1e5)}`;
    const key = `${encode(m)}|${lockKind || ''}|${view.playPoseSig(m)}|${fKey}`;
    if (periodCache.has(key)) return periodCache.get(key);
    const len = findGeodesicPeriod(m, F, { maxLen: 24, lockKind });
    if (periodCache.size >= 128) periodCache.clear();
    periodCache.set(key, len);
    return len;
  }

  /** The way's own mirror; or, of a way that has no number, whichever of the group's is nearest the middle: { what, Mdom }. */
  function pickMirrorLine(m, meta, idx, customBase = null) {
    const { base } = getTcBase(m, customBase), P = base && meta.mirrors.length > 0 ? picToDomMatrix(m, base) : null;
    if (!P) return null;
    const asSeen = (item) => {
      const what = item?.M ? seenIso(m, P, item.M) : null;
      return what && what.type === 'mirror' ? { what, Mdom: item.M } : null;
    };
    const far = ({ what: { axis } }) => (m.kind === 'E' ? Math.abs(axis.at[0] * -axis.dir[1] + axis.at[1] * axis.dir[0]) : Math.abs(axis[2]));
    return (idx !== null && asSeen(meta.mirrors[idx])) || nearestOf(meta.mirrors.map(asSeen).filter(Boolean), far);
  }

  function pickOrbitTarget(m, meta, order, idx) {
    const group = order !== null ? (meta.orbits.get(order) || []) : [];
    const wanted = idx !== null && group[idx] ? [group[idx]] : group.length ? group : coneFeaturesOf(m);
    if (!wanted.length) return null;
    const names = new Set(wanted.map((x) => `${x.source}:${x.key}`));
    const pointsIn = (sc) => {
      const out = [];
      for (const c of sc.cones || []) if (!isPort(c) && names.has(`cone:${c.f}`)) out.push({ p: c.p, order: deps.orderAt(c.f) || order || 2 });
      for (const c of sc.corners || []) if (names.has(`corner:${c.k}`)) out.push({ p: c.p, order: (m.st.corners && m.st.corners[c.k]) || order || 2 });
      return out;
    };
    const first = (sc, before) => pointsIn(sc).sort(before)[0] || null;
    if (m.kind === 'H') return copyNear(m, 10, (sc) => first(sc, (a, b) => a.p[2] - b.p[2] || b.order - a.order));
    return first(scene(m, 6, { cache: false }), m.kind === 'S'
      ? (a, b) => b.p[2] - a.p[2] || Math.abs(b.p[1]) - Math.abs(a.p[1])
      : (a, b) => Math.hypot(a.p[0], a.p[1]) - Math.hypot(b.p[0], b.p[1]));
  }

  function pickCutTarget(m, meta, idx) {
    const cuts = cutsOf(m);
    const cut = idx !== null && meta.cuts[idx] ? meta.cuts[idx] : (meta.cuts[0] || cuts[0] || null), id = cut ? cut.id : null;
    const sc = scene(m, 4.5, { cache: false });
    if (m.kind === 'E') {
      const l = nearestOf(sc.lines, (x) => ((x.c === undefined && !x.waist) || !x.t || (id !== null && x.c !== undefined && x.c !== id) ? Infinity : offMiddle(x)));
      return l && { t: unitDir(l.t), len: cut?.len || l.step || 0, p: l.p };
    }
    if (m.kind !== 'H') return null;
    const target = cutLineNear(sc, cuts, cut, id);
    if (!target) return null;
    target.lockKind = 'cut';
    if (!(target.len > 0)) target.len = cachedGeodesicPeriod(m, target.F, 'cut');
    return target;
  }

  /** The cut's own line in the scene: a seam's; else the waist of a tube, or a funnel's; else any line that has the cut's name. */
  function cutLineNear(sc, cuts, cut, id) {
    const lenOf = (c) => cuts.find((x) => x.id === c)?.len || 0;
    // (a tube has them all on one line, and of those the one whose own point is nearest: by the first of them, twenty-five units off, a step along the line had no digit left, and at ff from a Length of 4.2 on Play took the whole picture out of the band)
    const row = nearestOf(sc.rows, (x) => (!x.F || (id !== null && x.c !== id) ? Infinity : lineAt(x.F, inv(x.F)).d + 1e-6 * Math.acosh(Math.max(1, x.F[8]))));
    if (row) return { F: row.F.slice(), Fi: inv(row.F), len: lenOf(row.c), isArc: false };
    const waist = nearestOf((sc.lines || []).concat(sc.funnels || []), (x) => (!x.n || x.mirror || (id !== null && x.c !== undefined && x.c !== id) ? Infinity : Math.abs(x.n[2])));
    if (waist) return { ...frameOfLine(waist.n), len: lenOf(waist.c) || cut?.len || 0, isArc: !!waist.arc };
    const named = id !== null ? nearestOf(sc.lines, (x) => (!x.n || x.c !== id ? Infinity : Math.abs(x.n[2]))) : null;
    return named && { ...frameOfLine(named.n), len: cut?.len || 0, isArc: !!named.arc };
  }

  /**
   * The axis of the glide nearest the middle: { n, len } on a hyperbolic surface, the line's normal and how far the glide
   * goes; { t, p, step } on a flat one, of those along the way's own heading (item.t, on the surface) where it has one, or of
   * the crosscap's own (item.line, its cut).
   */
  function glideNear(m, item) {
    if (m.kind === 'E') {
      const V = m.st.view, t = item?.t && [V[0] * item.t[0] + V[1] * item.t[1], V[3] * item.t[0] + V[4] * item.t[1]];
      const g = nearestOf(scene(m, 4, { cache: false }).glides, (x) => (!x.t || (t && Math.abs(x.t[0] * t[0] + x.t[1] * t[1]) < 0.9) || (item?.line !== undefined && x.c !== item.line) ? Infinity : offMiddle(x)));
      if (!g) return null;
      // (the least by which the group glides along it. Until Tue 29 Dec 2026 it was the line's own `step`, which is how far its next copy is beside it: what was lit on 4∗2 went twice too far, and on 22∗ anywhere at every Length but the one it opens with)
      const axis = { t: unitDir(g.t), p: g.p }, glides = stepsAlong(m, getTcBase(m), axis).filter((x) => x.isGlide);
      return { ...axis, step: glides.length ? Math.min(...glides.map((x) => x.d)) : 0 };
    }
    const W = m.kind === 'H' && !m.st.elementary ? weaves.weaveNow(m) : null;
    if (!W) return null;
    const reach = cuspReach(m, W);
    let best = null;
    for (const l of linesAbout(m, W)) {
      const c = W.classes[l.k];
      if (!c || !c.glide || !l.n || reach[l.k] > UPRIGHT.DEEP) continue;
      const d = Math.abs(l.n[2]);
      if (!best || d < best.d - 1e-6 || (d < best.d + 1e-6 && c.len < best.len)) best = { d, len: c.len, n: l.n };
    }
    return best;
  }

  return { cachedGeodesicPeriod, pickMirrorLine, pickOrbitTarget, pickCutTarget, glideNear };
}
