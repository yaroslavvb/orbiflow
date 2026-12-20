// fluid-domain-splats.js — Float64 point folding, picture-to-domain frame transport,
// hyperbolic tangent-vector pushforward, symmetric multi-copy splat packet generation,
// starter splats, and unimodular lattice remaps. Pure ES module (zero DOM/WebGL).

import { I3, ORIGIN, mdot, unitPt, mul, mulInto, apply, inv, det, toDisc, fromDisc, dist, tidy } from './hyp.js';
import { twistAnchorShift } from './flat.js';
import { geometry, applyColorSwap } from './tree.js';
import { permCode, untwistRgb } from './color-sym.js';
import { wrapPeirceDelta, sphereScaleAt } from './sphere-chart.js';
import { scaleAt as chartScaleAt } from './chart.js';
import { computeBrushNormalization } from './fluid-quality.js';
import { euclidScaleAt, ringCopies, ringPeriodOf } from './euclid-chart.js';
import { tcViewInto, tcMoves, tcLocate } from './tc-kernel.js';
import { dot3, norm3, det3, transpose3, apply3, mul3 } from './gl-math.js';

export const MAX_SPLAT_COPIES = 12;

const MAX_SPEED = 14;

const invE = (M) => {
  const a = M[0], b = M[1], tx0 = M[2], c = M[3], d = M[4], ty0 = M[5];
  return [a, c, -(a * tx0 + c * ty0), b, d, -(b * tx0 + d * ty0), 0, 0, 1];
};

const sdist = (a, b) => 2 * Math.asin(Math.min(1, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2));
const wrap01 = (x) => {
  const r = x - Math.floor(x);
  return r >= 1 || r < 0 ? 0 : r;
};

function clampSpeed(vx, vy, maxSpd = MAX_SPEED) {
  const s = Math.hypot(vx, vy);
  if (!(s > maxSpd)) return [vx, vy];
  const k = maxSpd / s;
  return [vx * k, vy * k];
}

function safeFromDisc(x, y) {
  const r2 = x * x + y * y;
  if (r2 >= 1 - 1e-9) {
    const k = Math.sqrt((1 - 1e-9) / r2);
    return fromDisc(x * k, y * k);
  }
  return fromDisc(x, y);
}

/**
 * Deduplicating hash table of hyperboloid points with orientation parity (`flip`)
 * using exact hyperbolic distance `-mdot(u, v) <= cosh(tolHyp)`.
 * Flat open-addressing typed-array hash table with generation-counter O(1) reset.
 */
function seenHash(ix, iy, fl) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(fl, 1597334677)) | 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b | 0);
  h ^= h >>> 13;
  return h;
}

const _seenTmp = new Float64Array(5);

export class Seen {
  constructor(tolHyp = 1e-3, initialCap = 256) {
    let cap = 64;
    while (cap < initialCap) cap <<= 1;
    this.cap = cap;
    this.mask = cap - 1;
    this.limit = (cap * 0.625) | 0;
    this.gen = 1;
    this.n = 0;
    this.slotGen = new Int32Array(cap);
    this.slotIx = new Int32Array(cap);
    this.slotIy = new Int32Array(cap);
    this.slotFl = new Int32Array(cap);
    this.slotU0 = new Float64Array(cap);
    this.slotU1 = new Float64Array(cap);
    this.slotU2 = new Float64Array(cap);
    this.coshTol = Math.cosh(tolHyp);
    this.halfSin = Math.sinh(0.5 * tolHyp);
  }

  reset(tolHyp = 1e-3) {
    this.coshTol = Math.cosh(tolHyp);
    this.halfSin = Math.sinh(0.5 * tolHyp);
    this.n = 0;
    this.gen++;
    if (this.gen >= 0x7fffffff) {
      this.slotGen.fill(0);
      this.gen = 1;
    }
  }

  _grow() {
    const oldCap = this.cap, oldGen = this.slotGen, oldIx = this.slotIx, oldIy = this.slotIy, oldFl = this.slotFl;
    const oldU0 = this.slotU0, oldU1 = this.slotU1, oldU2 = this.slotU2, g = this.gen;
    const cap = oldCap << 1;
    this.cap = cap;
    this.mask = cap - 1;
    this.limit = (cap * 0.625) | 0;
    const slotGen = this.slotGen = new Int32Array(cap);
    const slotIx = this.slotIx = new Int32Array(cap);
    const slotIy = this.slotIy = new Int32Array(cap);
    const slotFl = this.slotFl = new Int32Array(cap);
    const slotU0 = this.slotU0 = new Float64Array(cap);
    const slotU1 = this.slotU1 = new Float64Array(cap);
    const slotU2 = this.slotU2 = new Float64Array(cap);
    const mask = this.mask;
    for (let i = 0; i < oldCap; i++) {
      if (oldGen[i] !== g) continue;
      const ix = oldIx[i], iy = oldIy[i], fl = oldFl[i];
      let s = seenHash(ix, iy, fl) & mask;
      while (slotGen[s] === g) s = (s + 1) & mask;
      slotGen[s] = g;
      slotIx[s] = ix; slotIy[s] = iy; slotFl[s] = fl;
      slotU0[s] = oldU0[i]; slotU1[s] = oldU1[i]; slotU2[s] = oldU2[i];
    }
  }

  _scanGrid(u0, u1, u2, fx, fy, ix, iy, fl, skipCenter) {
    const r2 = (fx * fx + fy * fy) / (1024 * 1024);
    const tq = Math.min(1, this.halfSin * Math.sqrt(r2 < 1 ? 1 - r2 : 0) * 1024 + 1e-7);
    const x0 = fx - ix < tq ? -1 : 0, x1 = fx - ix >= 1 - tq ? 1 : 0;
    const y0 = fy - iy < tq ? -1 : 0, y1 = fy - iy >= 1 - tq ? 1 : 0;
    const g = this.gen, mask = this.mask, coshTol = this.coshTol;
    const slotGen = this.slotGen, slotIx = this.slotIx, slotIy = this.slotIy, slotFl = this.slotFl;
    const slotU0 = this.slotU0, slotU1 = this.slotU1, slotU2 = this.slotU2;
    for (let dx = x0; dx <= x1; dx++) {
      const cx = ix + dx;
      for (let dy = y0; dy <= y1; dy++) {
        if (skipCenter && dx === 0 && dy === 0) continue;
        const cy = iy + dy;
        let s = seenHash(cx, cy, fl) & mask;
        while (slotGen[s] === g) {
          if (slotIx[s] === cx && slotIy[s] === cy && slotFl[s] === fl) {
            if (u2 * slotU2[s] - u0 * slotU0[s] - u1 * slotU1[s] <= coshTol) return true;
          }
          s = (s + 1) & mask;
        }
      }
    }
    return false;
  }

  _projXYZ(w0, w1, w2) {
    const q = w2 * w2 - w0 * w0 - w1 * w1;
    if (!(q > 1e-300) || !(w2 > 0)) return false;
    const invNorm = 1 / Math.sqrt(q);
    const u0 = w0 * invNorm, u1 = w1 * invNorm, u2 = w2 * invNorm;
    const k = 1 / (1 + u2), x = u0 * k, y = u1 * k;
    if (!Number.isFinite(x + y)) return false;
    _seenTmp[0] = u0; _seenTmp[1] = u1; _seenTmp[2] = u2;
    _seenTmp[3] = x * 1024; _seenTmp[4] = y * 1024;
    return true;
  }

  hasXYZ(w0, w1, w2, flip) {
    if (!this._projXYZ(w0, w1, w2)) return false;
    const fx = _seenTmp[3], fy = _seenTmp[4];
    return this._scanGrid(_seenTmp[0], _seenTmp[1], _seenTmp[2], fx, fy, Math.floor(fx), Math.floor(fy), flip ? 1 : 0, false);
  }

  addXYZ(w0, w1, w2, flip) {
    if (!this._projXYZ(w0, w1, w2)) return false;
    const u0 = _seenTmp[0], u1 = _seenTmp[1], u2 = _seenTmp[2], fx = _seenTmp[3], fy = _seenTmp[4];
    const ix = Math.floor(fx), iy = Math.floor(fy), fl = flip ? 1 : 0;
    if (this._scanGrid(u0, u1, u2, fx, fy, ix, iy, fl, true)) return false;
    const g = this.gen, mask = this.mask, coshTol = this.coshTol;
    const slotGen = this.slotGen, slotIx = this.slotIx, slotIy = this.slotIy, slotFl = this.slotFl;
    const slotU0 = this.slotU0, slotU1 = this.slotU1, slotU2 = this.slotU2;
    const h0 = seenHash(ix, iy, fl);
    let s0 = h0 & mask;
    while (slotGen[s0] === g) {
      if (slotIx[s0] === ix && slotIy[s0] === iy && slotFl[s0] === fl) {
        if (u2 * slotU2[s0] - u0 * slotU0[s0] - u1 * slotU1[s0] <= coshTol) return false;
      }
      s0 = (s0 + 1) & mask;
    }
    if (this.n >= this.limit) {
      this._grow();
      const m2 = this.mask, sg2 = this.slotGen;
      s0 = h0 & m2;
      while (sg2[s0] === g) s0 = (s0 + 1) & m2;
    }
    this.slotGen[s0] = g;
    this.slotIx[s0] = ix; this.slotIy[s0] = iy; this.slotFl[s0] = fl;
    this.slotU0[s0] = u0; this.slotU1[s0] = u1; this.slotU2[s0] = u2;
    this.n++;
    return true;
  }

  add(w, flip) {
    return this.addXYZ(w[0], w[1], w[2], flip);
  }
}

const _seenPool = [];
export function acquireSeen(tolHyp = 1e-3, cap = 512) {
  const s = _seenPool.pop();
  if (s) { s.reset(tolHyp); return s; }
  return new Seen(tolHyp, cap);
}
export function releaseSeen(s) {
  if (_seenPool.length < 8) _seenPool.push(s);
}

function clampSpeed3(v, maxSpd = MAX_SPEED) {
  const s = Math.hypot(v[0], v[1], v[2]);
  if (!(s > maxSpd)) return v;
  const k = maxSpd / s;
  return [v[0] * k, v[1] * k, v[2] * k];
}

function interpS2(p0, p1, d, t) {
  if (t <= 0) return p0;
  if (t >= 1) return p1;
  if (d < 1e-6) return norm3([(1 - t) * p0[0] + t * p1[0], (1 - t) * p0[1] + t * p1[1], (1 - t) * p0[2] + t * p1[2]]);
  const sn = Math.sin(d);
  const a = Math.sin((1 - t) * d) / sn;
  const b = Math.sin(t * d) / sn;
  return norm3([a * p0[0] + b * p1[0], a * p0[1] + b * p1[1], a * p0[2] + b * p1[2]]);
}

function bestFoldWall(walls, q0, q1, q2) {
  let bestWall = null, bestZn = q2;
  for (let i = 0; i < walls.length; i++) {
    const wall = walls[i], w = wall.w;
    const zn = q2 * w[2] - q0 * w[0] - q1 * w[1];
    if (zn < bestZn) { bestZn = zn; bestWall = wall; }
  }
  return bestWall && bestZn < q2 - 1e-9 * q2 ? bestWall : null;
}

/**
 * Float64 greedy Dirichlet descent folding `q` into `domain`.
 */
const _fpM0 = new Float64Array(9), _fpM1 = new Float64Array(9);
export function foldPoint(domain, q, maxSteps = 48, colorPerm0 = null) {
  let q0 = q[0], q1 = q[1], q2 = Math.hypot(1, q0, q1);
  let flip = false;
  let steps = 0;
  let colorPerm = domain.colorSym ? (colorPerm0 ? colorPerm0.slice() : [0, 1, 2]) : null;
  const walls = domain.walls || [];
  let mCur = _fpM0, mNxt = _fpM1;
  mCur[0] = 1; mCur[1] = 0; mCur[2] = 0;
  mCur[3] = 0; mCur[4] = 1; mCur[5] = 0;
  mCur[6] = 0; mCur[7] = 0; mCur[8] = 1;

  for (let s = 0; s < maxSteps; s++) {
    const bestWall = bestFoldWall(walls, q0, q1, q2);
    if (!bestWall) break;
    const gi = bestWall.gInv;
    const n0 = gi[0] * q0 + gi[1] * q1 + gi[2] * q2;
    const n1 = gi[3] * q0 + gi[4] * q1 + gi[5] * q2;
    q0 = n0;
    q1 = n1;
    q2 = Math.hypot(1, n0, n1);
    mulInto(mNxt, gi, mCur);
    const tmp = mCur; mCur = mNxt; mNxt = tmp;
    flip = flip !== bestWall.flip;
    if (colorPerm && bestWall.colorSwap) colorPerm = applyColorSwap(colorPerm, bestWall.colorSwap);
    steps++;
  }

  return {
    q: [q0, q1, q2],
    M: [mCur[0], mCur[1], mCur[2], mCur[3], mCur[4], mCur[5], mCur[6], mCur[7], mCur[8]],
    flip,
    steps,
    ...(colorPerm ? { colorId: colorPerm[0], colorPerm } : null),
  };
}

/**
 * Picture-to-domain transport matrix (bounded near the domain origin even after large panning).
 */
export function picToDomMatrix(model, domain) {
  if (domain.kind === 'S') {
    return {
      kind: 'S',
      view: model.st.view.slice(),
      peircePan: model.st.peircePan ? model.st.peircePan.slice() : [0, 0],
    };
  }
  if (domain.kind === 'E') {
    const V = model.st.view, Vi = invE(V);
    // Keep deferred fluid domains aligned with their own twist while st.view tracks model.st.tw.
    if (domain.tw !== undefined && model.st && Number.isFinite(model.st.tw) && model.st.tw !== domain.tw) {
      const dx = twistAnchorShift(V, model.st.len || domain.len, model.st.tw - domain.tw);
      if (dx) Vi[2] += dx;
    }
    return { kind: 'E', Vi };
  }
  const geo = model.geo || geometry(model.st);
  let T = mul(domain.tc ? domain.tc.base.C0 : domain.C0, inv(geo.M[domain.domPants]));
  // (a colouring or a timing is on, tc-kernel.js: the fluid's piece is several copies of the surface's own, and the
  // view keeps to the copy it stands on while the page moves it from tile to tile. `mid`: that piece may have a middle
  // of its own, fluid-domain.js, openDomainH)
  if (domain.tc) { T = tcViewInto(domain.tc, T); if (domain.mid) T = mul(domain.mid, T); }
  const walls = domain.walls || [];
  let colorPerm = domain.colorSym ? ((model.st && model.st.colorPerm) || [0, 1, 2]).slice() : null;
  for (let s = 0; s < 64; s++) {
    const bestWall = bestFoldWall(walls, T[2], T[5], T[8]);
    if (!bestWall) break;
    T = tidy(mul(bestWall.gInv, T));
    if (colorPerm && bestWall.colorSwap) colorPerm = applyColorSwap(colorPerm, bestWall.colorSwap);
  }
  T = tidy(T);
  return { kind: 'H', M: T, flip: det(T) < 0, ...(colorPerm ? { colorPerm } : null) };
}

/**
 * Reproject the prior frame's `picToDomMatrix` (`was`) beside `now` across deck-group copies (accounting for
 * wall jumps), returning `{ ..., travel }` or null on cross-kind / huge-jump discontinuities.
 */
const RING_06 = [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]];
const RING_14 = [[0, 0], [1.4, 0], [-1.4, 0], [0, 1.4], [0, -1.4]];

function travelE(A, B, lim) {
  const V = invE(B);
  let t = 0;
  for (const z of RING_14) {
    const x = A[0] * z[0] + A[1] * z[1] + A[2], y = A[3] * z[0] + A[4] * z[1] + A[5];
    const d = Math.hypot(V[0] * x + V[1] * y + V[2] - z[0], V[3] * x + V[4] * y + V[5] - z[1]);
    if (!(d <= lim)) return -1;
    if (d > t) t = d;
  }
  return t;
}

function travelS(A, B, lim) {
  let t = 0;
  for (const z of RING_06) {
    const p = [z[0], z[1], Math.sqrt(Math.max(0, 1 - z[0] * z[0] - z[1] * z[1]))];
    const w = [A[0] * p[0] + A[3] * p[1] + A[6] * p[2], A[1] * p[0] + A[4] * p[1] + A[7] * p[2], A[2] * p[0] + A[5] * p[1] + A[8] * p[2]];
    const d = Math.hypot(B[0] * w[0] + B[1] * w[1] + B[2] * w[2] - z[0], B[3] * w[0] + B[4] * w[1] + B[5] * w[2] - z[1]);
    if (!(d <= lim)) return -1;
    if (d > t) t = d;
  }
  return t;
}

function peircePanStep(nowPan, wasPan, maxPanD, travel) {
  let panBefore = wasPan ? wasPan.slice() : [0, 0];
  let bestTravel = travel;
  if (nowPan && wasPan) {
    const dux = wrapPeirceDelta(wasPan[0] - nowPan[0]);
    const duy = wrapPeirceDelta(wasPan[1] - nowPan[1]);
    const panD = Math.hypot(dux, duy);
    if (maxPanD > 0 && panD > maxPanD) return null;
    panBefore = [nowPan[0] + dux, nowPan[1] + duy];
    bestTravel = Math.max(bestTravel, panD * 0.55);
  }
  return { panBefore, travel: bestTravel };
}

export function picToDomBefore(now, was, domain = null) {
  if (!now || !was || now.kind !== was.kind) return null;
  if (now.kind === 'H') {
    if (!now.M || !was.M) return null;
    const pts = RING_06.map((z) => ({ z, q: apply(now.M, fromDisc(z[0], z[1])) }));
    // (a point of the disc, z: what stands there now stood at inv(B) M z a frame ago)
    const tryB = (B, lim) => {
      const Bi = inv(B);
      let t = 0;
      for (const { z, q } of pts) { const w = toDisc(apply(Bi, q)), d = Math.hypot(w[0] - z[0], w[1] - z[1]); if (!(d <= lim)) return -1; if (d > t) t = d; }
      return t;
    };
    let best = was.M, travel = tryB(was.M, 0.5);
    const walls = (domain && domain.walls) || [];
    if (!walls.length || (travel >= 0 && travel < 1e-9)) return travel < 0 ? null : { kind: 'H', M: best, travel };
    const c = apply(now.M, ORIGIN), d0 = Math.acosh(Math.max(1, c[2]));
    const same = (A, B) => { for (let i = 0; i < 9; i++) if (Math.abs(A[i] - B[i]) > 1e-6 * (1 + Math.abs(A[8]))) return false; return true; };
    for (const [reach, enough, most] of [[0.2, 0.2, 40], [0.6, 0.5, 72]]) {
      const lim = Math.cosh(d0 + 2 * reach), seen = [I3];
      let level = [{ h: I3, u: c }];
      for (let depth = 0; depth < 4 && level.length && seen.length < most; depth++) {
        const next = [];
        for (const node of level) {
          for (const wall of walls) {
            if (seen.length >= most) break;
            const u = apply(wall.gInv, node.u);
            if (!(u[2] <= lim)) continue;
            const h = mul(node.h, wall.g);
            if (seen.some((x) => same(x, h))) continue;
            seen.push(h);
            const B = tidy(mul(h, was.M)), t = tryB(B, travel < 0 ? 0.5 : travel);
            if (t >= 0 && (travel < 0 || t < travel)) { travel = t; best = B; }
            next.push({ h, u });
          }
        }
        level = next;
      }
      if (travel >= 0 && travel <= enough) break;
    }
    return travel < 0 ? null : { kind: 'H', M: best, travel };
  }
  if (now.kind === 'E') {
    if (!now.Vi || !was.Vi) return null;
    const travel = travelE(now.Vi, was.Vi, 1.2);
    return travel < 0 ? null : { kind: 'E', Vi: was.Vi, travel };
  }
  if (now.kind === 'S') {
    if (!now.view || !was.view) return null;
    const travel = travelS(now.view, was.view, 0.72);
    if (travel < 0) return null;
    const pan = peircePanStep(now.peircePan, was.peircePan, 1.4, travel);
    if (!pan) return null;
    return { kind: 'S', view: was.view, peircePan: pan.panBefore, travel: pan.travel };
  }
  return null;
}

function psuToSO21Local(g) {
  const ar = g[0], ai = g[1], br = g[2], bi = g[3], s = g[4] ? -1 : 1;
  const n2 = ar * ar + ai * ai - br * br - bi * bi;
  const k = n2 > 1e-30 ? 1 / Math.sqrt(n2) : 1;
  const a0 = ar * k, a1 = ai * k, b0 = br * k, b1 = bi * k;
  const a2r = a0 * a0 - a1 * a1, a2i = 2 * a0 * a1;
  const b2r = b0 * b0 - b1 * b1, b2i = 2 * b0 * b1;
  return [
    a2r + b2r, s * (b2i - a2i), 2 * (a0 * b0 - a1 * b1),
    a2i + b2i, s * (a2r - b2r), 2 * (a0 * b1 + a1 * b0),
    2 * (a0 * b0 + a1 * b1), s * 2 * (a0 * b1 - a1 * b0), a0 * a0 + a1 * a1 + b0 * b0 + b1 * b1,
  ];
}

function maxDiff9(A, B) {
  let m = 0;
  for (let i = 0; i < 9; i++) {
    const d = Math.abs(A[i] - B[i]);
    if (d > m) m = d;
  }
  return m;
}

/** Exact frame-delta counterpart to `picToDomBefore` using `exactStepMat` (prevents small-domain tile aliasing). */
export function picToDomBeforeExact(now, was, exactStepMat, domain = null) {
  if (!now) return null;
  if (was && was.kind !== now.kind) return null;
  if (exactStepMat == null) return picToDomBefore(now, was, domain);

  if (now.kind === 'H') {
    if (!now.M) return null;
    const raw = (Array.isArray(exactStepMat) || ArrayBuffer.isView(exactStepMat))
      ? exactStepMat
      : (exactStepMat.deltaH || exactStepMat.S || exactStepMat.frameAccH || null);
    if (!raw) return picToDomBefore(now, was, domain);
    let S = null;
    if (raw.length === 9) S = raw;
    else if (raw.length === 4 || raw.length === 5) S = psuToSO21Local(raw);
    if (!S) return picToDomBefore(now, was, domain);
    for (let i = 0; i < 9; i++) if (!Number.isFinite(S[i])) return null;
    const B = tidy(mul(now.M, S));
    for (let i = 0; i < 9; i++) if (!Number.isFinite(B[i])) return null;
    const Bi = inv(B);
    let travel = 0;
    for (const z of RING_06) {
      const q = apply(now.M, fromDisc(z[0], z[1]));
      const w = toDisc(apply(Bi, q));
      const d = Math.hypot(w[0] - z[0], w[1] - z[1]);
      if (!Number.isFinite(d)) return null;
      if (d > travel) travel = d;
    }
    return { kind: 'H', M: B, travel };
  }

  if (now.kind === 'E') {
    if (!now.Vi) return null;
    const raw = (Array.isArray(exactStepMat) || ArrayBuffer.isView(exactStepMat))
      ? exactStepMat
      : (exactStepMat.deltaE || exactStepMat.frameAccE || null);
    if (!raw) return picToDomBefore(now, was, domain);
    let D = null;
    if (raw.length === 4) D = [raw[0], -raw[1], raw[2], raw[1], raw[0], raw[3], 0, 0, 1];
    else if (raw.length === 9) D = raw;
    if (!D) return picToDomBefore(now, was, domain);
    for (let i = 0; i < 9; i++) if (!Number.isFinite(D[i])) return null;
    const B = mul3(now.Vi, D);
    for (let i = 0; i < 9; i++) if (!Number.isFinite(B[i])) return null;
    const travel = travelE(now.Vi, B, Infinity);
    return travel < 0 ? null : { kind: 'E', Vi: B, travel };
  }

  if (now.kind === 'S') {
    if (!now.view) return null;
    let viewBefore = null;
    let peircePanSrc = (was && was.peircePan) || null;
    if (Array.isArray(exactStepMat) || ArrayBuffer.isView(exactStepMat)) {
      if (exactStepMat.length === 9) {
        if (was && was.view) {
          if (maxDiff9(exactStepMat, was.view) < 1e-4) viewBefore = exactStepMat;
          else if (maxDiff9(mul3(exactStepMat, was.view), now.view) < 1e-4) viewBefore = mul3(transpose3(exactStepMat), now.view);
          else viewBefore = exactStepMat;
        } else {
          viewBefore = exactStepMat;
        }
      }
    } else if (typeof exactStepMat === 'object') {
      if (exactStepMat.prevView || exactStepMat.view) {
        viewBefore = exactStepMat.prevView || exactStepMat.view;
      } else if (exactStepMat.deltaS || exactStepMat.R) {
        const R = exactStepMat.deltaS || exactStepMat.R;
        if (R.length === 9) viewBefore = mul3(transpose3(R), now.view);
      } else if (was && was.view) {
        viewBefore = was.view;
      }
      if (exactStepMat.prevPeircePan || exactStepMat.peircePan) {
        peircePanSrc = exactStepMat.prevPeircePan || exactStepMat.peircePan;
      }
    }
    if (!viewBefore || viewBefore.length < 9) return picToDomBefore(now, was, domain);
    for (let i = 0; i < 9; i++) if (!Number.isFinite(viewBefore[i])) return null;
    const travel = travelS(now.view, viewBefore, Infinity);
    if (travel < 0) return null;
    const pan = peircePanStep(now.peircePan, peircePanSrc, 0, travel);
    return { kind: 'S', view: viewBefore.slice(), peircePan: pan.panBefore, travel: pan.travel };
  }
  return null;
}

/**
 * Fold a unit vector `p` on S^2 into the spherical Dirichlet fundamental domain around `domain.p0`.
 */
export function foldSpherePoint(domain, p) {
  const pu = norm3(p);
  const group = domain.group || [];
  const p0 = domain.p0 || [0, 0, 1];
  let bestIdx = 0;
  let bestDot = -Infinity;
  for (let k = 0; k < group.length; k++) {
    const g = group[k];
    const gp = apply3(g, p0);
    const d = dot3(pu, gp);
    if (d > bestDot) {
      bestDot = d;
      bestIdx = k;
    }
  }
  const gBest = group[bestIdx];
  const gInv = transpose3(gBest);
  const q = norm3(apply3(gInv, pu));
  return { q, M: gInv, g: gBest, flip: det3(gInv) < 0, idx: bestIdx };
}

/**
 * Symmetric nearby copies of a folded spherical splat around `domain.p0`.
 */
function projectTangentS2(M, q0, vIn) {
  const vRaw = apply3(M, vIn);
  const d = dot3(vRaw, q0);
  return [vRaw[0] - d * q0[0], vRaw[1] - d * q0[1], vRaw[2] - d * q0[2]];
}

function nearbySplatCopiesSImpl(domain, pIn, vAIn, vBIn, maxCopies) {
  const f = foldSpherePoint(domain, pIn);
  const q0 = f.q;
  const vA0 = projectTangentS2(f.M, q0, vAIn);
  const vB0 = vBIn ? projectTangentS2(f.M, q0, vBIn) : null;
  const group = domain.group || [];
  const p0 = domain.p0 || [0, 0, 1];
  const cands = new Array(group.length);
  for (let k = 0; k < group.length; k++) {
    const g = group[k];
    const pk = norm3(apply3(g, q0));
    const isId = Math.abs(g[0] - 1) + Math.abs(g[4] - 1) + Math.abs(g[8] - 1) < 1e-9 && det3(g) > 0;
    const score = dot3(pk, p0) + (isId ? 1e-12 : 0);
    cands[k] = vB0
      ? { p: pk, a: apply3(g, vA0), l: apply3(g, vB0), score }
      : { p: pk, v: apply3(g, vA0), score };
  }
  cands.sort((a, b) => b.score - a.score);
  const n = Math.min(maxCopies, cands.length);
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = vB0 ? { p: cands[i].p, a: cands[i].a, l: cands[i].l } : { p: cands[i].p, v: cands[i].v };
  }
  return out;
}

export function nearbySplatCopiesS(domain, pIn, vIn, _rS, maxCopies = MAX_SPLAT_COPIES) {
  return nearbySplatCopiesSImpl(domain, pIn, vIn, null, maxCopies);
}

/**
 * Exact orthonormal Poincaré tangent basis in R^{2,1} at disc point `z = [x, y]`.
 */
export function tangentBasis(z) {
  const x = z[0];
  const y = z[1];
  const r2 = x * x + y * y;
  const s = 1 / Math.max(1e-9, 1 - r2);
  const xx = x * x;
  const yy = y * y;
  const xy2 = 2 * x * y;
  return {
    e1: [s * (1 + xx - yy), s * xy2, s * (2 * x)],
    e2: [s * xy2, s * (1 - xx + yy), s * (2 * y)],
  };
}

/**
 * Exact hyperbolic tangent-vector pushforward under O(2,1) motion `M`.
 */
export function pushforwardVel(M, zFrom, vFrom) {
  const bFrom = tangentBasis(zFrom);
  const v3 = [
    vFrom[0] * bFrom.e1[0] + vFrom[1] * bFrom.e2[0],
    vFrom[0] * bFrom.e1[1] + vFrom[1] * bFrom.e2[1],
    vFrom[0] * bFrom.e1[2] + vFrom[1] * bFrom.e2[2],
  ];
  const vp = apply(M, v3);
  const qTo = apply(M, safeFromDisc(zFrom[0], zFrom[1]));
  qTo[2] = Math.hypot(1, qTo[0], qTo[1]);
  const zTo = toDisc(qTo);
  const bTo = tangentBasis(zTo);
  const vTo = [mdot(vp, bTo.e1), mdot(vp, bTo.e2)];
  return { qTo, zTo, vTo };
}

/**
 * Symmetric nearby copies of a folded splat around `domain.p0`, pushing forward two basis vectors in one pass.
 */
export function nearbySplatCopiesS2(domain, pIn, vAIn, vBIn, _rS, maxCopies = MAX_SPLAT_COPIES) {
  return nearbySplatCopiesSImpl(domain, pIn, vAIn, vBIn, maxCopies);
}

const _nbQMats = new Float64Array(1024 * 9);
const _nbQFlip = new Uint8Array(1024);
const _nbQDepth = new Uint8Array(1024);
let _nbKCap = 1024;
let _nbKMats = new Float64Array(_nbKCap * 9);

/**
 * Lazily build and cache the domain-only nearby deck-group elements (`gn` != I) up to BFS depth 4
 * that can map any folded point `q` (`q[2] <= maxQ2`) inside the domain into the expanded splat box
 * (`rHyp <= maxRHyp`). Stored as a compact flat Float64Array (`count * 9`) on `domain._nearbyGroup`.
 */
function getNearbyGroup(domain, maxRHyp) {
  const cached = domain._nearbyGroup;
  if (cached && cached.maxRHyp >= maxRHyp) return cached;

  const walls = domain.walls || [];
  const nWalls = walls.length;
  const dc = domain.domCenter || [0, 0];
  const dh = domain.domHalf || [domain.rBox, domain.rBox];
  const dc0 = dc[0], dc1 = dc[1], dh0 = dh[0], dh1 = dh[1];
  const effRHyp = Math.max(maxRHyp, 0.35, 1.5 * (domain.splatRadius || 0.22));
  const rHyp22 = 2.2 * effRHyp;
  const gExpandLim = Math.cosh(11);

  const compact = !domain.hasIdeal && domain.rMaxP > 0 && domain.rMaxP < 0.985;
  const rhoQ = compact ? 2 * Math.atanh(domain.rMaxP) + 0.08 : 6.91;
  const coshRhoQ = Math.cosh(rhoQ);
  const sinhRhoQ = Math.sinh(rhoQ);
  const maxBoxR = Math.min(Math.sqrt(0.996), Math.hypot(Math.abs(dc0) + dh0, Math.abs(dc1) + dh1));
  const rhoBox = Math.min(6.907, 2 * Math.atanh(Math.min(0.9985, maxBoxR)) + rHyp22 * 1.45);
  const wMax = nWalls > 0 ? walls[nWalls - 1].w[2] : 1;
  const gKeepLim = Math.min(gExpandLim, Math.cosh(rhoQ + rhoBox + 0.05), Math.max(1200, wMax + 1));
  const minWallZ = nWalls > 0 ? 1 + 0.5 * (walls[0].w[2] - 1) : 1;
  // Cap intermediate queue expansion so far depth-2/3 nodes don't bloat the leaf pass or amplify
  // float64 wall drift on huge multi-handle surfaces; depth-1 walls still enter up to gKeepLim.
  const gQueueLim = Math.min(gKeepLim, 650);

  const seen = acquireSeen(1e-3, 1024);
  let kLen = 0;
  try {
    seen.addXYZ(0, 0, 1, false);
    _nbQMats[0] = 1; _nbQMats[1] = 0; _nbQMats[2] = 0;
    _nbQMats[3] = 0; _nbQMats[4] = 1; _nbQMats[5] = 0;
    _nbQMats[6] = 0; _nbQMats[7] = 0; _nbQMats[8] = 1;
    _nbQFlip[0] = 0;
    _nbQDepth[0] = 0;
    let qLen = 1;

    for (let head = 0; head < qLen; head++) {
      const depth = _nbQDepth[head];
      if (depth >= 4) continue;
      const o = head * 9;
      const g0 = _nbQMats[o], g1 = _nbQMats[o + 1], g2 = _nbQMats[o + 2];
      const g3 = _nbQMats[o + 3], g4 = _nbQMats[o + 4], g5 = _nbQMats[o + 5];
      const g6 = _nbQMats[o + 6], g7 = _nbQMats[o + 7], g8 = _nbQMats[o + 8];
      const isLeaf = depth === 3;
      const nodeFlip = _nbQFlip[head];
      const lim = isLeaf ? gKeepLim : (depth === 0 ? gExpandLim : gKeepLim);

      for (let i = 0; i < nWalls; i++) {
        const wall = walls[i];
        const w = wall.w;
        const w0 = w[0], w1 = w[1], w2 = w[2];
        const gn8 = g6 * w0 + g7 * w1 + g8 * w2;
        if (gn8 > lim) continue;
        // Every non-identity deck element in a Dirichlet domain has gn[8] >= walls[0].w[2];
        // anything closer to ORIGIN is a floating-point-drifted copy of the identity.
        if (gn8 < minWallZ) continue;
        // Skip extreme cancellation products (e.g. w1*w2 with w[2]~1000 returning near origin)
        // where float64 wall drift would exceed Seen's 1e-3 dedup tolerance.
        if (depth >= 1 && g8 * w2 > 5e4 * gn8) continue;

        const gn2 = g0 * w0 + g1 * w1 + g2 * w2;
        const gn5 = g3 * w0 + g4 * w1 + g5 * w2;
        let inBallBox = gn8 <= gKeepLim;
        if (inBallBox && compact) {
          const denom = gn8 + coshRhoQ;
          const cx = gn2 / denom, cy = gn5 / denom, re = sinhRhoQ / denom;
          const maxM = rHyp22 * 0.5 + 1e-6;
          if (Math.abs(cx - dc0) > dh0 + maxM + re || Math.abs(cy - dc1) > dh1 + maxM + re) {
            inBallBox = false;
          } else {
            const rc = Math.hypot(cx, cy);
            const rMin = rc > re ? rc - re : 0;
            const mEff = rHyp22 * Math.max(0.05, 0.5 * (1 - rMin * rMin)) + 1e-6;
            if (Math.abs(cx - dc0) > dh0 + mEff + re || Math.abs(cy - dc1) > dh1 + mEff + re) {
              inBallBox = false;
            }
          }
        }
        if (isLeaf && !inBallBox) continue;

        const flipN = nodeFlip ^ (wall.flip ? 1 : 0);
        if (!seen.addXYZ(gn2, gn5, gn8, flipN)) continue;

        const wg = wall.g;
        const m0 = g0 * wg[0] + g1 * wg[3] + g2 * wg[6];
        const m1 = g0 * wg[1] + g1 * wg[4] + g2 * wg[7];
        const m2 = g0 * wg[2] + g1 * wg[5] + g2 * wg[8];
        const m3 = g3 * wg[0] + g4 * wg[3] + g5 * wg[6];
        const m4 = g3 * wg[1] + g4 * wg[4] + g5 * wg[7];
        const m5 = g3 * wg[2] + g4 * wg[5] + g5 * wg[8];
        const m6 = g6 * wg[0] + g7 * wg[3] + g8 * wg[6];
        const m7 = g6 * wg[1] + g7 * wg[4] + g8 * wg[7];
        const m8 = g6 * wg[2] + g7 * wg[5] + g8 * wg[8];

        if (inBallBox) {
          if (kLen >= _nbKCap) {
            _nbKCap <<= 1;
            const next = new Float64Array(_nbKCap * 9);
            next.set(_nbKMats);
            _nbKMats = next;
          }
          const ko = kLen * 9;
          _nbKMats[ko] = m0; _nbKMats[ko + 1] = m1; _nbKMats[ko + 2] = m2;
          _nbKMats[ko + 3] = m3; _nbKMats[ko + 4] = m4; _nbKMats[ko + 5] = m5;
          _nbKMats[ko + 6] = m6; _nbKMats[ko + 7] = m7; _nbKMats[ko + 8] = m8;
          kLen++;
        }

        if (!isLeaf && qLen < 1024 && gn8 <= gQueueLim && (depth < 2 || inBallBox)) {
          const qo = qLen * 9;
          _nbQMats[qo] = m0; _nbQMats[qo + 1] = m1; _nbQMats[qo + 2] = m2;
          _nbQMats[qo + 3] = m3; _nbQMats[qo + 4] = m4; _nbQMats[qo + 5] = m5;
          _nbQMats[qo + 6] = m6; _nbQMats[qo + 7] = m7; _nbQMats[qo + 8] = m8;
          _nbQFlip[qLen] = flipN;
          _nbQDepth[qLen] = depth + 1;
          qLen++;
        }
      }
    }
  } finally {
    releaseSeen(seen);
  }

  const mats = _nbKMats.slice(0, kLen * 9);
  const group = { mats, count: kLen, maxQ2: coshRhoQ, maxRHyp: effRHyp };
  domain._nearbyGroup = group;
  return group;
}

/**
 * Symmetric nearby copies of a folded splat inside the expanded simulation box.
 * Uses the cached domain-only nearby group (`domain._nearbyGroup`) for fast flat-array scans
 * across all nozzles/wells on the same domain, falling back to direct BFS only for unfolded inputs.
 */
function pushHypCopy(
  g0, g1, g2, g3, g4, g5, g6, g7, g8,
  pf0, pf1, pf2, vA30, vA31, vA32, vB, vB30, vB31, vB32, kept
) {
  const qt0 = g0 * pf0 + g1 * pf1 + g2 * pf2;
  const qt1 = g3 * pf0 + g4 * pf1 + g5 * pf2;
  const qt2 = Math.hypot(1, qt0, qt1);
  const kt = 1 / (1 + qt2);
  const zt0 = qt0 * kt, zt1 = qt1 * kt;
  const st = 1 / Math.max(1e-9, 1 - (zt0 * zt0 + zt1 * zt1));
  const te10 = st * (1 + zt0 * zt0 - zt1 * zt1), te11 = st * (2 * zt0 * zt1), te12 = st * (2 * zt0);
  const te20 = te11, te21 = st * (1 - zt0 * zt0 + zt1 * zt1), te22 = st * (2 * zt1);
  const vpA0 = g0 * vA30 + g1 * vA31 + g2 * vA32;
  const vpA1 = g3 * vA30 + g4 * vA31 + g5 * vA32;
  const vpA2 = g6 * vA30 + g7 * vA31 + g8 * vA32;
  const outA = [vpA0 * te10 + vpA1 * te11 - vpA2 * te12, vpA0 * te20 + vpA1 * te21 - vpA2 * te22];
  if (vB) {
    const vpB0 = g0 * vB30 + g1 * vB31 + g2 * vB32;
    const vpB1 = g3 * vB30 + g4 * vB31 + g5 * vB32;
    const vpB2 = g6 * vB30 + g7 * vB31 + g8 * vB32;
    kept.push({ q: [qt0, qt1, qt2], a: outA, l: [vpB0 * te10 + vpB1 * te11 - vpB2 * te12, vpB0 * te20 + vpB1 * te21 - vpB2 * te22] });
  } else {
    kept.push({ q: [qt0, qt1, qt2], v: outA });
  }
}

function nearbySplatCopiesImpl(domain, qIn, vA, vB, rHyp, maxCopies) {
  const qB0 = qIn[0], qB1 = qIn[1], qB2 = Math.hypot(1, qB0, qB1);
  const qBase = [qB0, qB1, qB2];
  const kIn = 1 / (1 + qB2);
  const zIn0 = qB0 * kIn, zIn1 = qB1 * kIn;
  const walls = domain.walls || [];
  const nWalls = walls.length;

  const dc = domain.domCenter || [0, 0];
  const dh = domain.domHalf || [domain.rBox, domain.rBox];
  const dc0 = dc[0], dc1 = dc[1], dh0 = dh[0], dh1 = dh[1];
  const rHyp22 = 2.2 * rHyp;

  // Hoist loop-invariant tangent basis & safeFromDisc(zIn) for pushforwardVel
  const r2In = zIn0 * zIn0 + zIn1 * zIn1;
  const sIn = 1 / Math.max(1e-9, 1 - r2In);
  const e10 = sIn * (1 + zIn0 * zIn0 - zIn1 * zIn1), e11 = sIn * (2 * zIn0 * zIn1), e12 = sIn * (2 * zIn0);
  const e20 = e11, e21 = sIn * (1 - zIn0 * zIn0 + zIn1 * zIn1), e22 = sIn * (2 * zIn1);
  const vA30 = vA[0] * e10 + vA[1] * e20, vA31 = vA[0] * e11 + vA[1] * e21, vA32 = vA[0] * e12 + vA[1] * e22;
  let vB30 = 0, vB31 = 0, vB32 = 0;
  if (vB) {
    vB30 = vB[0] * e10 + vB[1] * e20;
    vB31 = vB[0] * e11 + vB[1] * e21;
    vB32 = vB[0] * e12 + vB[1] * e22;
  }
  const pFrom = safeFromDisc(zIn0, zIn1);
  const pf0 = pFrom[0], pf1 = pFrom[1], pf2 = pFrom[2];

  const kept = vB
    ? [{ q: qBase, a: [vA[0], vA[1]], l: [vB[0], vB[1]] }]
    : [{ q: qBase, v: [vA[0], vA[1]] }];

  if (nWalls > 0) {
    const grp = getNearbyGroup(domain, rHyp);
    if (qB2 <= grp.maxQ2) {
      const mats = grp.mats;
      const count = grp.count;
      const looseMargin = rHyp22 * 0.5;
      for (let i = 0; i < count; i++) {
        const o = i * 9;
        const g6 = mats[o + 6], g7 = mats[o + 7], g8 = mats[o + 8];
        const qN2 = g6 * qB0 + g7 * qB1 + g8 * qB2;
        if (qN2 > 500) continue;

        const onePlusZ = 1 + qN2;
        const g0 = mats[o], g1 = mats[o + 1], g2 = mats[o + 2];
        const qK0 = g0 * qB0 + g1 * qB1 + g2 * qB2;
        if (Math.abs(qK0 - dc0 * onePlusZ) > (dh0 + looseMargin) * onePlusZ + 1e-5) continue;
        const g3 = mats[o + 3], g4 = mats[o + 4], g5 = mats[o + 5];
        const qK1 = g3 * qB0 + g4 * qB1 + g5 * qB2;
        if (Math.abs(qK1 - dc1 * onePlusZ) > (dh1 + looseMargin) * onePlusZ + 1e-5) continue;

        const qK2 = Math.hypot(1, qK0, qK1);
        const kk = 1 / (1 + qK2);
        const zK0 = qK0 * kk, zK1 = qK1 * kk;
        const r2K = zK0 * zK0 + zK1 * zK1;
        if (r2K >= 0.996) continue;
        const margin = rHyp22 * Math.max(0.05, 0.5 * (1 - r2K));
        if (Math.abs(zK0 - dc0) > dh0 + margin || Math.abs(zK1 - dc1) > dh1 + margin) continue;

        pushHypCopy(g0, g1, g2, g3, g4, g5, g6, g7, g8, pf0, pf1, pf2, vA30, vA31, vA32, vB, vB30, vB31, vB32, kept);
      }
      // Sort by hyperboloid height ascending (identity first, nearest domain-center copies preserved).
      kept.sort((a, b) => a.q[2] - b.q[2]);
      return kept.length > maxCopies ? kept.slice(0, maxCopies) : kept;
    }
  }

  const seen = acquireSeen(1e-3, 1024);
  try {
    seen.addXYZ(0, 0, 1, false);

    // Fallback direct BFS for unfolded points outside `grp.maxQ2`.
    const wq = new Float64Array(nWalls * 3);
    for (let i = 0; i < nWalls; i++) {
      const wg = walls[i].g;
      wq[i * 3] = wg[0] * qB0 + wg[1] * qB1 + wg[2] * qB2;
      wq[i * 3 + 1] = wg[3] * qB0 + wg[4] * qB1 + wg[5] * qB2;
      wq[i * 3 + 2] = wg[6] * qB0 + wg[7] * qB1 + wg[8] * qB2;
    }
    const qExpandLim = Math.max(400, 8 * qB2);
    const gExpandLim = Math.cosh(11);

    const queue = [{ g: I3, flip: false, depth: 0 }];
    for (let head = 0; head < queue.length && queue.length < 1024; head++) {
      const node = queue[head];
      const depth = node.depth;
      if (depth >= 4) continue;
      const g = node.g;
      const g0 = g[0], g1 = g[1], g2 = g[2], g3 = g[3], g4 = g[4], g5 = g[5], g6 = g[6], g7 = g[7], g8 = g[8];
      const isLeaf = depth === 3;
      const nodeFlip = node.flip;

      for (let i = 0; i < nWalls; i++) {
        const wqx = wq[i * 3], wqy = wq[i * 3 + 1], wqz = wq[i * 3 + 2];
        const qN2 = g6 * wqx + g7 * wqy + g8 * wqz;
        if (qN2 > qExpandLim) continue;

        const wall = walls[i];
        const w = wall.w;
        const w0 = w[0], w1 = w[1], w2 = w[2];
        const gn8 = g6 * w0 + g7 * w1 + g8 * w2;
        if (gn8 > gExpandLim) continue;

        if (isLeaf) {
          const fk0 = g0 * wqx + g1 * wqy + g2 * wqz;
          const fk1 = g3 * wqx + g4 * wqy + g5 * wqz;
          const fk2 = Math.hypot(1, fk0, fk1);
          const fkk = 1 / (1 + fk2);
          const fz0 = fk0 * fkk, fz1 = fk1 * fkk;
          const fr2 = fz0 * fz0 + fz1 * fz1;
          if (fr2 >= 0.996 + 1e-6) continue;
          const fMargin = rHyp22 * Math.max(0.05, 0.5 * (1 - fr2)) + 1e-6;
          if (Math.abs(fz0 - dc0) > dh0 + fMargin || Math.abs(fz1 - dc1) > dh1 + fMargin) continue;
        }

        const gn2 = g0 * w0 + g1 * w1 + g2 * w2;
        const gn5 = g3 * w0 + g4 * w1 + g5 * w2;
        const flipN = nodeFlip !== wall.flip;
        if (!seen.addXYZ(gn2, gn5, gn8, flipN)) continue;

        const gn = mul(g, wall.g);
        const qK0 = gn[0] * qB0 + gn[1] * qB1 + gn[2] * qB2;
        const qK1 = gn[3] * qB0 + gn[4] * qB1 + gn[5] * qB2;
        const qK2 = Math.hypot(1, qK0, qK1);
        const kk = 1 / (1 + qK2);
        const zK0 = qK0 * kk, zK1 = qK1 * kk;
        const r2K = zK0 * zK0 + zK1 * zK1;
        if (r2K < 0.996) {
          const margin = rHyp22 * Math.max(0.05, 0.5 * (1 - r2K));
          if (Math.abs(zK0 - dc0) <= dh0 + margin && Math.abs(zK1 - dc1) <= dh1 + margin) {
            pushHypCopy(gn[0], gn[1], gn[2], gn[3], gn[4], gn[5], gn[6], gn[7], gn[8], pf0, pf1, pf2, vA30, vA31, vA32, vB, vB30, vB31, vB32, kept);
          }
        }

        if (!isLeaf) {
          queue.push({ g: gn, flip: flipN, depth: depth + 1 });
        }
      }
    }
  } finally {
    releaseSeen(seen);
  }

  // Sort by hyperboloid height ascending (identity first, nearest domain-center copies preserved).
  kept.sort((a, b) => a.q[2] - b.q[2]);
  return kept.length > maxCopies ? kept.slice(0, maxCopies) : kept;
}

/**
 * Symmetric nearby copies of a folded splat inside the expanded simulation box.
 */
export function nearbySplatCopies(domain, qIn, vIn, rHyp, maxCopies = MAX_SPLAT_COPIES) {
  return nearbySplatCopiesImpl(domain, qIn, vIn, null, rHyp, maxCopies);
}

/**
 * Symmetric nearby copies of a folded splat pushing forward two tangent vectors (ahead, left) in one BFS walk.
 */
export function nearbySplatCopies2(domain, qIn, vA, vB, rHyp, maxCopies = MAX_SPLAT_COPIES) {
  return nearbySplatCopiesImpl(domain, qIn, vA, vB, rHyp, maxCopies);
}

function interpHyp(p0, p1, d, t) {
  if (t <= 0) return p0;
  if (t >= 1) return p1;
  if (d < 1e-6) return unitPt([(1 - t) * p0[0] + t * p1[0], (1 - t) * p0[1] + t * p1[1], (1 - t) * p0[2] + t * p1[2]]);
  const sh = Math.sinh(d);
  const a = Math.sinh((1 - t) * d) / sh;
  const b = Math.sinh(t * d) / sh;
  return unitPt([a * p0[0] + b * p1[0], a * p0[1] + b * p1[1], a * p0[2] + b * p1[2]]);
}

/**
 * Target CSS-pixel brush radius for a canvas of size W x H.
 */
export function brushTargetPx(W, H) {
  return Math.max(11, Math.min(20, 0.028 * Math.min(W || 400, H || 400)));
}

/** Flat-tile brush cap fraction of tile inradius (keeps strokes crisp on wallpapers like 632). */
export const FLAT_PEN = 0.24;

/** Approximate tile inradius (~0.4 * sqrt(cell_area / |syms|)), or 0 for rosettes. */
export function flatTileInradius(domain) {
  if (!domain || domain.kind !== 'E' || domain.rosette || !Array.isArray(domain.e1) || !Array.isArray(domain.e2)) return 0;
  const cell = Math.abs(domain.e1[0] * domain.e2[1] - domain.e1[1] * domain.e2[0]);
  const copies = Math.max(1, Array.isArray(domain.syms) ? domain.syms.length : 1);
  return cell > 0 ? 0.4 * Math.sqrt(cell / copies) : 0;
}

/**
 * Intrinsic splat radius at hyperboloid/plane point `p` matching `opts.targetPx` on screen,
 * falling back to `domain.splatRadius * radiusScale` when `opts.targetPx` is absent.
 */
/**
 * How many CSS pixels a unit of the surface takes on the screen at `p`, as the view's options say it (the same
 * reading viewSplatRadius makes); 0 where they do not say.
 */
export function viewScale(domain, p, opts = null) {
  if (!domain || !opts) return 0;
  let k;
  if (typeof opts.scaleAt === 'function') {
    k = opts.scaleAt(p);
  } else if (domain.kind === 'H' && opts.geom) {
    k = chartScaleAt(opts.geom, p);
  } else if (domain.kind === 'S') {
    k = opts.sphereGeom ? sphereScaleAt(opts.sphereGeom, p) : (opts.scaleS || opts.originScale);
  } else if (domain.kind === 'E' && opts.euclidGeom) {
    k = euclidScaleAt(opts.euclidGeom, p);
  } else {
    k = opts.scaleE;
  }
  return k > 1e-6 ? k : 0;
}

export function viewSplatRadius(domain, p, opts = null) {
  const radiusScale = opts && opts.radiusScale > 0 ? opts.radiusScale : 1;
  if (!domain || !opts || !(opts.targetPx > 0)) {
    return (domain ? domain.splatRadius : 0.14) * radiusScale;
  }
  const k = viewScale(domain, p, opts);
  if (!(k > 1e-6)) return domain.splatRadius * radiusScale;
  const want = (opts.targetPx * radiusScale) / k;
  let rMax = Math.min(0.32, Math.max(domain.splatRadius * 1.8, 0.16)) * Math.max(1, radiusScale);
  if (domain.kind === 'H' && !domain.hasIdeal && domain.rMaxP > 0.05 && domain.rMaxP < 0.45) {
    // Compact small-tile hyperbolic domains (*237, 237, *238, *642, *552): bound brush width
    // against the fundamental polygon's actual hyperbolic inradius so drawing traces fine
    // ribbons inside each tile instead of flooding the entire fundamental domain (Hi-Q 16:42).
    let inrad = domain._inradius;
    if (!(inrad > 0) && Array.isArray(domain.walls) && domain.walls.length > 0) {
      let minD = Infinity;
      for (let i = 0; i < domain.walls.length; i++) {
        const w = domain.walls[i];
        if (w && w.w && w.w[2] > 1) {
          const d = 0.5 * Math.acosh(w.w[2]);
          if (d > 1e-4 && d < minD) minD = d;
        }
      }
      inrad = Number.isFinite(minD) ? minD : domain.rMaxP;
      domain._inradius = inrad;
    }
    const domRef = inrad > 0 ? Math.min(inrad, domain.rMaxP) : domain.rMaxP;
    const domCap = Math.max(0.012, 0.24 * domRef) * Math.max(1, radiusScale);
    if (domCap < rMax) rMax = domCap;
  }
  // Cap Euclidean brush width to FLAT_PEN of tile inradius unless zoomed in past it.
  if (domain.kind === 'E') {
    const capE = FLAT_PEN * flatTileInradius(domain) * Math.max(1, radiusScale);
    if (capE > 0 && capE < rMax) rMax = capE;
  }
  if (radiusScale < 1) rMax *= radiusScale;
  const rMin = 0.006;
  return Math.max(rMin, Math.min(rMax, want));
}

function liftToS2Screen(pt) {
  if (pt.p && pt.p.length >= 3 && Number.isFinite(pt.p[2])) return norm3(pt.p);
  const z = pt.z || pt.p || [0, 0];
  const r2 = z[0] * z[0] + z[1] * z[1];
  if (r2 >= 1) {
    const r = Math.sqrt(r2) || 1;
    return [z[0] / r, z[1] / r, 0];
  }
  return [z[0], z[1], Math.sqrt(1 - r2)];
}

/**
 * Generate symmetric splat packets along a pointer stroke (or tap splash) in picture coordinates.
 */
export function strokeSplats(model, domain, fromPt, toPt, colorRgb, opts = {}) {
  if (!fromPt || !toPt || !domain) return [];
  const o = opts || {};
  const zoomNow = [o.zoom, o.geom?.zoom, o.sphereGeom?.zoom, o.euclidGeom?.zoom].find((v) => Number.isFinite(v) && v > 0) || 1;
  const brushNorm = computeBrushNormalization(zoomNow, domain, o.chart);
  const forceScale = (o.forceScale ?? 1) * brushNorm.velGain;
  const alphaGain = brushNorm.alphaGain;
  const maxSteps = o.maxSteps ?? (o.targetPx > 0 ? 8 : 6);
  // (inkScale: the ink is laid this part of the push's reach wide, as a jet's is narrower than its nozzle; 1 or
  //  none: as wide as the push, as strokes were. inkLeastPx: and never narrower on the screen than this many CSS
  //  pixels, nor wider than the push: on a phone the tile bounds the brush, and half of that is a hair)
  const inkPx = o.inkLeastPx > 0 ? viewScale(domain, domain.kind === 'S' ? liftToS2Screen(toPt) : domain.kind === 'E' ? (toPt.p || [toPt.z[0], toPt.z[1], 1]) : (toPt.p || safeFromDisc(toPt.z[0], toPt.z[1])), o) : 0;
  const inkOf = (r) => {
    if (!(o.inkScale > 0 && o.inkScale < 1)) return null;
    const least = inkPx > 0 ? Math.min(r, o.inkLeastPx / inkPx) : 0;
    return { dyeRadius: Math.max(0.004, o.inkScale * r, least) };
  };

  if (domain.kind === 'S') {
    const Vt = transpose3(model.st.view || I3);
    const p0Scr = liftToS2Screen(fromPt), p1Scr = liftToS2Screen(toPt);
    const p0 = norm3(apply3(Vt, p0Scr)), p1 = norm3(apply3(Vt, p1Scr));
    const rMinStep = Math.min(viewSplatRadius(domain, p0Scr, o), viewSplatRadius(domain, p1Scr, o));
    const d = sdist(p0, p1);
    const nSteps = Math.max(1, Math.min(maxSteps, Math.ceil(d / Math.max(1e-4, 0.45 * rMinStep))));
    const out = [];

    for (let k = 1; k <= nSteps; k++) {
      const t0 = nSteps === 1 ? 0 : (k - 1) / nSteps, t1 = k / nSteps;
      const pA = interpS2(p0, p1, d, t0), pB = interpS2(p0, p1, d, t1);
      const rStep = viewSplatRadius(domain, interpS2(p0Scr, p1Scr, d, t1), o), dStep = sdist(pA, pB);
      let v3 = [0, 0, 0];
      if (dStep > 1e-8) {
        const dp = dot3(pA, pB), spd = Math.min(MAX_SPEED, dStep * 14 * forceScale);
        const dir = norm3([dp * pB[0] - pA[0], dp * pB[1] - pA[1], dp * pB[2] - pA[2]]);
        v3 = clampSpeed3([dir[0] * spd, dir[1] * spd, dir[2] * spd]);
      }
      const splats = nearbySplatCopiesS(domain, pB, v3, rStep);
      out.push({ kind: 'S', splats, copies: splats, color: colorRgb, radius: rStep, isBrush: true, alphaGain, ...inkOf(rStep), src: { p: pB, v: v3 } });
    }
    return out;
  }

  if (domain.kind === 'E') {
    const Vi = invE(model.st.view);
    const pFrom = fromPt.p || [fromPt.z[0], fromPt.z[1], 1], pTo = toPt.p || [toPt.z[0], toPt.z[1], 1];
    const r0 = viewSplatRadius(domain, pFrom, o), r1 = viewSplatRadius(domain, pTo, o);
    const rMinStep = Math.min(r0, r1);
    const w0 = apply(Vi, pFrom), w1 = apply(Vi, pTo);
    const ringHalf = o.euclidGeom && o.euclidGeom.ringHalf > 0
      ? o.euclidGeom.ringHalf
      : (o.euclidGeom && o.euclidGeom.ringKappa > 0 ? Math.PI * o.euclidGeom.ringKappa : ringCopies(ringPeriodOf(domain)));
    const period = ringHalf * 2;
    let dx = w1[0] - w0[0], pDx = pTo[0] - pFrom[0];
    if (o.chart === 'ring') {
      dx -= Math.round(dx / period) * period;
      pDx -= Math.round(pDx / period) * period;
    }
    const dy = w1[1] - w0[1], pDy = pTo[1] - pFrom[1], d = Math.hypot(dx, dy);
    const nSteps = Math.max(1, Math.min(maxSteps, Math.ceil(d / Math.max(1e-4, 0.45 * rMinStep))));
    const [a, b, c, dd] = domain.inv, out = [];

    for (let k = 1; k <= nSteps; k++) {
      const t0 = nSteps === 1 ? 0 : (k - 1) / nSteps, t1 = k / nSteps;
      const ax = w0[0] + t0 * dx, ay = w0[1] + t0 * dy, bx = w0[0] + t1 * dx, by = w0[1] + t1 * dy;
      if (domain.frieze && Math.abs(by) > domain.stripHalf * 1.15) continue;
      if (domain.rosette && !(Math.abs(a * bx + b * by - 0.5) < 0.5 && Math.abs(c * bx + dd * by - 0.5) < 0.5)) continue;
      const rStep = o.euclidGeom ? viewSplatRadius(domain, [pFrom[0] + t1 * pDx, pFrom[1] + t1 * pDy, 1], o) : r1;
      const vRaw = domain.frieze ? 0.5 + c * bx + dd * by : wrap01(c * bx + dd * by);
      const [vx, vy] = clampSpeed((bx - ax) * 14 * forceScale, (by - ay) * 14 * forceScale);
      out.push({ kind: 'E', uv: [wrap01(a * bx + b * by), domain.frieze ? Math.max(0.02, Math.min(0.98, vRaw)) : vRaw], v: [vx, vy], color: colorRgb, radius: rStep, isBrush: true, alphaGain, ...inkOf(rStep), src: { p: [bx, by], v: [vx, vy] } });
    }
    return out;
  }

  const p0 = fromPt.p || safeFromDisc(fromPt.z[0], fromPt.z[1]);
  const p1 = toPt.p || safeFromDisc(toPt.z[0], toPt.z[1]);
  const rMinStep = Math.min(viewSplatRadius(domain, p0, o), viewSplatRadius(domain, p1, o));
  const d = dist(p0, p1);
  const nSteps = Math.max(1, Math.min(maxSteps, Math.ceil(d / Math.max(1e-4, 0.45 * rMinStep))));
  const { M: picM, colorPerm: perm0 } = picToDomMatrix(model, domain);
  // Color-symmetric H domains store ink in home-triangle permutation order and carry symPerm for sparks.
  const sym = domain.colorSym && domain.colorSym.basis ? domain.colorSym : null;
  const out = [];

  for (let k = 1; k <= nSteps; k++) {
    const t0 = nSteps === 1 ? 0 : (k - 1) / nSteps;
    const t1 = k / nSteps;
    const pA = interpHyp(p0, p1, d, t0);
    const pB = interpHyp(p0, p1, d, t1);
    const rStep = viewSplatRadius(domain, pB, o);
    const qRawA = apply(picM, pA);
    const qRawB = apply(picM, pB);
    const folded = foldPoint(domain, qRawB, 48, perm0);
    const qA = apply(folded.M, qRawA);
    qA[2] = Math.hypot(1, qA[0], qA[1]);
    const qB = folded.q;
    const zA = toDisc(qA);
    const zB = toDisc(qB);
    const conf = 2 / Math.max(0.04, 1 - (zB[0] * zB[0] + zB[1] * zB[1]));
    const [vx, vy] = clampSpeed((zB[0] - zA[0]) * conf * 14 * forceScale, (zB[1] - zA[1]) * conf * 14 * forceScale);
    const copies = nearbySplatCopies(domain, qB, [vx, vy], rStep);
    if (sym) {
      for (const c of copies) c.c = permCode(foldPoint(domain, c.q).colorPerm);
      out.push({ kind: 'H', copies, color: untwistRgb(colorRgb, folded.colorPerm, sym.basis), radius: rStep, isBrush: true, alphaGain, ...inkOf(rStep), symPerm: folded.colorPerm });
      continue;
    }
    out.push({ kind: 'H', copies, color: colorRgb, radius: rStep, isBrush: true, alphaGain, ...inkOf(rStep), src: { q: qB, v: [vx, vy] } });
  }
  return out;
}

/**
 * A stroke's splat again, as the symmetry M of the fluid's own model carries it (a matrix of the plane, the sphere
 * or the hyperboloid, as tc-kernel.js gives them): its place, and the way it pushes, carried by M and brought back
 * into the fluid's piece. For "Time + Color": what is drawn in one copy of the surface is laid in the copies of
 * another kind too, a part of the period later (fluid-loop.js). `s`: a splat of strokeSplats, which remembers where
 * it was laid (`src`). Null where it cannot be laid (no record; off a frieze's strip; a piece coloured by
 * color-sym.js, whose strokes are carried by that module's own rule).
 * `back`: the symmetry turns time round. A stroke pushes the way the pencil goes, and in the copy the pencil goes
 * the other way along the carried line (the copies of the stroke's splats fall due in the stroke's order turned
 * round: strokeEchoes): so the push is the carried one, turned round.
 */
export function strokeEcho(domain, s, M, back = false) {
  if (!domain || !s || !s.src || !M || domain.colorSym) return null;
  if (back) s = { ...s, src: { ...s.src, v: s.src.v.map((x) => -x) } };
  if (s.kind === 'E' && domain.kind === 'E') {
    const [px, py] = s.src.p, [vx, vy] = s.src.v;
    const bx = M[0] * px + M[1] * py + M[2], by = M[3] * px + M[4] * py + M[5], wx = M[0] * vx + M[1] * vy, wy = M[3] * vx + M[4] * vy;
    if (domain.frieze && Math.abs(by) > domain.stripHalf * 1.15) return null;
    const [a, b, c, dd] = domain.inv;
    if (domain.rosette && !(Math.abs(a * bx + b * by - 0.5) < 0.5 && Math.abs(c * bx + dd * by - 0.5) < 0.5)) return null;
    const vRaw = domain.frieze ? 0.5 + c * bx + dd * by : wrap01(c * bx + dd * by);
    return { ...s, uv: [wrap01(a * bx + b * by), domain.frieze ? Math.max(0.02, Math.min(0.98, vRaw)) : vRaw], v: [wx, wy], src: { p: [bx, by], v: [wx, wy] } };
  }
  if (s.kind === 'S' && domain.kind === 'S') {
    const p = norm3(apply3(M, s.src.p)), v = apply3(M, s.src.v), splats = nearbySplatCopiesS(domain, p, v, s.radius);
    return { ...s, splats, copies: splats, src: { p, v } };
  }
  if (s.kind === 'H' && domain.kind === 'H') {
    // (carried by M, then folded back into the piece: the push goes with the place both times)
    const there = pushforwardVel(M, toDisc(s.src.q), s.src.v), f = foldPoint(domain, there.qTo, 48), back = pushforwardVel(f.M, there.zTo, there.vTo);
    return { ...s, copies: nearbySplatCopies(domain, f.q, back.vTo, s.radius), src: { q: f.q, v: back.vTo } };
  }
  return null;
}

/**
 * "Time + Color", the pencil: when and where a stroke's splats are laid again so that the film keeps the
 * assignment's law. The fluid's piece holds one copy of the surface for each kind of copy the assignment tells
 * apart; a symmetry that carries a copy of one kind onto a copy of another costs so many parts of the period and
 * moves the colours on so, and carries the picture into the picture that much later, in those colours. So a splat
 * laid in a copy of one kind is laid again in the copy of every other kind, as the symmetry carries it: after that
 * symmetry's own wait (at once where it costs no time), and in the colour its permutation gives.
 * Returns [{ wait (seconds of the Jets' clock), kind (the copy's), perm (how the colours go, by number: a thing of
 * the colour c in the stroke's copy is of the colour perm[c] there; null where the assignment has no colours),
 * s (the splat to lay then, in the stroke's own ink: the caller turns the ink) }], soonest first.
 * None where no assignment is on.
 *
 * `now`: the time the splats were laid at, in seconds, by the clock of the picture the copies stand in: the Jets'
 * under the Jets, the scrolls' own over the Clocks (fluid-loop.js, echoNow). A symmetry that turns time round
 * carries what is laid at the time t into the time −t + its offset, so its wait is not one number: it is that time
 * less now, counted round the period, and what was laid later comes sooner. The copy of a whole stroke is then the
 * stroke drawn backwards.
 */
export function strokeEchoes(domain, splats, now = 0) {
  const tc = domain && domain.tc, out = [];
  if (!tc || !(tc.N > 1) || !splats) return out;
  const N = tc.N, T = tc.period, round = (x) => (T > 0 ? ((x % T) + T) % T : 0);
  for (const s of splats) {
    if (!s || !s.src) continue;
    // (the copies are told in the frame of the surface's own piece: fluid-domain.js, openDomainH)
    const mid = s.kind === 'H' && domain.mid ? domain.mid : null;
    const x = s.kind === 'E' ? [s.src.p[0], s.src.p[1], 1] : s.kind === 'H' ? (mid ? apply(domain.midInv, s.src.q) : s.src.q) : s.src.p;
    const here = tcLocate(tc, x).vi;
    for (const mv of tcMoves(tc, x)) {
      if (mv.vi === here) continue;
      // (the symmetry that carries the stroke's copy onto this one: the value of this copy after the inverse of that one's)
      const rel = tc.vals[tc.mul[mv.vi * N + tc.inv[here]]];
      const echo = strokeEcho(domain, s, mid ? mul(mul(mid, mv.M), domain.midInv) : mv.M, !!rel.r);
      const lag = tc.m > 1 ? (rel.t / tc.m) * T : 0;
      if (echo) out.push({ wait: rel.r ? round(lag - 2 * (Number.isFinite(now) ? now : 0)) : lag, kind: mv.vi, perm: tc.n > 1 ? rel.p.slice() : null, s: echo });
    }
  }
  return out.sort((a, b) => a.wait - b.wait);
}

const STARTER_COLORS = [
  [0.06, 0.84, 0.94],
  [0.98, 0.42, 0.14],
  [0.14, 0.90, 0.54],
  [0.86, 0.28, 0.96],
  [0.98, 0.78, 0.12],
  [0.24, 0.56, 0.98],
];

function sphereBasisAt(p0) {
  const ref = Math.abs(p0[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const e1 = norm3([p0[1] * ref[2] - p0[2] * ref[1], p0[2] * ref[0] - p0[0] * ref[2], p0[0] * ref[1] - p0[1] * ref[0]]);
  const e2 = norm3([p0[1] * e1[2] - p0[2] * e1[1], p0[2] * e1[0] - p0[0] * e1[2], p0[0] * e1[1] - p0[1] * e1[0]]);
  return { e1, e2 };
}

/** Generate symmetric starter splats inside the domain so Fluid immediately flows and swirls. */
export function starterSplats(domain, count = 4, opts = {}) {
  const n = Math.max(1, count | 0);
  const defaultR = domain.kind === 'H' && domain.rMaxP > 0.05 && domain.rMaxP < 0.45
    ? Math.max(0.024, Math.min(domain.splatRadius, 0.14 * domain.rMaxP))
    : domain.splatRadius;
  const splatR = Number.isFinite(opts?.radius) && opts.radius > 0 ? opts.radius : defaultR;
  const out = [];

  if (domain.kind === 'S') {
    const p0 = norm3(domain.p0 || [0, 0, 1]), { e1, e2 } = sphereBasisAt(p0);
    const radOff = Math.min(0.38, Math.max(0.05, 1.5 * splatR));
    const spd = 4.6 * Math.min(1.0, Math.max(0.45, Math.sqrt(4 / Math.max(1, (domain.group || []).length))));
    for (let k = 0; k < n; k++) {
      const ang = (k * 2 * Math.PI) / n + 0.37, rk = radOff * (0.85 + 0.25 * (k % 2)), ca = Math.cos(ang), sa = Math.sin(ang);
      const rx = ca * e1[0] + sa * e2[0], ry = ca * e1[1] + sa * e2[1], rz = ca * e1[2] + sa * e2[2];
      const pRaw = norm3([p0[0] + rk * rx, p0[1] + rk * ry, p0[2] + rk * rz]);
      const ux = -sa * e1[0] + ca * e2[0], uy = -sa * e1[1] + ca * e2[1], uz = -sa * e1[2] + ca * e2[2];
      const vTmp = [0.94 * ux - 0.34 * rx, 0.94 * uy - 0.34 * ry, 0.94 * uz - 0.34 * rz];
      const dv = dot3(vTmp, pRaw);
      const vDir = norm3([vTmp[0] - dv * pRaw[0], vTmp[1] - dv * pRaw[1], vTmp[2] - dv * pRaw[2]]);
      const splats = nearbySplatCopiesS(domain, pRaw, [vDir[0] * spd, vDir[1] * spd, vDir[2] * spd], splatR);
      out.push({ kind: 'S', splats, copies: splats, color: STARTER_COLORS[k % STARTER_COLORS.length], radius: splatR });
    }
    return out;
  }

  if (domain.kind === 'E') {
    for (let k = 0; k < n; k++) {
      const ang = (k * 2 * Math.PI) / n + 0.41, tx0 = -Math.sin(ang), ty0 = Math.cos(ang);
      const wx = domain.e1[0] * tx0 + domain.e2[0] * ty0, wy = domain.e1[1] * tx0 + domain.e2[1] * ty0;
      const wLen = Math.hypot(wx, wy) || 1;
      out.push({
        kind: 'E',
        uv: [wrap01(0.5 + (domain.frieze ? 0.22 : 0.24) * Math.cos(ang)), domain.frieze ? 0.5 + 0.18 * Math.sin(ang) : wrap01(0.5 + 0.24 * Math.sin(ang))],
        v: [(wx / wLen) * 5.5, (wy / wLen) * 5.5],
        color: STARTER_COLORS[k % STARTER_COLORS.length], radius: splatR,
      });
    }
    return out;
  }

  const baseR = domain.rMaxP > 0.08
    ? Math.min(0.52, 0.46 * domain.rMaxP)
    : Math.min(0.42, 0.48 * Math.min(domain.domHalf ? domain.domHalf[0] : 0.9, domain.domHalf ? domain.domHalf[1] : 0.9));
  const spd = 5.4 * (domain.rMaxP > 0.05 ? Math.min(1.0, Math.max(0.42, domain.rMaxP / 0.55)) : 0.85);
  for (let k = 0; k < n; k++) {
    const ang = (k * 2 * Math.PI) / n + 0.37, rk = baseR * (0.85 + 0.24 * (k % 2));
    const folded = foldPoint(domain, safeFromDisc(rk * Math.cos(ang), rk * Math.sin(ang)));
    const zIn = toDisc(folded.q), r = Math.hypot(zIn[0], zIn[1]);
    const ux = r > 1e-4 ? -zIn[1] / r : -Math.sin(ang), uy = r > 1e-4 ? zIn[0] / r : Math.cos(ang);
    const rx = r > 1e-4 ? -zIn[0] / r : -Math.cos(ang), ry = r > 1e-4 ? -zIn[1] / r : -Math.sin(ang);
    const copies = nearbySplatCopies(domain, folded.q, [spd * (0.94 * ux + 0.34 * rx), spd * (0.94 * uy + 0.34 * ry)], splatR);
    out.push({ kind: 'H', copies, color: STARTER_COLORS[k % STARTER_COLORS.length], radius: splatR });
  }
  return out;
}

/**
 * The fluid's fields carried from one torus of a flat surface to another of the same surface, under "Time + Color"
 * (tc-kernel.js): the torus of the symmetries that cost nothing is a whole number of the surface's own tori, and a
 * change of the offsets changes that number.
 *
 * His notes of Fri 11 Dec 2026, 10:30 and 10:32, on ∞∞: "When I'm adding time offsets, my scale jumps. ... when I
 * add plus one, it just stretches things. ... find a way to make it so that visually there is no change"; and with
 * Play on: "The time stretches." The fields were kept as they lay in their textures, and the textures were laid over
 * a torus twice as long: every thing in the picture twice as long.
 *
 * Both tori are told in the surface's own lattice: [a, b, c, d] with the torus's sides a e1 + c e2 and b e1 + d e2
 * (whole numbers; a frieze has the one side, a whole number of its steps). `old_uv = fract(U * new_uv)` with
 * U = (old)^-1 (new). Where the new torus holds the old one a whole number of times, U is of whole numbers: the old
 * fields lie over the new torus again and again, and the picture is the same to the last pixel. Where it does not
 * (offsets taken away), a part of the old fields is kept, at its own size, and the rest of the picture changes as it
 * must; nothing is stretched.
 *
 * Null where the two are the same torus, or not two tori of one flat surface of the same shape (a slider's reshaping
 * is unimodularLatticeRemap's).
 */
export function tcLatticeRemap(oldDomain, newDomain) {
  if (!oldDomain || !newDomain || oldDomain.kind !== 'E' || newDomain.kind !== 'E') return null;
  if (!oldDomain.tc && !newDomain.tc) return null;
  if (oldDomain.rosette || newDomain.rosette || !!oldDomain.frieze !== !!newDomain.frieze || oldDomain.euclidKey !== newDomain.euclidKey) return null;
  const own = (d) => (d.tc && d.tc.base ? d.tc.base : d), bo = own(oldDomain), bn = own(newDomain);
  if (!bo.e1 || !bo.e2 || !bn.e1 || !bn.e2) return null;
  // (the surface's own lattice must be the same one, side for side)
  const size = Math.hypot(bn.e1[0], bn.e1[1]) + Math.hypot(bn.e2[0], bn.e2[1]);
  if (Math.abs(bo.e1[0] - bn.e1[0]) + Math.abs(bo.e1[1] - bn.e1[1]) + Math.abs(bo.e2[0] - bn.e2[0]) + Math.abs(bo.e2[1] - bn.e2[1]) > 1e-9 * size) return null;
  const inOwn = (d) => {
    const L = d.tc && d.tc.lat;
    if (!L) return [1, 0, 0, 1];
    if (L.frieze) return [L.pa.length, 0, 0, 1];
    return L.ij ? [L.ij[0][0], L.ij[1][0], L.ij[0][1], L.ij[1][1]] : null;
  };
  const A = inOwn(oldDomain), B = inOwn(newDomain);
  if (!A || !B) return null;
  const detA = A[0] * A[3] - A[1] * A[2], detB = B[0] * B[3] - B[1] * B[2];
  if (!detA || !detB) return null;
  // U = A^-1 B
  const snap = (v) => (Math.abs(v - Math.round(v)) < 1e-9 ? Math.round(v) : v);
  const U = [(A[3] * B[0] - A[1] * B[2]) / detA, (A[3] * B[1] - A[1] * B[3]) / detA, (-A[2] * B[0] + A[0] * B[2]) / detA, (-A[2] * B[1] + A[0] * B[3]) / detA].map(snap);
  if (U[0] === 1 && U[1] === 0 && U[2] === 0 && U[3] === 1) return null;
  const det = U[0] * U[3] - U[1] * U[2];
  return { U, Uinv: [U[3] / det, -U[1] / det, -U[2] / det, U[0] / det].map(snap), det, whole: U.every((v) => Number.isInteger(v)) };
}

/**
 * Exact discrete integer unimodular basis remap U in GL_2(Z) between two non-frieze
 * Euclidean fluid domains (e.g. when 2222 Gauss lattice reduction snaps across tw = +/-0.25
 * or swaps/flips basis vectors as len changes).
 *
 * Returns null if no discrete basis change occurred (U == I) or domains are incompatible;
 * otherwise returns `{ U, Uinv, det }` where:
 *   - `old_uv = fract(U * new_uv)` maps a new-basis torus coordinate to the same physical
 *     point's old-basis torus coordinate (for texture remap of vel/dye/pressure/sparkInk),
 *   - `new_uv = fract(Uinv * old_uv)` maps particle coordinates (sparkState) forward.
 */
export function unimodularLatticeRemap(oldDomain, newDomain) {
  if (!oldDomain || !newDomain || oldDomain.kind !== 'E' || newDomain.kind !== 'E') return null;
  if (oldDomain.frieze || newDomain.frieze || oldDomain.euclidKey !== newDomain.euclidKey) return null;

  let u00, u01, u10, u11;
  if (Array.isArray(oldDomain.gaussU) && Array.isArray(newDomain.gaussU) && oldDomain.gaussPair === newDomain.gaussPair) {
    const [a, b, c, d] = oldDomain.gaussU, [e, f, g, h] = newDomain.gaussU, detOld = a * d - b * c;
    if (Math.abs(detOld) !== 1) return null;
    u00 = (d * e - b * g) / detOld; u01 = (d * f - b * h) / detOld;
    u10 = (-c * e + a * g) / detOld; u11 = (-c * f + a * h) / detOld;
  } else {
    if (!oldDomain.inv || !newDomain.e1 || !newDomain.e2) return null;
    const [a, b, c, d] = oldDomain.inv, [e1x, e1y] = newDomain.e1, [e2x, e2y] = newDomain.e2;
    const m00 = a * e1x + b * e1y, m01 = a * e2x + b * e2y, m10 = c * e1x + d * e1y, m11 = c * e2x + d * e2y;
    u00 = Math.round(m00); u01 = Math.round(m01); u10 = Math.round(m10); u11 = Math.round(m11);
    if (Math.max(Math.abs(m00 - u00), Math.abs(m01 - u01), Math.abs(m10 - u10), Math.abs(m11 - u11)) > 0.25) return null;
  }

  const detU = u00 * u11 - u01 * u10;
  if (Math.abs(detU) !== 1 || (u00 === 1 && u01 === 0 && u10 === 0 && u11 === 1)) return null;
  const z = (v) => (v === 0 ? 0 : v);
  return { U: [z(u00), z(u01), z(u10), z(u11)], Uinv: [z(u11 / detU), z(-u01 / detU), z(-u10 / detU), z(u00 / detU)], det: detU };
}

/**
 * Determine how many simulation substeps a frame needs so narrow, high-speed
 * jets (such as order >= 7 orbifold corners/cones like `*248`, `*238`, `248`, `237`)
 * do not advect past their nozzle width in one velocity/pressure step and
 * oscillate into periodic ribs. Returns 1 for normal jets and strokes.
 */
export function fluidSubstepsForQueue(queue, domain, dt = 1 / 60) {
  if (!Array.isArray(queue) || queue.length === 0 || !domain || (domain.kind !== 'H' && domain.kind !== 'E')) return 1;
  const stepDt = Math.max(1 / 240, Math.min(1 / 20, Number.isFinite(dt) && dt > 0 ? dt : 1 / 60));
  if (stepDt <= 1 / 95) return 1;
  const defR = domain.splatRadius || 0.14;
  let maxRatio = 0;

  for (let qi = 0; qi < queue.length; qi++) {
    const pkt = queue[qi];
    if (!pkt || pkt.inkOnly || pkt.kind !== domain.kind) continue;
    const r = pkt.radius || defR;
    // Wide jets (e.g. 336, 23∞, 3333) and starter/stroke splats stay single-step;
    // only narrow high-order jets (r <= 0.015: *248, *238, 248, 237) need substepping.
    if (r > 0.015) continue;
    const dyeR = pkt.dyeRadius || r;
    let pushMag = 0;
    if (pkt.kind === 'E') {
      if (pkt.v) pushMag = Math.hypot(pkt.v[0], pkt.v[1]);
    } else {
      const cp = pkt.copies && pkt.copies[0];
      if (cp && cp.v) pushMag = Math.hypot(cp.v[0], cp.v[1]);
    }
    if (pushMag > 1e-9 && dyeR > 1e-9) {
      const ds = Math.sqrt(2 * r * pushMag * stepDt);
      const ratio = ds / dyeR;
      if (ratio > maxRatio) maxRatio = ratio;
    }
  }
  return maxRatio > 1.05 ? 2 : 1;
}

/**
 * Build per-substep splat queue copies with velocity scaled by `velScale`.
 * Wells (`inkOnly`) and spark emission (`sparks`) are kept only on the final
 * substep (`includeOnce === true`) so ink wells and particle spawns keep their
 * once-per-frame rate.
 */
export function buildSubstepSplatQueue(queue, velScale, includeOnce = true) {
  const out = [];
  for (let qi = 0; qi < queue.length; qi++) {
    const pkt = queue[qi];
    if (!pkt) continue;
    if (pkt.inkOnly) {
      if (includeOnce) out.push(pkt);
      continue;
    }
    const copyPkt = { ...pkt };
    if (!includeOnce && copyPkt.sparks) copyPkt.sparks = 0;
    if (pkt.kind === 'E') {
      copyPkt.v = pkt.v ? [pkt.v[0] * velScale, pkt.v[1] * velScale] : [0, 0];
    } else if (Array.isArray(pkt.copies)) {
      const copies = pkt.copies;
      const scaled = new Array(copies.length);
      for (let ci = 0; ci < copies.length; ci++) {
        const cp = copies[ci];
        if (!cp) {
          scaled[ci] = cp;
          continue;
        }
        const v = cp.v ? [cp.v[0] * velScale, cp.v[1] * velScale] : [0, 0];
        if (cp.p !== undefined) {
          const v3 = cp.v && cp.v.length > 2 ? [v[0], v[1], cp.v[2] * velScale] : v;
          scaled[ci] = { p: cp.p, v: v3 };
        } else {
          scaled[ci] = cp.c !== undefined ? { q: cp.q, v, c: cp.c } : { q: cp.q, v };
        }
      }
      copyPkt.copies = scaled;
      if (pkt.splats === copies) copyPkt.splats = scaled;
    }
    out.push(copyPkt);
  }
  return out;
}
