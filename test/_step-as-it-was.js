// _step-as-it-was.js: what a slider's step worked out until Wed 30 Dec 2026, function by function as it stood in 82e903a, for test/slider-step.test.js to hold the ones that do it faster against: the answer is the same to the last bit.
// Nothing of the page imports this. A function goes when nobody holds one of the page's against it any more.
import { apply, det, inv, mul, I3 } from '../src/hyp.js';
import { cutFill, signedArea2 } from '../src/chain-gl-geom.js';
import { subdivideH2 } from '../src/smooth.js';
import { tilesAbout } from '../src/tile-walk.js';
import { skinParts } from '../src/skin-print.js';
import { asItStands, standOn } from '../src/body-map.js';
import { hexagonsOf } from '../src/body-places.js';
import { invMove, modelOf, move } from '../src/flat.js';
import { isDiscShape } from '../src/printed-shapes.js';
import { latticeRange } from '../src/euclid-scene.js';
import { invE } from '../src/euclid-model.js';
import { safeNorm, sectorTable } from '../src/gl3-mesh.js';
import { cross3 as cross, dot3 as dot, scale3 as scale, sub3 as sub } from '../src/gl-math.js';
import { clipHalfPlane } from '../src/sphere.js';
import { OVERLAP, OWN, ringCount, ROUND, softenArr } from '../src/collars-h.js';

// ---- the mesh of a stone's fill (chain-gl-geom.js)
function hypDist3(a, b) {
  const ch = a[2] * b[2] - a[0] * b[0] - a[1] * b[1];
  return ch > 1 ? Math.acosh(ch) : 0;
}

function hypNorm3(x, y, z) {
  const s = 1 / Math.sqrt(Math.max(1e-12, z * z - x * x - y * y));
  return [x * s, y * s, z * s];
}

function hypLerp3(a, b, t) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const ch = a[2] * b[2] - a[0] * b[0] - a[1] * b[1];
  if (!(ch > 1 + 1e-10)) {
    const it = 1 - t;
    return hypNorm3(it * a[0] + t * b[0], it * a[1] + t * b[1], it * a[2] + t * b[2]);
  }
  const d = Math.acosh(ch);
  const invSh = 1 / Math.sinh(d);
  const wa = Math.sinh((1 - t) * d) * invSh;
  const wb = Math.sinh(t * d) * invSh;
  return hypNorm3(wa * a[0] + wb * b[0], wa * a[1] + wb * b[1], wa * a[2] + wb * b[2]);
}
/** How far out from the rim, in hyperbolic length, the point stands that names the way out there. */
const OUT_STEP = 0.005;
export function hypOutwardPt(p, prev, next, sign) {
  // Exact Minkowski tangent-plane outward normal at p along boundary prev -> p -> next.
  // sign = +1 when perimeter is CCW in y-up (right-hand normal points outward).
  const dir = (a, b) => {
    const ch = a[2] * b[2] - a[0] * b[0] - a[1] * b[1];
    const tx = b[0] - ch * a[0], ty = b[1] - ch * a[1], tz = b[2] - ch * a[2];
    const l2 = tx * tx + ty * ty - tz * tz;
    if (!(l2 > 1e-14)) return null;
    const inv = 1 / Math.sqrt(l2);
    return [tx * inv, ty * inv, tz * inv];
  };
  // Lorentz cross product a x_L t gives a unit tangent vector 90 deg CCW from t in the tangent plane of a.
  // For CCW perimeter, outward right-hand normal is -(a x_L t); multiply by sign for orientation.
  const normalFromTan = (t) => {
    const cx = p[1] * t[2] - p[2] * t[1];
    const cy = p[2] * t[0] - p[0] * t[2];
    const cz = -(p[0] * t[1] - p[1] * t[0]);
    return [-sign * cx, -sign * cy, -sign * cz];
  };
  const tOut = dir(p, next);
  const tIn = dir(prev, p);
  let nx = 0, ny = 0, nz = 0;
  if (tOut) {
    const n1 = normalFromTan(tOut);
    nx += n1[0]; ny += n1[1]; nz += n1[2];
  }
  if (tIn) {
    // Transport tIn from prev to p via tangent direction -dir(p, prev)
    const tBack = dir(p, prev);
    if (tBack) {
      const n2 = normalFromTan([-tBack[0], -tBack[1], -tBack[2]]);
      nx += n2[0]; ny += n2[1]; nz += n2[2];
    }
  }
  const n2 = nx * nx + ny * ny - nz * nz;
  if (!(n2 > 1e-12)) return p;
  const inv = 1 / Math.sqrt(n2);
  const ce = Math.cosh(OUT_STEP), se = Math.sinh(OUT_STEP) * inv;
  return hypNorm3(ce * p[0] + se * nx, ce * p[1] + se * ny, ce * p[2] + se * nz);
}

/** The way out of a closed outline at each of its points (`sign`: +1 where it runs anticlockwise, y up). */
function outwardPts(rim, sign) {
  const n = rim.length, out = new Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = hypOutwardPt(rim[i], rim[i === 0 ? n - 1 : i - 1], rim[i + 1 === n ? 0 : i + 1], sign);
  }
  return out;
}
const figureMesh = (verts) => ({ data: new Float32Array(verts), vertCount: verts.length / 8 });
export function buildHypFillMeshData(poly, finer) {
  const verts = [];
  const pushV = (p, o, ext, alp) => {
    verts.push(p[0], p[1], p[2], o[0], o[1], o[2], ext, alp);
  };
  /** A triangle inside the figure. */
  const tri = (a, b, c) => { pushV(a, a, 0, 1); pushV(b, b, 0, 1); pushV(c, c, 0, 1); };
  /** The 1-px AA fringe along a closed outline, out towards `out`. */
  const fringe = (rim, out) => {
    const n = rim.length;
    for (let i = 0; i < n; i++) {
      const j = i + 1 === n ? 0 : i + 1;
      pushV(rim[i], rim[i], 0, 1);
      pushV(rim[j], rim[j], 0, 1);
      pushV(rim[j], out[j], 1, 0);
      pushV(rim[i], rim[i], 0, 1);
      pushV(rim[j], out[j], 1, 0);
      pushV(rim[i], out[i], 1, 0);
    }
  };
  if (!poly || poly.length < 3) return figureMesh(verts);

  const half = poly.half | 0;
  if (half >= 2 && poly.length === 2 * half) {
    const rimSrc = new Array(half);
    const flrSrc = new Array(half);
    for (let k = 0; k < half; k++) {
      rimSrc[k] = poly[k];
      flrSrc[k] = poly[2 * half - 1 - k];
    }
    // The line follows a smooth open curve. Add the same samples to the
    // fill, pairing each new point with the same fraction of its floor step.
    // subdivideH2 retains the original points, including both endpoints.
    const curve = subdivideH2(Object.assign(rimSrc, { open: true, prev: poly.prev, next: poly.next }), finer).pts;
    // 1. Subdivide along the strip so every rim/floor step has short hyperbolic length
    const MAX_U_H = 0.16;
    const rimPts = [rimSrc[0]];
    const flrPts = [flrSrc[0]];
    let start = 0;
    for (let k = 0; k < half - 1; k++) {
      const end = curve.indexOf(rimSrc[k + 1], start + 1);
      const f0 = flrSrc[k], f1 = flrSrc[k + 1];
      const du = hypDist3(f0, f1) / (end - start);
      const sub = Math.max(1, Math.min(8, Math.ceil(du / MAX_U_H)));
      for (let j = start; j < end; j++) {
        for (let s = 1; s <= sub; s++) {
          rimPts.push(s === sub ? curve[j + 1] : hypLerp3(curve[j], curve[j + 1], s / sub));
          flrPts.push(hypLerp3(f0, f1, (j - start + s / sub) / (end - start)));
        }
      }
      start = end;
    }
    const K = rimPts.length;
    // 2. Subdivide radially from floor to rim along each paired ray
    let maxRad = 0;
    for (let k = 0; k < K; k++) {
      const dr = hypDist3(flrPts[k], rimPts[k]);
      if (dr > maxRad) maxRad = dr;
    }
    const MAX_R_H = 0.22;
    const nRows = Math.max(2, Math.min(12, Math.ceil(maxRad / MAX_R_H)));
    const grid = new Array(nRows + 1);
    grid[0] = flrPts;
    grid[nRows] = rimPts;
    for (let r = 1; r < nRows; r++) {
      const t = r / nRows;
      const row = new Array(K);
      for (let k = 0; k < K; k++) row[k] = hypLerp3(flrPts[k], rimPts[k], t);
      grid[r] = row;
    }
    // 3. Emit interior quad-grid triangles
    for (let r = 0; r < nRows; r++) {
      const row0 = grid[r], row1 = grid[r + 1];
      for (let k = 0; k < K - 1; k++) {
        const a = row0[k], b = row0[k + 1], c = row1[k + 1], d = row1[k];
        tri(a, b, c);
        tri(a, c, d);
      }
    }
    // 4. Perimeter loop (rim -> right end -> floor reversed -> left end) for 1-px AA fringe
    const perim = [];
    for (let k = 0; k < K; k++) perim.push(rimPts[k]);
    for (let r = nRows - 1; r >= 1; r--) perim.push(grid[r][K - 1]);
    for (let k = K - 1; k >= 0; k--) perim.push(flrPts[k]);
    for (let r = 1; r < nRows; r++) perim.push(grid[r][0]);
    const P = perim.length;
    let area = 0;
    for (let i = 0; i < P; i++) {
      const a = perim[i], b = perim[i + 1 === P ? 0 : i + 1];
      const wa = 1 / (1 + a[2]), wb = 1 / (1 + b[2]);
      area += (a[0] * wa) * (b[1] * wb) - (b[0] * wb) * (a[1] * wa);
    }
    fringe(perim, outwardPts(perim, area >= 0 ? 1 : -1));
    return figureMesh(verts);
  }

  // A closed pebble must meet its Catmull-Rom rim too. Straight chords
  // between the original points left wedges of ground under the curved line,
  // especially at the top of the half plane (Sat 12 Dec, 17:52).
  const ring = [];
  for (const pt of subdivideH2(poly, finer).pts) {
    if (!ring.length || hypDist3(ring[ring.length - 1], pt) > 1e-6) ring.push(pt);
  }
  while (ring.length > 2 && hypDist3(ring[0], ring[ring.length - 1]) < 1e-6) ring.pop();
  const N = ring.length;
  if (N < 3) return figureMesh(verts);
  const xs = new Array(N), ys = new Array(N);
  let sx = 0, sy = 0, sz = 0;
  for (let i = 0; i < N; i++) {
    const p = ring[i];
    const w = 1 / (1 + p[2]);
    xs[i] = p[0] * w;
    ys[i] = p[1] * w;
    sx += p[0]; sy += p[1]; sz += p[2];
  }
  if (signedArea2(xs, ys) < 0) { ring.reverse(); xs.reverse(); ys.reverse(); }
  const center = hypNorm3(sx, sy, sz);
  let starShaped = true;
  let maxRad = 0;
  for (let i = 0; i < N; i++) {
    const a = ring[i], b = ring[i + 1 === N ? 0 : i + 1];
    const vol = center[0] * (a[1] * b[2] - a[2] * b[1])
      + center[1] * (a[2] * b[0] - a[0] * b[2])
      + center[2] * (a[0] * b[1] - a[1] * b[0]);
    if (!(vol > 1e-9)) { starShaped = false; break; }
    const dr = hypDist3(center, a);
    if (dr > maxRad) maxRad = dr;
  }
  if (starShaped) {
    const nRings = Math.max(2, Math.min(8, Math.ceil(maxRad / 0.28)));
    // Keep the fine sampling at the perimeter. Carrying every new point
    // all the way to the centre quadrupled the triangles on seventeen twos.
    const original = new Set(poly), rays = [0];
    for (let i = 1; i < N; i++) {
      if (original.has(ring[i]) || hypDist3(ring[rays[rays.length - 1]], ring[i]) >= 0.16) rays.push(i);
    }
    let inner = null;
    for (let r = 1; r < nRings; r++) {
      const row = rays.map(i => hypLerp3(center, ring[i], r / nRings));
      for (let i = 0; i < rays.length; i++) {
        const j = (i + 1) % rays.length;
        tri(inner ? inner[i] : center, row[i], row[j]);
        if (inner) tri(inner[i], row[j], inner[j]);
      }
      inner = row;
    }
    // Join the last inner chord to its arc. The two half fans share the
    // middle point with the chord's triangle so no side has a T-junction.
    for (let i = 0; i < rays.length; i++) {
      const a = inner[i], b = inner[(i + 1) % rays.length];
      const start = rays[i], end = rays[i + 1] ?? N, mid = (start + end) >> 1;
      tri(a, ring[mid], b);
      for (let j = start; j < end; j++) tri(j < mid ? a : b, ring[j], ring[(j + 1) % N]);
    }
  } else {
    const tris = cutFill(xs, ys);
    for (let t = 0; t < tris.length; t += 3) {
      tri(ring[tris[t]], ring[tris[t + 1]], ring[tris[t + 2]]);
    }
  }
  fringe(ring, outwardPts(ring, 1));
  return figureMesh(verts);
}

// ---- which copy each triangle of the figure is read off (printed-near.js)
const FAR = [3.6, 4.6, 5.6, 6.6];

export function nearCopies(model, rule, mesh, home, ready = null, handed = false, seen = null, within = 0) {
  const made = ready || skinParts(rule, mesh, home), { tri, places } = made, back = inv(seen ?? model.st.view);
  // (of which hand the surface's own copy is there is told by where its way begins, with the view in it as the copies have it: fine-pictures.js, copiesOf)
  const key = (y, side, over) => 4 * y + 2 * side + (handed && over ? 1 : 0), wanted = made.parts.map(({ start }) => key(start.at[0], start.at[2] & 1, start.at[1]));
  let by = null;
  for (const R of within > 0 ? [within, ...FAR] : FAR) {
    by = new Map();
    for (const t of tilesAbout(model, Math.cosh(R), seen)) if (t && t.y >= 0) { const k = key(t.y, t.par ? 1 : 0, det(t.M) < 0), l = by.get(k); if (l) l.push(t.M); else by.set(k, [t.M]); }
    if (wanted.every((k) => by.has(k))) break;
  }
  if (!wanted.every((k) => by.has(k))) return null;
  // (a copy is chosen by a triangle's middle: the least height over the picture's middle is the nearest)
  const of = new Uint16Array(tri.length / 3), runs = [];
  let far = 1;
  made.parts.forEach(({ first, count, start, from }, k) => {
    const list = by.get(wanted[k]), base = 3 * from, seen = new Map();
    for (let i = first; i < first + count; i += 3) {
      const a = base + 3 * tri[i], b = base + 3 * tri[i + 1], c = base + 3 * tri[i + 2];
      const x = places[a] + places[b] + places[c], y = places[a + 1] + places[b + 1] + places[c + 1], z = places[a + 2] + places[b + 2] + places[c + 2];
      let best = Infinity, at = 0;
      for (let j = 0; j < list.length; j++) { const M = list[j], h = M[6] * x + M[7] * y + M[8] * z; if (h < best) { best = h; at = j; } }
      let run = seen.get(at);
      if (run === undefined) { run = runs.length; seen.set(at, run); runs.push({ from, start, M: list[at], first: 0, count: 0 }); }
      of[i / 3] = run; runs[run].count += 3;
      const M = list[at];
      for (const o of [a, b, c]) { const h = M[6] * places[o] + M[7] * places[o + 1] + M[8] * places[o + 2]; if (h > far) far = h; }
    }
  });
  const out = new tri.constructor(tri.length), put = [];
  let first = 0;
  runs.forEach((run, k) => { run.first = put[k] = first; first += run.count; });
  for (let i = 0; i < of.length; i++) { const o = put[of[i]]; out[o] = tri[3 * i]; out[o + 1] = tri[3 * i + 1]; out[o + 2] = tri[3 * i + 2]; put[of[i]] += 3; }
  return { tri: out, places, parts: runs.map(({ from, start, M, first: f, count }) => ({ from, first: f, count, start, at: mul(back, M) })), reach: Math.acosh(far) };
}

// ---- the places of a body's points (body-places.js)
/** The seams that a point goes over on its way (pointIn). */
const _over = new Int8Array(16);
/** Where the point i lies in its hexagon, as the model has that hexagon (hexagonsOf), into Q from o on. side: 1 on a front hexagon, −1 on a back one, whose cuffs run the other way. */
function pointIn({ W, S, deep }, { T, keep, slide, last, seams, out }, side, i, Q, o) {
  let x = 0, y = 0, z = 0, gone = 0;
  for (let e = 0, t = 0, j = 6 * i; e < 3; e++, t += 6, j += 2) {
    let a = W[j], b = W[j + 1];
    const s = keep[e];
    // (the same share of the new side as of the old; what is put right fades with the side's own weight)
    if (s !== null && a + b > 0) { const { E } = s, w = Math.exp(s.two * S[3 * i + e]), sum = a + b, d = sum * (sum * ((E * E - w) / ((E - 1) * (E + w))) - a); a += d; b -= d; }
    x += a * T[t] + b * T[t + 3]; y += a * T[t + 1] + b * T[t + 4]; z += a * T[t + 2] + b * T[t + 5];
  }
  const r = 1 / Math.sqrt(Math.max(1e-300, z * z - x * x - y * y));
  x *= r; y *= r; z *= r;
  // (one slide after another, each by where the last has left the point: each keeps the lines at one distance from its cut, and so no two points ever meet)
  for (let e = 0; e <= last; e++) {
    const s = slide[e];
    if (s === null) continue;
    const h = x * s.n[0] + y * s.n[1] - z * s.n[2];
    if (!(Math.abs(h) < s.reach)) continue;
    // (it dies away as steeply on this side of the cut as on the other: straightAt)
    const r1 = Math.abs(h), u = Math.log(r1 + Math.sqrt(r1 * r1 + 1)) / s.width, d = side * s.shift * (1 - u * (s.first - s.then * u * u)), p = s.p[0] * x + s.p[1] * y + s.p[2] * z, v = s.v[0] * x + s.v[1] * y + s.v[2] * z;
    // (by d along the cut: sh is sinh d, ch is cosh d less 1, both from one power)
    const w = Math.exp(d / 2), half = (w - 1 / w) / 2, sh = half * (w + 1 / w), ch = 2 * half * half, p1 = ch * p + sh * v, v1 = sh * p + ch * v;
    x += s.a[0] * p1 + s.b[0] * v1; y += s.a[1] * p1 + s.b[1] * v1; z += s.a[2] * p1 + s.b[2] * v1;
    // (it may have gone over a seam, where the next cut to slide by is the neighbour's own: so it is told in that hexagon, the mirror image of this one)
    for (let k = 0; e < last && k < 3 && gone < 16; k++) {
      const m = seams[k], b = 2 * (x * m[0] + y * m[1] - z * m[2]);
      if (b > 0) { x -= b * m[0]; y -= b * m[1]; z -= b * m[2]; side = -side; _over[gone++] = k; k = -1; }
    }
  }
  while (gone > 0) { const m = seams[_over[--gone]], b = 2 * (x * m[0] + y * m[1] - z * m[2]); x -= b * m[0]; y -= b * m[1]; z -= b * m[2]; }
  if (deep !== null && deep[2 * i] > 0) { const m = out[deep[2 * i + 1]], ch = Math.cosh(deep[2 * i]), sh = Math.sinh(deep[2 * i]); x = ch * x - sh * m[0]; y = ch * y - sh * m[1]; z = ch * z - sh * m[2]; }
  Q[o] = x; Q[o + 1] = y; Q[o + 2] = z;
}
export function inHexagons(body, model) {
  const { tiles: { list }, tile, n } = body, hexagons = hexagonsOf(body, asItStands(model)), kept = (body.kept ??= { words: [], Q: new Float64Array(3 * n) }), words = hexagons.map((H) => H && H.word), anew = words.map((w, y) => w !== kept.words[y]);
  // (a slider changes the hexagons beside its cut: of the others it is known from the step before)
  if (anew.includes(true)) for (let i = 0; i < n; i++) { const { y, par } = list[tile[i]]; if (anew[y]) pointIn(body, hexagons[y], par ? -1 : 1, i, kept.Q, 3 * i); }
  kept.words = words;
  return kept.Q;
}
export function placesOf(body, model, { uv = null, places = null, whole = false, worth = null } = {}) {
  const Q = inHexagons(body, model), { at, home } = standOn(body, model, whole, worth), { tile, n } = body;
  if (!places) uv ??= new Float32Array(2 * n);
  let last = -1, M = null;
  for (let i = 0, k = 0; i < n; i++, k += 3) {
    if (tile[i] !== last) M = at(last = tile[i]);
    const x = Q[k], y = Q[k + 1], z = Q[k + 2], X = M[0] * x + M[1] * y + M[2] * z, Y = M[3] * x + M[4] * y + M[5] * z, Z = M[6] * x + M[7] * y + M[8] * z;
    if (places) { places[k] = X; places[k + 1] = Y; places[k + 2] = Z; } else { const q = 1 / (1 + Z); uv[2 * i] = X * q; uv[2 * i + 1] = Y * q; }
  }
  return { uv, places, home };
}

// ---- what the figure hides from the eye (vendor/zipper/render3d-mesh.js)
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
  for (let j = 0, e = 3 * m; j < e && left > 0; j += 3) {
    const a = 3 * tri[j], b = 3 * tri[j + 1], c = 3 * tri[j + 2];
    const ax = H[a], bx = H[b], cx = H[c];
    const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx);
    if (!(x1 >= x0) || x0 > maxX || x1 < minX) continue;                     // (a vertex behind the eye: NaN)
    const ay = H[a + 1], by = H[b + 1], cy = H[c + 1], y0 = Math.min(ay, by, cy), y1 = Math.max(ay, by, cy);
    if (y0 > maxY || y1 < minY) continue;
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

// ---- what the meter takes of the figure's triangles (fidelity-printed.js; with no ink asked for)
const SEEN = 700, EACH = 15;
function reader({ shape, near, view, cell }, size, uv, fine) {
  if (!isDiscShape(shape.id)) return (i) => { const p = apply(shape.view, [uv[2 * i], uv[2 * i + 1], 1]); return [size * p[0], size * p[1]]; };
  const { reach = 0, lens = 1 } = cell || {};
  const laid = (q, w) => {
    let x = q[0] / w, y = q[1] / w;
    const r = Math.hypot(x, y);
    if (reach > 0 && r > 1e-6) { const k = Math.min(1, (2 * Math.atanh(Math.min(0.99999, r))) / reach) / r; x *= k; y *= k; }
    return [size * (0.5 + 0.47 * lens * x), size * (0.5 - 0.47 * lens * y)];
  };
  if (fine) return (i, k, M, near) => { const [x, y, z] = apply(M, [fine.places[k], fine.places[k + 1], fine.places[k + 2]]), r = (0.47 * near) / (z + 1); return [size * (0.5 + r * x), size * (0.5 - r * y)]; };
  if (near) return (i, k, M) => { const q = apply(M, [near.places[k], near.places[k + 1], near.places[k + 2]]); return laid(q, q[2] + 1); };
  return (i) => { const x = uv[2 * i], y = uv[2 * i + 1], r = x * x + y * y, q = apply(shape.view, [2 * x, 2 * y, 1 + r]); return laid(q, q[2] + 1 - r); };
}
function take({ frame, size, fine, ink }) {
  const { shape, near, view } = frame, { uv, tri } = shape.mesh.at(1), at = reader(frame, size, uv, fine), step = 3 * Math.max(1, Math.round(tri.length / 3 / SEEN)), out = [], NONE = [0, 0, 0, 0, 0, 0];
  const add = (list, i, base, M, lens, places = null, toPiece = null) => {
    const c = [list[i], list[i + 1], list[i + 2]];
    out.push(...c, ...c.flatMap((j) => at(j, base + 3 * j, M, lens)), ...(toPiece ? inkUnder(ink, c.map((j) => { const o = base + 3 * j; return apply(toPiece, apply(M, [places[o], places[o + 1], places[o + 2]])); })) : NONE));
  };
  // (until Sun 27 Dec 2026 a figure at rest was judged by the one picture that it has while it moves: oo in the Chain was blurry by the page's count, at 2.7 px to a texel, where the four that it wears are laid for 1.15, fine-coat.js)
  if (fine) { const to = ink && fine.pictures.map(({ from }) => ink.toPiece(from)); for (const p of fine.parts) for (let i = p.first; i < p.first + p.count; i += step) add(fine.tri, i, 3 * p.from, p.read, fine.pictures[p.picture].lens, fine.places, to?.[p.picture]); }
  else if (near) { const to = ink?.toPiece(view); for (const p of near.parts) { const M = mul(view, p.at); for (let i = p.first; i < p.first + p.count; i += step) add(near.tri, i, 3 * p.from, M, 1, near.places, to); } }
  else for (let i = 0; i < tri.length; i += step) add(tri, i, 0, null);
  return Float64Array.from(out);
}
/** The areas by how far a texel is stretched there, eight to an octave from a sixteenth of a pixel on. */
const BINS = 120;
/** So many px of the screen a texel covers, the way it is drawn out most, in the triangle whose two sides are (ux, uy) and (vx, vy) there and have the places at `o` and after it in the picture. 0: it has no width in that. */
function stretched(taken, o, ux, uy, vx, vy) {
  const px = taken[o + 2] - taken[o], py = taken[o + 3] - taken[o + 1], qx = taken[o + 4] - taken[o], qy = taken[o + 5] - taken[o + 1], D = px * qy - py * qx;
  if (!(Math.abs(D) > 1e-12)) return 0;
  const a = (ux * qy - vx * py) / D, b = (vx * px - ux * qx) / D, c = (uy * qy - vy * py) / D, d = (vy * px - uy * qx) / D, s = a * a + b * b + c * c + d * d, det = a * d - b * c;
  return Math.sqrt((s + Math.sqrt(Math.max(0, s * s - 4 * det * det))) / 2);
}
const binOf = (far) => Math.max(0, Math.min(BINS - 1, Math.round(8 * (Math.log2(far) + 4)))), farOf = (bin) => 2 ** (bin / 8 - 4);

export function createPrintMeter() {
  const eye = new Float64Array(16), P = new Float64Array(6), bins = new Float64Array(BINS);
  let taken = new Float64Array(0), of = {}, W0 = 0, H0 = 0, reading = null;
  return (sample, W, H) => {
    if (!sample || !(W > 0 && H > 0 && sample.size > 0)) return null;
    if (sample.lies) return null;
    const { vp, corners, stride, frame, size, fine = null, laid = 0, ink = null } = sample, same = of.shape === frame.shape && of.near === frame.near && of.view === frame.view && of.cell === frame.cell && of.size === size && of.fine === fine && of.piece === ink?.piece && of.side === ink?.side;
    let still = same && of.laid === laid && W === W0 && H === H0;
    for (let i = 0; still && i < 16; i++) still = eye[i] === vp[i];
    if (still) return reading;
    if (!same) { taken = take(sample); of = { shape: frame.shape, near: frame.near, view: frame.view, cell: frame.cell, size, fine, piece: ink?.piece, side: ink?.side }; }
    of.laid = laid; eye.set(vp); W0 = W; H0 = H;
    // (a figure of the disc is laid the other way round: gl3-shaders.js, front)
    const front = isDiscShape(frame.shape.id) ? -1 : 1;
    let all = 0, sum = 0;
    bins.fill(0);
    triangle: for (let t = 0; t < taken.length; t += EACH) {
      for (let c = 0; c < 3; c++) {
        const o = stride * taken[t + c], x = corners[o], y = corners[o + 1], z = corners[o + 2], w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
        if (!(w > 0)) continue triangle;
        P[2 * c] = (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w; P[2 * c + 1] = (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w;
        if (Math.abs(P[2 * c]) > 1 || Math.abs(P[2 * c + 1]) > 1) continue triangle;
      }
      const ux = (P[2] - P[0]) * W / 2, uy = (P[3] - P[1]) * H / 2, vx = (P[4] - P[0]) * W / 2, vy = (P[5] - P[1]) * H / 2, area = front * (ux * vy - uy * vx);
      // (from the picture to the screen, and from the ink)
      const far = area > 0 ? stretched(taken, t + 3, ux, uy, vx, vy) : 0; if (!far) continue;
      const seen = Math.max(far, stretched(taken, t + 9, ux, uy, vx, vy));
      all += area; sum += seen * area; bins[binOf(seen)] += area;
    }
    if (!(all > 0)) return (reading = null);
    let past = 0, k = 0;
    while (k < BINS - 1 && (past += bins[k]) < 0.95 * all) k++;
    return (reading = { ppt: sum / all, worstPpt: Math.max(farOf(k), sum / all) });
  };
}

// ---- the pillow's collars (flat.js, pattern.js)
const copyOf = (m, f, i, j) => [m.pts[f][0] + i * m.v1[0] + j * m.v2[0], m.pts[f][1] + i * m.v1[1] + j * m.v2[1]];
export function sceneFlat(st, R, opts = null) {
  const m = modelOf(st), V = st.view, Vi = invMove(V), at = opts?.at || [0, 0], o = apply(Vi, [at[0], at[1], 1]);
  const coneR = Number.isFinite(opts?.coneR) && opts.coneR > R ? opts.coneR : R;
  const lineR = Number.isFinite(opts?.lineR) && opts.lineR > R ? opts.lineR : R;
  const cones = [], lines = [];
  // lattice coordinates of the picture's centre, and how far to go
  const det = m.v1[0] * m.v2[1] - m.v1[1] * m.v2[0];
  const reach = (rad, v, w) => Math.ceil((rad * Math.hypot(w[0], w[1])) / Math.abs(det)) + 1;      // steps along v to cover a disc of radius rad
  // (pad: how far from its own point a figure comes into the picture, at the most: a tile of the Quotient, corner to corner. No point of a cell lies farther from its lattice point. See sceneEuclid, euclid-scene.js)
  const pad = Math.max(1, Math.hypot((Math.abs(st.tw) + 0.5) * m.L, m.h)), far = Math.max(pad, opts?.reach || 0), na = reach(coneR + far + pad, m.v1, m.v2), nb = reach(coneR + far + pad, m.v2, m.v1);
  const a0 = Math.round((o[0] * m.v2[1] - o[1] * m.v2[0]) / det), b0 = Math.round((m.v1[0] * o[1] - m.v1[1] * o[0]) / det);
  for (let i = a0 - na; i <= a0 + na; i++) for (let j = b0 - nb; j <= b0 + nb; j++) {
    const tx = i * m.v1[0] + j * m.v2[0], ty = i * m.v1[1] + j * m.v2[1];
    for (let f = 0; f < 4; f++) {
      const q = [m.pts[f][0] + tx, m.pts[f][1] + ty, 1];
      if (Math.hypot(q[0] - o[0], q[1] - o[1]) > coneR + far) continue;
      cones.push({ f, T: mul(V, move(tx, ty)), p: apply(V, q) });
    }
  }
  if (st.vis) {
    const dir = [V[0], V[3]];
    const j0 = Math.round(o[1] / m.h);
    const nj = Math.ceil((lineR + 1) / m.h) + 1;
    for (let j = j0 - nj; j <= j0 + nj; j++) {
      // the waists: half-way between the rows of cone points, y = (j + 1/2) h
      const p = apply(V, [o[0], (j + 0.5) * m.h, 1]);
      if (Math.hypot(p[0] - at[0], p[1] - at[1]) <= lineR + 1) lines.push({ c: 1, p, t: dir, step: m.h });
    }
  }
  return { kind: 'E', cones, lines };
}
export function neighboursFlat(st, f, r) {
  const m = modelOf(st), c = m.pts[f], out = [];
  const n = Math.ceil(r / Math.min(m.L / 2, m.h)) + 2;
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (let g = 0; g < 4; g++) {
    const q = copyOf(m, g, i, j), d = Math.hypot(q[0] - c[0], q[1] - c[1]);
    if (d > 1e-9 && d <= r) out.push({ f: g, p: q, d });
  }
  return out;
}
const SAMPLES = 40;
function smooth(poly, order = 1, phi0 = 0, passes = 3) {
  const n = ringCount(order, SAMPLES), rs = raysTo(poly, n, phi0);
  let pts = rs.map((r, k) => { const phi = phi0 + (2 * Math.PI * k) / n; return [r * Math.cos(phi), r * Math.sin(phi)]; });
  for (let p = 0; p < passes; p++) pts = pts.map((c, i) => { const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n]; return [0.25 * a[0] + 0.5 * c[0] + 0.25 * b[0], 0.25 * a[1] + 0.5 * c[1] + 0.25 * b[1]]; });
  return pts;
}
/** The direction to count from: to the nearest other cone point (of equally near ones, the one of the lowest index). */
function countFrom(nbrs) {
  let best = null;
  for (const q of nbrs) if (!best || q.d < best.d - 1e-7 || (Math.abs(q.d - best.d) <= 1e-7 && q.f < best.f)) best = q;
  return best ? Math.atan2(best.u[1], best.u[0]) : 0;
}
/**
 * The collar round the origin of a chart in which straight lines are geodesics (the Klein disc of the hyperbolic
 * plane, or the plane itself), given the other cone points there as { f, u: unit direction, d: distance }.
 * tanhOf maps a distance to the chart's radius (tanh, or the identity). Returns { ring, reach }.
 */
function collarIn(f, nbrs, tanhOf, big, overlap, own = OWN) {
  let ring = [], cell = [];
  for (let a = 0; a < 16; a++) { const t = (2 * Math.PI * a) / 16; ring.push([big * Math.cos(t), big * Math.sin(t)]); cell.push([big * Math.cos(t), big * Math.sin(t)]); }
  for (const q of nbrs) {
    cell = clipHalfPlane(cell, q.u[0], q.u[1], tanhOf(q.d / 2), 0);
    ring = clipHalfPlane(ring, q.u[0], q.u[1], tanhOf(((q.f === f ? Math.min(own, overlap) : overlap) * q.d) / 2), 0);
    if (ring.length < 3 || cell.length < 3) break;
  }
  let reach = 0;
  for (const v of cell) reach = Math.max(reach, Math.hypot(v[0], v[1]));
  return { ring, reach };
}

/** How far a convex polygon round the origin lies in each of n evenly spaced directions, counted from phi0. */
function raysTo(poly, n, phi0) {
  const m = poly.length, rs = new Array(n).fill(0);
  if (m < 3) return rs;
  for (let k = 0; k < n; k++) {
    const phi = phi0 + (2 * Math.PI * k) / n, dx = Math.cos(phi), dy = Math.sin(phi);
    let best = Infinity;
    for (let i = 0; i < m; i++) {
      const a = poly[i], b = poly[(i + 1) % m], ex = b[0] - a[0], ey = b[1] - a[1], den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-14) continue;
      const t = (a[0] * ey - a[1] * ex) / den, u = (a[0] * dy - a[1] * dx) / den;
      if (t > 0 && u >= -1e-9 && u <= 1 + 1e-9 && t < best) best = t;
    }
    rs[k] = Number.isFinite(best) ? best : 0;
  }
  return rs;
}
/** A closed run of numbers, blurred by the variance v (in steps squared), as `soften` in rims does. */
function softenRing(rs, v, fast = false) {
  return !(v > 0) ? rs : softenArr(rs, v, fast);
}
/** The rays a cone point of the flat model has, for the other prints (the mail keeps its 40 points). */
const RING_FLAT = 72;
export function collarsE(model, overlap, starts, opts = {}) {
  const { st } = model, m = modelOf(st), out = [], fast = !!opts.fast;
  for (let f = 0; f < 4; f++) {
    const c = m.pts[f], nbrs = neighboursFlat(st, f, 3 * Math.max(m.L, m.h * 2)).map((q) => ({ f: q.f, u: [(q.p[0] - c[0]) / q.d, (q.p[1] - c[1]) / q.d], d: q.d })).sort((a, b) => a.d - b.d);
    const got = collarIn(f, nbrs, (x) => x, 50, overlap, opts.own);
    if (opts.make) {
      // (the cell as measured, for the other prints: see `rims`)
      const n = fast ? Math.max(24, RING_FLAT >> 1) : RING_FLAT, w = (2 * Math.PI) / n, phi0 = starts ? starts[f] || 0 : countFrom(nbrs);
      out.push(opts.make({ kind: 'cone', key: 'f' + f, order: 2, n, open: false, rs: raysTo(got.ring, n, phi0), round: (a) => (opts.raw ? a : softenRing(a, ((ROUND * n) / (2 * Math.PI)) ** 2, fast)), gap: (r) => w * r, reach: (r) => r,
        pt: (k, r) => { const phi = phi0 + w * k; return [c[0] + r * Math.cos(phi), c[1] + r * Math.sin(phi), 1]; } }));
      continue;
    }
    // (the ring's points are counted from the direction the cone point's comma is turned to, when the page gives it:
    // counted from the nearest other cone point they were dealt out anew whenever another one became the nearest,
    // and the ring's corners shifted at a stroke)
    const ring = smooth(got.ring, 2, starts ? starts[f] || 0 : countFrom(nbrs)).map(([u, v]) => [c[0] + u, c[1] + v, 1]);
    // (room: half the way to the nearest other cone point, and to the nearest copy of this one: what its ribbon's
    // width is taken from, as in rims)
    let oth = Infinity, own = Infinity;
    for (const q of nbrs) { if (q.f === f) { if (q.d / 2 < own) own = q.d / 2; } else if (q.d / 2 < oth) oth = q.d / 2; }
    ring.room = { oth, own };
    out.push(ring);
  }
  Object.defineProperty(out, 'fast', { value: !!(opts && opts.fast), enumerable: false, configurable: true, writable: true });
  return out;
}

// ---- what lies round a feature of another flat surface, and how far a ray goes among it (euclid-collars.js)
const RMAX = 5, TAU = 2 * Math.PI;
export function gatherNeighbors(m, F0, selfFeature, selfKind, rad) {
  const Fi = invE(F0);
  const o = [F0[2], F0[5]];
  const { a0, na, b0, nb } = latticeRange(m, o, rad);
  const pts = [], lines = [];
  const seenL = new Set();

  for (let i = a0 - na; i <= a0 + na; i++) {
    for (let j = b0 - nb; j <= b0 + nb; j++) {
      const tx = i * m.v1[0] + (m.v2 ? j * m.v2[0] : 0);
      const ty = i * m.v1[1] + (m.v2 ? j * m.v2[1] : 0);

      for (const s of m.pointSites) {
        const q = apply(Fi, [s.x + tx, s.y + ty, 1]);
        const d2 = q[0] * q[0] + q[1] * q[1];
        if (d2 > rad * rad) continue;
        if (selfKind === 'point' && d2 < 1e-10) continue;
        pts.push({ x: q[0], y: q[1], own: s.f === selfFeature });
      }

      for (const b of m.bandSites) {
        // Each band site represents the straight line passing through (b.x + tx, b.y + ty) with tangent (cos b.ang, sin b.ang).
        // Deduplicate identical lines (since two-sided bands share the same line!).
        const p1 = apply(Fi, [b.x + tx, b.y + ty, 1]);
        const ca = Math.cos(b.ang), sa = Math.sin(b.ang);
        let dx = Fi[0] * ca + Fi[1] * sa, dy = Fi[3] * ca + Fi[4] * sa;
        const dl = Math.hypot(dx, dy) || 1;
        dx /= dl; dy /= dl;
        // Normal n pointing toward the origin (or +y if through origin)
        let nx = -dy, ny = dx;
        let off = nx * p1[0] + ny * p1[1];
        if (off < -1e-9 || (Math.abs(off) <= 1e-9 && (ny < -1e-9 || (Math.abs(ny) <= 1e-9 && nx < 0)))) {
          nx = -nx; ny = -ny; off = -off;
        }
        // Ignore the feature's own base line (y = 0 in local band frame)
        if (selfKind === 'band' && Math.abs(off) < 1e-7 && Math.abs(nx) < 1e-7 && b.f === selfFeature) continue;
        if (off > rad) continue;
        const lKey = `${b.f}:${Math.round(nx * 1e4)},${Math.round(ny * 1e4)},${Math.round(off * 1e4)}`;
        if (seenL.has(lKey)) continue;
        seenL.add(lKey);
        lines.push({ nx, ny, c: off, own: b.f === selfFeature });
      }
    }
  }
  return { pts, lines };
}
export function rayDistance(ax, ay, vx, vy, pts, lines) {
  let rOwn = RMAX, rOth = RMAX;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], dx = p.x - ax, dy = p.y - ay;
    const B = dx * vx + dy * vy;
    if (!(B > 1e-9)) continue;
    const r = (dx * dx + dy * dy) / (2 * B);
    if (p.own) { if (r < rOwn) rOwn = r; } else { if (r < rOth) rOth = r; }
  }
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    // Signed distance from (ax, ay) to line ln: d = c - (nx*ax + ny*ay) (or flipped so d >= 0)
    let nx = ln.nx, ny = ln.ny, d = ln.c - (nx * ax + ny * ay);
    if (d < 0) { nx = -nx; ny = -ny; d = -d; }
    // Ray point (ax + r vx, ay + r vy) has distance |d - r*(nx*vx + ny*vy)| to the line.
    // Equidistant from foot (distance r) when d - r*(nx*vx + ny*vy) = r => r = d / (1 + nx*vx + ny*vy).
    const D = 1 + nx * vx + ny * vy;
    if (!(D > 1e-9)) continue;
    const r = d < 1e-12 ? 0 : d / D;
    if (ln.own) { if (r < rOwn) rOwn = r; } else { if (r < rOth) rOth = r; }
  }
  return [rOwn, rOth];
}
export function voronoiPolyE(pts, hold, overlap, big) {
  let poly = [];
  for (let i = 0; i < 16; i++) {
    const a = (TAU * i) / 16;
    poly.push([big * Math.cos(a), big * Math.sin(a)]);
  }
  const sorted = pts.slice().sort((a, b) => (a.x * a.x + a.y * a.y) - (b.x * b.x + b.y * b.y));
  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i], d = Math.hypot(p.x, p.y);
    if (!(d > 1e-9)) continue;
    poly = clipHalfPlane(poly, p.x / d, p.y / d, ((p.own ? hold : overlap) * d) / 2, 0);
    if (poly.length < 3) break;
  }
  // Each corner once. Where the walls of three neighbours meet in one point (a square cell on 442, a hexagon's on 632) the last of them cuts a hair off that corner or nothing, as the last digits have it, and a
  // side of no length left that corner sharp: until Thu 24 Dec 2026 a stone about a centre of order 4 had one round corner, or three, and no two copies of a tile the same stones.
  return poly.filter(([x, y], i) => { const [a, b] = poly[(i + poly.length - 1) % poly.length]; return Math.hypot(x - a, y - b) > 1e-6 * big; });
}

// ---- a rail or a cord of the figure, as a mesh (gl3-mesh.js)
const perp3 = (a) => safeNorm(cross(a, Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]), [1, 0, 0]);
function triGrid(G, base, rows, cols, closedU = false, closedV = false, flip = false) {
  const maxI = closedU ? rows : rows - 1;
  const maxJ = closedV ? cols : cols - 1;
  for (let i = 0; i < maxI; i++) {
    const i1 = closedU ? (i + 1) % rows : i + 1;
    for (let j = 0; j < maxJ; j++) {
      const j1 = closedV ? (j + 1) % cols : j + 1;
      const p00 = base + i * cols + j, p01 = base + i * cols + j1;
      const p10 = base + i1 * cols + j, p11 = base + i1 * cols + j1;
      if (flip) { G.tri(p00, p01, p10); G.tri(p01, p11, p10); }
      else { G.tri(p00, p10, p01); G.tri(p01, p10, p11); }
    }
  }
}
export function extrudeCurve(G, rawPts, closed, r, col, sides = 8, left = null) {
  // (r: one thickness, or one for every point of rawPts: a mirror thins along an open end. left: how much of it is
  // left to see at each point: it fades there)
  const pts = [], rs = Array.isArray(r) ? [] : null, ls = left ? [] : null;
  for (let qi = 0; qi < rawPts.length; qi++) {
    const q = rawPts[qi];
    if (!pts.length || Math.hypot(q[0] - pts[pts.length - 1][0], q[1] - pts[pts.length - 1][1], q[2] - pts[pts.length - 1][2]) > 1e-6) { pts.push(q); if (rs) rs.push(r[qi]); if (ls) ls.push(left[qi]); }
  }
  if (closed && pts.length > 2) {
    const first = pts[0], last = pts[pts.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1], first[2] - last[2]) < 1e-6) pts.pop();
  }
  const n = pts.length;
  if (n < 2) return;
  const T = [];
  for (let i = 0; i < n; i++) {
    const a = closed ? pts[(i + n - 1) % n] : pts[Math.max(0, i - 1)];
    const b = closed ? pts[(i + 1) % n] : pts[Math.min(n - 1, i + 1)];
    T.push(safeNorm(sub(b, a), [1, 0, 0]));
  }
  const rings = n + (closed ? 1 : 0), N = [perp3(T[0])];
  for (let i = 1; i < rings; i++) { const tg = T[i % n], from = N[i - 1]; N.push(safeNorm(sub(from, scale(tg, dot(from, tg))), perp3(tg))); }
  // (carried once round a closed line, a frame comes home turned, by up to half a side of the tube: it stood open there, and one saw through. The turn is taken back evenly on the way)
  const side = (2 * Math.PI) / sides, turned = closed ? Math.atan2(dot(cross(N[0], N[n]), T[0]), dot(N[0], N[n])) : 0, back = turned - side * Math.round(turned / side);
  G.room(rings * sides, (rings - 1) * sides * 6);
  const base = G.pn();
  const { cs: csTab, sn: snTab } = sectorTable(sides);
  const c4 = [col[0], col[1], col[2], 1];
  for (let i = 0; i < rings; i++) {
    const k = i % n, tg = T[k];
    if (ls) c4[3] = ls[k];
    let nv = N[i], bv = safeNorm(cross(tg, nv), perp3(tg));
    if (back) { const a = (-back * i) / n, c = Math.cos(a), s = Math.sin(a), x = nv; nv = [c * x[0] + s * bv[0], c * x[1] + s * bv[1], c * x[2] + s * bv[2]]; bv = [c * bv[0] - s * x[0], c * bv[1] - s * x[1], c * bv[2] - s * x[2]]; }
    const p = pts[k], rk = rs ? rs[k] : r;
    for (let j = 0; j < sides; j++) {
      const cs = csTab[j], sn = snTab[j];
      const u = [nv[0] * cs + bv[0] * sn, nv[1] * cs + bv[1] * sn, nv[2] * cs + bv[2] * sn];
      G.put([p[0] + u[0] * rk, p[1] + u[1] * rk, p[2] + u[2] * rk], u, c4, 0, 3);
    }
  }
  triGrid(G, base, rings, sides, false, true, true);
}
