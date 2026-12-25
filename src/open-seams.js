// open-seams.js — the sides of an open tile, and of the copies beside it, as they stand in the picture: for the telemetry's meter of the seams (unfold-seam-meter.js). Pure: no DOM, no GL.
//
// His note of Tue 15 Dec 2026, 09:55, on ∞∞∞ in the Jets: "some of the seams are not visible, so I think maybe I need to improve my rendering so that the seams are always visible when
// unfolding". The meter asked that of a sheet of paper, by the lines that its renderer was handed (unfold-outline-check.js). Since Thu 24 Dec 2026 it is the page's own figure that opens, and the
// card draws its edges (open-edges.js): no list of lines is there to be read, and until this file was made the telemetry had no word of any seam.
//
//   seamsSeen({ shape, tile, camera, lined, width, height }, spot)  -> { expected, missing, faint, sites }, as checkOutlines has them, or null where no side can be looked at
//        shape, tile, camera   what was drawn: the open shape (open-unfold.js), the share of the pattern made, and the picture's eye
//        lined                 were the edges drawn with it?
//        spot(p)               css px of a place of the flat picture (gl3-printed.js)
//        sites                 up to 16 places on a side each, with the way across it, { x, y, nx, ny }: what is there is read from the picture (unfold-probe.js)

import { I3, apply } from './three-planes.js';

const SITES = 16;
/** Where along a side it is looked at: not in its middle, where a cone's two sides may meet, nor by its ends. And a place has so much of the line on either side of it, and so much of the box, css px. */
const AT = [0.3, 0.7], ROOM = 6;

const runsFor = new WeakMap();
/** The sides, each a run of the numbers of its points in turn. */
function runsOf(flat) {
  let runs = runsFor.get(flat);
  if (!runs) {
    runs = [];
    // (what lies past a funnel's waist is no side: it goes with the bells, open-beyond.js)
    flat.kind.forEach((kind, i) => { if (flat.past?.[i]) return; const a = flat.ends[2 * i], b = flat.ends[2 * i + 1], last = runs.at(-1); if (last?.kind === kind && last.points.at(-1) === a) last.points.push(b); else runs.push({ kind, points: [a, b] }); });
    runsFor.set(flat, runs);
  }
  return runs;
}

export function seamsSeen({ shape, tile, camera, lined, width, height }, spot) {
  const { kappa, edges, copies, pole = 1 } = shape, uv = edges?.uv ?? shape.uv, runs = edges ? runsOf(edges.flat) : [], sites = [];
  /** A place of the tile that stands by M: css px, or null where it is on the far side of the globe. */
  const seen = (M, x, y) => {
    const r = x * x + y * y;
    if (!kappa) { const q = apply(M, [x, y, 1]); return spot([q[0], q[1]]); }
    const q = apply(camera, apply(M, kappa > 0 ? [2 * x, 2 * y, 1 + r] : [(2 * x) / (1 + r), (2 * y) / (1 + r), (1 - r) / (1 + r)])), w = kappa > 0 ? q[2] + pole * (1 - r) : 1;
    return kappa < 0 && !(q[2] > 0.15) ? null : spot([q[0] / w, q[1] / w]);
  };
  const along = ({ points }, s) => { const n = points.length - 1, i = Math.min(n - 1, Math.floor(s * n)), f = s * n - i, a = 2 * points[i], b = 2 * points[i + 1]; return [uv[a] + f * (uv[b] - uv[a]), uv[a + 1] + f * (uv[b + 1] - uv[a + 1])]; };
  let expected = 0;
  function look(M) {
    for (const run of runs) for (const s of AT) {
      const p = seen(M, ...along(run, s)), a = p && seen(M, ...along(run, s - 0.02)), b = a && seen(M, ...along(run, s + 0.02)), from = b && seen(M, ...along(run, s - 0.15)), to = from && seen(M, ...along(run, s + 0.15));
      if (!to || !(p.x >= ROOM && p.y >= ROOM && p.x <= width - ROOM && p.y <= height - ROOM) || Math.min(Math.hypot(from.x - p.x, from.y - p.y), Math.hypot(to.x - p.x, to.y - p.y)) < ROOM) continue;
      const long = Math.hypot(b.x - a.x, b.y - a.y);
      if (!(long > 1e-6)) continue;
      expected++;
      if (lined && sites.length < SITES && sites.every((q) => Math.hypot(q.x - p.x, q.y - p.y) >= 8)) sites.push({ x: p.x, y: p.y, nx: (a.y - b.y) / long, ny: (b.x - a.x) / long });
    }
  }
  look(I3);
  for (let i = 1, rest = tile > 0 ? Math.min(copies.count, copies.landed?.(Math.min(1, tile)) ?? copies.count) : 0; i < rest && expected < 60; i++) if (copies.depth(i) === 1) look(copies.at(i, 1));
  return expected ? { expected, missing: lined ? 0 : expected, faint: 0, sites } : null;
}
