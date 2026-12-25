// _print-card.js — what the pass that draws an open tile in its print (src/gl3-printed.js) tells the card, and what the program shows by that at a place of the pane: by the program's own lines, run in Node (_glsl.js).
//
//   drawsOf(told, pane, parts)     -> the draws of what the stage is told, in their order: { sheet, uniforms, x: (gx, gy) -> which place of the tile stands there in that draw, shows: (gx, gy) -> … }
//        pane      { width, height, openW, density }, as src/open-picture.js, sightOf, has it;   parts: { grid } of their texture (src/gl3-torus-tile.js, createFinerTiles), where the card has one
//        shows     { at: the place of the picture that is read there, base: how much of it is seen, k: how many times finer the rest is, each part by its share, from: [[which part, the place in it, 0 to 1], …] }; null: nothing
import { PRINTED_FRAGMENT, PRINTED_VERTEX, createPrintPass } from '../src/gl3-printed.js';
import { PLANES, apply } from '../src/three-planes.js';
import { inv3, mul3 } from '../src/gl-math.js';
import { poincareOf } from '../src/disc-pole.js';
import { glsl, listener, square } from './_glsl.js';

// (uSkin and uCrisp are the stage's own, in the head that all its programs have: the print is a picture, and no fluid)
const SOURCE = PRINTED_VERTEX + PRINTED_FRAGMENT, CAMERA = { VP: new Float32Array(16), eye: [0, 0, 5], q: [0, 0, 0, 1], dist: 5, tg: [0, 0, 0], P: new Float32Array(16).fill(1), r: [1, 0, 0], u: [0, 1, 0] };

export function drawsOf(told, { width, height, openW = width, density = 2 }, parts = null) {
  const { gl, told: now } = listener(SOURCE), draws = [], list = told.parts ?? [], drawn = (sheet) => { draws.push(drawOf({ ...now }, sheet, list, told.shape.view)); };
  gl.drawElements = () => drawn(false); gl.drawArrays = () => drawn(true);
  createPrintPass(gl, { p: {}, u: new Proxy({}, { get: (_, k) => String(k) }) }, 3)(told, CAMERA, width, height, () => {}, openW, { theme: null, px: density, finer: parts && { unit: 4, bind() {}, ...parts } });
  return draws;
}

function drawOf(uniforms, sheet, parts, view) {
  const { uFrame: [x, y, kappa], uShift, uPlace, uPole, uCopies } = uniforms, plane = PLANES[kappa], v = { uSkin: 0, uCrisp: 0, ...uniforms }, inPane = (gx, gy) => [(gx - uShift[0]) / x, (gy - uShift[1]) / y];
  let got = null;
  v.uTorus = (at) => { got.at = at; return [1, 0, 0, 0]; };
  v.uFine = (at) => { const [i, j] = at.map((c, n) => Math.floor(c / v.uPartsIn[n])), part = j * Math.round(1 / v.uPartsIn[0]) + i; got.from.push([part, at[0] / v.uPartsIn[0] - i, at[1] / v.uPartsIn[1] - j]); return [0, parts[part].k, 0, 0]; };
  const vertex = glsl(SOURCE, v), fragment = glsl(SOURCE, v), back = sheet ? mul3(inv3(view), uniforms.uSource) : inv3(uPlace);
  /** (of a round body the near half) */
  function there(gx, gy) {
    const [a, b] = inPane(gx, gy), r = a * a + b * b;
    if (kappa && r >= 1) return null;
    return kappa > 0 ? plane.lift(...poincareOf(a, b, uPole)) : kappa ? [a, b, Math.sqrt(1 - r)] : [a, b, 1];
  }
  const tileAt = (gx, gy) => { const q = there(gx, gy), p = q && apply(back, q); return p && kappa ? plane.unit(p) : p; };
  return {
    sheet, uniforms, x: tileAt,
    shows(gx, gy) {
      const q = there(gx, gy), p = tileAt(gx, gy);
      if (!q || !p || (kappa < 0 && !sheet && !(p[2] > -0.999))) return null;
      got = { at: null, from: [] }; v.vPic = inPane(gx, gy);
      // (as PRINTED_VERTEX has it: a place of the disc is read where the pixel lies, one of the plane or of the globe by its corners)
      const uv = plane.flat(p); v.vCol = sheet ? [...v.vPic, 0, 1] : kappa > 0 && uCopies ? [...v.vPic, 0, 1] : [...vertex('project', uv, square(v.uSource), 1), 0, 1];
      const c = fragment('printTile');
      return c && { at: got.at, base: c[0], k: c[1], from: got.from };
    },
  };
}
