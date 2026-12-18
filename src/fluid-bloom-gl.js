// fluid-bloom-gl.js — Subtle Pavel Dobryakov-style 4-level Kawase/tent mip bloom pass
// for Jets & Fluid, preserving their respective dark grounds, pixel-exact #f3faf8 light ground,
// and premultiplied scene.a alpha across composite.

import { defineFlag, flag } from './flags.js';
import {
  QUAD_VS,
  stageProgramSpec,
  finalizeStagedProgram,
  cleanupStagedPrograms,
  createFbo,
  deleteFbo,
  createLruPool,
} from './gl-utils.js';
import { GLSL_HDR, setPassStateGl } from './fluid-shaders-common.js';
import { deviceView } from './device-profile.js';
import { bloomMips, bloomSingleMip } from './plan-fluid-parts.js';

defineFlag('fluid.bloom', true, {
  desc: 'Subtle Pavel Dobryakov-style mip bloom glow for fluid Jets & Fluid prints',
});

const BLOOM_SHINE_UNIFORMS = `
uniform vec2 uTexelSize;
uniform float uDark;
uniform int uShineCount;
uniform vec4 uShinePos[4];
uniform vec4 uShineCol[4];
uniform float uShineAspect;`;

const BLOOM_MIP_HDR = GLSL_HDR + `
uniform sampler2D uTex;
uniform vec2 uSrcTexelSize;
uniform vec2 uDstTexelSize;
out vec4 o;`;

const bloomShineLoop = (radScale, maxD2, weightExpr, colExpr) => `  vec3 shineOut = vec3(0.0);
  if (uShineCount > 0) {
    for (int i = 0; i < 4; i++) {
      if (i >= uShineCount) break;
      vec4 sp = uShinePos[i];
      vec2 d = vec2((uv.x - sp.x) * uShineAspect, uv.y - sp.y);
      float r = max(1e-4, ${radScale} * sp.z);
      float d2 = dot(d, d) / (r * r);
      if (d2 < ${maxD2}) shineOut += (${colExpr}) * (${weightExpr});
    }
  }`;

const BLOOM_PREFILTER_FS = GLSL_HDR + `
uniform sampler2D uScene;
uniform vec2 uSrcTexelSize;
uniform float uThreshold;
uniform float uKnee;
${BLOOM_SHINE_UNIFORMS}
out vec4 o;
vec3 prefilterTap(vec4 s) {
  float a = s.a;
  if (!(a > 1e-4)) return vec3(0.0);
  vec3 col = clamp(s.rgb / a, 0.0, 1.0);
  if (uDark > 0.5) {
    float br = max(col.r, max(col.g, col.b));
    float rq = clamp(br - (uThreshold - uKnee), 0.0, 2.0 * uKnee);
    rq = (rq * rq) / max(1e-5, 4.0 * uKnee);
    float w = max(rq, br - uThreshold) / max(br, 1e-4);
    return col * max(0.0, w) * a;
  } else {
    float inkMask = smoothstep(0.06, 0.22, length(col - vec3(0.953, 0.980, 0.973)));
    return col * inkMask * a;
  }
}
void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  vec2 ratio = uTexelSize / max(uSrcTexelSize, vec2(1e-6));
  float maxRatio = max(ratio.x, ratio.y);
  vec3 acc = vec3(0.0);
  if (maxRatio <= 2.2) {
    vec2 d = 0.25 * uTexelSize;
    acc = 0.25 * (
      prefilterTap(texture(uScene, uv + vec2(-d.x, -d.y))) +
      prefilterTap(texture(uScene, uv + vec2( d.x, -d.y))) +
      prefilterTap(texture(uScene, uv + vec2(-d.x,  d.y))) +
      prefilterTap(texture(uScene, uv + vec2( d.x,  d.y)))
    );
  } else {
    float stepScale = clamp(1.75 / maxRatio, 0.22, 0.36);
    vec2 stepUv = stepScale * uTexelSize;
    const float offs[4] = float[4](-1.5, -0.5, 0.5, 1.5);
    const float wts[4] = float[4](0.20, 0.30, 0.30, 0.20);
    for (int j = 0; j < 4; j++) {
      float wy = wts[j];
      float oy = offs[j] * stepUv.y;
      for (int i = 0; i < 4; i++) {
        acc += (wts[i] * wy) * prefilterTap(texture(uScene, uv + vec2(offs[i] * stepUv.x, oy)));
      }
    }
  }
  vec4 sc = texture(uScene, uv);
  float a = sc.a;
  if (!(a > 1e-4) && dot(acc, acc) <= 1e-10) { o = vec4(0.0); return; }
${bloomShineLoop('1.0', '16.0', 'exp(-d2 * 0.45) * sp.w * a', 'mix(uShineCol[i].rgb, vec3(1.0), uDark > 0.5 ? 0.55 : 0.35)')}
  o = vec4(acc + (uDark > 0.5 ? shineOut : shineOut * 0.45), 1.0);
}`;

const BLOOM_DOWNSAMPLE_FS = BLOOM_MIP_HDR + `
void main() {
  vec2 uv = gl_FragCoord.xy * uDstTexelSize, d = uSrcTexelSize;
  vec3 c = texture(uTex, uv + vec2(-d.x, -d.y)).rgb + texture(uTex, uv + vec2(d.x, -d.y)).rgb
         + texture(uTex, uv + vec2(-d.x,  d.y)).rgb + texture(uTex, uv + vec2(d.x,  d.y)).rgb;
  o = vec4(0.25 * c, 1.0);
}`;

const BLOOM_UPSAMPLE_FS = BLOOM_MIP_HDR + `
void main() {
  vec2 uv = gl_FragCoord.xy * uDstTexelSize, d = uSrcTexelSize;
  vec3 sum = 4.0 * texture(uTex, uv).rgb
    + 2.0 * (texture(uTex, uv + vec2(-d.x, 0.0)).rgb + texture(uTex, uv + vec2(d.x, 0.0)).rgb
           + texture(uTex, uv + vec2(0.0, -d.y)).rgb + texture(uTex, uv + vec2(0.0, d.y)).rgb)
    + (texture(uTex, uv + vec2(-d.x, -d.y)).rgb + texture(uTex, uv + vec2(d.x, -d.y)).rgb
     + texture(uTex, uv + vec2(-d.x,  d.y)).rgb + texture(uTex, uv + vec2(d.x,  d.y)).rgb);
  o = vec4(sum * (1.0 / 16.0), 1.0);
}`;

const BLOOM_COMPOSITE_FS = GLSL_HDR + `
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform vec2 uBloomTexelSize;
uniform float uIntensity;
${BLOOM_SHINE_UNIFORMS}
out vec4 o;
void main() {
  vec2 uv = gl_FragCoord.xy * uTexelSize;
  vec4 s = texture(uScene, uv);
  if (!(s.a > 1e-4)) { o = vec4(0.0); return; }
  vec3 bloomSample = uBloomTexelSize.x > 0.0
    ? 0.25 * (
        texture(uBloom, uv + vec2(-uBloomTexelSize.x, -uBloomTexelSize.y)).rgb +
        texture(uBloom, uv + vec2( uBloomTexelSize.x, -uBloomTexelSize.y)).rgb +
        texture(uBloom, uv + vec2(-uBloomTexelSize.x,  uBloomTexelSize.y)).rgb +
        texture(uBloom, uv + vec2( uBloomTexelSize.x,  uBloomTexelSize.y)).rgb
      )
    : texture(uBloom, uv).rgb;
  vec3 b = clamp(bloomSample, 0.0, 2.0);
  float mask = uDark <= 0.5 ? smoothstep(0.015, 0.08, length(clamp(s.rgb / s.a, 0.0, 1.0) - vec3(0.953, 0.980, 0.973))) : 1.0;
${bloomShineLoop('0.42', '9.0', 'exp(-d2) * min(1.0, 0.55 * sp.w) * s.a', 'uDark > 0.5 ? mix(uShineCol[i].rgb, vec3(1.0), 0.72) : vec3(0.99, 0.995, 1.0)')}
  vec3 outRgb = clamp(s.rgb + b * (uIntensity * mask * s.a) + shineOut, 0.0, s.a);
  o = vec4(outRgb, s.a);
}`;

export const BLOOM_SHADERS = Object.freeze({
  QUAD_VS,
  BLOOM_PREFILTER_FS,
  BLOOM_DOWNSAMPLE_FS,
  BLOOM_UPSAMPLE_FS,
  BLOOM_COMPOSITE_FS,
});

// (the 4 mip pyramid dimensions: computeBloomMipSizes moved whole to src/plan-fluid-parts.js, and is exported here
// again as it was)
export { computeBloomMipSizes } from './plan-fluid-parts.js';

/**
 * Create the Pavel Dobryakov-style 4-level mip bloom pass.
 */
export function createFluidBloomPass(gl, emptyVao = null, { dev: devGiven = null, isPhone = false, isTouch = false, perf = null } = {}) {
  // (the pass's view of the device: the one it is handed (src/fluid-gl.js hands the view of its detector's two flags),
  // and where none is handed, the view of the two flags it is given, and no class. Its decisions by device are
  // src/plan-fluid-parts.js's, the old lines word for word; mipsS is what the mip sizes' lever is handed, frameS and
  // frameOut what the frame's lever is handed and fills, made once)
  const dev = devGiven || deviceView({ isPhone, isTouch });
  const mipsS = { wPx: 0, hPx: 0 };
  const frameS = { levels: undefined, fast: false, mAlpha: 0, outW: 0, outH: 0, mips: null };
  const frameOut = { baseLevels: 4, singleMip: false, activeLevels: 4, startIdx: 0, endIdx: 4 };
  const ownsVao = !emptyVao;
  const vao = emptyVao || gl.createVertexArray();
  let perfHooks = perf || null;
  let failed = false;
  let ready = false;
  const parallelExt = typeof gl.getExtension === 'function' ? gl.getExtension('KHR_parallel_shader_compile') : null;
  const hasParallelCompile = !!(parallelExt && typeof parallelExt.COMPLETION_STATUS_KHR === 'number');

  const stageProgram = (fsSrc) => stageProgramSpec(gl, [QUAD_VS, fsSrc, { label: 'fluid-bloom-gl link failed' }]);

  let prefilterP = null;
  let downsampleP = null;
  let upsampleP = null;
  let compositeP = null;
  let allPrograms = [];
  let pendingPrograms = null;

  try {
    pendingPrograms = [
      stageProgram(BLOOM_PREFILTER_FS),
      stageProgram(BLOOM_DOWNSAMPLE_FS),
      stageProgram(BLOOM_UPSAMPLE_FS),
      stageProgram(BLOOM_COMPOSITE_FS),
    ];
  } catch {
    failed = true;
    cleanupStagedPrograms(gl, pendingPrograms);
    pendingPrograms = null;
  }

  function pollReady() {
    if (ready) return true;
    if (failed || !pendingPrograms) return false;
    if (hasParallelCompile) {
      for (let i = 0; i < pendingPrograms.length; i++) {
        if (!gl.getProgramParameter(pendingPrograms[i].prog, parallelExt.COMPLETION_STATUS_KHR)) {
          return false;
        }
      }
    }
    try {
      const finalized = pendingPrograms.map((st) => finalizeStagedProgram(gl, st));
      pendingPrograms = null;
      [prefilterP, downsampleP, upsampleP, compositeP] = finalized;
      allPrograms = finalized;
      ready = true;
      return true;
    } catch {
      failed = true;
      cleanupStagedPrograms(gl, pendingPrograms);
      pendingPrograms = null;
      for (const p of allPrograms) {
        try { gl.deleteProgram(p.prog); } catch { /* ignore */ }
      }
      allPrograms = [];
      return false;
    }
  }

  if (!hasParallelCompile && !failed) pollReady();

  const createRgba8Fbo = (w, h) => createFbo(gl, w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);

  let scene = null;
  let mips = [];
  const freePoolEntry = (e) => {
    if (!e) return;
    deleteFbo(gl, e.scene);
    for (const m of e.mips) deleteFbo(gl, m);
  };
  const fboPool = createLruPool(2, freePoolEntry);
  const shinePosBuf = new Float32Array(16);
  const shineColBuf = new Float32Array(16);

  function bindShine(u, shineCount, shineAspect) {
    if (u.uShineCount === undefined || u.uShineCount === null) return;
    gl.uniform1i(u.uShineCount, shineCount);
    gl.uniform1f(u.uShineAspect, shineAspect);
    if (shineCount > 0) {
      gl.uniform4fv(u.uShinePos, shinePosBuf);
      gl.uniform4fv(u.uShineCol, shineColBuf);
    }
  }

  function ensureFbos(wPx, hPx) {
    const key = `${wPx}x${hPx}`;
    if (scene && scene.w === wPx && scene.h === hPx && mips.length === 4) {
      fboPool.get(key);
      return true;
    }
    const hit = fboPool.get(key);
    if (hit) {
      scene = hit.scene;
      mips = hit.mips;
      return true;
    }
    const nextScene = createRgba8Fbo(wPx, hPx);
    mipsS.wPx = wPx; mipsS.hPx = hPx;
    const sizes = bloomMips(dev, mipsS);
    const nextMips = sizes.map((s) => createRgba8Fbo(s.w, s.h));
    fboPool.set(key, { scene: nextScene, mips: nextMips });
    fboPool.trim(key);
    scene = nextScene;
    mips = nextMips;
    return true;
  }

  function bindUnit(tex, unit) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    return unit;
  }

  function drawPass(fbo, w, h) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, w, h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('fboPasses', 1);
  }

  function resetQuadState() { setPassStateGl(gl); }

  function runMipPass(p, src, dst) {
    gl.uniform1i(p.u.uTex, bindUnit(src.tex, 0));
    gl.uniform2f(p.u.uSrcTexelSize, 1 / src.w, 1 / src.h);
    gl.uniform2f(p.u.uDstTexelSize, 1 / dst.w, 1 / dst.h);
    drawPass(dst.fbo, dst.w, dst.h);
  }

  return {
    setPerf(p) { perfHooks = p || null; },
    isReady: () => ready,
    pollReady,
    warm(wPx = 64, hPx = 64) {
      if (failed || !gl) return false;
      if (!pollReady()) return false;
      return ensureFbos(Math.max(16, wPx), Math.max(16, hPx));
    },

    ensureTargets(wPx, hPx) {
      if (failed || !flag('fluid.bloom') || !gl || !(wPx > 0) || !(hPx > 0)) return false;
      if (!pollReady()) return false;
      ensureFbos(Math.max(1, Math.round(wPx)), Math.max(1, Math.round(hPx)));
      return true;
    },

    beginScene(wPx, hPx) {
      if (failed || !flag('fluid.bloom') || !gl || !(wPx > 0) || !(hPx > 0)) return false;
      if (!pollReady()) return false;
      ensureFbos(Math.max(1, Math.round(wPx)), Math.max(1, Math.round(hPx)));
      gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fbo);
      gl.viewport(0, 0, scene.w, scene.h);
      resetQuadState();
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return true;
    },

    sceneFbo: () => scene,
    sceneTex: () => (scene ? scene.tex : null),

    endAndComposite({ dark = false, wPx = 0, hPx = 0, targetFbo = null, sceneTex = null, intensityScale = 1.0, levels = undefined, motionAlpha = 0, paintShine = null, fast = false } = {}) {
      if (failed || !scene || mips.length !== 4) return false;
      const srcSceneTex = sceneTex || scene.tex;
      const outW = wPx > 0 ? Math.round(wPx) : scene.w;
      const outH = hPx > 0 ? Math.round(hPx) : scene.h;
      const isDark = dark ? 1.0 : 0.0;
      const scale = Number.isFinite(intensityScale) ? Math.max(0, intensityScale) : 1.0;
      const mAlpha = Number.isFinite(motionAlpha) ? Math.max(0, Math.min(1, motionAlpha)) : 0;
      // (which of the mips the bloom runs in this frame: bloomSingleMip of src/plan-fluid-parts.js)
      frameS.levels = levels; frameS.fast = fast; frameS.mAlpha = mAlpha; frameS.outW = outW; frameS.outH = outH; frameS.mips = mips;
      bloomSingleMip(dev, frameS, frameOut);
      const { startIdx, endIdx } = frameOut;

      resetQuadState();
      gl.bindVertexArray(vao);

      const shineList = Array.isArray(paintShine) ? paintShine : [];
      const shineCount = Math.min(4, shineList.length);
      for (let i = 0; i < shineCount; i++) {
        const sp = shineList[i], o4 = i * 4;
        shinePosBuf[o4] = sp.u; shinePosBuf[o4 + 1] = sp.v;
        shinePosBuf[o4 + 2] = sp.radUv; shinePosBuf[o4 + 3] = sp.strength;
        shineColBuf[o4] = sp.r; shineColBuf[o4 + 1] = sp.g; shineColBuf[o4 + 2] = sp.b; shineColBuf[o4 + 3] = 0;
      }
      const shineAspect = outW / Math.max(1, outH);

      // 1. Prefilter scene -> mips[startIdx]
      gl.useProgram(prefilterP.prog);
      gl.uniform1i(prefilterP.u.uScene, bindUnit(srcSceneTex, 0));
      gl.uniform2f(prefilterP.u.uTexelSize, 1 / mips[startIdx].w, 1 / mips[startIdx].h);
      if (prefilterP.u.uSrcTexelSize != null) gl.uniform2f(prefilterP.u.uSrcTexelSize, 1 / outW, 1 / outH);
      gl.uniform1f(prefilterP.u.uDark, isDark);
      gl.uniform1f(prefilterP.u.uThreshold, 0.34);
      gl.uniform1f(prefilterP.u.uKnee, 0.25);
      bindShine(prefilterP.u, shineCount, shineAspect);
      drawPass(mips[startIdx].fbo, mips[startIdx].w, mips[startIdx].h);

      // 2. Downsample mips[startIdx] -> ... -> mips[endIdx - 1]
      gl.useProgram(downsampleP.prog);
      for (let i = startIdx + 1; i < endIdx; i++) runMipPass(downsampleP, mips[i - 1], mips[i]);

      // 3. Tent upsample mips[endIdx - 1] -> ... -> mips[startIdx] (0.5/0.5 blend avoids RGBA8 clamping)
      if (endIdx > startIdx + 1) {
        gl.enable(gl.BLEND);
        gl.blendColor(0.5, 0.5, 0.5, 0.5);
        gl.blendFunc(gl.CONSTANT_COLOR, gl.CONSTANT_COLOR);
        gl.useProgram(upsampleP.prog);
        for (let i = endIdx - 1; i >= startIdx + 1; i--) runMipPass(upsampleP, mips[i], mips[i - 1]);
        gl.disable(gl.BLEND);
      }

      // 4. Composite scene + mips[startIdx] -> targetFbo (default null), smoothly attenuating during fast motion
      const intensity = (dark ? 0.36 : 0.10) * scale * (1 - 0.65 * mAlpha);
      const maxRatio = Math.max(outW / mips[startIdx].w, outH / mips[startIdx].h);
      const useCompositeTent = (endIdx <= startIdx + 1) || maxRatio > 2.2;
      gl.useProgram(compositeP.prog);
      gl.uniform1i(compositeP.u.uScene, bindUnit(srcSceneTex, 0));
      gl.uniform1i(compositeP.u.uBloom, bindUnit(mips[startIdx].tex, 1));
      gl.uniform2f(compositeP.u.uTexelSize, 1 / outW, 1 / outH);
      if (compositeP.u.uBloomTexelSize != null) {
        if (useCompositeTent) gl.uniform2f(compositeP.u.uBloomTexelSize, 0.5 / mips[startIdx].w, 0.5 / mips[startIdx].h);
        else gl.uniform2f(compositeP.u.uBloomTexelSize, 0, 0);
      }
      gl.uniform1f(compositeP.u.uDark, isDark);
      gl.uniform1f(compositeP.u.uIntensity, intensity);
      bindShine(compositeP.u, shineCount, shineAspect);
      drawPass(targetFbo || null, outW, outH);

      gl.bindVertexArray(null);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, null);
      return true;
    },

    dispose() {
      cleanupStagedPrograms(gl, pendingPrograms);
      pendingPrograms = null;
      ready = false;
      for (const p of allPrograms) {
        try { gl.deleteProgram(p.prog); } catch { /* ignore */ }
      }
      allPrograms = [];
      prefilterP = downsampleP = upsampleP = compositeP = null;
      for (const e of fboPool.values()) freePoolEntry(e);
      fboPool.clear();
      scene = null;
      mips = [];
      if (ownsVao && vao && typeof gl.deleteVertexArray === 'function') {
        gl.deleteVertexArray(vao);
      }
    },
  };
}
