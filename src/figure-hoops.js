// figure-hoops.js — the handles that cannot keep to the ring their ends stand on.
//
// A handle's tube goes out from one end and comes in at the other as an arch in the plane of the ball's ends (figure-tube.js).
// That is right while its two ends stand side by side. Where the surface is cut so that other ends stand between them it is
// not: the arches of two handles whose ends alternate ran through each other, and a handle whose ends stand opposite each
// other had no way to lift at all: its tube went out, folded back and ran through the middle of the ball. Klein's surface
// (ooo cut into four pairs of pants, each two sharing one cut) showed six stubs so; oo and ooo cut and joined again do the same.
//
// Such a handle goes round its ball as a hoop instead, leaning out of the ring of the ends:
//   one of them          in front, leaning to the side with more room;
//   two that alternate   one in front, one behind: they never meet;
//   three, each two of which alternate   all in front, each over the next one's start and under the last one's end, alike to a
//                        third of a turn, so that the ball is seen between them;
//   more                 in front and behind by turns, each pair a tube's width further out than the last.
// Which it is depends on the order of the ends alone. No slider moves that, so nothing jumps under one; and while a ball parts in
// a Cut, or comes together in a Join, its handles go over from the one way to the other.
//
//   layHandles(tubes, byId, pinch)   the way of every handle of a pose (figure.js)

import { ang, V } from './figure-homes.js';
import { GAP } from './figure-sizes.js';
import { tubePath } from './figure-tube.js';
import { smooth } from './gl-math.js';

const DEG = Math.PI / 180;
/** Two neighbours that stand further apart on their ball than the first of these begin to be too far for an arch beside it, and from the second on they are. */
const WIDE = [140 * DEG, 165 * DEG];
/** How far a hoop leans out of the ring towards the eye: so far that it is clear of the ends between its own, and that the ball's middle is seen past it. */
const LEAN = 52 * DEG;
/** The least room between a hoop and the ball, and between two hoops, clear of both tubes. */
const ROOM = 0.13;
/** How much further out than that a hoop stands where it turns in to its own end: no bend is then tighter than 1.35 of the tube's radius. */
const STANDS = 0.5;
/** It goes so far straight out of its rim, over the line of the cut there, and how firmly it keeps to that way after. */
const LEAD = 0.07, SETS_OUT = 1.6;

/** Do the ends of two handles alternate round the ring? (places: each end's place in the order round it) */
const alternate = ([a, b], [c, d]) => { const lo = Math.min(a, b), hi = Math.max(a, b); return (c > lo && c < hi) !== (d > lo && d < hi); };

const length = (v) => Math.hypot(v[0], v[1], v[2]);
/** A line of points as n + 1 points evenly far apart. */
function evenly(pts, n) {
  const far = [0], out = [];
  for (let i = 1; i < pts.length; i++) far.push(far[i - 1] + length(V.sub(pts[i], pts[i - 1])));
  for (let k = 0, i = 1; k <= n; k++) {
    const at = (far[far.length - 1] * k) / n;
    while (i < pts.length - 1 && far[i] < at) i++;
    out.push(V.add(pts[i - 1], V.scale(V.sub(pts[i], pts[i - 1]), (at - far[i - 1]) / Math.max(1e-12, far[i] - far[i - 1]))));
  }
  return out;
}
/** The smooth curve through the points K that sets out along `u` and comes in against `v` (the longer each, the longer it keeps to that way): a cubic spline, by the lengths of its chords. */
function throughAll(K, u, v, each = 24) {
  const n = K.length - 1, h = K.slice(1).map((p, i) => length(V.sub(p, K[i]))), D = [u], sub = [0], out = [];
  // its slope at every point: each from its two neighbours' (three lines of a table at a time), the first and the last given
  for (let i = 1; i < n; i++) {
    const k = 1 / (2 * (h[i - 1] + h[i]) - h[i] * sub[i - 1]), r = V.add(V.scale(V.sub(K[i], K[i - 1]), (3 * h[i]) / h[i - 1]), V.scale(V.sub(K[i + 1], K[i]), (3 * h[i - 1]) / h[i]));
    sub.push(h[i - 1] * k);
    D.push(V.scale(V.sub(i === 1 ? V.sub(r, V.scale(u, h[1])) : r, i === 1 ? [0, 0, 0] : V.scale(D[i - 1], h[i])), k));
  }
  D.push(V.scale(v, -1));
  for (let i = n - 1; i >= 1; i--) D[i] = V.sub(D[i], V.scale(D[i + 1], sub[i]));
  for (let i = 0; i < n; i++) for (let j = 0; j < each; j++) {
    const t = j / each, a = t * t * (3 - 2 * t), b = h[i] * t * (1 - t) * (1 - t), c = -h[i] * t * t * (1 - t);
    out.push(V.add(V.add(V.scale(K[i], 1 - a), V.scale(K[i + 1], a)), V.add(V.scale(D[i], b), V.scale(D[i + 1], c))));
  }
  return [...out, K[n]];
}
/**
 * A hoop from the port a to the port b round the ball at c: out along a's own way, over the direction m, in along b's. far(s):
 * its middle line's distance from the ball's middle at the share s of the way round. Evenly far apart, and twice as many as an arch
 * has (tubePath), for a hoop is as much longer: with an arch's 49 the corners of the line stood out along the tube's edge.
 */
function hoop(a, b, c, m, far, steps = 96) {
  const u = a.dir, v = b.dir, at = (t) => {
    const d = V.add(V.add(V.scale(u, (1 - t) * (1 - t)), V.scale(m, 2 * t * (1 - t))), V.scale(v, t * t));
    return V.scale(V.norm(d), far(t));
  };
  const from = V.sub(a.rimC, c), to = V.sub(b.rimC, c), knots = [V.add(from, V.scale(u, LEAD)), ...[0.2, 0.35, 0.5, 0.65, 0.8].map(at), V.add(to, V.scale(v, LEAD))];
  const line = [from, ...throughAll(knots, V.scale(u, SETS_OUT), V.scale(v, SETS_OUT)), to];
  const out = evenly(line, steps).map((p) => V.add(c, p));
  out[0] = a.rimC.slice(); out[steps] = b.rimC.slice();
  return out;
}

/**
 * The hoops of one ball: rec, a piece of the pose { c, F, R, ends: [{ dir, … }] }; handles: its own, [{ c, a, b }], the two ports of each.
 * -> Map from a handle's cut to { path, share }: how far it is a hoop, 0 .. 1; a handle that is not in it keeps its arch.
 */
function hoopsOf(rec, handles) {
  const hoops = new Map(), front = rec.F[1], round = rec.ends.map((e) => Math.atan2(V.dot(e.dir, rec.F[0]), V.dot(e.dir, rec.F[2])));
  const order = rec.ends.map((_, i) => i).sort((i, j) => round[i] - round[j]), place = new Map(order.map((i, k) => [rec.ends[i].key, k])), n = order.length;
  const bound = [];
  for (const h of handles) {
    const at = [place.get(h.a.key), place.get(h.b.key)], d = Math.abs(at[0] - at[1]);
    const share = d === 1 || d === n - 1 ? smooth((ang(h.a.dir, h.b.dir) - WIDE[0]) / (WIDE[1] - WIDE[0])) : 1;
    if (share > 0) bound.push({ ...h, at, share });
  }
  const low = (h) => rec.R + h.a.rimR + ROOM + 0.06, lay = (h, path) => hoops.set(h.c, { path, share: h.share });
  if (bound.length === 3 && bound.every((h, i) => alternate(h.at, bound[(i + 1) % 3].at))) {
    // each sets out from every other end of the six, high, and comes in low: over the one that starts next to it, under the other
    const six = bound.flatMap((h) => h.at).sort((a, b) => a - b), starts = new Set([six[0], six[2], six[4]]);
    for (const h of bound) {
      const turn = !starts.has(h.at[0]), a = turn ? h.b : h.a, b = turn ? h.a : h.b, lo = low(h), hi = lo + 2 * h.a.rimR + ROOM + 0.35;
      const m = V.add(V.scale(V.norm(V.cross(front, a.dir)), Math.cos(LEAN)), V.scale(front, Math.sin(LEAN)));
      const path = hoop(a, b, rec.c, m, (s) => lo + (hi - lo) * (1 - smooth((s - 0.3) / 0.42)) + STANDS * smooth((s - 0.6) / 0.3));
      lay(h, turn ? path.reverse() : path);
    }
    return hoops;
  }
  const taken = [];
  for (const h of bound) {
    // the side of the ring it leans to: its two ends' own, as far as they have one, and away from the others; up the picture where nothing says
    const t = V.norm(V.cross(front, V.sub(h.b.dir, h.a.dir))), others = rec.ends.filter((e) => e.key !== h.a.key && e.key !== h.b.key);
    const side = 3 * V.dot(t, V.add(h.a.dir, h.b.dir)) - 0.6 * others.reduce((s, e) => s + V.dot(t, e.dir), 0) + 0.15 * V.dot(t, rec.F[2]);
    // in front, or behind where one it alternates with is in front; a tube's width further out for each it would meet on both sides
    let sign = 0, level = 0;
    while (!sign) {
      const free = (s) => !taken.some((q) => q.sign === s && q.level === level && alternate(q.at, h.at));
      if (free(1)) sign = 1; else if (free(-1)) sign = -1; else level++;
    }
    taken.push({ at: h.at, sign, level });
    const m = V.norm(V.add(V.scale(t, Math.max(-1, Math.min(1, 2 * side)) * Math.cos(LEAN)), V.scale(front, sign * Math.sin(LEAN)))), r = low(h) + STANDS + level * (2 * h.a.rimR + ROOM + GAP);
    lay(h, hoop(h.a, h.b, rec.c, m, () => r));
  }
  return hoops;
}

/**
 * Every handle's way: tubes [{ c, a, b (its ports) }] each get their path, an arch or a hoop. pinch: the cut that is parting a ball in
 * two just now, or undefined. While it does, the handles go over from what they were on the one ball (at sep 0) to what they
 * are on the two (at 1).
 */
export function layHandles(tubes, byId, pinch) {
  // (the same line with the middle of each of its steps, for an arch beside a hoop)
  const twice = (P) => P.flatMap((p, i) => (i ? [V.scale(V.add(P[i - 1], p), 0.5), p] : [p]));
  const between = (P, Q, w) => {
    if (w <= 0) return P;
    if (w >= 1) return Q;
    const A = P.length < Q.length ? twice(P) : P, B = Q.length < P.length ? twice(Q) : Q;
    return A.map((p, i) => V.add(V.scale(p, 1 - w), V.scale(B[i], w)));
  };
  const on = (rec, list) => {
    const hoops = list.length ? hoopsOf(rec, list) : new Map();
    return (t) => { const h = hoops.get(t.c); return h && h.share >= 1 ? h.path : h ? between(tubePath(t.a, t.b), h.path, h.share) : tubePath(t.a, t.b); };
  };
  for (const id of new Set(tubes.map((t) => t.a.piece))) {
    const own = tubes.filter((t) => t.a.piece === id && t.b.piece === id), way = on(byId[id], own);
    for (const t of own) t.path = way(t);
  }
  for (const t of tubes) t.path ??= tubePath(t.a, t.b);
  const A = pinch && byId[pinch.a], B = pinch && byId[pinch.b];
  if (!A || !B || !A.ends.length || !B.ends.length) return;
  const whole = A.R >= B.R ? A : B, both = { ...whole, ends: [...A.ends, ...B.ends].filter((e) => e.c !== pinch.id || e.kind === 'port') };
  const list = tubes.filter((t) => [A.id, B.id].includes(t.a.piece) && [A.id, B.id].includes(t.b.piece)), way = on(both, list), w = smooth(pinch.sep);
  for (const t of list) t.path = between(way(t), t.path, w);
}
