// fluid-display-mip.js — the coarser copies of the ink for where the picture shrinks it: the ink's own, or those of a small
// picture of its light.

import { GLSL_HDR } from './fluid-shaders-common.js';
import { DISPLAY_VS } from './fluid-shaders-display.js';
import { SRGB_GLSL, deleteFbo } from './gl-utils.js';

export function setMipFilter(gl, fboObj, enable, dirty = true) {
  if (!fboObj || !fboObj.tex) return false;
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, fboObj.tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, enable ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  if (enable && dirty) gl.generateMipmap(gl.TEXTURE_2D);
  return true;
}

/** How many texels a side the small picture of the light has: 512, and where the piece has sheets (fluid-sheets.js) as many for each square of it, or half as many where there are more than two in a row. */
const LIN_MIP_RES = 512;
const lightSide = (across) => (across > 2 ? across * (LIN_MIP_RES >> 1) : across * LIN_MIP_RES);
const LIN_MIP_FS = GLSL_HDR + `
uniform sampler2D uSrc;
uniform sampler2D uStars;                // (the sparks and the specks, where the ink comes without them: fluid-sparks-gl.js, apart; and how much of them is shown)
uniform float uStarGain;
uniform float uSide;
uniform float uDarkMode;
uniform float uSubStep;
out vec4 o;
` + SRGB_GLSL + `
void main() {
  vec2 cellCenter = gl_FragCoord.xy / uSide;
  vec4 acc = vec4(0.0);
  for (int iy = 0; iy < 2; iy++) {
    for (int ix = 0; ix < 2; ix++) {
      vec2 uv = cellCenter + (vec2(float(ix), float(iy)) - 0.5) * uSubStep;
      vec4 c = clamp(textureLod(uSrc, uv, 0.0), vec4(0.0), vec4(1.0));
      if (uStarGain > 0.0) { vec4 s = clamp(textureLod(uStars, uv, 0.0), vec4(0.0), vec4(1.0)) * uStarGain; c = c * (1.0 - s.a) + s; }
      float a = c.a;
      if (a > 1e-4) {
        vec3 ink = clamp(c.rgb / a, 0.0, 1.0);
        vec3 shaded;
        if (uDarkMode > 0.5) {
          float lum = dot(ink, vec3(0.299, 0.587, 0.114));
          shaded = ink * (1.0 + 0.18 * smoothstep(0.15, 0.75, lum));
        } else {
          shaded = pow(ink, vec3(1.18)) * 0.90;
        }
        acc += vec4(a * srgbToLin(clamp(shaded, 0.0, 1.0)), a);
      }
    }
  }
  o = acc * 0.25;
}`;
/** Its program, with what it draws into (fluid-gl-warm.js). */
export const LIGHT_PROGRAM = Object.freeze([DISPLAY_VS, LIN_MIP_FS, Object.freeze({ into: 'dye' })]);

// The small picture's target, wrapping as the ink's own piece does. (Kept with the program, which is made anew with each life of the
// context. A context that was lost and comes back is the same object, and its programs and pictures of before are no use to it:
// the pass drew this small picture over the canvas)
function linMipTarget(ctx, linMip, wrapMode, side) {
  const gl = ctx.gl;
  if (!linMip.fbo || linMip.fbo.w !== side) {
    const isFloat = !!ctx.simIsFloat;
    deleteFbo(gl, linMip.fbo);
    linMip.fbo = ctx.createFbo(
      side, side,
      isFloat ? gl.RGBA16F : gl.RGBA8, gl.RGBA, isFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE,
      gl.LINEAR, wrapMode
    );
    linMip.wrap = wrapMode;
  } else if (linMip.wrap !== wrapMode) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, linMip.fbo.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapMode);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapMode);
    linMip.wrap = wrapMode;
  }
  return linMip.fbo;
}

/**
 * The small picture of the light of the ink in `srcObj`, with its coarser copies; null where there is none yet. It has a target of its
 * own, and leaves it bound: make it before the frame's scene is begun (beginTwoDBloomScene), and not between that and its picture.
 */
export function prepareLinMip(ctx, srcObj, darkMode, wrapMode) {
  const gl = ctx.gl;
  if (!gl || !srcObj?.tex || !gl.LINEAR_MIPMAP_LINEAR || typeof gl.generateMipmap !== 'function') return null;
  const linMip = ctx.lateProgram('mip.light');
  if (!linMip || linMip.failed) return null;
  const { prog, u } = linMip;
  const side = lightSide(ctx.across);
  let target;
  try {
    target = linMipTarget(ctx, linMip, wrapMode, side);
    ctx.setPassState();
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.clear(gl.COLOR_BUFFER_BIT);
    ctx.syncViewport(side, (side / ctx.across) * ctx.down);
    gl.useProgram(prog);
    const stars = ctx.sparks?.apart && !ctx.filmShown?.() ? ctx.displayStars() : null;
    gl.uniform1i(u.uSrc, srcObj.attach(0));
    gl.uniform1i(u.uStars, stars ? stars.attach(1) : 0);
    gl.uniform1f(u.uStarGain, stars ? ctx.sparks.inkGain : 0);
    gl.uniform1f(u.uSide, side);
    gl.uniform1f(u.uDarkMode, darkMode);
    if (u.uSubStep != null) {
      const srcW = srcObj.w || side;
      gl.uniform1f(u.uSubStep, srcW > side ? (1.0 / srcW) : 0.0);
    }
    gl.bindVertexArray(ctx.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    setMipFilter(gl, target, true);
  } catch {
    linMip.failed = true;
    target = null;
  }
  return target;
}
/** `dyeSide`: how many texels a side the ink's own picture has. */
export function bindLinMipUniforms(gl, u, linMipObj, dyeSide, unit) {
  if (u.uHasLinMip != null) gl.uniform1f(u.uHasLinMip, linMipObj ? 1.0 : 0.0);
  if (u.uLinMip != null) gl.uniform1i(u.uLinMip, linMipObj ? linMipObj.attach(unit) : 0);
  if (u.uLinMipShift != null) gl.uniform1f(u.uLinMipShift, linMipObj ? Math.max(0, Math.log2(Math.max(1, dyeSide) / linMipObj.w)) : 0.0);
}
