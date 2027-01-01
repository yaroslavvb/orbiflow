// fluid-bloom-gl.js — Subtle Pavel Dobryakov-style 4-level Kawase/tent mip bloom pass
// for Jets & Fluid, preserving their respective dark grounds, pixel-exact #f3faf8 light ground,
// and premultiplied scene.a alpha across composite.

import { defineFlag, flag } from './flags.js';
import { QUAD_VS, createFbo, deleteFbo, bindUniforms, drawFullscreen, createLruPool } from './gl-utils.js';
import { GLSL_HDR, setPassStateGl } from './fluid-shaders-common.js';
import { deviceView } from './device-profile.js';
import { bloomMips, bloomSingleMip } from './plan-fluid-parts.js';
import { createPassPrograms, passVao } from './fluid-pass-gl.js';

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
  // (four reads, each the mean of 2 x 2 pixels, lie edge to edge up to four pixels of the scene to one of this target's. An iPad's has 4.4, and took
  // the seventeen reads below: 0.16 to 0.2 ms more of an M4's picture, and no pixel of the picture is more than 4 levels of 255 from it)
  if (maxRatio <= 4.5) {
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

/** The bloom's programs, each with what it draws into (fluid-gl-warm.js), for an engine that has them made before its first picture. */
export const BLOOM_PROGRAMS = Object.freeze([
  [BLOOM_PREFILTER_FS, 'shown'], [BLOOM_DOWNSAMPLE_FS, 'shown'], [BLOOM_UPSAMPLE_FS, 'tent'], [BLOOM_COMPOSITE_FS, 'canvas'],
].map(([fs, into]) => Object.freeze([QUAD_VS, fs, Object.freeze({ into, label: 'fluid-bloom-gl link failed' })])));

// (the 4 mip pyramid dimensions: computeBloomMipSizes moved whole to src/plan-fluid-parts.js, and is exported here
// again as it was)
export { computeBloomMipSizes } from './plan-fluid-parts.js';

/**
 * Create the Pavel Dobryakov-style 4-level mip bloom pass. `made`: BLOOM_PROGRAMS as the card made them; without it the pass has
 * them made itself.
 */
export function createFluidBloomPass(gl, emptyVao = null, { dev = deviceView(), perf = null, made = null } = {}) {
  // (the pass's view of the device: the one it is handed (src/fluid-gl-children.js hands the view of the engine's
  // detector's two flags), and a desk's where none is handed. Its decisions by device are src/plan-fluid-parts.js's, the
  // old lines word for word; mipsS is what the mip sizes' lever is handed, frameS and frameOut what the frame's lever is
  // handed and fills, made once)
  const mipsS = { wPx: 0, hPx: 0 };
  const frameS = { levels: undefined, fast: false, outW: 0, outH: 0, mips: null };
  const frameOut = { baseLevels: 4, singleMip: false, activeLevels: 4, startIdx: 0, endIdx: 4 };
  const own = passVao(gl, emptyVao), { vao } = own;
  let perfHooks = perf || null;
  const programs = createPassPrograms(gl, BLOOM_PROGRAMS, { made });

  const createRgba8Fbo = (w, h) => createFbo(gl, w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);

  let scene = null;
  let mips = [];
  const freePoolEntry = (e) => {
    deleteFbo(gl, e.scene);
    for (const m of e.mips) deleteFbo(gl, m);
  };
  const fboPool = createLruPool(2, freePoolEntry);
  const shinePosBuf = new Float32Array(16);
  const shineColBuf = new Float32Array(16);

  /** The brush's lights (at most four), for bindShine. Gives how many. */
  function packShine(paintShine) {
    const list = Array.isArray(paintShine) ? paintShine : [], count = Math.min(4, list.length);
    for (let i = 0; i < count; i++) {
      const sp = list[i], o4 = i * 4;
      shinePosBuf[o4] = sp.u; shinePosBuf[o4 + 1] = sp.v;
      shinePosBuf[o4 + 2] = sp.radUv; shinePosBuf[o4 + 3] = sp.strength;
      shineColBuf[o4] = sp.r; shineColBuf[o4 + 1] = sp.g; shineColBuf[o4 + 2] = sp.b; shineColBuf[o4 + 3] = 0;
    }
    return count;
  }
  function bindShine(u, shineCount, shineAspect) {
    if (u.uShineCount === undefined || u.uShineCount === null) return;
    gl.uniform1i(u.uShineCount, shineCount);
    gl.uniform1f(u.uShineAspect, shineAspect);
    if (shineCount > 0) {
      gl.uniform4fv(u.uShinePos, shinePosBuf);
      gl.uniform4fv(u.uShineCol, shineColBuf);
    }
  }

  /** The scene's picture and its mips, for a picture of that size. */
  function ensureFbos(wPx, hPx) {
    const key = `${wPx}x${hPx}`;
    let entry = fboPool.get(key);
    if (!entry) {
      const whole = createRgba8Fbo(wPx, hPx);
      mipsS.wPx = wPx; mipsS.hPx = hPx;
      entry = { scene: whole, mips: bloomMips(dev, mipsS).map((s) => createRgba8Fbo(s.w, s.h)) };
      fboPool.set(key, entry);
      fboPool.trim(key);
    }
    ({ scene, mips } = entry);
  }

  const drawPass = (fbo, w, h, over = false) => drawFullscreen(gl, fbo, w, h, perfHooks, over);
  /**
   * A pass that reads the scene, over the part `box` of its target alone (left, bottom, right and top, of 1; null: over all of it).
   * Beside a round picture the scene is empty, and so is what this pass would paint there: the target is emptied, and left.
   */
  function drawInBox(box, fbo, w, h) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (box) {
      const x = Math.max(0, Math.floor(box[0] * w) - 1), y = Math.max(0, Math.floor(box[1] * h) - 1);
      const right = Math.min(w, Math.ceil(box[2] * w) + 1), top = Math.min(h, Math.ceil(box[3] * h) + 1);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(x, y, Math.max(0, right - x), Math.max(0, top - y));   // (none where the picture is off the screen)
    }
    drawPass(fbo, w, h, true);
    if (box) gl.disable(gl.SCISSOR_TEST);
  }

  function runMipPass(p, src, dst, over = false) {
    bindUniforms(gl, p, {
      uTex: { tex: src.tex, unit: 0 },
      uSrcTexelSize: [1 / src.w, 1 / src.h],
      uDstTexelSize: [1 / dst.w, 1 / dst.h],
    });
    drawPass(dst.fbo, dst.w, dst.h, over);
  }

  function ensureTargets(wPx, hPx) {
    if (programs.failed() || !flag('fluid.bloom') || !gl || !(wPx > 0) || !(hPx > 0)) return false;
    if (!programs.poll()) return false;
    ensureFbos(Math.max(1, Math.round(wPx)), Math.max(1, Math.round(hPx)));
    return true;
  }

  return {
    setPerf(p) { perfHooks = p || null; },
    isReady: programs.ready,
    pollReady: programs.poll,
    ensureTargets,

    /** `later`: the picture is made in other targets first, and the last of its passes binds the scene and empties it. */
    beginScene(wPx, hPx, { later = false } = {}) {
      if (!ensureTargets(wPx, hPx)) return false;
      if (later) { setPassStateGl(gl); return true; }
      gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fbo);
      gl.viewport(0, 0, scene.w, scene.h);
      setPassStateGl(gl);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return true;
    },

    sceneFbo: () => scene,
    sceneTex: () => (scene ? scene.tex : null),

    endAndComposite({ dark = false, wPx = 0, hPx = 0, targetFbo = null, sceneTex = null, intensityScale = 1.0, levels = undefined, paintShine = null, fast = false, box = null, smear = 0 } = {}) {
      if (!scene || mips.length !== 4) return false;
      const [prefilterP, downsampleP, upsampleP, compositeP] = programs.list();
      const srcSceneTex = sceneTex || scene.tex;
      const outW = wPx > 0 ? Math.round(wPx) : scene.w;
      const outH = hPx > 0 ? Math.round(hPx) : scene.h;
      const isDark = dark ? 1.0 : 0.0;
      const scale = Number.isFinite(intensityScale) ? Math.max(0, intensityScale) : 1.0;
      // (which of the mips the bloom runs in this frame: bloomSingleMip of src/plan-fluid-parts.js)
      frameS.levels = levels; frameS.fast = fast; frameS.outW = outW; frameS.outH = outH; frameS.mips = mips;
      bloomSingleMip(dev, frameS, frameOut);
      const { startIdx, endIdx } = frameOut, top = mips[startIdx];

      setPassStateGl(gl);
      gl.bindVertexArray(vao);
      gl.clearColor(0, 0, 0, 0);

      const shineCount = packShine(paintShine), shineAspect = outW / Math.max(1, outH);

      // 1. Prefilter scene -> mips[startIdx]
      gl.useProgram(prefilterP.prog);
      bindUniforms(gl, prefilterP, {
        uScene: { tex: srcSceneTex, unit: 0 },
        uTexelSize: [1 / top.w, 1 / top.h],
        uSrcTexelSize: [1 / outW, 1 / outH],
        uDark: isDark,
        uThreshold: 0.34,
        uKnee: 0.25,
      });
      bindShine(prefilterP.u, shineCount, shineAspect);
      drawInBox(box, top.fbo, top.w, top.h);

      // 2. Downsample mips[startIdx] -> ... -> mips[endIdx - 1]
      gl.useProgram(downsampleP.prog);
      for (let i = startIdx + 1; i < endIdx; i++) runMipPass(downsampleP, mips[i - 1], mips[i]);

      // 3. Tent upsample mips[endIdx - 1] -> ... -> mips[startIdx] (0.5/0.5 blend avoids RGBA8 clamping)
      if (endIdx > startIdx + 1) {
        gl.enable(gl.BLEND);
        gl.blendColor(0.5, 0.5, 0.5, 0.5);
        gl.blendFunc(gl.CONSTANT_COLOR, gl.CONSTANT_COLOR);
        gl.useProgram(upsampleP.prog);
        for (let i = endIdx - 1; i >= startIdx + 1; i--) runMipPass(upsampleP, mips[i], mips[i - 1], true);
        gl.disable(gl.BLEND);
      }

      // 4. Composite scene + mips[startIdx] -> targetFbo (default null). The glow is the picture's own, and as strong in
      // motion as at rest: until Wed 23 Dec 2026 a motion took up to 65 % of it at its first picture and gave it back
      // over the 220 ms after its last, so that the Jets' light fell by 5 % as a hand began and rose under a picture
      // that stood.
      // On the light ground it is divided by what a smear makes of it (`smear`: how far the exposure goes, in the plane's own
      // unit). The glow is laid wherever there is ink, and a smear spreads thin ink over the pale ground: as strong there as
      // at rest, it made the Jets 1 to 9 % lighter under a hand than when it stood. The two numbers are those that bring
      // them nearest to the mean, as light, of many sharp pictures, on three charts and at three sizes (Thu 24 Dec 2026)
      const intensity = (dark ? 0.36 : 0.10 / (1 + 0.85 * smear / (smear + 0.22))) * scale;
      const maxRatio = Math.max(outW / top.w, outH / top.h);
      const useCompositeTent = (endIdx <= startIdx + 1) || maxRatio > 2.2;
      gl.useProgram(compositeP.prog);
      bindUniforms(gl, compositeP, {
        uScene: { tex: srcSceneTex, unit: 0 },
        uBloom: { tex: top.tex, unit: 1 },
        uTexelSize: [1 / outW, 1 / outH],
        uBloomTexelSize: useCompositeTent ? [0.5 / top.w, 0.5 / top.h] : [0, 0],
        uDark: isDark,
        uIntensity: intensity,
      });
      bindShine(compositeP.u, shineCount, shineAspect);
      drawInBox(box, targetFbo || null, outW, outH);

      gl.bindVertexArray(null);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, null);
      return true;
    },

    dispose() {
      programs.dispose();
      for (const e of fboPool.values()) freePoolEntry(e);
      fboPool.clear();
      scene = null;
      mips = [];
      own.dispose();
    },
  };
}
