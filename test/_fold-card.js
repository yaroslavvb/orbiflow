// _fold-card.js — a picture of the Clocks' painter (src/clocks-fold-gl.js) worked out in plain Node, pixel by pixel: the painter's own fragment shader, run by _glsl-card.js, by the numbers that the painter itself hands
// to the card (_glsl-lines.js, listener) and the tables that it makes. So a test asks what is seen, and no second copy of the shader.
//
//   const at = foldCard(pic, { dpr, backed, more })     pic: foldPicture's; more: uniforms told otherwise ({ uLineA: 0 })
//   at(x, y)                                            the colour at a place of the picture, css px: [r, g, b, a]
import { MAX_FLUID_WALLS } from '../src/domain-capacity.js';
import { FOLD_FS, createFoldPainter, foldOf } from '../src/clocks-fold-gl.js';
import { KIND_WIDE, bakeScroll, frontAt, packKinds } from '../src/clocks-ball-gl.js';
import { listener } from './_glsl-lines.js';
import { shader } from './_glsl-card.js';

/** The numbers `px`, w by h fours of them, read as a card reads a texture: between the four places about one, or (texelFetch) at one. */
function texture(px, w, h) {
  const texel = (i, j) => { const o = 4 * (Math.max(0, Math.min(h - 1, j)) * w + Math.max(0, Math.min(w - 1, i))); return [px[o], px[o + 1], px[o + 2], px[o + 3]]; };
  return ([x, y], _lod, isPlace) => {
    if (isPlace) return texel(x, y);
    const u = x * w - 0.5, v = y * h - 0.5, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, a = texel(i, j), b = texel(i + 1, j), c = texel(i, j + 1), d = texel(i + 1, j + 1);
    return a.map((_, k) => (1 - t) * ((1 - s) * a[k] + s * b[k]) + t * ((1 - s) * c[k] + s * d[k]));
  };
}

export function foldCard(pic, { dpr = 1, backed = true, more = {} } = {}) {
  const w = Math.round(pic.W * dpr), h = Math.round(pic.H * dpr), { gl, told } = listener(FOLD_FS), { set, seeds } = pic, F = foldOf(set), B = bakeScroll(), S = 256, spine = new Float32Array(4 * S);
  createFoldPainter(gl, { prog: {}, u: new Proxy({}, { get: (_, name) => (name in told ? name : null) }) }).draw({}, w, h, pic, backed);
  for (let i = 0; i < S; i++) spine.set(frontAt(i / (S - 1)), 4 * i);
  const row = (k) => Array.from({ length: MAX_FLUID_WALLS }, (_, i) => Array.from(F.buf.subarray(4 * (k * MAX_FLUID_WALLS + i), 4 * (k * MAX_FLUID_WALLS + i) + 4)));
  const sh = shader(FOLD_FS);
  sh.set({
    ...told, uSeedN: [seeds.nx, seeds.ny], uWallW: row(0), uWallInv0: row(1), uWallInv1: row(2), uWallInv2: row(3), uSeeds: texture(seeds.at, 3 * seeds.nx, seeds.ny), uTips: texture(F.tips, 2, Math.max(1, F.wallCount)), uTimes: ([i, j]) => [F.times[j * set.N + i], 0, 0, 0],
    uKind: texture(packKinds(pic.cls, pic.still), KIND_WIDE, pic.cls.length), uScroll: texture(B.px, B.n, B.n), uSpine: texture(spine, S, 1), ...more,
  });
  return Object.assign((x, y) => sh.run({ gl_FragCoord: [x * dpr, h - y * dpr, 0, 1] }).o, { told, call: sh.call });
}
