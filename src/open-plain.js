// open-plain.js — the copies of an open tile that wears no print, as the stage draws those that have come to rest: in one draw (gl3-printed.js, tiles).
//
// Under Plain a copy has the colour of the side that it shows, and a comma (open-comma.js). The comma lies on the tile and nowhere else in the picture: a mesh of all the copies that is read where a pixel
// lies, as a print is (open-landed.js), cannot have it. So each copy was a draw of its own, 1,203 of them in every picture of the last fifth of ∗642, 237 and 433: a millisecond on his laptop, and
// several on a phone. Here the card is handed the tile once, and where each copy stands.
//
// Where on the tile a pixel lies is asked of the pixel, back along the copy's own motion. (The flat tile is its outline, in long thin triangles: a place that is mixed from their corners is up to 100 px out.)
//
//   createPlainPass(gl, program)   -> { draw, first }
//        draw(f, { flat, copies, landed, stand, from, to, camera, depth, side, comma, inks, gone })
//                                  the copies from … to - 1 at rest. f: the frame of the printed pass (printFrame); flat: the tile, { uv, tri }; landed: the mesh of
//                                  them all (open-landed.js), for those that the card cannot move itself; stand: from where it is told of them, once a hand has gone far out (there); camera: from the plane into the picture; inks: the colours of
//                                  the figure's outside and inside; side: which of the two the tile shows (1, its outside); gone: how much of them is gone
//        first(laid)               the first draw of its layout, with nothing to see (gl3.js, "what the stage is made of, and when"); laid: as it is laid over what is there

import { POLE_GLSL } from './disc-pole.js';
import { COMMA_GLSL } from './open-comma.js';
import { PRINT_TONE } from './unfold-look.js';
import { det, mul } from './three-planes.js';

export const PLAIN_VERTEX = `
layout(location=0) in vec2 aUV;
layout(location=1) in vec3 aRow0;    // where the copy stands, row by row
layout(location=2) in vec3 aRow1;
layout(location=3) in vec3 aRow2;
layout(location=4) in float aFace;   // which of its two sides it shows: 1, the tile's own; -1, it has come over a mirror
uniform mat3 uPlace;
uniform vec4 uFrame;
uniform vec2 uShift;
uniform float uPole, uDepth;
uniform bool uLanded;                // the place is the copy's own already, and only the picture's eye is to come
out vec2 vPic;
out float vFace;
out mat3 vBack;                      // from the picture to the tile: the same at the three corners (and not said to be "flat": for that a driver may have to turn every triangle)
${POLE_GLSL}
void main() {
  // (rows here are columns there: the copy's place first, and then the picture's eye)
  mat3 M = mat3(aRow0, aRow1, aRow2)*uPlace;
  float r = uFrame.z*dot(aUV, aUV);
  vPic = uFrame.z == 0. ? (vec3(aUV, 1.)*M).xy : seenFrom(vec3(2.*aUV, 1. + r)*(uLanded ? uPlace : M), 1. - r, uPole);
  if (uFrame.z == 0.) vBack = inverse(M);
  else { vBack = transpose(M); vBack[0].z *= -1.; vBack[1].z *= -1.; vBack[2].xy *= -1.; }
  vFace = aFace;
  gl_Position = vec4(vPic*uFrame.xy + uShift, uDepth, 1.);
}`;
export const PLAIN_FRAGMENT = `
in vec2 vPic;
in float vFace;
in mat3 vBack;
uniform vec4 uFrame;
uniform float uPole;
uniform vec3 uFront, uBack, uComma;
uniform bool uOutside;
uniform float uGone;
out vec4 o;
${POLE_GLSL}
${COMMA_GLSL}
vec2 own() {
  if (uFrame.z == 0.) return (vec3(vPic, 1.)*vBack).xy;
  vec2 p = discOf(vPic, uPole);
  float r = min(dot(p, p), .999999);
  vec3 q = vec3(2.*p, 1. + r)*vBack;
  return q.xy/(q.z + 1. - r);
}
void main() {
  // (a copy that has come over a mirror shows its other side, as a card does. It is told so, and the card is not asked which way round a triangle lies: a copy by the rim is of triangles that are thinner than
  // its numbers are fine, and there were specks of the other colour)
  vec3 side = (vFace > 0.) == uOutside ? uFront : uBack;
  o = vec4(side*(1. - (uComma.z > 0. ? ${(1 - PRINT_TONE).toFixed(3)}*commaAt(own(), uComma) : 0.)), 1.)*(1. - uGone);
}`;

const NONE = [0, 0, 0];

export function createPlainPass(gl, { p, u }) {
  const places = gl.createBuffer(), far = gl.createBuffer(), order = gl.createBuffer(), rows = gl.createBuffer(), vao = gl.createVertexArray(), held = { flat: null, copies: null, landed: null, stand: null, from: 0 };
  const rowsFrom = (i) => { for (let k = 0; k < 4; k++) gl.vertexAttribPointer(1 + k, k < 3 ? 3 : 1, gl.FLOAT, false, 40, 40 * i + 12 * k); held.from = i; };
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, places); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, rows);
  for (let k = 0; k < 4; k++) { gl.enableVertexAttribArray(1 + k); gl.vertexAttribDivisor(1 + k, 1); }
  rowsFrom(0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order);
  gl.bindVertexArray(null);
  return {
    draw(f, { flat, copies, landed = null, stand = null, from, to, camera: eye, depth, side, comma, inks: [front, back], gone = 0 }) {
      if (!(to > from)) return;
      gl.useProgram(p); gl.bindVertexArray(vao);
      if (held.flat !== flat) {
        held.flat = flat;
        gl.bindBuffer(gl.ARRAY_BUFFER, places); gl.bufferData(gl.ARRAY_BUFFER, flat.uv, gl.STATIC_DRAW);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, flat.tri, gl.STATIC_DRAW);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, rows);
      const camera = stand ? mul(eye, stand.by) : eye;
      if (held.copies !== copies || held.stand !== stand) {
        held.copies = copies; held.stand = stand;
        const at = new Float32Array(10 * copies.count);
        // (one that the card would tear, of those that come with the end, is nowhere: all of it in one place)
        for (let i = 0; i < copies.count; i++) { const M = stand ? mul(stand.back, copies.at(i, 1)) : copies.at(i, 1); if (!((stand || i >= landed?.worn?.length) && landed?.tears?.(M))) at.set([...M, Math.sign(det(M))], 10 * i); }
        gl.bufferData(gl.ARRAY_BUFFER, at, gl.STATIC_DRAW);
      }
      gl.uniformMatrix3fv(u.uPlace, false, camera);
      gl.uniform4f(u.uFrame, f.x, f.y, f.kappa, 1); gl.uniform2f(u.uShift, ...f.shift); gl.uniform1f(u.uPole, f.pole); gl.uniform1f(u.uDepth, depth);
      gl.uniform3fv(u.uFront, front); gl.uniform3fv(u.uBack, back); gl.uniform3fv(u.uComma, comma || NONE);
      gl.uniform1i(u.uOutside, +((side === 1) === det(camera) > 0)); gl.uniform1f(u.uGone, gone);
      const some = (a, b) => { if (held.from !== a) { gl.bindBuffer(gl.ARRAY_BUFFER, rows); rowsFrom(a); } gl.drawElementsInstanced(gl.TRIANGLES, flat.tri.length, flat.tri.BYTES_PER_ELEMENT === 4 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0, b - a); };
      // (all between two of those that go by their places in the mesh of them all, and each of those alone)
      const worn = stand ? null : landed?.worn, placesFrom = (buffer, at, own) => { gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, at); gl.uniform1i(u.uLanded, own); };
      if (worn && held.landed !== landed) { held.landed = landed; gl.bindBuffer(gl.ARRAY_BUFFER, far); gl.bufferData(gl.ARRAY_BUFFER, landed.mesh.uv, gl.STATIC_DRAW); }
      gl.uniform1i(u.uLanded, 0);
      for (let a = from, i = from; i <= to; i++) {
        if (i < to && !worn?.[i]) continue;
        if (i > a) some(a, i);
        if (i < to) { placesFrom(far, 4 * flat.uv.length * i, 1); some(i, i + 1); placesFrom(places, 0, 0); }
        a = i + 1;
      }
      gl.bindVertexArray(null);
    },
    first(laid) {
      gl.useProgram(p); gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, places); gl.bufferData(gl.ARRAY_BUFFER, 24, gl.STATIC_DRAW); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, 12, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, rows); gl.bufferData(gl.ARRAY_BUFFER, 40, gl.STATIC_DRAW); rowsFrom(0);
      if (laid) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
      gl.drawElementsInstanced(gl.TRIANGLES, 3, gl.UNSIGNED_INT, 0, 1);
      gl.disable(gl.BLEND); gl.bindVertexArray(null);
      Object.assign(held, { flat: null, copies: null, landed: null, stand: null });
    },
  };
}
