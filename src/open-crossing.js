// open-crossing.js — the red line where a surface's sheet passes through itself while Unfold opens it (open-unfold.js). Pure: no DOM, no GL.
//
// His note of Mon 14 Dec 2026, 10:14:59: "when I have unfolding where the surface self-intersects, don't mark it with an X; mark it with a red line so I can see a red line
// indicating where the self-intersection is happening." A cross-cap passes through itself on the figure, where it has its red line, and for half of the way from there: as the sheet
// opens the line wanders over it, parts, and goes when its last two sides have come through each other. A surface without a cross-cap has none, and none is looked for.
//
// The line is found on the sheet itself (self-cross.js) at some moments of the way, while the opening is made, and followed from the one to the next. What is found is broken at a facet
// here and there; so pieces that go on where another ends are joined, every line is told by the same number of points, and between two moments it lies between the two.
//
//   crossingOf(mesh, seams, rest, moments)   in steps (in-steps.js). mesh: the sheet on its way (open-shape.js, openMesh), seams: the closed figure's own lines, [{ points: [[x, y, z]] }], as the mesh has
//                                   its places -> null where there is none, or
//        lines     what the rails draw (open-rims.js): [{ points, closed, much }], as they were last laid; much: how thick, of 1
//        lay(t)    lays them as they are at t of the way (1 closed, 0 flat)
//        told(t)   for the checks: { lines, length, alpha, at }: how many there are, how long together as a share of the closed figure's size, how thick the thinnest is, and each one's two
//                  ends and its middle

import { createSelfCross } from './self-cross.js';

/** So many moments of the way are looked at (more of them where the leaves of a cross-cap come out from one another first, and soon: unbend-arms.js), and none after the last; and by so many points a line is told. */
export const MOMENTS = 40, SOON = 60;
const LAST = 0.2, POINTS = 24;
/** Shares of the figure's size: two pieces no further apart than GAP are one line, one shorter than SHORT is a fold of the mesh and none, and a line is no further than NEAR from where it was a moment before. */
const GAP = 0.06, SHORT = 0.045, NEAR = 0.09;

const between = (a, i, b, j) => Math.hypot(a[3 * i] - b[3 * j], a[3 * i + 1] - b[3 * j + 1], a[3 * i + 2] - b[3 * j + 2]);
const longOf = (l) => { let s = 0; for (let i = 1; i < l.length / 3; i++) s += between(l, i, l, i - 1); return s; };
const turned = (l) => { const out = new Float32Array(l.length), n = l.length / 3; for (let i = 0; i < n; i++) out.set(l.subarray(3 * (n - 1 - i), 3 * (n - i)), 3 * i); return out; };

/** The line by POINTS points, as far from one another along it. */
function evenly(l) {
  const n = l.length / 3, out = new Float32Array(3 * POINTS), all = longOf(l);
  for (let k = 0, i = 1, gone = 0, step = between(l, 1, l, 0); k < POINTS; k++) {
    const want = (all * k) / (POINTS - 1);
    while (i < n - 1 && gone + step < want) { gone += step; i++; step = between(l, i, l, i - 1); }
    const f = step > 0 ? Math.min(1, (want - gone) / step) : 0;
    for (let c = 0; c < 3; c++) out[3 * k + c] = l[3 * i - 3 + c] + f * (l[3 * i + c] - l[3 * i - 3 + c]);
  }
  return out;
}

/** Pieces that go on where another ends, joined: the nearest two ends first. */
function joined(lines, gap) {
  const list = [...lines];
  for (;;) {
    let best = null;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) for (const [p, q] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
      const a = list[i], b = list[j], u = p ? a.length / 3 - 1 : 0, v = q ? b.length / 3 - 1 : 0, d = between(a, u, b, v);
      if (d < gap && (!best || d < best.d)) {
        // (only where the one goes on as the other came: two lines that part at a point stay two)
        const m = a.length / 3, n = b.length / 3, s = (l, e, k, c) => l[3 * (e ? k - 1 : 0) + c] - l[3 * (e ? Math.max(0, k - 4) : Math.min(k - 1, 3)) + c], w = [0, 1, 2].map((c) => [s(a, p, m, c), -s(b, q, n, c)]);
        const cos = w.reduce((x, [g, h]) => x + g * h, 0) / Math.max(1e-12, Math.hypot(...w.map(([g]) => g)) * Math.hypot(...w.map(([, h]) => h)));
        if (cos > 0.4) best = { d, i, j, p, q };
      }
    }
    if (!best) return list;
    const { i, j, p, q } = best, a = p ? list[i] : turned(list[i]), b = q ? turned(list[j]) : list[j], both = new Float32Array(a.length + b.length);
    both.set(a); both.set(b, a.length);
    list.splice(j, 1); list[i] = both;
  }
}

/** How far apart two lines are, point by point, in the way of the two that they can be laid that brings them nearer. -> [distance, the second as it lies then] */
function apart(a, b) {
  const back = turned(b);
  let there = 0, back2 = 0;
  for (let k = 0; k < POINTS; k++) { there += between(a, k, b, k); back2 += between(a, k, back, k); }
  return there <= back2 ? [there / POINTS, b] : [back2 / POINTS, back];
}

export function* crossingOf(mesh, seams, rest, moments = MOMENTS) {
  const own = (seams || []).filter((s) => s.points.length > 1);
  if (!own.length) return null;
  const { pos, tri } = mesh.at(1), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i++) { low[i % 3] = Math.min(low[i % 3], pos[i]); high[i % 3] = Math.max(high[i % 3], pos[i]); }
  const size = Math.max(...high.map((h, k) => h - low[k])), finder = createSelfCross(tri, pos.length / 3), here = new Float32Array(pos.length), ways = [], lost = Math.ceil(moments / MOMENTS);
  // (on the figure the two sheets only touch along the line, and it is told by whoever drew it: gl3-figure.js)
  let now = own.map((s) => { const way = { from: 0, missed: 0, at: [evenly(Float32Array.from(s.points.flat()))] }; ways.push(way); return way; });
  for (let k = 1, none = 0; k <= moments * (1 - LAST) && none < 4; k++) {
    yield* rest();
    // (its places in an array of its own: the page may draw the sheet between two steps)
    here.set(mesh.at(1 - k / moments).pos);
    const found = joined(yield* finder.steps(here, rest), GAP * size).filter((l) => longOf(l) > SHORT * size).map(evenly), pairs = [];
    none = found.length ? 0 : none + 1;
    now.forEach((way, i) => found.forEach((l, j) => { const [d, laid] = apart(way.at[way.at.length - 1], l); if (d < NEAR * size) pairs.push({ i, j, d, laid }); }));
    const next = [], taken = new Set(), kept = new Set();
    for (const { i, j, laid } of pairs.sort((a, b) => a.d - b.d)) if (!kept.has(i) && !taken.has(j)) {
      const way = now[i];
      // (one that a facet hid for a moment, or two of the shorter ones, is where it would have been. On the figure itself the two sheets only touch, and just after it hardly pass through each other)
      const was = way.at[way.at.length - 1];
      for (let q = 1; q <= way.missed; q++) way.at.push(was.map((v, c) => (v * (way.missed + 1 - q) + laid[c] * q) / (way.missed + 1)));
      way.at.push(laid); way.missed = 0;
      kept.add(i); taken.add(j); next.push(way);
    }
    now.forEach((way, i) => { if (!kept.has(i) && way.missed < lost) { way.missed++; next.push(way); } });
    found.forEach((l, j) => { if (!taken.has(j)) { const way = { from: k, missed: 0, at: [l] }; ways.push(way); next.push(way); } });
    now = next.filter((way) => way.from + way.at.length + lost > k);
  }
  // (what was there for one or two moments alone is the mesh's, and not the surface's: but for the figure's own lines)
  const held = ways.filter((way) => !way.from || way.at.length > 2);
  // each point goes evenly from moment to moment: what the facets make it tremble by is taken out
  for (const way of held) way.at = way.at.map((l, k, all) => (k && k < all.length - 1 ? l.map((v, c) => (all[k - 1][c] + 2 * v + all[k + 1][c]) / 4) : l));
  yield* rest();
  // (a line that ends where others begin is there until they are, and so are they: for half a moment both are)
  const until = (way) => way.from + way.at.length - 1, much = (way, x) => Math.max(0, Math.min(1, 2 * (x - way.from + 1), 2 * (until(way) + 1 - x)));
  let most = 0;
  for (let k = 0; k <= 4 * moments; k++) most = Math.max(most, held.filter((way) => much(way, k / 4) > 0).length);
  const lines = Array.from({ length: most }, () => ({ points: Array.from({ length: POINTS }, () => [0, 0, 0]), closed: false, much: 0 }));
  /** The ways that are there at t, each with how much of it is and where. */
  const there = (t) => { const x = (1 - t) * moments; return held.map((way) => ({ way, x, much: much(way, x) })).filter((w) => w.much > 0); };
  function lay(t) {
    const all = there(t);
    lines.forEach((line, i) => {
      line.much = all[i]?.much ?? 0;
      if (!line.much) return;
      const { way, x } = all[i], k = Math.max(0, Math.min(way.at.length - 1, x - way.from)), a = way.at[Math.floor(k)], b = way.at[Math.min(way.at.length - 1, Math.floor(k) + 1)], f = k - Math.floor(k);
      line.points.forEach((p, n) => { for (let c = 0; c < 3; c++) p[c] = a[3 * n + c] + f * (b[3 * n + c] - a[3 * n + c]); });
    });
    return lines;
  }
  function told(t) {
    const now = lay(t).filter((l) => l.much > 0), long = now.map(({ points: p }) => p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1], q[2] - p[i - 1][2]) : 0), 0) / size);
    return { lines: now.length, length: long.reduce((s, l) => s + l, 0), alpha: now.length ? Math.min(...now.map((l) => l.much)) : 0, at: now.flatMap(({ points: p }) => [p[0], p[(p.length - 1) >> 1], p[p.length - 1]].map((q) => [...q])) };
  }
  return { lines, lay, told, ways: held };
}
