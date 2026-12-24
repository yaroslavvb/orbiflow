// lie.js — how a zip lies on its ball, in numbers (moves.js draws it).
//
// What a zip leaves over of the word round a hole is drawn off into a LOOP: a small round hole of its own, which touches the
// pair's in one point, where the ends of the pair come together. So the pair has a whole round hole to itself, or, the second
// pair of a handle, a hole for each of its edges, and shutting that shuts the pair and nothing else. The loops are left beside
// the line that was zipped, and go from there over the sheet to where the next picture has them (view.js, nextLooks).
//
// Until Thu 24 Dec 2026 the next picture took the last one's place in one frame, and what was left open leapt with it, by up
// to two and a half radii of the ball. His note of Wed 23 Dec, 17:40, on oo: "the third step when the handles get merged. The
// other parts just jump to the other side ... the other lines should just gradually migrate to make the hole on the other side."

import { SIZES } from '../geo/layouts.js';
import { angleOf, siteBeside, sphereSite } from '../geo/sites.js';
import { TAU, cross, dot, len, rotate, scale } from '../geo/vec.js';
import { zips } from './engine.js';
import { rimKeys, holeRadius, ballLook, cloneLook, LAYOUT0 } from './view.js';

/** On a ball of radius 1: the radius of a loop, of the round hole that the pair has beside it, and how far apart the middles of the two are. */
export const LOOP = 0.09, PAIR = SIZES.hole, APART = PAIR + LOOP;

/** The direction round the site s in which the site t lies. */
export const toward = (s, t) => angleOf(LAYOUT0.sites[s].site, LAYOUT0.sites[t].site.n);

/** Of the sites that the loops of a step go to, the one that its seam is laid toward: the lowest that is not `here`, where they are now. */
const onward = (sites, here) => sites.filter((t) => t !== here).sort((a, b) => a - b)[0];

/**
 * The rims that a step's zip touches (one, or a handle's two), and how each of them is gathered for it: [{ site, r0, r1, a0, a1, pair, loops }]
 *   r0, r1    its radius, as the picture before has it and gathered
 *   a0, a1    the direction round the site, before and gathered, from which on the pair's edges follow each other: a loop comes out there, or, if
 *             nothing is left over there, the pair's own ends meet
 *   pair      its edges of the pair, from that direction on
 *   loops     what is left over: [{ edges, off, half }], off: 0 in that direction, pi opposite to it, between the pair's two edges; half: half of the
 *             turn that its edges have on the rim before
 */
export function rimsOf(s) {
  const comp = s.before.comps[0], look = ballLook(s.looks0[0], comp), keys = rimKeys(comp), [A, B] = zips(s.before).get(s.id);
  const siteOf = (q) => look.rims.get(keys[q.r]);
  /** The rim of q, the pair's first edge there. `last`: what is left over before it; between: after it. to: the direction gathered, if it is not the one before. */
  const gathered = (q, { pair, last, between = [], to = null, alone = false }) => {
    const m = comp.rims[q.r].length, r0 = holeRadius(m), a0 = TAU * ((look.turns.get(keys[q.r]) || 0) + (q.p - last.length / 2) / m);
    const loops = [[last, 0], [between, Math.PI]].filter(([edges]) => edges.length).map(([edges, off]) => ({ edges, off, half: (Math.PI * edges.length) / m }));
    return { site: siteOf(q), r0, r1: loops.length || alone ? PAIR : r0, a0, a1: to ?? a0, pair, loops };
  };
  // two rims: a handle's holes. The loop lies away from the other hole, and so on top of the handle, where it is seen
  if (A.r !== B.r) return [[A, B], [B, A]].map(([q, other]) => {
    const rim = comp.rims[q.r];
    return gathered(q, { pair: [rim[q.p]], last: [...rim.slice(q.p + 1), ...rim.slice(0, q.p)], to: toward(siteOf(q), siteOf(other)) + Math.PI, alone: true });
  });
  const rim = comp.rims[A.r], between = rim.slice(A.p + 1, B.p), last = [...rim.slice(B.p + 1), ...rim.slice(0, A.p)], pair = [rim[A.p], rim[B.p]];
  // One rim. The seam lies along the way that things go from it, so that they go straight: out to the place of the cone point that it makes (zipview.js, stepsOf),
  // or to the site of the hole that does not stay
  const sites = [last, between].filter((edges) => edges.length).map((edges) => s.looksAfter[0].rims.get(keyOf({ edges }))), next = onward(sites, siteOf(A));
  const out = next === undefined ? null : toward(siteOf(A), next);
  if (A.s !== B.s) {
    const g = gathered(A, { pair, last, between });
    if (s.stand) return [{ ...g, a1: s.stand.a + Math.PI }];
    return [{ ...g, a1: out === null ? g.a0 : Math.cos(g.a0 - out) >= 0 ? out : out + Math.PI }];
  }
  // (the two edges of a crosscap stand side by side, so all that it leaves over lies together)
  return [last.length ? gathered(A, { pair, last, to: out }) : gathered(B, { pair: [pair[1], pair[0]], last: between, to: out })];
}
/** Where the pair's two edges meet when a purse has shut, on the ball L that the step begins on: a site there. */
export const cornerOf = (s, L) => { const [g] = rimsOf(s); return siteBeside(L.sites[g.site].site, g.r1 * L.R, g.a1 + Math.PI); };
/** The key, in the next picture, of the hole that a loop becomes. */
export const keyOf = (loop) => rimKeys({ rims: [loop.edges] })[0];
/** Of the rims a zip touches, the one with something left over; if there is none, the first. */
export const rimWithLoops = (rims) => rims.find((g) => g.loops.length) || rims[0];

/**
 * The direction in which the seam of a crosscap that is zipped from the rim g is highest: where the pair begins; or, if a loop comes out
 * there, across from that, so that the loop lies low, in the cleft between the two lobes.
 */
export const seamAxis = (g) => g.a1 + (g.loops.length ? Math.PI / 2 : 0);

/**
 * The way of a loop of the rim g over the ball L, from beside the seam of a pair that shut like a purse to the site `to`: along a great circle.
 * -> { angle, at(w): the site that its middle is after the part w of the way }: its word begins at that site's first axis, toward the seam at first
 */
export function arcOver(L, g, loop, to) {
  const from = siteBeside(L.sites[g.site].site, APART * L.R, g.a1 + loop.off), n = L.sites[to].site.n, axis = cross(from.n, n), l = len(axis), angle = Math.atan2(l, dot(from.n, n));
  const k = l > 1e-9 ? scale(axis, 1 / l) : from.n;
  return { angle, at: (w) => sphereSite(from.c, from.R, rotate(from.n, k, w * angle), rotate(from.e1, k, w * angle)) };
}

/** Where the word of a loop of the rim g begins once the loop has come to the site `to`, as an angle round that site. (Down a handle or out of a crosscap's cleft it goes with that beginning toward the foot: moves.js, wayOf.) */
export const beginsAt = (s, g, loop, to) => (s.info.kind === 'cap' ? angleOf(LAYOUT0.sites[to].site, arcOver(LAYOUT0, g, loop, to).at(1).e1) : toward(to, g.site));

/**
 * The look of the picture after a step as the loops arrive in it; `s.looksAfter[0]` says which sites it has (view.js, nextLooks). Of two loops the one on the side of
 * the new site goes there and the other stays; the word of each begins where its way has left it; and a crosscap stands as it was zipped.
 * The ball turns meanwhile to have in front what is zipped next (s.next): on ooo and oooo that was at the ball's edge, or behind it.
 */
export function arrived(s) {
  const look = cloneLook(s.looksAfter[0]), g = rimWithLoops(rimsOf(s)), keys = g.loops.map(keyOf);
  if (keys.length === 2) {
    const sites = keys.map((k) => look.rims.get(k)), to = onward(sites, g.site), goes = Math.cos(g.a1 - toward(g.site, to)) >= 0 ? 0 : 1;
    look.rims.set(keys[goes], to); look.rims.set(keys[1 - goes], sites.find((t) => t !== to));
  }
  if (s.info.kind === 'crosscap') look.axes.set(g.site, seamAxis(g));
  g.loops.forEach((loop, i) => look.turns.set(keys[i], beginsAt(s, g, loop, look.rims.get(keys[i])) / TAU));
  if (s.next) {
    const [after] = s.after.comps, at = rimKeys(after), on = zips(s.after).get(s.next).map((q) => look.rims.get(at[q.r]));
    look.aim = [...on, ...on];                               // (each of the pair's two edges counts twice, and all that stands on the ball once)
  }
  return look;
}
