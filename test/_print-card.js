// _print-card.js — what the pass that draws an open tile in its print (src/gl3-printed.js) tells the card, and what the program shows by that at a place of the pane: by the program's own lines, run in Node (_glsl.js).
//
//   drawsOf(told, pane, parts, size)     -> the draws of what the stage is told, in their order: { sheet, uniforms, x: (gx, gy, side) -> which place of the tile stands there in that draw (side -1: on the far half of a ball, 1: on the near one), shows: (gx, gy, side) -> … }
//        pane      { width, height, openW, density }, as src/open-picture.js, sightOf, has it;   parts: { places } of their texture (src/open-picture.js, packed), where the card has one;   size: the picture's side, px
//   besideThePage(told, pane, size, { nx, ny })   -> what the page takes to be read at so many places of the pane (src/open-picture.js, sightOf) beside what the draws show that cover each of them: { rest, way, laid, none }: how many are read off the
//        copies at rest, how many off those that are drawn each by itself, how many off a part, and how many of those off one alone (ones); and, in words, the first place where nothing that is drawn shows that. size: the picture's side, px
//        shows     { at: the place of the picture that is read there, base: how much of it is seen, k: how many times finer the rest is, each part by its share, from: [[which part, the place in it, 0 to 1], …] }; null: nothing
import { PRINTED_FRAGMENT, PRINTED_VERTEX, createPrintPass } from '../src/gl3-printed.js';
import { LANDS, printFrame } from '../src/printed-unfold.js';
import { meshOff } from '../src/open-landed.js';
import { packed, sightOf } from '../src/open-picture.js';
import { PLANES, apply } from '../src/three-planes.js';
import { inv3, mul3 } from '../src/gl-math.js';
import { poincareOf } from '../src/disc-pole.js';
import { beside, glsl, listener, square } from './_glsl-lines.js';

// (uSkin, uCrisp and the two colours are the stage's own, in the head that all its programs have: the print is a picture, and no fluid)
const SOURCE = PRINTED_VERTEX + PRINTED_FRAGMENT, CAMERA = { VP: new Float32Array(16), eye: [0, 0, 5], q: [0, 0, 0, 1], dist: 5, tg: [0, 0, 0], P: new Float32Array(16).fill(1), r: [1, 0, 0], u: [0, 1, 0] };

export function drawsOf(told, { width, height, openW = width, density = 2 }, parts = null, size = 1) {
  // (how a value changes from pixel to pixel is asked only where there are parts: that is four times the work)
  const { gl, told: now } = listener(SOURCE), draws = [], list = told.parts ?? [], next = list.length > 0 && [2 / (width * density), 2 / (height * density)], drawn = (sheet) => { draws.push(drawOf({ ...now }, sheet, list, told.shape.view, { size, next, places: parts?.places })); };
  gl.drawElements = () => drawn(false); gl.drawArrays = () => drawn(true);
  createPrintPass(gl, { p: {}, u: new Proxy({}, { get: (_, k) => String(k) }) }, 3)(told, CAMERA, width, height, () => {}, openW, { theme: null, px: density, finer: parts && { unit: 4, bind() {}, ...parts } });
  return draws;
}

function drawOf(uniforms, sheet, parts, view, { size, next, places: { wide, high, at: lie } = {} }) {
  const { uFrame: [x, y, kappa], uShift, uPlace, uPole, uCopies } = uniforms, plane = PLANES[kappa], v = { uSkin: 0, uCrisp: 0, uFront: [0, 0, 0], uBack: [0, 0, 0], ...uniforms }, inPane = (gx, gy) => [(gx - uShift[0]) / x, (gy - uShift[1]) / y];
  let got = null;
  v.uTorus = Object.assign((at) => { got.at = at; return [1, 0, 0, 0]; }, { size: [size, size] });
  v.uFine = Object.assign((at) => { const X = at[0] * wide, Y = at[1] * high, part = lie.findIndex(([x, y, w, h]) => X > x && X < x + w && Y > y && Y < y + h), [x, y, w, h] = lie[part]; got.from.push([part, (X - x) / w, (Y - y) / h]); return [0, parts[part].k, 0, 0]; }, { size: [wide, high] });
  const vertex = glsl(SOURCE, v), fragment = glsl(SOURCE, v), back = sheet ? mul3(inv3(view), uniforms.uSource) : inv3(uPlace);
  /** (of a round body the near half, or the far one, which is seen from within where nothing of the near one is) */
  function there(gx, gy, side) {
    const [a, b] = inPane(gx, gy), r = a * a + b * b;
    if (kappa && r >= 1) return null;
    return kappa > 0 ? plane.lift(...poincareOf(a, b, uPole)) : kappa ? [a, b, side * Math.sqrt(1 - r)] : [a, b, 1];
  }
  const tileAt = (gx, gy, side = 1) => { const q = there(gx, gy, side), p = q && apply(back, q); return p && kappa ? plane.unit(p) : p; };
  return {
    sheet, uniforms, x: tileAt,
    shows(gx, gy, side = 1) {
      function put(gx, gy) {
        const q = there(gx, gy, side), p = tileAt(gx, gy, side);
        if (!q || !p || (kappa < 0 && !sheet && !(p[2] > -0.999))) return false;
        got = { at: null, from: [] }; v.vPic = inPane(gx, gy);
        // (as PRINTED_VERTEX has it: a place of the disc is read where the pixel lies, one of the plane or of the globe by its corners)
        const uv = plane.flat(p); v.vCol = sheet ? [...v.vPic, 0, 1] : kappa > 0 && uCopies ? [...v.vPic, 0, 1] : [...vertex('project', uv, square(v.uSource), 1), 0, 1];
        return true;
      }
      if (!put(gx, gy)) return null;
      const show = () => fragment('printTile'), c = next ? beside((n) => { put(gx + (n === 1 && next[0]), gy + (n === 2 && next[1])); }, show) : show();
      // (what lies past the waist of a funnel has one colour, and no picture)
      return c && got.at && { at: got.at, base: c[0], k: c[1], from: got.from };
    },
  };
}

export function besideThePage(told, pane, size, { nx = 24, ny = 16 } = {}) {
  const { cell, shape, tile, parts, partsIn } = told, look = sightOf(told, pane, size), places = parts?.length ? packed(parts, partsIn?.size ?? size) : null, draws = drawsOf(told, pane, places && { places }, size), [mesh, ...ways] = draws;
  const f = printFrame(told, pane.width, pane.height, pane.openW), plane = PLANES[f.kappa], { copies, reach = Infinity } = shape, O = [0, 0, 1], got = { rest: 0, way: 0, laid: 0, none: null, draws };
  const step = [2 / (pane.width * pane.density), 2 / (pane.height * pane.density)];
  /** How many of the screen's px one px of what that draw shows there covers. */
  function fineness(d, s, gx, gy, { soft, was = soft, within }) {
    const side = within ? -1 : 1, [[n, ...at] = []] = s.from, beside = s.base < 1e-9 && s.from.length === 1 ? [d.shows(gx + step[0], gy, side), d.shows(gx, gy + step[1], side)].map((q) => q?.from.length === 1 && q.from[0][0] === n && q.from[0].slice(1)) : [];
    if (!beside.length || !beside.every(Boolean)) return 1 / (s.base / soft + s.k / was);
    const [ax, ay, bx, by] = beside.flatMap((q) => q.map((v, c) => (v - at[c]) * places.at[n][2 + c])), sum = ax * ax + ay * ay + bx * bx + by * by, det = ax * by - ay * bx; ones++;
    return 1 / Math.sqrt(Math.max(1e-30, (sum - Math.sqrt(Math.max(0, sum * sum - 4 * det * det))) / 2));
  }
  let ones = 0;
  const resting = cell.own || !shape.landed || meshOff(f.camera, (f.x * pane.width * pane.density) / 2) ? 0 : shape.landed.at(Math.min(1, tile / LANDS[1])).count;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const gx = -1 + (2 * i + 1) / nx, gy = -1 + (2 * j + 1) / ny, p = look(gx, gy), side = p?.within ? -1 : 1; if (!p) continue;
    // (the same place of the picture, to a tenth of a px of it, and as fine to a hundredth: six units from the tile the two reckonings are a thirtieth of a px apart, and which of 384 places is over a tighter bound goes by the machine. Where a part
    // has all of it that is measured in the part itself, by the px beside it: the part may be one of an earlier picture, whose px has another size there)
    const shows = (d) => { const s = d.shows(gx, gy, side); return !!s && Math.hypot(s.at[0] - p.worn[0], s.at[1] - p.worn[1]) < 0.1 / size && Math.abs(fineness(d, s, gx, gy, p) / p.seen - 1) < 1e-2; };
    const y = mesh.x(gx, gy, side), lies = !mesh.sheet && Array.from({ length: resting }, (_, n) => n).some((n) => plane.dist(plane.unit(apply(copies.at(n, 1), O)), y) < 1.05 * reach);
    const which = (mesh.sheet || lies) && shows(mesh) ? 'rest' : (resting ? ways : draws).some((d) => (d.sheet || plane.dist(O, d.x(gx, gy, side)) < 1.05 * reach) && shows(d)) ? 'way' : null;
    if (which) got[which]++; else got.none ??= `the pane's place ${gx.toFixed(2)}, ${gy.toFixed(2)} is taken to be read at ${p.worn.map((c) => c.toFixed(3))}, ${p.seen.toFixed(2)} px to one, and nothing that is drawn there is`;
    got.laid += p.seen < 0.9 * p.soft;
  }
  return { ...got, resting, ones };
}
