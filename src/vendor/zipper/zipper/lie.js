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
  const g = gathered(A, { pair, last }), front = angleOf(ballOf(slots(1).list[0], 20, s.looksAfter[0]).sites[g.site].site, EYE), by = front + Math.PI / 2 - g.a0;
  return [{ ...g, a1: g.a0 + by - Math.PI * Math.round(by / Math.PI), front }];
}

/** So far from the eye's line a crosscap stands best that has just been zipped: one sees it from the side, and into its cleft. */
const ASIDE = Math.PI / 3;
/** How far from the eye's line what stands in the direction n of the ball is. */
const farFrom = (n) => Math.acos(Math.max(-1, Math.min(1, dot(n, EYE))));
/** How well the eye sees what is `far` from its line: a hole from above, and not much better from straight above; a crosscap from the side, and not end on, nor from behind the ball's edge. */
const holeSeen = (far) => 1.4 * Math.min(0.8, Math.cos(far)), crosscapSeen = (far) => Math.cos((far < 1.1 ? 1.4 : 1.9) * (far - 1.1));
/** So much counts what it does not see at all. A hole that is farther from its line than EDGE_ON is seen edge on, and so not at all. */
const UNSEEN = -2, EDGE_ON = 1.37;
/** In the ball's radii: so far is the eye from its middle, and so far below that a crosscap may reach, or it goes under a phone's strip of keys (view.js, slots). */
const EYE_FAR = 6.46, LOWEST = 1.15;
/** A crosscap as it hides what is behind it: balls so far from the middle of its own, and so large. */
const BODY = [[0.95, 0.44], [1.08, 0.4], [1.2, 0.34], [1.3, 0.26]];
/** Is the point p behind the ball for the eye, or behind a crosscap that stands in one of the directions `caps`? */
function isHidden([x, y, z], caps) {
  const u = EYE_FAR * EYE[0] - x, v = EYE_FAR * EYE[1] - y, w = EYE_FAR * EYE[2] - z, l = Math.hypot(u, v, w);
  /** Does the way from p to the eye go through the ball of that radius about p + (a, b, c)? (Asked some thousand times as a patch opens: no arrays here) */
  const through = (a, b, c, radius) => { const d = (a * u + b * v + c * w) / l; return d > 0.05 && a * a + b * b + c * c - d * d < radius * radius; };
  return through(-x, -y, -z, 1) || caps.some((n) => BODY.some(([far, radius]) => through(far * n[0] - x, far * n[1] - y, far * n[2] - z, radius)));
}
/** How much lower than LOWEST a crosscap in the direction n reaches on the screen. */
const tooLow = (n) => Math.max(0, ...BODY.map(([far, radius]) => ((radius - far * dot(n, UP)) * EYE_FAR) / (EYE_FAR - far * dot(n, EYE)) - LOWEST));
/** How well the eye sees what is on a ball: holes and crosscaps in these directions, and the tips of cone points. */
function seenOf(holes, caps, points) {
  const sum = (list, of) => list.reduce((all, one) => all + of(one), 0);
  return sum(holes, (n) => (farFrom(n) > EDGE_ON || isHidden(n, caps) ? UNSEEN : holeSeen(farFrom(n)))) + sum(points, (p) => (isHidden(p, caps) ? UNSEEN : 0))
    + sum(caps, (n) => (isHidden(scale(n, 1.45), caps.filter((m) => m !== n)) ? UNSEEN : crosscapSeen(farFrom(n))));
}
/** The turn that takes the crosscap in the direction `from` ASIDE by the shortest way, to where it is in the direction a on the screen from the eye's line. */
function asideBy(from, a) {
  const to = [0, 1, 2].map((k) => Math.cos(ASIDE) * EYE[k] + Math.sin(ASIDE) * (Math.cos(a) * RIGHT[k] + Math.sin(a) * UP[k])), x = cross(from, to), l = len(x);
  return { axis: l > 1e-9 ? scale(x, 1 / l) : EYE, angle: Math.atan2(l, dot(from, to)) };
}
/** The sites whose holes the pair of the step after s is on, each of its two edges `times` times: what the ball turns to have in front (view.js, ballOf). */
const aimAt = (s, look, times) => { const keys = rimKeys(s.after.comps[0]); return Array.from({ length: times }, () => zips(s.after).get(s.next).map((q) => look.rims.get(keys[q.r]))).flat(); };
/** The directions on the screen, and the turns about the eye's line, that are tried. */
const ROUND = Array.from({ length: 24 }, (_, i) => (TAU * i) / 24);
/** Of a list the one that is worth most; of several as good the first. */
const best = (list, worth) => list.map((one) => [worth(one), one]).reduce((a, b) => (b[0] > a[0] + 1e-6 ? b : a))[1];
/**
 * How the ball stands in the picture after a crosscap has been zipped: { aim, tips }, as a look has them. The pair's hole was in front, and there one would see the crosscap end on, as on every surface until
 * Tue 29 Dec 2026. If another pair comes, that is in front now, and by so much as has the crosscap stand aside. If none does, the middle of all that is on the ball is, and the crosscap goes aside from there, to
 * where one sees the rest of it best. In either case the picture is turned about the eye's line then, to where the crosscap is clear of the keys and no cone point is behind it (they are laid by the screen:
 * zipspike.js, coneDir); rather up than down, but not up on the left, where the view has its name, and no farther than that is worth.
 */
function standAfter(s, look) {
  const [slot] = slots(1).list, holes = [...look.rims.values()], newest = look.caps.at(-1), was = ballOf(slot, 20, ballLook(s.looks0[0], s.before.comps[0])).sites[0].site;
  const stand = (aim) => ({ aim, tips: [], sites: ballOf(slot, 20, { ...look, aim, tips: [] }).sites }), and = (one, tip) => ({ ...one, tips: [...one.tips, tip] }), capOf = ({ sites }) => sites[newest].site.n, off = (one) => Math.abs(farFrom(capOf(one)) - ASIDE);
  /** Where the site q is in a stand, and the first axis of its site 0. */
  const turned = ({ tips }, v) => tips.reduce((p, { axis, angle }) => rotate(p, axis, angle), v), at = (one, q) => turned(one, one.sites[q].site.n), axisOf = (one) => turned(one, one.sites[0].site.e1);
  /** How well one sees all that is on it; and the crosscap stands rather up than down, but not up on the left, where the view has its name, and the ball has not turned farther than that is worth. */
  const worth = (one) => {
    const n = at(one, 0), e1 = axisOf(one), cap = at(one, newest), turn = Math.acos(Math.max(-1, Math.min(1, (dot(n, was.n) + dot(e1, was.e1) + dot(cross(n, e1), was.e2) - 1) / 2)));
    return seenOf(holes.map((q) => at(one, q)), look.caps.map((q) => at(one, q)), s.points({ n, e1 })) + 0.1 * (dot(cap, UP) + Math.min(0, dot(cap, RIGHT))) - 0.3 * turn - 2 * Math.max(0, turn - 1.6);
  };
  const middle = s.next ? null : stand([]);
  const one = middle ? best(ROUND.map((a) => and(middle, asideBy(capOf(middle), a))), worth) : [2, 4, 6].map((times) => stand(aimAt(s, look, times))).sort((a, b) => off(a) - off(b))[0];
  const { aim, tips } = best(ROUND.map((angle) => and(one, { axis: EYE, angle })), (all) => worth(all) - 10 * look.caps.reduce((sum, q) => sum + tooLow(at(all, q)), 0));
  return { aim, tips };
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
 * The ball turns meanwhile to have in front what is zipped next (s.next): on ooo and oooo that was at the ball's edge, or behind it. After a crosscap it stands so that one sees that too (standAfter).
 */
export function arrived(s) {
  const look = cloneLook(s.looksAfter[0]);
  if (s.info.kind === 'crosscap') Object.assign(look, standAfter(s, look));      // (first of all: the cleft of the last one looks to the eye)
  const g = rimWithLoops(rimsOf({ ...s, looksAfter: [look] })), keys = g.loops.map(keyOf);
  if (keys.length === 2) {
    const sites = keys.map((k) => look.rims.get(k)), to = onward(sites, g.site), goes = Math.cos(g.a1 - toward(g.site, to)) >= 0 ? 0 : 1;
    look.rims.set(keys[goes], to); look.rims.set(keys[1 - goes], sites.find((t) => t !== to));
  }
  g.loops.forEach((loop, i) => look.turns.set(keys[i], beginsAt(s, g, loop, look.rims.get(keys[i])) / TAU));
  if (s.info.kind === 'crosscap') look.axes.set(g.site, seamAxis(g));
  else if (s.next) Object.assign(look, { aim: aimAt(s, look, 2), tips: [] });      // (each of the pair's two edges counts twice, and all that stands on the ball once)
  return look;
}
