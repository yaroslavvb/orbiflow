// open-copies.js — the copies that an open tile makes of itself, in any of the three geometries. Pure: no DOM, no GL.
//
// A copy comes out from under the one it grows from, by the motion that glues the side between them (open-sheet.js, sides and mirrors): it turns
// about a cone point, slides along a handle's cut, turns over a mirror as a page does, and over a cross-cap it slides and turns over at once.
// Ring after ring they make the pattern. One plan for every surface: until 24 Dec 2026 there were three, of the flat pillows, of the bent ones
// and of the two handled surfaces, and every other surface had the paper sheet's.
//
//   openCopies({ plane, sides, mirrors, ring, reach, most }, rest)  in steps (in-steps.js)  -> { count, at, depth, cover, steps }
//        ring           points round the tile's border, as places of the tile's own frame (its middle at the origin)
//        reach          how far from the middle the copies have to come: a distance of the plane
//        at(i, share)   where copy i stands when `share` of all of them are made: a matrix, null until it leaves. (On its way over a mirror it is no
//                       motion of the plane but the picture of one in space, seen from above: three-planes.js, partWay)
//        depth(i)       how many sides lie between it and the tile
//        cover(share)   how far from the middle those at rest cover the plane by then
//        steps          when the copies of each turn come, [{ t0, t1, far }] in shares of the way, and how far out they and those before them reach
//   createOpenCopies(…)                  the same at once
//   waysOf(plane, sides, mirrors, ring)  -> the ways out of the tile, [{ g, seam, key, mirror, over, way(share) }]: seam, the number of the two sides that are one on the surface
//   seamsOf(plane, sides, ways, ring)    -> that number for each of the sides

import { I3, apply, det, mul, partWay } from './three-planes.js';
import { planPhases, progress } from './unfold-copies.js';
import { whole } from './in-steps.js';

/** The first ring comes side by side, in so many turns at the most: a tile with forty sides would else be at it for all of the way. */
const TURNS = 6;

/** The tiles that are there already, by where each has the middle: found through a grid of what of it is no longer than one. */
function createSeen(plane) {
  // (in the hyperbolic plane by the place in the disc, and told apart there by the chord. Two cells of the grid may have one number: the distance tells)
  const grid = new Map(), Q = 256, key = (x, y, z) => ((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) | 0, deep = plane.kappa < 0 ? 1 : 0;
  const slack = (p) => (plane.kappa > 0 ? Math.max(1e-3, 1e-9 * p[2] * p[2]) : 1e-3);
  return (p) => {
    const k = plane.kappa > 0 ? 1 / (1 + p[2]) : 1, x = Math.floor(p[0] * k * Q), y = Math.floor(p[1] * k * Q), z = deep ? Math.floor(p[2] * Q) : 0, s = slack(p);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let h = -deep; h <= deep; h++) { const l = grid.get(key(x + i, y + j, z + h)); if (l) for (const q of l) if (plane.dist(p, q) < s) return true; }
    const h = key(x, y, z), l = grid.get(h);
    if (l) l.push(p); else grid.set(h, [p]);
    return false;
  };
}

/** Do two motions carry the tile to one place? By three of its points. */
const sameOn = (plane, ring) => { const three = [[0, 0, 1], ring[0], ring[Math.floor(ring.length / 3)]]; return (g, h) => three.every((p) => plane.dist(plane.unit(apply(g, p)), plane.unit(apply(h, p))) < 5e-3); };
/** The way out of the tile over each of its sides: { g, key }, the ones there and back (and each mirror) by one key. */
export function waysOf(plane, sides, mirrors, ring) {
  const same = sameOn(plane, ring);
  const ways = [];
  let keys = 0;
  sides.forEach(({ g }) => {
    if (ways.some((w) => same(w.g, g))) return;
    const back = ways.find((w) => same(w.g, plane.inv(g)));
    ways.push({ g, key: back ? back.key : 's' + keys++ });
  });
  for (const { g } of mirrors) if (!ways.some((w) => same(w.g, g))) ways.push({ g, key: 's' + keys++, mirror: true });
  for (const w of ways) { w.seam = Number(w.key.slice(1)); if (keys > TURNS) w.key = 's' + Math.floor((w.seam * TURNS) / keys); }
  return ways.map((w) => ({ ...w, over: det(w.g) < 0, way: plane.kappa < 0 && isOpposite(w.g) ? throughItself : partWay(plane, w.g) }));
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
  return sides.map(({ g }) => ways.find((w) => same(w.g, g)).seam);
}

export const createOpenCopies = (tile) => whole(openCopies(tile, function* () {}));

export function* openCopies({ plane, sides, mirrors, ring, reach, most = 700 }, rest) {
  const ways = waysOf(plane, sides, mirrors, ring), seen = createSeen(plane), O = [0, 0, 1], few = ring.filter((_, i) => !(i % Math.max(1, Math.floor(ring.length / 48))));
  const span = (g) => { let near = plane.dist(O, plane.unit(apply(g, O))), far = near; for (const p of few) { const d = plane.dist(O, plane.unit(apply(g, p))); if (d < near) near = d; if (d > far) far = d; } return [near, far]; };
  const copies = [{ g: I3, depth: 0, pair: -1, near: 0, far: span(I3)[1] }], heap = [];
  seen(O);
  // (the nearest first: a heap by `near`)
  const push = (c) => { let i = heap.push(c) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p].near <= heap[i].near) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; for (let i = 0; ;) { let k = i; for (const j of [2 * i + 1, 2 * i + 2]) if (j < heap.length && heap[j].near < heap[k].near) k = j; if (k === i) break; [heap[k], heap[i]] = [heap[i], heap[k]]; i = k; } } return top; };
  function expand(parent) {
    ways.forEach((w, pair) => {
      const g = mul(parent.g, w.g);
      if (plane.kappa > 0 && g[8] > 1e5) return;                              // (so far out a tile is no pixel, and its numbers are worn)
      if (seen(plane.unit(apply(g, O)))) return;
      const [near, far] = span(g);
      if (near <= reach) push({ g, near, far, parent, pair, depth: parent.depth + 1 });
    });
  }
  expand(copies[0]);
  // (the tile's own neighbours come first, whatever is nearer)
  const first = heap.splice(0).sort((a, b) => a.pair - b.pair);
  copies.push(...first);
  for (const c of first) { expand(c); yield* rest(); }
  while (heap.length && copies.length < most) { const c = pop(); copies.push(c); expand(c); yield* rest(); }
  const beyond = heap.reduce((m, c) => Math.min(m, c.near), reach);
  copies.sort((a, b) => a.depth - b.depth);
  copies.forEach((c, i) => { c.index = i; });
  const { T, phases } = copies.length > 1 ? planPhases(copies, ways) : { T: 0.5, phases: [] };
  yield* rest();

  /** How far copy i is on its way when the share of all is made: a page is seen from where it stands upright, for before that it lies under the one it turns from. */
  const share = (c, made) => { const s = progress(c, made * T); return s > 0 && ways[c.pair].mirror ? 0.5 + s / 2 : s; };
  function at(i, made) {
    const c = copies[i];
    if (!c) return null;
    if (!i || made >= 1) return c.g;
    const s = made > 0 ? share(c, made) : 0;
    if (!(s > 0)) return null;
    return s >= 1 ? c.g : mul(c.parent.g, ways[c.pair].way(s));
  }
  const cover = (made) => copies.reduce((m, c) => (c.index && c.t1 > made * T ? Math.min(m, c.near) : m), beyond);
  // How far out the copies of each phase come, and those before it: what the picture has to hold by then.
  const steps = [];
  let far = copies[0].far;
  for (const ph of phases) { for (const i of ph.copies) far = Math.max(far, copies[i].far); steps.push({ t0: ph.t0 / T, t1: ph.t1 / T, far }); }
  return { count: copies.length, at, depth: (i) => copies[i].depth, cover, steps };
}
