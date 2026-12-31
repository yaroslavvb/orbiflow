// mini-shape.js — a surface in the shape that Orbiflow Mini has it in: as it opens, its sliders where they were then and with no cut of one's own. M opens the view there (page-url.js, miniAddress).
//
//   asMiniHasIt(m, at)   that surface under the picture of `m`: what stands at the place `at` of the picture is there still, and what the picture stands on under "Time + Color" goes along (tc-kernel.js, tcStanding). `m` itself where it is so, and null where
//                        nobody can tell how it was cut. `m` stays as it is.
//
// A slider is taken back as a hand would take it back. A cut moves nothing in the picture, but the surface is told from other pairs of pants afterwards, of which Mini knows nothing. So the surface that opens is cut in the same way, round the same ends one after another, and
// laid over the one on the page, one pair of pants on the other: as it lies then, it lies without the cuts. (Until Wed 30 Dec 2026 Mini was given the place as those other pants tell it, and after two cuts in three it opened at another part of the surface)

import { inv, mul, ORIGIN, tx } from './hyp.js';
import { invMove, modelOf, move, reshapeFlat } from './flat.js';
import { cloneState, wrapTw } from './tree.js';
import { tcToldReshaped } from './fluid-domain.js';
import { beforeCut, doCut, makeModel, refresh, samePants, setLen, setTw, settle, sigOf } from './model.js';
import { tcCutAnew, tcStandAgain, tcStanding, tcToldFrom } from './tc-kernel.js';

/** How many of its two sliders stand elsewhere (an address has a Length and a Twist to the fifth decimal). */
const moved = (a, b) => (Math.abs(a.len - b.len) > 1e-4) + (Math.abs(wrapTw(a.tw - b.tw)) > 1e-4);

export function asMiniHasIt(m, at = ORIGIN) {
  if (m.kind === 'H') return curved(m, at);
  if (m.kind !== 'E') return m;
  const opens = makeModel(sigOf(m));
  return m.euclid ? slidBack(m, moved(m.st, opens.st) ? [[0, opens.st]] : [], at) : pillow(m, opens, at);
}

/** A copy of `m` with its sliders taken back: `back`, [which cut, { len, tw }]…; `m` itself where that is none. */
function slidBack(m, back, at) {
  if (!back.length) return m;
  const its = { ...m, st: m.kind === 'H' ? { ...cloneState(m.st), asOpened: true } : { ...m.st } };
  tcStandAgain(its.st, tcStanding(m.st));
  refresh(its);
  for (const [id, { len, tw }] of back) { setLen(its, id, len, true, at); setTw(its, id, tw, true, at); }
  return refresh(its);
}

/** 2222 is told from two of its points, and how these and the slides lie to those of the square pillow that opens is kept with it (tc-kernel.js, tcToldFrom). */
function pillow(m, opens, at) {
  const told = tcToldFrom(m.st).at, [a, b, c, d, x, y] = told, { v1, v2 } = modelOf(opens.st), on = (i, j) => [i * v1[0] + j * v2[0], i * v1[1] + j * v2[1]];
  const e1 = on(a, c), e2 = on(b, d), len = Math.hypot(...e1), shape = { len, tw: (e1[0] * e2[0] + e1[1] * e2[1]) / (2 * len * len) };
  if (!moved(m.st, shape) && told.every((v, i) => v === [1, 0, 0, 1, 0, 0][i])) return m;
  opens.st.view = mul(reshapeFlat({ ...m.st }, shape, at).view, invMove(move(...on(x, y), Math.atan2(e1[1], e1[0]))));
  return opens;
}

function curved(m, at, isBefore = false) {
  // (a cut that went a longer way round its two ends, or was made on a shape that a hand had slid, says the way to it (model.js, wentWord), and the numbers do not: it lies where that has it. So such a one is taken away by itself, off the shape before it, and what that has of cuts and sliders
  // after it. Of the shortest loops on the surface as it opens it need be none)
  const { st } = m, way = beforeCut(m), made = way && asMade(way, st), opens = made ? way.before : makeModel(sigOf(m)), isCut = !!made || !samePants(st.pants, opens.st.pants), like = made ?? (isCut ? cutAs(st, refresh(opens)) : { was: opens.st.cuts });
  if (!like) return null;
  const { as, over, was } = like, back = Object.entries(was).filter(([id, c]) => moved(st.cuts[id], c)), its = slidBack(m, back, at);
  if (!isCut) {
    // (what the picture stood on is told by the shape that is asked for, and no more by the one with the cut in it)
    if (isBefore) { tcToldReshaped(its); tcCutAnew(its.st, its.geo.M, its.st, its.geo.M, true); }
    return its;
  }
  // (the cuts of `as` have moved nothing in its picture: one motion carries it onto that of `its`, and each cut that ends a pair of pants says which. The one that stands nearest says it with the most digits)
  const lies = ({ geo }, { pants, end }, on = 0) => mul(mul(geo.M[pants], geo.hex[pants].end[end].K), tx(on));
  opens.st.view = mul(over.map(({ here, there, isOther }) => mul(lies(its, here, isOther ? st.cuts[st.pants[here.pants][here.end].c].len / 2 : 0), inv(lies(as, there)))).reduce((p, q) => (q[8] < p[8] ? q : p)), opens.st.view);
  settle(refresh(opens), at);
  if (back.length) tcToldReshaped(its);
  tcCutAnew(its.st, its.geo.M, opens.st, opens.geo.M, true);
  if (!made) return opens;
  tcToldReshaped(opens);
  return curved(opens, at, true);
}
/** What `cut`, the last cut of a shape made once more on the shape before it, has made of that: as cutAs has it. The pairs of pants are the ones of the shape, in its words. */
function asMade({ cut }, { pants }) {
  const as = cut(), end = (ends) => ends.findIndex((e) => e.c !== undefined);
  return as && samePants(as.st.pants, pants) ? { as, over: pants.map((ends, pants) => ({ here: { pants, end: end(ends) }, there: { pants, end: end(ends) } })), was: as.st.cuts } : null;
}
/**
 * The surface as it opens, `opens`, with the cuts made that the state `st` has, seen and unseen ones: { as, over, was }, that surface, a cut that ends each pair of pants of `st` and where that is on `as` ({ here, there, isOther }, each { pants, end } by their numbers),
 * and the Length and the Twist that each cut of `st` has there. Null where it comes out otherwise.
 *   A cut goes round two ends that there are already. Often another one round the same two is as long: a surface with four cone points opens as its own mirror image. Which of the two the page has the cut says (`way`, carve.js), but an old link does not, and there the one has the Twist of the other
 *   the other way. So a cut is asked for from both of its sides, by the two ends that the page was asked for first, and the way is taken that leaves the fewest sliders to be taken back.
 *   A pair of pants is told by one of its two hexagons, and from one of its three ends on: by what was cut first, and by which end was asked for first (carve.js). Told by the other one (`isOther`) it begins on each of its cuts half of the way round farther on. So it is
 *   with every fourth cut of `3333` that comes after another one was healed.
 */
function cutAs({ pants, cuts }, opens) {
  const all = Object.keys(cuts), round = ([a, b, c]) => [[a, b, c], [b, c, a], [c, a, b]], isOne = (p, q) => samePants([p], [q]), isMade = (of, { c }) => c === undefined || of.has(`${c}`), said = (of, e) => (e.c === undefined ? e : { ...e, c: Number(of.get(`${e.c}`)) });
  function* ways(as, of) {
    if (of.size === all.length) { yield laidOn(as, of); return; }
    for (const [a, b, { c }] of pants.flatMap(round).filter(([a, b, c]) => isMade(of, a) && isMade(of, b) && !isMade(of, c))) {
      const next = { ...as, st: cloneState(as.st) };
      let id;
      try { ({ id } = doCut(next, said(of, a), said(of, b), cuts[c].way === -1 ? 1 : 0)); } catch { continue; }
      yield* ways(next, new Map([...of, [`${c}`, `${id}`]]));
    }
  }
  function laidOn(as, of) {
    const its = as.st.pants, over = pants.map((ends, pants) => {
      const [a, b, c] = ends.map((e) => said(of, e)), end = ends.findIndex((e) => e.c !== undefined), at = (p) => its.findIndex((q) => round(q).some((r) => isOne(p, r))), same = at([a, b, c]), there = same < 0 ? at([b, a, c]) : same;
      return { here: { pants, end }, there: { pants: there, end: there < 0 ? -1 : its[there].findIndex((e) => isOne([e], [said(of, ends[end])])) }, isOther: same < 0 };
    });
    if (over.some(({ there }) => there.pants < 0)) return null;
    const was = Object.fromEntries(all.map((id) => { const { len, tw } = as.st.cuts[of.get(id)]; return [id, { len, tw: wrapTw(over.reduce((t, { isOther }, y) => t + (isOther ? 0.5 * pants[y].filter((e) => `${e.c}` === id).length : 0), tw)) }]; }));
    return { as, over, was, far: all.reduce((sum, id) => sum + moved(was[id], cuts[id]), 0) };
  }
  // (the cuts that a surface opens with and nobody can heal, round a handle, a mirror or a crosscap or between two corners, are named by what they go round. The number of any other cut is its place in the list, and in an address another one may have it)
  const named = new Map(Object.entries(opens.st.cuts).map(([id, c]) => [roundWhat(c), id])), kept = all.filter((id) => roundWhat(cuts[id]) && named.has(roundWhat(cuts[id])));
  let best = null, left = MOST_WAYS;
  for (const way of ways(opens, new Map(kept.map((id) => [id, named.get(roundWhat(cuts[id]))])))) {
    if (way && !(way.far >= best?.far)) best = way;
    if (best?.far === 0 || !--left) break;
  }
  return best && { ...best, as: refresh(best.as) };
}
/** In a word what a cut goes round that nobody can heal: a handle, a mirror, a crosscap, two corners. '' for any other. (Where its sliders stand, and how the shape is wound about it, are no part of that: carve.js) */
export const roundWhat = ({ len, tw, vis, way, tw0, len0, from, ...what }) => Object.entries(what).sort().join();
/** So many ways are tried: each more is one cut more, some 5 to 50 ms. */
const MOST_WAYS = 8;
