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
/** How well the eye sees what is `far` from its line: a hole from above, and not much better from straight above; a crosscap from the side, and not end on. */
const holeSeen = (far) => 1.4 * Math.min(0.8, Math.cos(far)), crosscapSeen = (far) => Math.cos((far < 1.1 ? 1.4 : 1.9) * (far - 1.1));
/** So much counts what the eye does not see at all, and so much a cone point that it does see. A hole that is farther than that from the eye's line is seen edge on, and so not at all. */
const UNSEEN = -2, POINT_SEEN = 0.8, EDGE_ON = 1.37;
/** The eye is so far from the ball's middle, and the view's strip of keys begins so far below it, in the ball's radii (view.js, slots; on the smallest screen). */
const EYE_FAR = 6.46, STRIP = 1.15;
/** A crosscap as it hides what is behind it: so far from the ball's middle it is so wide, to either side. */
const BODY = [[0.95, 0.44], [1.08, 0.4], [1.2, 0.34], [1.3, 0.26]];
/** Is the point p, in the ball's radii from its middle, behind the ball for the eye, or behind a crosscap that stands in one of the directions `caps`, or nearer to its edge than `clear`? (Asked some ten thousand times as a patch opens: no arrays here) */
function isHidden([x, y, z], caps, clear = 0) {
  const u = EYE_FAR * EYE[0] - x, v = EYE_FAR * EYE[1] - y, w = EYE_FAR * EYE[2] - z, l = Math.hypot(u, v, w);
  /** Does the way from p to the eye go through the ball of that radius about p + (a, b, c)? */
  const through = (a, b, c, radius) => { const d = (a * u + b * v + c * w) / l; return d > 0.05 && a * a + b * b + c * c - d * d < radius * radius; };
  return through(-x, -y, -z, 1) || caps.some((n) => BODY.some(([far, wide]) => through(far * n[0] - x, far * n[1] - y, far * n[2] - z, wide + clear)));
}
/** How far a crosscap in the direction n reaches down past the strip of keys. */
const underStrip = (n) => Math.max(0, ...BODY.map(([far, wide]) => ((wide - far * dot(n, UP)) * EYE_FAR) / (EYE_FAR - far * dot(n, EYE)) - STRIP));
/** How well the eye sees all that stands on a ball: site(q), the direction of the site q; own: the site 0 of it, for the cone points. The crosscap that has just been zipped counts for three. */
function seenOf(s, { rims, caps }, site, own) {
  const all = caps.map(site), points = s.points ? s.points(own) : [];
  const holes = [...rims.values()].map(site).reduce((sum, n) => sum + (farFrom(n) > EDGE_ON || isHidden(n, all) ? UNSEEN : holeSeen(farFrom(n))), 0);
  const crosscaps = all.reduce((sum, n, i) => sum + (isHidden(scale(n, 1.45), all.filter((_, j) => j !== i)) ? UNSEEN : crosscapSeen(farFrom(n))) * (i === all.length - 1 ? 3 : 1) - 5 * underStrip(n), 0);
  // (a cone point that reaches far out on the screen takes room, below most of all, and the ball of every picture is smaller for it: zipspike.js, roomFor)
  const room = Math.max(1, ...points.map((p) => 1.1 * Math.max(-dot(p, UP), 0.75 * dot(p, UP), 0.75 * Math.abs(dot(p, RIGHT)))));
  return holes + crosscaps + points.reduce((sum, p) => sum + (isHidden(p, all, 0.12) ? UNSEEN : POINT_SEEN), 0) - 5 * (room - 1);
}
/** The sites whose holes the pair of the step after s is on, as `aim` has them, each of its two edges `times` times. */
const aimAt = (s, look, times) => { const keys = rimKeys(s.after.comps[0]); return Array.from({ length: times }, () => zips(s.after).get(s.next).map((q) => look.rims.get(keys[q.r]))).flat(); };
/** The turn that takes the crosscap in the direction `from` aside, in the direction a on the screen, by the shortest way. */
function asideBy(from, a) {
  const to = [0, 1, 2].map((k) => Math.cos(ASIDE) * EYE[k] + Math.sin(ASIDE) * (Math.cos(a) * RIGHT[k] + Math.sin(a) * UP[k])), x = cross(from, to), l = len(x);
  return { axis: l > 1e-9 ? scale(x, 1 / l) : EYE, angle: Math.atan2(l, dot(from, to)) };
}
/**
 * How the ball stands in the picture after a crosscap has been zipped: { aim, tips }, as a look has them. The pair's hole was in front, and there one would see the crosscap end on, as on every surface until
 * Tue 29 Dec 2026. If another pair comes, that is in front now and has the crosscap beside it, the farther aside the more it counts. If none does, the ball stands as it did, or with the middle of all that is
 * on it in front, but the crosscap goes aside from there. In either case it could stand in any direction on the screen. Of 48 the ball takes the one in which all that is on it is seen best, cone points too,
 * and the crosscap is clear of the strip of keys; it turns no farther than that is worth, and has the crosscap rather up than down, and not at the upper left, where the view's name is.
 */
function standAfter(s, look) {
  const [slot] = slots(1).list, was = ballLook(s.looks0[0], s.before.comps[0]), stood = ballOf(slot, 20, was).sites[0].site, round = Array.from({ length: 48 }, (_, i) => (TAU * i) / 48);
  let most = -Infinity, best = null;
  for (const way of s.next ? [2, 4, 6].map((times) => ({ aim: aimAt(s, look, times), tips: [] })) : [{ aim: was.aim, tips: was.tips }, { aim: [], tips: [] }]) {
    const { sites } = ballOf(slot, 20, { ...look, ...way }), { n, e1 } = sites[0].site, from = sites[look.caps.at(-1)].site.n;
    for (const tip of [...(s.next || !way.aim.length ? round.map((angle) => ({ axis: EYE, angle })) : []), ...(s.next ? [] : round.map((a) => asideBy(from, a)))]) {
      const turned = (v) => rotate(v, tip.axis, tip.angle), own = { n: turned(n), e1: turned(e1) };
      const turn = Math.acos(Math.max(-1, Math.min(1, (dot(own.n, stood.n) + dot(own.e1, stood.e1) + dot(cross(own.n, own.e1), stood.e2) - 1) / 2)));
      const at = turned(from), worth = seenOf(s, look, (q) => turned(sites[q].site.n), own) + 0.1 * (dot(at, UP) + Math.min(0, dot(at, RIGHT))) - 0.3 * turn - 2 * Math.max(0, turn - 1.6);
      if (worth > most + 1e-6) { most = worth; best = { aim: way.aim, tips: [...way.tips, tip] }; }
    }
  }
  return best;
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
  else if (s.next) look.aim = aimAt(s, look, 2);             // (each of the pair's two edges counts twice, and all that stands on the ball once)
  return look;
}
