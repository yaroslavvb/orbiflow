// cut-band-edge.js — the page's own meter of jagged cut bands, on the shape that is cut (body-figure.js, body-pillow.js).
//
// His note of Mon 14 Dec 2026, 13:15 (n-1214-131537), was of the highlighted bands of a cut whose inside edges were jagged, and since then the page counts such bands (cut-band-jagged.js). That meter
// looks where the neck of a bare figure comes through its ball. The shape that is cut since Thu 24 Dec 2026 has no such place: its bands are cuffs in one mesh, and the meter was silent there, whatever
// the bands looked like. By his principle 10 a fault that he saw is one the page has to count. So the shape hands out the inside edge of each chosen cuff, and it is measured here, in the same words.
//
// The edge is a closed line of the mesh round the cut. It is held against the smooth line that runs along it: in space, where a ring is as round at the outline of the figure as in front, and once
// for each state of the mesh. A place that lies off that line is told in the picture, as far as it lies across the edge there. Asked of a settled frame alone, as the other is.
//
// Pure: no DOM, no WebGL.
//
//   edgesOf(cut)                          -> for each side of the cuts the inside edge of its cuff: [[the numbers of its points in turn], …], each line closed
//   alongEdge(line, pos, norm, wide)      -> { n, at, even, norm }: places all along such a line, those of the smooth line beside them, and the normals; three numbers each
//   edgeStats(bands, look)                -> { checked, jagged, handleEnds, jaggedEnds, maxPx } as cutBandStats has them, or null where none is in sight
//        bands  [{ port, edges: [alongEdge(…), …] }], port: the cuff is an end of a handle; look { eye, project, width, height, dpr, hidden(points) -> [is it behind the figure?, …] }

/** The smooth line is a parabola through the places so many widths of a cuff to either side of each: longer than any tooth, and shorter than the bends that a line of the pattern has on the shape. */
const BESIDE = 1.5;
/** A place whose normal is nearer than this to square to the eye's way lies at the outline of the figure, where an edge is seen from its end. (cut-band-jagged.js leaves out the same) */
const GRAZING = 0.15;
/**
 * A tooth reaches so far across the edge at least, in pixels of the screen, and a band with so many of them on one side of the line is jagged. (A single corner lies off to one side, and the line beside it to
 * the other, twice.) Of a band that is wider in the picture than WIDE to either side of its middle more is asked, by as much: the corners that every line of a mesh has grow with it. That is how the
 * bands are judged in the picture itself, tools/check/sphere3d/highlighted-cut-bands-have-smooth-inside-edges.mjs. So many places in sight are the least that say anything of a band.
 */
const TOOTH = 0.9, TEETH = 3, WIDE = 500, LEAST = 12, SIXTH = 6;

const lines = new WeakMap();
export function edgesOf(cut) {
  if (lines.has(cut)) return lines.get(cut);
  const { tri, node, sides, n } = cut, key = (a, b) => (a < b ? a * n + b : b * n + a), all = new Map();
  // an edge of a cuff's triangles that no other triangle of a cuff has: the rim of the cut, or the inside edge
  sides.forEach(({ from, count }) => {
    for (let k = 3 * from; k < 3 * (from + count); k++) { const a = tri[k], b = tri[k % 3 === 2 ? k - 2 : k + 1], w = key(node[a], node[b]), had = all.get(w); if (had) had.many++; else all.set(w, { a, b, many: 1 }); }
  });
  const found = sides.map(({ rim, lips, from, count }) => {
    const on = new Set([...rim, ...(lips ?? [])].map((i) => node[i])), next = new Map(), out = [];
    for (let k = 3 * from; k < 3 * (from + count); k++) { const a = tri[k], b = tri[k % 3 === 2 ? k - 2 : k + 1]; if (all.get(key(node[a], node[b])).many === 1 && !(on.has(node[a]) && on.has(node[b]))) next.set(node[a], { a, to: node[b] }); }
    while (next.size) {
      const line = [], first = next.keys().next().value;
      for (let v = first; next.has(v);) { const { a, to } = next.get(v); next.delete(v); line.push(a); v = to; }
      if (line.length > 8) out.push(line);
    }
    return out;
  });
  lines.set(cut, found);
  return found;
}

export function alongEdge(line, pos, norm, wide) {
  // (its points, and the middles between them: where a line has too few points its corners stand out, and the straight ways between them stand in)
  const m = line.length, n = 2 * m, at = new Float64Array(3 * n), up = new Float64Array(3 * n), even = new Float64Array(3 * n), far = new Float64Array(n + 1);
  for (let k = 0; k < m; k++) for (let q = 0, a = 3 * line[k], b = 3 * line[(k + 1) % m]; q < 3; q++) { at[6 * k + q] = pos[a + q]; at[6 * k + 3 + q] = (pos[a + q] + pos[b + q]) / 2; up[6 * k + q] = norm[a + q]; up[6 * k + 3 + q] = (norm[a + q] + norm[b + q]) / 2; }
  for (let k = 0; k < n; k++) { const a = 3 * k, b = 3 * ((k + 1) % n); far[k + 1] = far[k] + Math.hypot(at[b] - at[a], at[b + 1] - at[a + 1], at[b + 2] - at[a + 2]); }
  const all = far[n], reach = Math.min(BESIDE * wide, all / 4), M = new Float64Array(6), V = new Float64Array(9);
  for (let k = 0; k < n; k++) {
    M.fill(0); V.fill(0);
    // (each place stands for the way half to the next on either side of it: where many lie close they count for no more)
    for (const way of [1, -1]) for (let q = way > 0 ? 0 : 1; q < n / 2; q++) {
      const j = (k + way * q + n) % n, t = way * (((far[j] - far[k]) * way + all) % all) / reach;
      if (Math.abs(t) > 1) break;
      const w = far[j + 1] - far[j] + (j ? far[j] - far[j - 1] : all - far[n - 1]), t2 = t * t;
      M[0] += w; M[1] += w * t; M[2] += w * t2; M[3] += w * t2 * t; M[4] += w * t2 * t2;
      for (let c = 0; c < 3; c++) { const x = w * at[3 * j + c]; V[c] += x; V[3 + c] += x * t; V[6 + c] += x * t2; }
    }
    // the parabola at the place itself: the first row of what undoes the three by three
    const [a, b, c, d, e] = M, p = c * e - d * d, q = c * d - b * e, r = b * d - c * c, D = a * p + b * q + c * r;
    for (let i = 0; i < 3; i++) even[3 * k + i] = Math.abs(D) > 1e-9 * a * c * e ? (p * V[i] + q * V[3 + i] + r * V[6 + i]) / D : at[3 * k + i];
  }
  return { n, at, even, norm: up };
}

/** Each place of an edge that lies off the smooth line by a tooth's height and more is one with those beside it on the same side. How many there are on that side of the line that has most of them, and how far the farthest reaches, px of the screen. */
function measure({ n, at, even, norm }, { eye, project, width, height, dpr, hidden }) {
  // what is in sight: turned to the eye, in the picture, and with nothing before it. (That is asked of every SIXTH place, and holds for those between two that are seen)
  const p = Array.from({ length: n }, (_, k) => [at[3 * k], at[3 * k + 1], at[3 * k + 2]]), to = p.map((x) => project(x)), seen = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    const way = [0, 1, 2].map((q) => eye[q] - p[k][q]), l = Math.hypot(...way) * Math.hypot(norm[3 * k], norm[3 * k + 1], norm[3 * k + 2]), q = to[k];
    seen[k] = +(!!q && q.x > 0 && q.y > 0 && q.x < width && q.y < height && way[0] * norm[3 * k] + way[1] * norm[3 * k + 1] + way[2] * norm[3 * k + 2] > GRAZING * l);
  }
  const asked = p.map((_, k) => k).filter((k) => k % SIXTH === 0 && seen[k]), behind = hidden(asked.map((k) => p[k]));
  asked.forEach((k, i) => { if (behind[i]) for (let q = 1 - SIXTH; q < SIXTH; q++) seen[(k + q + n) % n] = 0; });
  // how far each lies across the way of the edge there, and how large the band is in the picture
  const off = new Float64Array(n);
  let some = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let k = 0; k < n; k++) {
    if (!seen[k]) continue;
    const i = 3 * k, a = project([even[i], even[i + 1], even[i + 2]]), b = to[(k + n - 1) % n], c = to[(k + 1) % n], q = to[k];
    if (!a || !b || !c) { seen[k] = 0; continue; }
    const ux = c.x - b.x, uy = c.y - b.y, l = Math.hypot(ux, uy);
    off[k] = l > 1e-9 ? (dpr * ((q.x - a.x) * uy - (q.y - a.y) * ux)) / l : 0;
    some++; x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
  }
  if (some < LEAST) return null;
  const tooth = TOOTH * Math.max(1, (dpr * Math.hypot(x1 - x0, y1 - y0)) / 2 / WIDE), teeth = [0, 0];
  let peak = 0, side = -1;
  for (let k = 0; k < n; k++) {
    const now = seen[k] && Math.abs(off[k]) >= tooth ? +(off[k] > 0) : -1;
    if (now >= 0 && now !== side) teeth[now]++;
    side = now;
    if (seen[k]) peak = Math.max(peak, Math.abs(off[k]) / dpr);
  }
  return { teeth: Math.max(...teeth), peak };
}

export function edgeStats(bands, look) {
  const all = { checked: 0, jagged: 0, handleEnds: 0, jaggedEnds: 0, maxPx: 0 };
  for (const { port, edges } of bands) {
    const its = edges.map((e) => measure(e, look)).filter(Boolean);
    if (!its.length) continue;
    const jagged = its.some(({ teeth }) => teeth >= TEETH);
    all.checked++; all.jagged += +jagged; all.handleEnds += +port; all.jaggedEnds += +(port && jagged);
    all.maxPx = Math.max(all.maxPx, ...its.map(({ peak }) => peak));
  }
  return all.checked ? { ...all, maxPx: Math.round(100 * all.maxPx) / 100 } : null;
}
