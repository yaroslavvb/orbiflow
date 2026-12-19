// Audit what Unfold handed to setLines. Projection alone does not tell
// whether a solid sheet or another copy occluded any of these strokes.
import { apply, toDisc } from './vendor/folding/hyperbolic/h2.js';
import { OUTLINE_MAX } from './vendor/folding/hyperbolic/tiling.js';

// Was the plan's list of edges cut by its budget? A tiling says so itself (`capped`); one made before it did is taken by its count.
const cut = T => (typeof T.capped === 'boolean' ? T.capped : T.outlines.length >= OUTLINE_MAX);

const COPY_EDGES = 192, SITES = 16, LONG_ARC = 0.09;
const distance = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);

// Choose a point ON the arc, not the midpoint of the chord between
// its ends. Require six CSS pixels on each side of it and room for the
// contrast taps. The renderer returns [0, 0, false] behind the camera.
function siteOf(p, project, w, h) {
  const n = p?.length / 3;
  if (!Number.isInteger(n) || n < 2) return null;
  const at = i => project([p[3 * i], p[3 * i + 1], p[3 * i + 2]]);
  const l = at((n - 1) >> 1), r = n % 2 ? l : at(n >> 1);
  if (!l?.[2] || !r?.[2]) return null;
  const x = (l[0] + r[0]) / 2, y = (l[1] + r[1]) / 2;
  if (!(x >= 6 && y >= 6 && x <= w - 6 && y <= h - 6)) return null;
  const a = n === 2 ? l : at(0), b = n === 2 ? r : at(n - 1);
  const substantial = q => q && (q[2] || q[0] || q[1]) && Math.hypot(q[0] - x, q[1] - y) >= 6;
  if (!substantial(a) || !substantial(b)) return null;
  const u = n % 2 ? at((n >> 1) - 1) : l, v = n % 2 ? at((n >> 1) + 1) : r;
  const span = distance(u, v);
  if (!(span > 1e-6)) return null;
  return { x, y, nx: (u[1] - v[1]) / span, ny: (v[0] - u[0]) / span };
}

function luminance(c) {
  const lin = t => t <= 0.04045 ? t / 12.92 : ((t + 0.055) / 1.055) ** 2.4;
  return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
}

// The old gray copy line disappeared against the darker printed tone.
// Apply the luminance check only to thin ordinary copy lines. A colored
// zipper or mirror can be distinct by hue alone.
function faint(line, paper, copy) {
  if ((line.alpha ?? 1) < 0.15 || (line.width ?? 3) < 0.35) return true;
  const c = line.color;
  if (!c) return false;
  for (const bg of paper) {
    if (Math.max(Math.abs(c[0] - bg[0]), Math.abs(c[1] - bg[1]), Math.abs(c[2] - bg[2])) < 0.025) return true;
    if (copy) {
      const a = luminance(c) + 0.05, b = luminance(bg) + 0.05;
      if (Math.max(a, b) < 1.8 * Math.min(a, b)) return true;
    }
  }
  return false;
}

// An outline left out by the tile planner will never appear in the
// submitted array OR the outline array. Check a bounded prefix of the
// plan independently for long, landed hyperbolic arcs. The chord is a
// lower bound on arc length. Ignore deliberate level-of-detail cuts.
function omittedArcs(T, visit) {
  const rim = T.levels?.at(-1)?.mesh?.boundary, copies = T.plan?.copies;
  if (!rim?.length || !copies || !T.state || cut(T)) return;
  const kept = new Uint8Array(COPY_EDGES);
  for (const L of T.outlines) {
    const i = (L.copy - 1) * rim.length + L.edge;
    if (i < COPY_EDGES) kept[i] = 1;
  }
  const absent = [];
  for (let i = 0; i < COPY_EDGES; i++) {
    const k = 1 + Math.floor(i / rim.length);
    if (k >= copies.length) break;
    if (kept[i] || T.state[k] !== 2) continue;
    const { X } = rim[i % rim.length], g = copies[k].g;
    if (!g || !(X?.length >= 6)) continue;
    const disc = j => toDisc(apply(g, [X[j], X[j + 1], X[j + 2]]));
    const a = disc(0), b = disc(X.length - 3);
    if (!(distance(a, b) > LONG_ARC)) continue;
    // A missing mate is harmless when the same geodesic is covered.
    const same = p => {
      const end = p.length - 3;
      const near = (i, q) => Math.abs(p[i] - q[0]) < 0.002 && Math.abs(p[i + 1] - q[1]) < 0.002;
      return (near(0, a) && near(end, b)) || (near(0, b) && near(end, a));
    };
    if (absent.some(same) || T.outlines.some(L => L.shown && !L.moving && same(L.out))) continue;
    const points = X.length === 6 ? [...a, 0, ...b, 0] : [...a, 0, ...disc(3 * Math.floor(X.length / 6)), 0, ...b, 0];
    absent.push(points);
    visit(points);
  }
}

export function checkOutlines({ scene, tiling, lines, project, width, height, phase, look }) {
  if (!scene?.edges || !Array.isArray(lines) || typeof project !== 'function' ||
      !(width > 0 && height > 0) || ![1, 2, 3].includes(phase) || (phase === 3 && !tiling?.outlines)) return null;
  const byPoints = new Map(), sites = [], paper = [look?.outside?.[1], look?.inside?.[1]].filter(Boolean);
  for (const line of lines) if (line?.points) byPoints.set(line.points, line);
  let expected = 0, missing = 0, pale = 0;
  function visit(points, copy = false) {
    const site = siteOf(points, project, width, height);
    if (!site) return;
    expected++;
    const line = byPoints.get(points);
    if (!line) { missing++; return; }
    if (faint(line, paper, copy)) pale++;
    if (sites.length < SITES && sites.every(s => Math.hypot(site.x - s.x, site.y - s.y) >= 8)) sites.push(site);
  }
  if (phase === 3) {
    const outlines = tiling.outlines;
    // Hyperbolic outlines put first-layer copies and large edges
    // first. Include a spread across the remaining layers too.
    const first = COPY_EDGES / 2, stride = Math.max(1, (outlines.length - first) / first);
    for (let i = 0; i < outlines.length; i += i < first ? 1 : stride) {
      const L = outlines[Math.floor(i)];
      if (!L.shown || L.under) continue;
      if ((L.alpha ?? 1) < 0.5) {
        // Ignore intentional fades near the rim or cap. A long landed
        // arc on an uncapped disc should never fade with copy center.
        const p = L.out, j = p?.length - 3;
        if (!tiling.levels || L.moving || cut(tiling) || !(j > 0) ||
            Math.hypot(p[0] - p[j], p[1] - p[j + 1]) <= LONG_ARC) continue;
      }
      visit(L.out, !L.moving && !L.mirror && L.kind !== 'mirror');
    }
    omittedArcs(tiling, visit);
  }
  for (const e of scene.edges) if (!e.open || e.mirror || e.waist) visit(e.out);
  return expected ? { expected, missing, faint: pale, sites } : null;
}
