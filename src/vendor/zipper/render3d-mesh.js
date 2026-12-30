// render3d-mesh.js — a triangle mesh made ready for the 3D pane (render3d.js): its normals, its triangles from back to
// front, whether three sheets lie over one another in the picture, and which points it hides. Pure: no DOM, no GL.

/** Area-weighted vertex normals (not normalised: the vertex shader does that). */
export function accumulateNormals(pos, tri, m, nrm) {
  nrm.fill(0);
  for (let j = 0, e = 3 * m; j < e; j += 3) {
    const a = 3 * tri[j], b = 3 * tri[j + 1], c = 3 * tri[j + 2];
    const ax = pos[a], ay = pos[a + 1], az = pos[a + 2];
    const ux = pos[b] - ax, uy = pos[b + 1] - ay, uz = pos[b + 2] - az;
    const vx = pos[c] - ax, vy = pos[c + 1] - ay, vz = pos[c + 2] - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    nrm[a] += nx; nrm[a + 1] += ny; nrm[a + 2] += nz;
    nrm[b] += nx; nrm[b + 1] += ny; nrm[b + 2] += nz;
    nrm[c] += nx; nrm[c + 1] += ny; nrm[c + 2] += nz;
  }
  return nrm;
}

/**
 * The normals of the points that stand on a ball: straight out from its middle (or straight in, where their triangles
 * face that way). round: { of, c }: of[v] is 0 for a point on none, else k, and c[k - 1] is the middle of its ball. A mean of
 * flat triangles is off the ball's own normal by what the triangles are, so the light broke in lines where a mesh changes,
 * or where two parts of it meet with points of their own, and the lines turned with the ball (his note of Fri 11 Dec 2026,
 * 20:35, on 532: "When I spin the sphere, I see the unevenness, so I need a better rendering of the sphere there").
 */
export function roundNormals(pos, n, nrm, { of, c }) {
  for (let v = 0, j = 0; v < n; v++, j += 3) {
    const o = of[v] ? c[of[v] - 1] : null;
    if (!o) continue;
    const x = pos[j] - o[0], y = pos[j + 1] - o[1], z = pos[j + 2] - o[2], s = nrm[j] * x + nrm[j + 1] * y + nrm[j + 2] * z < 0 ? -1 : 1;
    nrm[j] = s * x; nrm[j + 1] = s * y; nrm[j + 2] = s * z;
  }
  return nrm;
}

const SORT_BINS = 4096;
export function makeSortScratch(n, m) {
  return { vdep: new Float32Array(n), tdep: new Float32Array(m), key: new Uint16Array(m), count: new Uint32Array(SORT_BINS + 1) };
}
/**
 * Triangles in back-to-front order along the direction (zx, zy, zz) (= the camera-space z axis in world
 * coordinates; larger = nearer the eye). One 12-bit counting sort on the centroid depth: O(n + m), L1-resident, stable.
 */
export function sortTriangles(pos, n, tri, m, zx, zy, zz, s, out) {
  const vdep = s.vdep, tdep = s.tdep, key = s.key, count = s.count;
  for (let i = 0, j = 0; i < n; i++, j += 3) vdep[i] = zx * pos[j] + zy * pos[j + 1] + zz * pos[j + 2];
  let lo = Infinity, hi = -Infinity;
  for (let t = 0, j = 0; t < m; t++, j += 3) {
    const d = vdep[tri[j]] + vdep[tri[j + 1]] + vdep[tri[j + 2]];
    tdep[t] = d;
    if (d < lo) lo = d;
    if (d > hi) hi = d;
  }
  const scale = hi > lo ? (SORT_BINS - 1) / (hi - lo) : 0;
  count.fill(0);
  for (let t = 0; t < m; t++) {
    const k = ((tdep[t] - lo) * scale) | 0;   // NaN -> 0
    key[t] = k;
    count[k + 1]++;
  }
  for (let i = 0; i < SORT_BINS; i++) count[i + 1] += count[i];
  for (let t = 0, j = 0; t < m; t++, j += 3) {
    const p = 3 * count[key[t]]++;
    out[p] = tri[j]; out[p + 1] = tri[j + 1]; out[p + 2] = tri[j + 2];
  }
  return out;
}

const PROBE = 32;                  // the layer probe looks through PROBE x PROBE points of the canvas
export function makeProbeScratch(n) {
  return { gx: new Float32Array(n), gy: new Float32Array(n), cnt: new Uint8Array(PROBE * PROBE) };
}
/**
 * How many of the PROBE x PROBE probe points of the canvas look through exactly `want` sheets of the surface?
 * (pv: the proj * view matrix.) A coarse CPU rasteriser: every triangle is tested against the probe points inside
 * its bounding box only, so the cost is O(n + m). The points sit off the grid lines by irrational-looking
 * fractions, so that no regular mesh has its edges running through them.
 */
export function probeSheets(pos, n, tri, m, pv, want, s) {
  const gx = s.gx, gy = s.gy, cnt = s.cnt, S = PROBE, half = 0.5 * S;
  for (let i = 0, j = 0; i < n; i++, j += 3) {
    const x = pos[j], y = pos[j + 1], z = pos[j + 2];
    const w = pv[3] * x + pv[7] * y + pv[11] * z + pv[15];
    if (w > 1e-9) {
      gx[i] = ((pv[0] * x + pv[4] * y + pv[8] * z + pv[12]) / w + 1) * half - 0.6373;    // probe point i sits at gx = i
      gy[i] = ((pv[1] * x + pv[5] * y + pv[9] * z + pv[13]) / w + 1) * half - 0.2911;
    } else gx[i] = NaN;
  }
  cnt.fill(0);
  for (let j = 0, e = 3 * m; j < e; j += 3) {
    const a = tri[j], b = tri[j + 1], c = tri[j + 2];
    const ax = gx[a], bx = gx[b], cx = gx[c];
    let x0 = Math.ceil(Math.min(ax, bx, cx)), x1 = Math.floor(Math.max(ax, bx, cx));
    if (!(x1 >= x0)) continue;                     // no probe column in its bounding box (or a vertex behind the eye: NaN)
    const ay = gy[a], by = gy[b], cy = gy[c];
    let y0 = Math.ceil(Math.min(ay, by, cy)), y1 = Math.floor(Math.max(ay, by, cy));
    if (!(y1 >= y0)) continue;
    if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x1 >= S) x1 = S - 1; if (y1 >= S) y1 = S - 1;
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const e0 = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
        const e1 = (cx - bx) * (py - by) - (cy - by) * (px - bx);
        const e2 = (ax - cx) * (py - cy) - (ay - cy) * (px - cx);
        if ((e0 >= 0 && e1 >= 0 && e2 >= 0) || (e0 <= 0 && e1 <= 0 && e2 <= 0)) cnt[py * S + px]++;
      }
    }
  }
  let hits = 0;
  for (let i = 0; i < S * S; i++) if (cnt[i] === want) hits++;
  return hits;
}

/** Of the probes of hiddenBehind: a table of cells, and which of them a place lies in along one way (of two places the one farther on never lies in one before the other's). */
const CELLS = 24, ROW = CELLS + 1, _upTo = new Uint16Array(ROW * ROW);
const cellOf = (x, least, scale) => { const c = (x - least) * scale; return c > 0 ? (c < CELLS ? c | 0 : CELLS - 1) : 0; };
/** How many probes stand in the cells before each corner of the table, both ways. */
function countProbes(qx, qy, qw, minX, minY, wide, high) {
  _upTo.fill(0);
  for (let i = 0; i < qx.length; i++) if (qw[i] >= 0) _upTo[ROW * (cellOf(qy[i], minY, high) + 1) + cellOf(qx[i], minX, wide) + 1]++;
  for (let r = 1; r < ROW; r++) for (let c = 1; c < ROW; c++) _upTo[ROW * r + c] += _upTo[ROW * r + c - 1] + _upTo[ROW * (r - 1) + c] - _upTo[ROW * (r - 1) + c - 1];
  return _upTo;
}
/**
 * Which of these points the surface hides from the eye: true where a triangle lies between the eye and the point,
 * nearer by more than `slack` (world units along the eye's axis: a point ON a sheet, or a hair under a flap that
 * lies on it, is not hidden). pos, tri: the surface's n vertices and m triangles; pv: the proj * view matrix;
 * points: [[x, y, z], ...]. One pass over the triangles for all the points: O(n + m k). scratch: 3 n floats, or none.
 * spread: [sx, sy] in the picture's own units (-1 .. 1 across it), or none. With it a point is hidden only if the
 * surface hides its place and four more beside it, sx to the left and right and sy above and below, at its
 * distance: a point a hair behind a horizon of the surface, where the eye sees the surface end, is not hidden.
 */
export function hiddenBehind(pos, n, tri, m, pv, points, slack = 0, scratch = null, spread = null) {
  const k0 = points ? points.length : 0;
  if (!k0 || !m) return new Array(k0).fill(false);
  const per = spread && (spread[0] > 0 || spread[1] > 0) ? 5 : 1, k = k0 * per, out = new Array(k).fill(false);
  const v = pv, H = scratch && scratch.length >= 3 * n ? scratch : new Float32Array(3 * n);
  for (let i = 0, j = 0; i < n; i++, j += 3) {
    const x = pos[j], y = pos[j + 1], z = pos[j + 2], w = v[3] * x + v[7] * y + v[11] * z + v[15];
    if (w > 1e-9) { H[j] = (v[0] * x + v[4] * y + v[8] * z + v[12]) / w; H[j + 1] = (v[1] * x + v[5] * y + v[9] * z + v[13]) / w; H[j + 2] = w; }
    else H[j] = NaN;
  }
  const qx = new Float64Array(k), qy = new Float64Array(k), qw = new Float64Array(k);
  // On a tiled sheet the few marks can occupy one tile out of hundreds.
  // Reject triangles outside the whole query, including every horizon probe.
  let left = 0, minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < k0; i++) {
    const p = points[i], w = v[3] * p[0] + v[7] * p[1] + v[11] * p[2] + v[15], o = i * per;
    if (w > 1e-9) {
      const x = (v[0] * p[0] + v[4] * p[1] + v[8] * p[2] + v[12]) / w, y = (v[1] * p[0] + v[5] * p[1] + v[9] * p[2] + v[13]) / w;
      for (let j = 0; j < per; j++) { qx[o + j] = x + (j === 1 ? -spread[0] : j === 2 ? spread[0] : 0); qy[o + j] = y + (j === 3 ? -spread[1] : j === 4 ? spread[1] : 0); qw[o + j] = w; left++; }
      for (let j = o; j < o + per; j++) {
        minX = Math.min(minX, qx[j]); maxX = Math.max(maxX, qx[j]);
        minY = Math.min(minY, qy[j]); maxY = Math.max(maxY, qy[j]);
      }
    } else for (let j = 0; j < per; j++) qw[o + j] = -1;
  }
  // (and most triangles inside it have none of them near: how many stand to the left of a cell and above it, in CELLS x CELLS cells over the query. A slider asks this of the whole mesh in each picture)
  const wide = CELLS / Math.max(1e-30, maxX - minX), high = CELLS / Math.max(1e-30, maxY - minY), upTo = countProbes(qx, qy, qw, minX, minY, wide, high);
  for (let j = 0, e = 3 * m; j < e && left > 0; j += 3) {
    const a = 3 * tri[j], b = 3 * tri[j + 1], c = 3 * tri[j + 2];
    const ax = H[a], bx = H[b], cx = H[c];
    const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx);
    if (!(x1 >= x0) || x0 > maxX || x1 < minX) continue;                     // (a vertex behind the eye: NaN)
    const ay = H[a + 1], by = H[b + 1], cy = H[c + 1], y0 = Math.min(ay, by, cy), y1 = Math.max(ay, by, cy);
    if (y0 > maxY || y1 < minY) continue;
    const c0 = cellOf(x0, minX, wide), c1 = cellOf(x1, minX, wide) + 1, r0 = ROW * cellOf(y0, minY, high), r1 = ROW * (cellOf(y1, minY, high) + 1);
    if (upTo[r1 + c1] - upTo[r0 + c1] - upTo[r1 + c0] + upTo[r0 + c0] === 0) continue;
    for (let i = 0; i < k; i++) {
      if (out[i] || qw[i] < 0) continue;
      const px = qx[i], py = qy[i];
      if (px < x0 || px > x1 || py < y0 || py > y1) continue;
      const e0 = (bx - ax) * (py - ay) - (by - ay) * (px - ax), e1 = (cx - bx) * (py - by) - (cy - by) * (px - bx), e2 = (ax - cx) * (py - cy) - (ay - cy) * (px - cx);
      if (!((e0 >= 0 && e1 >= 0 && e2 >= 0) || (e0 <= 0 && e1 <= 0 && e2 <= 0))) continue;
      const sum = e0 + e1 + e2;
      if (!(Math.abs(sum) > 1e-18)) continue;
      // (how far from the eye the triangle is on this line of sight: 1 / w goes straight across the picture)
      const iw = (e1 / H[a + 2] + e2 / H[b + 2] + e0 / H[c + 2]) / sum;
      if (iw > 0 && 1 / iw < qw[i] - slack) { out[i] = true; left--; }
    }
  }
  if (per === 1) return out;
  const all = new Array(k0).fill(false);
  for (let i = 0; i < k0; i++) { let h = true; for (let j = 0; j < per && h; j++) h = out[i * per + j]; all[i] = h; }
  return all;
}
