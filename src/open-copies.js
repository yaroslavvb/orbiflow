// open-copies.js — the copies that an open tile makes of itself, in any of the three geometries. Pure: no DOM, no GL.
//
// A copy comes out from under the one it grows from, by the motion that glues the side between them (open-sheet.js, sides and mirrors): it turns
// about a cone point, slides along a handle's cut, turns over a mirror as a page does, and over a cross-cap it slides and turns over at once.
// Ring after ring they make the pattern. One plan for every surface: until 24 Dec 2026 there were three, of the flat pillows, of the bent ones
// and of the two handled surfaces, and every other surface had the paper sheet's.
//
//   createOpenCopies({ plane, sides, mirrors, ring, reach, most })  -> { count, at, depth, cover, steps, about }
//        ring           points round the tile's border, as places of the tile's own frame (its middle at the origin)
//        reach          how far from the middle the copies have to come: a distance of the plane
//        at(i, share)   where copy i stands when `share` of all of them are made: a matrix, null until it leaves. (On its way over a mirror it is no
//                       motion of the plane but the picture of one in space, seen from above: three-planes.js, partWay)
//        depth(i)       how many sides lie between it and the tile
//        cover(share)   how far from the middle those at rest cover the plane by then
//        steps          when the copies of each turn come, [{ t0, t1, far }] in shares of the way, and how far out they and those before them reach
//        about(mid)     all of them at rest, and with them those that are nearest the place `mid`, { count, at, depth }: for a picture that has its middle there
//   waysOf(plane, sides, mirrors, ring)  -> the ways out of the tile, [{ g, seam, key, mirror, over, way(share) }]: seam, the number of the two sides that are one on the surface
//   seamsOf(plane, sides, ways, ring)    -> that number for each of the sides

import { I3, apply, det, mul, partWay } from './three-planes.js';
import { planPhases, progress } from './unfold-copies.js';

/** The first ring comes side by side, in so many turns at the most: a tile with forty sides would else be at it for all of the way. */
const TURNS = 6;
/** So many copies there are at the most in a picture that has its middle elsewhere than the tile; and so far may that middle go before they are gathered anew. */
const ALL = 1200, STILL = 0.25;

/** The tiles that are there already, by where each has the middle: found through a grid of what of it is no longer than one. */
function createSeen(plane) {
  const grid = new Map(), Q = 256;
  // (in the hyperbolic plane by the place in the disc, and told apart there by the chord)
  const at = (p) => { const [x, y] = plane.kappa ? plane.flat(p) : p; return plane.kappa < 0 ? [p[0], p[1], p[2]] : [x, y, 0]; };
  const slack = (p) => (plane.kappa > 0 ? Math.max(1e-3, 1e-9 * p[2] * p[2]) : 1e-3);
  return (p) => {
    const a = at(p), cell = a.map((v) => Math.floor(v * Q));
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = plane.kappa < 0 ? -1 : 0; k <= (plane.kappa < 0 ? 1 : 0); k++) for (const q of grid.get(`${cell[0] + i},${cell[1] + j},${cell[2] + k}`) || []) if (plane.dist(p, q) < slack(p)) return true;
    const key = cell.join();
    if (grid.has(key)) grid.get(key).push(p); else grid.set(key, [p]);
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
  return ways.map((w) => ({ ...w, over: det(w.g) < 0, way: partWay(plane, w.g) }));
}

/** The number of the seam that each glued side is one side of. */
export function seamsOf(plane, sides, ways, ring) {
  const same = sameOn(plane, ring);
  return sides.map(({ g }) => ways.find((w) => same(w.g, g)).seam);
}

export function createOpenCopies({ plane, sides, mirrors, ring, reach, most = 700 }) {
  const ways = waysOf(plane, sides, mirrors, ring), seen = createSeen(plane), O = [0, 0, 1], few = ring.filter((_, i) => !(i % Math.max(1, Math.floor(ring.length / 48))));
  const span = (g) => { let near = plane.dist(O, plane.unit(apply(g, O))), far = near; for (const p of few) { const d = plane.dist(O, plane.unit(apply(g, p))); if (d < near) near = d; if (d > far) far = d; } return [near, far]; };
  const copies = [{ g: I3, depth: 0, pair: -1, near: 0, far: span(I3)[1] }], heap = [], over = [];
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
      if (near <= reach) push({ g, near, far, parent, pair, depth: parent.depth + 1 }); else over.push({ g });
    });
  }
  expand(copies[0]);
  // (the tile's own neighbours come first, whatever is nearer)
  const first = heap.splice(0).sort((a, b) => a.pair - b.pair);
  copies.push(...first);
  for (const c of first) expand(c);
  while (heap.length && copies.length < most) { const c = pop(); copies.push(c); expand(c); }
  const beyond = heap.reduce((m, c) => Math.min(m, c.near), reach);
  copies.sort((a, b) => a.depth - b.depth);
  copies.forEach((c, i) => { c.index = i; });
  const { T, phases } = copies.length > 1 ? planPhases(copies, ways) : { T: 0.5, phases: [] };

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
    return (gathered = { mid, count: copies.length + more.length, at: (i) => (i < copies.length ? copies[i].g : more[i - copies.length]), depth: (i) => copies[i]?.depth ?? Infinity });
  }
  return { count: copies.length, at, depth: (i) => copies[i].depth, cover, steps, about };
}
