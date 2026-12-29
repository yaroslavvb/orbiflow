// open-copies.js — the copies that an open tile makes of itself, in any of the three geometries. Pure: no DOM, no GL.
//
// A copy comes out from under the one it grows from, by the motion that glues the side between them (open-sheet.js, sides and mirrors): it turns
// about a cone point, slides along a handle's cut, turns over a mirror as a page does, and over a cross-cap it slides and turns over at once.
// Ring after ring they make the pattern. One plan for every surface: until 24 Dec 2026 there were three, of the flat pillows, of the bent ones
// and of the two handled surfaces, and every other surface had the paper sheet's.
//
//   openCopies({ plane, sides, mirrors, ring, reach, most }, rest)  in steps (in-steps.js)  -> { count, takes, at, landed, depth, cover, far, steps, capped, about, net }
//        ring           points round the tile's border, as places of the tile's own frame (its middle at the origin)
//        reach          how far from the middle the copies have to come: a distance of the plane
//        meant(g, p)    the motion that g is meant to be, to the last digit (open-exact.js); p: the place of the tile that it leaves nearest the middle
//        at(i, share)   where copy i stands when `share` of all of them are made: a matrix, null until it leaves. (On its way over a mirror it is no
//                       motion of the plane but the picture of one in space, seen from above: three-planes.js, partWay). One that hangs on a copy that is on its way goes with it
//        landed(share)  how many of them are at rest by then: they are told in the order that they come to it, the tile itself first
//        came(i, share)  how much of its own way copy i has made by then, 0 to 1
//        depth(i)       how many sides lie between it and the tile
//        cover(share)   how far from the middle those at rest cover the plane by then
//        far(share)     how far out they reach that have set off by then;   begun(share): so many of them, from the first on, the tile with them;   ring: the places round the tile
//        takes          the seconds that all of it takes
//        steps          when the copies of each turn come, [{ t0, t1, far }] in shares of the way, and how far out they and those before them reach
//        capped         they end before `reach`, for there are `most` of them
//        about(mid)     all of them at rest, and with them those that are nearest the place `mid`, { count, at, depth, capped }: for a picture that has its middle there
//        net(mid)       a small tile's, for their edges alone, which go on to the rim: { of, count, at, by, mine(i), capped }. of: the same for as long as they are; at(i): where they stand round the tile itself; by: the motion that puts them
//                       round the tile that `mid` lies in; mine(i): is it one of those of the way? null for a tile that is not so small
//   createOpenCopies(…)                  the same at once
//   waysOf(plane, sides, mirrors, ring)  sides, mirrors: [{ g, long }], the motion over it, and how long it is -> the ways out of the tile, in the order that they are gone,
//                                        [{ g, seam, key, mirror, over, way(share) }]: seam, the number of the two sides that are one on the surface, and of their colour
//   seamsOf(plane, sides, ways, ring)    -> that number for each of the sides

import { I3, apply, det, mul, partWay } from './three-planes.js';
import { smooth } from './vendor/zipper/geo/vec.js';
import { whole } from './in-steps.js';

/** The first ring comes side by side, in so many turns at the most: a tile with forty sides would else be at it for all of the way. */
const TURNS = 6;
/** So many copies there are at the most in a picture that has its middle elsewhere than the tile; and so far may that middle go before they are gathered anew. */
const ALL = 1200, STILL = 0.25;
/** And so many whose edges alone are drawn. (Of the triangle ∗732 it takes them all to come to 0.98 of the way to the rim: his note of Fri 18 Dec 2026, on 732, "I want the edges between tiles to extend all the way to infinity") */
const NET = 8000;

/** Two copies have their middles no nearer than so much of what the nearest two are apart, and one that is come to by two ways is no farther than that from itself: with a Length near its end the pattern holds to a few parts in ten thousand. */
const ONE = 0.25, SLACK = [1e-3, 0.03];
/** How far the nearest copy of the tile's middle is from it, over its sides and over two of them. */
function apartOf(plane, ways) {
  const O = [0, 0, 1], far = (g) => plane.dist(O, plane.unit(apply(g, O))), near = ways.filter((w) => far(w.g) < 1.5);
  let least = Infinity;
  // (a side whose way over goes so far that its numbers have given out tells of no distance. One such made the least of them no number, no copy was then found to be there already, and the search never came to
  // an end: a Möbius band with four corners at its shortest Lengths, Thu 24 Dec 2026)
  for (const w of ways) { const d = far(w.g); if (d < least) least = d; }
  for (const a of near) for (const b of near) { const d = far(mul(a.g, b.g)); if (d > 4 * SLACK[0]) least = Math.min(least, d); }
  return least;
}
/** The tiles that are there already, by where each has the middle: found through a grid of what of it is no longer than one. (p) -> is one there? It is there from now on. .at(p): the place of the one that is there, or null */
function createSeen(plane, ways) {
  // (in the hyperbolic plane by the place in the disc, and told apart there by the chord. Two cells of the grid may have one number: the distance tells)
  const grid = new Map(), key = (x, y, z) => ((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) | 0, deep = plane.kappa < 0 ? 1 : 0;
  const least = plane.kappa > 0 ? Math.max(SLACK[0], Math.min(SLACK[1], ONE * apartOf(plane, ways))) : SLACK[0], slack = (p) => (plane.kappa > 0 ? Math.max(least, 1e-9 * p[2] * p[2]) : least);
  const Q = Math.min(256, Math.floor(1 / least));
  const cell = (p) => { const k = plane.kappa > 0 ? 1 / (1 + p[2]) : 1; return [Math.floor(p[0] * k * Q), Math.floor(p[1] * k * Q), deep ? Math.floor(p[2] * Q) : 0]; };
  const find = (p, [x, y, z], s) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let h = -deep; h <= deep; h++) { const l = grid.get(key(x + i, y + j, z + h)); if (l) for (const q of l) if (plane.dist(p, q) < s) return q; } return null; };
  const seen = (p) => {
    const at = cell(p);
    if (find(p, at, slack(p))) return true;
    const h = key(...at), l = grid.get(h);
    if (l) l.push(p); else grid.set(h, [p]);
    return false;
  };
  seen.at = (p) => find(p, cell(p), slack(p));
  return seen;
}
/** Two copies that are as near but for so little of the plane's own unit are equally near. */
const EVEN = 1e-3;
/**
 * What is put in comes out the nearest first, by its `near`: a heap. even: of those that are as near but for so much, the one that was put in first. (A pattern has many of them. Until Fri 25 Dec 2026 their last digits told,
 * and so which copy each of them grows from: where the Pattern had been slid before Unfold was pressed, up to half of the copies of 22222 came another way in the page that a link opened)
 */
function createQueue(even = 0) {
  const heap = [], before = (a, b) => a.step < b.step || (a.step === b.step && a.turn < b.turn);
  let turn = 0;
  const push = (c) => { c.step = even ? Math.round(c.near / even) : c.near; c.turn = turn++; let i = heap.push(c) - 1; while (i) { const p = (i - 1) >> 1; if (!before(heap[i], heap[p])) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; for (let i = 0; ;) { let k = i; for (const j of [2 * i + 1, 2 * i + 2]) if (j < heap.length && before(heap[j], heap[k])) k = j; if (k === i) break; [heap[k], heap[i]] = [heap[i], heap[k]]; i = k; } } return top; };
  return { heap, push, pop };
}

/** Do two motions carry the tile to one place? By three of its points. */
const sameOn = (plane, ring) => { const three = [[0, 0, 1], ring[0], ring[Math.floor(ring.length / 3)]]; return (g, h) => three.every((p) => plane.dist(plane.unit(apply(g, p)), plane.unit(apply(h, p))) < 5e-3); };
/**
 * The way out of the tile over each of its sides, the ones there and back (and each mirror) by one key: one turn after the other, the simplest first. His note of Fri 11 Dec 2026, 23:01, on oo: "I should
 * unfold one edge type at a time. So first, just the pink, starting with the smallest edges … the pink edge, which will give two tiles, then … the lavender, which only has two, and then the gold, which has
 * four". So a seam that gives one tile (a mirror, half a turn) goes before one that gives two, and of two such the one with the shorter side. They have their colours in that order as well: pink is the first.
 */
export function waysOf(plane, sides, mirrors, ring) {
  const same = sameOn(plane, ring), seams = [];
  const add = ({ g, long = 0 }, mirror) => {
    if (seams.some((s) => s.ways.some((w) => same(w, g)))) return;
    const back = !mirror && seams.find((s) => !s.mirror && s.ways.some((w) => same(w, plane.inv(g))));
    if (back) { back.ways.push(g); back.long = Math.max(back.long, long); } else seams.push({ ways: [g], long, mirror });
  };
  for (const s of sides) add(s, false);
  for (const m of mirrors) add(m, true);
  // (two that are as long but for the last digits stay as they stand round the tile)
  seams.sort((a, b) => a.ways.length - b.ways.length || (Math.abs(a.long - b.long) > 1e-4 * (a.long + b.long) ? a.long - b.long : 0));
  let glued = 0, last = seams.filter((s) => !s.mirror).length;
  return seams.flatMap((s, k) => {
    const seam = s.mirror ? last++ : glued++, key = 's' + (seams.length > TURNS ? Math.floor((k * TURNS) / seams.length) : k);
    return s.ways.map((g) => ({ g, key, seam, ...(s.mirror && { mirror: true }), over: det(g) < 0, way: plane.kappa < 0 && isOpposite(g) ? throughItself : partWay(plane, g) }));
  });
}

/** Does it carry every place of the globe to the one opposite? */
const isOpposite = (g) => g.every((v, i) => Math.abs(v + I3[i]) < 1e-6);
/**
 * The way there of a tile that is half of the globe, about the tile's own middle (which is the third axis: any other would do as well for the motion, but the half would come
 * over the globe as a lid does). Its rim turns half round where it lies, and what the rim holds goes through its plane to the other side: a bowl in the bowl, a flat lid, the other half.
 */
const throughItself = (s) => { const c = Math.cos(Math.PI * s), n = Math.sin(Math.PI * s); return s <= 0 ? I3 : s >= 1 ? I3.map((v) => -v) : [c, -n, 0, n, c, 0, 0, 0, c]; };

/** The number of the seam that each glued side is one side of. */
export function seamsOf(plane, sides, ways, ring) {
  const same = sameOn(plane, ring);
  // (one that goes so far that its numbers have given out is not even the same as itself, by where it carries a place)
  return sides.map(({ g }) => ways.find((w) => w.g === g || same(w.g, g)).seam);
}

export const createOpenCopies = (tile) => whole(openCopies(tile, function* () {}));

/**
 * The seconds of it. first: of the tile's own neighbours over one kind of edge, and firsts: of all of them at the most (six kinds go faster than three); next, decay, least: of the second ring, by how much each
 * one after that is quicker, and the quickest; later: of all those together.
 */
const PACE = Object.freeze({ first: 0.65, firsts: 3, next: 0.55, decay: 0.82, least: 0.16, later: 3 });
/**
 * The next turn begins when so much of the time of the one before it is over, which has a fifth of its way left to go then. All of it is one motion, and little of what comes lies over anything but the copy
 * that it comes from. (Where each begins after the last is there, it stands still between them. With less than half of the time gone, two and three kinds of edge crossed one another all the while: his note of
 * Fri 11 Dec 2026, 23:01, on oo: "it's too crowded. I think I should unfold one edge type at a time")
 */
const FOLLOWS = 0.7;
/** Of the way that a page has gone on the globe when it stands upright, mostly out of sight, so much is counted: it is up there after an eighth of its time. */
const RISES = 0.05;

/**
 * How far along its way a copy is when the share u of its time is over: it sets off and comes to rest gently as the eye has it, in the picture. (By the plane's own measure a tile that
 * slides out over the hyperbolic plane is nearly there after a third of its time.) A page is seen from where it stands upright, for before that it lies under the one it turns from.
 * On the globe it stands upright inside the ball, where the eye may look past the tile and would see it come at a stroke (3∗2, from beside): so it comes out from under the tile there, and is up soon.
 */
function paceOf(plane, { mirror, way }, few) {
  const N = 32, globe = plane.kappa < 0, from = mirror && !globe ? 0.5 : 0, seen = plane.kappa > 0 ? 1 : 0, by = new Float64Array(N + 1), rises = (k) => (mirror && globe && 2 * k <= N ? RISES : 1);
  const at = (k) => { const M = way(from + ((1 - from) * k) / N); return few.map((p) => { const q = apply(M, p), w = plane.kappa < 0 ? 1 : q[2] + seen * Math.sqrt(Math.max(0, q[2] * q[2] - q[0] * q[0] - q[1] * q[1])); return [q[0] / w, q[1] / w, plane.kappa < 0 ? q[2] : 0]; }); };
  for (let k = 1, a = at(0); k <= N; k++) { const b = at(k); by[k] = by[k - 1] + rises(k) * b.reduce((s, q, i) => s + Math.hypot(q[0] - a[i][0], q[1] - a[i][1], q[2] - a[i][2]), 0) + 1e-9; a = b; }
  return (u) => { const l = smooth(u) * by[N]; let k = 1; while (k < N && by[k] < l) k++; return from + ((1 - from) * (k - 1 + (l - by[k - 1]) / (by[k] - by[k - 1]))) / N; };
}

/** The points round a tile stand no farther apart than this; there are so many of them at least, however small it is; and of a tile with a long border so many are asked first. */
const STEP = 0.3, LEAST = 36, FIRST = 48;
/**
 * How near to the picture's middle a copy comes, and how far from it: (g) -> [near, far, the place of it that comes nearest]. The ring has the two ends alone of a side that is straight, and what is
 * nearest of a tile that comes in from the rim is the middle of its long side more often than not: by its corners it was taken to be out of the picture, and there was a gap (on xxxx).
 */
function spanOf(plane, ring, reach) {
  const n = ring.length, round = [], O = [0, 0, 1], step = Math.min(STEP, ring.reduce((s, p, i) => s + plane.dist(p, ring[(i + 1) % n]), 0) / LEAST);
  let left = step;
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % n], long = plane.dist(p, q), parts = Math.floor(long / step);
    left += long;
    if (left < step) return;
    left = 0;
    for (let k = 0; k <= parts; k++) { const f = k / (parts + 1); round.push(k ? plane.unit(p.map((v, c) => v + f * (q[c] - v))) : p); }
  });
  // (a border that is long is asked at every so many of them, and all of them only where it may be that one comes near enough)
  const N = round.length, by = Math.max(1, Math.ceil(N / FIRST)), half = Math.floor(by / 2) + 1, off = (by * step) / 2 + 0.1, first = new Float64Array(Math.ceil(N / by)), away = (g, p) => plane.dist(O, plane.unit(apply(g, p)));
  return (g) => {
    let near = away(g, O), far = near, at = O, best = -1;
    for (let k = 0; k < first.length; k++) { const d = first[k] = away(g, round[k * by]); if (d < near) { near = d; at = round[k * by]; best = k; } if (d > far) far = d; }
    if (by === 1) return [near, far, at];
    const beside = (k) => { for (let c = 1; c < 2 * half; c++) { const p = round[(k * by - half + c + N) % N], d = away(g, p); if (d < near) { near = d; at = p; } } };
    if (best >= 0) beside(best);
    if (near > reach) for (let k = 0; k < first.length && near > reach; k++) if (first[k] - off <= reach) beside(k);
    return [near, far, at];
  };
}

/**
 * When each copy comes: the tile's own neighbours side by side, one kind of edge after the other, and then ring after ring, each a little faster than the one before (PACE). Sets t0 and t1 of each, in shares of
 * all the way, and puts them in the order that they come to rest. -> { turns: [{ t0, t1, copies }], takes }: the seconds of all the way
 */
function planned(copies, ways) {
  const turns = [], keys = [...new Set(copies.filter((c) => c.depth === 1).map((c) => ways[c.pair].key))], deepest = copies.reduce((m, c) => Math.max(m, c.depth), 0);
  for (const key of keys) turns.push({ takes: Math.min(PACE.first, PACE.firsts / keys.length), copies: copies.filter((c) => c.depth === 1 && ways[c.pair].key === key) });
  const later = Array.from({ length: Math.max(0, deepest - 1) }, (_, k) => Math.max(PACE.least, PACE.next * PACE.decay ** k)), sum = later.reduce((s, v) => s + v, 0), squeeze = Math.min(1, PACE.later / sum);
  later.forEach((v, k) => turns.push({ takes: v * squeeze, copies: [] }));
  for (const c of copies) if (c.depth > 1) turns[keys.length + c.depth - 2].copies.push(c);
  let t = 0, all = 0;
  // (none is at rest before the one before it is)
  for (const turn of turns) { turn.t0 = t; turn.t1 = Math.max(all + 1e-3, t + turn.takes); all = turn.t1; t += FOLLOWS * turn.takes; }
  for (const turn of turns) { turn.t0 /= all; turn.t1 /= all; for (const c of turn.copies) { c.t0 = turn.t0; c.t1 = turn.t1; } }
  copies[0].t0 = copies[0].t1 = 0;
  copies.sort((a, b) => a.t1 - b.t1 || a.depth - b.depth);
  copies.forEach((c, i) => { c.index = i; });
  return { turns, takes: all };
}

export function* openCopies({ plane, sides, mirrors, ring, reach, most = 700, meant = (g) => g }, rest) {
  const ways = waysOf(plane, sides, mirrors, ring), seen = createSeen(plane, ways), O = [0, 0, 1], few = ring.filter((_, i) => !(i % Math.max(1, Math.floor(ring.length / FIRST)))), span = spanOf(plane, ring, reach);
  const copies = [{ g: I3, depth: 0, pair: -1, near: 0, far: span(I3)[1] }], { heap, push, pop } = createQueue(EVEN), over = [];
  seen(O);
  function expand(parent) {
    ways.forEach((w, pair) => {
      const g = mul(parent.g, w.g);
      if (plane.kappa > 0 && !(g[8] <= 1e5)) return;                          // (so far out a tile is no pixel, and its numbers are worn, or none)
      if (seen.at(plane.unit(apply(g, O)))) return;
      const [near, far, at] = span(g), own = near <= reach ? meant(g, at) ?? g : g;
      // (asked again of the motion that it is meant to be: the one that was found may be so far from it, out there, that the copy was not known again, and came a second time. On *642* sixteen did, and so did those of a cut whose Length had been pulled far)
      if (seen(plane.unit(apply(own, O)))) return;
      if (near <= reach) push({ g: own, near, far, parent, pair, depth: parent.depth + 1 }); else over.push({ g });
    });
  }
  expand(copies[0]);
  // (the tile's own neighbours come first, whatever is nearer)
  const first = heap.splice(0).sort((a, b) => a.pair - b.pair);
  copies.push(...first);
  for (const c of first) { expand(c); yield* rest(); }
  while (heap.length && copies.length < most) { const c = pop(); copies.push(c); expand(c); yield* rest(); }
  const beyond = heap.reduce((m, c) => Math.min(m, c.near), reach), { turns, takes } = planned(copies, ways), N = copies.length, paces = ways.map((w) => paceOf(plane, w, few.slice(0, 5)));
  yield* rest();

  // How far out the copies of each turn come, and those before them: what the picture has to hold by then. And how far the plane is covered, when so many of them are at rest.
  const steps = [], covers = new Float64Array(N + 1).fill(beyond);
  let far = copies[0].far;
  for (const { t0, t1, copies: those } of turns) { for (const c of those) far = Math.max(far, c.far); steps.push({ t0, t1, far }); }
  for (let i = N - 1; i > 0; i--) covers[i] = Math.min(covers[i + 1], copies[i].near);

  /** So many of them, from the first on, are at rest when the share `made` is made. */
  function landed(made) { if (made >= 1) return N; let a = 1, b = N; while (a < b) { const m = (a + b) >> 1; if (copies[m].t1 <= made) a = m + 1; else b = m; } return a; }
  // (one that is on its way carries those with it that hang on it already. Where each stands is told once for a share: print and edges ask alike)
  let told = -1, now = new Array(N);
  function at(i, made) {
    const c = copies[i];
    if (!c) return null;
    if (!i || made >= c.t1) return c.g;
    if (!(made > c.t0)) return null;
    if (told !== made) { told = made; now = new Array(N); }
    return (now[i] ??= mul(at(c.parent.index, made), ways[c.pair].way(paces[c.pair]((made - c.t0) / (c.t1 - c.t0)))));
  }
  // The copies come out round the tile, and in the hyperbolic plane that is rarely where the picture has its middle in the end: on the far side they, and their edges, would stop well
  // short of the rim. Those that the picture lacks are looked for from the ones that were left over, the nearest to its middle first. (They are kept: another middle has most of them too.
  // And a tile's middle and its radius say enough of where it is: a hand may be moving the picture)
  for (const { g } of heap) over.push({ g });
  let gathered = null;
  function about(mid) {
    if (gathered && plane.dist(gathered.mid, mid) < STILL) return gathered;
    const off = (c) => { c.near = plane.dist(mid, plane.unit(apply(c.g, O))) - copies[0].far; return c; }, more = [];
    heap.length = 0;
    for (const c of over) push(off(c));
    while (heap.length && copies.length + more.length < ALL && heap[0].near <= reach) {
      const c = pop();
      more.push(c.g);
      if (c.done) continue;
      c.done = true;
      for (const w of ways) { const g = mul(c.g, w.g); if (!(plane.kappa > 0 && g[8] > 1e5) && !seen(plane.unit(apply(g, O)))) { const next = off({ g }); over.push(next); push(next); } }
    }
    return (gathered = { mid, count: copies.length + more.length, at: (i) => (i < copies.length ? copies[i].g : more[i - copies.length]), depth: (i) => copies[i]?.depth ?? Infinity, capped: heap.length > 0 && heap[0].near <= reach });
  }
  // The edges go on to the rim, and a small tile has thousands of copies on the way there: too many to look for anew as the picture slides. But the pattern is the same about each of its tiles. So they
  // are found once, round the tile itself, and stand round the one that has the picture's middle by the motion onto that: on the card they stay as they are.
  const wide = plane.kappa > 0 && beyond < reach && (N * (Math.cosh(reach) - 1)) / (Math.cosh(beyond) - 1) > ALL ? yield* widely() : null;
  function* widely() {
    const found = createSeen(plane, ways), { heap: left, push: put, pop: next } = createQueue(), list = [], within = reach + 2 * copies[0].far;
    const add = (g) => { const p = plane.unit(apply(g, O)); if (!(g[8] > 1e5) && !found(p)) put({ g, p, near: plane.dist(O, p) }); };
    add(I3);
    while (left.length && list.length < NET && left[0].near <= within) { const { g, p } = next(); p.i = list.length; list.push(g); for (const w of ways) add(mul(g, w.g)); yield* rest(); }
    return { list, found, capped: left.length > 0 && left[0].near <= within };
  }
  /** The motion onto the tile that the place `mid` lies in, or next to it: from the tile that it was last, over the side beyond which that place is nearer. (A picture slides by little) */
  function onto(mid, by = I3) {
    const off = (g) => plane.dist(mid, plane.unit(apply(g, O)));
    let least = off(by);
    for (let going = true; going;) { going = false; for (const w of ways) { const g = mul(by, w.g), d = off(g); if (d < least - 1e-6) { least = d; by = g; going = true; break; } } }
    return by;
  }
  /**
   * The planned copies, and as many round the tile that the pane has in its middle, the first of `spots`, and round those at the others that are too far from there: a hand slides the plane, or draws it back, and the planned ones
   * lie round the tile that opened. (Until Fri 25 Dec 2026 the pattern ran out there: under Plain two drags over 442 left half of the pane bare, and with a print half of it had no edges at the end.) Those that no plan has
   * come last: gl3-printed.js, tiles.
   */
  let beside = null;
  function roundTo(spots) {
    const place = (g) => plane.unit(apply(g, O)), covered = beyond - 2 * copies[0].far, had = beside?.tos ?? [], tos = [];
    spots.forEach((p, i) => { if (!tos.length || tos.every((g) => plane.dist(place(g), p) > covered)) tos.push(onto(p, had[i])); });
    if (tos.length === had.length && tos.every((g, i) => g === had[i])) return beside;
    const stand = createSeen(plane, ways), more = [];
    for (const c of copies) stand(place(c.g));
    for (const to of tos) for (const c of copies) { const g = mul(to, c.g); if (!stand(place(g))) more.push(g); }
    return (beside = { tos, count: N + more.length, at: (i) => (i < N ? copies[i].g : more[i - N]), depth: (i) => copies[i]?.depth ?? Infinity });
  }
  let netted = null;
  function net(mid) {
    if (!wide) return null;
    const by = onto(mid, netted?.by);
    if (netted?.by === by) return netted;
    const { list, found, capped } = wide;
    let own = null;
    return (netted = {
      of: list, by, capped, count: list.length, at: (i) => list[i],
      mine(i) { if (!own) { const back = plane.inv(by); own = new Uint8Array(list.length); for (const c of copies) { const p = found.at(plane.unit(apply(mul(back, c.g), O))); if (p?.i !== undefined) own[p.i] = 1; } } return !!own[i]; },
    });
  }
  return { net, roundTo, count: N, takes, at, landed, came: (i, made) => (i ? Math.max(0, Math.min(1, (made - copies[i].t0) / (copies[i].t1 - copies[i].t0))) : 1), depth: (i) => copies[i].depth, cover: (made) => covers[landed(made)], far: (made) => steps.reduce((f, s) => (s.t0 < made ? s.far : f), copies[0].far), begun: (made) => copies.reduce((n, c) => n + (c.index === 0 || c.t0 < made), 0), ring, steps, capped: beyond < reach, about };
}
