// waves-gl.js — draws the Ripples print (waves.js): every pixel on its own (pixel-print.js).
//
// A pixel is a point of the picture. The shader finds that point of the surface as the fluid's display does (the
// chart's own map from the screen, then the fold onto the fluid's ground: pixel-place.js; a flat surface
// is brought into its lattice's cell, a sphere is left as it is), and adds up the rings that pass there, each from a
// copy of a pebble that waves.js lists for this moment (packWaves). Nothing is kept from frame to frame, and there
// is no grid: a ring is as fine at any zoom, in any chart. tools/check.mjs compares what is drawn with waves.js's own sum
// at points the page itself places (window.orbiflow.waves().at).

import { WAVE_ROOM, WAVE_TUNE, packWaves } from './waves.js';
import { JET_INKS } from './jets.js';
import { GLSL_HEAD, SRGB_GLSL, bindUbo, createGlBuffer } from './gl-utils.js';
import { PIXEL_UNIFORMS, PLACE } from './pixel-place.js';
import { createPixelPrint } from './pixel-print.js';

export { BLUR_H, BLUR_E } from './pixel-place.js';
export { shortGlobeTaps } from './pixel-shutter.js';

const INKS = JET_INKS.length;

const HEAD = `${GLSL_HEAD}layout(std140) uniform SrcBlock {
  vec4 uSrcA[${WAVE_ROOM}];
  vec4 uSrcB[${WAVE_ROOM}];
};
layout(std140) uniform SrcFrameBlock {
  vec4 uSrcC[${WAVE_ROOM}];
  vec4 uSrcD[${WAVE_ROOM}];
};
uniform int uCount;
uniform vec4 uRing;        // (from one crest to the next, half a crest's width, how many crests, each one's part of the one before)
uniform vec3 uInk[${INKS}];
${PIXEL_UNIFORMS}uniform vec4 uLook;        // (max crest half-width in px; wake part; gain; spiral on/off)
out vec4 o;
`;

// The ripples at the point x of the ground. `upp`: the surface's measure of one pixel of the screen there.
// Each drop carries a transported orthonormal tangent frame (uSrcC.xyz, uSrcD.xyz), spiral arm count uSrcC.w,
// and on-mirror flag uSrcD.w so spinning-stick spiral ripples strictly preserve every orbifold symmetry.
const ringsOf = (measure, dist, c1Expr, c2Expr, circExpr) => `
vec4 rings(vec3 x, float upp) {
  const float TAU = 6.28318530718;
  float gap = uRing.x;
  float want = min(uRing.y, uLook.x * upp);
  float w = min(max(want, 0.8 * upp), 0.5 * gap);
  float thin = min(1.0, want / w);
  vec4 acc = vec4(0.0);
  for (int i = 0; i < ${WAVE_ROOM}; i++) {
    if (i >= uCount) break;
    vec4 A = uSrcA[i];
    vec4 B = uSrcB[i];
    float h = ${measure};
    if (h < B.x || h > B.y) continue;
    float d = ${dist};
    float back = A.w - d;
    vec4 C = uSrcC[i];
    vec4 D = uSrcD[i];
    float arms = C.w;
    float crest = 0.0;
    if (arms > 0.5 && uLook.w > 0.5) {
      float c1 = ${c1Expr};
      float c2 = ${c2Expr};
      float theta = (c1 * c1 + c2 * c2 > 1e-18) ? atan(c2, c1) : 0.0;
      float circ = max(${circExpr}, 0.25 * gap);
      float kSlope = (arms * gap) / (TAU * circ);
      float slope = sqrt(1.0 + kSlope * kSlope);
      float ws = min(max(want * slope, 0.55 * upp), 0.48 * gap);
      float thins = min(1.0, (want * slope) / ws);
      float front = smoothstep(-0.45 * gap, 0.0, back);
      float tail = 1.0 - smoothstep((uRing.z - 1.0) * gap, (uRing.z - 0.35) * gap, back);
      float decay = pow(uRing.w, clamp(back / gap, 0.0, uRing.z));
      float coreR = clamp(0.10 * arms, 0.32, 0.72) * gap;
      float core = smoothstep(0.0, coreR, d);
      float env = front * tail * decay * core * thins;
      if (env > 1e-5) {
        float ang = (arms * theta) / TAU;
        float p1 = fract(back / gap - ang + 0.5) - 0.5;
        float e1 = (p1 * gap) / ws;
        float b1 = max(0.0, 1.0 - e1 * e1);
        float cr1 = b1 * b1;
        if (D.w > 0.5) {
          float p2 = fract(back / gap + ang + 0.5) - 0.5;
          float e2 = (p2 * gap) / ws;
          float b2 = max(0.0, 1.0 - e2 * e2);
          float cr2 = b2 * b2;
          float s1 = 0.85 * cr1;
          float s2 = 0.85 * cr2;
          crest = env * (s1 + s2 - s1 * s2);
        } else {
          crest = env * cr1;
        }
      }
    } else {
      float k = clamp(floor(back / gap + 0.5), 0.0, uRing.z - 1.0);
      float e = (back - k * gap) / w;
      float bump = max(0.0, 1.0 - e * e);
      float born = smoothstep(0.0, 1.0, (A.w - k * gap) / (0.6 * gap));
      crest = bump * bump * pow(uRing.w, k) * born * thin;
    }
    float a = B.z * (crest + uLook.y * smoothstep(-w, w, back));
    acc += vec4(uInk[int(B.w + 0.5)] * a, a);
  }
  return acc;
}
// The water: the page's own ground, the rings in their inks, and a glint on the side of a crest that faces the light.
vec4 water(vec4 acc, float cov, float soft, float globe) {
  vec3 ground = (uDark > 0.5 ? vec3(0.035, 0.055, 0.062) : vec3(0.953, 0.980, 0.973)) * globe;
  float amt = clamp(uLook.z * acc.a, 0.0, 1.0);
  float relief = min(1.5, acc.a);
  float dx = dFdx(relief);
  float dy = dFdy(relief);
  vec3 col = ground;
  if (acc.a > 1e-4) {
    vec3 ink = clamp(acc.rgb / acc.a, 0.0, 1.0);
    vec3 nrm = normalize(vec3(-dx * 9.0, dy * 9.0, 1.0));
    float ndl = max(0.0, dot(nrm, vec3(0.38832158, 0.56090895, 0.73349632)));
    float s2 = ndl * ndl;
    float s4 = s2 * s2;
    float s8 = s4 * s4;
    float spec = s8 * s8 * s2;
    if (uDark > 0.5) {
      col = mix(ground, ink * (1.0 + 0.22 * smoothstep(0.25, 0.9, amt)), amt);
      col += vec3(0.20, 0.24, 0.26) * spec * amt;
    } else {
      col = mix(ground, pow(ink, vec3(1.18)) * 0.90, amt);
      col += vec3(0.10) * spec * amt;
    }
    col = clamp(col, 0.0, 1.0);
  }
  col = mix(ground, col, soft);
  return vec4(col * cov, cov);
}`;

export const FS_H = HEAD + `
${PLACE.H.told}` + ringsOf(
    '0.5 * (dot(x.xy - A.xy, x.xy - A.xy) - (dot(x.xy - A.xy, x.xy + A.xy) / (x.z + A.z)) * (dot(x.xy - A.xy, x.xy + A.xy) / (x.z + A.z)))',
    '2.0 * asinh(sqrt(max(0.0, 0.5 * h)))',
    'x.x * C.x + x.y * C.y - x.z * C.z',
    'x.x * D.x + x.y * D.y - x.z * D.z',
    'sinh(d)',
  ) + SRGB_GLSL + `
void main() {
${PLACE.H.at}  for (int step = 0; step < 96; step++) {
    if (step >= uMaxFoldSteps || q.z <= uInradiusCosh) break;
    int best = worstWall(q);
    if (best < 0) break;
    q = overWall(q, best);
  }
  vec4 outCol = water(rings(q, upp), cov, soft, 1.0);
  if (isRound && (upp * uRing.x > 0.25 || (isDiscRim && distRim > -3.2))) {
    float rIn = min(0.85, 0.65 * sqrt(max(0.0, uInradiusCosh * uInradiusCosh - 1.0)));
    float meanUpp = max(upp, 0.5 * uRing.x);
    vec3 infLin = vec3(0.0);
    vec3 inkAccLin = vec3(0.0);
    float infA = 0.0;
    for (int i = 0; i < 8; i++) {
      float ang = float(i) * 2.39996323;
      float rad = rIn * sqrt((float(i) + 0.5) * 0.125);
      vec3 qs = vec3(rad * cos(ang), rad * sin(ang), sqrt(1.0 + rad * rad));
      vec4 rS = rings(qs, meanUpp);
      vec4 wS = water(rS, 1.0, 1.0, 1.0);
      infLin += srgbToLin(wS.rgb);
      float aS = clamp(uLook.z * rS.a, 0.0, 1.0);
      infA += aS;
      if (rS.a > 1e-4) inkAccLin += aS * srgbToLin(clamp(rS.rgb / rS.a, 0.0, 1.0));
    }
    infLin *= 0.125;
    infA *= 0.125;
    inkAccLin *= 0.125;
    vec3 colLin = srgbToLin(clamp(outCol.rgb / max(1e-4, cov), 0.0, 1.0));
    float mergeW = smoothstep(0.25, 1.0, upp * uRing.x);
    colLin = mix(colLin, infLin, mergeW);
    float hasInf = smoothstep(0.004, 0.06, infA);
    if (isDiscRim && hasInf > 0.0 && distRim > -3.0) {
      vec3 pureInkLin = clamp(inkAccLin / max(1e-4, infA), 0.0, 1.0);
      vec3 rimLin = uDark > 0.5
        ? clamp(infLin * 1.45 + 0.18 * pureInkLin + 0.012, 0.0, 1.0)
        : mix(infLin, pureInkLin, 0.55);
      float rimBand = smoothstep(-2.6, -0.5, distRim);
      colLin = mix(colLin, rimLin, 0.88 * rimBand * hasInf);
    }
    outCol = vec4(linToSrgb(clamp(colLin, 0.0, 1.0)) * cov, cov);
  }
  o = outCol;
}`;

export const FS_E = HEAD + `
` + PLACE.E.told + SRGB_GLSL + ringsOf(
    'dot(x.xy - A.xy, x.xy - A.xy)',
    'sqrt(h)',
    'dot(x.xy - A.xy, C.xy)',
    'dot(x.xy - A.xy, D.xy)',
    'd',
  ) + `
void main() {
${PLACE.E.at}  vec2 uv = vec2(uInv.x * xm.x + uInv.y * xm.y, uInv.z * xm.x + uInv.w * xm.y + (uFrieze != 0 ? 0.5 : 0.0));
  if (uRosette <= 0.0) {
    uv.x = fract(uv.x);
    if (uFrieze == 0) uv.y = fract(uv.y);
  }
  vec3 x = vec3(uv.x * uE1 + uv.y * uE2, 1.0);
  float upp = wallpaperUpp > 0.0 ? wallpaperUpp : 1.0 / max(1e-4, scale * uDpr);
  vec4 ink = rings(x, upp);
  o = water(ink * far, cov, soft, globe);
  // The procedural print has no mip chain. Only when one pixel spans a
  // substantial part of the lattice, estimate its mean over a period.
  // Fixed strata avoid scintillation as the pole crosses a pixel.
  // (The mean is one of light, as at the rim of the hyperbolic disc above:
  // the mean of the strata's inks is a darker water. And eight places of
  // a cell with many pebbles are far from its mean, so the sixteen pixels
  // of a square have 128 of them between them, eight each, neighbors far
  // from each other: every such square has the same mean. Set off by a noise,
  // as they were until Sun 27 Dec 2026, they had its own stripes, over all of
  // the picture where infinity is zoomed into.)
  if (wallpaperUpp > 0.0) {
    float cells = upp * sqrt(abs(uInv.x * uInv.w - uInv.y * uInv.z));
    if (cells > 0.25) {
      ivec2 q = ivec2(gl_FragCoord.xy) & 3;
      int r = (((q.x ^ q.y) & 1) << 3) | ((q.y & 1) << 2) | (((q.x ^ q.y) >> 1) << 1) | (q.y >> 1);
      vec2 off = vec2(float(r), float((r * 51) & 127)) / 128.0;
      vec3 mean = vec3(0.0);
      for (int i = 0; i < 8; i++) {
        vec2 site = fract((vec2(float(i), float((i * 3) & 7)) + 0.5) / 8.0 + off);
        mean += srgbToLin(water(rings(vec3(site.x * uE1 + site.y * uE2, 1.0), upp), 1.0, soft, globe).rgb);
      }
      vec3 here = srgbToLin(clamp(o.rgb / max(1e-4, cov), 0.0, 1.0));
      o = vec4(linToSrgb(mix(here, mean / 8.0, smoothstep(0.25, 1.0, cells))) * cov, cov);
    }
  }
}`;

const FS_S = HEAD + `
` + PLACE.S.told + ringsOf(
    '0.5 * dot(x - A.xyz, x - A.xyz)',
    '2.0 * asin(min(1.0, sqrt(max(0.0, 0.5 * h))))',
    'dot(x, C.xyz)',
    'dot(x, D.xyz)',
    'sin(min(3.14159265, d))',
  ) + `
void main() {
${PLACE.S.at}  vec3 x = normalize(uPicToDom * pScreen);
  o = water(rings(x, upp), cov, soft, globe);
}`;

// h = 1 - dot(source, point). A source at depth z reaches a dot of
// sqrt(1-z²) at the horizon, and ±1 only on its own (or opposite) side.
// Allow for the last bits of the packed positions at a pole.
export function behindGlobe(z, lo, hi) {
  const rim = Math.sqrt(Math.max(0, 1 - z * z)) + 0.001;
  return z < 0 ? hi < 1 - rim : lo > 1 + rim;
}

/** What the Ripples keep on a context: this moment's rings in two blocks of the card's, and their inks. */
function ringsOn(gl) {
  const A = new Float32Array(4 * WAVE_ROOM), B = new Float32Array(4 * WAVE_ROOM), src = new Float32Array(8 * WAVE_ROOM);
  const C = new Float32Array(4 * WAVE_ROOM), D = new Float32Array(4 * WAVE_ROOM), srcFrame = new Float32Array(8 * WAVE_ROOM), inkBuf = new Float32Array(3 * INKS);
  const srcUbo = createGlBuffer(gl, gl.UNIFORM_BUFFER, src.byteLength, gl.DYNAMIC_DRAW), frameUbo = createGlBuffer(gl, gl.UNIFORM_BUFFER, srcFrame.byteLength, gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.UNIFORM_BUFFER, null);
  let inkDark = null;

  /**
   * This moment's rings in the card's two blocks. -> how many there are.
   * On a globe (`globeView`: its view; null in any other chart) only the front hemisphere enters the source texture.
   * Even a shutter sample near the rim reads that same texture. Cull an annulus only when its entire padded support
   * lies on the far side.
   */
  function uploadRings(packed, globeView) {
    let count = 0;
    for (let i = 0; i < packed; i++) {
      const j = 4 * i;
      if (globeView) {
        const z = globeView[6] * A[j] + globeView[7] * A[j + 1] + globeView[8] * A[j + 2];
        if (behindGlobe(z, B[j], B[j + 1])) continue;
      }
      const o = 4 * count++;
      src[o] = A[j]; src[o + 1] = A[j + 1]; src[o + 2] = A[j + 2]; src[o + 3] = A[j + 3];
      const b = 4 * WAVE_ROOM + o;
      src[b] = B[j]; src[b + 1] = B[j + 1]; src[b + 2] = B[j + 2]; src[b + 3] = B[j + 3];
      srcFrame[o] = C[j]; srcFrame[o + 1] = C[j + 1]; srcFrame[o + 2] = C[j + 2]; srcFrame[o + 3] = C[j + 3];
      srcFrame[b] = D[j]; srcFrame[b + 1] = D[j + 1]; srcFrame[b + 2] = D[j + 2]; srcFrame[b + 3] = D[j + 3];
    }
    if (count > 0) {
      const n4 = 4 * count, halfOff = 4 * WAVE_ROOM;
      gl.bindBuffer(gl.UNIFORM_BUFFER, srcUbo);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, src.subarray(0, n4));
      gl.bufferSubData(gl.UNIFORM_BUFFER, halfOff * 4, src.subarray(halfOff, halfOff + n4));
      gl.bindBuffer(gl.UNIFORM_BUFFER, frameUbo);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, srcFrame.subarray(0, n4));
      gl.bufferSubData(gl.UNIFORM_BUFFER, halfOff * 4, srcFrame.subarray(halfOff, halfOff + n4));
      gl.bindBuffer(gl.UNIFORM_BUFFER, null);
    }
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 1, srcUbo);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 2, frameUbo);
    return count;
  }
  /** The rings' measures, their inks, and how strong and how fine they are drawn. */
  function setLook(u, set, dark, drawDpr) {
    gl.uniform4f(u.uRing, set.gap, set.width, Math.max(1, Math.round(WAVE_TUNE.crests)), WAVE_TUNE.fall);
    // (on a dark ground the brighter of an ink's two tones, on a light one the deeper)
    if (inkDark !== dark) {
      inkDark = dark;
      for (let i = 0; i < INKS; i++) { const c = dark ? JET_INKS[i].b : JET_INKS[i].a; inkBuf[3 * i] = c[0]; inkBuf[3 * i + 1] = c[1]; inkBuf[3 * i + 2] = c[2]; }
    }
    gl.uniform3fv(u.uInk, inkBuf);
    gl.uniform4f(u.uLook, Math.max(0.5, Number(WAVE_TUNE.px) || 3.2) * drawDpr, Math.max(0, Number(WAVE_TUNE.wake) || 0), Number.isFinite(WAVE_TUNE.gain) ? WAVE_TUNE.gain : 1, WAVE_TUNE.spiral > 0.5 ? 1 : 0);
  }
  return {
    rows: [srcUbo, frameUbo],
    bind({ prog }) { bindUbo(gl, prog, 'SrcBlock', 1); bindUbo(gl, prog, 'SrcFrameBlock', 2); },
    tell(u, { set, t, dark = true }, { drawDpr, globeView }) {
      const packed = packWaves(set, t === undefined ? null : t, A, B, C, D), count = uploadRings(packed, globeView);
      gl.uniform1i(u.uCount, count);
      setLook(u, set, dark, drawDpr);
      return { count, culled: packed - count };
    },
  };
}

const RIPPLES = {
  context: 'ripples', css: 'waves-gl', label: 'waves-gl', word: 'ripples', title: 'The Ripples',
  sources: { H: FS_H, E: FS_E, S: FS_S },
  takes: (set) => !!set.waves, part: ringsOn, told: () => ({ room: WAVE_ROOM }), scale: () => WAVE_TUNE.scale, isTimed: () => WAVE_TUNE.time,
};
/** The Ripples' own renderer (pixel-print.js). */
export const createWavesGL = (overlayCanvas, opts = {}) => createPixelPrint(overlayCanvas, opts, RIPPLES);
