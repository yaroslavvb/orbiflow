// mini-shape.js — a surface in the shape that Orbiflow Mini has it in: as it opens, its sliders where they were then and with no cut of one's own. M opens the view there (page-url.js, miniAddress).
//
//   asMiniHasIt(m, at)   that surface under the picture of `m`: what stands at the place `at` of the picture is there still, and what the picture stands on under "Time + Color" goes along (tc-kernel.js, tcStanding). `m` itself where it is so, and null where
//                        nobody can tell how it was cut. `m` stays as it is.
//
// A slider is taken back as a hand would take it back. A cut moves nothing in the picture, but the surface is told from other pairs of pants afterwards, of which Mini knows nothing. So the surface that opens is cut in the same way, round the same ends one after another, and
// laid over the one on the page, one pair of pants on the other: as it lies then, it lies without the cuts. (Until Wed 30 Dec 2026 Mini was given the place as those other pants tell it, and after two cuts in three it opened at another part of the surface)

import { inv, mul, ORIGIN } from './hyp.js';
import { invMove, modelOf, move, reshapeFlat } from './flat.js';
import { cloneState } from './tree.js';
import { doCut, makeModel, refresh, samePants, setLen, setTw, settle, sigOf } from './model.js';
import { tcCutAnew, tcStandAgain, tcStanding, tcToldFrom } from './tc-kernel.js';

/** (an address has a Length and a Twist to the fifth decimal) */
const isMoved = (a, b) => Math.abs(a.len - b.len) > 1e-4 || Math.abs(a.tw - b.tw) > 1e-4;

export function asMiniHasIt(m, at = ORIGIN) {
  if (m.kind === 'H') return curved(m, at);
  if (m.kind !== 'E') return m;
  const opens = makeModel(sigOf(m));
  return m.euclid ? slidBack(m, isMoved(m.st, opens.st) ? [[0, opens.st]] : [], at) : pillow(m, opens, at);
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
  if (!isMoved(m.st, shape) && told.every((v, i) => v === [1, 0, 0, 1, 0, 0][i])) return m;
  opens.st.view = mul(reshapeFlat({ ...m.st }, shape, at).view, invMove(move(...on(x, y), Math.atan2(e1[1], e1[0]))));
  return opens;
}

function curved(m, at) {
  const { st } = m, opens = makeModel(sigOf(m)), isCut = !samePants(st.pants, opens.st.pants), like = isCut ? cutAs(st, refresh(opens)) : { as: opens, of: new Map(Object.keys(st.cuts).map((id) => [id, id])) };
  if (!like) return null;
  const { as, of, over } = like, back = [...of].map(([id, x]) => [id, as.st.cuts[x]]).filter(([id, c]) => isMoved(st.cuts[id], c)), its = slidBack(m, back, at);
  if (!isCut) return its;
  // (the cuts of `as` have moved nothing in its picture: one motion carries it onto that of `its`, and each pair of pants says which. The one that stands nearest says it with the most digits)
  opens.st.view = mul(over.map(([y, x]) => mul(its.geo.M[y], inv(as.geo.M[x]))).reduce((p, q) => (q[8] < p[8] ? q : p)), opens.st.view);
  settle(refresh(opens), at);
  // (what was laid over the shape before the slider went is not told of the one after it: with both, the colours stay behind)
  if (!back.length) tcCutAnew(its.st, its.geo.M, opens.st, opens.geo.M, true);
  return opens;
}
/**
 * The surface as it opens, `opens`, with the cuts made that the state `st` has, seen and unseen ones: { as, of, over }, that surface, which of its cuts each cut of `st` is, and which of its pairs of pants stand as which of `st` do. Null where it comes out otherwise.
 */
function cutAs({ pants, cuts }, opens) {
  let as = { ...opens, st: cloneState(opens.st) };
  const all = Object.keys(cuts), of = new Map(all.filter((id) => opens.st.cuts[id]?.vis).map((id) => [id, id])), isMade = ({ c }) => c === undefined || of.has(`${c}`), said = (e) => (e.c === undefined ? e : { ...e, c: Number(of.get(`${e.c}`)) });
  const turns = ([a, b, c]) => [[a, b, c], [b, c, a], [c, a, b]], hasIt = (p) => as.st.pants.some((q) => turns(q).some((t) => samePants([t], [p.map(said)])));
  while (of.size < all.length) {
    // (every cut goes round two ends that there are already, in one order or another. And of the two hexagons of the new pair of pants the one is told that was told then: with the ends asked for the other way round it may be the other)
    const p = pants.flatMap(turns).find(([a, b, c]) => isMade(a) && isMade(b) && !isMade(c)), was = as;
    if (!p || ![[p[0], p[1]], [p[1], p[0]]].some((two) => {
      as = { ...was, st: cloneState(was.st) };
      try { of.set(`${p[2].c}`, `${doCut(as, ...two.map(said)).id}`); } catch { return false; }
      return hasIt(p) || (of.delete(`${p[2].c}`), false);
    })) return null;
  }
  const over = pants.map((p, y) => [y, as.st.pants.findIndex((q) => samePants([q], [p.map(said)]))]).filter(([, x]) => x >= 0);
  return over.length && pants.every(hasIt) ? { as: refresh(as), of, over } : null;
}
