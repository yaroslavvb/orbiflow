// skin-bake.js — the print that a painted figure wears (skin-sheet.js), laid out on Unfold's own flat tile as one picture, in Unfold's own
// WebGL context: so the sheet keeps its print as it opens, and so does every copy of the tile after it.
//
// His note of Tue 22 Dec 2026, 12:28, at ooo: "for the O it keeps the pattern while unfolding, whereas for the triple O the pattern is
// not being used". The surfaces with a printed drawing of their own unfold on the Surface's stage, and end in the Pattern's own canvas.
// All others open in Unfold's renderer, whose paper took two colours and one motif. A point of the sheet is a point of the flat tile
// and, by the painted figure, a place of the pattern: the program that paints the figure draws it here once more, lying flat.
//
//   const bake = createSkinBake(gl, { aniso, gone, back })    aniso: the renderer's (render3d.js, R.aniso): to ask the card anew would wait for the
//                     programs that it is making; gone: the context was lost, and every picture with it; back: it has come again, and a picture can be laid anew
//   bake.ready()      has the card made its program? (begun with the bake; a picture laid before that waits for it)
//   bake.lay({ shape, rule, picture, cell, front, back }, size, px)  -> { tex, box, sides }   the picture, and where it lies on the tile:
//                     a point p of the tile is at (p − box.xy) box.zw of it. rule: the print as a rule (skin-print.js), or null and `picture`
//                     the canvas the Pattern has drawn; front, back: the figure's own colours, where a print ends; px: pixels of it to a CSS pixel.
//                     sides: 2 where the back of the sheet's triangles stands beside their front: a rule has each piece in its other tone
//                     there, as the Pattern has a mirror image. (A drawn print is one ink, seen from either side)

import { GLSL_HEAD } from './gl-utils.js';
import { createPassPrograms } from './fluid-pass-gl.js';
import { createPrintPass, PRINTED_VERTEX } from './gl3-printed.js';
import { patchFragment } from './gl3-shaders.js';
import { TORUS_UNIT, createTorusTile } from './gl3-torus-tile.js';
import { createSkinWear } from './skin-shaders.js';

/** How much of the picture's side the tile fills (printed-unfold.js, printFrame), and what is left of that for its skirt. */
const FILLS = 0.94, ROOM = 1.06;
/** How far past the tile's rim the print goes on, as a share of the tile's size. */
const SKIRT = 0.03;
const UP = new Float32Array([0, 0, 1]), EYE = new Float32Array([0, 0, 5]), LEVEL = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

/**
 * A skirt about a sheet: `far` past each side that no other triangle shares, the places going on as they do in the triangle there, so that the
 * print goes on as the pattern does. A copy of the tile has chords for its curved sides and stands a little over them, and one that is
 * seen small takes in what lies about it: without the skirt either showed the paper as a pale line. (Where the sheet is cut inside, a skirt lies under it.)
 */
export function skirtOf({ tile, uv, tri }, far) {
  const once = new Map(), n = uv.length / 2, at = [], places = [], out = [];
  for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = tri[t + k], b = tri[t + ((k + 1) % 3)], c = tri[t + ((k + 2) % 3)], key = Math.min(a, b) * n + Math.max(a, b);
    if (once.has(key)) once.set(key, null); else once.set(key, [a, b, c]);
  }
  for (const side of once.values()) {
    if (!side) continue;
    const [a, b, c] = side, X = (i) => tile[2 * i], Y = (i) => tile[2 * i + 1], ux = X(b) - X(a), uy = Y(b) - Y(a), vx = X(c) - X(a), vy = Y(c) - Y(a), det = ux * vy - uy * vx, l = Math.hypot(ux, uy);
    // (not at a needle, nor at a side of no length: the last rows of a handle's mouth stand nearer together than their numbers tell)
    if (!(l > 1e-2 * far) || !(Math.abs(det) > 1e-4 * l * l)) continue;
    // (out: across the side, away from the third corner; and that step told by the triangle's own two sides)
    const s = (det > 0 ? far : -far) / l, x = uy * s, y = -ux * s, p = (x * vy - y * vx) / det, q = (ux * y - uy * x) / det, first = places.length / 2;
    const du = p * (uv[2 * b] - uv[2 * a]) + q * (uv[2 * c] - uv[2 * a]), dv = p * (uv[2 * b + 1] - uv[2 * a + 1]) + q * (uv[2 * c + 1] - uv[2 * a + 1]);
    for (const i of [a, b]) for (const k of [0, 1]) { at.push(X(i) + k * x, Y(i) + k * y); places.push(uv[2 * i] + k * du, uv[2 * i + 1] + k * dv); }
    out.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
  }
  return { tile: Float32Array.from(at), uv: Float32Array.from(places), tri: places.length > 131070 ? Uint32Array.from(out) : Uint16Array.from(out) };
}

export function createSkinBake(gl, { aniso = null, gone = () => {}, back = () => {} } = {}) {
  let made = null, flat = null, program = null;
  const begin = () => { program = createPassPrograms(gl, [[GLSL_HEAD + PRINTED_VERTEX, patchFragment(true), { label: 'skin-bake' }]]); };
  begin();
  // (a print that comes while the context is gone is refused, by programs that are begun again and fail: laid by the old ones it left the maker with dead textures, which it went on using)
  gl.canvas.addEventListener?.('webglcontextlost', () => { made = null; begin(); gone(); });
  gl.canvas.addEventListener?.('webglcontextrestored', () => { made = null; begin(); back(); });

  function make(size, sides) {
    if (made && made.size === size && made.sides === sides) return made;
    if (!program.poll(true)) throw program.why();
    const old = made, tex = gl.createTexture(), fbo = gl.createFramebuffer();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(size)) + 1, gl.RGBA8, sides * size, size);
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, ...aniso);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (old) { gl.deleteTexture(old.tex); gl.deleteFramebuffer(old.fbo); }
    const [{ prog: p, u }] = program.list(), pass = () => createPrintPass(gl, { p, u }, TORUS_UNIT);
    made = { size, sides, tex, fbo, passes: old ? old.passes : [pass(), pass()], wear: old ? old.wear : createSkinWear(gl), tile: old ? old.tile : createTorusTile(gl, () => {}) };
    return made;
  }
  /** The skirt and the sheet as they lie on the tile, their places in the pattern as the figure has them: two meshes, and a shape for the printed pass of each. */
  function layFlat(shape) {
    const mesh = shape.mesh.at(1);
    if (flat && flat.of === mesh.uv && flat.tile === mesh.tile) { for (const s of flat.shapes) s.view = shape.view; return flat; }
    const { tile } = mesh;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < tile.length; i += 2) { x0 = Math.min(x0, tile[i]); x1 = Math.max(x1, tile[i]); y0 = Math.min(y0, tile[i + 1]); y1 = Math.max(y1, tile[i + 1]); }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, wide = Math.max(x1 - x0, y1 - y0), half = (ROOM * wide) / 2, by = FILLS / (2 * half);
    const shapes = [skirtOf(mesh, SKIRT * wide), mesh].map(({ tile, uv, tri }) => {
      const n = uv.length / 2, pos = new Float32Array(3 * n), norm = new Float32Array(3 * n);
      for (let i = 0; i < n; i++) { pos[3 * i] = (tile[2 * i] - cx) / half; pos[3 * i + 1] = (tile[2 * i + 1] - cy) / half; norm[3 * i + 2] = 1; }
      const lying = { pos, norm, uv, tri };
      return { ...shape, ends: null, mesh: { at: () => lying } };
    });
    flat = { of: mesh.uv, tile, box: new Float32Array([cx - 0.5 / by, cy - 0.5 / by, by, by]), shapes };
    return flat;
  }

  return {
    ready: () => program.poll() || program.failed(),
    lay({ shape, rule = null, picture = null, cell = null, front, back }, size = 2048, px = 1) {
      // (between two of its pictures the renderer has its canvas bound, blending and depth on, and sets the rest at the head of each: render3d-passes.js,
      // drawScene. So it is left so below, and nothing of it is asked for here. A question to the card waits for all it has in hand: with the Jets on *632, 14 ms of a frame of 16)
      const sides = rule ? 2 : 1, lying = layFlat(shape), { tex, fbo, passes, wear, tile } = make(size, sides);
      for (const k of [gl.BLEND, gl.DEPTH_TEST, gl.CULL_FACE, gl.STENCIL_TEST, gl.SCISSOR_TEST]) gl.disable(k);
      gl.colorMask(true, true, true, true);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      wear.set(rule);
      if (!rule) tile(picture);
      for (let side = 0; side < sides; side++) {
        const common = ({ u }) => {
          gl.uniformMatrix4fv(u.uVP, false, LEVEL); gl.uniform3fv(u.uEye, EYE); gl.uniform3fv(u.uLight, UP);
          gl.uniform3fv(u.uFront, side ? back : front); gl.uniform3fv(u.uBack, back);
        };
        gl.viewport(side * size, 0, size, size);
        // (t 0: a mesh lies in the picture's plane as its own points say, unlit)
        lying.shapes.forEach((s, k) => passes[k]({ shape: s, t: 0, tile: 0, cell, zoom: 1, cellScale: 1 }, { q: [0, 0, 0, 1] }, size, size, common, size, { wear, px, near: 1, behind: (side > 0) === (shape.front === 'up') ? 2 : 0 }));
      }
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.generateMipmap(gl.TEXTURE_2D);
      gl.bindVertexArray(null); gl.useProgram(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
      gl.enable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
      return { tex, box: lying.box, sides };
    },
  };
}
