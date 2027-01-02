// domain-bake.js — the picture of one piece, baked once: how large it is made, which one is wanted (its key), and the
// few that are kept; and which surfaces are drawn by such a picture at all (canRenderDomainGL).

import { flag } from './flags.js';
import { featuresOf } from './model.js';
import { litEntries } from './scene-by-feature.js';
import { euclidSubtype } from './euclid-chart.js';
import { MAX_FLUID_WALLS, buildFluidDomain, domainShapeKey } from './fluid-domain.js';
import { geometry, isGeoStale } from './tree.js';
import { cornerSlots, hexOfRgb } from './color-sym.js';
import { roundRim, asBall } from './chart-kinds.js';
import { flatLawOf } from './flat-law.js';
import { markMost } from './marks.js';

export const DOMAIN_CACHE_SLOTS = 8;

/** A model whose geometry is that of its shape now: a slider may have left it behind. */
export const freshModel = (m) => (m && isGeoStale(m) ? { ...m, geo: geometry(m.st) } : m);
const pieces = new Map();
/** The piece of surface that the atlas has, of a fresh model: the last sixteen shapes' are kept, for the folding painter and for the 2D canvas, which stands in for it (canvas-bands.js). */
export function pieceOf(model) {
  const key = domainShapeKey(model);
  let piece = pieces.get(key);
  if (!piece && (piece = buildFluidDomain(model))) { if (pieces.size >= 16) pieces.delete(pieces.keys().next().value); pieces.set(key, piece); }
  return piece;
}

/**
 * How many times wider than its pen a line baked into the folding painter's atlas comes out in the middle of the picture: that atlas is the cell in Poincaré's disc at the size of zoom 1 (domain-cell.js,
 * discCell), and Klein's chart has a unit twice as large in its middle.
 */
export const bakedSwell = (chart, zoom) => (chart === 'klein' ? 2 : 1) * (zoom > 0 ? zoom : 1);
/** How much too wide a line may be: from there on the marks go over to where they are laid over the picture (domain-cell.js, marksLook), and beside a cusp a mirror is held to it (domain-gl-shaders.js). */
export const SWOLLEN = 1.2;

/**
 * 8-slot (default) LRU cache for baked fundamental-domain WebGL atlas textures/FBOs.
 */
export class DomainBakeCache {
  constructor(maxSlots = DOMAIN_CACHE_SLOTS, onEvict = null) {
    this.maxSlots = Math.max(1, maxSlots | 0);
    this.onEvict = typeof onEvict === 'function' ? onEvict : null;
    this._map = new Map();
    this.hits = 0;
    this.misses = 0;
    this.evictions = 0;
  }

  get size() {
    return this._map.size;
  }

  has(key) {
    return this._map.has(key);
  }

  get(key) {
    if (!this._map.has(key)) {
      this.misses++;
      return null;
    }
    const val = this._map.get(key);
    this._map.delete(key);
    this._map.set(key, val);
    this.hits++;
    return val;
  }

  peek(key) {
    return this._map.get(key) || null;
  }

  put(key, val) {
    if (this._map.has(key)) {
      const prev = this._map.get(key);
      this._map.delete(key);
      if (prev && prev !== val && this.onEvict) {
        this.onEvict(prev, key);
      }
      this._map.set(key, val);
      return val;
    }
    while (this._map.size >= this.maxSlots) {
      const oldest = this._map.entries().next().value;
      if (!oldest) break;
      this._map.delete(oldest[0]);
      this.evictions++;
      if (this.onEvict) this.onEvict(oldest[1], oldest[0]);
    }
    this._map.set(key, val);
    return val;
  }

  delete(key) {
    if (!this._map.has(key)) return false;
    const prev = this._map.get(key);
    this._map.delete(key);
    if (prev && this.onEvict) this.onEvict(prev, key);
    return true;
  }

  clear() {
    if (this.onEvict) {
      for (const [k, v] of this._map.entries()) this.onEvict(v, k);
    }
    this._map.clear();
  }

  keys() {
    return Array.from(this._map.keys());
  }

  stats() {
    return {
      size: this._map.size,
      maxSlots: this.maxSlots,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      keys: this.keys(),
    };
  }
}

export function computeHypBakeZoom(domain) {
  if (!domain || domain.kind !== 'H' || domain.hasIdeal) return 1.0;
  const r = (domain.rMaxP > 0.05 && domain.rMaxP < 0.92)
    ? Math.min(domain.rBox || 1, domain.rMaxP * 1.04)
    : domain.rBox;
  if (!(r > 0.05 && r < 0.92)) return 1.0;
  return Math.round(Math.min(5.5, Math.max(1.0, 0.94 / r)) * 4) / 4;
}

/** The fewest pixels the cell's picture may have for one of the screen's at the far end of the cell (farTexels). */
export const FAR_TEXELS = 0.6;
/**
 * How many pixels of the cell's picture stand for one of the screen's at the cell's farthest finite corner, with that
 * corner in the middle of the screen. The picture is the disc about the cell's own middle, and a disc makes things small
 * toward its rim, by 1 − r². So a large cell is sharp about its middle and coarse at its ends: on seventeen 2s a
 * sixteenth of a pixel, and the bands in the middle of his iPad were blocks and blurs (his note and picture of Sat 12 Dec
 * 2026, 17:49: "The Voronoi diagram is super pixelated right now in the middle"). physRpx: the disc's radius, device px.
 */
export function farTexels(domain, bakeSize, physRpx) {
  const r = domain && Number.isFinite(domain.rMaxP) ? Math.min(0.9999, Math.max(0, domain.rMaxP)) : 0;
  return (0.5 * bakeSize * computeHypBakeZoom(domain) * (1 - r * r)) / Math.max(1, physRpx);
}

export function resolveHypTargetRpx(opts, domain = null) {
  const hasColorSym = Boolean(
    (domain && domain.colorSym)
    || (opts && (opts.colorSym || (opts.domain && opts.domain.colorSym) || (opts.model && opts.model.st && opts.model.st.colorSym))),
  );
  if (opts && Number.isFinite(opts.Rpx) && opts.Rpx > 0) {
    const z = Number.isFinite(opts.zoom) && opts.zoom > 0 ? opts.zoom : 1;
    const baseRpx = opts.Rpx / z;
    const minRpx = hasColorSym ? 380 : 80;
    return Math.max(minRpx, Math.round(baseRpx / 2) * 2);
  }
  return 380;
}

/**
 * The plane's scale at zoom 1 (CSS px to a unit), which its picture is baked at: on as many pixels to the CSS pixel as
 * the atlas has for it, as the disc's is (resolveHypTargetRpx). So a band, a mark, a mirror and the edge of a figure
 * have in the atlas the size the other painter draws them at, and the two show one picture. Until Sat 12 Dec 2026 a
 * pixel of the atlas counted for a CSS pixel: on 632 a band was half as wide as the other painter's and a mark was a
 * speck, and all of them jumped in one frame where a zoom passed 0.6 and 2.1 (his note of Fri 11 Dec 2026, 22:04: "If
 * I zoom out, the outline of the thing just appears and disappears"; for `o` his word was the same on Mon 7 Dec).
 * In steps of half a pixel to the unit, so a window drawn larger does not bake at every step. 0: not known.
 */
export function resolveEuclidTargetScale(opts) {
  const z = opts && Number.isFinite(opts.zoom) && opts.zoom > 0 ? opts.zoom : 1;
  const s = opts && Number.isFinite(opts.scaleE) && opts.scaleE > 0 ? opts.scaleE / z : 0;
  return s > 4 ? Math.round(2 * s) / 2 : 0;
}

/**
 * Compute Euclidean canonical bake framing metrics for a periodic wallpaper / 2222 domain.
 */
export function computeEuclidBakeMetrics(domain, bakeSize = 1024) {
  const e1 = domain && domain.e1 ? domain.e1 : [2, 0];
  const e2 = domain && domain.e2 ? domain.e2 : [0, 2];
  const halfX = 0.5 * (Math.abs(e1[0]) + Math.abs(e2[0]));
  const halfY = 0.5 * (Math.abs(e1[1]) + Math.abs(e2[1]));
  const halfSpan = Math.max(0.5, Math.max(halfX, halfY) * 1.12);
  const bakeScaleE = (0.5 * bakeSize) / halfSpan;
  const maxLat = Math.max(Math.hypot(e1[0], e1[1]), Math.hypot(e2[0], e2[1]));
  const canonR = Math.SQRT2 * halfSpan + maxLat + 2.0;
  return { halfSpan, bakeScaleE, canonR };
}

/**
 * Pack up to MAX_FLUID_WALLS Dirichlet half-spaces into std140 WallBlock layout.
 */
export function packDomainWalls(domain, outBuf = null) {
  const buf = outBuf || new Float32Array(MAX_FLUID_WALLS * 4 * 4);
  const walls = (domain && domain.walls) || [];
  const count = Math.min(MAX_FLUID_WALLS, walls.length);
  const stride0 = 0;
  const stride1 = MAX_FLUID_WALLS * 4;
  const stride2 = MAX_FLUID_WALLS * 8;
  const stride3 = MAX_FLUID_WALLS * 12;
  let minWz = Infinity;
  for (let i = 0; i < count; i++) {
    const wall = walls[i];
    const w = wall.w;
    const gInv = wall.gInv;
    if (w[2] < minWz) minWz = w[2];
    const o = i * 4;
    buf[stride0 + o + 0] = w[0];
    buf[stride0 + o + 1] = w[1];
    buf[stride0 + o + 2] = w[2];
    buf[stride0 + o + 3] = wall.flip ? -1.0 : 1.0;

    buf[stride1 + o + 0] = gInv[0];
    buf[stride1 + o + 1] = gInv[3];
    buf[stride1 + o + 2] = gInv[6];
    buf[stride1 + o + 3] = wall.colorSwap || 0;

    buf[stride2 + o + 0] = gInv[1];
    buf[stride2 + o + 1] = gInv[4];
    buf[stride2 + o + 2] = gInv[7];
    // (a mirror's wall: what makes of the difference of a point's two heights the sinh of its way to the mirror; 0 for any
    // other. A reflection has trace 1, a glide along its line more)
    buf[stride2 + o + 3] = wall.flip && Math.abs(gInv[0] + gInv[4] + gInv[8] - 1) < 1e-6 ? 1 / Math.sqrt(Math.max(1e-9, 2 * (w[2] - 1))) : 0.0;

    buf[stride3 + o + 0] = gInv[2];
    buf[stride3 + o + 1] = gInv[5];
    buf[stride3 + o + 2] = gInv[8];
    buf[stride3 + o + 3] = 0.0;
  }
  // (and 1 for a mirror that runs up a cusp, where it and another meet at the plane's edge: the product of their unit normals is -1)
  for (let i = 0; i < count; i++) for (let j = 0; j < i; j++) {
    const [a, b] = [walls[i].w, walls[j].w], [si, sj] = [buf[stride2 + 4 * i + 3], buf[stride2 + 4 * j + 3]];
    if (si > 0 && sj > 0 && Math.abs(si * sj * (a[0] * b[0] + a[1] * b[1] - (a[2] - 1) * (b[2] - 1)) + 1) < 1e-5) buf[stride3 + 4 * i + 3] = buf[stride3 + 4 * j + 3] = 1;
  }
  const inradiusCosh = count === 0
    ? 1e9
    : Math.max(1.0, Math.sqrt(0.5 * (1.0 + Math.max(1.0, minWz))) - 1e-3);
  return { buf, wallCount: count, inradiusCosh };
}

/**
 * The cell that a print repeats by: the lattice's own; or, where its copies have colours by turns (the Pebbles of a torus:
 * four colours, two by two), twice as long along both steps. Made once for a piece.
 */
export function printCell(opts, domain) {
  if (!Array.isArray(opts.collar) || !opts.collar.some((c) => c && c.cosetColors)) return domain;
  if (!domain.byFours) domain.byFours = { ...domain, key: domain.key + '|x4', e1: domain.e1.map((v) => 2 * v), e2: domain.e2.map((v) => 2 * v), inv: domain.inv.map((v) => v / 2) };
  return domain.byFours;
}

/** Does the picture show the whole of a flat surface's plane, to infinity: is its chart one that ends at a circle, Riemann's sphere or the projective disc? */
export const wholePlane = (opts) => !!opts && opts.kind === 'E' && roundRim('E', opts.chart);

/** Is the picture a weave that the atlas has: the Weave of a wallpaper, and the pillow's Kagome, where the whole plane is in the picture? */
export function atlasWoven(opts) {
  if (!wholePlane(opts) || !opts.model || euclidSubtype(opts.model) !== 'wallpaper') return false;
  const print = opts.printKind || opts.print;
  return opts.woven ? print === 'kagome' && !opts.model.euclid : print === 'weave';
}

/**
 * The print's law, where the folding painter draws it from that and from no atlas (flat-law.js): the Quotient and the Pants
 * where the picture shows the whole plane. In the plane chart the other painter draws them, piece by piece, as sharp at any
 * zoom, and there is no infinity in that picture. null for every other print.
 */
export const lawOf = (opts) => (wholePlane(opts) ? flatLawOf(opts.model, opts.printKind || opts.print, opts.collar && opts.collar.cut) : null);

function patternFingerprint(opts) {
  if (!opts) return '';
  const parts = [];
  if (opts.printKind) parts.push('p:' + opts.printKind);
  if (opts.woven) parts.push('w:1');
  if (atlasWoven(opts)) parts.push(opts.weave?.some(g => g.on) ? 'weave:lit' : 'weave');
  if (opts.gap !== undefined) parts.push('g:' + Number(opts.gap).toFixed(4));
  if (opts.levelGap) parts.push('lg:' + Number(opts.levelGap).toFixed(4));
  if (opts.ribbon) parts.push('r:' + Number(opts.ribbon).toFixed(4));
  if (opts.collar && opts.collar.length) {
    let cs = '';
    for (let i = 0; i < opts.collar.length; i++) {
      const c = opts.collar[i];
      if (!c) { cs += '0;'; continue; }
      const strands = c.strands ? c : [c];
      const s0 = strands[0];
      const sc = c.cosetColors ? c.cosetColors.join(',') : (c.strands
        ? Array.prototype.map.call(c, (s) => (s && (s.color || s.flipColor) ? `${s.color || ''}/${s.flipColor || ''}` : '')).join(',')
        : '');
      cs += `${strands.length}:${s0 ? s0.length : 0}:${s0 && s0.look ? s0.look : 'm'}:${s0 && s0.h ? Number(s0.h).toFixed(3) : ''}:${s0 && s0.i0 !== undefined ? s0.i0 : ''}:${c.flipColor || ''}:${sc};`;
    }
    parts.push('col:' + cs);
  }
  if (opts.commas && opts.commas.polys) {
    let ps = '';
    const polys = opts.commas.polys;
    const sizes = opts.commas.size || [];
    for (let i = 0; i < polys.length; i++) {
      const p = polys[i];
      const p0 = p && p[0];
      ps += `${p ? p.length : 0}:${p0 && p0[0] ? Number(p0[0][0]).toFixed(3) : ''}:${sizes[i] || ''};`;
    }
    parts.push('com:' + ps);
    if (opts.commas.under) parts.push('u:1');
  }
  if (Array.isArray(opts.theta) && opts.theta.some((v) => v)) {
    parts.push('th:' + opts.theta.map((v) => Number(v || 0).toFixed(4)).join(','));
  }
  return parts.join('|');
}

/**
 * The collars' colours under a colour symmetry (color-sym.js; his notes of Wed 9 Dec 2026): a corner's collar is in
 * the ink of the slot of what stands on that corner (cornerSlots), in place of the page's colour for it. A collar is
 * whole round its corner where both of the corner's walls keep that slot: round the 8-corner in the colour of its
 * octagon, round the 2-corner, across the octagon's edge, in the third colour. Round the 3-corner it is in all
 * three. Null where there is no colour symmetry.
 */
export function symCollarColors(domain, opts) {
  if (!domain || domain.kind !== 'H' || !domain.colorSym || !domain.colorSym.inks || !opts || !opts.model) return null;
  let feats;
  try { feats = featuresOf(opts.model); } catch { return null; }
  const slots = cornerSlots(domain), base = Array.isArray(opts.colors) && opts.colors.length ? opts.colors : feats.map((x) => x.color);
  return base.map((c, f) => {
    const ft = feats[f], slot = ft && ft.kind === 'corner' ? slots.get(ft.order) : undefined;
    return slot === undefined ? c : hexOfRgb(domain.colorSym.inks[slot].a);
  });
}

/**
 * The chosen features whose bands have the yellow line round them, or null: where the picture has bands, the line lies
 * under them (chain-gl-ribbons.js, drawRibbonsLayer), so it is painted into the picture of one cell with them. What else
 * shows that a feature is chosen (its point, its cuff, its line) lies on top and is the pane's (disc-paint-2d.js).
 */
export function litBandsOf(opts) {
  const lit = opts && opts.collar && opts.collar.length && opts.selC ? litEntries(opts.collar, opts.selC) : null;
  return lit && lit.size ? lit : null;
}

/**
 * Deterministic LRU bake cache key independent of viewport (st.view, st.root, chart, uhpAngle, zoom).
 */
export function buildDomainBakeKey(opts, domain, bakeSize, bakeZoom = 1.0) {
  const domKey = (domain && domain.key) || (opts.model ? domainShapeKey(opts.model) : (opts.kind || 'H'));
  const colors = Array.isArray(opts.colors) ? opts.colors.join(',') : '';
  const orders = Array.isArray(opts.orders) ? opts.orders.map((v) => (Number.isFinite(v) ? v : 'inf')).join(',') : '';
  const markSet = opts.mark && opts.mark.size ? Array.from(opts.mark).sort((a, b) => a - b).join(',') : '';
  const markUnits = Array.isArray(opts.markUnit) ? opts.markUnit.map((v) => Number(v).toFixed(3)).join(',') : '', most = opts.marks === false ? '' : markMost(opts.W, opts.H);
  const litBands = litBandsOf(opts), litTag = litBands ? '|lit=' + Array.from(litBands).sort((a, b) => a - b).join(',') : '';
  const omitTag = (opts.marks !== false && opts.omitGen && opts.omitGen.omit) ? '|og=' + opts.omitGen.omit.key : '';
  const theme = `${opts.dark ? 1 : 0}|${opts.ground || ''}|${opts.edge || ''}|${opts.ink || ''}|${opts.mirrorInk || ''}|${opts.marks === false ? 0 : opts.mirrors === false ? 2 : 1}${omitTag}`;
  const pat = patternFingerprint(opts);
  const rTag = ((opts.kind || 'H') === 'H' && opts && Number.isFinite(opts.Rpx) && opts.Rpx > 0)
    ? '|r=' + resolveHypTargetRpx(opts, domain)
    : opts && opts.kind === 'E' ? '|s=' + resolveEuclidTargetScale(opts) : '';
  return `${domKey}|${opts.kind || 'H'}|sz=${bakeSize}|z=${Number(bakeZoom).toFixed(3)}|${theme}|c=${colors}|o=${orders}|m=${markSet}|mu=${markUnits}|${most}${litTag}|${pat}${rTag}`;
}

/**
 * Determine whether domain-gl can render the given draw options.
 */
export function canRenderDomainGL(opts, { gl = null, chainGL = null, domain = null, checkFlags = true } = {}) {
  if (checkFlags && !flag('domain.gl')) return false;
  if (!opts || (opts.fluid && !opts.marksAlone) || opts.over) return false;
  if (opts.kind === 'B') return false;
  if (gl && typeof gl.isContextLost === 'function' && gl.isContextLost()) return false;
  if (chainGL && typeof chainGL.isReady === 'function' && !chainGL.isReady()) return false;

  if (opts.kind === 'S') {
    return !!(opts.sphereCanonScene && chainGL && typeof chainGL.renderSphere === 'function');
  }

  if (opts.weave && opts.weave.length && !atlasWoven(opts) && !opts.marksAlone) {
    return false;
  }

  if (chainGL && typeof chainGL.renderToFbo !== 'function') return false;

  const dom = domain || opts.domain || (opts.model ? buildFluidDomain(opts.model) : null);
  if (!dom || dom.kind !== opts.kind) return false;

  const hasCollarPred = (pred) => Array.isArray(opts.collar) && opts.collar.some((c) => {
    if (!c) return false;
    if (pred(c)) return true;
    return c.strands ? Array.prototype.some.call(c, pred) : false;
  });

  if (opts.kind === 'H') {
    if (!Array.isArray(dom.walls) || dom.walls.length === 0 || dom.walls.length > MAX_FLUID_WALLS) return false;
    if (!opts.model) return false;
    if (hasCollarPred((x) => !!(x.flipColor || x.color || x.cosetColors))) return false;
    return true;
  }

  if (opts.kind === 'E') {
    if (dom.frieze || dom.rosette) return false;
    const ec = opts.chart || 'plane';
    if (ec !== 'plane' && ec !== 'proj' && !asBall(ec) && ec !== 'disc') return false;
    if (!Array.isArray(dom.e1) || !Array.isArray(dom.e2) || !Array.isArray(dom.inv)) return false;
    if (!opts.model) return false;
    // (the marks alone, over a print that has a canvas of its own: they are in no atlas, and on these charts alone)
    if (opts.marksAlone) return wholePlane(opts);
    if (lawOf(opts)) return true;
    // (stones that have colours by turns, tagBandPebbleColors and the torus' in prints.js, lie in the cell as the others do,
    // printCell. In the plane chart the other painter draws them, at rest and in motion)
    if (!wholePlane(opts) && hasCollarPred((x) => !!(x.cosetColors || x.color))) return false;
    return true;
  }

  return false;
}
