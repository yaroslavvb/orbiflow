// fluid-display-mip.js — the coarser copies of the ink for where the picture shrinks it: the ink's own, or those of a small
// picture of its light.

import { GLSL_HDR } from './fluid-shaders-common.js';
import { DISPLAY_VS } from './fluid-shaders-display.js';
import { SRGB_GLSL, stageProgramSpec, finalizeStagedProgram, cleanupStagedPrograms } from './gl-utils.js';

export function setMipFilter(gl, fboObj, enable, dirty = true) {
  if (!fboObj || !fboObj.tex) return false;
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, fboObj.tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, enable ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  if (enable && dirty) gl.generateMipmap(gl.TEXTURE_2D);
  return true;
}

const LIN_MIP_RES = 512;
const LIN_MIP_FS = GLSL_HDR + `
uniform sampler2D uSrc;
uniform float uDarkMode;
uniform float uSubStep;
out vec4 o;
` + SRGB_GLSL + `
void main() {
  vec2 cellCenter = gl_FragCoord.xy / ${LIN_MIP_RES}.0;
  vec4 acc = vec4(0.0);
  for (int iy = 0; iy < 2; iy++) {
    for (int ix = 0; ix < 2; ix++) {
      vec2 uv = cellCenter + (vec2(float(ix), float(iy)) - 0.5) * uSubStep;
      vec4 c = clamp(textureLod(uSrc, uv, 0.0), vec4(0.0), vec4(1.0));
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
const linMipCache = new WeakMap();
export function prepareLinMip(ctx, srcObj, darkMode, wrapMode, restoreFbo, wPx, hPx) {
  const gl = ctx.gl;
  if (!gl || !srcObj?.tex || !gl.LINEAR_MIPMAP_LINEAR || typeof gl.generateMipmap !== 'function') return null;
  let item = linMipCache.get(gl);
  if (item === null) return null;
  try {
    if (!item) {
      const ready = gl.getExtension('KHR_parallel_shader_compile')?.COMPLETION_STATUS_KHR;
      item = { stage: stageProgramSpec(gl, [DISPLAY_VS, LIN_MIP_FS, false]), ready, prog: null, fbo: null, wrap: -1 };
      linMipCache.set(gl, item);
      if (item.ready != null && !gl.getProgramParameter(item.stage.prog, item.ready)) return null;
    }
    if (!item.prog) {
      if (item.ready != null && !gl.getProgramParameter(item.stage.prog, item.ready)) return null;
      item.prog = finalizeStagedProgram(gl, item.stage);
      item.stage = null;
    }
    if (!item.fbo) {
      const isFloat = !!ctx.simIsFloat;
      item.fbo = ctx.createFbo(
        LIN_MIP_RES, LIN_MIP_RES,
        isFloat ? gl.RGBA16F : gl.RGBA8, gl.RGBA, isFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE,
        gl.LINEAR, wrapMode
      );
      item.wrap = wrapMode;
    } else if (item.wrap !== wrapMode) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, item.fbo.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapMode);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapMode);
      item.wrap = wrapMode;
    }
    ctx.setPassState();
    gl.bindFramebuffer(gl.FRAMEBUFFER, item.fbo.fbo);
    ctx.syncViewport(LIN_MIP_RES, LIN_MIP_RES);
    gl.useProgram(item.prog.prog);
    gl.uniform1i(item.prog.u.uSrc, srcObj.attach(0));
    gl.uniform1f(item.prog.u.uDarkMode, darkMode);
    if (item.prog.u.uSubStep != null) {
      const srcW = srcObj.w || LIN_MIP_RES;
      gl.uniform1f(item.prog.u.uSubStep, srcW > LIN_MIP_RES ? (1.0 / srcW) : 0.0);
    }
    gl.bindVertexArray(ctx.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    setMipFilter(gl, item.fbo, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, restoreFbo);
    ctx.syncViewport(wPx, hPx);
    return item.fbo;
  } catch {
    if (item?.stage) cleanupStagedPrograms(gl, [item.stage]);
    linMipCache.set(gl, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, restoreFbo);
    ctx.syncViewport(wPx, hPx);
    return null;
  }
}
export function bindLinMipUniforms(gl, u, linMipObj, dyeRes, unit) {
  if (u.uHasLinMip != null) gl.uniform1f(u.uHasLinMip, linMipObj ? 1.0 : 0.0);
  if (u.uLinMip != null) gl.uniform1i(u.uLinMip, linMipObj ? linMipObj.attach(unit) : 0);
  if (u.uLinMipShift != null) gl.uniform1f(u.uLinMipShift, linMipObj ? Math.max(0, Math.log2(Math.max(1, dyeRes) / LIN_MIP_RES)) : 0.0);
}
