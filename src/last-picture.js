// last-picture.js — the stage's last picture, laid over the ones that come after it, less of it in each. Pure: no DOM; `createLastPicture` is handed the stage's context.
//
// As Unfold begins, the figure takes the picture that it opens in. That is drawn for a tile that may be cut elsewhere than the closed figure's sheet, where a copy has other colours; one that the scissors had
// apart takes its print at all, and 2222 cut in two is another body. And once it has been folded back it has its own picture again. Until Thu 24 Dec 2026 each of these stood there at a stroke:
// a third of the figure's Kagome on 442 was coloured anew with the press, and two globes were one in the next picture. The whole canvas is kept, and not the figure alone: whatever stood there goes.
//
// On the way from the tile to the pattern the picture moves on under it: it is drawn farther away in each, and slides. Laid there as it was it stood beside the new one, and for a third of a second all of
// ∗237 was seen twice. So each place of the plane is looked up where it stood then, and the two lie on each other (printed-unfold.js, backTo).
//
// And where a hand slides the picture (page-open-hand.js), how far each place of it has gone since is what the shutter smears it along (gl3.js, exposeSlide). At the end the shutter of the tiles' edges asks the same (edge-shutter.js).
//
//   createLastPicture(gl, { p, u })  -> { under(picture), take(w, h), draw(x0, y0, x1, y1, much, moved), ways(moved, halfW, halfH), drop() }
//        under  lays a picture under what stands on the canvas now, where that is clear: a canvas as large. For the one that is taken then
//        take   copies what stands on the canvas now, w x h of its pixels, on the card itself
//        draw   lays it over what stands there, `much` of it (0 to 1) and so much less of the other, its corners at those places of the picture (-1 to 1); moved: backTo's, and then over all of the picture;
//               over: it is clear but for what lies over the picture, the marks, and takes nothing from the rest of it
//        ways   for each pixel the way that its place has gone, as the shutter's hull tells it (blur3.js, WAY_GLSL): halfW, halfH, half of the picture's px. (A globe that one sees into has two at each: globe-shutter.js)

import { POLE_GLSL } from './disc-pole.js';
import { WAY_GLSL } from './blur3.js';

/**
 * Where what stands at the place `at` of a picture, -1 to 1 over the whole of it, stood in another one (printed-unfold.js, backTo: back, now, then). z: not over 0 where nothing lies at that place, beside a disc or a globe, or where it was not to
 * be seen there, on the other side of the globe. kind: the geometry, 1, 0 or -1, and the disc's pole;  side: which half of the globe is seen there, 1 the near one, -1 the far one, from within (globe-shutter.js)
 */
export const STOOD_GLSL = `${POLE_GLSL}
vec3 stoodAt(vec2 at, mat3 back, vec4 now, vec4 then, vec2 kind, float side) {
  vec2 p = (at - now.zw)/now.xy;
  float z = 1.;
  if (kind.x == 0.) p = (vec3(p, 1.)*back).xy;
  else {
    if (kind.x > 0.) p = discOf(p, kind.y);
    float r = dot(p, p);
    z = 1. - r;
    vec3 q = (kind.x > 0. ? vec3(2.*p, 1. + r) : vec3(p, side*sqrt(max(0., z))))*back;
    if (kind.x < 0. && z > 0.) z = side*q.z;
    p = kind.x > 0. ? seenFrom(q, 1. - r, kind.y) : q.xy;
  }
  return vec3(p*then.xy + then.zw, z);
}`;
export const LAST_VERTEX = `layout(location=0) in vec3 aPos; uniform vec4 uBox; out vec2 vAt;
void main() { vAt = 0.5 * aPos.xy + 0.5; gl_Position = vec4(mix(uBox.xy, uBox.zw, vAt), 0., 1.); }`;
export const LAST_FRAGMENT = `uniform sampler2D uLast; uniform bool uMoved; uniform mat3 uBack; uniform vec4 uNow, uThen; uniform vec2 uKind, uWay; uniform float uMuch; in vec2 vAt; out vec4 oInk;
${STOOD_GLSL}${WAY_GLSL}
void main() {
  vec2 at = vAt;
  if (uMoved) {
    // (a place that the last picture did not show has only the new one)
    vec3 to = stoodAt(2.*vAt - 1., uBack, uNow, uThen, uKind, 1.);
    if (to.z <= 0.) discard;
    if (uWay.x > 0.) { oInk = wayInk((2.*vAt - 1. - to.xy)*uWay); return; }
    at = 0.5*to.xy + 0.5;
    if (any(lessThan(at, vec2(0.))) || any(greaterThan(at, vec2(1.)))) discard;
  }
  oInk = uMuch*texture(uLast, at);
}`;

/** Where the picture is read: a place of its own beside the print's (gl3-torus-tile.js) and the shutter's (blur3.js). */
const LAST_UNIT = 4;

export function createLastPicture(gl, { p, u }) {
  const vao = gl.createVertexArray(), corners = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.bufferData(gl.ARRAY_BUFFER, Float32Array.of(-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  const tex = gl.createTexture(), at = (f) => { gl.activeTexture(gl.TEXTURE0 + LAST_UNIT); gl.bindTexture(gl.TEXTURE_2D, tex); f?.(); gl.activeTexture(gl.TEXTURE0); };
  // (a canvas of a laptop's width is 20 MB of the card's: given back when it has gone)
  const drop = () => at(() => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null));
  drop();
  at(() => { for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); });
  /** From where each place of the picture has come, for the program that is in use. */
  const goes = (moved) => {
    gl.uniform1i(u.uMoved, +!!moved);
    if (moved) { gl.uniformMatrix3fv(u.uBack, false, moved.back); gl.uniform4f(u.uNow, ...moved.now); gl.uniform4f(u.uThen, ...moved.then); gl.uniform2f(u.uKind, moved.kappa, moved.pole); }
  };
  return {
    drop,
    under(picture) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, picture.width, picture.height);
      // (the first row of a canvas is its upper one)
      at(() => { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); });
      gl.useProgram(p);
      gl.uniform2f(u.uWay, 0, 0); gl.uniform1f(u.uMuch, 1); goes(null);
      gl.uniform4f(u.uBox, -1, -1, 1, 1); gl.uniform1i(u.uLast, LAST_UNIT);
      at();
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE_MINUS_DST_ALPHA, gl.ONE); gl.disable(gl.DEPTH_TEST);
      gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindVertexArray(null);
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
    },
    take(w, h) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); at(() => gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 0, 0, w, h, 0)); },
    ways(moved, halfW, halfH) {
      gl.useProgram(p);
      gl.uniform2f(u.uWay, halfW, halfH); goes(moved);
      gl.uniform4f(u.uBox, -1, -1, 1, 1);
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
      gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindVertexArray(null);
      gl.enable(gl.DEPTH_TEST);
    },
    draw(x0, y0, x1, y1, much, moved = null, over = false) {
      gl.useProgram(p);
      gl.uniform2f(u.uWay, 0, 0); gl.uniform1f(u.uMuch, over ? much : 1); goes(moved);
      gl.uniform4f(u.uBox, x0, y0, x1, y1);
      gl.uniform1i(u.uLast, LAST_UNIT);
      at();
      // (so much of the one and the rest of the other, of what is clear as well: laid over it by its own alpha, the one would show both at once half way)
      gl.enable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
      if (over) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); else { gl.blendColor(0, 0, 0, much); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); }
      gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindVertexArray(null);
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
    },
  };
}
