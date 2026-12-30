// fluid-veil.js — how much of the ink is shown at each place of a copied piece of surface ("Time + Color" on a surface
// with a cusp or a funnel). Pure maps and one small texture.
//
// On the surface's own piece the ink ends in a cusp at one height, the same in every cusp: there the display goes over
// from the fluid's grid to the cusp's own (fluid-shaders-parts-h.js, blendCuspInkH), which no ink reaches. A piece that
// is several copies of the surface has more cusps, each several times as wide. Grids of their own would end the ink at
// a height of theirs, nearer to the tip than in the surface's own picture, and there are only MAX_FLUID_CUSPS of them.
// So on such a piece no cusp has a grid of its own, and the display takes the ink times this veil: all of it up to the
// height TIP_INK[0] of the SURFACE's cusp, none from TIP_INK[1] on.
//
// In a funnel the surface's own piece lets the ink out to a round edge about its middle. On a copied piece such an edge
// would stand nearer to the cuff on one copy than on the next. There the ink goes out to one distance from the cuff, as
// far as the fluid's grid holds on the farthest copy (fluid-domain-ends.js, inkEnds: `flare`).
//
// Both are told in the surface's own measure, so the veil is the same on every copy, and a picture that has the law of
// "Time + Color" keeps it. They are read off the place p by rows of three numbers, one for each tip and each cuff that
// the piece meets: in a cusp l·p = 1 / y, with y the distance from the horizon in the half-plane in which once round
// the surface's cusp is x → x + 1 (the height is s = ln y); beyond a cuff r·p = −sinh(the distance from it).

import { bindTex2D, setTexParams } from './gl-utils.js';
import { smoothstep } from './gl-math.js';

/** The heights in a cusp between which the ink goes out, within `CORE_S_MAX` (1.25) so `tc` cusps do not clip at the 0.60..0.95 handoff band. */
export const TIP_INK = [0.95, 1.25];

/** The last stretch before `flare` over which the ink goes out in a funnel. */
export const FLARE_FADE = 0.5;

/**
 * How much farther out in a funnel the ink may be seen on a piece than on the one before it, while a slider reshapes the surface;
 * and on a tube's strip and ring in a picture than in the last (fluid-loop-slide.js, showOwn).
 * Where a piece takes another middle the grid reaches farther at once: on fff, half a period on one cuff, the ink went
 * from 1.0 to 1.5 beyond every cuff in one step of a Length, a band that lit up by 50 of 255.
 */
export const FLARE_STEP = 0.05;

/** How many texels a side the veil has. */
const VEIL_RES = 512;

/** Into how many steps the way of a row's value is laid along which the ink goes out (fadeOf). */
const FADE_STEPS = 2048;

/** The value of the row `l` at the point p of the hyperboloid. */
export const rowAt = (l, p) => l[0] * p[0] + l[1] * p[1] + l[2] * p[2];

const tipShows = (v) => 1 - smoothstep(TIP_INK[0], TIP_INK[1], -Math.log(Math.max(1e-30, v)));
const cuffShows = (v, flare) => 1 - smoothstep(flare - FLARE_FADE, flare, Math.asinh(-v));

/** The part of the ink that is shown at the point `p` of the copied piece `d`, 0 to 1. */
export function veilAt(d, p) {
  let left = 1;
  for (const l of d.tips) left = Math.min(left, tipShows(rowAt(l, p)));
  for (const r of d.cuffs) left = Math.min(left, cuffShows(rowAt(r, p), d.flare));
  return left;
}

/** Points at the distance `far` beyond the cuff r, `m` of them from end to end of the line. */
export function besideCuff(r, far, m) {
  // (n: the line's unit normal, towards the surface; foot: its point nearest to the middle; dir: along it)
  const n = [r[0], r[1], -r[2]], l = Math.hypot(n[0], n[1]), foot = [(n[0] / l) * n[2], (n[1] / l) * n[2], l], dir = [-n[1] / l, n[0] / l];
  const C = Math.cosh(far), S = Math.sinh(far), out = [];
  for (let i = 0; i < m; i++) {
    const t = 7 * ((2 * i + 1) / m - 1), c = Math.cosh(t), s = Math.sinh(t);
    out.push([C * (foot[0] * c + dir[0] * s) - S * n[0], C * (foot[1] * c + dir[1] * s) - S * n[1], C * foot[2] * c - S * n[2]]);
  }
  return out;
}

/**
 * The byte of the veil at a row's value v, which falls from `all` to `none` as the ink goes out by `shows`. Most of the steps
 * between the two are of one byte from end to end, and there it is read off; only in the others is it worked out. (Under a slider
 * the veil of a copied tube is made anew for every picture: by the formula at each texel that took 4 to 5 ms on the Intel, and 2 to
 * 3 so. Wed 30 Dec 2026)
 */
function fadeOf(all, none, shows) {
  const k = FADE_STEPS / (all - none), byte = (v) => Math.round(255 * shows(v)), ends = Uint8Array.from({ length: FADE_STEPS + 1 }, (_, n) => byte(none + n / k));
  return (v) => { const n = Math.floor(k * (v - none)); return ends[n] === ends[n + 1] ? ends[n] : byte(v); };
}

/**
 * The veil over the box of the fluid's grid: res × res bytes, the rows upwards, 255 where all of the ink is shown. Only
 * the texels where it goes out are looked at: in the disc the points above one height of a cusp are a round disc that
 * touches the rim at the tip, and those beyond one distance from a cuff are what an arc cuts off.
 */
export function veilMap(d, res = VEIL_RES) {
  const out = new Uint8Array(res * res).fill(255);
  const [cx, cy] = d.domCenter, [hx, hy] = d.domHalf, along = Float64Array.from({ length: res }, (_, i) => cx + ((2 * (i + 0.5)) / res - 1) * hx);
  // (a row's value falls from `all`, from where on up all of the ink is shown, to `none`, from where on down none is. Most
  // places lie above or below the two, and need no more than that: the map is made anew at every step of a slider)
  const lay = (l, x0, x1, y0, y1, all, none, fade) => {
    const i0 = Math.max(0, Math.floor(((x0 - cx) / hx * 0.5 + 0.5) * res)), i1 = Math.min(res - 1, Math.ceil(((x1 - cx) / hx * 0.5 + 0.5) * res));
    const j0 = Math.max(0, Math.floor(((y0 - cy) / hy * 0.5 + 0.5) * res)), j1 = Math.min(res - 1, Math.ceil(((y1 - cy) / hy * 0.5 + 0.5) * res));
    for (let j = j0; j <= j1; j++) {
      const y = cy + ((2 * (j + 0.5)) / res - 1) * hy, yy = y * y, a = 2 * l[0], b = 2 * l[1] * y + l[2], c = l[2], row = j * res;
      for (let i = i0; i <= i1; i++) {
        const x = along[i], r2 = Math.min(0.9999, x * x + yy), v = (a * x + b + c * r2) / (1 - r2);
        if (v >= all) continue;
        const left = v <= none ? 0 : fade(v);
        if (left < out[row + i]) out[row + i] = left;
      }
    }
  };
  const top = Math.exp(-TIP_INK[0]), tip = Math.exp(-TIP_INK[1]), inTip = d.tips.length ? fadeOf(top, tip, tipShows) : null;
  for (const l of d.tips) {
    const k = 1 / (l[2] + top), x = -l[0] * k, y = -l[1] * k, r = top * k;
    lay(l, x - r, x + r, y - r, y + r, top, tip, inTip);
  }
  const near = -Math.sinh(d.flare - FLARE_FADE), far = -Math.sinh(d.flare), inCuff = d.cuffs.length ? fadeOf(near, far, (v) => cuffShows(v, d.flare)) : null;
  for (const r of d.cuffs) {
    let x0 = 1, x1 = -1, y0 = 1, y1 = -1;
    const hold = (x, y) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
    for (const p of besideCuff(r, d.flare - FLARE_FADE, 48)) hold(p[0] / (1 + p[2]), p[1] / (1 + p[2]));
    for (let i = 0; i < 64; i++) { const a = (Math.PI * i) / 32, x = Math.cos(a), y = Math.sin(a); if (r[0] * x + r[1] * y + r[2] < 0) hold(x, y); }
    lay(r, x0 - 0.01, x1 + 0.01, y0 - 0.01, y1 + 0.01, near, far, inCuff);
  }
  return out;
}

/** The veil's texture for the display: set(gl, domain) makes it, or puts it away where the piece has none. */
export function createVeil() {
  let tex = null, on = false;
  return {
    set(gl, domain) {
      on = !!(domain && domain.kind === 'H' && domain.tc && Array.isArray(domain.tips) && domain.tips.length + domain.cuffs.length > 0);
      if (!on) return;
      if (!tex) tex = gl.createTexture();
      bindTex2D(gl, tex, 0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, VEIL_RES, VEIL_RES, 0, gl.RED, gl.UNSIGNED_BYTE, veilMap(domain));
      setTexParams(gl, gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.bindTexture(gl.TEXTURE_2D, null);
    },
    on: () => on,
    attach: (gl, unit) => bindTex2D(gl, tex, unit),
    /** The context is gone, and the texture with it. */
    lost() { tex = null; on = false; },
  };
}
