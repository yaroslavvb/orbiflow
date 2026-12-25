// self-cross.js — where a sheet passes through itself: the lines along which two parts of one mesh cross, found on
// the sheet as it is drawn. For the red line of his note of Mon 14 Dec 2026, 10:14 ("when I have unfolding where the
// surface self-intersects ... mark it with a red line so I can see a red line indicating where the
// self-intersection is happening").
//
// The line is found, not given by a formula: two triangles that lie near each other in space and share no corner
// are asked whether one goes through the other, and the pieces of line they answer with are joined end to end. So it
// holds for any sheet at any moment of any motion, and a sheet that never crosses itself answers with nothing.
//
// What it does not see, and is not meant to:
//   - a sheet that only TOUCHES itself: two parts that meet along their rims and stop there (a seam sewn shut, the
//     two banks of a cut, the pinched seam of a cross-cap at rest), and layers that lie on each other. Whoever draws
//     a shape whose double line is such a seam gives that line itself;
//   - a crossing smaller than a couple of triangles. At a pinch point, where a double line ends, the triangles fold
//     over one another and cross in specks that are the mesh's and not the surface's; they cannot be told from a
//     crossing that has just begun, so neither is shown until it is CROSS_MIN_SPAN triangles long.
//
// What is handed back is the line and not the facets' zigzag. The pieces run from triangle to triangle, so a joined
// run turns a little at every one, and at a pinch point its last pieces can turn right aside along a facet (on ×'s
// closed sheet a tail 0.06 long across the oval). So an open run loses such a tail (a short end that turns aside by
// more than CROSS_HOOK from the line beyond it), is laid out again in even steps of half a triangle, and is smoothed
// CROSS_SMOOTH times with its two ends held. On ×'s sheet of 48 rows the line then keeps within 0.6% of the sheet's
// size of the crossing read off a sheet sixteen times as fine, stops up to 1.6% short of an end and never passes one.
//
//   const X = createSelfCross(tri, n)     once for a mesh: its triangles (corner indices, three a triangle) and how
//                                         many points it has; they do not change as the sheet moves
//   X.at(pos) -> [Float32Array(3k), ...]  the lines for these positions (x, y, z a point), each a run of k points;
//                                         fresh arrays, the caller's to keep
//   X.steps(pos, rest)                    the same in steps (in-steps.js), for a sheet that is asked beside the pictures: `pos` stays as it is until the last of them
//   X.stats                               of the last call: tris, cells, asked (pairs of triangles looked at), pieces
//                                         (of line), specks (lines left out as too small), hooks (points left off
//                                         lines' ends), lines, length
//   warmSelfCross()                       the finder run on a small sheet that does cross, for whoever is about to
//                                         need a line (the end of this file)
//
// Cost. The triangles are sorted into a grid of cells about two of their sides wide. In a cell the sheet is nearly
// always one patch: its triangles hang together corner to corner and face one way, and such a patch cannot cross
// itself, so nothing is asked. Only where a cell holds two patches, or one that turns back on itself, are its
// triangles asked two by two.

/** A sheet's parts cross where they meet at more than this angle (its sine): layers that lie on each other do not. */
const CROSS_MIN_SINE = 0.012;
/** A point within this share of the sheet's size of a plane lies on it; a piece of line shorter than that is none. */
const CROSS_EPS = 2e-6;
/** A line is shown once it reaches across this many of the triangles it was found in (their longest sides). */
const CROSS_MIN_SPAN = 2;
/** The cosine of the turn past which a short tail at a line's end is no part of the line (a third of a right angle short of straight back: 60 degrees). */
const CROSS_HOOK = 0.5;
/** How many times a found line is smoothed (join: even). */
const CROSS_SMOOTH = 3;
/** A patch faces one way while its triangles' normals keep within this cosine of the first one's. */
const ONE_WAY = 0.5;
/** A cell is this many times as wide as a triangle's box, on average. */
const CELL_WIDE = 2;
const MAX_CELLS = 1 << 18;

/**
 * The finder for one mesh. tri: its triangles' corners; n: its number of points (default: the largest corner + 1).
 * opts.trace(a, b, sine): called for every piece found, with its two triangles and the sine of the angle they meet at.
 * opts.minSine: CROSS_MIN_SINE for this finder (a larger one only shortens the line: tried on ×, 0.08 to 0.25).
 */
export function createSelfCross(tri, n = 0, opts = {}) {
  const m = (tri.length / 3) | 0, trace = typeof opts.trace === 'function' ? opts.trace : null, cellWide = opts.cellWide > 0 ? +opts.cellWide : CELL_WIDE;
  const minSine = opts.minSine > 0 ? +opts.minSine : CROSS_MIN_SINE;
  if (!n) for (let i = 0; i < 3 * m; i++) if (tri[i] >= n) n = tri[i] + 1;
  const lo = new Float32Array(3 * m), hi = new Float32Array(3 * m), c0 = new Int32Array(3 * m);   // boxes, and the cell each begins in
  const nrm = new Float32Array(3 * m);                // every triangle's unit normal (0 0 0: it has no area)
  const seen = new Int32Array(n).fill(-1), owner = new Int32Array(n);   // the cell a point was last met in, and by which of its triangles
  let head = new Int32Array(0), next = new Int32Array(0), whose = new Int32Array(0);
  const here = new Int32Array(m), root = new Int32Array(m), first = new Int32Array(m), bent = new Uint8Array(m);   // a cell's triangles, and each one's patch
  // the pieces found: their two ends (six numbers), and the longest side of the smaller of their two triangles
  let seg = new Float64Array(6 * 256), span = new Float64Array(256), segs = 0;
  const stats = { tris: m, cells: 0, asked: 0, pieces: 0, specks: 0, hooks: 0, lines: 0, length: 0 };
  const dA = new Float64Array(3), dB = new Float64Array(3), sA = new Int8Array(3), sB = new Int8Array(3);
  const chord = new Float64Array(12), chordS = new Float64Array(4), PA = new Float64Array(9), PB = new Float64Array(9);
  const side2 = (P) => Math.max((P[3] - P[0]) ** 2 + (P[4] - P[1]) ** 2 + (P[5] - P[2]) ** 2, (P[6] - P[0]) ** 2 + (P[7] - P[1]) ** 2 + (P[8] - P[2]) ** 2, (P[6] - P[3]) ** 2 + (P[7] - P[4]) ** 2 + (P[8] - P[5]) ** 2);

  /**
   * Where a triangle (corners P[0..8], their signed distances d from the other's plane, signs s) crosses that plane:
   * its two ends into chord[3 q..], q = at, at + 1. A corner on the plane is an end only where the other two lie on
   * the plane's two sides. false: it only touches.
   */
  function chordOf(P, d, s, at) {
    let q = at;
    for (let i = 0; i < 3 && q < at + 2; i++) {
      const j = (i + 1) % 3;
      if (s[i] === 0) {
        if (s[j] * s[(i + 2) % 3] < 0) { chord[3 * q] = P[3 * i]; chord[3 * q + 1] = P[3 * i + 1]; chord[3 * q + 2] = P[3 * i + 2]; q++; }
      } else if (s[i] * s[j] < 0) {
        const k = d[i] / (d[i] - d[j]);
        chord[3 * q] = P[3 * i] + k * (P[3 * j] - P[3 * i]);
        chord[3 * q + 1] = P[3 * i + 1] + k * (P[3 * j + 1] - P[3 * i + 1]);
        chord[3 * q + 2] = P[3 * i + 2] + k * (P[3 * j + 2] - P[3 * i + 2]);
        q++;
      }
    }
    return q === at + 2;
  }

  /** Do triangles a and b go through each other? If so their piece of line is written down. tol: CROSS_EPS of the size. */
  function ask(pos, a, b, tol) {
    stats.asked++;
    for (let i = 0; i < 3; i++) {
      const u = 3 * tri[3 * a + i], v = 3 * tri[3 * b + i];
      PA[3 * i] = pos[u]; PA[3 * i + 1] = pos[u + 1]; PA[3 * i + 2] = pos[u + 2];
      PB[3 * i] = pos[v]; PB[3 * i + 1] = pos[v + 1]; PB[3 * i + 2] = pos[v + 2];
    }
    // b's plane, and a's corners about it
    const bx = nrm[3 * b], by = nrm[3 * b + 1], bz = nrm[3 * b + 2], ax = nrm[3 * a], ay = nrm[3 * a + 1], az = nrm[3 * a + 2];
    let over = 0, under = 0;
    for (let i = 0; i < 3; i++) {
      const d = (PA[3 * i] - PB[0]) * bx + (PA[3 * i + 1] - PB[1]) * by + (PA[3 * i + 2] - PB[2]) * bz;
      dA[i] = d; sA[i] = d > tol ? 1 : d < -tol ? -1 : 0;
      if (sA[i] > 0) over++; else if (sA[i] < 0) under++;
    }
    if (!over || !under) return;
    // a's plane, and b's corners about it
    over = 0; under = 0;
    for (let i = 0; i < 3; i++) {
      const d = (PB[3 * i] - PA[0]) * ax + (PB[3 * i + 1] - PA[1]) * ay + (PB[3 * i + 2] - PA[2]) * az;
      dB[i] = d; sB[i] = d > tol ? 1 : d < -tol ? -1 : 0;
      if (sB[i] > 0) over++; else if (sB[i] < 0) under++;
    }
    if (!over || !under) return;
    // the line the two planes share, and how steeply they meet along it
    const lx = ay * bz - az * by, ly = az * bx - ax * bz, lz = ax * by - ay * bx, sine = Math.sqrt(lx * lx + ly * ly + lz * lz);
    if (!(sine > minSine)) return;
    if (!chordOf(PA, dA, sA, 0) || !chordOf(PB, dB, sB, 2)) return;
    for (let q = 0; q < 4; q++) chordS[q] = (chord[3 * q] * lx + chord[3 * q + 1] * ly + chord[3 * q + 2] * lz) / sine;
    // each triangle's part of that line; the piece is what the two parts share
    const a0 = chordS[0] <= chordS[1] ? 0 : 1, a1 = 1 - a0, b0 = chordS[2] <= chordS[3] ? 2 : 3, b1 = 5 - b0;
    const from = chordS[a0] >= chordS[b0] ? a0 : b0, to = chordS[a1] <= chordS[b1] ? a1 : b1;
    if (!(chordS[to] - chordS[from] > tol)) return;
    if (segs >= span.length) {
      const s2 = new Float64Array(seg.length * 2), w2 = new Float64Array(span.length * 2);
      s2.set(seg); w2.set(span); seg = s2; span = w2;
    }
    seg.set(chord.subarray(3 * from, 3 * from + 3), 6 * segs); seg.set(chord.subarray(3 * to, 3 * to + 3), 6 * segs + 3);
    span[segs] = Math.sqrt(Math.min(side2(PA), side2(PB)));
    if (trace) trace(a, b, sine);
    segs++;
  }

  /**
   * The pieces joined end to end where two ends lie on one point (within `near`), into runs of points; a run that
   * does not reach across CROSS_MIN_SPAN of its triangles is left out.
   */
  function join(near) {
    const E = 2 * segs, order = new Int32Array(E), mate = new Int32Array(E).fill(-1), crowd = new Uint8Array(E);
    // along the axis the ends are spread widest on, an end's neighbours are the next few in order
    let axis = 0;
    {
      const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
      for (let e = 0; e < E; e++) for (let k = 0; k < 3; k++) { const v = seg[3 * e + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
      if (mx[1] - mn[1] > mx[axis] - mn[axis]) axis = 1;
      if (mx[2] - mn[2] > mx[axis] - mn[axis]) axis = 2;
    }
    for (let e = 0; e < E; e++) order[e] = e;
    order.sort((p, q) => seg[3 * p + axis] - seg[3 * q + axis]);
    for (let i = 0; i < E; i++) {
      const e = order[i], x = seg[3 * e], y = seg[3 * e + 1], z = seg[3 * e + 2], end = seg[3 * e + axis] + near;
      for (let j = i + 1; j < E && seg[3 * order[j] + axis] <= end; j++) {
        const f = order[j];
        if ((f >> 1) === (e >> 1) || Math.abs(seg[3 * f] - x) > near || Math.abs(seg[3 * f + 1] - y) > near || Math.abs(seg[3 * f + 2] - z) > near) continue;
        // (an end joins another only where exactly two meet: where three sheets cross, the lines end)
        if (mate[e] < 0 && mate[f] < 0 && !crowd[e] && !crowd[f]) { mate[e] = f; mate[f] = e; } else {
          if (mate[e] >= 0) { crowd[mate[e]] = 1; mate[mate[e]] = -1; mate[e] = -1; }
          if (mate[f] >= 0) { crowd[mate[f]] = 1; mate[mate[f]] = -1; mate[f] = -1; }
          crowd[e] = crowd[f] = 1;
        }
      }
    }
    const used = new Uint8Array(segs), out = [];
    /**
     * How many points to leave off one end of an open run: a tail, no longer than `reach`, that turns aside from the
     * line beyond it by more than CROSS_HOOK. Such a tail is a speck that happens to touch the line's end: where a
     * line ends in a pinch point the two sheets lie on each other, and their facets cross a little, across the line
     * (on × closed, 0.06 along the oval the rim lies round, at the foot of a line 0.7 long).
     */
    const hook = (pts, from, step, reach) => {
      const n = pts.length / 3, X = (i) => pts[3 * (from + step * i)], Y = (i) => pts[3 * (from + step * i) + 1], Z = (i) => pts[3 * (from + step * i) + 2];
      let best = 0, arc = 0;
      for (let i = 1; i < n - 2; i++) {
        arc += Math.hypot(X(i) - X(i - 1), Y(i) - Y(i - 1), Z(i) - Z(i - 1));
        if (arc > reach) break;
        const ux = X(i) - X(0), uy = Y(i) - Y(0), uz = Z(i) - Z(0), ul = Math.hypot(ux, uy, uz);
        if (!(ul > near)) continue;
        // (the line beyond the corner: at least as far again as the tail is long, and half the reach)
        let j = i, on = 0;
        const need = Math.max(arc, 0.5 * reach);
        while (j < n - 1 && on < need) { j++; on += Math.hypot(X(j) - X(j - 1), Y(j) - Y(j - 1), Z(j) - Z(j - 1)); }
        const vx = X(j) - X(i), vy = Y(j) - Y(i), vz = Z(j) - Z(i), vl = Math.hypot(vx, vy, vz);
        if (vl > near && on >= need && (ux * vx + uy * vy + uz * vz) / (ul * vl) < CROSS_HOOK) best = i;
      }
      return best;
    };
    /**
     * A run as it is drawn. The pieces go from facet to facet: in steps, a little to either side of the true line (on
     * ×, 0.003 either side of its mirror plane, and up to 0.04 where the line ends in a pinch point). The line is
     * taken through them in even steps of half a triangle, and smoothed (CROSS_SMOOTH times, each point a quarter of
     * the way toward its two neighbours); its two ends stay where they are. An end at a pinch point is the run's
     * noisiest point, up to half a step aside (0.015 on ×'s sheet in Unfold, 0.025 of the ball on the one Zip it up
     * folds). Two cures were tried and taken out again. Putting the end on the line through the two points before
     * it: those points are noisy too, and on Unfold's sheet the end then stood 0.027 aside. Leaving off a last step
     * that turns by more than 25 degrees: the end strays over several steps, none of which turns that far, and the
     * line then lost length where it had none to lose. It is left as found.
     */
    const even = (pts, wide) => {
      const n = pts.length / 3, acc = new Float64Array(n);
      for (let i = 1; i < n; i++) acc[i] = acc[i - 1] + Math.hypot(pts[3 * i] - pts[3 * i - 3], pts[3 * i + 1] - pts[3 * i - 2], pts[3 * i + 2] - pts[3 * i - 1]);
      const L = acc[n - 1], m = wide > 0 ? Math.round((2 * L) / wide) + 1 : 0;
      if (!(L > 0) || m < 3) return Float32Array.from(pts);
      const o = new Float64Array(3 * m);
      for (let k = 0, i = 0; k < m; k++) {
        const at = (L * k) / (m - 1);
        while (i < n - 2 && acc[i + 1] < at) i++;
        const d = acc[i + 1] - acc[i], u = d > 0 ? Math.min(1, Math.max(0, (at - acc[i]) / d)) : 0;
        for (let c = 0; c < 3; c++) o[3 * k + c] = pts[3 * i + c] + u * (pts[3 * i + 3 + c] - pts[3 * i + c]);
      }
      for (let pass = 0; pass < CROSS_SMOOTH; pass++) {
        let px = o[0], py = o[1], pz = o[2];
        for (let k = 1; k < m - 1; k++) {
          const x = o[3 * k], y = o[3 * k + 1], z = o[3 * k + 2];
          o[3 * k] = 0.25 * (px + 2 * x + o[3 * k + 3]); o[3 * k + 1] = 0.25 * (py + 2 * y + o[3 * k + 4]); o[3 * k + 2] = 0.25 * (pz + 2 * z + o[3 * k + 5]);
          px = x; py = y; pz = z;
        }
      }
      return Float32Array.from(o);
    };
    const run = (e0) => {
      // from the end e0 of a piece, along the pieces, to a free end or back to the start
      const pts = [seg[3 * e0], seg[3 * e0 + 1], seg[3 * e0 + 2]];
      let e = e0, wide = 0, round = false, x0 = pts[0], y0 = pts[1], z0 = pts[2], x1 = x0, y1 = y0, z1 = z0;
      for (;;) {
        const s = e >> 1, far = e ^ 1, x = seg[3 * far], y = seg[3 * far + 1], z = seg[3 * far + 2];
        used[s] = 1;
        pts.push(x, y, z);
        if (span[s] > wide) wide = span[s];
        if (x < x0) x0 = x; else if (x > x1) x1 = x;
        if (y < y0) y0 = y; else if (y > y1) y1 = y;
        if (z < z0) z0 = z; else if (z > z1) z1 = z;
        const next = mate[far];
        if (next < 0) break;
        if (used[next >> 1]) { round = true; break; }
        e = next;
      }
      if (Math.hypot(x1 - x0, y1 - y0, z1 - z0) < CROSS_MIN_SPAN * wide) { stats.specks++; return; }
      if (round) { out.push(Float32Array.from(pts)); return; }
      const n = pts.length / 3, a = hook(pts, 0, 1, CROSS_MIN_SPAN * wide), b = hook(pts, n - 1, -1, CROSS_MIN_SPAN * wide);
      if (a + b === 0 || n - a - b < 2) { out.push(even(pts, wide)); return; }
      stats.hooks += (a ? 1 : 0) + (b ? 1 : 0);
      out.push(even(pts.slice(3 * a, 3 * (n - b)), wide));
    };
    for (let e = 0; e < E; e++) if (mate[e] < 0 && !used[e >> 1]) run(e);    // open runs, from their free ends
    for (let s = 0; s < segs; s++) if (!used[s]) run(2 * s);                 // what is left goes round
    return out;
  }

  // (of the call that is under way: how many cells there are each way, and how near a plane is on it)
  let nx = 1, ny = 1, nz = 1, tol = 0;
  /** Every triangle put into the cells that it reaches into. false: there is nothing to ask. */
  function sorted(pos) {
    segs = 0; stats.asked = 0; stats.cells = 0; stats.pieces = 0; stats.specks = 0; stats.hooks = 0; stats.lines = 0; stats.length = 0;
    if (m < 2) return false;
    // every triangle's box and normal, the sheet's box, and the mean width of a triangle's box
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, wide = 0, live = 0;
    for (let t = 0, o = 0; t < m; t++, o += 3) {
      const a = 3 * tri[o], b = 3 * tri[o + 1], c = 3 * tri[o + 2];
      const ax = pos[a], ay = pos[a + 1], az = pos[a + 2], bx = pos[b], by = pos[b + 1], bz = pos[b + 2], cx = pos[c], cy = pos[c + 1], cz = pos[c + 2];
      const lx = ax < bx ? (ax < cx ? ax : cx) : (bx < cx ? bx : cx), hx = ax > bx ? (ax > cx ? ax : cx) : (bx > cx ? bx : cx);
      const ly = ay < by ? (ay < cy ? ay : cy) : (by < cy ? by : cy), hy = ay > by ? (ay > cy ? ay : cy) : (by > cy ? by : cy);
      const lz = az < bz ? (az < cz ? az : cz) : (bz < cz ? bz : cz), hz = az > bz ? (az > cz ? az : cz) : (bz > cz ? bz : cz);
      lo[o] = lx; lo[o + 1] = ly; lo[o + 2] = lz; hi[o] = hx; hi[o + 1] = hy; hi[o + 2] = hz;
      const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
      const px = uy * vz - uz * vy, py = uz * vx - ux * vz, pz = ux * vy - uy * vx, nl = Math.sqrt(px * px + py * py + pz * pz);
      // (a point that is no number, or a triangle with no area: it is left out)
      if (!(nl > 1e-300) || !(hx - lx >= 0 && hy - ly >= 0 && hz - lz >= 0)) { hi[o] = -Infinity; nrm[o] = nrm[o + 1] = nrm[o + 2] = 0; continue; }
      nrm[o] = px / nl; nrm[o + 1] = py / nl; nrm[o + 2] = pz / nl;
      if (lx < x0) x0 = lx; if (ly < y0) y0 = ly; if (lz < z0) z0 = lz;
      if (hx > x1) x1 = hx; if (hy > y1) y1 = hy; if (hz > z1) z1 = hz;
      const w = hx - lx > hy - ly ? (hx - lx > hz - lz ? hx - lx : hz - lz) : (hy - ly > hz - lz ? hy - ly : hz - lz);
      wide += w; live++;
    }
    if (live < 2) return false;
    const size = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
    if (!(size > 0)) return false;
    tol = CROSS_EPS * size;
    // the cells: about two triangles wide; wider where that would be more cells than the triangles can fill, or
    // where a few large triangles would each lie in very many of them. Each cell is a chain of the triangles whose
    // boxes reach into it (head, next, whose).
    let h = Math.max(cellWide * wide / live, size / 96, 1e-12), total, cells;
    for (;;) {
      nx = Math.max(1, Math.ceil((x1 - x0) / h)); ny = Math.max(1, Math.ceil((y1 - y0) / h)); nz = Math.max(1, Math.ceil((z1 - z0) / h));
      cells = nx * ny * nz; total = 0;
      if (cells <= MAX_CELLS) {
        const inv = 1 / h, most = 24 * m + 4096;
        if (head.length < cells) head = new Int32Array(cells);
        head.fill(-1, 0, cells);
        if (next.length < most) { next = new Int32Array(most); whose = new Int32Array(most); }
        for (let t = 0, o = 0; t < m && total <= most; t++, o += 3) {
          if (hi[o] === -Infinity) continue;
          const i0 = Math.min(nx - 1, ((lo[o] - x0) * inv) | 0), i1 = Math.min(nx - 1, ((hi[o] - x0) * inv) | 0);
          const j0 = Math.min(ny - 1, ((lo[o + 1] - y0) * inv) | 0), j1 = Math.min(ny - 1, ((hi[o + 1] - y0) * inv) | 0);
          const k0 = Math.min(nz - 1, ((lo[o + 2] - z0) * inv) | 0), k1 = Math.min(nz - 1, ((hi[o + 2] - z0) * inv) | 0);
          c0[o] = i0; c0[o + 1] = j0; c0[o + 2] = k0;
          if (total + (i1 - i0 + 1) * (j1 - j0 + 1) * (k1 - k0 + 1) > most) { total = most + 1; break; }
          for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) {
            const row = (k * ny + j) * nx;
            for (let i = i0; i <= i1; i++) { whose[total] = t; next[total] = head[row + i]; head[row + i] = total++; }
          }
        }
        if (total <= most) break;
      }
      h *= 1.4;
    }
    stats.cells = cells;
    seen.fill(-1);
    return true;
  }
  /** The triangles of one layer of cells asked two by two. */
  function layer(pos, ck) {
    // (the arrays by local names: the cells' loop reads them some hundred thousand times)
    const H = head, N = next, W = whose, S = seen, T3 = tri, NR = nrm;
    for (let cj = 0, c = ck * nx * ny; cj < ny; cj++) for (let ci = 0; ci < nx; ci++, c++) {
      let it = H[c];
      if (it < 0 || N[it] < 0) continue;
      // the cell's triangles; whether they hang together corner to corner as ONE patch (in the mesh's own order
      // nearly every triangle touches one already seen; only where one does not are the patches counted); and
      // whether they all face the way the first one does
      let k = 0, loose = 0, oneWay = true;
      const f0 = 3 * W[it], fx = NR[f0], fy = NR[f0 + 1], fz = NR[f0 + 2];
      for (; it >= 0; it = N[it]) {
        const t = W[it], o = 3 * t, u = T3[o], v = T3[o + 1], w = T3[o + 2];
        if (S[u] !== c && S[v] !== c && S[w] !== c) loose++;
        S[u] = S[v] = S[w] = c;
        if (NR[o] * fx + NR[o + 1] * fy + NR[o + 2] * fz < ONE_WAY) oneWay = false;
        here[k++] = t;
      }
      // (a patch that faces one way cannot cross itself)
      if (loose === 1 && oneWay) continue;
      let patches = 1;
      if (loose > 1) {
        // two that share a corner are of one patch
        patches = k;
        for (let i = 0; i < k; i++) { root[i] = i; const o = 3 * here[i]; seen[tri[o]] = seen[tri[o + 1]] = seen[tri[o + 2]] = -1; }
        for (let i = 0; i < k; i++) {
          const o = 3 * here[i];
          for (let q = 0; q < 3; q++) {
            const v = tri[o + q];
            if (seen[v] !== c) { seen[v] = c; owner[v] = i; continue; }
            let r = owner[v], s = i;
            while (root[r] !== r) { root[r] = root[root[r]]; r = root[r]; }
            while (root[s] !== s) { root[s] = root[root[s]]; s = root[s]; }
            if (r !== s) { root[s] = r; patches--; }
          }
        }
        for (let i = 0; i < k; i++) { let r = i; while (root[r] !== r) r = root[r]; root[i] = r; }
      } else for (let i = 0; i < k; i++) root[i] = 0;
      // is any patch here bent back on itself?
      let anyBent = false;
      for (let i = 0; i < k; i++) { first[i] = -1; bent[i] = 0; }
      for (let i = 0; i < k; i++) {
        const r = root[i], o = 3 * here[i];
        if (first[r] < 0) { first[r] = o; continue; }
        const f = first[r];
        if (nrm[o] * nrm[f] + nrm[o + 1] * nrm[f + 1] + nrm[o + 2] * nrm[f + 2] < ONE_WAY) { bent[r] = 1; anyBent = true; }
      }
      if (patches === 1 && !anyBent) continue;
      // two triangles of different patches, or of one that is bent back: asked once, in the cell where their
      // boxes' shared part begins. In order along x, so that each is held against only those its box reaches.
      for (let i = 1; i < k; i++) {
        const t = here[i], r = root[i], x = lo[3 * t];
        let j = i - 1;
        for (; j >= 0 && lo[3 * here[j]] > x; j--) { here[j + 1] = here[j]; root[j + 1] = root[j]; }
        here[j + 1] = t; root[j + 1] = r;
      }
      for (let p = 0; p < k - 1; p++) {
        const a = here[p], oa = 3 * a, a0 = tri[oa], a1 = tri[oa + 1], a2 = tri[oa + 2], ra = root[p], all = bent[ra], reach = hi[oa];
        const ai = c0[oa], aj = c0[oa + 1], ak = c0[oa + 2];
        for (let q = p + 1; q < k; q++) {
          const b = here[q], ob = 3 * b;
          if (lo[ob] > reach) break;
          if (!all && root[q] === ra) continue;
          if ((ai > c0[ob] ? ai : c0[ob]) !== ci || (aj > c0[ob + 1] ? aj : c0[ob + 1]) !== cj || (ak > c0[ob + 2] ? ak : c0[ob + 2]) !== ck) continue;
          if (hi[oa + 1] < lo[ob + 1] || hi[ob + 1] < lo[oa + 1] || hi[oa + 2] < lo[ob + 2] || hi[ob + 2] < lo[oa + 2]) continue;
          const b0 = tri[ob], b1 = tri[ob + 1], b2 = tri[ob + 2];
          if (a0 === b0 || a0 === b1 || a0 === b2 || a1 === b0 || a1 === b1 || a1 === b2 || a2 === b0 || a2 === b1 || a2 === b2) continue;
          ask(pos, a, b, tol);
        }
      }
    }
  }
  /** What the pieces are that were found. */
  function told() {
    stats.pieces = segs;
    if (!segs) return [];
    const lines = join(4 * tol);
    stats.lines = lines.length;
    for (const l of lines) for (let i = 3; i < l.length; i += 3) stats.length += Math.hypot(l[i] - l[i - 3], l[i + 1] - l[i - 2], l[i + 2] - l[i - 1]);
    return lines;
  }
  function at(pos) { if (!sorted(pos)) return []; for (let k = 0; k < nz; k++) layer(pos, k); return told(); }
  function* steps(pos, rest) { if (!sorted(pos)) return []; for (let k = 0; k < nz; k++) { yield* rest(); layer(pos, k); } yield* rest(); return told(); }
  return { at, steps, stats };
}

let WARM = null;
/**
 * The finder run once on a small sheet that crosses itself: a square that waves a little and a second one standing
 * across it. A browser is slow with the first few thousand pairs it is asked, while it is still learning the code
 * (18 to 40 ms a call at first where 3 to 8 is the rule: a frame or two lost at the very moment a line first shows).
 * So whoever is about to need a line calls this a few times beforehand, on frames where nothing moves; the code it
 * teaches is every finder's. -> the lines found (one, for the tests)
 */
export function warmSelfCross() {
  if (!WARM) {
    const g = 20, w = g + 1, n = 2 * w * w, pos = new Float32Array(3 * n), tri = [];
    for (let s = 0; s < 2; s++) for (let i = 0; i <= g; i++) for (let j = 0; j <= g; j++) {
      const v = s * w * w + i * w + j, a = (2 * i) / g - 1, b = (2 * j) / g - 1;
      if (s === 0) { pos[3 * v] = a; pos[3 * v + 1] = b; pos[3 * v + 2] = 0.15 * Math.sin(2.3 * a + 0.4); }
      else { pos[3 * v] = 0.07 + 0.2 * Math.sin(1.9 * a); pos[3 * v + 1] = a + 0.013; pos[3 * v + 2] = 0.9 * b + 0.011; }
      if (i < g && j < g) tri.push(v, v + 1, v + w, v + 1, v + w + 1, v + w);
    }
    WARM = { X: createSelfCross(Uint32Array.from(tri), n), pos };   // (the arrays' kinds are the sheets' own: unfold.js, unfold-projective.js)
  }
  return WARM.X.at(WARM.pos);
}
