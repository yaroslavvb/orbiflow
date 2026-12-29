// sphere-cube-faces.js — a ribbon, a disc, a polygon and a mark of the round scene, laid on the six faces of the
// cube map (as paths of a 2D canvas) or on the ball itself (as triangles, for the finer patch of a zoom).

import { markShape, markBadge, markGrown, marked, isRingOrder, MARK_FILL, MARK_BADGE_R, LIT_INK, LIT_RIM } from './marks.js';
import { apply3, cross3, dot3, mix3, norm3 } from './gl-math.js';
import { earClip2D, signedArea2 } from './chain-gl-geom.js';
import { halve } from './smooth.js';
import { isFlipT3 } from './sphere-draw.js';
import { appendSphereMark } from './sphere-marks.js';

const TAU = 2 * Math.PI;

// ---- Exact OpenGL ES 3.0 Cubemap Face Convention (Table 8.19, UNPACK_FLIP_Y_WEBGL = false) ----
export const CUBE_FACES = [
  { key: '+X', F: [1, 0, 0],  R: [0, 0, -1], D: [0, -1, 0] },
  { key: '-X', F: [-1, 0, 0], R: [0, 0, 1],  D: [0, -1, 0] },
  { key: '+Y', F: [0, 1, 0],  R: [1, 0, 0],  D: [0, 0, 1] },
  { key: '-Y', F: [0, -1, 0], R: [1, 0, 0],  D: [0, 0, -1] },
  { key: '+Z', F: [0, 0, 1],  R: [1, 0, 0],  D: [0, -1, 0] },
  { key: '-Z', F: [0, 0, -1], R: [-1, 0, 0], D: [0, -1, 0] },
];

// ---- Reusable typed scratch buffers for zero-GC cubemap baking ----
let _sCap = 256;
let _wPx = new Float64Array(_sCap), _wPy = new Float64Array(_sCap), _wPz = new Float64Array(_sCap);
let _wNx = new Float64Array(_sCap), _wNy = new Float64Array(_sCap), _wNz = new Float64Array(_sCap);
let _lX = new Float64Array(_sCap), _lY = new Float64Array(_sCap);
let _rX = new Float64Array(_sCap), _rY = new Float64Array(_sCap);

// Separate scratch buffers for traceFacePoly so emitClippedSeg / traceFaceSphereDisc called from
// inside traceLoadedRibbon NEVER clobber the active ribbon buffers (_wPx/_wPy/_wPz/_wNx).
let _fpCap = 256;
let _fpPx = new Float64Array(_fpCap), _fpPy = new Float64Array(_fpCap), _fpPz = new Float64Array(_fpCap);
let _fpD = new Float64Array(_fpCap);
let _pXs = new Float64Array(_fpCap), _pYs = new Float64Array(_fpCap);

function ensureBakeScratch(n) {
  if (n <= _sCap) return;
  _sCap = Math.max(n + 64, _sCap * 2);
  _wPx = new Float64Array(_sCap); _wPy = new Float64Array(_sCap); _wPz = new Float64Array(_sCap);
  _wNx = new Float64Array(_sCap); _wNy = new Float64Array(_sCap); _wNz = new Float64Array(_sCap);
  _lX = new Float64Array(_sCap); _lY = new Float64Array(_sCap);
  _rX = new Float64Array(_sCap); _rY = new Float64Array(_sCap);
}

function ensurePolyScratch(n) {
  if (n <= _fpCap) return;
  _fpCap = Math.max(n + 64, _fpCap * 2);
  _fpPx = new Float64Array(_fpCap); _fpPy = new Float64Array(_fpCap); _fpPz = new Float64Array(_fpCap);
  _fpD = new Float64Array(_fpCap);
  _pXs = new Float64Array(_fpCap); _pYs = new Float64Array(_fpCap);
}

// ---- Precomputed Canonical S^2 Ribbon Geometry ----

const RIBBON_CLIP = 0.30;
// A cubemap face covers dot(p, F) >= 1/sqrt(3) (~0.577), with clip margin at 0.30 (~72.5 deg).
// A spherical cap of angular radius `ang` around center C can touch a face only if
// dot(C, F) >= cos(min(pi, acos(0.28) + ang)).
const ACOS_FACE_CLIP = Math.acos(0.28);

/** How far q lies from the great circle through a and b, in radians. */
function offArc(a, b, q) {
  const n = cross3(a, b), l = Math.hypot(...n);
  return l > 1e-9 ? Math.abs(dot3(n, q)) / l : 0;
}

/**
 * Smoothly subdivide a polyline/polygon on S^2 using 4-point spherical Catmull-Rom Hermite
 * interpolation while preserving genuine corners (> ~35 deg turn). Keeps curves razor-smooth
 * even at z = 8 (> 10,000 px virtual globe diameter) without faceting RING_N = 72 chords.
 * `within`: a piece that stands farther than that from the curve, in radians, is halved until it does not (smooth.js, halve); 0: they are as they are.
 */
export function subdivideSphereSmooth(pts, closed, maxChord = 0.020, within = 0) {
  if (!pts || pts.length < 2) return pts;
  const srcLen = pts.length;
  const segCount = closed ? srcLen : srcLen - 1;
  if (srcLen < 4) {
    const sub = [];
    for (let i = 0; i < segCount; i++) {
      const a = pts[i], b = pts[(i + 1) % srcLen];
      const ch = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const steps = ch > 0.14 ? Math.min(12, Math.ceil(ch / 0.14)) : 1;
      for (let s = 0; s < steps; s++) {
        if (s === 0) sub.push(a);
        else sub.push(norm3(mix3(a, b, s / steps)));
      }
    }
    if (!closed) sub.push(pts[srcLen - 1]);
    return sub;
  }
  const sub = [];
  for (let i = 0; i < segCount; i++) {
    const p0 = closed ? pts[(i + srcLen - 1) % srcLen] : pts[Math.max(0, i - 1)];
    const a = pts[i];
    const b = pts[(i + 1) % srcLen];
    const p3 = closed ? pts[(i + 2) % srcLen] : pts[Math.min(srcLen - 1, i + 2)];
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const ch = Math.hypot(dx, dy, dz);
    const steps = ch > maxChord ? Math.min(14, Math.ceil(ch / maxChord)) : 1;
    if (steps <= 1 && !(within > 0)) {
      sub.push(a);
      continue;
    }
    const invCh = 1 / Math.max(1e-9, ch);
    const ux = dx * invCh, uy = dy * invCh, uz = dz * invCh;

    const p0x = a[0] - p0[0], p0y = a[1] - p0[1], p0z = a[2] - p0[2];
    const ch0 = Math.hypot(p0x, p0y, p0z);
    let sharpA = ch0 <= 1e-7;
    if (!sharpA) {
      const cosA = (p0x * ux + p0y * uy + p0z * uz) / ch0;
      if (cosA < 0.82) sharpA = true;
    }

    const p3x = p3[0] - b[0], p3y = p3[1] - b[1], p3z = p3[2] - b[2];
    const ch3 = Math.hypot(p3x, p3y, p3z);
    let sharpB = ch3 <= 1e-7;
    if (!sharpB) {
      const cosB = (ux * p3x + uy * p3y + uz * p3z) / ch3;
      if (cosB < 0.82) sharpB = true;
    }

    let m1x, m1y, m1z, m2x, m2y, m2z;
    if (sharpA) {
      m1x = dx; m1y = dy; m1z = dz;
    } else {
      const sc1 = ch / Math.max(ch, 0.5 * (ch0 + ch));
      m1x = 0.5 * (b[0] - p0[0]) * sc1;
      m1y = 0.5 * (b[1] - p0[1]) * sc1;
      m1z = 0.5 * (b[2] - p0[2]) * sc1;
    }
    const d1 = m1x * a[0] + m1y * a[1] + m1z * a[2];
    m1x -= d1 * a[0]; m1y -= d1 * a[1]; m1z -= d1 * a[2];

    if (sharpB) {
      m2x = dx; m2y = dy; m2z = dz;
    } else {
      const sc2 = ch / Math.max(ch, 0.5 * (ch + ch3));
      m2x = 0.5 * (p3[0] - a[0]) * sc2;
      m2y = 0.5 * (p3[1] - a[1]) * sc2;
      m2z = 0.5 * (p3[2] - a[2]) * sc2;
    }
    const d2 = m2x * b[0] + m2y * b[1] + m2z * b[2];
    m2x -= d2 * b[0]; m2y -= d2 * b[1]; m2z -= d2 * b[2];

    const at = (t) => {
      const t2 = t * t, t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;
      return norm3([
        h00 * a[0] + h10 * m1x + h01 * b[0] + h11 * m2x,
        h00 * a[1] + h10 * m1y + h01 * b[1] + h11 * m2y,
        h00 * a[2] + h10 * m1z + h01 * b[2] + h11 * m2z,
      ]);
    };
    for (let s = 0, q = a; s < steps; s++) {
      const next = s + 1 < steps ? at((s + 1) / steps) : b;
      sub.push(q);
      if (within > 0) halve(sub, [], at, offArc, within, q, next, s / steps, (s + 1) / steps);
      q = next;
    }
  }
  if (!closed) sub.push(pts[srcLen - 1]);
  return sub;
}

export function subdivideSphereQuadratic(pts, steps = 5) {
  if (!pts || pts.length < 4) return pts;
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const prev = i === 0 ? n - 1 : i - 1;
    const next = i + 1 === n ? 0 : i + 1;
    const ax = 0.5 * (pts[prev][0] + pts[i][0]), ay = 0.5 * (pts[prev][1] + pts[i][1]), az = 0.5 * (pts[prev][2] + pts[i][2]);
    const cx = pts[i][0], cy = pts[i][1], cz = pts[i][2];
    const ex = 0.5 * (pts[i][0] + pts[next][0]), ey = 0.5 * (pts[i][1] + pts[next][1]), ez = 0.5 * (pts[i][2] + pts[next][2]);
    for (let s = 0; s < steps; s++) {
      const t = s / steps, it = 1 - t;
      const w0 = it * it, w1 = 2 * it * t, w2 = t * t;
      out.push(norm3([w0 * ax + w1 * cx + w2 * ex, w0 * ay + w1 * cy + w2 * ey, w0 * az + w1 * cz + w2 * ez]));
    }
  }
  return out;
}

/**
 * Precompute subdivided unit-sphere centerline (px,py,pz), unit transverse normal (nx,ny,nz),
 * and bounding spherical cap (cx,cy,cz,ang) ONCE for a polyline on S^2.
 * Orthogonal transforms T in O(3) map both p and n linearly with zero re-subdivision or trig!
 */
export function buildBaseRibbon(pts, closed, within = 0) {
  if (!pts || pts.length < 2) return null;
  const sub = subdivideSphereSmooth(pts, closed, 0.020, within);
  const m = sub.length;
  if (m < 2) return null;

  const px = new Float64Array(m), py = new Float64Array(m), pz = new Float64Array(m);
  const nx = new Float64Array(m), ny = new Float64Array(m), nz = new Float64Array(m);
  let sx = 0, sy = 0, sz = 0;

  for (let i = 0; i < m; i++) {
    const p = sub[i];
    const x = p[0], y = p[1], z = p[2];
    px[i] = x; py[i] = y; pz[i] = z;
    sx += x; sy += y; sz += z;

    const prev = i > 0 ? sub[i - 1] : (closed ? sub[m - 1] : p);
    const next = i + 1 < m ? sub[i + 1] : (closed ? sub[0] : p);
    let tx = next[0] - prev[0], ty = next[1] - prev[1], tz = next[2] - prev[2];
    const dtp = tx * x + ty * y + tz * z;
    tx -= dtp * x; ty -= dtp * y; tz -= dtp * z;
    let tl = Math.hypot(tx, ty, tz);
    if (!(tl > 1e-8)) {
      if (Math.abs(z) < 0.9) { tx = -y; ty = x; tz = 0; }
      else { tx = 0; ty = z; tz = -y; }
      tl = Math.hypot(tx, ty, tz) || 1;
    }
    tx /= tl; ty /= tl; tz /= tl;
    nx[i] = y * tz - z * ty;
    ny[i] = z * tx - x * tz;
    nz[i] = x * ty - y * tx;
  }

  // Bounding spherical cap around centroid (if centroid is near zero, e.g. great circle, disable culling)
  const sl = Math.hypot(sx, sy, sz);
  let cx = 0, cy = 0, cz = 1, boundAng = Math.PI;
  if (sl > 1e-4 * m) {
    cx = sx / sl; cy = sy / sl; cz = sz / sl;
    let minDot = 1;
    for (let i = 0; i < m; i++) {
      const d = px[i] * cx + py[i] * cy + pz[i] * cz;
      if (d < minDot) minDot = d;
    }
    boundAng = Math.acos(Math.max(-1, Math.min(1, minDot)));
  }

  return { m, closed, px, py, pz, nx, ny, nz, cx, cy, cz, boundAng };
}

/** O(1) spherical cap test: can a ribbon of center (cx,cy,cz) & radius (boundAng + pad) touch `face`? */
export function capHitsFace(cx, cy, cz, boundAng, padAng, face) {
  const tot = ACOS_FACE_CLIP + boundAng + padAng;
  if (tot >= Math.PI) return true;
  const F = face.F;
  return cx * F[0] + cy * F[1] + cz * F[2] >= Math.cos(tot);
}

// ---- Gnomonic Cubemap Face Geometry Helpers ----

/**
 * Project a 3D unit-sphere closed polygon onto a cubemap face (clipping against dot(p, F) >= 0.28).
 */
export function traceFacePoly(path, pts, M, face, S, round = false) {
  if (!pts || pts.length < 3) return false;
  const m = pts.length;
  const F = face.F, R = face.R, D = face.D;
  const F0 = F[0], F1 = F[1], F2 = F[2];
  const R0 = R[0], R1 = R[1], R2 = R[2];
  const D0 = D[0], D1 = D[1], D2 = D[2];
  const CLIP = 0.28;

  ensurePolyScratch(m + 8);
  let anyIn = false, allIn = true;
  const m0 = M ? M[0] : 0, m1 = M ? M[1] : 0, m2 = M ? M[2] : 0;
  const m3 = M ? M[3] : 0, m4 = M ? M[4] : 0, m5 = M ? M[5] : 0;
  const m6 = M ? M[6] : 0, m7 = M ? M[7] : 0, m8 = M ? M[8] : 0;

  for (let i = 0; i < m; i++) {
    const q = pts[i];
    let x, y, z;
    if (M) {
      x = m0 * q[0] + m1 * q[1] + m2 * q[2];
      y = m3 * q[0] + m4 * q[1] + m5 * q[2];
      z = m6 * q[0] + m7 * q[1] + m8 * q[2];
    } else {
      x = q[0]; y = q[1]; z = q[2];
    }
    const d = x * F0 + y * F1 + z * F2;
    _fpPx[i] = x; _fpPy[i] = y; _fpPz[i] = z; _fpD[i] = d;
    if (d >= CLIP) anyIn = true; else allIn = false;
  }
  if (!anyIn) return false;

  const halfS = 0.5 * S;
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  let n = 0;

  if (allIn) {
    n = m;
    for (let i = 0; i < m; i++) {
      const invZ = 1 / _fpD[i];
      const u = (_fpPx[i] * R0 + _fpPy[i] * R1 + _fpPz[i] * R2) * invZ;
      const v = (_fpPx[i] * D0 + _fpPy[i] * D1 + _fpPz[i] * D2) * invZ;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
      _pXs[i] = halfS * (1 + u);
      _pYs[i] = halfS * (1 + v);
    }
  } else {
    const pushPt = (x, y, z, d) => {
      const invZ = 1 / d;
      const u = (x * R0 + y * R1 + z * R2) * invZ;
      const v = (x * D0 + y * D1 + z * D2) * invZ;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
      _pXs[n] = halfS * (1 + u);
      _pYs[n] = halfS * (1 + v);
      n++;
    };
    for (let i = 0; i < m; i++) {
      const ni = i + 1 === m ? 0 : i + 1;
      const dA = _fpD[i], dB = _fpD[ni];
      const inA = dA >= CLIP, inB = dB >= CLIP;
      if (inA) pushPt(_fpPx[i], _fpPy[i], _fpPz[i], dA);
      if (inA !== inB) {
        const t = (CLIP - dA) / (dB - dA);
        pushPt(
          _fpPx[i] + t * (_fpPx[ni] - _fpPx[i]),
          _fpPy[i] + t * (_fpPy[ni] - _fpPy[i]),
          _fpPz[i] + t * (_fpPz[ni] - _fpPz[i]),
          CLIP,
        );
      }
    }
    if (n < 3) return false;
  }

  if (maxU < -1.08 || minU > 1.08 || maxV < -1.08 || minV > 1.08) return false;

  if (round && allIn && n >= 4) {
    path.moveTo(0.5 * (_pXs[n - 1] + _pXs[0]), 0.5 * (_pYs[n - 1] + _pYs[0]));
    for (let i = 0; i < n; i++) {
      const ni = i + 1 === n ? 0 : i + 1;
      path.quadraticCurveTo(_pXs[i], _pYs[i], 0.5 * (_pXs[i] + _pXs[ni]), 0.5 * (_pYs[i] + _pYs[ni]));
    }
    path.closePath();
    return true;
  }

  path.moveTo(_pXs[0], _pYs[0]);
  for (let i = 1; i < n; i++) path.lineTo(_pXs[i], _pYs[i]);
  path.closePath();
  return true;
}

/**
 * Transform a precomputed base ribbon by optional orthogonal matrix M into the scratch buffers
 * (_wPx/y/z, _wNx/y/z). Call ONCE per (copy, face), then trace 1 or more half-widths (e.g. border + body)!
 */
export function loadRibbonWorld(base, M) {
  const m = base.m;
  ensureBakeScratch(m + 8);
  const bPx = base.px, bPy = base.py, bPz = base.pz;
  const bNx = base.nx, bNy = base.ny, bNz = base.nz;
  if (!M) {
    for (let i = 0; i < m; i++) {
      _wPx[i] = bPx[i]; _wPy[i] = bPy[i]; _wPz[i] = bPz[i];
      _wNx[i] = bNx[i]; _wNy[i] = bNy[i]; _wNz[i] = bNz[i];
    }
    return m;
  }
  const flipOrder = isFlipT3(M);
  const m0 = M[0], m1 = M[1], m2 = M[2];
  const m3 = M[3], m4 = M[4], m5 = M[5];
  const m6 = M[6], m7 = M[7], m8 = M[8];
  for (let i = 0; i < m; i++) {
    const outIdx = flipOrder ? m - 1 - i : i;
    const x = bPx[i], y = bPy[i], z = bPz[i];
    _wPx[outIdx] = m0 * x + m1 * y + m2 * z;
    _wPy[outIdx] = m3 * x + m4 * y + m5 * z;
    _wPz[outIdx] = m6 * x + m7 * y + m8 * z;
    const nx = bNx[i], ny = bNy[i], nz = bNz[i];
    _wNx[outIdx] = m0 * nx + m1 * ny + m2 * nz;
    _wNy[outIdx] = m3 * nx + m4 * ny + m5 * nz;
    _wNz[outIdx] = m6 * nx + m7 * ny + m8 * nz;
  }
  return m;
}

/** Two unit directions square to the unit vector (cx, cy, cz) and to each other: [e1x, e1y, e1z, e2x, e2y, e2z]. */
function tangentFrame(cx, cy, cz) {
  let e1x, e1y, e1z;
  if (Math.abs(cz) < 0.9) { e1x = -cy; e1y = cx; e1z = 0; }
  else { e1x = 0; e1y = cz; e1z = -cy; }
  const l1 = Math.hypot(e1x, e1y, e1z) || 1;
  e1x /= l1; e1y /= l1; e1z /= l1;
  return [e1x, e1y, e1z, cy * e1z - cz * e1y, cz * e1x - cx * e1z, cx * e1y - cy * e1x];
}

/** Draw a small spherical cap (disc of angular radius `angRad`) onto a cubemap face. */
function traceFaceSphereDisc(path, cx, cy, cz, angRad, face, S, segs = 10) {
  const F = face.F;
  if (cx * F[0] + cy * F[1] + cz * F[2] < RIBBON_CLIP) return false;
  const [e1x, e1y, e1z, e2x, e2y, e2z] = tangentFrame(cx, cy, cz);
  const c = Math.cos(angRad), s = Math.sin(angRad);
  const poly = new Array(segs);
  for (let i = 0; i < segs; i++) {
    const a = (TAU * i) / segs;
    const ca = Math.cos(a), sa = Math.sin(a);
    poly[i] = [
      c * cx + s * (ca * e1x + sa * e2x),
      c * cy + s * (ca * e1y + sa * e2y),
      c * cz + s * (ca * e1z + sa * e2z),
    ];
  }
  return traceFacePoly(path, poly, null, face, S, false);
}

/**
 * Emit a uniform-angular-width spherical ribbon already loaded into (_wPx/y/z, _wNx/y/z) onto `path`.
 * Fast path (all vertices inside z >= CLIP): emits 1–2 continuous rail subpaths instead of m quads!
 * Boundary-crossing path (great circles / edge straddlers): emits continuous clipped runs!
 */
export function traceLoadedRibbon(path, m, closed, halfAng, face, S, roundCaps = false) {
  if (m < 2 || !(halfAng > 0)) return false;
  const F = face.F, R = face.R, D = face.D;
  const F0 = F[0], F1 = F[1], F2 = F[2];
  const R0 = R[0], R1 = R[1], R2 = R[2];
  const D0 = D[0], D1 = D[1], D2 = D[2];
  const cosH = Math.cos(halfAng), sinH = Math.sin(halfAng);
  const halfS = 0.5 * S;

  let anyIn = false, allIn = true;
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;

  for (let i = 0; i < m; i++) {
    const px = _wPx[i], py = _wPy[i], pz = _wPz[i];
    const nx = _wNx[i], ny = _wNy[i], nz = _wNz[i];
    const lx = cosH * px + sinH * nx, ly = cosH * py + sinH * ny, lz = cosH * pz + sinH * nz;
    const rx = cosH * px - sinH * nx, ry = cosH * py - sinH * ny, rz = cosH * pz - sinH * nz;
    const zL = lx * F0 + ly * F1 + lz * F2;
    const zR = rx * F0 + ry * F1 + rz * F2;
    if (zL >= RIBBON_CLIP && zR >= RIBBON_CLIP) {
      anyIn = true;
      const invL = 1 / zL, invR = 1 / zR;
      const uL = (lx * R0 + ly * R1 + lz * R2) * invL;
      const vL = (lx * D0 + ly * D1 + lz * D2) * invL;
      const uR = (rx * R0 + ry * R1 + rz * R2) * invR;
      const vR = (rx * D0 + ry * D1 + rz * D2) * invR;
      if (uL < minU) minU = uL; if (uL > maxU) maxU = uL;
      if (uR < minU) minU = uR; if (uR > maxU) maxU = uR;
      if (vL < minV) minV = vL; if (vL > maxV) maxV = vL;
      if (vR < minV) minV = vR; if (vR > maxV) maxV = vR;
      _lX[i] = halfS * (1 + uL); _lY[i] = halfS * (1 + vL);
      _rX[i] = halfS * (1 + uR); _rY[i] = halfS * (1 + vR);
    } else {
      allIn = false;
      if (zL >= RIBBON_CLIP - 0.12 || zR >= RIBBON_CLIP - 0.12) anyIn = true;
      _lX[i] = NaN;
    }
  }

  if (!anyIn) return false;

  // Fast continuous 2-rail path (~95% of all collars/pebbles/rings/ripples/segments)
  if (allIn) {
    if (maxU < -1.08 || minU > 1.08 || maxV < -1.08 || minV > 1.08) return false;
    if (closed) {
      path.moveTo(_lX[0], _lY[0]);
      for (let i = 1; i < m; i++) path.lineTo(_lX[i], _lY[i]);
      path.closePath();
      path.moveTo(_rX[m - 1], _rY[m - 1]);
      for (let i = m - 2; i >= 0; i--) path.lineTo(_rX[i], _rY[i]);
      path.closePath();
    } else {
      path.moveTo(_lX[0], _lY[0]);
      for (let i = 1; i < m; i++) path.lineTo(_lX[i], _lY[i]);
      for (let i = m - 1; i >= 0; i--) path.lineTo(_rX[i], _rY[i]);
      path.closePath();
    }
    if (roundCaps && !closed) {
      traceFaceSphereDisc(path, _wPx[0], _wPy[0], _wPz[0], halfAng, face, S, 10);
      traceFaceSphereDisc(path, _wPx[m - 1], _wPy[m - 1], _wPz[m - 1], halfAng, face, S, 10);
    }
    return true;
  }

  // Straddling path (great circles & ribbons crossing z = RIBBON_CLIP):
  // Emit contiguous runs of in-bounds vertices as ONE strip polygon per run, plus clipped edge quads at cut ends.
  let drew = false;
  const nSegs = closed ? m : m - 1;
  let runStart = -1;

  const flushRun = (startIdx, endIdx) => {
    const cnt = endIdx - startIdx + 1;
    if (cnt < 2) return;
    let rMinX = Infinity, rMaxX = -Infinity, rMinY = Infinity, rMaxY = -Infinity;
    for (let k = startIdx; k <= endIdx; k++) {
      const idx = k % m;
      const lx = _lX[idx], ly = _lY[idx], rx = _rX[idx], ry = _rY[idx];
      if (lx < rMinX) rMinX = lx; if (lx > rMaxX) rMaxX = lx;
      if (rx < rMinX) rMinX = rx; if (rx > rMaxX) rMaxX = rx;
      if (ly < rMinY) rMinY = ly; if (ly > rMaxY) rMaxY = ly;
      if (ry < rMinY) rMinY = ry; if (ry > rMaxY) rMaxY = ry;
    }
    const pad = 0.08 * halfS;
    if (rMaxX < -pad || rMinX > S + pad || rMaxY < -pad || rMinY > S + pad) return;
    const i0 = startIdx % m;
    path.moveTo(_lX[i0], _lY[i0]);
    for (let k = startIdx + 1; k <= endIdx; k++) {
      const idx = k % m;
      path.lineTo(_lX[idx], _lY[idx]);
    }
    for (let k = endIdx; k >= startIdx; k--) {
      const idx = k % m;
      path.lineTo(_rX[idx], _rY[idx]);
    }
    path.closePath();
    drew = true;
  };

  const emitClippedSeg = (a, b) => {
    const aLx = cosH * _wPx[a] + sinH * _wNx[a], aLy = cosH * _wPy[a] + sinH * _wNy[a], aLz = cosH * _wPz[a] + sinH * _wNz[a];
    const bLx = cosH * _wPx[b] + sinH * _wNx[b], bLy = cosH * _wPy[b] + sinH * _wNy[b], bLz = cosH * _wPz[b] + sinH * _wNz[b];
    const bRx = cosH * _wPx[b] - sinH * _wNx[b], bRy = cosH * _wPy[b] - sinH * _wNy[b], bRz = cosH * _wPz[b] - sinH * _wNz[b];
    const aRx = cosH * _wPx[a] - sinH * _wNx[a], aRy = cosH * _wPy[a] - sinH * _wNy[a], aRz = cosH * _wPz[a] - sinH * _wNz[a];
    const z0 = aLx * F0 + aLy * F1 + aLz * F2;
    const z1 = bLx * F0 + bLy * F1 + bLz * F2;
    const z2 = bRx * F0 + bRy * F1 + bRz * F2;
    const z3 = aRx * F0 + aRy * F1 + aRz * F2;
    if (z0 < RIBBON_CLIP && z1 < RIBBON_CLIP && z2 < RIBBON_CLIP && z3 < RIBBON_CLIP) return;
    const q = [[aLx, aLy, aLz], [bLx, bLy, bLz], [bRx, bRy, bRz], [aRx, aRy, aRz]];
    if (traceFacePoly(path, q, null, face, S, false)) drew = true;
  };

  for (let i = 0; i < nSegs; i++) {
    const ni = (i + 1) % m;
    const okA = _lX[i] === _lX[i];
    const okB = _lX[ni] === _lX[ni];
    if (okA && okB) {
      if (runStart < 0) runStart = i;
    } else {
      if (runStart >= 0) { flushRun(runStart, i); runStart = -1; }
      emitClippedSeg(i, ni);
    }
  }
  if (runStart >= 0) flushRun(runStart, nSegs);

  if (roundCaps && !closed) {
    if (_wPx[0] * F0 + _wPy[0] * F1 + _wPz[0] * F2 >= RIBBON_CLIP) {
      if (traceFaceSphereDisc(path, _wPx[0], _wPy[0], _wPz[0], halfAng, face, S, 10)) drew = true;
    }
    if (_wPx[m - 1] * F0 + _wPy[m - 1] * F1 + _wPz[m - 1] * F2 >= RIBBON_CLIP) {
      if (traceFaceSphereDisc(path, _wPx[m - 1], _wPy[m - 1], _wPz[m - 1], halfAng, face, S, 10)) drew = true;
    }
  }
  return drew;
}

/** Trace a closed/open spherical ribbon (with optional O(3) matrix M) onto cubemap face `faceIdx` into `path`. */
export function traceSphereRibbonOnFace(pts, M, closed, halfAng, faceIdx, S, path, roundCaps = false) {
  const base = buildBaseRibbon(pts, closed);
  if (!base) return false;
  const face = CUBE_FACES[faceIdx];
  if (!face) return false;
  const m = loadRibbonWorld(base, M);
  return traceLoadedRibbon(path, m, closed, halfAng, face, S, roundCaps);
}

/** Precompute dashed piece ribbons ONCE for mirrors (open) or antipodal glides (closed) on S^2. */
export function buildDashedRibbons(pts, dashAng, gapAng, closed = true) {
  if (!pts || pts.length < 2) return [];
  const m = pts.length;
  const nSeg = closed ? m : m - 1;
  const dash = Math.max(1e-4, Number.isFinite(dashAng) ? dashAng : 0.04);
  const gap = Math.max(1e-4, Number.isFinite(gapAng) ? gapAng : 0.04);
  const period = dash + gap;
  const out = [];
  let dist = 0;
  for (let i = 0; i < nSeg; i++) {
    const a = pts[i], b = pts[(i + 1) % m];
    const segLen = 2 * Math.asin(Math.min(1, 0.5 * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])));
    if (!(segLen > 1e-6)) continue;
    let pos = 0, guard = 0;
    while (pos < segLen - 1e-6 && ++guard < 2000) {
      const phase = ((dist + pos) % period + period) % period;
      if (phase < dash - 1e-7) {
        const take = Math.max(1e-5, Math.min(segLen - pos, dash - phase));
        const t0 = pos / segLen, t1 = Math.min(1, (pos + take) / segLen);
        const p0 = norm3([a[0] + t0 * (b[0] - a[0]), a[1] + t0 * (b[1] - a[1]), a[2] + t0 * (b[2] - a[2])]);
        const p1 = norm3([a[0] + t1 * (b[0] - a[0]), a[1] + t1 * (b[1] - a[1]), a[2] + t1 * (b[2] - a[2])]);
        const rb = buildBaseRibbon([p0, p1], false);
        if (rb) out.push(rb);
        pos += take;
      } else {
        pos += Math.max(1e-5, Math.min(segLen - pos, period - phase));
      }
    }
    dist += segLen;
  }
  return out;
}

/** The two directions a cone or corner mark is drawn along at its point: its frame's own, or any two square to it. */
function markAxes(c) {
  if (c.T) return [[c.T[0], c.T[3], c.T[6]], [-c.T[1], -c.T[4], -c.T[7]]];
  const p = c.p, ref = Math.abs(p[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const e1 = norm3(cross3(ref, p));
  return [e1, cross3(e1, p)];
}

/** How long a mark's radius is where standOnFace has it stand. */
const UNIT_R = 10;
/**
 * The face's canvas set to the ball's own plane at the mark c, by the exact local 2x2 gnomonic Jacobian, so that a mark drawn there lies on the ball across the cube's edges and corners too: its middle at 0, its frame's first direction along x, its radius `angRad`
 * UNIT_R long. False: it stands too far from this face to come into it, and nothing is set.
 */
function standOnFace(ctx, c, angRad, face, S) {
  const p = c.p;
  if (!p) return false;
  const F = face.F, R = face.R, D = face.D;
  const z = p[0] * F[0] + p[1] * F[1] + p[2] * F[2];
  if (z < 0.42) return false;
  const invZ = 1 / z;
  const pR = p[0] * R[0] + p[1] * R[1] + p[2] * R[2];
  const pD = p[0] * D[0] + p[1] * D[1] + p[2] * D[2];
  const u = pR * invZ;
  const v = pD * invZ;
  // (a mark whose middle lies beyond the face may still come into it: in the face's corner it is three times as long there as in the middle)
  const far = 1 + Math.max(0.18, 4.5 * angRad);
  if (Math.abs(u) > far || Math.abs(v) > far) return false;

  const halfS = 0.5 * S;
  const cx = halfS * (1 + u);
  const cy = halfS * (1 + v);

  const [e1, e2] = markAxes(c);
  const k = halfS * invZ * invZ;
  const e1F = dot3(e1, F), e1R = dot3(e1, R), e1D = dot3(e1, D);
  const e2F = dot3(e2, F), e2R = dot3(e2, R), e2D = dot3(e2, D);
  const sc = (angRad / UNIT_R) * k;

  ctx.save();
  ctx.setTransform(
    (e1R * z - pR * e1F) * sc,
    (e1D * z - pD * e1F) * sc,
    (e2R * z - pR * e2F) * sc,
    (e2D * z - pD * e2F) * sc,
    cx,
    cy,
  );
  return true;
}
/** The glow of a mark that is chosen, on a face: drawn before the marks, as wide as `wide` of its radius, both sides together (sphere-draw.js, laySphereMarks, has it at rest). */
export function drawFaceGlow(ctx, c, ord, angRad, face, S, { ink, wide }) {
  if (!standOnFace(ctx, c, angRad, face, S)) return;
  ctx.beginPath();
  if (marked(ord)) markShape(ctx, ord, 0, 0, UNIT_R, 0); else ctx.arc(0, 0, UNIT_R, 0, TAU);
  ctx.lineJoin = 'round'; ctx.lineWidth = wide * UNIT_R; ctx.strokeStyle = ink; ctx.stroke();
  ctx.restore();
}
/** A mark on a face; one that is lit (c.lit) in the yellow of that. Under it the line round it, `rim` = { ink, by }: so much wider than the mark, in parts of its radius. */
export function drawFaceMark(ctx, c, ord, angRad, ink, ground, face, S, { alpha = MARK_FILL, colors = null, dot = false, rim = null } = {}) {
  if (!standOnFace(ctx, c, angRad, face, S)) return;
  if (isRingOrder(ord) && !dot) {
    markBadge(ctx, ord, 0, 0, UNIT_R, c.lit ? LIT_INK : (colors && colors[c.f]) || ink, ground);
  } else {
    const n = dot ? 0 : ord, lay = (fill, strong) => {
      ctx.beginPath();
      if (marked(n)) markShape(ctx, n, 0, 0, UNIT_R, 0); else ctx.arc(0, 0, UNIT_R, 0, TAU);
      ctx.fillStyle = fill; ctx.globalAlpha = strong; ctx.fill();
    };
    if (rim) { const [kx, ky] = markGrown(n, rim.by); ctx.save(); ctx.scale(kx, ky); lay(c.lit ? LIT_RIM : rim.ink, alpha / MARK_FILL); ctx.restore(); }
    lay(c.lit ? LIT_INK : ink, alpha);
  }
  ctx.restore();
}

// ---- 3D S^2 Triangle Mesh Builders for Hardware Gnomonic Zoom Patch ----

function pushTriVtx(arr, x, y, z, col4) {
  arr.push(x, y, z, col4[0], col4[1], col4[2], col4[3]);
}

export function emitLoadedRibbonTris(arr, m, closed, halfAng, col4, roundCaps = false) {
  if (m < 2 || !(halfAng > 0)) return;
  const cosH = Math.cos(halfAng), sinH = Math.sin(halfAng);
  const nSegs = closed ? m : m - 1;
  for (let i = 0; i < nSegs; i++) {
    const ni = i + 1 === m ? 0 : i + 1;
    const ax = _wPx[i], ay = _wPy[i], az = _wPz[i];
    const anx = _wNx[i], any = _wNy[i], anz = _wNz[i];
    const bx = _wPx[ni], by = _wPy[ni], bz = _wPz[ni];
    const bnx = _wNx[ni], bny = _wNy[ni], bnz = _wNz[ni];
    const aLx = cosH * ax + sinH * anx, aLy = cosH * ay + sinH * any, aLz = cosH * az + sinH * anz;
    const aRx = cosH * ax - sinH * anx, aRy = cosH * ay - sinH * any, aRz = cosH * az - sinH * anz;
    const bLx = cosH * bx + sinH * bnx, bLy = cosH * by + sinH * bny, bLz = cosH * bz + sinH * bnz;
    const bRx = cosH * bx - sinH * bnx, bRy = cosH * by - sinH * bny, bRz = cosH * bz - sinH * bnz;
    pushTriVtx(arr, aLx, aLy, aLz, col4);
    pushTriVtx(arr, aRx, aRy, aRz, col4);
    pushTriVtx(arr, bLx, bLy, bLz, col4);
    pushTriVtx(arr, bLx, bLy, bLz, col4);
    pushTriVtx(arr, aRx, aRy, aRz, col4);
    pushTriVtx(arr, bRx, bRy, bRz, col4);
  }
  if (roundCaps && !closed) {
    emitSphereDiscTris(arr, _wPx[0], _wPy[0], _wPz[0], halfAng, col4, 12);
    emitSphereDiscTris(arr, _wPx[m - 1], _wPy[m - 1], _wPz[m - 1], halfAng, col4, 12);
  }
}

function emitSphereDiscTris(arr, cx, cy, cz, angRad, col4, segs = 12) {
  const [e1x, e1y, e1z, e2x, e2y, e2z] = tangentFrame(cx, cy, cz);
  const c = Math.cos(angRad), s = Math.sin(angRad);
  let px0 = c * cx + s * e1x, py0 = c * cy + s * e1y, pz0 = c * cz + s * e1z;
  for (let i = 1; i <= segs; i++) {
    const a = (TAU * i) / segs, ca = Math.cos(a), sa = Math.sin(a);
    const px1 = c * cx + s * (ca * e1x + sa * e2x);
    const py1 = c * cy + s * (ca * e1y + sa * e2y);
    const pz1 = c * cz + s * (ca * e1z + sa * e2z);
    pushTriVtx(arr, cx, cy, cz, col4);
    pushTriVtx(arr, px0, py0, pz0, col4);
    pushTriVtx(arr, px1, py1, pz1, col4);
    px0 = px1; py0 = py1; pz0 = pz1;
  }
}

export function emitSpherePolyTris(arr, pts, M, col4) {
  if (!pts || pts.length < 3) return;
  const nRaw = pts.length;
  const wPts = [];
  let sx = 0, sy = 0, sz = 0;
  for (let i = 0; i < nRaw; i++) {
    const q = pts[i];
    const p = M ? apply3(M, q) : q;
    const prev = wPts.length ? wPts[wPts.length - 1] : null;
    if (prev && Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]) < 1e-6) continue;
    wPts.push(p);
    sx += p[0]; sy += p[1]; sz += p[2];
  }
  while (wPts.length > 2) {
    const a = wPts[0], b = wPts[wPts.length - 1];
    if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-6) wPts.pop();
    else break;
  }
  const n = wPts.length;
  if (n < 3) return;
  const sl = Math.hypot(sx, sy, sz);
  if (!(sl > 1e-6)) return;
  const cx = sx / sl, cy = sy / sl, cz = sz / sl;
  const [e1x, e1y, e1z, e2x, e2y, e2z] = tangentFrame(cx, cy, cz);
  const xs = new Array(n), ys = new Array(n);
  for (let i = 0; i < n; i++) {
    const p = wPts[i];
    const dz = Math.max(0.08, p[0] * cx + p[1] * cy + p[2] * cz);
    xs[i] = (p[0] * e1x + p[1] * e1y + p[2] * e1z) / dz;
    ys[i] = (p[0] * e2x + p[1] * e2y + p[2] * e2z) / dz;
  }
  if (signedArea2(xs, ys) < 0) {
    wPts.reverse();
    xs.reverse();
    ys.reverse();
  }
  const tris = earClip2D(xs, ys);
  // (whether a side is halved is told by that side alone, so the triangle beyond it says the same. Until Fri 25 Dec 2026 the longest side of a triangle spoke for all three, and where its neighbour had no long one the ground
  // showed between the two: two specks in a stone of 532 on the open tile)
  const halfway = (P, Q, depth) => (depth > 0 && Math.hypot(Q[0] - P[0], Q[1] - P[1], Q[2] - P[2]) > 0.16 ? norm3([P[0] + Q[0], P[1] + Q[1], P[2] + Q[2]]) : null);
  const emitSubTri = (A, B, C, depth) => {
    const ab = halfway(A, B, depth), bc = halfway(B, C, depth), ca = halfway(C, A, depth), less = depth - 1;
    if (ab && bc && ca) {
      emitSubTri(A, ab, ca, less); emitSubTri(ab, B, bc, less); emitSubTri(ca, bc, C, less); emitSubTri(ab, bc, ca, less);
    } else if (ab && !ca) {
      if (bc) { emitSubTri(ab, B, bc, less); emitSubTri(A, ab, bc, less); emitSubTri(A, bc, C, less); } else { emitSubTri(A, ab, C, less); emitSubTri(ab, B, C, less); }
    } else if (bc || ca) {
      emitSubTri(B, C, A, depth);
    } else {
      pushTriVtx(arr, A[0], A[1], A[2], col4);
      pushTriVtx(arr, B[0], B[1], B[2], col4);
      pushTriVtx(arr, C[0], C[1], C[2], col4);
    }
  };
  for (let i = 0; i + 2 < tris.length; i += 3) {
    emitSubTri(wPts[tris[i]], wPts[tris[i + 1]], wPts[tris[i + 2]], 2);
  }
}

/** The row of points `pts`, a shape with its middle at 0 and no hollow side, `by` wider all round, and round where it has corners: a stroke's outer side. */
function widened(pts, by) {
  const out = [], n = pts.length, way = signedArea2(pts.map((p) => p[0]), pts.map((p) => p[1])) < 0 ? -1 : 1;
  const turnOf = (i) => { const a = pts[i], b = pts[(i + 1) % n]; return Math.atan2(-way * (b[0] - a[0]), way * (b[1] - a[1])); };
  for (let i = 0; i < n; i++) {
    const from = turnOf((i + n - 1) % n);
    let turn = turnOf(i) - from;
    turn -= TAU * Math.round(turn / TAU);
    const steps = Math.max(1, Math.ceil(Math.abs(turn) / 0.4));
    for (let k = 0; k <= steps; k++) { const a = from + (k * turn) / steps; out.push([pts[i][0] + by * Math.cos(a), pts[i][1] + by * Math.sin(a)]); }
  }
  return out;
}
/** The glow of a mark that is chosen, for the patch: drawFaceGlow. `by`: how far beyond the mark it goes, in parts of its radius. */
export function emitConeGlowTris(arr, c, ord, angRad, col4, by) {
  if (!c.p) return;
  if (!marked(ord) || isRingOrder(ord)) { emitSphereDiscTris(arr, c.p[0], c.p[1], c.p[2], angRad * ((marked(ord) ? MARK_BADGE_R : 1) + by), col4, 24); return; }
  const pts = [], [e1, e2] = markAxes(c), p = c.p, on = ([u, v]) => norm3([0, 1, 2].map((i) => p[i] + angRad * (u * e1[i] + v * e2[i])));
  appendSphereMark({ moveTo: (x, y) => pts.push([x, y]), lineTo: (x, y) => pts.push([x, y]), closePath() {} }, ord, 0, 0, 1, [1, 0, 0, 1]);
  emitSpherePolyTris(arr, widened(pts, by).map(on), null, col4);
}
/** (`rim` = { col4, by }: the line round the mark, laid before it, so much wider than it in parts of its radius) */
export function emitConeMarkTris(arr, c, ord, angRad, inkCol4, groundCol4, rim = null) {
  const p = c.p;
  if (!p) return;
  const [e1, e2] = markAxes(c);
  const mapTan = (u, v) => norm3([
    p[0] + angRad * (u * e1[0] + v * e2[0]),
    p[1] + angRad * (u * e1[1] + v * e2[1]),
    p[2] + angRad * (u * e1[2] + v * e2[2]),
  ]);
  if (isRingOrder(ord)) {
    emitSphereDiscTris(arr, p[0], p[1], p[2], angRad * MARK_BADGE_R, groundCol4, 16);
    emitSphereDiscTris(arr, p[0], p[1], p[2], angRad * 0.55, inkCol4, 14);
    return;
  }
  if (!marked(ord)) {
    if (rim) emitSphereDiscTris(arr, p[0], p[1], p[2], angRad * (1 + rim.by), rim.col4, 24);
    emitSphereDiscTris(arr, p[0], p[1], p[2], angRad, inkCol4, 24);
    return;
  }
  const pts2d = [];
  const recCtx = {
    moveTo(x, y) { pts2d.push([x, y]); },
    lineTo(x, y) { pts2d.push([x, y]); },
    quadraticCurveTo(qx, qy, x, y) {
      const a = pts2d.length ? pts2d[pts2d.length - 1] : [x, y];
      for (let s = 1; s <= 8; s++) {
        const t = s / 8, it = 1 - t;
        pts2d.push([it * it * a[0] + 2 * it * t * qx + t * t * x, it * it * a[1] + 2 * it * t * qy + t * t * y]);
      }
    },
    arc(_cx, _cy, r, a0, a1) {
      const n = 16;
      for (let i = 0; i < n; i++) {
        const a = a0 + ((a1 - a0) * i) / n;
        pts2d.push([r * Math.cos(a), r * Math.sin(a)]);
      }
    },
    closePath() {},
  };
  markShape(recCtx, ord, 0, 0, 1, 0);
  if (pts2d.length < 3) {
    emitSphereDiscTris(arr, p[0], p[1], p[2], angRad, inkCol4, 14);
    return;
  }
  if (rim) { const [ku, kv] = markGrown(ord, rim.by); emitSpherePolyTris(arr, pts2d.map(([u, v]) => mapTan(ku * u, kv * v)), null, rim.col4); }
  emitSpherePolyTris(arr, pts2d.map(([u, v]) => mapTan(u, v)), null, inkCol4);
}
