// globe-shutter.js — the shutter of a ball that lies open, while a hand turns it (gl3.js, exposeSlide): the gather of the stage's own (blur3.js), for a globe that one sees into. Pure: no DOM; `createGlobeShutter` is handed a program.
//
// What is open on the far half of such a ball is seen from within, through where nothing lies in front of it, and it goes another way than what is in front: at the rim, where a hand turns the ball and rolls it at once, another way
// altogether. So a pixel has no one way to be smeared along. It looks along both, in the picture of the exposure's middle: what of the near half comes by there is seen for as long as it is there, and for the rest of the time what of the
// far one does, or the bare ground.
//
// (Until Mon 28 Dec 2026 all of it went as the near half does, and what is seen within was smeared aside of its way: his note of Sun 27 Dec, 20:31, was of such a ball, ∗332 half open. A first mend gave each pixel the way of the half that it
// shows. Then what is in front ended at its border at a stroke, with teeth of two pixels, for beside it nobody looked for what comes by. Found in stills of four prints, by eye)
//
// Which half a pixel shows the picture says itself: of what is seen from within it has FAR of 255 of its cover, which nobody sees (gl3.js, tellFar). So what is seen in front has to have all of it, and a border does not: its edge is soft, and of a
// thin line in a small picture of a moment there is nothing else. Taken for what is not in front it went the other way, and only in those blocks (below) that had something of the far half: a row of pale rectangles stood by the rim of ×. So the
// page's own ground is laid under it first (fill), which is what is seen there. (Both found by the second reader, Mon 28 Dec 2026)
//
// And most pixels have only the one half near them, or neither. So a small picture is
// made first, which has for each block of the large one which halves there are in it, and no pixel looks along a way on which it says that there is nothing.
//
//   GLOBE_GATHER                         its fragment shader: the rest of it is the stage's gather's
//   createGlobeShutter(gl, { p, u })     -> { along(way, marks), fill(ground), first(what) }
//        along   -> { p, u, look(src, w, h), tell() }, the gather for blur3.js, gather and gatherMoment (by).  way: printed-unfold.js, backTo, from half of the exposure ago, or of a moment's part of it, to the picture that is smeared;
//                marks: are there any on it (gl3.js, signWays);  look: that picture, src, w by h, is looked over first
//        fill    under all that has just been painted of the near half, by the picture's own depth, that ground: three numbers of 0 to 1 (blur3.js, B.ground)

import { FINE_TAPS, GATHER_HEAD } from './blur3.js';
import { bindTex2D, setTexParams } from './gl-utils.js';
import { STOOD_GLSL } from './last-picture.js';

/** So much of its cover has what is seen from within, of 255. */
export const FAR = 254;
/** So many px a block has each way. */
const BLOCK = 16;

export const GLOBE_GATHER = `${GATHER_HEAD}
${STOOD_GLSL}
uniform sampler2D uBlocks; uniform int uDoes; uniform bool uMarks; uniform mat3 uBack; uniform vec4 uNow, uThen;   // uDoes: 0, it smears; 1, it looks the picture over; 2, it lays the ground
/** Is it of the near half (x), is it of the far one (y), and is it anything at all (z), what has such a cover? */
vec3 halfOf(float a) { return vec3(step(${FAR + 0.5}, 255.*a), step(${FAR - 0.5}, 255.*a)*step(255.*a, ${FAR + 0.5}), step(.5, 255.*a)); }
/** All that a block of the picture has. */
vec3 inBlock(ivec2 from) {
  ivec2 top = textureSize(uSrc, 0) - 1;
  vec3 has = vec3(0.);
  for (int j = 0; j < ${BLOCK}; j++) for (int i = 0; i < ${BLOCK}; i++) has = max(has, halfOf(texelFetch(uSrc, min(from + ivec2(i, j), top), 0).a));
  return has;
}
/** Which way the place goes in the exposure, px, that is seen at p of the picture (-1 to 1) on that half of the globe, 1, the near one, or -1, the far one; and how that bends. What comes round the rim meanwhile stands there until it does. */
vec4 goesOn(vec2 p, float side) {
  vec3 a = stoodAt(p, uBack, uNow, uThen, vec2(-1., 0.), side), b = stoodAt(p, transpose(uBack), uThen, uNow, vec2(-1., 0.), side);
  if (a.z <= 0.) a.xy = p;
  if (b.z <= 0.) b.xy = p;
  return vec4(b.xy - a.xy, 2.*(a.xy + b.xy - 2.*p))*.5/uInv.xyxy;
}
/** Where in the picture that lies, 0 to 1, which is seen at px when so much of the exposure is still to come, -.5 to .5. */
vec2 placeAt(vec2 px, vec4 way, float s) { return (px + s*way.xy + s*s*way.zw)*uInv; }
/** What comes by along that way, by the blocks. (Between four of them each has its say, so none that the way goes through is stepped over) */
vec3 metOn(vec2 px, vec4 way) {
  vec2 blocks = vec2(textureSize(uSrc, 0))/${BLOCK}., all = vec2(textureSize(uBlocks, 0));
  int n = 2 + int((length(way.xy*uInv*blocks) + length(way.zw*uInv*blocks))/.75);
  vec3 met = vec3(0.);
  for (int k = 0; k < n; k++) met = max(met, textureLod(uBlocks, placeAt(px, way, mix(uSpan.x, uSpan.y, float(k)/float(n - 1)))*blocks/all, 0.).xyz);
  return step(1e-4, met);
}
vec4 readAt(vec2 px, vec4 way, int i) { return textureLod(uSrc, placeAt(px, way, mix(uSpan.x, uSpan.y, (float(i) + .5)/float(uTaps))), 0.); }
float nearOf(vec4 t) { return clamp(255.*t.a - ${FAR}., 0., 1.); }
void main() {
  if (uDoes == 1) { o = vec4(inBlock(ivec2(gl_FragCoord.xy)*${BLOCK}), 1.); return; }
  if (uDoes == 2) { o = vec4(uGround, 1.); return; }
  // (a mark on it has a way of its own)
  vec2 px = gl_FragCoord.xy, p = 2.*px*uInv - 1., mark = uMarks ? wayRound(px) : vec2(0.);
  vec4 front = vec4(mark, 0., 0.), back = vec4(0.);
  vec3 met = vec3(1., 0., 1.);
  if (dot(mark, mark) < .0025) {
    front = goesOn(p, 1.); back = goesOn(p, -1.);
    vec3 a = vec3(0.), b = vec3(0.);
    if (max(dot(front, front), dot(back, back)) >= .0025) { a = metOn(px, front); b = metOn(px, back); }
    met = vec3(a.x, max(a.yz, b.yz));
  }
  if (met.z == 0.) {
    vec4 t = textureLod(uSrc, px*uInv, 0.);
    o = uEncode == 1 ? t : uMuch*seen(t);
    return;
  }
  // all: whatever there is along the near half's way;  over: of that what is of it, and how long it is there;  under: what is not of it along the far one's, and how long that is
  vec4 all = vec4(0.), over = vec4(0.), under = vec4(0.);
  float is = 0., was = 0.;
  if (met.x > 0. || met.y == 0.) for (int i = 0; i < ${FINE_TAPS}; i++) {
    if (i >= uTaps) break;
    vec4 t = readAt(px, front, i), s = uTap[i]*seen(t);
    all += s; over += nearOf(t)*s; is += uTap[i]*nearOf(t);
  }
  if (met.y > 0. && is < .999*uMuch) for (int i = 0; i < ${FINE_TAPS}; i++) {
    if (i >= uTaps) break;
    vec4 t = readAt(px, back, i);
    float w = uTap[i]*(1. - nearOf(t));
    under += w*seen(t); was += w;
  }
  vec4 lin = was > 0. ? over + (uMuch - is)/was*under : all;
  o = uEncode == 1 ? asCanvas(lin) : lin;
}`;

/** Where the blocks are read: a place of its own beside the print's (gl3-torus-tile.js), the shutter's (blur3.js), the last picture's (last-picture.js) and the signs' (signs-gl.js). */
const BLOCKS_UNIT = 6;

export function createGlobeShutter(gl, { p, u }) {
  const nothing = gl.createVertexArray(), blocks = gl.createTexture(), fbo = gl.createFramebuffer(); let size = '';
  gl.useProgram(p); gl.uniform1i(u.uSrc, 0); gl.uniform1i(u.uWay, 1); gl.uniform1i(u.uBlocks, BLOCKS_UNIT); gl.useProgram(null);
  /** All of the picture's blocks, each a pixel of the small one. (Of each four that lie together all four are read, and mixed: between them it has a say of each) */
  function look(src, w, h) {
    const [W, H] = [w, h].map((v) => Math.ceil(v / BLOCK));
    if (size !== `${W} ${H}`) {
      size = `${W} ${H}`;
      gl.bindTexture(gl.TEXTURE_2D, blocks); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); setTexParams(gl, gl.TEXTURE_2D, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, blocks, 0);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, W, H); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    gl.useProgram(p); gl.uniform1i(u.uDoes, 1);
    bindTex2D(gl, null, BLOCKS_UNIT); bindTex2D(gl, src, 0);
    gl.bindVertexArray(nothing); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
    gl.uniform1i(u.uDoes, 0);
    gl.enable(gl.DEPTH_TEST);
  }
  // (its triangle stands in the middle of the picture's depth, behind all that is on the near half and before all else: open-edges.js, globeDepth)
  function fill(ground) {
    gl.useProgram(p); gl.uniform1i(u.uDoes, 2); gl.uniform3fv(u.uGround, ground);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE_MINUS_DST_ALPHA, gl.ONE); gl.depthFunc(gl.GREATER); gl.depthMask(false);
    gl.bindVertexArray(nothing); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
    gl.disable(gl.BLEND); gl.depthFunc(gl.LESS); gl.depthMask(true); gl.uniform1i(u.uDoes, 0);
  }
  return {
    fill,
    along: ({ back, now, then }, marks) => ({ p, u, look, tell() { gl.uniform1i(u.uMarks, +marks); gl.uniformMatrix3fv(u.uBack, false, back); gl.uniform4f(u.uNow, ...now); gl.uniform4f(u.uThen, ...then); bindTex2D(gl, blocks, BLOCKS_UNIT); gl.activeTexture(gl.TEXTURE0); } }),
    /** Its first draws, each for a turn of its own (gl3.js, "what the stage is made of, and when"): 'blocks'; '', of a picture; 'sums', of moments that are added up, the first one and another; 'laid', of the ground under what is painted. */
    first(what = '') {
      if (what === 'blocks') { look(null, BLOCK, BLOCK); gl.bindFramebuffer(gl.FRAMEBUFFER, null); return; }
      gl.useProgram(p); gl.bindVertexArray(nothing); if (what !== 'laid') gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (what) { gl.enable(gl.BLEND); gl.blendFunc(what === 'laid' ? gl.ONE_MINUS_DST_ALPHA : gl.ONE, gl.ONE); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    },
  };
}
