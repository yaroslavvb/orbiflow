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

import { SIZES, EYE, UP, RIGHT } from '../geo/layouts.js';
import { angleOf, siteBeside, sphereSite } from '../geo/sites.js';
import { TAU, cross, dot, len, rotate, scale } from '../geo/vec.js';
import { zips } from './engine.js';
import { rimKeys, holeRadius, ballLook, cloneLook, ballOf, slots, LAYOUT0 } from './view.js';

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
 *   front     of a crosscap: the direction round the site to which its cleft looks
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
  // (the two edges of a crosscap stand side by side, so all that it leaves over lies together, and comes out of its cleft)
  if (out !== null) return [last.length ? gathered(A, { pair, last, to: out }) : gathered(B, { pair: [pair[1], pair[0]], last: between, to: out })].map((g) => ({ ...g, front: out }));
  // (nothing is left over: the cleft looks to the eye, and the ends of the pair meet at the top of the seam)
  const g = gathered(A, { pair, last }), front = angleOf(ballOf(slots(1).list[0], 20, { ...s.looksAfter[0], ...lastStand(s) }).sites[g.site].site, EYE), by = front + Math.PI / 2 - g.a0;
  return [{ ...g, a1: g.a0 + by - Math.PI * Math.round(by / Math.PI), front }];
}

/** So far from the eye's line a crosscap stands best that has just been zipped: one sees it from the side, and into its cleft. */
const ASIDE = Math.PI / 3;
/** How far from the eye's line what stands in the direction n of the ball is. */
const farFrom = (n) => Math.acos(Math.max(-1, Math.min(1, dot(n, EYE))));
/** How well the eye sees what is `far` from its line: a hole from above, and not much better from straight above; a crosscap from the side, and not end on. */
const holeSeen = (far) => 1.4 * Math.min(0.8, Math.cos(far)), crosscapSeen = (far) => Math.cos(1.4 * (far - 1.1));
/**
 * How the ball stands in the last picture, if a crosscap is zipped last: { aim, tip }, as a look has them. The hole of the last pair was in front, and there one would see the crosscap end on, as on every surface
 * until Tue 29 Dec 2026. So the ball stands as it did, but tipped: the crosscap goes aside by the shortest way, in that of 48 directions on the screen in which all else is seen best, and up if that is all the same.
 */
function lastStand(s) {
  const { rims, caps } = s.looksAfter[0], { aim } = ballLook(s.looks0[0], s.before.comps[0]), { sites } = ballOf(slots(1).list[0], 20, { ...s.looksAfter[0], aim, tip: null }), newest = caps.at(-1), from = sites[newest].site.n;
  const tipTo = (to) => { const x = cross(from, to), l = len(x); return { axis: scale(x, 1 / l), angle: Math.atan2(l, dot(from, to)) }; };
  let most = -Infinity, best = null;
  for (let i = 0; i < 48; i++) {
    const a = (TAU * i) / 48, tip = tipTo([0, 1, 2].map((k) => Math.cos(ASIDE) * EYE[k] + Math.sin(ASIDE) * (Math.cos(a) * RIGHT[k] + Math.sin(a) * UP[k])));
    const seen = (list, how) => list.reduce((sum, q) => sum + how(farFrom(rotate(sites[q].site.n, tip.axis, tip.angle))), 0);
    const worth = seen([...rims.values()], holeSeen) + seen(caps.filter((q) => q !== newest), crosscapSeen) + 0.1 * Math.sin(a);
    if (worth > most + 1e-6) { most = worth; best = tip; }
  }
  return { aim, tip: best };
}
/** Where the pair's two edges meet when a purse has shut, on the ball L that the step begins on: a site there. */
export const cornerOf = (s, L) => { const [g] = rimsOf(s); return siteBeside(L.sites[g.site].site, g.r1 * L.R, g.a1 + Math.PI); };
/** The key, in the next picture, of the hole that a loop becomes. */
export const keyOf = (loop) => rimKeys({ rims: [loop.edges] })[0];
/** Of the rims a zip touches, the one with something left over; if there is none, the first. */
export const rimWithLoops = (rims) => rims.find((g) => g.loops.length) || rims[0];

/** The direction in which the seam of a crosscap that is zipped from the rim g is highest: across from the one to which its cleft looks. */
export const seamAxis = (g) => g.front + Math.PI / 2;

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
 * The ball turns meanwhile to have in front what is zipped next (s.next): on ooo and oooo that was at the ball's edge, or behind it. If nothing is, a crosscap that has just been zipped goes aside.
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
    // (each of the pair's two edges counts twice, and all that stands on the ball once. After a crosscap they count for more, if that has it stand aside and be seen from there)
    const times = (k) => Array.from({ length: 2 * k }, () => on).flat(), off = (aim) => Math.abs(farFrom(ballOf(slots(1).list[0], 20, { ...look, aim }).sites[look.caps.at(-1)].site.n) - ASIDE);
    look.aim = s.info.kind === 'crosscap' ? [1, 2, 3].map(times).sort((a, b) => off(a) - off(b))[0] : times(1);
  } else if (s.info.kind === 'crosscap') Object.assign(look, lastStand(s));
  return look;
}
