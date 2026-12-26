// pants-cuts.js — ready-made ways of cutting a surface into pairs of pants: the stops of the Pants layer's slider.
//
// His ask of Sat 19 Dec 2026: "add extra control (similar to how jets have a control) to let me choose between
// different pairs of pants"; asked which, he picked "a slider that steps through several ready-made ways of cutting
// the surface into pairs of pants".
//
// A surface stands in one cut already: the tree of pairs of pants it is built on (tree.js). Its hidden cuts are the
// ones the scissors give up and make again when a cut is asked for (carve.js). A ready-made cut is a short list of
// such cuts, made on a copy: the same surface and the same pattern, in other pairs of pants. The surface the page
// holds is not touched: the layer draws the copy (pants-print.js), and everything else goes on in the surface's own.
//
//   PANTS_CUTS                the names, in the order of the slider's stops; 'own' is the cut the surface stands in
//   pantsCutState(m, name)    one of them made: a state (tree.js), laid on m's picture; null where it cannot be made
//   pantsCutNames(m)          those this surface has just now, 'own' first, no two alike
//   hasPants(m)               has the surface pairs of pants for the layer to show
//
// The flat surfaces that a cut parts in two (2222, ∗2222, 2∗22) have their cuts by formula, in pants-flat.js: the
// names and the predicate here take them in, so the page asks one place.
//
// What the others are. In each piece with four ends or more (what the visible cuts leave: a surface nobody has cut
// is one piece), the ends are taken in the order of the features, a handle's two ends side by side:
//   linked   neighbours two by two, from the SECOND end: on handles alone each pair of pants holds an end of one
//            handle and an end of the next (on ooo any two of the four pairs of pants then share one cut, as in the
//            figure of Klein's surface cut along six of its shortest curves)
//   paired   neighbours two by two, from the first end: each handle in a pair of pants of its own
//   chain    one end after another, from the first: every pair of pants but two has one end and two cuts
//   chain2   the same from the second end
//   cross    the first end with the third; the rest as the scissors chain it (the nearest end next)
//   across   on a flat plate of mirrors (∗2222, 2∗22): the arc across the surface's own (pants-flat.js)
// A cut that comes out as one already listed is left out (the surface's own is often `paired` or `chain`).

import { mul, inv, apply, tidy, tidyHigh } from './hyp.js';
import { cut } from './carve.js';
import { pieces, partKeys, cloneState, geometry, wrapTw, isWaist, isMirror, isCross, isArc } from './tree.js';
import { locate } from './tile-locate.js';
import { pantsWord } from './hyp-pieces.js';
import { hasPantsFlat, pantsCutNamesFlat } from './pants-flat.js';

export const PANTS_CUTS = Object.freeze(['own', 'linked', 'paired', 'chain', 'chain2', 'cross', 'across']);

/**
 * How many tiles one of these searches may walk (carve.js, WALK_MAX). On the surfaces tried (handles alone up to five,
 * cone points up to seven, cusps, a funnel, Klein's surface) every cut that is made is made within 800; one between
 * ends too far apart for any cut walked the 80 000 that the scissors had then before it said so, for 35 s (oooo, `chain2`,
 * which is made since a tile is known again by its middle: carve.js, isNew).
 */
export const PANTS_WALK = 2000;

const rank = (e) => (e.f !== undefined ? e.f : 1e6 + 2 * e.c + (e.s === 1 ? 1 : 0));

/** The ends of every piece that has a choice (four ends or more, and no crown's collar), in the order of the features. */
export function cuttablePieces(st) {
  if (!st || st.elementary || st.mirrorDouble || !st.pants || !st.pants.length) return [];
  return pieces(st).list
    .filter((p) => !p.collar && p.ends.length >= 4)
    .map((p) => p.ends.map((e) => ({ ...e })).sort((a, b) => rank(a) - rank(b)));
}

/** Neighbours carved off two by two, from the end `offset`; then the cuts that made, from the first; until three ends are left. */
function pairUp(st, ends, offset, opts) {
  let cur = ends, off = offset;
  for (let round = 0; round < 12 && cur.length > 3; round++) {
    const n = cur.length, made = new Array(n).fill(null), gone = new Array(n).fill(false);
    let left = n;
    for (let j = 0; j + 1 < n && left > 3; j += 2) {
      const a = (off + j) % n, b = (off + j + 1) % n;
      if (made[a] || gone[a] || made[b] || gone[b]) break;
      const r = cut(st, cur[a], cur[b], opts);
      st = r.st; made[a] = { c: r.id }; gone[b] = true; left -= 1;
    }
    cur = cur.map((e, i) => made[i] || e).filter((_, i) => !gone[i]);
    off = 0;
  }
  return st;
}

/** One end after another carved off, from the end `from`. */
function chainUp(st, ends, from, opts) {
  const n = ends.length;
  let c = null;
  for (let j = 1; j <= n - 3; j++) {
    const r = cut(st, c || ends[from % n], ends[(from + j) % n], opts);
    st = r.st; c = { c: r.id };
  }
  return st;
}

const RECIPES = {
  linked: (st, ends, opts) => pairUp(st, ends, 1, opts),
  paired: (st, ends, opts) => pairUp(st, ends, 0, opts),
  chain: (st, ends, opts) => chainUp(st, ends, 0, opts),
  chain2: (st, ends, opts) => chainUp(st, ends, 1, opts),
  cross: (st, ends, opts) => cut(st, ends[0], ends[2], opts).st,
};

/**
 * What a cut is, to tell two apart: for every cut that is nobody's feature, which features lie on either side of it,
 * and how long it is. (Two states of one surface with the same list are the same pairs of pants.)
 */
export function cutSignature(st) {
  const out = [];
  for (const id of Object.keys(st.cuts)) {
    if (isWaist(st, id) || isMirror(st, id) || isCross(st, id) || isArc(st, id) || st.cuts[id].crown !== undefined) continue;
    const [a, b] = partKeys(st, id).map((side) => side.join(','));
    out.push({ part: a < b ? a + '|' + b : b + '|' + a, len: st.cuts[id].len });
  }
  return out.sort((p, q) => (p.part < q.part ? -1 : p.part > q.part ? 1 : p.len - q.len));
}
export const sameCuts = (A, B) => A.length === B.length && A.every((p, i) => p.part === B[i].part && Math.abs(p.len - B[i].len) < 1e-4 * (1 + p.len));

const keyOfShape = (st) => {
  const ids = Object.keys(st.cuts);
  return pantsWord(st)
    + '&' + ids.map((id) => id + ':' + st.cuts[id].len + ':' + st.cuts[id].tw + ':' + (st.cuts[id].vis ? 1 : 0)).join('/');
};
/** What was made of a model's shape, kept with the model while the shape is the same (a slide of the picture changes neither). */
export function memoOf(m) {
  const key = keyOfShape(m.st);
  if (!m._pantsCuts || m._pantsCuts.key !== key) m._pantsCuts = { key, layers: null };
  return m._pantsCuts;
}

/**
 * The shape a cut is made on: m's own with no twist on any cut that has a slider (the visible ones: the waists, and
 * what the scissors made), and the twists set aside. Where the pair of pants m stands on stays where it is.
 *
 * Why. A twist of a cut is the same twist in any pairs of pants that have the cut: the two sides slide along it by
 * so much, whatever else is cut. So a ready-made cut is made once on the untwisted shape and the twists are given back
 * to it exactly. Made afresh at every twist instead, the cut came and went as a twist slider moved: on ooo `linked`
 * was refused between a quarter and a third of a turn of a waist, and again near two fifths (the scissors cannot lay
 * a cut round two handles' ends on the picture there), found by sweeping the sliders, Sat 19 Dec 2026. Now a twist
 * slider asks the scissors for nothing, and no cut leaps or leaves under it.
 */
function untwisted(st) {
  const b = cloneState(st), tws = {};
  for (const id of Object.keys(b.cuts)) {
    const c = b.cuts[id];
    if (!c.vis || !c.tw || isMirror(b, id) || isCross(b, id) || isArc(b, id)) continue;
    tws[id] = c.tw; c.tw = 0;
  }
  return { b, tws };
}
/** What was made of the untwisted shape, kept with the model while that shape is the same: a twist slider changes nothing of it. */
function baseOf(m) {
  const { b, tws } = untwisted(m.st), key = keyOfShape(b);
  if (!m._pantsBase || m._pantsBase.key !== key) m._pantsBase = { key, made: new Map(), list: null };
  return { b, tws, memo: m._pantsBase };
}

/**
 * Has this hyperbolic surface pairs of pants to show? One that is no bare tube. And not a mirror's polygon that
 * nothing cuts (∗642, ∗237, a cone point in a crown of one corner): it is one piece in one tone (pants-print.js), and
 * the layer would be one colour from rim to rim. Nor 22f, whose one pair is squeezed flat onto its cuff, with no ground.
 */
export const hasTreePants = (m) => !!m && m.kind === 'H' && !!m.st && !m.st.elementary && !!m.st.pants && m.st.pants.length > 0 && !!m.geo
  && !(m.st.mirrorDouble && Object.keys(m.st.cuts || {}).length === 0) && m.geo.hex.some((H) => !H.flat);
/**
 * Has this surface pairs of pants for the layer to show? The hyperbolic ones above, and the flat ones a cut parts in
 * two (pants-flat.js: 2222, ∗2222, 2∗22). His note of Sat 19 Dec 2026, on the layer's first evening: "why don't I
 * have this view showing up for *2222? Pairs of pants should apply here no?"
 */
export const hasPants = (m) => hasTreePants(m) || hasPantsFlat(m);

/**
 * A cut made on an earlier picture of the untwisted shape, carried to where m's picture stands now. The scissors lay
 * a new state on the picture it was made from; the picture may have been slid and stood on another pair of pants
 * since. Where the pair of pants m stands on now stood then is known (M), and the motion from there to where it stands
 * now carries the old picture onto the new one, up to a motion of the pattern itself, which changes nothing.
 */
function carried(m, rec) {
  const was = rec.M[m.st.root];
  if (!was) return null;
  const st = cloneState(rec.st);
  st.view = tidy(mul(mul(m.st.view, inv(was)), rec.st.view));
  return st;
}
/**
 * Stand the cut on its own pair of pants that holds the point x of the picture. (Given a point of the pair of pants
 * m stands on: then both stand in the same part of the pattern, the part no twist of a visible cut moves, and the
 * twists given back to the cut slide the rest of it exactly as they slide the rest of m.)
 */
function standOn(st, x) {
  const g = geometry(st), t = locate(g, x, null, 20000);
  if (!t) return false;
  st.root = t.y;
  st.view = tidyHigh(t.par === 0 ? t.M : mul(t.M, g.hex[t.y].refl[2]));
  return true;
}

/**
 * One ready-made cut: a state of the same surface, standing where m's picture stands as this is called, or null
 * where the surface has no such cut. 'own' is m's own state. The tree and its numbers are made once for the
 * untwisted shape and kept with m: a slide of the picture, or of a twist, makes nothing again.
 */
export function pantsCutState(m, name) {
  if (!hasTreePants(m)) return null;
  if (name === 'own' || !name) return m.st;
  const make = RECIPES[name];
  if (!make) return null;
  const { b, tws, memo } = baseOf(m);
  if (!memo.made.has(name)) {
    let st = b, any = false;
    try {
      for (const ends of cuttablePieces(b)) { st = make(st, ends, { walkMax: PANTS_WALK }); any = true; }
    } catch { st = null; }
    memo.made.set(name, st && any ? { st, M: geometry(b).M.map((x) => (x ? x.slice() : null)) } : null);
  }
  const rec = memo.made.get(name), st = rec ? carried(m, rec) : null;
  if (!st || !standOn(st, apply(m.st.view, m.geo.hex[m.st.root].centre))) return null;
  for (const id of Object.keys(tws)) if (st.cuts[id]) st.cuts[id].tw = wrapTw(st.cuts[id].tw + tws[id]);
  return st;
}

/**
 * The names of the ready-made cuts this surface has just now, 'own' first. One that cannot be made here, or comes
 * out as one already listed, is left out. (Made once for the untwisted shape: a slide of the picture, or of a twist,
 * asks nothing again, and the list is the same at every twist.)
 */
export function pantsCutNames(m) {
  if (hasPantsFlat(m)) return pantsCutNamesFlat(m);
  if (!hasTreePants(m)) return [];
  const { memo } = baseOf(m);
  if (memo.list) return memo.list;
  const list = ['own'], seen = [cutSignature(m.st)];
  for (const name of PANTS_CUTS) {
    if (name === 'own') continue;
    const st = pantsCutState(m, name);
    if (!st) continue;
    const sig = cutSignature(st);
    if (seen.some((s) => sameCuts(s, sig))) continue;
    seen.push(sig);
    list.push(name);
  }
  memo.list = list;
  return list;
}
