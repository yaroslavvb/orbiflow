// fluid-domain-seen.js — the places a walk over the copies of a piece has been to: a hash of points of the hyperboloid, each
// with its parity. A pool of them, and one of tile-set.js's sets of tiles, so that a walk allocates none.

import { TileSet } from './tile-set.js';

function seenHash(ix, iy, fl) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(fl, 1597334677)) | 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b | 0);
  h ^= h >>> 13;
  return h;
}

const _seenTmp = new Float64Array(5);

/**
 * Deduplicating hash table of hyperboloid points with orientation parity (`flip`)
 * using exact hyperbolic distance `-mdot(u, v) <= cosh(tolHyp)`.
 * Flat open-addressing typed-array hash table with generation-counter O(1) reset.
 */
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

const _tilePool = [];
/** An empty set of tiles. */
export function acquireTileSet(cap = 1024) {
  const ts = _tilePool.pop();
  if (ts) { ts.clear(); return ts; }
  return new TileSet(cap);
}
export function releaseTileSet(ts) {
  if (_tilePool.length < 14) _tilePool.push(ts);
}
