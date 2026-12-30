// skin-relax.js — the places of a sheet that wears a hyperbolic pattern, made even. Pure: no DOM, no WebGL.
//
// A painted figure is a sheet, cut along its seams, and every point of it has a place in the pattern (skin-sheet.js). Laid patch by patch
// (skin-map.js, skin-crown.js) the places are right where the sheet is sewn, and the print has a bend at every line where one patch ends
// and the next begins. Here each point goes, over and over, to the middle of its neighbours in the pattern, and the bends are drawn out over the figure.
// Across a seam a neighbour is seen through the motion of the pattern that the seam is sewn by, so the seam stays shut
// and is no line of the print. A cone point stays where it is, and so does a mirror's corner; a point of a mirror slides along it; and
// the last row of what runs on for ever stays, and holds the print there.
//
// How much a neighbour weighs is told by the figure's own shape, by the two angles that see the edge between them: so the print keeps its shapes
// as well as it can and goes on smoothly, however the figure's triangles lie. Where a triangle is blunt such a weight may be less than nothing, and
// then a point may come to rest outside the ring of its neighbours, and a triangle turned over. There the point's weights are mixed with others that
// are never less than nothing, Floater's mean value weights, as much of them as it takes and no more. Either kind leaves a flat piece of the figure
// as it is, whatever its triangles, so the print has no bend where the one goes over into the other. And with weights that are all more than nothing
// no triangle is turned over at rest, on a hyperbolic surface: each point is inside the ring of its neighbours, so round each point the angles make a
// full turn or more, and all of them together are, by Gauss and Bonnet, no more than that.
//
// A long slider lays the far side of a surface so far out in the pattern that a motion of the whole of it has no digits left to tell how two points there lie to each other: seams would open and
// triangles turn over by rounding alone. So no motion of the whole is told here. The sheet is taken in patches, and every place, every seam and every mirror is told from a point near it.
//
// Where a figure is its own mirror image, front to back, the pattern on it is too, and the crease between the two is one of the pattern's straight lines. So is the waist of a handle, where it is as narrow as it gets. A
// sheet is not quite alike on both sides, nor is it ever quite at rest: so its crease would come to lie beside that line, by a ten-thousandth here and there. It is laid on it, so that the figure can be cut there along
// the pattern's line (body-map.js) and nothing is left over.
//
// It is done once for a surface, with the cuts and the sliders that it opens with. From there the print is carried to every other state as the scissors carry it (body-map.js): that goes from step to step of a slider
// as evenly as the slider does, and the scissors change nothing by being taken up. (Until Thu 24 Dec 2026 each step was made even anew, by so many rounds, and by more where a triangle was still turned over: at the step
// where the first one was, a third of the picture changed at a stroke.)
//
//   createRelaxer({ pos, tri, sewn, mirrors, creases, still, one })  (in steps: in-steps.js)  -> { settle(places), settleSmall(places), loosen(places, part), weld(pos), drawn(), normals(), ended(i), many }
//       sewn     [{ a, b, turn }]   the points a[k] and b[k] of the sheet are one point of the surface. One motion of the pattern carries every place of b
//                                   to that of a: with the pattern's own hand (turn 1), or as a mirror image (turn −1)
//       mirrors  [[points]]         each list lies along one mirror
//       creases  [[points]]         each list may lie along one line of the pattern: it is held there where it is laid straight, and comes to rest beside that line of its own accord
//       still    [points]           these stay
//       one      [[i, j]]           neighbours in one place on the figure: they are one point, and have one place in the pattern
//       settle(places)              places: Float64Array, three numbers a point (the hyperboloid). -> the same at rest (made in steps: in-steps.js)
//       settleSmall(places)         the same for a crown or a band alone, as good as at rest (skin-mouth.js; skin-cross.js, bandMesh)
//       loosen(places, part, rounds)  the places that a slider has carried them to, after a few rounds more (made in steps as well)
//       weld(pos)                   the points of the sheet that are one point of the surface, put in one place on the figure to the last digit
//       drawn()                     the sheet's triangles without those that have no size, two of their corners being one point
//       ended(i)                    is the point i one that stays because the sheet ends there?
//       normals()                   the sheet's normals, lit as one over every seam, also where the sheet comes back to it with its other side
//   turnedOver(P, tri, ended)  the share of a mesh that is turned over at the places P: of its triangles in the pattern, those that run the other way round from the most. ended(i): is the point i not to be asked?

import { I3, apply, inv, mcross, mul, unitPt } from './hyp.js';

/** No neighbour weighs less than this part of its mean value weight. */
const LEAST = 0.05;
/** How far past the middle of its neighbours a point goes in one round. Near 2 the print settles over the whole figure in about as many rounds as it has points across; and it begins and ends with less, for that is how the small unevenness goes. */
const PAST = 1.97, LAST = 1.3, WARM = 8, COOL = 20;
/** A point with mixed weights goes only this part of the way that is past the middle, and in the last rounds none of it: what it weighs for a neighbour is not what the neighbour weighs for it, and then a few points may go round and round, or run away. */
const PART = 0.7;
/** The rounds that a sheet settles in, and those after its creases are put on their lines. */
const ROUNDS = 180, AGAIN = 45;
/** The rounds for a mesh with far fewer points across than a whole sheet has, a crown or a band, and how much of its way a point goes in each: with all of it a few would go round and round there too. */
const SMALL = 150, SMALL_PART = 0.95;
/** Then twice as many, and twice that, up to so many times, for as long as more than this share of the print is turned over and it gets less: a millionth of the print is no larger than a dot on the screen. */
const MORE = 3, SPECK = 1e-6;
/** So many points go to the middle of their neighbours at once, and so many numbers of the triangles are read at once, before the page may have a picture. */
const AT_ONCE = 1e5, READ = 12000;
/** The cosh of a step that is long: such a one goes to the middle and not past it. */
const FAR = 1.02;
/** The cosh of how far a point is at the most from the one that its place is told from, and of how far two points are apart that tell which way a seam goes on. */
const WIDE = 1.8, APART = 1.005;
/** So far off a straight line, as a sine, may a crease go on from a point of it and be laid straight; and so far from its line it may come to rest and be taken to belong there (the long needle of a cusp is the last to come to rest). */
const STRAIGHT = 1e-4, BESIDE = 2e-2;

/**
 * The frame at a place has its first axis straight outward from the middle of the picture and its second to the left of that; its third is the place. This is the frame at the place b of P as the one
 * at the place a sees it: a motion, nine numbers by rows, put into D, and its last column is where b lies as a sees it. (a and b count numbers, not places.) Far out a place has its sixteen digits,
 * but a product of two places loses as many of them as both have before the point: at the end of a long slider that is all of them. So this is told by how much farther out the one is than the other,
 * and by the angle between them, and nothing is lost.
 */
export function between(P, a, b, D) {
  const x = P[a], y = P[a + 1], z = P[a + 2], p = P[b], q = P[b + 1], w = P[b + 2], r = Math.hypot(x, y), l = Math.hypot(p, q);
  const u = r > 0 ? x / r : 1, v = r > 0 ? y / r : 0, e = l > 0 ? p / l : 1, f = l > 0 ? q / l : 0, s = u * f - v * e, c = u * e + v * f, k = c > 0 ? (s * s) / (1 + c) : 1 - c;
  // (A and B: e to the way out from the middle. ch and sh: of how much farther the one is)
  const A = z + r, B = w + l, ch = 1 + ((B - A) * (B - A)) / (2 * A * B), sh = ((B - A) * (B + A)) / (2 * A * B);
  D[0] = ch - z * w * k; D[1] = -z * s; D[2] = sh - z * l * k;
  D[3] = w * s; D[4] = c; D[5] = l * s;
  D[6] = sh + r * w * k; D[7] = r * s; D[8] = ch + r * l * k;
}
const D = new Float64Array(9);
/** How much of a mesh is turned over at the places P of its points: of all that its triangles cover in the pattern, the share of those that run the other way round from the most of it. ended(i): is the point i not to be asked? */
export function turnedOver(P, tri, ended) {
  let up = 0, down = 0;
  for (let t = 0; t < tri.length; t += 3) {
    if (ended(tri[t]) || ended(tri[t + 1]) || ended(tri[t + 2])) continue;
    between(P, 3 * tri[t], 3 * tri[t + 1], D);
    const x = D[2], y = D[5];
    between(P, 3 * tri[t], 3 * tri[t + 2], D);
    const d = x * D[5] - y * D[2];
    if (d > 0) up += d; else down -= d;
  }
  return Math.min(up, down) / (up + down);
}
/** The frame at the point j as the one at the point i sees it, and the way from i to j there: a cosine and a sine. */
const seen = (P, i, j) => { between(P, 3 * i, 3 * j, D); return [...D]; };
export const wayTo = (P, i, j) => { between(P, 3 * i, 3 * j, D); const l = Math.hypot(D[2], D[5]); return l > 0 ? [D[2] / l, D[5] / l] : [1, 0]; };

export function* createRelaxer({ pos, tri, sewn = [], mirrors = [], creases = [], still = [], one = [] }) {
  const n = pos.length / 3;
  // ---- the points of the surface: each with the sheet's points that are it, and the seams crossed from the first of them to every other (its word)
  const near = new Map(), cls = new Int32Array(n).fill(-1), word = new Int32Array(n), first = [], led = [], loops = [], words = [{ from: -1, seam: -1, back: false }], made = new Map();
  // (a link leads from a point to one that is the same: over which seam, from its side b or a, and at which point along it; −1: they are in one place already)
  const join = (i, j, seam, x) => { for (const [from, point, back] of [[i, j, false], [j, i, true]]) { if (!near.has(from)) near.set(from, []); near.get(from).push({ from, point, seam, back, x }); } };
  sewn.forEach(({ a, b }, k) => a.forEach((i, x) => join(i, b[x], k, x)));
  for (const [i, j] of one) join(i, j, -1, 0);
  const wordOn = (w, seam, back) => { const key = w + '/' + seam + (back ? '-' : '+'); if (!made.has(key)) { made.set(key, words.length); words.push({ from: w, seam, back }); } return made.get(key); };
  for (let r = 0; r < n; r++) {
    if (cls[r] >= 0) continue;
    const c = first.length, walk = [r];
    first.push(r); cls[r] = c;
    if (near.has(r)) for (let i; (i = walk.pop()) !== undefined;) for (const link of near.get(i)) {
      const { point: j, seam, back } = link, w = seam < 0 ? word[i] : wordOn(word[i], seam, back);
      if (cls[j] < 0) { cls[j] = c; word[j] = w; walk.push(j); led.push(link); } else if (w !== word[j]) loops.push(link);
    }
  }
  const many = first.length;
  yield;
  // ---- the neighbours of each: which, over which seams (0: none), the two points of the sheet that they are neighbours at, and how much each weighs
  const ways = new Map();
  function wayOf(w, v) {
    if (w === v) return 0;
    // (the seams that both words end with are there and back again: nothing)
    for (let a = words[w], b = words[v]; a.from >= 0 && b.from >= 0 && a.seam === b.seam && a.back === b.back; a = words[w], b = words[v]) { w = a.from; v = b.from; }
    const key = w * 4096 + v;
    if (!ways.has(key)) ways.set(key, ways.size + 1);
    return ways.get(key);
  }
  const room = new Int32Array(many + 1);
  for (let t = 0; t < tri.length; t++) room[cls[tri[t]] + 1] += 4;
  for (let c = 0; c < many; c++) room[c + 1] += room[c];
  const end = room.slice(0, many), to = new Int32Array(room[many]), over = new Int32Array(room[many]), here = new Int32Array(room[many]), there = new Int32Array(room[many]), weight = new Float64Array(room[many]), mean = new Float64Array(room[many]);
  /** The neighbour j weighs so much more for i: by an angle that sees the edge, and by one beside it at i. */
  const weigh = (i, j, w, v) => {
    const c = cls[i], d = cls[j], m = wayOf(word[i], word[j]);
    let e = room[c];
    while (e < end[c] && !(to[e] === d && over[e] === m)) e++;
    if (e === end[c]) { to[e] = d; over[e] = m; here[e] = i; there[e] = j; end[c]++; }
    weight[e] += w; mean[e] += v;
  };
  for (let t = 0; t < tri.length; t += 3) {
    if (t && !(t % READ)) yield;
    const v = [tri[t], tri[t + 1], tri[t + 2]];
    // (a triangle with two corners in one place is none, over whichever seams the two are one: no point is a neighbour of its own)
    if (v.some((i, k) => cls[i] === cls[v[(k + 1) % 3]])) continue;
    const way = [0, 1, 2].map((k) => { const i = 3 * v[k], j = 3 * v[(k + 1) % 3]; return [pos[j] - pos[i], pos[j + 1] - pos[i + 1], pos[j + 2] - pos[i + 2]]; }), long = way.map((w) => Math.hypot(...w));
    // (one whose corners stand in one line is taken as a very low one: then the corner between the two others is held there)
    const [[a, b, c], [d, e, f]] = way, area = Math.max(Math.hypot(b * f - c * e, c * d - a * f, a * e - b * d), 1e-5 * Math.max(...long) ** 2, 1e-18);
    // (at the corner k the sides run to the corners k + 1 and k + 2: the cotangent of its angle, and the tangent of half of it)
    for (let k = 0; k < 3; k++) {
      const q = (k + 2) % 3, i = v[k], j = v[(k + 1) % 3], o = v[q], dot = -(way[k][0] * way[q][0] + way[k][1] * way[q][1] + way[k][2] * way[q][2]), cot = dot / (2 * area), half = (long[k] * long[q] - dot) / area;
      weigh(j, o, cot, 0); weigh(o, j, cot, 0);
      weigh(i, j, 0, half / Math.max(long[k], 1e-9)); weigh(i, o, 0, half / Math.max(long[q], 1e-9));
    }
  }
  yield;
  const mixed = new Uint8Array(many);
  for (let c = 0; c < many; c++) {
    let own = 0, its = 0, mix = 0;
    for (let e = room[c]; e < end[c]; e++) { own += weight[e]; its += mean[e]; }
    if (!(own > 0 && its > 0)) { mixed[c] = 1; for (let e = room[c]; e < end[c]; e++) weight[e] = mean[e]; continue; }
    for (let e = room[c]; e < end[c]; e++) { weight[e] /= own; mean[e] /= its; const least = LEAST * mean[e]; if (weight[e] < least) mix = Math.max(mix, (least - weight[e]) / (mean[e] - weight[e])); }
    if (!mix) continue;
    mixed[c] = 1;
    for (let e = room[c]; e < end[c]; e++) weight[e] += mix * (mean[e] - weight[e]);
  }
  /** What the caller holds as it is laid: the last rows of what runs on. */
  const last = new Uint8Array(many);
  for (const i of still) last[cls[i]] = 1;

  /** The point of a seam or of a mirror that tells which way it goes on from its point x: the nearest one along it that stands well apart. (What is held at a last row is laid only nearly in its place, and is not asked while another is there.) */
  function onward(P, list, x) {
    let best = x, most = 1 + 1e-12;
    for (const any of [false, true]) {
      for (let k = 1; k < list.length; k++) for (const y of [x + k, x - k]) {
        if (!(y >= 0 && y < list.length) || (last[cls[list[y]]] && !any)) continue;
        between(P, 3 * list[x], 3 * list[y], D);
        if (D[8] > most) { most = D[8]; best = y; }
        if (D[8] > APART) return best;
      }
      if (best !== x) return best;
    }
    return best;
  }

  /** Whether a crease is laid straight on past its point x: the ways to the two beside that run opposite. */
  const goesOn = (P, list, x) => { const [a, b] = wayTo(P, list[x], list[x - 1]), [c, d] = wayTo(P, list[x], list[x + 1]); return a * c + b * d < 0 && Math.abs(a * d - b * c) < STRAIGHT; };
  const isStraight = (P, list) => list.every((_, x) => !x || x + 1 === list.length || goesOn(P, list, x));
  /** The longest part of a crease that is laid along one line. (Toward a point at infinity all lines run together, and the last of its points may be some of the sheet's end.) */
  function straightPart(P, list) {
    let from = 0, best = [0, 0];
    for (let x = 1; x < list.length; x++) if (x + 1 === list.length || !goesOn(P, list, x)) { if (x - from > best[1] - best[0]) best = [from, x]; from = x; }
    return list.slice(best[0], best[1] + 1);
  }
  /** The line of a mirror or of a crease, as its point x has it: told in the frame of that point's hub. */
  const lineAt = (P, frameOf, list, x) => { const [e, f] = wayTo(P, list[x], list[onward(P, list, x)]); return apply(frameOf(list[x]), [-f, e, 0]); };
  const apartFrom = (line, c, [u, v, w]) => Math.abs(Math.abs(u * line[3 * c] + v * line[3 * c + 1] - w * line[3 * c + 2]) - 1) > 1e-6;

  // (straight: the creases that belong on a line. Told by settle)
  let stay = null, corner = null, straight = [];
  /**
   * Everything that a state of the surface settles. P: the laid places. A point's place is told in the frame at a laid one near it, the hub of its patch: so every number here is small, however far out the sheet lies.
   * Within a patch neighbours have one frame, and the few that lie over a seam or in the next patch are each seen through a motion of its own.
   */
  function* held(P) {
    // (how the frame at a sheet's point lies to that at the first one of its class: they are one point of the surface, so it is a turn, told by the way that the seam goes on from the two, or a mirror image)
    const turns = new Map(), turnAt = (i) => turns.get(i) || I3;
    const turnOver = ({ from, point, seam, back, x }) => {
      if (seam < 0) return mul(turnAt(from), seen(P, from, point));
      const { a, b, turn } = sewn[seam], y = onward(P, a, x), [c, s] = wayTo(P, from, (back ? b : a)[y]), [e, f] = wayTo(P, point, (back ? a : b)[y]);
      return mul(turnAt(from), turn > 0 ? [c * e + s * f, c * f - s * e, 0, s * e - c * f, c * e + s * f, 0, 0, 0, 1] : [c * e - s * f, s * e + c * f, 0, s * e + c * f, s * f - c * e, 0, 0, 0, 1]);
    };
    for (const link of led) turns.set(link.point, turnOver(link));
    // (a cone point stays: going round it once is a motion of the pattern and not nothing. Told once: no Length and no Twist changes it)
    if (!stay) { stay = last.slice(); for (const link of loops) { const A = turnOver(link), B = turnAt(link.point); if (A.some((v, k) => Math.abs(v - B[k]) > 1e-5)) stay[cls[link.point]] = 1; } }

    yield;
    const hub = new Int32Array(many).fill(-1);
    for (let c = 0; c < many; c++) {
      if (hub[c] >= 0) continue;
      const h = first[c], walk = [c];
      hub[c] = h;
      for (let b; (b = walk.pop()) !== undefined;) for (let e = room[b]; e < end[b]; e++) {
        const d = to[e];
        if (over[e] || hub[d] >= 0) continue;
        between(P, 3 * h, 3 * first[d], D);
        if (D[8] < WIDE) { hub[d] = h; walk.push(d); }
      }
    }
    yield;
    // (the frame at a sheet's point as its hub sees it, on the side of the seams that the first one of its class is on)
    const frames = new Map(), frameOf = (i) => { let M = frames.get(i); if (!M) { const c = cls[i]; frames.set(i, (M = mul(seen(P, hub[c], first[c]), turnAt(i)))); } return M; };
    const N = new Array(9).fill(0), by = new Int32Array(to.length), patches = new Map(), add = (M) => { N.push(...M); return N.length / 9 - 1; };
    for (let c = 0; c < many; c++) for (let e = room[c]; e < end[c]; e++) {
      const g = hub[c], h = hub[to[e]];
      if (over[e]) by[e] = add(mul(mul(frameOf(here[e]), seen(P, here[e], there[e])), inv(frameOf(there[e]))));
      else if (g !== h) { const key = g * n + h; if (!patches.has(key)) patches.set(key, add(seen(P, g, h))); by[e] = patches.get(key); }
    }

    yield;
    const line = new Float64Array(3 * many), on = new Uint8Array(many), met = corner || new Uint8Array(many);
    for (const list of mirrors) list.forEach((i, x) => {
      const c = cls[i], l = lineAt(P, frameOf, list, x);
      // (a point on two mirrors is a corner, and stays. Told once as well)
      if (!corner && on[c] && apartFrom(line, c, l)) met[c] = 1;
      if (!on[c] || first[c] === i) { on[c] = 1; line.set(l, 3 * c); }
    });
    corner = met;
    const stays = stay.map((v, c) => v || corner[c]);
    // (a crease is a line as long as no Twist turns the two sides against each other: so what it meets is asked each time. It belongs there where the two cross: the point may have been laid a little short of the mirror, with a neighbour that it is one with)
    const crossing = new Map();
    for (const list of straight) if (isStraight(P, list)) list.forEach((i, x) => {
      const c = cls[i], l = lineAt(P, frameOf, list, x);
      if (!on[c]) { on[c] = 1; line.set(l, 3 * c); } else if (!stays[c] && apartFrom(line, c, l)) { const q = mcross([line[3 * c], line[3 * c + 1], line[3 * c + 2]], l); stays[c] = 1; crossing.set(c, unitPt(q[2] < 0 ? q.map((v) => -v) : q)); }
    });
    return { P, hub, frameOf, N: Float64Array.from(N), by, line, on, stays, crossing };
  }
  /** The rounds: each point in turn to the middle of its neighbours, and past it; or with a `part` under 1 only so much of that. X: the places of the first points, and is changed. */
  function* go(X, { N, by, line, stays, on }, rounds, part = 1) {
    const some = Math.max(1, Math.round(AT_ONCE / many));
    for (let s = 0; s < rounds; s++) {
      if (s && !(s % some)) yield;
      const warm = (PAST - 1) * Math.min(1, s / WARM), cool = Math.min(1, (rounds - s) / COOL), past = LAST + (1 + warm - LAST) * cool, less = 1 + PART * warm * cool;
      for (let c = 0; c < many; c++) {
        if (stays[c]) continue;
        let x = 0, y = 0, z = 0;
        for (let e = room[c], last = end[c]; e < last; e++) {
          const j = 3 * to[e], w = weight[e], p = X[j], q = X[j + 1], r = X[j + 2], m = 9 * by[e];
          if (!m) { x += w * p; y += w * q; z += w * r; } else { x += w * (N[m] * p + N[m + 1] * q + N[m + 2] * r); y += w * (N[m + 3] * p + N[m + 4] * q + N[m + 5] * r); z += w * (N[m + 6] * p + N[m + 7] * q + N[m + 8] * r); }
        }
        const j = 3 * c, a = X[j], b = X[j + 1], d = X[j + 2];
        if (on[c]) { const u = line[j], v = line[j + 1], w = line[j + 2], h = x * u + y * v - z * w; x -= h * u; y -= h * v; z -= h * w; }
        const l = z * z - x * x - y * y;
        if (!(l > 0)) continue;
        const f = 1 / Math.sqrt(l);
        x *= f; y *= f; z *= f;
        // (past it, along the same way; a long step goes there and no farther)
        const o = part * (z * d - x * a - y * b > FAR ? 1 : mixed[c] ? less : past);
        x = a + o * (x - a); y = b + o * (y - b); z = d + o * (z - d);
        const g = 1 / Math.sqrt(z * z - x * x - y * y);
        X[j] = x * g; X[j + 1] = y * g; X[j + 2] = z * g;
      }
    }
  }
  /** The places that the first points of all classes are laid at, each as its hub sees it. */
  function start({ P, hub, crossing }) {
    const X = new Float64Array(3 * many);
    for (let c = 0; c < many; c++) { between(P, 3 * hub[c], 3 * first[c], D); X[3 * c] = D[2]; X[3 * c + 1] = D[5]; X[3 * c + 2] = D[8]; }
    for (const [c, at] of crossing) X.set(at, 3 * c);
    return X;
  }
  /** The places of all the sheet's points in the pattern, from those of the first ones. */
  function spread(X, { P, hub, frameOf }) {
    const out = new Float64Array(3 * n);
    for (let i = 0; i < n; i++) {
      const c = cls[i], own = first[c] === i, j = 3 * (own ? hub[c] : i), x = P[j], y = P[j + 1], z = P[j + 2], r = Math.hypot(x, y), u = r > 0 ? x / r : 1, v = r > 0 ? y / r : 0;
      let p = X[3 * c], q = X[3 * c + 1], h = X[3 * c + 2];
      if (!own) [p, q, h] = apply(inv(frameOf(i)), [p, q, h]);
      const a = z * u * p - v * q + x * h, b = z * v * p + u * q + y * h;
      out[3 * i] = a; out[3 * i + 1] = b; out[3 * i + 2] = Math.hypot(1, a, b);
    }
    return out;
  }
  /** How much of the print is turned over (turnedOver, below). Those at a last row are not asked: there the figure has faded, or ends. */
  const ended = (i) => last[cls[i]] > 0, turned = (P) => turnedOver(P, tri, ended);
  /** At rest: the places after so many rounds, and after as many more as it takes until nothing of the print is turned over that one could see. */
  function* rested(X, state, rounds) {
    yield* go(X, state, rounds);
    let P = spread(X, state), now = turned(P);
    for (let k = 1, was = Infinity; k <= MORE && now > SPECK && now < was; k++) { was = now; yield* go(X, state, AGAIN << k); P = spread(X, state); now = turned(P); }
    return P;
  }
  function* settle(places) {
    let state = yield* held(places);
    const X = start(state);
    yield;
    yield* rested(X, state, ROUNDS);
    yield;
    straight = creases.map((list) => straightPart(places, list)).filter((list) => list.length > 2 && list.every((i, x) => { const j = 3 * cls[i], [u, v, w] = lineAt(places, state.frameOf, list, x); return Math.abs(X[j] * u + X[j + 1] * v - X[j + 2] * w) < BESIDE; }));
    // (the creases that belong on a line are put on it, and what is about them comes to rest once more)
    state = yield* held(places);
    const { on, line, stays, crossing } = state, laid = start(state);
    for (let c = 0; c < many; c++) {
      const j = 3 * c;
      if (stays[c]) { for (let k = 0; k < 3; k++) X[j + k] = laid[j + k]; continue; }
      if (!on[c]) continue;
      const u = line[j], v = line[j + 1], w = line[j + 2], h = X[j] * u + X[j + 1] * v - X[j + 2] * w, p = X[j] - h * u, q = X[j + 1] - h * v, r = X[j + 2] - h * w, g = 1 / Math.sqrt(r * r - p * p - q * q);
      X[j] = p * g; X[j + 1] = q * g; X[j + 2] = r * g;
    }
    for (const [c, at] of crossing) X.set(at, 3 * c);
    yield;
    return yield* rested(X, state, AGAIN);
  }

  /**
   * A few rounds for places that a slider has carried here, each point going only so much of its way: `part`, from nothing to 1. At the very end of a Length and of a Twist a cut slides along itself by more than its way round
   * within a strip far narrower than that, and the sheet has not so many points there that none of it would turn over.
   */
  function* loosen(places, part, rounds = AGAIN) {
    const state = yield* held(places), X = start(state);
    yield;
    yield* go(X, state, rounds, part);
    return spread(X, state);
  }
  const settleSmall = (places) => loosen(places, SMALL_PART, SMALL);

  /** The triangles to draw: one point for all that are one point of the sheet, and no triangle that has two corners there. */
  function drawn() {
    const up = Int32Array.from(cls, (_, i) => i), find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, same = new Map(), join = (i, j) => { const a = find(i), b = find(j); up[Math.max(a, b)] = Math.min(a, b); }, out = [];
    for (let i = 0; i < n; i++) { const key = cls[i] * words.length + word[i]; if (same.has(key)) join(i, same.get(key)); else same.set(key, i); }
    for (const [i, j] of one) join(i, j);
    for (let t = 0; t < tri.length; t += 3) { const a = find(tri[t]), b = find(tri[t + 1]), c = find(tri[t + 2]); if (a !== b && b !== c && c !== a) out.push(a, b, c); }
    return tri.constructor.from(out);
  }
  function weld(pos) { for (let i = 0; i < n; i++) { const c = 3 * first[cls[i]]; for (let k = 0; k < 3; k++) pos[3 * i + k] = pos[c + k]; } }

  /** The sheet's normals. At a seam where the sheet comes back with its other side out the two are told by one normal, one of them turned about. */
  function normals() {
    const norm = new Float32Array(3 * n), sum = new Float64Array(3 * many), own = new Float64Array(3 * n), side = words.map(() => 1);
    words.forEach((w, k) => { if (w.from >= 0) side[k] = side[w.from] * (sewn[w.seam].turn > 0 ? 1 : -1); });
    for (let t = 0; t < tri.length; t += 3) {
      const a = 3 * tri[t], b = 3 * tri[t + 1], c = 3 * tri[t + 2], x = pos[b] - pos[a], y = pos[b + 1] - pos[a + 1], z = pos[b + 2] - pos[a + 2], u = pos[c] - pos[a], v = pos[c + 1] - pos[a + 1], w = pos[c + 2] - pos[a + 2];
      const nx = y * w - z * v, ny = z * u - x * w, nz = x * v - y * u;
      for (const i of [a, b, c]) { own[i] += nx; own[i + 1] += ny; own[i + 2] += nz; }
    }
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) sum[3 * cls[i] + k] += side[word[i]] * own[3 * i + k];
    for (let i = 0; i < n; i++) {
      const c = 3 * cls[i], l = Math.hypot(sum[c], sum[c + 1], sum[c + 2]), s = l > 1e-30 ? side[word[i]] / l : 0;
      if (s) for (let k = 0; k < 3; k++) norm[3 * i + k] = s * sum[c + k]; else norm[3 * i + 2] = 1;
    }
    return norm;
  }
  return { settle, settleSmall, loosen, weld, drawn, normals, ended, many };
}
