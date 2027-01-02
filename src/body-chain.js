// body-chain.js — the pattern a surface opens with, cut the way a given model is cut.
//
// His ask of Wed 23 Dec 2026, 22:45, about the Fenchel–Nielsen cuts: "Ideally, use the same shape, and the cut functionality works
// with it." The closed body of a surface (body-map.js) knows its places in the pattern the surface opens with. A model made by other
// cuts has other pairs of pants, and its Lengths and Twists are told along other curves. So the pattern of home is cut here as the
// model is, by the page's own Cut (carve.js), which moves no pattern: what comes out is one pattern told in the model's own words,
// and from there to the model itself only the Lengths and the Twists change.
//
// A model says how its pairs of pants hang together, and not which hole of the body is which: any handle may stand for any other,
// with its two ends one way round or the other. Of all the ways, the one is taken whose Lengths and Twists are nearest the model's.
//
// Nor do its numbers say how the print is wound about a cut. A Twist that he has drawn far is as near to that of the cut over the other side of the shape, and 2223 cut about P and R and turned by half a turn had its cut on the back in
// the page of its own address, until Wed 30 Dec 2026. So a cut remembers the Twist that it was made with, `tw0`, and its `way` (carve.js): where they are known the search goes by them. An address says them where its numbers would
// have the shape wound otherwise, and there alone (windsItself).
// What lies between a crown's neck and its mirror with corners the page never cuts: it goes with the neck as it is (body-crown.js), and a
// surface that has nothing else (∗642, ∗2223, 2∗32) is cut as it opens.
// Pure: no DOM, no WebGL.
//
//   likeCut(home, model) -> { st, geo, from, ends, cost } | null
//        st     the home's pattern in the model's words: its pants, its cuts' names; the Lengths and Twists are what that pattern has
//               (a Twist can lie outside −½ … ½ by a whole turn: the slide from it to the model's is then the short way round)
//        geo    its geometry, standing in its own home frame (st.view the identity)
//        from   carries a place of the home model's home frame into this one's
//        ends   which end of the home each end of the model is, by their keys (tree.js, keyOf)
//        (st's cuts have the Twists that the home's pattern has along them, and their ways over the shape: windingOf(st) has these, by the cuts' names, and windBy(st, winding) gives them to a state; woundAs(st): what a state has been given)
//   windsItself(st, isOwn)   is the shape of this state wound as the search would have it by its Lengths and Twists alone? isOwn: the surface is cut as it opens
//   hasOwnMap(st)        oo and ooo: cut as they open they are laid by a map of their own where nothing but the numbers is told, and not by this search (body-map.js, bodyBy)

import { apply, det, dist, I3, inv, mul, mulAll, tx } from './hyp.js';
import { cut, findArc } from './carve.js';
import { createRest, whole } from './in-steps.js';
import { cloneState, geometry, incidence, inCollar, keyOf, wrapTw } from './tree.js';
import { collarOf, withCollars } from './body-crown.js';

/** Is this cut an end of the surface (one of a handle's, a mirror, a cross-cap, a funnel), and no curve between two pairs of pants the page can make? */
const isEnd = (c) => c.o !== undefined || c.mir !== undefined || c.cross !== undefined || c.crown !== undefined || c.arc !== undefined || !!c.open;
/** Has the cut a Twist: is there a pair of pants on either side of it, and is it no arc from mirror to mirror? */
const hasTwist = (c) => c.tw !== undefined && (!isEnd(c) || c.o !== undefined || c.crown !== undefined);
/** An end by its key; and the mirror image of a cone point, where one stands alone in a mirror with corners, by another than the point itself. */
const nameOf = (e) => keyOf(e) + (e.twin && e.f !== undefined ? '~' : '');
/** What an end of a pair of pants is, for telling which ends may stand for each other. Where mirrors with corners are all there is, each stands for itself. */
function sortOf(st, e) {
  if (st.mirrorDouble) return nameOf(e);
  if (e.f !== undefined) return 'cone ' + st.orders[e.f];
  const c = st.cuts[e.c];
  if (c.o !== undefined) return 'handle';
  return c.open ? 'funnel' : c.mir !== undefined ? 'mirror' : c.cross !== undefined ? 'cross' : c.crown !== undefined ? 'crown ' + collarOf(st, e.c).word : 'cut';
}

/** Which of its ends each step cuts about: the pants of a model taken off one at a time, each at the one cut it has left. (Nothing beyond the neck of a crown is cut.) */
function peel(st) {
  const known = new Set(), left = new Set([...st.pants.keys()].filter((y) => !st.mirrorDouble && !inCollar(st.pants[y]))), steps = [];
  const isKnown = (e) => (e.c === undefined || isEnd(st.cuts[e.c]) ? true : known.has(e.c));
  while (left.size > 1) {
    let best = null;
    for (const y of left) {
      const open = st.pants[y].filter((e) => !isKnown(e));
      if (open.length !== 1) continue;
      // (a handle's own two ends first: that cut is home's own, or a short one)
      const two = st.pants[y].filter((e) => isKnown(e)), own = two[0].c !== undefined && two[0].c === two[1].c;
      if (!best || (own && !best.own)) best = { y, two, own, c: open[0].c };
    }
    if (!best) return null;
    known.add(best.c); left.delete(best.y); steps.push(best);
  }
  return steps;
}

/**
 * How far a way of cutting is from the model's: by the logarithm of each Length, by each Twist, for every end that would change its name, and a little for the mirror image of all the curves. An end changes its name only where
 * there is no other way: the address of a page tells nothing of how its cuts came about, and what he has cut and slid is to stand on the shape where he left it when he comes back. (Until Thu 24 Dec 2026, 15:00, a name
 * cost next to nothing. From about twice its Length on, a cut round P and Q of 22222 came back round two other tips, P and Q with it: so did 18 of 42 cuts by a random hand, and 1 of them now)
 */
const WIDE = 1, TURNED = 1.5, RENAMED = 2, REFLECTED = 0.2;
const farLength = (L, L0) => WIDE * Math.log(L / L0) ** 2, farTwist = (d) => TURNED * d * d;
/**
 * The most cuts that are tried for one model: ooo asked for 20 at most and five cone points for 40; genus 4 has more ways than this, and the best of the first is taken.
 * (The surface he cut himself is found with its own names, among them.) And how many tiles the page's search may walk for each (carve.js): what is there it finds much sooner.
 */
const TRIES = 60, WALK = 2000;

/** What is worked out for a home but once: its ends, the ways it is like itself, and the states made by cutting it, by the curves cut. */
const known = new WeakMap();

export const windingOf = (st) => Object.fromEntries(Object.entries(st.cuts).filter(([, x]) => hasTwist(x)).map(([c, { tw, len, way = 0 }]) => [c, { tw0: tw, len0: len, way }]));
export const woundAs = (st) => Object.fromEntries(Object.entries(st.cuts).filter(([, x]) => x.tw0 !== undefined).map(([c, { tw0, len0, way = 0 }]) => [c, { tw0, len0, way }]));
/** Is it known of this state how its shape is wound? */
export const isWound = (st) => Object.values(st.cuts).some((x) => x.tw0 !== undefined);
export function windBy(st, winding) { for (const [c, x] of Object.entries(winding)) if (st.cuts[c]) Object.assign(st.cuts[c], x); }
/** The same for a shape whose body has been made afresh, by its numbers: which way it came to its cuts says nothing of that one (model.js, wentWord). */
export function windAnew(st, winding) { for (const x of Object.values(st.cuts)) delete x.from; windBy(st, winding); }
/** So much nearer the search has to find the one than the other, to be sure of it in every browser and after five decimals of an address. */
const SURE = 1e-3;
/** On a shape of more pairs of pants than this it has not the tries for every way (TRIES), and begins with the curves that are as long: a Length that he has slid by more leads it to others. */
const FEW = 3, AS_LONG = 0.05;
export const hasOwnMap = ({ H, pants }) => (H === 2 || H === 3) && pants.length === 2 * (H - 1);
/**
 * The search meets two ways of cutting that may be this one: all the curves over the first of their sides, and all of them over the other (`mirror`). It takes the nearer, and turns that by less than half a turn. A longer way than the shortest (-2) it does not look for.
 * The surface's own cuts it has before it begins, whatever their Lengths are, and their Twists to the last digit: half a turn it takes to the left (Math.round). (An old link to 3333 at half a turn opened right, and had `wound=1` put behind it all the same)
 * Which of the two this one is its ways say. Where no cut has any, as the second of two that cross on oof, it may be either, and the one that asks for more is counted with; but one that is its own mirror image, and has no cut on the other side, has no rival in that.
 */
export function windsItself(st, isOwn = false) {
  const its = Object.values(st.cuts).filter((x) => hasTwist(x) && x.tw0 !== undefined), ways = new Set(its.map((x) => x.way).filter(Boolean)), isOver = !ways.has(1);
  const far = (f) => its.reduce((sum, x) => sum + farTwist(f(x) - Math.round(f(x))), 0), isAlike = !ways.has(-1) && far((x) => 2 * x.tw0) < SURE;
  const own = far((x) => x.tw - x.tw0) + (isOver && !isAlike ? REFLECTED : 0), other = isAlike ? Infinity : far((x) => x.tw + x.tw0) + (isOver ? 0 : REFLECTED);
  const turns = (x) => { const d = x.tw - x.tw0; return Math.abs(d) < 0.5 - SURE || (isOwn && d === -0.5); }, isFound = (x) => isOwn || st.pants.length <= FEW || Math.abs(Math.log(x.len / x.len0)) <= AS_LONG;
  return ways.size < 2 && !ways.has(-2) && own < Math.min(other, RENAMED) - SURE && its.every((x) => turns(x) && isFound(x));
}

/** The ends of the surface that a state's pants have, each { e, key, sort }: a crown is one of them, by its neck. Of a surface that is all mirrors with corners, every end there is, once. */
function endsOf(st) {
  const out = [];
  for (const p of st.pants) for (const e of p) {
    if (st.mirrorDouble ? out.some((x) => x.key === nameOf(e)) : inCollar(p)) continue;
    const sort = sortOf(st, e);
    if (sort !== 'cut') out.push({ e, key: nameOf(e), sort });
  }
  return out;
}

/** Every way the end e of the state st can go on one of `homeEnds` that `as` has left: [as with it, …], itself first. A handle's two ends go together. */
function waysOf(st, homeEnds, as, e) {
  const key = nameOf(e);
  if (as.has(key)) return [as];
  const taken = new Set(as.values()), sort = sortOf(st, e), out = [];
  for (const x of homeEnds) {
    if (x.sort !== sort || taken.has(x.key)) continue;
    const next = new Map(as).set(key, x.key);
    if (sort === 'handle') next.set(keyOf({ c: e.c, s: 1 - e.s }), keyOf({ c: x.e.c, s: 1 - x.e.s }));
    if (x.key === key) out.unshift(next); else out.push(next);
  }
  return out;
}

/**
 * The ways a home is like itself: the motions of its pattern that carry its pairs of pants onto its pairs of pants, each as the ends it takes to one
 * another, { ends: Map of keys, move: the motion, in the picture }. oo has four, ooo six. And `mirror`: the reflection in its seams, which takes every
 * end to itself and turns every Twist about; null where the home stands twisted. A surface with many ends counts as having none but the plain one.
 */
function likenesses(h0, homeEnds) {
  const geo = geometry(h0), steps = peel(h0), out = [], r = h0.root, H = geo.hex[r], even = Object.values(h0.cuts).every((c) => !c.tw || Math.abs(Math.abs(c.tw) - 0.5) < 1e-12);
  const mirror = even && !h0.mirrorDouble ? mulAll(geo.M[r], H.refl[0], inv(geo.M[r])) : null, plain = { ends: new Map(homeEnds.map((x) => [x.key, x.key])), move: I3 };
  if (!steps || homeEnds.length > 8 || !even || h0.mirrorDouble) return { all: [plain], mirror };
  let ways = [new Map()];
  for (const x of homeEnds) ways = ways.flatMap((as) => waysOf(h0, homeEnds, as, x.e));
  const keys = h0.pants.map((p) => p.map(keyOf));
  for (const own of ways) {
    const as = withCollars(h0, h0, own);
    // the cuts between the pants, one after another as the pants are taken off; and is the turn of every pair of pants kept, or every one turned about?
    const to = new Map(as);
    let turn = 0, all = true;
    for (const { y, c } of [...steps, { y: -1 }]) {
      const list = y >= 0 ? [y] : keys.map((_, k) => k);
      for (const z of list) {
        const want = keys[z].map((k) => to.get(k)), w = keys.findIndex((k) => want.filter(Boolean).every((x) => k.includes(x)) && want.filter(Boolean).length > 1);
        if (w < 0) { all = false; break; }
        if (y >= 0) { const left = keys[w].filter((k) => !want.includes(k)); if (left.length !== 1) { all = false; break; } to.set('c' + c, left[0]); continue; }
        const at = want.map((k) => keys[w].indexOf(k)), way = (at[1] - at[0] + 3) % 3 === 1 ? 1 : -1;
        if (at.includes(-1) || (turn && way !== turn)) { all = false; break; }
        turn = way;
      }
      if (!all) break;
    }
    if (!all || !Object.keys(h0.cuts).every((c) => { const x = to.get('c' + c) || to.get('c' + c + '-') || to.get('c' + c + '+') || ''; const d = h0.cuts[x.replace(/[^0-9]/g, '')]; return d && Math.abs(d.len - h0.cuts[c].len) < 1e-9; })) continue;
    const ids = new Map([...to].filter(([k]) => !as.has(k)).map(([k, x]) => [Number(k.slice(1)), { id: Number(x.slice(1)) }])), told = tellIn(h0, h0, as, ids);
    if (told) out.push({ ends: own, move: mul(told.root, inv(geo.M[r])) });
  }
  return { all: out.length ? out : [plain], mirror };
}

/** Is a state cut as the other is: the same pairs of pants, with the same Lengths and Twists? */
const cutTheSame = (a, b) => a.pants.length === b.pants.length && a.pants.every((p, y) => p.every((e, i) => keyOf(e) === keyOf(b.pants[y][i])))
  && Object.entries(a.cuts).every(([c, x]) => b.cuts[c] && Math.abs(x.len - b.cuts[c].len) < 1e-9 && Math.abs((x.tw || 0) - (b.cuts[c].tw || 0)) < 1e-9);

/** The home's pattern cut as the model is: see above. */
export const likeCut = (home, model) => whole(liking(home, model, createRest()));
/** The same in steps (in-steps.js): on a sphere with many points each way that is tried takes some hundredths of a second. */
export function* liking(home, model, pause) {
  const st = model.st, h0 = home.st, ends = endsOf(st), homeEnds = endsOf(h0);
  if (!ends || !homeEnds || st.elementary || ends.length !== homeEnds.length) return null;
  // Where it is still cut as it opens there is nothing to be looked for. (A sphere with eight points and more has so many likenesses to itself that the search below ended before it had met the plain one:
  // at a press of the scissors every point of 666666666 had its name three tips on, 22222222222222222 had no body, and the page stood still for two seconds. A reader found it, Thu 24 Dec 2026.)
  if (cutTheSame(st, h0)) {
    const out = cloneState(st);
    out.view = I3.slice();
    return { st: out, geo: geometry(out), from: mul(inv(nearestOf(geometry(h0), st.root)), h0.view), ends: new Map(ends.map((x) => [x.key, x.key])), cost: 0 };
  }
  const steps = peel(st);
  if (!steps) return null;
  if (!known.has(h0)) known.set(h0, { made: new Map(), ...likenesses(h0, homeEnds) });
  // (told how its print is wound, every end is itself, and every cut goes over the side that it was made on)
  return (isWound(st) && (yield* search(home, model, steps, ends, homeEnds, true, pause))) || (yield* search(home, model, steps, ends, homeEnds, false, pause));
}
function* search(home, model, steps, ends, homeEnds, isTold, pause) {
  const st = model.st, h0 = home.st, { made, all: likes, mirror } = known.get(h0), homeEnd = new Map(homeEnds.map((x) => [x.key, x]));
  let left = TRIES;
  const pairOf = (a, b) => [a.word, b.word].sort().join('+');
  /** How long the curve about the ends a and b is; null where the page finds none that it can cut. */
  function lengthOf(at, a, b) {
    const word = pairOf(a, b), known = (at.lengths ??= new Map());
    if (known.has(word)) return known.get(word);
    let len = null;
    try { const arc = findArc(at.st, a.end, b.end, (at.geo ??= geometry(at.st)), WALK, WALK); if (arc && !arc.tooLong) len = arc.len; } catch { /* (the walk to it is too long: another way round will do) */ }
    known.set(word, len);
    return len;
  }
  /**
   * The state with that curve cut; null where the page refuses it. (It is known by the curves in the order they were cut: the page may refuse in one order what it
   * makes in another, and an address is to have the same body whatever was asked before.)
   */
  function cutAlso(at, a, b, other = 0) {
    if (left-- <= 0) return null;
    const pair = pairOf(a, b), word = at.word + ' ' + pair + (other ? '~' : '');
    if (made.has(word)) return made.get(word);
    let out = null;
    try {
      const r = cut(at.st, a.end, b.end, { walkMax: WALK, lookMax: WALK, other });
      out = { st: r.st, word, ids: new Map(at.ids).set(pair, r.id) };
    } catch { /* (too long, or too stretched, for the page to cut: another way round will do) */ }
    made.set(word, out);
    return out;
  }
  /** Where the search looks for a cut: at the Twist that it was made with, or else at the one that it has. */
  const standsAt = (x) => (isTold ? x.tw0 : undefined) ?? x.tw;
  let best = null;
  const done = () => best && best.cost < 1e-9;
  /** Of the ways to go on, one for each that no likeness of home (of those that leave the ends chosen before where they are) carries onto another. */
  function apart(ways, before, e) {
    const key = nameOf(e), still = likes.filter((g) => [...before.values()].every((x) => g.ends.get(x) === x)), out = [], seen = new Set();
    for (const as of ways) {
      if (seen.has(as.get(key))) continue;
      out.push(as);
      for (const g of still) seen.add(g.ends.get(as.get(key)));
    }
    return out;
  }
  const choose = (as, e) => (as.has(nameOf(e)) ? [as] : isTold ? waysOf(st, homeEnds, as, e).slice(0, 1) : apart(waysOf(st, homeEnds, as, e), as, e));
  /** Go on from `at` (home cut so far) with the model's step k, the ends told apart as `as`, and `ids`: the model's cuts there. */
  function* go(k, at, as, ids, cost) {
    if (done() || (best && cost >= best.cost)) return;
    if (k === steps.length) { settle(at, as, ids); return; }
    const [e, f] = steps[k].two, plain = (x) => x.c !== undefined && !isEnd(st.cuts[x.c]);
    const told = (x, a) => (plain(x) ? { word: ids.get(x.c).word, end: { c: ids.get(x.c).id } } : { word: a.get(keyOf(x)), end: homeEnd.get(a.get(keyOf(x))).e });
    const next = [];
    for (const a1 of plain(e) ? [as] : choose(as, e)) for (const a2 of plain(f) ? [a1] : choose(a1, f)) {
      yield* pause();
      const a = told(e, a2), b = told(f, a2), len = lengthOf(at, a, b);
      if (len !== null) next.push({ a, b, as: a2, cost: cost + farLength(st.cuts[steps[k].c].len, len) });
    }
    // (the likeliest first; of two alike, but for what a length is off in its last digits, the one that came first, which keeps more names. A curve is cut only where the way goes on with it: a cut costs
    // many times what its length does)
    for (const { a, b, as: a2, cost: sum } of next.sort((p, q) => Math.round(1e9 * p.cost) - Math.round(1e9 * q.cost))) {
      if (done() || (best && sum >= best.cost)) return;
      yield* pause();
      const to = cutAlso(at, a, b, isTold && st.cuts[steps[k].c].way < 0 ? 1 : 0);
      if (to) yield* go(k + 1, to, a2, new Map(ids).set(steps[k].c, { word: '(' + pairOf(a, b).replace(/\+/g, '&') + ')', id: to.ids.get(pairOf(a, b)) }), sum);
    }
  }
  /** Every curve is cut: tell the state in the model's words, and see how far it and all that are like it are from the model. */
  function settle(at, as0, ids) {
    // (the ends of the pants left over, still to be told apart)
    let all = [as0];
    for (const x of ends) all = all.flatMap((as) => choose(as, x.e));
    for (const as of all) {
      const told = tellIn(at.st, st, withCollars(st, h0, as), ids);
      if (!told) continue;
      // (told, the image too, but where a cut is said to go over the other side: that one has been cut there. The link of a shape of oof that had been cut twice showed it wound the other way, for the search had been told and looked at the one alone)
      for (const over of mirror && !(isTold && Object.values(st.cuts).some((x) => x.way < 0)) ? [false, true] : [false]) {
        let cost = over ? (isTold ? SURE : REFLECTED) : 0;
        for (const [c, x] of Object.entries(st.cuts)) {
          const y = told.st.cuts[c];
          cost += farLength(x.len, y.len);
          if (hasTwist(x)) { const d = standsAt(x) - (over ? -y.tw : y.tw); cost += farTwist(d - Math.round(d)); }
        }
        for (const g of likes) {
          let sum = cost;
          for (const [k, x] of as) if (g.ends.get(x) !== k) sum += RENAMED;
          if (!best || sum < best.cost - 1e-9) best = { told, over, like: g, ends: new Map([...as].map(([k, x]) => [k, g.ends.get(x)])), cost: sum };
        }
      }
    }
  }
  // (cut as it opens, only longer, shorter or turned, it has every cut already, and by its own name: the page's Cut makes none longer than 7, and a cushion with thirteen cone points opens with such)
  const joined = (x) => x.pants.map((p) => p.map(nameOf).join()).join(';');
  if (joined(st) === joined(h0)) settle({ st: h0 }, new Map(ends.map((x) => [x.key, x.key])), new Map(Object.keys(st.cuts).filter((c) => !isEnd(st.cuts[c])).map((c) => [Number(c), { id: Number(c) }])));
  yield* go(0, { st: h0, word: '', ids: new Map() }, new Map(), new Map(), 0);
  if (!best) return null;
  let { told: { st: out, root }, over, like } = best;
  out = cloneState(out);
  for (const [c, x] of Object.entries(out.cuts)) if (hasTwist(x)) { if (over) { x.tw = -x.tw; x.way = isTold ? st.cuts[c].way : -(x.way || 0); } x.tw += Math.round(standsAt(st.cuts[c]) - x.tw); }
  const geo = geometry(out);
  // (the mirror image of all the curves: a front hexagon there is the image of a back one)
  if (over) root = mulAll(mirror, root, geo.hex[out.root].refl[0]);
  return { st: out, geo, from: mul(inv(mul(like.move, root)), h0.view), ends: best.ends, cost: best.cost };
}

/**
 * The state `at`, a pattern cut as `st` is, told in st's own words: its pants and its cuts' names. as: st's ends there, by their keys;
 * ids: st's other cuts there. A pair of pants whose ends come the other way round is the same one with its front and its back
 * exchanged: its hexagon then begins half a turn further along each cuff.
 * -> { st, root: where the first hexagon of st's root lies in the picture of `at` }
 */
function tellIn(at, st, as, ids) {
  const keyAt = (e) => (e.c !== undefined && ids.has(e.c) ? 'c' + ids.get(e.c).id : as.get(nameOf(e))), geo = geometry(at), where = [];
  for (const p of st.pants) {
    const want = p.map(keyAt), y = at.pants.findIndex((q) => want.every((k) => q.some((e) => nameOf(e) === k)));
    if (y < 0) return null;
    const turn = want.map((k) => at.pants[y].findIndex((e) => nameOf(e) === k));
    where.push({ y, turn, over: (turn[1] - turn[0] + 3) % 3 === 2 });
  }
  const out = cloneState(st), { sides } = incidence(st);
  for (const [c, x] of Object.entries(out.cuts)) {
    const id = ids.has(Number(c)) ? ids.get(Number(c)).id : at.pants.flat().find((e) => keyOf(e) === keyAt(st.pants[sides[c].find(Boolean).y][sides[c].find(Boolean).i])).c, was = at.cuts[id];
    x.len = was.len; x.way = was.way;
    if (hasTwist(x)) x.tw = wrapTw(was.tw - sides[c].reduce((s, q) => s + (where[q.y].over ? 0.5 : 0), 0));
  }
  out.view = I3.slice();
  const g = geometry(out), r = st.root, { y, turn, over } = where[r], i = st.pants[r].findIndex((e) => e.c !== undefined);
  if (i < 0) return { st: out, root: mul(nearestOf(geo, y), ontoEnds(g.hex[r], geo.hex[y], turn, over)) };
  const E = geo.hex[y].end[turn[i]];
  return { st: out, root: mulAll(nearestOf(geo, y), E.K, over ? tx(E.len / 2) : I3, inv(g.hex[r].end[i].K)) };
}
/**
 * The motion of one hexagon onto another that has the same ends, for a surface that is one pair of pants with no cut and no rim (237, iii): its cone points and its cusps are three
 * vectors, and the motion takes the one's three to the other's. turn: which end of B each of A's is; over: A's front is B's back.
 */
function ontoEnds(A, B, turn, over) {
  const at = (E) => (E.kind === 'cusp' ? E.X : E.P), columns = (V) => [0, 1, 2].flatMap((k) => V.map((v) => v[k])), from = columns(A.end.map(at)), to = columns(turn.map((k) => (over ? apply(B.refl[0], at(B.end[k])) : at(B.end[k])))), [a, b, c, d, e, f, g, h, i] = from, D = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  return mul(to, [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d].map((v) => v / D));
}

/**
 * Where the front hexagon of the pants y lies in the picture, of its copies one near the middle: the one the tree of pants leads to may lie far beyond a long cut, and a motion from there has lost its
 * last digits. (Not one that is seen in a mirror, as the pants of a crown's neck are from beyond it: there its front is where its back should be.)
 */
function nearestOf(geo, y) {
  const r = geo.st.root, todo = [{ y: r, par: 0, M: geo.M[r] }], seen = [], far = (t) => apply(t.M, geo.hex[t.y].centre)[2], turned = det(geo.M[r]) < 0;
  let best = null, least = Infinity;
  for (let k = 0; k < todo.length && (k < 60 || !best) && k < 2000; k++) {
    const t = todo[k];
    if (t.y === y && t.par === 0 && far(t) < least - 1e-9 && det(t.M) < 0 === turned) { best = t.M; least = far(t); }
    for (const n of geo.nb[t.y][t.par]) {
      const M = mul(t.M, n.M), c = apply(M, geo.hex[n.y].centre), name = `${n.y},${n.par}`;
      if (seen.some((x) => x.name === name && dist(x.c, c) < 1e-4)) continue;
      seen.push({ name, c }); todo.push({ y: n.y, par: n.par, M });
    }
  }
  return best || geo.M[y];
}
