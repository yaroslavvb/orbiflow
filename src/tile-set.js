// tile-set.js — a set of tiles, looked up by where their centres lie in the disc: a flat hash table over typed arrays,
// made once and emptied, so that a walk of a moving picture makes nothing.

/** Cells of the disc in a unit of its radius; and of a set that matches loosely (clear), where one has to be as wide as the match. */
const TS_Q = 262144, WIDE_Q = 512;
/** The hash of a cell (ix, iy) of the disc and a whole number `tag`: here for the tiles, in weave.js for the lines, in fluid-domain-seen.js for the points of a walk. */
export function tsHash(ix, iy, tag) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(tag, 1597334677)) | 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b | 0);
  h ^= h >>> 13;
  return h;
}

/**
 * How loosely the set of a walk over the tiles of a surface matches them at the least (TileSet, clear). Where a cut is so long that its tiles are long and thin (tree.js, LONG) two ways to one tile
 * come out up to a thousandth apart: the walk goes in turn, and the fewest steps may lead 9 out and back. Taken for two, both were walked on from, until the list was full. (oooo cut about o₁⁺ and o₃⁺,
 * 11.87 long: 60,000 tiles where there are 234, every line of the pattern a fan of its copies, and a drag stood still for a third of a second at a time. Until Sat 26 Dec 2026.) No two copies of a
 * tile have their middles so near.
 */
export const knownWithin = (geo) => (geo.long ? 1e-3 : 0);

export class TileSet {
  constructor(initialCap = 256) {
    let cap = 64;
    while (cap < initialCap) cap <<= 1;
    this.cap = cap;
    this.mask = cap - 1;
    this.limit = (cap * 0.625) | 0;
    this.gen = 1;
    this.n = 0;
    this.loose = 0; this.cells = TS_Q;
    this.slotGen = new Int32Array(cap);
    this.slotIx = new Int32Array(cap);
    this.slotIy = new Int32Array(cap);
    this.slotTag = new Int32Array(cap);
    this.slotIdx = new Int32Array(cap);
    this.slotX = new Float64Array(cap);
    this.slotW = new Float64Array(cap);
  }
  /** How loosely a place of height z (cosh of its distance from the origin) may be matched: what rounding leaves of it, with room. */
  static slack(z) { return Math.max(1e-6, 4e-13 * z * z); }

  /** O(1) reset using generation tags. loose: no place is matched more strictly than so until the next (knownWithin). */
  clear(loose = 0) {
    this.n = 0;
    this.loose = loose; this.cells = loose ? WIDE_Q : TS_Q;
    this.gen++;
    if (this.gen >= 0x7fffffff) {
      this.slotGen.fill(0);
      this.gen = 1;
    }
  }

  _grow() {
    const oldCap = this.cap, oldGen = this.slotGen, oldIx = this.slotIx, oldIy = this.slotIy;
    const oldTag = this.slotTag, oldIdx = this.slotIdx, oldX = this.slotX, oldW = this.slotW;
    const g = this.gen;
    const cap = oldCap << 1;
    this.cap = cap;
    this.mask = cap - 1;
    this.limit = (cap * 0.625) | 0;
    const slotGen = this.slotGen = new Int32Array(cap);
    const slotIx = this.slotIx = new Int32Array(cap);
    const slotIy = this.slotIy = new Int32Array(cap);
    const slotTag = this.slotTag = new Int32Array(cap);
    const slotIdx = this.slotIdx = new Int32Array(cap);
    const slotX = this.slotX = new Float64Array(cap);
    const slotW = this.slotW = new Float64Array(cap);
    const mask = this.mask;
    for (let i = 0; i < oldCap; i++) {
      if (oldGen[i] !== g) continue;
      const ix = oldIx[i], iy = oldIy[i], tag = oldTag[i];
      let s = tsHash(ix, iy, tag) & mask;
      while (slotGen[s] === g) s = (s + 1) & mask;
      slotGen[s] = g;
      slotIx[s] = ix; slotIy[s] = iy; slotTag[s] = tag; slotIdx[s] = oldIdx[i];
      slotX[s] = oldX[i]; slotW[s] = oldW[i];
    }
  }

  _probeXYZ(y, par, c0, c1, c2, near) {
    if (near < this.loose) near = this.loose;
    const k = 1 / (1 + c2), x = c0 * k, w = c1 * k;
    if (!Number.isFinite(x + w)) return -2147483648;
    const cells = this.cells, fx = x * cells, fy = w * cells, ix = Math.floor(fx), iy = Math.floor(fy), tag = y * 2 + par;
    // (from twenty-one units on all of the disc's own edge is no wider than that ten-billionth: there it is a part of what is left. Round a tube's ring, ring-chart.js, the tiles stand up to twenty-eight off, and the last of 22f's were taken for one another)
    const left = 1 - x * x - w * w, tol = Math.min(1e-10, 0.05 * left) + (near < 0.02 ? near : 0.02) * left, tq = tol * cells;
    const g = this.gen, mask = this.mask;
    const slotGen = this.slotGen, slotIx = this.slotIx, slotIy = this.slotIy, slotTag = this.slotTag, slotX = this.slotX, slotW = this.slotW;
    const h0 = tsHash(ix, iy, tag);
    let s0 = h0 & mask;
    while (slotGen[s0] === g) {
      if (slotIx[s0] === ix && slotIy[s0] === iy && slotTag[s0] === tag && Math.abs(slotX[s0] - x) < tol && Math.abs(slotW[s0] - w) < tol) return s0;
      s0 = (s0 + 1) & mask;
    }
    const rx = fx - ix, ry = fy - iy;
    if (rx < tq || rx >= 1 - tq || ry < tq || ry >= 1 - tq) {
      const x0 = rx < tq ? -1 : 0, x1 = rx >= 1 - tq ? 1 : 0, y0 = ry < tq ? -1 : 0, y1 = ry >= 1 - tq ? 1 : 0;
      for (let dx = x0; dx <= x1; dx++) for (let dy = y0; dy <= y1; dy++) {
        if (dx === 0 && dy === 0) continue;
        const cx = ix + dx, cy = iy + dy;
        let s = tsHash(cx, cy, tag) & mask;
        while (slotGen[s] === g) {
          if (slotIx[s] === cx && slotIy[s] === cy && slotTag[s] === tag && Math.abs(slotX[s] - x) < tol && Math.abs(slotW[s] - w) < tol) return s;
          s = (s + 1) & mask;
        }
      }
    }
    this._px = x; this._pw = w; this._pix = ix; this._piy = iy; this._ptag = tag; this._ph0 = h0;
    return ~s0;
  }

  findIdxXYZ(y, par, c0, c1, c2, near = 1e-6) {
    const s = this._probeXYZ(y, par, c0, c1, c2, near);
    return s >= 0 ? this.slotIdx[s] : -1;
  }

  addIdxXYZ(y, par, c0, c1, c2, near = 1e-6, idx = 0) {
    const p = this._probeXYZ(y, par, c0, c1, c2, near);
    if (p >= 0 || p === -2147483648) return false;
    let s0 = ~p;
    const g = this.gen;
    if (this.n >= this.limit) {
      this._grow();
      const m2 = this.mask, sg2 = this.slotGen;
      s0 = this._ph0 & m2;
      while (sg2[s0] === g) s0 = (s0 + 1) & m2;
    }
    this.slotGen[s0] = g;
    this.slotIx[s0] = this._pix; this.slotIy[s0] = this._piy; this.slotTag[s0] = this._ptag; this.slotIdx[s0] = idx;
    this.slotX[s0] = this._px; this.slotW[s0] = this._pw;
    this.n++;
    return true;
  }
  /** Is the tile in the set, or its place none at all? If not, addAsked puts it there: for a walk that has something to ask of a tile only where it is new. */
  isKnown(y, par, c0, c1, c2, near = 1e-6) {
    this._asked = this._probeXYZ(y, par, c0, c1, c2, near);
    return this._asked >= 0 || this._asked === -2147483648;
  }
  /** (What addIdxXYZ does once it has asked, written out again: a picture's list of copies adds some ten thousand tiles that way, and a function between the two made it a thirtieth dearer) */
  addAsked() {
    const g = this.gen;
    let s0 = ~this._asked;
    if (this.n >= this.limit) { this._grow(); s0 = this._ph0 & this.mask; while (this.slotGen[s0] === g) s0 = (s0 + 1) & this.mask; }
    this.slotGen[s0] = g;
    this.slotIx[s0] = this._pix; this.slotIy[s0] = this._piy; this.slotTag[s0] = this._ptag; this.slotIdx[s0] = 0;
    this.slotX[s0] = this._px; this.slotW[s0] = this._pw;
    this.n++;
  }

  /**
   * true if the tile was new (and is now remembered). Two places are the same if they are within about `near` of each
   * other (a distance; a millionth unless said). A walk that reaches far gives its far tiles more: a place 10 away is
   * known to seven digits at best (TileSet.slack), and a tile not recognised is walked again, with all behind it.
   */
  add(y, par, c, near = 1e-6) {
    return this.addIdxXYZ(y, par, c[0], c[1], c[2], near, 0);
  }

  addXYZ(y, par, c0, c1, c2, near = 1e-6) {
    return this.addIdxXYZ(y, par, c0, c1, c2, near, 0);
  }

  deleteAt(y, par, c0, c1, c2, idx) {
    const k = 1 / (1 + c2), x = c0 * k, w = c1 * k;
    const ix = Math.floor(x * this.cells), iy = Math.floor(w * this.cells), tag = y * 2 + par;
    const g = this.gen, mask = this.mask, slotGen = this.slotGen, slotIx = this.slotIx, slotIy = this.slotIy, slotTag = this.slotTag, slotIdx = this.slotIdx;
    const slotX = this.slotX, slotW = this.slotW;
    let s = tsHash(ix, iy, tag) & mask;
    while (slotGen[s] === g) {
      if (slotIx[s] === ix && slotIy[s] === iy && slotTag[s] === tag && slotIdx[s] === idx) {
        let i = s, j = s;
        for (;;) {
          slotGen[i] = 0;
          for (;;) {
            j = (j + 1) & mask;
            if (slotGen[j] !== g) { this.n--; return true; }
            const r = tsHash(slotIx[j], slotIy[j], slotTag[j]) & mask;
            if (((j - r) & mask) >= ((j - i) & mask)) break;
          }
          slotGen[i] = g;
          slotIx[i] = slotIx[j]; slotIy[i] = slotIy[j]; slotTag[i] = slotTag[j]; slotIdx[i] = slotIdx[j];
          slotX[i] = slotX[j]; slotW[i] = slotW[j];
          i = j;
        }
      }
      s = (s + 1) & mask;
    }
    return false;
  }
}
