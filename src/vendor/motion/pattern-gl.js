// pattern-gl.js — WebGL2 Poincaré disc fragment renderer for hyperbolic orbifolds (60 FPS, zero edge pop-in).
// Stacks an interactive tight disc-bound <canvas class="pat-gl"> behind the transparent 2D overlay canvas (#pattern),
// folding each pixel inside a 32-gon disc proxy into the fundamental domain D via spill-free Cyrus-Beck Klein
// geodesic ray-marching + PSU(1,1) x Z2 side-pairings. Reads geometry from std140 UBOs, culls commas/edges/segments/
// marks in 1 Minkowski dot product, renders rigid hyperbolic-arc dashes, and uses a reusable offscreen FBO during scroll.

import { apply } from '../sym/geom.js';
import { PRINT_FRONT, hexToRgb } from '../folding/palette.js';
import { psuI, psuInv, psuMul, psuApplyDisc, psuToSO21, so21ToPSU, discDist } from '../psu.js';
import { isIdealPt, toDiscAny, pointTowardIdeal, psuFrameAny } from './ideal.js';
import { createFlowBlurPass } from './flow-blur.js';
import { psuMaxTravel } from './motion-60hz.js';

const FRONT = hexToRgb(PRINT_FRONT[0]);
const FRONT_INK = hexToRgb(PRINT_FRONT[1]);
const DARK = [0.08, 0.09, 0.12];
const RED = [0.835, 0.369, 0];
const BLUE = [0, 0.447, 0.698];

const COMMA_TEX_SIZE = 256;
const MAX_ITEMS = 128;
const MAX_EDGES = 32;
const MAX_IDEALS = 16;
const MAX_POLY_VERTS = 256;

const IS_WEBKIT = typeof navigator !== 'undefined'
  && /AppleWebKit/i.test(navigator.userAgent)
  && (!/Chrome|Chromium|Edg|OPR/i.test(navigator.userAgent) || /CriOS|FxiOS|EdgiOS/i.test(navigator.userAgent));

let lastGlInitError = '';
export function getLastGlInitError() {
  return lastGlInitError;
}

const FOLD_UBO_FLOATS = MAX_EDGES * 4 * 4;
const COMMA_UBO_FLOATS = MAX_ITEMS * 3 * 4;
const SEG_UBO_FLOATS = MAX_ITEMS * 5 * 4;
const MARK_UBO_FLOATS = MAX_ITEMS * 3 * 4;

const FULLSCREEN_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  vUv = 0.5 * vec2(x, y) + 0.5;
  gl_Position = vec4(x, y, 0.0, 1.0);
}`;

const DISC_VS = `#version 300 es
precision highp float;
uniform vec4 uDiscClip; // (cxNdc, cyNdc, rxNdc, ryNdc)
void main() {
  int tri = gl_VertexID / 3;
  int corner = gl_VertexID % 3;
  if (corner == 0) {
    gl_Position = vec4(uDiscClip.xy, 0.0, 1.0);
  } else {
    float ang = float(tri + corner - 1) * 0.19634954084936207; // 2*PI / 32
    gl_Position = vec4(uDiscClip.xy + vec2(cos(ang), sin(ang)) * uDiscClip.zw, 0.0, 1.0);
  }
}`;

const SDF_BAKE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uPolyTex;
uniform int uVertCount;
uniform float uRBox;
out vec4 fragColor;

void main() {
  vec2 p = (vUv * 2.0 - 1.0) * uRBox;
  float d2 = 1e20;
  bool inside = false;
  vec2 prev = texelFetch(uPolyTex, ivec2(uVertCount - 1, 0), 0).xy;
  for (int i = 0; i < 256; i++) {
    if (i >= uVertCount) break;
    vec2 cur = texelFetch(uPolyTex, ivec2(i, 0), 0).xy;
    vec2 e = cur - prev;
    vec2 w = p - prev;
    float ee = max(1e-18, dot(e, e));
    float t = clamp(dot(w, e) / ee, 0.0, 1.0);
    vec2 diff = w - e * t;
    d2 = min(d2, dot(diff, diff));
    if ((cur.y > p.y) != (prev.y > p.y)) {
      float xInt = prev.x + (p.y - prev.y) * (cur.x - prev.x) / (cur.y - prev.y);
      if (p.x < xInt) inside = !inside;
    }
    prev = cur;
  }
  float sd = (inside ? -1.0 : 1.0) * sqrt(d2);
  float band = 0.22 * uRBox;
  float texel = (2.0 * uRBox) / ${COMMA_TEX_SIZE}.0;
  float r = clamp(0.5 + sd / (2.0 * band), 0.0, 1.0);
  float g = smoothstep(0.65 * texel, -0.65 * texel, sd);
  fragColor = vec4(r, g, 0.0, 1.0);
}`;

const MAIN_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;

uniform vec4 uGeom;       // (cxLocalCss, cyLocalCss, RCss, effDpr)
uniform vec2 uInvPxScale; // (gW / fboW, gH / fboH)
uniform float uViewportH; // gH in CSS px
uniform vec4 uInvView;    // psuInv(vPsu) = (ar, ai, br, bi)
uniform float uInvViewFlip;
uniform vec2 uAtD;        // D.at in Poincare disc
uniform vec4 uParams;     // (hScale, showEdges, dimMarksFlag, maxSegHalfW)
uniform ivec4 uCounts;    // (nEdges, nCommas, nSegs, nMarks)
uniform vec4 uPick;       // (pickType, pickId, pickExtra, dimAlpha)
uniform vec3 uRimColor;   // fallback rim color when folding reaches max steps
uniform vec3 uFoldCtrl;   // (maxSteps, rimStop, rimFadeStart)
uniform float uHasMirrors; // 1.0 if orbifold has mirrors else 0.0
uniform int uIdealCount;  // number of ideal vertices (0 on compact orbifolds -> zero overhead)
uniform vec4 uIdeal0[16]; // (cos, sin, s, refX)
uniform vec4 uIdeal1[16]; // (isCorner, absS, 0, 0)

layout(std140) uniform FoldBlock {
  vec4 eNorm[32];  // Euclidean-unit (Nx, Ny, Pz) + starPlus1
  vec4 eInvM[32];  // (ar, ai, br, bi)
  vec4 eMeta[32];  // (invFlip, nextLast, lenH, eucToMink)
  vec4 eS[32];     // (ar, ai, br, bi)
};

layout(std140) uniform CommaBlock {
  vec4 cM[128];     // (ar, ai, br, bi)
  vec4 cMeta[128];  // (flip, layer, rBox, inv2rBox)
  vec4 cBound[128]; // (-Cx, -Cy, +Cz, coshBoundRad)
};

layout(std140) uniform SegBlock {
  vec4 sNorm[128]; // (Nx, Ny, Pz, grpId)
  vec4 sS[128];    // (ar, ai, br, bi)
  vec4 sCol[128];  // (r, g, b, alpha)
  vec4 sWd[128];   // (width, lenH, dashOn, dashOff)
  vec4 sMeta[128]; // (kind, grpIdx, scaleMode, tanhHalfLen)
};

layout(std140) uniform MarkBlock {
  vec4 mFrame[128]; // (ar, ai, br, bi) local PSU(1,1) frame: pg -> 0, ug -> +x
  vec4 mMeta[128];  // (order, isCone, clsId, isAlso)
  vec4 mBound[128]; // (-Mx, -My, +Mz, markScale)
};

uniform sampler2DArray uCommaTex; // 256 x 256 x N RGBA8

out vec4 fragColor;

const vec3 C_FRONT = vec3(${FRONT[0].toFixed(5)}, ${FRONT[1].toFixed(5)}, ${FRONT[2].toFixed(5)});
const vec3 C_INK   = vec3(${FRONT_INK[0].toFixed(5)}, ${FRONT_INK[1].toFixed(5)}, ${FRONT_INK[2].toFixed(5)});
const vec3 C_DARK  = vec3(${DARK[0].toFixed(5)}, ${DARK[1].toFixed(5)}, ${DARK[2].toFixed(5)});
const vec3 C_RED   = vec3(${RED[0].toFixed(5)}, ${RED[1].toFixed(5)}, ${RED[2].toFixed(5)});
const vec3 C_BLUE  = vec3(${BLUE[0].toFixed(5)}, ${BLUE[1].toFixed(5)}, ${BLUE[2].toFixed(5)});
const float PI = 3.141592653589793;

vec2 clampDisc(vec2 w) {
  float r2 = dot(w, w);
  if (r2 >= 0.999999) return w * (0.999999 * inversesqrt(r2));
  return w;
}

vec2 discToKlein(vec2 w) {
  return (2.0 * w) / (1.0 + dot(w, w));
}

vec2 kleinToDisc(vec2 k) {
  float r2 = dot(k, k);
  return k / (1.0 + sqrt(max(1e-12, 1.0 - r2)));
}

vec2 psuApply(vec4 g, float flip, vec2 w) {
  float u = w.x;
  float v = flip > 0.5 ? -w.y : w.y;
  float nr = g.x * u - g.y * v + g.z;
  float ni = g.x * v + g.y * u + g.w;
  float dr = g.z * u + g.w * v + g.x;
  float di = g.z * v - g.w * u - g.y;
  float d2 = max(1e-20, dr * dr + di * di);
  return vec2(nr * dr + ni * di, ni * dr - nr * di) / d2;
}

float segDistHyp(vec2 q, vec4 S, float lenH) {
  vec2 u = psuApply(S, 0.0, q);
  float r2 = dot(u, u);
  float oneMinusR2 = max(1e-6, 1.0 - r2);
  if (lenH < 0.0) {
    return asinh(2.0 * abs(u.y) / oneMinusR2);
  }
  float uxK = 2.0 * u.x / (1.0 + r2);
  if (uxK <= 0.0) {
    return 2.0 * atanh(min(0.99999, length(u)));
  }
  if (lenH < 1e5) {
    float tb = tanh(0.5 * lenH);
    if ((1.0 + tb * tb) * u.x >= tb * (1.0 + r2)) {
      vec2 db = u - vec2(tb, 0.0);
      vec2 den = vec2(1.0 - tb * u.x, -tb * u.y);
      float arg = min(0.99999, sqrt(dot(db, db) / max(1e-12, dot(den, den))));
      return 2.0 * atanh(arg);
    }
  }
  return asinh(2.0 * abs(u.y) / oneMinusR2);
}

float segDistAndSymH(vec2 q, vec4 S, float lenH, float tb, out float sSym) {
  vec2 u = psuApply(S, 0.0, q);
  float r2 = dot(u, u);
  if (u.x <= 0.0) {
    sSym = 0.5 * lenH;
    return 2.0 * atanh(min(0.99999, length(u)));
  }
  if ((1.0 + tb * tb) * u.x >= tb * (1.0 + r2)) {
    sSym = 0.5 * lenH;
    vec2 db = u - vec2(tb, 0.0);
    vec2 den = vec2(1.0 - tb * u.x, -tb * u.y);
    float arg = min(0.99999, sqrt(dot(db, db) / max(1e-12, dot(den, den))));
    return 2.0 * atanh(arg);
  }
  float yy = u.y * u.y;
  float num = (1.0 + u.x) * (1.0 + u.x) + yy;
  float den = max(1e-12, (1.0 - u.x) * (1.0 - u.x) + yy);
  float sH = 0.5 * log(num / den);
  sSym = abs(sH - 0.5 * lenH);
  return asinh(2.0 * abs(u.y) / max(1e-6, 1.0 - r2));
}

float lineCov(float distCss, float halfW, float dpr) {
  float hp = 0.5 / dpr;
  return clamp((min(halfW, distCss + hp) - max(-halfW, distCss - hp)) * dpr, 0.0, 1.0);
}

float bucket3(float sPx, float v0, float v1, float v2) {
  float t1 = smoothstep(5.5, 8.5, sPx);
  float t2 = smoothstep(18.0, 22.0, sPx);
  return mix(v2, mix(v1, v0, t2), t1);
}

float vesicaSDF(vec2 p, float r) {
  float a = 1.25 * r;
  float h = 0.475 * r;
  vec2 q = abs(p);
  float yc = (a * a - h * h) / (2.0 * h);
  float rc = h + yc;
  if (q.x * yc > a * (q.y + yc)) {
    return length(q - vec2(a, 0.0));
  }
  return length(q + vec2(0.0, yc)) - rc;
}

float regularPolySDF(vec2 p, int m, float rr) {
  float an = PI / float(m);
  float ang = atan(p.y, p.x);
  float bn = mod(ang, 2.0 * an) - an;
  vec2 q = length(p) * vec2(cos(bn), abs(sin(bn)));
  vec2 d = vec2(q.x - rr * cos(an), max(0.0, q.y - rr * sin(an)));
  return d.x < 0.0 ? d.x : length(d);
}

void main() {
  float cx = uGeom.x, cy = uGeom.y, R = uGeom.z, dpr = uGeom.w;
  float xCss = gl_FragCoord.x * uInvPxScale.x;
  float yCss = uViewportH - gl_FragCoord.y * uInvPxScale.y;
  vec2 ws = vec2(xCss - cx, -(yCss - cy)) / R;
  float r2s = dot(ws, ws);
  float rs = sqrt(r2s);
  float rimDist = (rs - 1.0) * R;
  if (rimDist > 2.5) {
    fragColor = vec4(0.0);
    return;
  }

  vec2 wClamped = r2s >= 0.9990 ? ws * (0.999499 / rs) : ws;
  float oneMinusWs2 = max(1e-5, 1.0 - dot(wClamped, wClamped));
  float pxPerHyp = 0.5 * R * oneMinusWs2;
  float hScale = uParams.x;
  float sPx = hScale * pxPerHyp;

  vec2 qD = clampDisc(psuApply(uInvView, uInvViewFlip, wClamped));
  int nEdges = uCounts.x;
  int maxSteps = int(uFoldCtrl.x + 0.5);
  bool converged = false;

  if (rs < uFoldCtrl.y) {
    vec2 pD = uAtD;
    vec2 pK = discToKlein(pD);
    int lastEdge = -1;
    int zeroRun = 0;

    for (int step = 0; step < 56; step++) {
      if (step >= maxSteps) break;
      vec2 qK = discToKlein(qD);
      float minSq = 1e9;
      int bestEdge = -1;
      float bestT = 1e9;
      int fbEdge = -1;
      float fbT = 1e9;
      for (int i = 0; i < 32; i++) {
        if (i >= nEdges) break;
        vec3 N = eNorm[i].xyz;
        float sq = N.x * qK.x + N.y * qK.y + N.z;
        minSq = min(minSq, sq);
        if (sq < -1e-7) {
          float sp = max(0.0, N.x * pK.x + N.y * pK.y + N.z);
          float t = sp / (sp - sq);
          if (i == lastEdge) {
            if (t < fbT) { fbT = t; fbEdge = i; }
          } else {
            if (t < bestT) { bestT = t; bestEdge = i; }
          }
        }
      }
      if (minSq >= -1e-6) {
        converged = true;
        break;
      }
      if (uIdealCount > 0) {
        bool jumped = false;
        for (int ii = 0; ii < 16; ii++) {
          if (ii >= uIdealCount) break;
          vec4 id0 = uIdeal0[ii];
          vec4 id1 = uIdeal1[ii];
          float ax = id0.x * qD.x + id0.y * qD.y;
          float ay = -id0.y * qD.x + id0.x * qD.y;
          float dx = 1.0 - ax;
          float den = dx * dx + ay * ay;
          if (den > 1e-12) {
            float y = (1.0 - dot(qD, qD)) / den;
            if (y > 0.02 * id1.y) {
              float x = (-2.0 * ay) / den;
              float u = (x - id0.w) / id0.z;
              if (abs(u) >= 0.85) {
                float k = floor(u + 0.5);
                if (abs(k) >= 1.0) {
                  float xn = x - k * id0.z;
                  float d2 = xn * xn + (y + 1.0) * (y + 1.0);
                  vec2 w = vec2((xn * xn + y * y - 1.0) / d2, (-2.0 * xn) / d2);
                  qD = clampDisc(vec2(id0.x * w.x - id0.y * w.y, id0.y * w.x + id0.x * w.y));
                  pD = uAtD;
                  pK = discToKlein(pD);
                  lastEdge = -1;
                  zeroRun = 0;
                  jumped = true;
                  break;
                }
              }
            }
          }
        }
        if (jumped) continue;
      }
      if (bestEdge < 0) {
        if (fbEdge < 0) break;
        bestEdge = fbEdge;
        bestT = fbT;
      }
      if (bestT < 1e-6) {
        zeroRun++;
        if (zeroRun > 10) {
          pD = mix(pD, uAtD, 1e-4);
          pK = discToKlein(pD);
          zeroRun = 0;
          lastEdge = -1;
          continue;
        }
      } else {
        zeroRun = 0;
      }
      vec4 invM = eInvM[bestEdge];
      vec4 meta = eMeta[bestEdge];
      float invFlip = meta.x;
      qD = clampDisc(psuApply(invM, invFlip, qD));
      vec2 wK = mix(pK, qK, bestT);
      pD = clampDisc(psuApply(invM, invFlip, kleinToDisc(wK)));
      pK = discToKlein(pD);
      lastEdge = int(meta.y + 0.5);
    }
  }

  vec3 col = C_FRONT;
  if (!converged) {
    col = uRimColor;
  } else {
    float q2 = dot(qD, qD);
    float inv1m = 1.0 / max(1e-6, 1.0 - q2);
    vec3 Q = vec3(2.0 * qD.x * inv1m, 2.0 * qD.y * inv1m, (1.0 + q2) * inv1m);

    // ---- 1. Smooth Commas (1-dot Minkowski cull + coherent SDF/mip branch)
    int nCommas = uCounts.y;
    if (nCommas > 0) {
      float commaCov = 0.0;
      for (int i = 0; i < 128; i++) {
        if (i >= nCommas) break;
        vec4 bnd = cBound[i];
        if (dot(Q, bnd.xyz) > bnd.w) continue;
        vec4 cMetaV = cMeta[i];
        vec2 qc = psuApply(cM[i], cMetaV.x, qD);
        float rBox = cMetaV.z;
        if (abs(qc.x) > rBox || abs(qc.y) > rBox) continue;
        float inv2rBox = cMetaV.w;
        vec2 uv = 0.5 + qc * inv2rBox;
        float duv = ((1.0 - dot(qc, qc)) / oneMinusWs2) * inv2rBox / (R * dpr);
        float layer = cMetaV.y;
        float tpp = duv * ${COMMA_TEX_SIZE}.0;
        float cov;
        if (tpp <= 0.75) {
          float sdfR = textureLod(uCommaTex, vec3(uv, layer), 0.0).r;
          float sdPx = (sdfR - 0.5) * 0.22 / max(duv, 1e-6);
          cov = smoothstep(0.65, -0.65, sdPx);
        } else if (tpp >= 2.2) {
          cov = textureGrad(uCommaTex, vec3(uv, layer), vec2(duv, 0.0), vec2(0.0, duv)).g;
        } else {
          float sdfR = textureLod(uCommaTex, vec3(uv, layer), 0.0).r;
          float covMip = textureGrad(uCommaTex, vec3(uv, layer), vec2(duv, 0.0), vec2(0.0, duv)).g;
          float sdPx = (sdfR - 0.5) * 0.22 / max(duv, 1e-6);
          float covSdf = smoothstep(0.65, -0.65, sdPx);
          cov = mix(covSdf, covMip, smoothstep(0.75, 2.2, tpp));
        }
        commaCov = max(commaCov, cov);
      }
      col = mix(col, C_INK, commaCov);
    }

    // ---- 2. Tile Edges & Mirrors (1-dot Minkowski cull)
    bool showEdges = uParams.y > 0.5;
    bool hasMirrors = uHasMirrors > 0.5;
    float edgeFade = showEdges ? smoothstep(1.5, 2.5, sPx) : 0.0;
    float pickType = uPick.x;
    float pickId = uPick.y;
    float pickExtra = uPick.z;
    float dimA = uPick.w;

    if (edgeFade > 0.0 || hasMirrors) {
      float edgeW = bucket3(sPx, 0.9, 0.7, 0.5);
      float edgeA = bucket3(sPx, 0.20, 0.16, 0.12) * edgeFade;
      float mirWBase = bucket3(sPx, 2.1, 1.4, 0.8);

      float minEdgeD = 1e9;
      float minMirNormD = 1e9;
      float minMirDimD = 1e9;
      float minMirPickD = 1e9;

      float maxEdgeW = (pickType > 0.5 && pickType < 1.5) ? 1.8 * mirWBase : 0.5 * mirWBase;
      float maxEdgeSinh = sinh(min(4.0, (max(0.5 * edgeW, maxEdgeW) + 1.5) / pxPerHyp)) * 1.05 + 2e-3;

      for (int i = 0; i < 32; i++) {
        if (i >= nEdges) break;
        vec4 en = eNorm[i];
        float starIdx = en.w - 1.0;
        if (edgeFade <= 0.0 && starIdx < -0.5) continue;
        if (abs(dot(Q, en.xyz)) * eMeta[i].w > maxEdgeSinh) continue;
        float dCss = segDistHyp(qD, eS[i], eMeta[i].z) * pxPerHyp;
        if (edgeFade > 0.0) minEdgeD = min(minEdgeD, dCss);
        if (starIdx >= -0.5) {
          bool isOn = (pickType > 0.5 && pickType < 1.5 && abs(starIdx - pickId) < 0.25);
          bool isNear = (pickType > 3.5 && pickExtra > -0.5 && abs(starIdx - pickExtra) < 0.25);
          if (isOn) minMirPickD = min(minMirPickD, dCss);
          else if (isNear || pickType < 0.5) minMirNormD = min(minMirNormD, dCss);
          else minMirDimD = min(minMirDimD, dCss);
        }
      }
      if (edgeFade > 0.0 && minEdgeD < 0.5 * edgeW + 1.0) {
        col = mix(col, C_DARK, lineCov(minEdgeD, 0.5 * edgeW, dpr) * edgeA);
      }
      float mirCornerFade = 1.0;
      if (uIdealCount > 0 && hasMirrors) {
        float minMirGapPx = 1e9;
        for (int ii = 0; ii < 16; ii++) {
          if (ii >= uIdealCount) break;
          vec4 id1 = uIdeal1[ii];
          if (id1.x < 0.5) continue;
          vec4 id0 = uIdeal0[ii];
          float negDot = max(0.0, Q.z - Q.x * id0.x - Q.y * id0.y);
          float gapPx = 0.5 * id1.y * negDot * pxPerHyp;
          minMirGapPx = min(minMirGapPx, gapPx);
        }
        if (minMirGapPx < 4.5) mirCornerFade = smoothstep(1.2, 4.2, minMirGapPx);
      }
      if (pickType > 0.5 && pickType < 1.5 && minMirPickD < 1.8 * mirWBase + 1.5) {
        col = mix(col, C_RED, lineCov(minMirPickD, 1.8 * mirWBase, dpr) * 0.25 * mirCornerFade);
      }
      if (minMirDimD < 0.5 * mirWBase + 1.0) {
        col = mix(col, C_RED, lineCov(minMirDimD, 0.5 * mirWBase, dpr) * dimA * mirCornerFade);
      }
      if (minMirNormD < 0.5 * mirWBase + 1.0) {
        col = mix(col, C_RED, lineCov(minMirNormD, 0.5 * mirWBase, dpr) * mirCornerFade);
      }
      if (pickType > 0.5 && pickType < 1.5 && minMirPickD < 0.925 * mirWBase + 1.0) {
        col = mix(col, C_RED, lineCov(minMirPickD, 0.925 * mirWBase, dpr) * mirCornerFade);
      }
    }

    // ---- 3. Repeating Segments (1-dot Minkowski cull + rigid intrinsic hyperbolic dashing)
    int nSegs = uCounts.z;
    if (nSegs > 0) {
      float maxSegHalfW = uParams.w;
      float maxSegSinh = sinh(min(4.0, (maxSegHalfW + 1.5) / pxPerHyp)) * 1.05 + 2e-3;
      float scaleM0 = bucket3(sPx, 2.1, 1.4, 0.8) / 2.1;
      float scaleM1 = bucket3(sPx, 1.0, 0.7, 0.4);
      float invRef = 2.0 / R;

      if (pickType > 1.5 && pickType < 3.5) {
        float glowMaxSinh = sinh(min(4.0, (maxSegHalfW * 3.8 + 1.5) / pxPerHyp)) * 1.05 + 2e-3;
        float glowCov = 0.0;
        vec3 glowCol = vec3(0.0);
        float glowAlpha = 0.0;
        for (int i = 0; i < 128; i++) {
          if (i >= nSegs) break;
          vec4 sn = sNorm[i];
          if (abs(dot(Q, sn.xyz)) > glowMaxSinh) continue;
          vec4 sMetaV = sMeta[i];
          float kind = sMetaV.x;
          float grpIdx = sMetaV.y;
          bool isOn = (pickType < 2.5 && kind < 0.5 && abs(grpIdx - pickId) < 0.25) ||
                      (pickType > 2.5 && kind > 1.5);
          if (!isOn) continue;
          vec4 wd = sWd[i];
          float dCss = segDistHyp(qD, sS[i], wd.y) * pxPerHyp;
          float scaleF = sMetaV.z < 0.5 ? scaleM0 : scaleM1;
          float halfGW = kind < 0.5 ? 1.8 * 2.1 * scaleF : 1.6 * wd.x * scaleF;
          if (dCss < halfGW + 1.5) {
            float cov = lineCov(dCss, halfGW, dpr);
            vec3 gCol = kind < 0.5 ? C_RED : sCol[i].rgb;
            float gA = kind < 0.5 ? 0.24 : 0.26;
            if (cov > glowCov) { glowCov = cov; glowCol = gCol; glowAlpha = gA; }
          }
        }
        if (glowCov > 0.0) col = mix(col, glowCol, glowCov * glowAlpha);
      }

      float curGroup = -1.0;
      float grpCov = 0.0;
      vec3 grpCol = vec3(0.0);
      float grpAlpha = 0.0;

      for (int i = 0; i < 128; i++) {
        if (i >= nSegs) break;
        vec4 sn = sNorm[i];
        if (abs(dot(Q, sn.xyz)) > maxSegSinh) continue;

        vec4 wd = sWd[i];
        vec4 sMetaV = sMeta[i];
        float grpId = sn.w;
        float kind = sMetaV.x;
        float grpIdx = sMetaV.y;
        float scaleF = sMetaV.z < 0.5 ? scaleM0 : scaleM1;
        bool isOn = (pickType > 1.5 && pickType < 2.5 && kind < 0.5 && abs(grpIdx - pickId) < 0.25) ||
                    (pickType > 2.5 && pickType < 3.5 && kind > 1.5);
        float halfW = 0.5 * wd.x * (isOn ? (kind < 0.5 ? 1.85 : 1.8) : 1.0) * scaleF;

        float sSym;
        float dCss = segDistAndSymH(qD, sS[i], wd.y, sMetaV.w, sSym) * pxPerHyp;
        if (dCss >= halfW + 1.5) continue;

        if (curGroup > -0.5 && abs(grpId - curGroup) > 0.25) {
          if (grpCov > 0.0) col = mix(col, grpCol, grpCov * grpAlpha);
          grpCov = 0.0;
        }

        vec4 ca = sCol[i];
        float alpha = isOn ? 1.0 : ca.a * (kind < 0.5 ? (pickType > 0.5 ? dimA : 1.0) : (pickType > 0.5 ? 0.38 : 1.0));
        float cov = lineCov(dCss, halfW, dpr);
        if (wd.z > 0.0 && wd.w > 0.0) {
          float dOnH = wd.z * invRef;
          float dOffH = wd.w * invRef;
          float perH = dOnH + dOffH;
          float perPx = perH * pxPerHyp;
          float dBlend = smoothstep(2.2, 4.8, perPx);
          alpha *= mix(0.78, 1.0, dBlend);
          if (dBlend > 0.01) {
            float phH = mod(sSym + 0.5 * dOnH, perH);
            float sdAlongH = phH <= dOnH ? -min(phH, dOnH - phH) : min(phH - dOnH, perH - phH);
            float aa = 0.6 / dpr;
            float dashCov = 1.0 - smoothstep(-aa, aa, sdAlongH * pxPerHyp);
            cov *= mix(1.0, dashCov, dBlend);
          }
        }
        if (cov > grpCov) {
          grpCov = cov;
          grpCol = ca.rgb;
          grpAlpha = alpha;
        }
        curGroup = grpId;
      }
      if (curGroup > -0.5 && grpCov > 0.0) {
        col = mix(col, grpCol, grpCov * grpAlpha);
      }
    }

    // ---- 4. Marked Vertices (1-dot Minkowski cull + exact intrinsic conformal frame)
    int nMarks = uCounts.w;
    bool dimMarks = uParams.z > 0.5;
    if (nMarks > 0) {
      float msTop = mBound[0].w;
      float rHypMax = 1.25 * 0.125 * msTop;

      if (pickType > 3.5 && 1.85 * 0.125 * msTop * pxPerHyp >= 0.65) {
        float haloMaxCosh = cosh(min(5.0, (1.85 * 0.125 * msTop + 3.0 / pxPerHyp) * 1.12 + 0.01));
        float haloFillCov = 0.0;
        float haloRingCov = 0.0;
        vec3 haloCol = C_BLUE;
        for (int i = 0; i < 128; i++) {
          if (i >= nMarks) break;
          vec4 mb = mBound[i];
          if (dot(Q, mb.xyz) > haloMaxCosh) continue;
          vec4 mMetaV = mMeta[i];
          if (abs(mMetaV.z - pickId) > 0.25) continue;
          float rHyp = 0.125 * mb.w;
          vec2 qm = psuApply(mFrame[i], 0.0, qD);
          float pxPerLocal = R * oneMinusWs2 / max(1e-6, 1.0 - dot(qm, qm));
          float rPx = tanh(0.5 * rHyp) * pxPerLocal;
          if (rPx < 0.7) continue;
          float hrDisc = tanh(0.5 * 1.85 * rHyp);
          float dPx = (length(qm) - hrDisc) * pxPerLocal;
          if (dPx > 2.5) continue;
          float vis = smoothstep(0.7, 2.6, rPx);
          haloCol = mMetaV.y > 0.5 ? C_BLUE : C_RED;
          float fCov = clamp((0.5 / dpr - dPx) * dpr, 0.0, 1.0) * vis;
          float rCov = lineCov(abs(dPx), 0.8, dpr) * vis;
          haloFillCov = max(haloFillCov, fCov);
          haloRingCov = max(haloRingCov, rCov);
        }
        if (haloFillCov > 0.0) col = mix(col, haloCol, haloFillCov * 0.22);
        if (haloRingCov > 0.0) col = mix(col, haloCol, haloRingCov * 0.78);
      }

      if (rHypMax * pxPerHyp >= 0.35) {
        float markMaxCosh = cosh(min(5.0, (rHypMax + 3.0 / pxPerHyp) * 1.12 + 0.01));
        for (int i = 0; i < 128; i++) {
          if (i >= nMarks) break;
          vec4 mb = mBound[i];
          if (dot(Q, mb.xyz) > markMaxCosh) continue;
          vec4 mMetaV = mMeta[i];
          int order = int(mMetaV.x + 0.5);
          bool isCone = mMetaV.y > 0.5;
          bool picked = (pickType > 3.5 && abs(mMetaV.z - pickId) < 0.25);
          bool on = picked || (pickType < 0.5 && mMetaV.w > 0.5);
          float rHyp = (picked ? 0.125 : (on ? 0.115 : 0.080)) * mb.w;
          vec2 qm = psuApply(mFrame[i], 0.0, qD);
          float qm2 = dot(qm, qm);
          float rhoD = tanh(0.5 * rHyp);
          float mult = (order == 2 || order == 3) ? 1.25 : 1.08;
          float pxPerLocal = R * oneMinusWs2 / max(1e-6, 1.0 - qm2);
          float rPx = rhoD * pxPerLocal;
          if (rPx < 0.40) continue;
          float sdDisc = order == 2
            ? vesicaSDF(qm, rhoD)
            : regularPolySDF(qm, order, rhoD * mult);
          float sdPx = sdDisc * pxPerLocal;

          bool hasAnySel = (pickType > 0.5) || (uPick.w < 0.99);
          bool full = on || !hasAnySel || (pickType < 0.5 && !dimMarks);
          float fillVis = smoothstep(0.40, 2.8, rPx);
          float strokeVis = smoothstep(1.2, 3.0, rPx);
          float fAlpha = (full ? 1.0 : dimA) * fillVis;
          float baseSw = picked ? 2.0 : (on ? 1.6 : 1.0);
          float sWidth = min(baseSw, max(0.25, 0.24 * rPx));
          float sAlpha = (full ? 0.95 : 0.5) * strokeVis;
          float hp = 0.5 / dpr;
          float fillCov = clamp((hp - sdPx) * dpr, 0.0, 1.0);
          float strokeCov = lineCov(abs(sdPx), 0.5 * sWidth, dpr);
          vec3 mCol = isCone ? C_BLUE : C_RED;
          col = mix(col, mCol, fillCov * fAlpha);
          if (sAlpha > 0.005) col = mix(col, vec3(1.0), strokeCov * sAlpha);
        }
      }
    }

    if (rs > uFoldCtrl.z) {
      col = mix(col, uRimColor, smoothstep(uFoldCtrl.z, uFoldCtrl.y, rs));
    }
  }

  // ---- 5. Crisp disc clip & 1.2 px rim border
  float hp = 0.5 / dpr;
  float discAlpha = clamp((hp - rimDist) * dpr, 0.0, 1.0);
  float rimStroke = lineCov(abs(rimDist), 0.6, dpr) * 0.55;
  float outA = rimStroke + discAlpha * (1.0 - rimStroke);
  vec3 outRgb = C_DARK * rimStroke + col * (discAlpha * (1.0 - rimStroke));
  fragColor = vec4(outRgb, outA);
}`;

const toDisc = (p) => [p[0] / (1 + p[2]), p[1] / (1 + p[2])];
const discToH = (w) => {
  const r2 = w[0] * w[0] + w[1] * w[1];
  const inv = 1 / Math.max(1e-12, 1 - r2);
  return [2 * w[0] * inv, 2 * w[1] * inv, (1 + r2) * inv];
};
const discToKlein = (w) => {
  const s = 2 / (1 + w[0] * w[0] + w[1] * w[1]);
  return [w[0] * s, w[1] * s];
};

/** How large a tile's lines (hScale) and its marks (markScale) are drawn, for a tile of the given area: both paths. */
export const hScaleOf = (area) => Math.min(0.75, Math.max(0.45, 0.30 * Math.sqrt(area)));
export const markScaleOf = (area) => Math.min(0.75, Math.max(0.20, 0.30 * Math.sqrt(area)));

function pushDirDisc(g, p0, dir0) {
  const u = p0[0], v = g[4] ? -p0[1] : p0[1];
  const dr = g[2] * u + g[3] * v + g[0];
  const di = g[2] * v - g[3] * u - g[1];
  const sx = dir0[0], sy = g[4] ? -dir0[1] : dir0[1];
  const d2r = dr * dr - di * di, d2i = 2 * dr * di;
  const wx = sx * d2r + sy * d2i, wy = sy * d2r - sx * d2i;
  const l = Math.hypot(wx, wy) || 1;
  return [wx / l, wy / l];
}

/** Local PSU(1,1) frame sending disc point pg to 0 and tangent direction ug to (+1, 0). */
export function markLocalFrame(pg, ug) {
  const px = pg[0], py = pg[1];
  const l = Math.hypot(ug[0], ug[1]) || 1;
  const th = -0.5 * Math.atan2(ug[1] / l, ug[0] / l);
  const ca = Math.cos(th), sa = Math.sin(th);
  const g = 1 / Math.sqrt(Math.max(1e-12, 1 - (px * px + py * py)));
  return [
    g * ca,
    g * sa,
    -g * (ca * px - sa * py),
    -g * (sa * px + ca * py),
    false,
  ];
}

/**
 * The edges of the tile D as lines of the Klein disc, kept on D: each its inward unit normal (Nx, Ny, Nz) and a 4th
 * component for the GL path's distances. The 2D path (pattern-ext.js, locateTilePSU) reads the first three.
 */
export function buildKleinNorms(D) {
  if (D._minkNorms) return D._minkNorms;
  const norms = [];
  for (let i = 0; i < D.n; i++) {
    const a = D.verts[i], b = D.verts[(i + 1) % D.n];
    // Store Euclidean-unit inward normal (Nx, Ny, Pz) for zero-sqrt folding + eucToMink factor for exact sinh distance
    const N = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const el = Math.hypot(N[0], N[1], N[2]) || 1;
    const ml = Math.sqrt(Math.max(1e-18, N[0] * N[0] + N[1] * N[1] - N[2] * N[2]));
    const u = [N[0] / el, N[1] / el, N[2] / el, el / ml];
    if (u[0] * D.at[0] + u[1] * D.at[1] + u[2] * D.at[2] < 0) {
      u[0] = -u[0]; u[1] = -u[1]; u[2] = -u[2];
    }
    norms.push(u);
  }
  D._minkNorms = norms;
  return norms;
}

function segMinkNorm(aH, bH) {
  const N = [aH[1] * bH[2] - aH[2] * bH[1], aH[2] * bH[0] - aH[0] * bH[2], aH[0] * bH[1] - aH[1] * bH[0]];
  const ml = Math.sqrt(Math.max(1e-18, N[0] * N[0] + N[1] * N[1] - N[2] * N[2]));
  return [N[0] / ml, N[1] / ml, N[2] / ml];
}

function edgeFrameAndLen(G, a, b) {
  const aInf = G.kind === 'H' && isIdealPt(a);
  const bInf = G.kind === 'H' && isIdealPt(b);
  if (!aInf && !bInf) return { S: psuInv(so21ToPSU(G.frame(a, b), false)), lenH: G.dist(a, b) };
  if (!aInf && bInf) return { S: psuInv(psuFrameAny(a, b)), lenH: 1e6 };
  if (aInf && !bInf) return { S: psuInv(psuFrameAny(b, a)), lenH: 1e6 };
  return { S: psuInv(psuFrameAny(a, b)), lenH: -1.0 };
}

function segDistHypCPU(wD, S, lenH) {
  const u = psuApplyDisc(S, wD);
  const r2 = u[0] * u[0] + u[1] * u[1];
  if (lenH < 0) return Math.asinh((2 * Math.abs(u[1])) / Math.max(1e-12, 1 - r2));
  const uxK = (2 * u[0]) / (1 + r2);
  if (uxK <= 0) return 2 * Math.atanh(Math.min(1 - 1e-12, Math.hypot(u[0], u[1])));
  if (lenH < 1e5) {
    const tb = Math.tanh(0.5 * lenH);
    if ((1 + tb * tb) * u[0] >= tb * (1 + r2)) return discDist(u, [tb, 0]);
  }
  return Math.asinh((2 * Math.abs(u[1])) / Math.max(1e-12, 1 - r2));
}

function pointDistToD(wD, D, norms, S_edges, edgeLens) {
  const k = discToKlein(wD);
  let inside = true;
  for (let i = 0; i < D.n; i++) {
    const N = norms[i];
    if (N[0] * k[0] + N[1] * k[1] + N[2] < -1e-9) { inside = false; break; }
  }
  if (inside) return 0;
  let best = Infinity;
  for (let i = 0; i < D.n; i++) {
    const d = segDistHypCPU(wD, S_edges[i], edgeLens[i]);
    if (d < best) best = d;
  }
  return best;
}

function kleinSegsCross(a0, b0, a1, b1) {
  const cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = cross(a1, b1, a0), d2 = cross(a1, b1, b0);
  const d3 = cross(a0, b0, a1), d4 = cross(a0, b0, b1);
  return ((d1 > 1e-10 && d2 < -1e-10) || (d1 < -1e-10 && d2 > 1e-10)) &&
         ((d3 > 1e-10 && d4 < -1e-10) || (d3 < -1e-10 && d4 > 1e-10));
}

function segDistToD(aD, bD, S_ab, len_ab, D, norms, S_edges, edgeLens, vDiscs, vKleins) {
  if (pointDistToD(aD, D, norms, S_edges, edgeLens) === 0) return 0;
  if (pointDistToD(bD, D, norms, S_edges, edgeLens) === 0) return 0;
  const aK = discToKlein(aD), bK = discToKlein(bD);
  for (let i = 0; i < D.n; i++) {
    if (kleinSegsCross(aK, bK, vKleins[i], vKleins[(i + 1) % D.n])) return 0;
  }
  let best = Infinity;
  for (let i = 0; i < D.n; i++) {
    best = Math.min(best, segDistHypCPU(aD, S_edges[i], edgeLens[i]), segDistHypCPU(bD, S_edges[i], edgeLens[i]));
    if (!(D.ideal && D.ideal[i])) best = Math.min(best, segDistHypCPU(vDiscs[i], S_ab, len_ab));
  }
  return best;
}

/** Enumerate face-adjacent covering tiles intersecting a convex feature neighborhood via BFS. */
export function bfsFeatureTiles(seeds, maps2, atD, acceptAndExpand, maxVisited = 1024) {
  const queue = [];
  const visited = [];
  let truncated = false;
  const enqueue = (h) => {
    if (!h) return;
    const flip = h[4] ? 1 : 0;
    const w = psuApplyDisc(h, atD);
    for (let i = 0; i < visited.length; i++) {
      if (visited[i].flip === flip && discDist(visited[i].w, w) < 1e-4) return;
    }
    if (visited.length >= maxVisited) { truncated = true; return; }
    visited.push({ flip, w });
    queue.push(h);
  };
  for (const s of seeds) enqueue(s);
  let qi = 0;
  while (qi < queue.length) {
    const h = queue[qi++];
    const g = psuInv(h);
    if (!acceptAndExpand(g, h)) continue;
    for (let e = 0; e < maps2.length; e++) enqueue(psuMul(h, maps2[e]));
  }
  return { visited: visited.length, truncated };
}

/** Collect exact tiles intersecting each comma, segment, and vertex mark near fundamental domain D. */
export function collectFeatureTiles(D, A, {
  commaSamples = [], repSegs = [], marked = [], area = 1, locateTile,
  norms: normsIn, S_edges: sEdgesIn, edgeLens: edgeLensIn, vDiscs: vDiscsIn, vKleins: vKleinsIn,
} = {}) {
  const G = D.G;
  const n = D.n;
  const maps2 = A.maps2 || A.maps.map((M, i) => so21ToPSU(M, !!(D.edges[i].mirror || D.edges[i].rev)));
  const atD = toDisc(D.at);
  const norms = normsIn || buildKleinNorms(D);
  const vDiscs = vDiscsIn || D.verts.map(toDiscAny);
  const vKleins = vKleinsIn || vDiscs.map(discToKlein);
  let S_edges = sEdgesIn;
  let edgeLens = edgeLensIn;
  if (!S_edges || !edgeLens) {
    S_edges = [];
    edgeLens = [];
    for (let i = 0; i < n; i++) {
      const { S, lenH } = edgeFrameAndLen(G, D.verts[i], D.verts[(i + 1) % n]);
      S_edges.push(S);
      edgeLens.push(lenH);
    }
  }

  let truncated = false;
  const gI = psuI();

  const commaTiles = commaSamples.map((cs) => {
    const out = [];
    if (!cs || !cs.pts || cs.pts.length < 3) return out;
    const rLim = cs.rad + 0.08;
    const res = locateTile(D, A, cs.atD);
    const seeds = [res && res.g ? res.g : gI];
    if (!res || !res.inside) {
      seeds.push(gI);
      const r0 = locateTile(D, A, toDisc(cs.pts[0]));
      if (r0 && r0.g) seeds.push(r0.g);
    }
    const bfs = bfsFeatureTiles(seeds, maps2, atD, (g, h) => {
      const centerG = psuApplyDisc(g, cs.atD);
      if (pointDistToD(centerG, D, norms, S_edges, edgeLens) > rLim) return false;
      out.push({ g, h, centerG });
      return true;
    });
    if (bfs.truncated) truncated = true;
    return out;
  });

  const segTiles = repSegs.map((seg) => {
    const out = [];
    const a0 = toDisc(seg.a), b0 = toDisc(seg.b);
    const lenH = G.dist(seg.a, seg.b);
    if (lenH < 1e-7) return out;
    const segMargin = (seg.kind === 0 || seg.kind === 2) ? 0.14 : 0.09;
    const tb = Math.tanh(0.5 * lenH);
    const rA = locateTile(D, A, a0);
    const rM = locateTile(D, A, toDisc(G.mix(seg.a, seg.b, 0.5)));
    const rB = locateTile(D, A, b0);
    const seeds = [rA && rA.g, rM && rM.g, rB && rB.g].filter(Boolean);
    if (!seeds.length || !rA?.inside || !rM?.inside || !rB?.inside) seeds.push(gI);
    const sSeen = [];
    const bfs = bfsFeatureTiles(seeds, maps2, atD, (g) => {
      const M = psuToSO21(g);
      const gaH = apply(M, seg.a), gbH = apply(M, seg.b);
      const ga = psuApplyDisc(g, a0), gb = psuApplyDisc(g, b0);
      const S_ab = psuInv(so21ToPSU(G.frame(gaH, gbH), false));
      if (segDistToD(ga, gb, S_ab, lenH, D, norms, S_edges, edgeLens, vDiscs, vKleins) > segMargin) return false;
      let dup = false;
      for (const p of sSeen) {
        if ((discDist(p.a, ga) < 1e-3 && discDist(p.b, gb) < 1e-3) ||
            (discDist(p.a, gb) < 1e-3 && discDist(p.b, ga) < 1e-3)) { dup = true; break; }
      }
      if (!dup) {
        sSeen.push({ a: ga, b: gb });
        out.push({ g, gaH, gbH, S_ab, lenH, tb });
      }
      return true;
    });
    if (bfs.truncated) truncated = true;
    return out;
  });

  const hScale = hScaleOf(area);
  const markMargin = Math.max(0.45, 0.72 * hScale);
  const markTiles = marked.map((mk) => {
    const out = [];
    const p0 = toDisc(D.verts[mk.v]);
    const mSeen = [];
    const bfs = bfsFeatureTiles([gI], maps2, atD, (g) => {
      const pg = psuApplyDisc(g, p0);
      if (pointDistToD(pg, D, norms, S_edges, edgeLens) > markMargin) return false;
      let dup = false;
      for (const prev of mSeen) { if (discDist(prev, pg) < 1e-3) { dup = true; break; } }
      if (!dup) {
        mSeen.push(pg);
        out.push({ g, pg, p0 });
      }
      return true;
    });
    if (bfs.truncated) truncated = true;
    return out;
  });

  return { commaTiles, segTiles, markTiles, truncated };
}

function sampleSmoothCommaDisc(pts0, L_si, smoothClosedPath) {
  const n = pts0.length;
  const rawX = new Float64Array(n), rawY = new Float64Array(n);
  let rc = 0;
  for (let i = 0; i < n; i++) {
    const q = psuApplyDisc(L_si, toDisc(pts0[i]));
    if (!rc || Math.hypot(q[0] - rawX[rc - 1], q[1] - rawY[rc - 1]) > 1e-5) {
      rawX[rc] = q[0]; rawY[rc] = q[1]; rc++;
    }
  }
  while (rc > 1 && Math.hypot(rawX[0] - rawX[rc - 1], rawY[0] - rawY[rc - 1]) <= 1e-5) rc--;
  if (rc < 3) return null;

  for (const sub of [4, 3, 2, 1]) {
    const vx = [], vy = [];
    let cx = 0, cy = 0;
    const rec = {
      moveTo(x, y) { cx = x; cy = y; vx.push(x); vy.push(y); },
      lineTo(x, y) {
        if (Math.hypot(x - cx, y - cy) > 1e-5) { vx.push(x); vy.push(y); cx = x; cy = y; }
      },
      bezierCurveTo(c1x, c1y, c2x, c2y, x, y) {
        const x0 = cx, y0 = cy;
        for (let k = 1; k <= sub; k++) {
          const t = k / sub, u = 1 - t;
          const px = u * u * u * x0 + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * x;
          const py = u * u * u * y0 + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * y;
          if (!vx.length || Math.hypot(px - vx[vx.length - 1], py - vy[vy.length - 1]) > 1e-5) {
            vx.push(px); vy.push(py);
          }
        }
        cx = x; cy = y;
      },
      closePath() {},
    };
    smoothClosedPath(rec, rawX, rawY, rc);
    while (vx.length > 1 && Math.hypot(vx[0] - vx[vx.length - 1], vy[0] - vy[vy.length - 1]) <= 1e-5) {
      vx.pop(); vy.pop();
    }
    if (vx.length <= MAX_POLY_VERTS || sub === 1) {
      const count = Math.min(MAX_POLY_VERTS, vx.length);
      if (count < 3) return null;
      const verts = new Float32Array(count * 2);
      let rMax = 0, area2 = 0;
      for (let i = 0; i < count; i++) {
        const x = vx[i], y = vy[i], j = (i + 1) % count;
        verts[2 * i] = x; verts[2 * i + 1] = y;
        rMax = Math.max(rMax, Math.abs(x), Math.abs(y));
        area2 += x * vy[j] - vx[j] * y;
      }
      const rBox = Math.max(0.05, rMax * 1.25);
      const hypArea = 2 * Math.abs(area2);
      const hashParts = [count, Math.round(rBox * 1e4)];
      for (let i = 0; i < count; i++) hashParts.push(Math.round(verts[2 * i] * 1e4), Math.round(verts[2 * i + 1] * 1e4));
      return { verts, count, rBox, hypArea, sig: hashParts.join(',') };
    }
  }
  return null;
}

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) || 'compile error';
    gl.deleteShader(sh);
    throw new Error(log);
  }
  return sh;
}

function createProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) || 'link error';
    gl.deleteProgram(prog);
    throw new Error(log);
  }
  return prog;
}

/**
 * Create a WebGL2 Poincaré disc renderer paired behind `canvas2d`.
 * Returns `null` cleanly in Node/headless or non-WebGL2 environments so the caller keeps Canvas2D active.
 */
export function createHyperbolicGL(canvas2d) {
  if (typeof document === 'undefined' || !canvas2d || !canvas2d.parentElement) return null;
  const wrap = canvas2d.parentElement;
  const glCanvas = document.createElement('canvas');
  glCanvas.className = 'pat-gl';
  glCanvas.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:0;visibility:hidden;';
  wrap.insertBefore(glCanvas, canvas2d);
  canvas2d.style.position = 'relative';
  canvas2d.style.zIndex = '1';
  canvas2d.style.background = 'transparent';

  let gl = null;
  try {
    gl = glCanvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
    });
    if (!gl) lastGlInitError = 'WebGL2 context unavailable';
  } catch (e) {
    lastGlInitError = (e && e.message) ? String(e.message) : 'WebGL2 init exception';
    gl = null;
  }
  if (!gl) { glCanvas.remove(); return null; }

  let lost = false;

  glCanvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
  glCanvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    initResources();
  });

  let bakeProg = null, mainProg = null, emptyVao = null;
  let polyTex = null, commaTex = null, bakeFbo = null;
  let foldUbo = null, commaUbo = null, segUbo = null, markUbo = null;
  let interactFbo = null, interactTex = null, interactW = 0, interactH = 0;
  let flowBlur = null;
  let commaLayers = 0, cachedSigs = [];
  let bakeLocs = null, mainLocs = null;

  const foldData = new Float32Array(FOLD_UBO_FLOATS);
  const commaData = new Float32Array(COMMA_UBO_FLOATS);
  const segData = new Float32Array(SEG_UBO_FLOATS);
  const markData = new Float32Array(MARK_UBO_FLOATS);
  const polyData = new Float32Array(MAX_POLY_VERTS * 2);
  const ideal0Data = new Float32Array(MAX_IDEALS * 4);
  const ideal1Data = new Float32Array(MAX_IDEALS * 4);

  let modelInfo = null;
  let lastBox = { left: 0, top: 0, w: 0, h: 0 };
  let lastRenderScale = 1;
  let lastTargetW = 0;
  let lastTargetH = 0;
  let lastScaleMode = 'native';
  let lastBlurActive = false;
  let lastBlurTaps = 0;

  function makeUbo(floatLen) {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, buf);
    gl.bufferData(gl.UNIFORM_BUFFER, floatLen * 4, gl.DYNAMIC_DRAW);
    return buf;
  }

  function initResources() {
    bakeProg = createProgram(gl, FULLSCREEN_VS, SDF_BAKE_FS);
    mainProg = createProgram(gl, DISC_VS, MAIN_FS);
    emptyVao = gl.createVertexArray();

    bakeLocs = {
      uPolyTex: gl.getUniformLocation(bakeProg, 'uPolyTex'),
      uVertCount: gl.getUniformLocation(bakeProg, 'uVertCount'),
      uRBox: gl.getUniformLocation(bakeProg, 'uRBox'),
    };
    mainLocs = {
      uDiscClip: gl.getUniformLocation(mainProg, 'uDiscClip'),
      uGeom: gl.getUniformLocation(mainProg, 'uGeom'),
      uInvPxScale: gl.getUniformLocation(mainProg, 'uInvPxScale'),
      uViewportH: gl.getUniformLocation(mainProg, 'uViewportH'),
      uInvView: gl.getUniformLocation(mainProg, 'uInvView'),
      uInvViewFlip: gl.getUniformLocation(mainProg, 'uInvViewFlip'),
      uAtD: gl.getUniformLocation(mainProg, 'uAtD'),
      uParams: gl.getUniformLocation(mainProg, 'uParams'),
      uCounts: gl.getUniformLocation(mainProg, 'uCounts'),
      uPick: gl.getUniformLocation(mainProg, 'uPick'),
      uRimColor: gl.getUniformLocation(mainProg, 'uRimColor'),
      uFoldCtrl: gl.getUniformLocation(mainProg, 'uFoldCtrl'),
      uHasMirrors: gl.getUniformLocation(mainProg, 'uHasMirrors'),
      uIdealCount: gl.getUniformLocation(mainProg, 'uIdealCount'),
      uIdeal0: gl.getUniformLocation(mainProg, 'uIdeal0[0]'),
      uIdeal1: gl.getUniformLocation(mainProg, 'uIdeal1[0]'),
      uCommaTex: gl.getUniformLocation(mainProg, 'uCommaTex'),
    };

    foldUbo = makeUbo(FOLD_UBO_FLOATS);
    commaUbo = makeUbo(COMMA_UBO_FLOATS);
    segUbo = makeUbo(SEG_UBO_FLOATS);
    markUbo = makeUbo(MARK_UBO_FLOATS);
    const bindBlock = (name, slot, buf) => {
      const idx = gl.getUniformBlockIndex(mainProg, name);
      if (idx !== 0xffffffff && idx >= 0) {
        gl.uniformBlockBinding(mainProg, idx, slot);
        gl.bindBufferBase(gl.UNIFORM_BUFFER, slot, buf);
      }
    };
    bindBlock('FoldBlock', 0, foldUbo);
    bindBlock('CommaBlock', 1, commaUbo);
    bindBlock('SegBlock', 2, segUbo);
    bindBlock('MarkBlock', 3, markUbo);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);

    polyTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, polyTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, MAX_POLY_VERTS, 1, 0, gl.RG, gl.FLOAT, null);

    bakeFbo = gl.createFramebuffer();
    interactFbo = gl.createFramebuffer();
    interactTex = null;
    interactW = 0;
    interactH = 0;
    commaLayers = 0;
    commaTex = null;
    cachedSigs = [];
    flowBlur = createFlowBlurPass(gl);
  }

  try {
    initResources();
    lastGlInitError = '';
  } catch (err) {
    lastGlInitError = (err && err.message) ? String(err.message) : 'WebGL2 shader init error';
    glCanvas.remove();
    return null;
  }

  function ensureCommaArray(layers) {
    const need = Math.max(1, layers);
    if (commaTex && commaLayers >= need) return;
    if (commaTex) gl.deleteTexture(commaTex);
    commaLayers = Math.max(need, 8);
    commaTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, commaTex);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 9, gl.RGBA8, COMMA_TEX_SIZE, COMMA_TEX_SIZE, commaLayers);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    cachedSigs = [];
  }

  function ensureInteractTarget(w, h) {
    if (interactTex && interactW === w && interactH === h) return;
    if (interactTex) gl.deleteTexture(interactTex);
    interactW = w;
    interactH = h;
    interactTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, interactTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, interactFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, interactTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function bakeCommas(shapes) {
    ensureCommaArray(shapes.length);
    let anyBaked = false;
    gl.useProgram(bakeProg);
    gl.bindVertexArray(emptyVao);
    gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, polyTex);
    gl.uniform1i(bakeLocs.uPolyTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, bakeFbo);
    gl.viewport(0, 0, COMMA_TEX_SIZE, COMMA_TEX_SIZE);

    for (let si = 0; si < shapes.length; si++) {
      const sh = shapes[si];
      if (!sh || cachedSigs[si] === sh.sig) continue;
      anyBaked = true;
      polyData.fill(0);
      polyData.set(sh.verts);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MAX_POLY_VERTS, 1, gl.RG, gl.FLOAT, polyData);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, commaTex, 0, si);
      gl.uniform1i(bakeLocs.uVertCount, sh.count);
      gl.uniform1f(bakeLocs.uRBox, sh.rBox);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      cachedSigs[si] = sh.sig;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (anyBaked) {
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, commaTex);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    }
  }

  function putVec4(arr, blockBase, index, x, y, z, w) {
    const off = (blockBase + index) * 4;
    arr[off] = x; arr[off + 1] = y; arr[off + 2] = z; arr[off + 3] = w;
  }

  return {
    isReady: () => !lost && !!mainProg,

    lastScale: () => lastRenderScale,

    renderInfo: () => ({
      scale: lastRenderScale,
      targetW: lastTargetW,
      targetH: lastTargetH,
      canvasW: glCanvas.width,
      canvasH: glCanvas.height,
      mode: lastScaleMode,
      blurActive: lastBlurActive,
      blurTaps: lastBlurTaps,
    }),

    setVisible(vis) {
      const want = vis ? '' : 'hidden';
      if (glCanvas.style.visibility !== want) glCanvas.style.visibility = want;
    },

    prepare2DBox(W, H, dpr = 1) {
      if (!W || !H) return;
      if (lastBox.left !== 0 || lastBox.top !== 0 || lastBox.w !== W || lastBox.h !== H) {
        glCanvas.style.left = '0px';
        glCanvas.style.top = '0px';
        glCanvas.style.width = `${W}px`;
        glCanvas.style.height = `${H}px`;
        lastBox = { left: 0, top: 0, w: W, h: H };
      }
      const wPx = Math.max(1, Math.round(W * dpr));
      const hPx = Math.max(1, Math.round(H * dpr));
      if (glCanvas.width !== wPx || glCanvas.height !== hPx) {
        glCanvas.width = wPx;
        glCanvas.height = hPx;
      }
    },

    prepare2DTargets(w, h) {
      if (gl && !lost && flowBlur && flowBlur.prepareTargets) flowBlur.prepareTargets(w, h);
    },

    resize() {
      // Sizing is driven directly from disc layout inside render() to avoid blank/oversized allocations.
    },

    setModel(model, opts) {
      if (!gl || lost || !model || !model.D || model.D.n <= 0 || model.D.n > MAX_EDGES) return false;
      const { D, A } = model;
      const { des, desAt, desRad, area, smoothClosedPath, locateTile } = opts;
      const G = D.G;
      const n = D.n;
      const norms = buildKleinNorms(D);
      const maps2 = A.maps2 || A.maps.map((M, i) => so21ToPSU(M, !!(D.edges[i].mirror || D.edges[i].rev)));
      const invMaps2 = maps2.map((m) => psuInv(m));
      const vDiscs = D.verts.map(toDiscAny);
      const vKleins = vDiscs.map(discToKlein);

      const starOf = new Array(n).fill(-1);
      A.stars.forEach((s, k) => s.edges.forEach((e) => { starOf[e] = k; }));
      const S_edges = [], edgeLens = [];
      for (let i = 0; i < n; i++) {
        const { S, lenH } = edgeFrameAndLen(G, D.verts[i], D.verts[(i + 1) % n]);
        S_edges.push(S);
        edgeLens.push(lenH);
      }

      const localFrames = [];
      const bakedInfos = [];
      const commaSamples = [];
      let totalCommaArea = 0;
      for (let si = 0; si < des.length; si++) {
        const pts = des[si] && des[si].pts;
        if (!pts || pts.length < 3) {
          localFrames.push(null);
          bakedInfos.push(null);
          commaSamples.push({ atH: desAt[si] || D.at, atD: toDisc(desAt[si] || D.at), rad: 0, pts: [] });
          continue;
        }
        const atH = desAt[si] || D.at;
        let farPt = pts[0], farD = -1;
        for (const p of pts) {
          const d = G.dist(atH, p);
          if (d > farD) { farD = d; farPt = p; }
        }
        const L_si = farD > 1e-6
          ? psuInv(so21ToPSU(G.frame(atH, farPt), false))
          : psuInv(so21ToPSU(G.translate(G.origin, atH), false));
        const info = sampleSmoothCommaDisc(pts, L_si, smoothClosedPath);
        if (info) totalCommaArea += info.hypArea;
        localFrames.push(L_si);
        bakedInfos.push(info);
        commaSamples.push({ atH, atD: toDisc(atH), rad: desRad[si] || 0, pts });
      }

      // (model.bare: nothing of the group is marked: no glide's axis here, no mark and no mirror's line below)
      const bare = !!model.bare;
      const repSegs = [];
      if (!bare) A.glides.forEach((g, k) => {
        if (g.seg) repSegs.push({
          a: g.seg[0], b: g.seg[1], color: RED, alpha: 1, width: 2.1, dash: [2.1 * 3.2, 2.1 * 3],
          kind: 0, grpIdx: k, scaleMode: 0, groupId: k,
        });
      });
      (model.lines || []).forEach((ln, k) => {
        if (ln.once) return;
        repSegs.push({
          a: ln.a, b: ln.b,
          color: ln.color || DARK,
          alpha: ln.alpha === undefined ? 1 : ln.alpha,
          width: ln.width || 2,
          dash: ln.dash || null,
          kind: ln.role === 'o' ? 2 : 1,
          grpIdx: k,
          scaleMode: 1,
          groupId: A.glides.length + k,
        });
      });

      const alsoSet = model.marks ? new Set(model.marks) : null;
      const marked = bare ? [] : A.classes.filter((c) => c.n > 1 && Number.isFinite(c.n)).map((c) => {
        const ref = model.markRefs && model.markRefs[c.id];
        const v = ref ? ref.v : c.verts[0];
        let toward = null;
        if (!ref && c.kind === 'corner') {
          const en = c.ends[0];
          toward = en.side === 'start' ? (en.e + 1) % n : en.e;
        }
        return { c, v, toward, dir: ref ? ref.dir : null };
      });

      const { commaTiles, segTiles, markTiles, truncated } = collectFeatureTiles(D, A, {
        commaSamples, repSegs, marked, area, locateTile, norms, S_edges, edgeLens, vDiscs, vKleins,
      });
      if (truncated) return false;

      const commaInst = [];
      for (let si = 0; si < des.length; si++) {
        const info = bakedInfos[si], L_si = localFrames[si];
        if (!info || !L_si) continue;
        const rCorner = Math.SQRT2 * info.rBox;
        const coshBound = rCorner < 0.995
          ? ((1 + rCorner * rCorner) / (1 - rCorner * rCorner)) * 1.005 + 1e-3
          : 1e9;
        for (const hit of commaTiles[si]) {
          if (commaInst.length >= MAX_ITEMS) return false;
          const M_c = psuMul(L_si, hit.h);
          const cH = discToH(hit.centerG);
          commaInst.push({ M: M_c, flip: M_c[4] ? 1 : 0, layer: si, rBox: info.rBox, cH, coshBound });
        }
      }

      const segInst = [];
      let maxSegHalfW = 2.0;
      for (let ri = 0; ri < repSegs.length; ri++) {
        const seg = repSegs[ri];
        for (const hit of segTiles[ri]) {
          if (segInst.length >= MAX_ITEMS) return false;
          const sN = segMinkNorm(hit.gaH, hit.gbH);
          const peakHalfW = 0.5 * seg.width * (seg.kind === 1 ? 1.0 : 1.85);
          if (peakHalfW > maxSegHalfW) maxSegHalfW = peakHalfW;
          segInst.push({
            N: sN, S: hit.S_ab, lenH: hit.lenH, tb: hit.tb,
            color: seg.color, alpha: seg.alpha, width: seg.width,
            dashOn: seg.dash ? seg.dash[0] : 0, dashOff: seg.dash ? seg.dash[1] : 0,
            kind: seg.kind, grpIdx: seg.grpIdx, scaleMode: seg.scaleMode, groupId: seg.groupId,
          });
        }
      }

      const markInst = [];
      const hScale = hScaleOf(area);
      const markScale = markScaleOf(area);
      for (let mi = 0; mi < marked.length; mi++) {
        const mk = marked[mi];
        const pH = D.verts[mk.v], p0 = toDisc(pH);
        let dir0;
        if (mk.dir) {
          const u = mk.dir;
          const dx = u[0] * (1 + pH[2]) - pH[0] * u[2];
          const dy = u[1] * (1 + pH[2]) - pH[1] * u[2];
          const l = Math.hypot(dx, dy) || 1;
          dir0 = [dx / l, dy / l];
        } else {
          const tgt = mk.toward === null ? D.at : D.verts[mk.toward];
          let q;
          if (isIdealPt(tgt)) {
            q = pointTowardIdeal(pH, tgt, 0.06);
          } else {
            const d = G.dist(pH, tgt);
            const u = d > 1e-6 ? 0.06 : 0;
            q = G.norm([pH[0] + (tgt[0] - pH[0]) * u, pH[1] + (tgt[1] - pH[1]) * u, pH[2] + (tgt[2] - pH[2]) * u]);
          }
          const qD = toDisc(q);
          const dx = qD[0] - p0[0], dy = qD[1] - p0[1], l = Math.hypot(dx, dy) || 1;
          dir0 = [dx / l, dy / l];
        }
        for (const hit of markTiles[mi]) {
          if (markInst.length >= MAX_ITEMS) return false;
          const ug = pushDirDisc(hit.g, hit.p0, dir0);
          const F = markLocalFrame(hit.pg, ug);
          const mH = discToH(hit.pg);
          markInst.push({
            F, mH, order: mk.c.n,
            isCone: mk.c.kind === 'cone' ? 1 : 0,
            clsId: mk.c.id,
            isAlso: alsoSet && alsoSet.has(mk.c.id) ? 1 : 0,
          });
        }
      }

      // Pack and upload 4 std140 UBOs once per model change
      foldData.fill(0);
      for (let i = 0; i < n; i++) {
        const N = norms[i], im = invMaps2[i], Se = S_edges[i];
        const e = D.edges[i], nextLast = e.mirror ? i : e.to;
        putVec4(foldData, 0 * MAX_EDGES, i, N[0], N[1], N[2], bare ? 0 : starOf[i] + 1);   // (the star's number is read only to draw its mirror)
        putVec4(foldData, 1 * MAX_EDGES, i, im[0], im[1], im[2], im[3]);
        putVec4(foldData, 2 * MAX_EDGES, i, im[4] ? 1 : 0, nextLast, edgeLens[i], N[3]);
        putVec4(foldData, 3 * MAX_EDGES, i, Se[0], Se[1], Se[2], Se[3]);
      }
      gl.bindBuffer(gl.UNIFORM_BUFFER, foldUbo);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, foldData);

      commaData.fill(0);
      for (let i = 0; i < commaInst.length; i++) {
        const c = commaInst[i];
        putVec4(commaData, 0 * MAX_ITEMS, i, c.M[0], c.M[1], c.M[2], c.M[3]);
        putVec4(commaData, 1 * MAX_ITEMS, i, c.flip, c.layer, c.rBox, 1 / (2 * c.rBox));
        putVec4(commaData, 2 * MAX_ITEMS, i, -c.cH[0], -c.cH[1], c.cH[2], c.coshBound);
      }
      gl.bindBuffer(gl.UNIFORM_BUFFER, commaUbo);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, commaData);

      segData.fill(0);
      for (let i = 0; i < segInst.length; i++) {
        const s = segInst[i];
        putVec4(segData, 0 * MAX_ITEMS, i, s.N[0], s.N[1], s.N[2], s.groupId);
        putVec4(segData, 1 * MAX_ITEMS, i, s.S[0], s.S[1], s.S[2], s.S[3]);
        putVec4(segData, 2 * MAX_ITEMS, i, s.color[0], s.color[1], s.color[2], s.alpha);
        putVec4(segData, 3 * MAX_ITEMS, i, s.width, s.lenH, s.dashOn, s.dashOff);
        putVec4(segData, 4 * MAX_ITEMS, i, s.kind, s.grpIdx, s.scaleMode, s.tb);
      }
      gl.bindBuffer(gl.UNIFORM_BUFFER, segUbo);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, segData);

      markData.fill(0);
      for (let i = 0; i < markInst.length; i++) {
        const mk = markInst[i];
        putVec4(markData, 0 * MAX_ITEMS, i, mk.F[0], mk.F[1], mk.F[2], mk.F[3]);
        putVec4(markData, 1 * MAX_ITEMS, i, mk.order, mk.isCone, mk.clsId, mk.isAlso);
        putVec4(markData, 2 * MAX_ITEMS, i, -mk.mH[0], -mk.mH[1], mk.mH[2], markScale);
      }
      gl.bindBuffer(gl.UNIFORM_BUFFER, markUbo);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, markData);
      gl.bindBuffer(gl.UNIFORM_BUFFER, null);

      bakeCommas(bakedInfos);

      const ideals = (A.ideals && A.ideals.length) ? A.ideals : [];
      const nIdeals = Math.min(MAX_IDEALS, ideals.length);
      let hasIdealCorners = false;
      ideal0Data.fill(0);
      ideal1Data.fill(0);
      for (let i = 0; i < nIdeals; i++) {
        const id = ideals[i];
        ideal0Data[4 * i] = id.cos;
        ideal0Data[4 * i + 1] = id.sin;
        ideal0Data[4 * i + 2] = id.s;
        ideal0Data[4 * i + 3] = id.refX;
        ideal1Data[4 * i] = id.isCorner ? 1 : 0;
        ideal1Data[4 * i + 1] = id.absS;
        if (id.isCorner) hasIdealCorners = true;
      }

      const inkFrac = Math.min(0.42, Math.max(0.10, totalCommaArea / Math.max(0.05, area)));
      const baseMix = (A.stars.length && !hasIdealCorners && !bare) ? 0.35 : 0;
      const baseC = [
        FRONT[0] + (RED[0] - FRONT[0]) * baseMix,
        FRONT[1] + (RED[1] - FRONT[1]) * baseMix,
        FRONT[2] + (RED[2] - FRONT[2]) * baseMix,
      ];
      const rimColor = [
        baseC[0] + (FRONT_INK[0] - baseC[0]) * inkFrac * 0.45,
        baseC[1] + (FRONT_INK[1] - baseC[1]) * inkFrac * 0.45,
        baseC[2] + (FRONT_INK[2] - baseC[2]) * inkFrac * 0.45,
      ];

      modelInfo = {
        atD: toDisc(D.at),
        hScale,
        showEdges: model.tileEdges !== false ? 1 : 0,
        hasMirrors: A.stars.length > 0 && !bare ? 1 : 0,
        dimMarks: model.dimMarks === false ? 0 : 1,
        maxSegHalfW,
        nEdges: n,
        nCommas: commaInst.length,
        nSegs: segInst.length,
        nMarks: markInst.length,
        nGlides: A.glides.length,
        nIdeals,
        rimColor,
      };
      return true;
    },

    render({ W, H, dpr, cx, cy, R, vPsu, pick, also, interactive = false, scaleOverride = 0, motion = null }) {
      if (!gl || lost || !modelInfo || !W || !H) return;
      const pad = 4;
      const gLeft = Math.max(0, Math.floor(cx - R - pad));
      const gTop = Math.max(0, Math.floor(cy - R - pad));
      const gRight = Math.min(W, Math.ceil(cx + R + pad));
      const gBot = Math.min(H, Math.ceil(cy + R + pad));
      const gW = Math.max(1, gRight - gLeft);
      const gH = Math.max(1, gBot - gTop);
      if (lastBox.left !== gLeft || lastBox.top !== gTop || lastBox.w !== gW || lastBox.h !== gH) {
        glCanvas.style.left = `${gLeft}px`;
        glCanvas.style.top = `${gTop}px`;
        glCanvas.style.width = `${gW}px`;
        glCanvas.style.height = `${gH}px`;
        lastBox = { left: gLeft, top: gTop, w: gW, h: gH };
      }
      const wPx = Math.max(1, Math.round(gW * dpr));
      const hPx = Math.max(1, Math.round(gH * dpr));

      let scale = 1.0;
      if (scaleOverride > 0 && scaleOverride < 0.99) {
        scale = Math.max(0.35, Math.min(0.95, scaleOverride));
      } else if (interactive && (dpr > 1.25 || wPx * hPx > 1_200_000)) {
        scale = Math.min(0.68, Math.max(0.40, Math.sqrt(750_000 / Math.max(1, wPx * hPx))));
      }
      lastRenderScale = scale;

      const useBlur = !!(
        motion
        && motion.open > 0
        && flowBlur
        && flowBlur.isReady()
        && psuMaxTravel(motion.X, motion.open) * R >= 0.35
      );
      const scaled = scale < 0.95;
      const targetW = scaled ? Math.max(64, Math.round(wPx * scale)) : wPx;
      const targetH = scaled ? Math.max(64, Math.round(hPx * scale)) : hPx;
      const effDpr = dpr * scale;
      const useDirectScale = IS_WEBKIT && scaled;
      const useFboBlit = !useBlur && !IS_WEBKIT && scaled;

      const wantCanvasW = useDirectScale ? targetW : wPx;
      const wantCanvasH = useDirectScale ? targetH : hPx;
      if (glCanvas.width !== wantCanvasW || glCanvas.height !== wantCanvasH) {
        glCanvas.width = wantCanvasW;
        glCanvas.height = wantCanvasH;
      }
      lastTargetW = targetW;
      lastTargetH = targetH;
      lastScaleMode = useBlur ? (scaled ? 'blur-scaled' : 'blur-native') : (useDirectScale ? 'direct' : useFboBlit ? 'blit' : 'native');
      lastBlurActive = useBlur;
      lastBlurTaps = useBlur ? (motion.taps || (motion.open > 1.5 * (motion.frameT || (1 / 60)) ? 12 : 8)) : 0;

      if (useBlur) {
        flowBlur.beginSharp(targetW, targetH);
      } else if (useFboBlit) {
        ensureInteractTarget(targetW, targetH);
        gl.bindFramebuffer(gl.FRAMEBUFFER, interactFbo);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(0, 0, targetW, targetH);
        gl.viewport(0, 0, targetW, targetH);
        gl.disable(gl.BLEND);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.disable(gl.SCISSOR_TEST);
      } else {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.disable(gl.SCISSOR_TEST);
        gl.viewport(0, 0, targetW, targetH);
        gl.disable(gl.BLEND);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }

      const cxL = cx - gLeft, cyL = cy - gTop;
      const cxNdc = (2 * cxL) / gW - 1;
      const cyNdc = 1 - (2 * cyL) / gH;
      const radCss = (R + 3.5) * 1.006;
      const rxNdc = (2 * radCss) / gW;
      const ryNdc = (2 * radCss) / gH;

      const invV = psuInv(vPsu);
      let pickType = 0, pickId = 0, pickExtra = -1;
      if (pick) {
        if (pick.t === '*') { pickType = 1; pickId = pick.star; }
        else if (pick.t === 'x') { pickType = 2; pickId = modelInfo.nGlides ? (pick.k % modelInfo.nGlides) : 0; }
        else if (pick.t === 'o') { pickType = 3; }
        else if (pick.t === 'd') {
          pickType = 4; pickId = pick.cls;
          pickExtra = pick.role === 'corner' && pick.star !== undefined ? pick.star : -1;
        }
      }
      const dimAlpha = pick ? 0.32 : also ? 0.38 : 1.0;
      const isMotion = interactive || scaled;

      gl.useProgram(mainProg);
      gl.bindVertexArray(emptyVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, commaTex);
      gl.uniform1i(mainLocs.uCommaTex, 0);

      gl.uniform4f(mainLocs.uDiscClip, cxNdc, cyNdc, rxNdc, ryNdc);
      gl.uniform4f(mainLocs.uGeom, cxL, cyL, R, effDpr);
      gl.uniform2f(mainLocs.uInvPxScale, gW / targetW, gH / targetH);
      gl.uniform1f(mainLocs.uViewportH, gH);
      gl.uniform4f(mainLocs.uInvView, invV[0], invV[1], invV[2], invV[3]);
      gl.uniform1f(mainLocs.uInvViewFlip, invV[4] ? 1 : 0);
      gl.uniform2f(mainLocs.uAtD, modelInfo.atD[0], modelInfo.atD[1]);
      gl.uniform4f(mainLocs.uParams, modelInfo.hScale, modelInfo.showEdges, modelInfo.dimMarks, modelInfo.maxSegHalfW);
      gl.uniform4i(mainLocs.uCounts, modelInfo.nEdges, modelInfo.nCommas, modelInfo.nSegs, modelInfo.nMarks);
      gl.uniform4f(mainLocs.uPick, pickType, pickId, pickExtra, dimAlpha);
      gl.uniform3f(mainLocs.uRimColor, modelInfo.rimColor[0], modelInfo.rimColor[1], modelInfo.rimColor[2]);
      gl.uniform3f(mainLocs.uFoldCtrl, isMotion ? 36 : 56, isMotion ? 0.992 : 0.996, isMotion ? 0.986 : 0.992);
      gl.uniform1f(mainLocs.uHasMirrors, modelInfo.hasMirrors);
      gl.uniform1i(mainLocs.uIdealCount, modelInfo.nIdeals);
      if (modelInfo.nIdeals > 0) {
        gl.uniform4fv(mainLocs.uIdeal0, ideal0Data);
        gl.uniform4fv(mainLocs.uIdeal1, ideal1Data);
      }

      gl.drawArrays(gl.TRIANGLES, 0, 96);

      if (useBlur) {
        flowBlur.applyBlur({
          kind: 'H',
          gW,
          gH,
          cxL,
          cyL,
          scalePx: R,
          dstW: wantCanvasW,
          dstH: wantCanvasH,
          motion,
        });
      } else if (useFboBlit) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, interactFbo);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
        gl.blitFramebuffer(0, 0, targetW, targetH, 0, 0, wPx, hPx, gl.COLOR_BUFFER_BIT, gl.LINEAR);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      }
    },

    /** Blur a sharp 2D canvas frame (the 2D hyperbolic fall-back) in 2 light WebGL2 passes. */
    blurCanvas2D({ sourceCanvas, W, H, dpr, cx, cy, R, kind = 'E', motion = null }) {
      if (!gl || lost || !flowBlur || !flowBlur.isReady() || !sourceCanvas || !motion || !(motion.open > 0) || !W || !H) {
        lastBlurActive = false;
        lastBlurTaps = 0;
        return false;
      }
      let travelPx = 0;
      if (kind === 'H') travelPx = psuMaxTravel(motion.X, motion.open) * R;
      if (!(travelPx >= 0.35)) {
        lastBlurActive = false;
        lastBlurTaps = 0;
        return false;
      }
      if (lastBox.left !== 0 || lastBox.top !== 0 || lastBox.w !== W || lastBox.h !== H) {
        glCanvas.style.left = '0px';
        glCanvas.style.top = '0px';
        glCanvas.style.width = `${W}px`;
        glCanvas.style.height = `${H}px`;
        lastBox = { left: 0, top: 0, w: W, h: H };
      }
      const wPx = Math.max(1, Math.round(W * dpr));
      const hPx = Math.max(1, Math.round(H * dpr));
      if (glCanvas.width !== wPx || glCanvas.height !== hPx) {
        glCanvas.width = wPx;
        glCanvas.height = hPx;
      }
      if (glCanvas.style.visibility !== '') glCanvas.style.visibility = '';
      if (!flowBlur.uploadCanvas(sourceCanvas)) {
        lastBlurActive = false;
        lastBlurTaps = 0;
        return false;
      }
      const ok = flowBlur.applyBlur({
        kind,
        gW: W,
        gH: H,
        cxL: cx,
        cyL: cy,
        scalePx: R,
        dstW: wPx,
        dstH: hPx,
        motion,
      });
      lastRenderScale = 1;
      lastTargetW = sourceCanvas.width;
      lastTargetH = sourceCanvas.height;
      lastScaleMode = ok ? 'blur-2d' : 'native';
      lastBlurActive = ok;
      lastBlurTaps = ok ? (motion.taps || (motion.open > 1.5 * (motion.frameT || (1 / 60)) ? 12 : 8)) : 0;
      return ok;
    },
  };
}
