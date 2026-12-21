// chain-gl-layers.js — Focused WebGL2 scene-layer render helpers for chain-gl.

import { isOutlineOnlyCollar } from './prints.js';
import {
  MARK_MAX, MARK_SHAPE_MIN, markRefScale, markLocalRadius, markArrowSize,
  marked, markAngle, MARK_UNIT, MARK_FADE, MIRROR_INK, mirrorInk4, transInk4,
  clipSegmentRect, hypLineScreenRuns, polylineArrowPlacements, cuspArcParams, generatorLineSample,
  hypBasePx, hypDashSpec, hypArrowSpec, euclidDashSpec, euclidArrowSpec, euclidLineCoord, getHypLineAnchors, hypLinePhase,
  hypLineArrowPlacements, euclidLineArrowPlacements,
} from './marks.js';
import { projectInto, scaleMax, markAngleChart, projectIdeal, uhpReachSeen, funnelView, bandReachSeen, bandLineScale, BAND_ID, RADIAL_ID } from './chart.js';
import { projectEuclidInto, euclidMarkAngle, EUCLID_RING_COPIES } from './euclid-chart.js';
import { BAND, FRIEZE_PERIOD } from './euclidean.js';
import { discLine } from './arcs.js';
const DEFAULT_RING_HALF = 0.5 * EUCLID_RING_COPIES * FRIEZE_PERIOD;
import {
  rgbaOverGroundToLin, inkAsInLight,
  parseCssColor,
  mixRgb,
} from './chain-gl-geom.js';
import { rgbToLin, parseHexRgb, safeHexRgb } from './gl-math.js';

export const CONE_FLOATS = 14;
export const LINE_FLOATS = 26;
export const WEAVE_FLOATS = 8;
export const WEAVE_SEGS = 16;
export const WEAVE_VERTS = (WEAVE_SEGS + 1) * 2;
export const LINE_STRIP_SEGS = 8;
export const LINE_STRIP_VERTS = (LINE_STRIP_SEGS + 1) * 2;

const DEFAULT_CENTER_PT = [0, 0, 1];
const DEFAULT_INK_DARK = [0.91, 0.91, 0.93];
const DEFAULT_INK_LIGHT = [0.133, 0.133, 0.165];
const HI_DARK = [1, 214 / 255, 64 / 255, 0.9];
const HI_LIGHT = [1, 196 / 255, 0, 0.95];
const HI_CUSP_DARK = [1, 214 / 255, 64 / 255, 0.95];
const HI_CUSP_LIGHT = [1, 196 / 255, 0, 0.98];
const OPEN_FILL_DARK = [90 / 255, 140 / 255, 145 / 255, 0.11];
const OPEN_FILL_LIGHT = [0, 114 / 255, 178 / 255, 0.065];
const OPEN_FILL_FLUID_DARK = [90 / 255, 140 / 255, 145 / 255, 0.08];
const OPEN_FILL_FLUID_LIGHT = [0, 114 / 255, 178 / 255, 0.05];
const CROSS_COL_E_DARK = [235 / 255, 196 / 255, 136 / 255, 0.72];
const CROSS_COL_E_LIGHT = [130 / 255, 78 / 255, 38 / 255, 0.62];
const CROSS_COL_E_FLUID_DARK = [232 / 255, 200 / 255, 140 / 255, 0.46];
const CROSS_COL_E_FLUID_LIGHT = [120 / 255, 76 / 255, 40 / 255, 0.42];
const RING_TINT_SEGS = 128;
const RING_COS = new Float32Array(RING_TINT_SEGS + 1);
const RING_SIN = new Float32Array(RING_TINT_SEGS + 1);
for (let i = 0; i <= RING_TINT_SEGS; i++) {
  const a = (i * 2 * Math.PI) / RING_TINT_SEGS;
  RING_COS[i] = Math.cos(a);
  RING_SIN[i] = Math.sin(a);
}
const mirrorInk4Fluid = (dark) => {
  const c = MIRROR_INK[dark ? 'nightFluid' : 'dayFluid'];
  return [c[0] / 255, c[1] / 255, c[2] / 255, c[3]];
};
const CROSS_COL_H_DARK = [235 / 255, 196 / 255, 136 / 255, 0.78];
const CROSS_COL_H_LIGHT = [130 / 255, 78 / 255, 38 / 255, 0.70];
const ARC_COL_H_DARK = [190 / 255, 206 / 255, 214 / 255, 0.48];
const ARC_COL_H_LIGHT = [60 / 255, 76 / 255, 92 / 255, 0.42];
/** How strong the faint outline of a piece is under the prints of figures. */
const OUTLINE_STRENGTH = 0.42;
/**
 * How far apart, in the plane's unit, two lines may lie and be taken for one: two neighbours' outlines lie on each other to
 * a hundred-thousandth along the edge they share, and part at its ends, where each is a line by itself and no darker.
 */
const LINE_NEAR = 0.0008;
const WEAVE_BAND_MIN = 0.6;
const ZERO4 = [0, 0, 0, 0];

const toColor3 = (rgb, sharpLinear) => (sharpLinear ? rgbToLin(rgb) : rgb);
function toColor4Over(rgba, sharpLinear, gRgb, gCol) {
  if (!sharpLinear) return rgba;
  // The shutter unpremultiplies transparent ink before encoding it. With
  // no ground in this layer, linearize RGB and leave coverage untouched.
  if (gCol === null) return [...rgbToLin(rgba), rgba[3]];
  return rgbaOverGroundToLin(rgba, gRgb, gCol);
}

function setFadeZUniform(gl, uFadeZ, isEuclid, G, sceneR, open = false) {
  if (uFadeZ === undefined || uFadeZ === null) return;
  if (!isEuclid && G.chartId !== 1 && G.chartId !== BAND_ID && sceneR > 2.5 && !open) {
    gl.uniform2f(uFadeZ, Math.cosh(sceneR - 0.65), Math.cosh(sceneR - 0.03));
  } else {
    gl.uniform2f(uFadeZ, 0.0, 0.0);
  }
}

function bindChartProgram(ctx, frame, progObj, vao = null, isEuclid = frame.isEuclid, rpx = frame.chartRpx, open = false) {
  const { gl } = ctx;
  const { W, H, G, fboDpr, sceneR } = frame;
  gl.useProgram(progObj.prog);
  if (vao) gl.bindVertexArray(vao);
  gl.uniform2f(progObj.u.uSize, W, H);
  gl.uniform2f(progObj.u.uCenter, G.cx, G.cy);
  gl.uniform1f(progObj.u.uRpx, !isEuclid && G.deep ? 1 : rpx);
  gl.uniform1f(progObj.u.uDpr, fboDpr);
  ctx.setChartUniforms(progObj.u, G, isEuclid);
  setFadeZUniform(gl, progObj.u.uFadeZ, isEuclid, G, sceneR, open);
}

function uploadSubBuf(gl, vbo, buf, floatCount, byteOff = 0) {
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferSubData(gl.ARRAY_BUFFER, byteOff, buf.subarray(0, floatCount));
}

function writeInstMat3(buf, idx, T, G = null) {
  const o = idx * 9;
  if (G && G.chartId === 1 && !G.deep) {
    // Rotate into the UHP frame and form den = pz - ry in float64 so Float32
    // projection in PROJ_GLSL avoids catastrophic cancellation near UHP infinity.
    const cosA = G.cosA ?? 1, sinA = G.sinA ?? 0;
    const r0x = cosA * T[0] - sinA * T[3], r0y = sinA * T[0] + cosA * T[3];
    const r1x = cosA * T[1] - sinA * T[4], r1y = sinA * T[1] + cosA * T[4];
    const r2x = cosA * T[2] - sinA * T[5], r2y = sinA * T[2] + cosA * T[5];
    buf[o] = r0x; buf[o + 1] = r0y; buf[o + 2] = T[6] - r0y;
    buf[o + 3] = r1x; buf[o + 4] = r1y; buf[o + 5] = T[7] - r1y;
    buf[o + 6] = r2x; buf[o + 7] = r2y; buf[o + 8] = T[8] - r2y;
    return;
  }
  buf[o] = T[0]; buf[o + 1] = T[3]; buf[o + 2] = T[6];
  buf[o + 3] = T[1]; buf[o + 4] = T[4]; buf[o + 5] = T[7];
  buf[o + 6] = T[2]; buf[o + 7] = T[5]; buf[o + 8] = T[8];
}

function writeConeInst(buf, idx, px, py, r, sw, fill, stroke, nn = 0, ang = 0) {
  const o = idx * CONE_FLOATS;
  buf[o] = px; buf[o + 1] = py; buf[o + 2] = r; buf[o + 3] = sw;
  buf[o + 4] = fill[0]; buf[o + 5] = fill[1]; buf[o + 6] = fill[2]; buf[o + 7] = fill[3];
  buf[o + 8] = stroke[0]; buf[o + 9] = stroke[1]; buf[o + 10] = stroke[2]; buf[o + 11] = stroke[3];
  buf[o + 12] = nn; buf[o + 13] = ang;
}

/** Hyp Disc/UHP/Klein ball-bound frustum/scale cull; returns k0 (>= 0) or -1 if culled. */
export function cullHypBall(frame, entry, T, minScale, pad = 0) {
  const { G, W, isDisc, isUhp, isBand, isKlein, useCull } = frame;
  if (!useCull || frame.isEuclid || G?.deep || T[8] < 1) return 0;
  const chartId = isUhp ? 1 : isKlein ? 2 : isDisc ? 0 : G?.chartId;
  if (chartId !== 0 && chartId !== 1 && chartId !== 2 && chartId !== BAND_ID) return 0;
  const p0x = T[2], p0y = T[5], p0z = T[8];
  const H = frame.H ?? G.H;
  const hasBox = Number.isFinite(W) && W > 0 && Number.isFinite(H) && H > 0;
  const coshMaxR = entry.coshMaxR ?? 0.5 * (entry.maxScaleMul + entry.expNegMaxR);
  if (isBand || chartId === BAND_ID) {
    const c = 1 / Math.sqrt(1 + p0y * p0y), k0 = G.S * c;
    if (k0 * entry.maxScaleMul <= minScale) return -1;
    if (hasBox) {
      const bx0 = Math.asinh(p0x * c), rAlong = G.S * Math.asinh(entry.sinhMaxR * c) + pad;
      if (G.upright) {
        const sy0 = G.cy - G.S * bx0;
        if (sy0 + rAlong < 0 || sy0 - rAlong > H) return -1;
        if (G.xLeft < 0 || G.xRight > W) {
          const d0 = Math.asinh(p0y), r = Math.asinh(entry.sinhMaxR);
          if (G.cx - G.S * Math.atan(Math.sinh(d0 - r)) + pad < 0 || G.cx - G.S * Math.atan(Math.sinh(d0 + r)) - pad > W) return -1;
        }
      } else {
        const sx0 = G.cx + G.S * bx0;
        if (sx0 + rAlong < 0 || sx0 - rAlong > W) return -1;
        if (G.yTop < 0 || G.y0 > H) {
          const d0 = Math.asinh(p0y), r = Math.asinh(entry.sinhMaxR);
          if (G.cy - G.S * Math.atan(Math.sinh(d0 - r)) + pad < 0 || G.cy - G.S * Math.atan(Math.sinh(d0 + r)) - pad > H) return -1;
        }
      }
    }
    return k0;
  }
  if (chartId === 0) {
    const k0 = G.Rpx / (1 + p0z);
    if (k0 * entry.maxScaleMul <= minScale) return -1;
    if (hasBox) {
      const den = p0z + coshMaxR;
      const sx = G.cx + G.Rpx * (p0x / den), sy = G.cy - G.Rpx * (p0y / den);
      const rBall = G.Rpx * (entry.sinhMaxR / den) + pad;
      if (sx + rBall < 0 || sx - rBall > W || sy + rBall < 0 || sy - rBall > H) return -1;
    }
    return k0;
  }
  if (chartId === 2) {
    const k0 = G.Rpx / Math.max(1, p0z);
    if (k0 * entry.maxScaleMul <= minScale) return -1;
    if (hasBox) {
      const denK = p0z * p0z + entry.sinhMaxR * entry.sinhMaxR;
      const sx = G.cx + G.Rpx * ((p0z * p0x) / denK), sy = G.cy - G.Rpx * ((p0z * p0y) / denK);
      const rBall = G.Rpx * (entry.sinhMaxR / Math.sqrt(denK)) + pad;
      if (sx + rBall < 0 || sx - rBall > W || sy + rBall < 0 || sy - rBall > H) return -1;
    }
    return k0;
  }
  const rx = G.cosA * p0x - G.sinA * p0y;
  const ry = G.sinA * p0x + G.cosA * p0y;
  const den = ry > 0 ? (1 + rx * rx) / (p0z + ry) : p0z - ry;
  if (!(den > 0)) return -1;
  const k0 = G.S / den;
  if (k0 * entry.maxScaleMul <= minScale) return -1;
  // Reject off-screen balls above the top before multiplying k0 * rx (avoids Infinity * 0 = NaN).
  if (G.y0 - k0 * entry.expNegMaxR + pad < 0) return -1;
  if (Number.isFinite(H) && G.y0 - k0 * entry.maxScaleMul > H + pad) return -1;
  const sx0 = G.cx + k0 * rx;
  const rBall = k0 * entry.sinhMaxR + pad;
  if (sx0 + rBall < 0 || sx0 - rBall > W) return -1;
  return k0;
}

/** Project a model point `p` to CSS `(out[0], out[1])` and scale `out[2]`; returns false if culled. */
function projectPointCulled(ctx, frame, p, euMargin, hypMargin, out) {
  const { isEuclid, isDisc, isUhp, isBand, scaleE, G, W, H, useCull } = frame;
  if (isEuclid) {
    const px = G.cx + scaleE * p[0], py = G.cy - scaleE * p[1];
    if (px < -euMargin || px > W + euMargin || py < -euMargin || py > H + euMargin) return false;
    out[0] = px; out[1] = py; out[2] = scaleE;
    return true;
  }
  if (isDisc) {
    const k = G.Rpx / (1 + p[2]);
    out[0] = G.cx + k * p[0]; out[1] = G.cy - k * p[1]; out[2] = k;
  } else {
    projectInto(G, p, out);
  }
  if (useCull && Number.isFinite(W) && W > 0 && Number.isFinite(H) && H > 0) {
    const xMin = isBand && G.upright ? G.xLeft : 0, xMax = isBand && G.upright ? G.xRight : W;
    const yMin = isBand && !G.upright ? G.yTop : 0, yMax = isUhp || (isBand && !G.upright) ? G.y0 : H;
    if (out[0] < xMin - hypMargin || out[0] > xMax + hypMargin || out[1] < yMin - hypMargin || out[1] > yMax + hypMargin) return false;
  }
  return true;
}

// ---- 1. Ground ----

function drawGroundLayer(ctx, frame) {
  if (!frame.drawGround) return;
  const { gl, groundP, emptyVao } = ctx;
  const { W, targetW, H, targetH, G, gCol, isEuclid } = frame;
  gl.disable(gl.BLEND);
  bindChartProgram(ctx, frame, groundP, emptyVao);
  gl.uniform2f(groundP.u.uInvPxScale, W / targetW, H / targetH);
  if (groundP.u.uOpaqueRim !== undefined && groundP.u.uOpaqueRim !== null) {
    gl.uniform1f(groundP.u.uOpaqueRim, (frame.useBlur && !isEuclid && G.chartId !== 1 && G.chartId !== BAND_ID) ? 1.0 : 0.0);
  }
  gl.uniform3f(groundP.u.uGround, gCol[0], gCol[1], gCol[2]);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// ---- 2. Euclidean open half-plane tint ----

function drawEuclidOpenTintLayer(ctx, frame) {
  const { isEuclid, isEuclidRing, euclidGeom, isFluidMarks, lines, W, H, scaleE, G, dark, sharpLinear, gRgb, gCol, fboDpr } = frame;
  if (!isEuclid || !lines || !lines.length) return;
  if (isEuclidRing && euclidGeom) {
    const radii = [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!l || !l.open || !l.p || !l.t) continue;
      const yVal = Math.abs(l.t[1]) < 1e-4 ? l.p[1] : (Math.hypot(l.p[0], l.p[1]) * (l.p[1] >= 0 ? 1 : -1));
      radii.push(euclidGeom.ringMid * Math.exp(Math.max(-6, Math.min(6, yVal / euclidGeom.ringKappa))));
    }
    if (!radii.length) return;
    const cx = euclidGeom.cx, cy = euclidGeom.cy;
    const rInner = radii.length >= 2 ? Math.min(radii[0], radii[1]) : euclidGeom.ringMid * Math.exp(-BAND / euclidGeom.ringKappa);
    const rOuter = radii.length >= 2 ? Math.max(radii[0], radii[1]) : euclidGeom.ringMid * Math.exp(BAND / euclidGeom.ringKappa);
    const rFar = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)) + 4;
    const aa = 0.85 / Math.max(0.5, fboDpr || 1);
    const rIn0 = Math.max(0, rInner - 0.5 * aa), rIn1 = rInner + 0.5 * aa;
    const rOut0 = Math.max(rIn1, rOuter - 0.5 * aa), rOut1 = rOuter + 0.5 * aa;
    const floatsNeed = RING_TINT_SEGS * 21 * 3;
    ctx.ensureKagomeCap(floatsNeed);
    const out = ctx.kagomeVtxBuf;
    let w = 0;
    const put = (x, y, a) => { out[w++] = x; out[w++] = y; out[w++] = a; };
    for (let i = 0; i < RING_TINT_SEGS; i++) {
      const c0 = RING_COS[i], s0 = RING_SIN[i], c1 = RING_COS[i + 1], s1 = RING_SIN[i + 1];
      if (rIn0 > 0) {
        put(cx, cy, 1); put(cx + rIn0 * c0, cy + rIn0 * s0, 1); put(cx + rIn0 * c1, cy + rIn0 * s1, 1);
      }
      if (rIn1 > rIn0) {
        const ax0 = cx + rIn0 * c0, ay0 = cy + rIn0 * s0, ax1 = cx + rIn0 * c1, ay1 = cy + rIn0 * s1;
        const bx0 = cx + rIn1 * c0, by0 = cy + rIn1 * s0, bx1 = cx + rIn1 * c1, by1 = cy + rIn1 * s1;
        put(ax0, ay0, 1); put(bx0, by0, 0); put(bx1, by1, 0);
        put(ax0, ay0, 1); put(bx1, by1, 0); put(ax1, ay1, 1);
      }
      if (rOut1 > rOut0) {
        const ax0 = cx + rOut0 * c0, ay0 = cy + rOut0 * s0, ax1 = cx + rOut0 * c1, ay1 = cy + rOut0 * s1;
        const bx0 = cx + rOut1 * c0, by0 = cy + rOut1 * s0, bx1 = cx + rOut1 * c1, by1 = cy + rOut1 * s1;
        put(ax0, ay0, 0); put(bx0, by0, 1); put(bx1, by1, 1);
        put(ax0, ay0, 0); put(bx1, by1, 1); put(ax1, ay1, 0);
      }
      if (rFar > rOut1) {
        const ax0 = cx + rOut1 * c0, ay0 = cy + rOut1 * s0, ax1 = cx + rOut1 * c1, ay1 = cy + rOut1 * s1;
        const bx0 = cx + rFar * c0, by0 = cy + rFar * s0, bx1 = cx + rFar * c1, by1 = cy + rFar * s1;
        put(ax0, ay0, 1); put(bx0, by0, 1); put(bx1, by1, 1);
        put(ax0, ay0, 1); put(bx1, by1, 1); put(ax1, ay1, 1);
      }
    }
    if (w > 0) {
      const { gl, kagomePolyP, kagomeVbo, kagomeVao } = ctx;
      uploadSubBuf(gl, kagomeVbo, out, w);
      bindChartProgram(ctx, frame, kagomePolyP, kagomeVao);
      const baseFill = isFluidMarks
        ? (dark ? OPEN_FILL_FLUID_DARK : OPEN_FILL_FLUID_LIGHT)
        : (dark ? OPEN_FILL_DARK : OPEN_FILL_LIGHT);
      const openFill = toColor4Over(baseFill, sharpLinear, gRgb, gCol);
      gl.uniform4f(kagomePolyP.u.uColor, openFill[0], openFill[1], openFill[2], openFill[3]);
      gl.drawArrays(gl.TRIANGLES, 0, w / 3);
    }
    return;
  }
  const { gl, flatP, flatVbo, flatVao } = ctx;
  let openCount = 0;
  const big = Math.hypot(W, H) / Math.max(1e-6, scaleE) + 4;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l.open || !l.p || !l.t) continue;
    const tx0 = l.t[0], ty0 = l.t[1], nx0 = -ty0, ny0 = tx0;
    const side = l.p[0] * nx0 + l.p[1] * ny0 >= 0 ? 1 : -1;
    const ox = side * nx0 * big, oy = side * ny0 * big;
    const ax = G.cx + scaleE * (l.p[0] - tx0 * big), ay = G.cy - scaleE * (l.p[1] - ty0 * big);
    const bx = G.cx + scaleE * (l.p[0] + tx0 * big), by = G.cy - scaleE * (l.p[1] + ty0 * big);
    const cx1 = G.cx + scaleE * (l.p[0] + tx0 * big + ox), cy1 = G.cy - scaleE * (l.p[1] + ty0 * big + oy);
    const dx1 = G.cx + scaleE * (l.p[0] - tx0 * big + ox), dy1 = G.cy - scaleE * (l.p[1] - ty0 * big + oy);
    const base = openCount * 12;
    ctx.ensureFlatCap(base + 12);
    const b = ctx.flatBuf;
    b[base] = ax; b[base + 1] = ay; b[base + 2] = bx; b[base + 3] = by; b[base + 4] = cx1; b[base + 5] = cy1;
    b[base + 6] = ax; b[base + 7] = ay; b[base + 8] = cx1; b[base + 9] = cy1; b[base + 10] = dx1; b[base + 11] = dy1;
    openCount++;
  }
  if (openCount > 0) {
    uploadSubBuf(gl, flatVbo, ctx.flatBuf, openCount * 12);
    gl.useProgram(flatP.prog);
    gl.bindVertexArray(flatVao);
    gl.uniform2f(flatP.u.uSize, W, H);
    const openFill = toColor4Over(dark ? OPEN_FILL_DARK : OPEN_FILL_LIGHT, sharpLinear, gRgb, gCol);
    gl.uniform4f(flatP.u.uColor, openFill[0], openFill[1], openFill[2], openFill[3]);
    gl.drawArrays(gl.TRIANGLES, 0, openCount * 6);
  }
}

// ---- 3. Hyperbolic open funnel tint & level lines ----

const funnelSeen = new Float64Array(3);   // (a funnel's [skip, showLevels, rho]: chart.js, funnelView)
function drawFunnelTintLayer(ctx, frame) {
  const { isEuclid, funnels, dark, G, selC, colors, gRgb, gCol, sharpLinear } = frame;
  let funnelCount = 0;
  if (isEuclid || !funnels || !funnels.length) return 0;

  ctx.ensureFunnelCap(funnels.length);
  const funnelBuf = ctx.funnelBuf;
  const baseTint = dark ? 0.16 : 0.1;
  const baseLevel = dark ? 0.5 : 0.42;
  for (let i = 0; i < funnels.length; i++) {
    const l = funnels[i], fn = l.n;
    funnelView(G, fn, G.Rpx, funnelSeen);
    if (funnelSeen[0]) continue;
    const showLevels = funnelSeen[1];
    let nx = fn[0], ny = fn[1];
    const nz = fn[2];
    if (G.chartId === 1) {
      nx = G.cosA * fn[0] - G.sinA * fn[1];
      ny = G.sinA * fn[0] + G.cosA * fn[1];
    } else if (G.chartId === BAND_ID) {
      // (told turned as the half-plane's whose logarithm the band is: chain-gl-shaders.js, bandW)
      nx = -fn[1];
      ny = fn[0];
    }
    const on = selC.has(l.f);
    const fcRgb = safeHexRgb(colors[l.f], gRgb);
    const fc = toColor3(fcRgb, sharpLinear);
    const tintA = baseTint * (on ? 2 : 1);
    const tintC4 = sharpLinear ? toColor4Over([fcRgb[0], fcRgb[1], fcRgb[2], tintA], true, gRgb, gCol) : [fc[0], fc[1], fc[2], tintA];
    const levelAL = sharpLinear ? toColor4Over([fcRgb[0], fcRgb[1], fcRgb[2], baseLevel], true, gRgb, gCol)[3] : baseLevel;
    const o = funnelCount * 16;
    funnelBuf[o] = nx; funnelBuf[o + 1] = ny; funnelBuf[o + 2] = nz; funnelBuf[o + 3] = showLevels;
    funnelBuf[o + 4] = fc[0]; funnelBuf[o + 5] = fc[1]; funnelBuf[o + 6] = fc[2]; funnelBuf[o + 7] = tintC4[3];
    funnelBuf[o + 8] = on ? 1 : 0; funnelBuf[o + 9] = levelAL; funnelBuf[o + 10] = 0; funnelBuf[o + 11] = 0;
    funnelBuf[o + 12] = tintC4[0]; funnelBuf[o + 13] = tintC4[1]; funnelBuf[o + 14] = tintC4[2]; funnelBuf[o + 15] = tintC4[3];
    funnelCount++;
  }
  if (funnelCount > 0) {
    const { gl, funnelVbo, funnelP, funnelVao } = ctx;
    uploadSubBuf(gl, funnelVbo, funnelBuf, funnelCount * 16);
    bindChartProgram(ctx, frame, funnelP, funnelVao, false, G.Rpx);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, funnelCount);
  }
  return funnelCount;
}

// ---- 4. Native WebGL2 smooth Commas ----

function drawCommasLayer(ctx, frame) {
  const { commas, n, rimByF, byF, isEuclid, isDisc, isUhp, isBand, scaleE, G, W, H, colors, sharpLinear, edgeRgb, fboDpr } = frame;
  if (!commas || !commas.polys) return;
  const { gl, commaP, instVbo, loInstVbo, _p3 } = ctx;

  for (let f = n - 1; f >= 0; f--) {
    const polys = commas.polys[f], C = commas.frames && commas.frames[f], size = commas.size ? commas.size[f] : 0;
    if (!polys || !C || !(size > 0)) continue;
    const list = (commas.usesRims && commas.usesRims[f] && rimByF) ? rimByF[f] : (byF[f] || []);
    if (!list.length) continue;
    const entry = ctx.getCommaEntry(polys, C, !isEuclid);
    if (!entry.hi) continue;
    const underPolys = commas.under && commas.under[f];
    const underEntry = underPolys && underPolys.length ? ctx.getCommaEntry(underPolys, C, !isEuclid) : null;
    const far = Math.max(entry.maxR || 0, (underEntry && underEntry.maxR) || 0);
    ctx.ensureInstCap(list.length);
    const { instBuf, loInstBuf } = ctx;
    let hiCount = 0, loCount = 0;
    const euPad = isEuclid ? scaleE * size * 2.2 + 24 : 0;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      let k;
      if (isEuclid) {
        k = scaleE;
        if (c.p) {
          const px = G.cx + scaleE * c.p[0], py = G.cy - scaleE * c.p[1];
          if (px + euPad < 0 || px - euPad > W || py + euPad < 0 || py - euPad > H) continue;
        }
      } else if (isDisc) {
        k = G.Rpx / (1 + c.p[2]);
      } else {
        projectInto(G, c.p, _p3);
        k = _p3[2];
        // (left out by how far it reaches. Until Sun 13 Dec 2026 by its middle, 320 px outside the picture at most: zoomed
        // to 2.5 a scroll of 3333 stood in the corner while the hand moved the picture, and was gone when it stopped)
        if (isUhp ? !uhpReachSeen(G, _p3[0], k, far, 4) : isBand && !bandReachSeen(G, _p3[0], _p3[1], k, far, 4)) continue;
      }
      if (k * size * Math.max(1, fboDpr) < 1.4) continue;
      const useHi = !entry.lo || k * size * Math.max(1, fboDpr) >= 3.5;
      writeInstMat3(useHi ? instBuf : loInstBuf, useHi ? hiCount++ : loCount++, c.T, isUhp ? G : null);
    }
    if (!hiCount && !loCount) continue;
    const fallbackCol = colors[f % Math.max(1, colors.length)] || '#0072B2';
    const colRgb = parseHexRgb(fallbackCol);
    const col = toColor3(colRgb, sharpLinear);
    bindChartProgram(ctx, frame, commaP);
    if (loCount) uploadSubBuf(gl, loInstVbo, loInstBuf, loCount * 9);
    if (hiCount) uploadSubBuf(gl, instVbo, instBuf, hiCount * 9);
    const drawTier = (ent, rgb) => {
      gl.uniform4f(commaP.u.uColor, rgb[0], rgb[1], rgb[2], 1.0);
      if (loCount && ent.lo) { ctx.bindCommaInstAttrib(ent.lo, loInstVbo, 0); gl.drawArraysInstanced(gl.TRIANGLES, 0, ent.lo.vertCount, loCount); }
      if (hiCount && ent.hi) { ctx.bindCommaInstAttrib(ent.hi, instVbo, 0); gl.drawArraysInstanced(gl.TRIANGLES, 0, ent.hi.vertCount, hiCount); }
    };
    if (underEntry && underEntry.hi) drawTier(underEntry, toColor3(mixRgb(colRgb, edgeRgb, 0.62), sharpLinear));
    drawTier(entry, col);
  }
}

// ---- 5. Native WebGL2 analytic Weave (plain & Kagome) ----

function isUhpBandHidden(G, W, rx, ry, nz, half) {
  const a = nz - ry, absA = Math.abs(a);
  if (absA <= 1e-7) return false;
  const rc = 1 / absA, uc = rx / a, ro = rc * Math.cosh(2.5 * half);
  return 2 * half * G.S * rc < WEAVE_BAND_MIN || G.cx + G.S * (uc + ro) < -20 || G.cx + G.S * (uc - ro) > W + 20;
}

function packWeaveLines(ctx, frame, ls, maxMul, skipHyp = null) {
  const { isEuclid, isUhp, isBand, isKlein, G, W, H, scaleE } = frame;
  const uMinW = isUhp ? (-24 - G.cx) / G.S : 0;
  const uMaxW = isUhp ? (W + 24 - G.cx) / G.S : 0;
  const bigE = isEuclid ? Math.hypot(W, H) / Math.max(1e-6, scaleE) + 2 : 0;
  const halfDiagE = isEuclid ? 0.5 * Math.hypot(W, H) + 40 : 0;
  const midXE = 0.5 * W, midYE = 0.5 * H;

  ctx.ensureWeaveCap(ls.length);
  const weaveBuf = ctx.weaveBuf;
  let cnt = 0;
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i];
    if (!(l.half > 0)) continue;
    const o = cnt * WEAVE_FLOATS;
    if (isEuclid) {
      if (l.a && l.b) {
        const dx = l.b[0] - l.a[0], dy = l.b[1] - l.a[1], dl = Math.hypot(dx, dy);
        if (!(dl > 1e-9)) continue;
        weaveBuf[o] = l.a[0]; weaveBuf[o + 1] = l.a[1]; weaveBuf[o + 2] = dx / dl; weaveBuf[o + 3] = dy / dl;
        weaveBuf[o + 4] = l.half; weaveBuf[o + 5] = 0; weaveBuf[o + 6] = dl; weaveBuf[o + 7] = 1;
      } else {
        const px0 = G.cx + scaleE * l.p[0], py0 = G.cy - scaleE * l.p[1];
        const tl = Math.hypot(l.t[0], l.t[1]) || 1, tx = l.t[0] / tl, ty = l.t[1] / tl;
        if (Math.abs((px0 - midXE) * ty + (py0 - midYE) * tx) > halfDiagE + scaleE * l.half * Math.max(2.5, maxMul)) continue;
        weaveBuf[o] = l.p[0]; weaveBuf[o + 1] = l.p[1]; weaveBuf[o + 2] = tx; weaveBuf[o + 3] = ty;
        weaveBuf[o + 4] = l.half; weaveBuf[o + 5] = -bigE; weaveBuf[o + 6] = bigE; weaveBuf[o + 7] = 0;
      }
      cnt++;
    } else {
      const rawN = l.n;
      let n0 = rawN[0], n1 = rawN[1], n2 = rawN[2];
      const nn = Math.sqrt(n0 * n0 + n1 * n1 - n2 * n2);
      if (!(nn > 1e-9)) continue;
      n0 /= nn; n1 /= nn; n2 /= nn;
      if (skipHyp && skipHyp(n0, n1, n2)) continue;
      if (G.deep) {
        if (n2 < 0) { n0 = -n0; n1 = -n1; n2 = -n2; }
        weaveBuf[o] = n0; weaveBuf[o + 1] = n1; weaveBuf[o + 2] = n2; weaveBuf[o + 3] = l.half;
        weaveBuf[o + 4] = 0; weaveBuf[o + 5] = 0; weaveBuf[o + 6] = 0; weaveBuf[o + 7] = 0;
        cnt++;
      } else if (isBand) {
        if (2 * l.half * bandLineScale(G, [n0, n1, n2], 60) < WEAVE_BAND_MIN) continue;
        weaveBuf[o] = -n1; weaveBuf[o + 1] = n0; weaveBuf[o + 2] = n2; weaveBuf[o + 3] = l.half;
        weaveBuf[o + 4] = 0; weaveBuf[o + 5] = 0; weaveBuf[o + 6] = 0; weaveBuf[o + 7] = 0;
        cnt++;
      } else if (isUhp) {
        const rx = G.cosA * n0 - G.sinA * n1, ry = G.sinA * n0 + G.cosA * n1;
        n0 = rx; n1 = ry;
        if (isUhpBandHidden(G, W, n0, n1, n2, l.half)) continue;
        const a = n2 - n1, absA = Math.abs(a);
        let phi0 = -99, phi1 = 0;
        if (absA > 1e-4) {
          const rOut = (1 / absA) * Math.cosh(l.half * maxMul), uc = n0 / a;
          phi0 = Math.max(0, Math.acos(Math.max(-1, Math.min(1, (uMaxW - uc) / rOut))) - 0.02);
          phi1 = Math.min(Math.PI, Math.acos(Math.max(-1, Math.min(1, (uMinW - uc) / rOut))) + 0.02);
        }
        weaveBuf[o] = n0; weaveBuf[o + 1] = n1; weaveBuf[o + 2] = n2; weaveBuf[o + 3] = l.half;
        weaveBuf[o + 4] = phi0; weaveBuf[o + 5] = phi1; weaveBuf[o + 6] = 0; weaveBuf[o + 7] = 0;
        cnt++;
      } else {
        if (isKlein) {
          if (2 * l.half * G.Rpx < WEAVE_BAND_MIN * Math.sqrt(1 + n2 * n2)) continue;
        } else {
          if (2 * l.half * G.Rpx < WEAVE_BAND_MIN * (1 + Math.sqrt(1 + n2 * n2))) continue;
          if (n2 < 0) { n0 = -n0; n1 = -n1; n2 = -n2; }
        }
        weaveBuf[o] = n0; weaveBuf[o + 1] = n1; weaveBuf[o + 2] = n2; weaveBuf[o + 3] = l.half;
        weaveBuf[o + 4] = 0; weaveBuf[o + 5] = 0; weaveBuf[o + 6] = 0; weaveBuf[o + 7] = 0;
        cnt++;
      }
    }
  }
  return cnt;
}

function drawWeavePass(ctx, frame, ls, maxMul, passes, skipHyp = null) {
  const cnt = packWeaveLines(ctx, frame, ls, maxMul, skipHyp);
  if (!cnt) return;
  const { gl, weaveP, weaveInstVbo, weaveVao } = ctx;
  uploadSubBuf(gl, weaveInstVbo, ctx.weaveBuf, cnt * WEAVE_FLOATS);
  bindChartProgram(ctx, frame, weaveP, weaveVao);
  for (let i = 0; i < passes.length; i++) {
    const [mul, add, col, a] = passes[i];
    gl.uniform1f(weaveP.u.uHalfMul, mul);
    gl.uniform1f(weaveP.u.uHalfAdd, add);
    gl.uniform4f(weaveP.u.uColor, col[0], col[1], col[2], a);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, WEAVE_VERTS, cnt);
  }
}

function drawPlainWeaveLayer(ctx, frame) {
  const { weave, isEuclid, scaleE, sharpLinear, edgeRgb, hiCol } = frame;
  const eRimAdd = isEuclid ? 0.55 / Math.max(1e-6, scaleE) : 0;
  const eGlowAdd = isEuclid ? 2.0 / Math.max(1e-6, scaleE) : 0;
  for (let gi = 0; gi < weave.length; gi++) {
    const g = weave[gi], ls = g && g.lines;
    if (!ls || !ls.length) continue;
    const colRgb = parseHexRgb(g.color);
    const colLin = toColor3(colRgb, sharpLinear);
    const rimLin = toColor3(mixRgb(colRgb, edgeRgb, 0.62), sharpLinear);
    const passes = g.on
      ? [[2.3, eGlowAdd, hiCol, hiCol[3]], [1.34, eRimAdd, rimLin, 1], [1, 0, colLin, 1]]
      : [[1.34, eRimAdd, rimLin, 1], [1, 0, colLin, 1]];
    drawWeavePass(ctx, frame, ls, g.on ? 2.3 : 1.34, passes);
  }
}

function drawKagomeWeaveLayer(ctx, frame) {
  const {
    weave, isEuclid, isUhp, isBand, isKlein, gap, scaleE, funnels, G, W, H,
    sharpLinear, edgeRgb, gCol, hiCol, useBlur, travel, fboDpr,
  } = frame;
  const {
    gl, kagomePolyP, kagomeVbo, kagomeVao,
    kagEnx, kagEny, kagCellPool, kagCells,
  } = ctx;

  const invScaleE = 1 / Math.max(1e-6, scaleE);
  const eRimAdd = isEuclid ? 0.55 * invScaleE : 0;
  const eHaloAdd = isEuclid ? 1.15 * invScaleE : 0;
  const eGlowAdd = isEuclid ? 2.0 * invScaleE : 0;

  const hyp = !isEuclid, GAP = gap || 0.5, E0 = hyp ? 0 : 0.55 * invScaleE, haloMul = 1.34 + GAP;
  const normHyp = (v) => {
    const k = 1 / Math.sqrt(Math.max(1e-300, v[0] * v[0] + v[1] * v[1] - v[2] * v[2]));
    return [v[0] * k, v[1] * k, v[2] * k];
  };
  const cuffs = hyp && funnels ? funnels.map((f) => normHyp(f.n)) : [];
  const onCuff = (u0, u1, u2) => cuffs.some((cf) => Math.abs(Math.abs(u0 * cf[0] + u1 * cf[1] - u2 * cf[2]) - 1) < 1e-6);
  const tooThinK = (l) => {
    if (!hyp) return false;
    if (isUhp) {
      const rx = G.cosA * l.n[0] - G.sinA * l.n[1], ry = G.sinA * l.n[0] + G.cosA * l.n[1];
      return isUhpBandHidden(G, W, rx, ry, l.n[2], l.half);
    }
    if (isBand) return 2 * l.half * bandLineScale(G, l.n, 60) < WEAVE_BAND_MIN;
    return 2 * l.half * G.Rpx < WEAVE_BAND_MIN * ((isKlein ? 0 : 1) + Math.sqrt(1 + l.n[2] * l.n[2]));
  };
  const P = weave.map((g) => {
    const colRgb = parseHexRgb(g.color);
    return { g, colLin: toColor3(colRgb, sharpLinear), rimLin: toColor3(mixRgb(colRgb, edgeRgb, 0.62), sharpLinear), any: false, ls: [] };
  });
  let cmax = 0, nls = 0;
  for (let gi = 0; gi < P.length; gi++) {
    const q = P[gi], src = q.g && q.g.lines;
    if (!src || !src.length) continue;
    for (let li = 0; li < src.length; li++) {
      const l = src[li];
      if (!(l.half > 0) || tooThinK(l)) continue;
      const rim = l.half * 1.34 + E0, halo = rim + l.half * GAP + (hyp ? 0 : 0.6 * invScaleE);
      if (!q.g.on) {
        const nv = hyp ? normHyp(l.n) : [-l.t[1], l.t[0], -l.t[1] * l.p[0] + l.t[0] * l.p[1]];
        q.ls.push({ half: l.half, rim, halo, id: q.ls.length, gi, g: nls++, n: nv, n0: nv[0], n1: nv[1], n2: nv[2] });
        if (halo > cmax) cmax = halo;
      }
      q.any = true;
    }
  }
  let below = false;
  for (let gi = 0; gi < P.length; gi++) {
    const q = P[gi];
    if (q.g.on || !q.any) continue;
    if (below) drawWeavePass(ctx, frame, q.g.lines, haloMul, [[haloMul, eHaloAdd, gCol, 1]], cuffs.length ? onCuff : null);
    drawWeavePass(ctx, frame, q.g.lines, 1.34, [[1.34, eRimAdd, q.rimLin, 1], [1, 0, q.colLin, 1]]);
    below = true;
  }

  // (the cells, and the order of the coats: kagome-geom.js, the 2D painter's too. While the picture moves fast a cell
  // under a few pixels is left out, and its curves bend more before they are cut finer: the card's own level of detail)
  const kagMinPx = useBlur && travel >= 2.5 ? Math.min(4.0, 1.0 + 0.10 * travel) : 1.0;
  const kagBendMul = useBlur && travel >= 4.0 ? 2.5 : 1.0;
  const aaPx = 0.65 / Math.max(0.5, fboDpr);
  const pushPolyBuf = (dst, buf, nPts) => {
    if (nPts < 3 || nPts > 200) return;
    let ar = 0;
    for (let i = 0; i < nPts; i++) {
      const j = i + 1 === nPts ? 0 : i + 1;
      ar += buf[2 * i] * buf[2 * j + 1] - buf[2 * j] * buf[2 * i + 1];
    }
    if (!Number.isFinite(ar) || Math.abs(ar) < 1e-6) return;
    const outSign = ar >= 0 ? 1 : -1, need = dst.len + (9 * nPts - 6) * 3;
    if (need > dst.buf.length) {
      let next = dst.buf.length || 512;
      while (next < need) next *= 2;
      const grown = new Float32Array(next);
      if (dst.len) grown.set(dst.buf.subarray(0, dst.len));
      dst.buf = grown;
    }
    const out = dst.buf;
    let w = dst.len;
    const x0 = buf[0], y0 = buf[1];
    for (let i = 1; i < nPts - 1; i++) {
      out[w++] = x0; out[w++] = y0; out[w++] = 1;
      out[w++] = buf[2 * i]; out[w++] = buf[2 * i + 1]; out[w++] = 1;
      out[w++] = buf[2 * (i + 1)]; out[w++] = buf[2 * (i + 1) + 1]; out[w++] = 1;
    }
    for (let i = 0; i < nPts; i++) {
      const j = i + 1 === nPts ? 0 : i + 1;
      const dx = buf[2 * j] - buf[2 * i], dy = buf[2 * j + 1] - buf[2 * i + 1], l = Math.hypot(dx, dy);
      kagEnx[i] = l > 1e-6 ? (outSign * dy) / l : 0;
      kagEny[i] = l > 1e-6 ? (-outSign * dx) / l : 0;
    }
    const miterOff = (a, b, e) => {
      let nx = kagEnx[a] + kagEnx[b], ny = kagEny[a] + kagEny[b];
      const l = Math.hypot(nx, ny);
      if (l <= 1e-5) return [kagEnx[e] * aaPx, kagEny[e] * aaPx];
      const m = Math.min(1.6, 1 / Math.max(0.4, (nx * kagEnx[e] + ny * kagEny[e]) / l));
      return [(nx / l) * aaPx * m, (ny / l) * aaPx * m];
    };
    for (let i = 0; i < nPts; i++) {
      const j = i + 1 === nPts ? 0 : i + 1, pi = i === 0 ? nPts - 1 : i - 1;
      const [nxi, nyi] = miterOff(pi, i, i), [nxj, nyj] = miterOff(i, j, i);
      const ax = buf[2 * i], ay = buf[2 * i + 1], bx = buf[2 * j], by = buf[2 * j + 1];
      out[w++] = ax; out[w++] = ay; out[w++] = 1;
      out[w++] = bx; out[w++] = by; out[w++] = 1;
      out[w++] = bx + nxj; out[w++] = by + nyj; out[w++] = 0;
      out[w++] = ax; out[w++] = ay; out[w++] = 1;
      out[w++] = bx + nxj; out[w++] = by + nyj; out[w++] = 0;
      out[w++] = ax + nxi; out[w++] = ay + nyi; out[w++] = 0;
    }
    dst.len = w;
  };
  const makeLayer = () => ({ buf: new Float32Array(512), len: 0 });
  const cells = kagCellPool;
  for (const c of cells.values()) c.halo.len = c.rim.len = c.body.len = 0;
  const cellOf = (k) => {
    let c = cells.get(k);
    if (!c) cells.set(k, (c = { halo: makeLayer(), rim: makeLayer(), body: makeLayer() }));
    return c;
  };
  const NP = P.length;
  const ord2 = kagCells.lay(P, nls, cmax, hyp, G, W, H, scaleE, kagMinPx, kagBendMul, cellOf, pushPolyBuf);
  const drawList = [];
  let totalFloats = 0;
  const enqueueCl = (cl, q) => {
    for (const [layer, col] of [[cl.halo, gCol], [cl.rim, q.rimLin], [cl.body, q.colLin]]) {
      if (layer.len) { drawList.push([layer, col]); totalFloats += layer.len; }
    }
  };
  for (let i = 0; i < NP; i++) { const cl = cells.get(1024 + i); if (cl) enqueueCl(cl, P[i]); }
  for (let oi = 0; oi < ord2.length; oi++) { const i = ord2[oi], cl = cells.get(2048 + i); if (cl) enqueueCl(cl, P[i]); }
  if (totalFloats > 0) {
    ctx.ensureKagomeCap(totalFloats);
    const kagomeVtxBuf = ctx.kagomeVtxBuf;
    let off = 0;
    const ranges = new Array(drawList.length);
    for (let di = 0; di < drawList.length; di++) {
      const [layer, col] = drawList[di];
      kagomeVtxBuf.set(layer.buf.subarray(0, layer.len), off);
      ranges[di] = [off / 3, layer.len / 3, col];
      off += layer.len;
    }
    uploadSubBuf(gl, kagomeVbo, kagomeVtxBuf, off);
    bindChartProgram(ctx, frame, kagomePolyP, kagomeVao);
    for (let di = 0; di < ranges.length; di++) {
      const [firstV, countV, col] = ranges[di];
      gl.uniform4f(kagomePolyP.u.uColor, col[0], col[1], col[2], 1.0);
      gl.drawArrays(gl.TRIANGLES, firstV, countV);
    }
  }
  for (let gi = 0; gi < P.length; gi++) {
    const q = P[gi];
    if (!q.g.on || !q.any) continue;
    drawWeavePass(ctx, frame, q.g.lines, 2.3, [[2.3, eGlowAdd, hiCol, hiCol[3]], [1.34, eRimAdd, q.rimLin, 1], [1, 0, q.colLin, 1]]);
  }
}

function drawWeaveLayer(ctx, frame) {
  if (!frame.weave || !frame.weave.length) return;
  if (!frame.woven) drawPlainWeaveLayer(ctx, frame);
  else drawKagomeWeaveLayer(ctx, frame);
}

// ---- 6. Chainmail ribbons, fills, and collapsed dots ----

function drawRibbonBatchPass(ctx, frame, poly, entry, geom, instCount, vbo, byteOff, minAdd, mulAdd, r, g, b, a, thin = 0) {
  const { gl, dotP, ribbonP } = ctx;
  const { ribbon, zWmax, isEuclid } = frame;
  const progObj = entry.collapsed ? dotP : ribbonP;
  if (entry.collapsed) ctx.bindDotInstAttrib(vbo, byteOff);
  else ctx.bindInstAttrib(geom, vbo, byteOff);
  bindChartProgram(ctx, frame, progObj, null, isEuclid, frame.chartRpx, !!poly.open);
  gl.uniform1f(progObj.u.uRib2, (poly.rib || ribbon) * 2);
  gl.uniform1f(progObj.u.uWmax, ctx.ribbonWmax(poly, zWmax));
  if (entry.collapsed) {
    gl.uniform3f(progObj.u.uPt, entry.pt[0], entry.pt[1], entry.pt[2]);
  } else if (progObj.u.uCenterPt !== undefined && progObj.u.uCenterPt !== null) {
    const cp = entry.centerPt || DEFAULT_CENTER_PT;
    gl.uniform3f(progObj.u.uCenterPt, cp[0], cp[1], cp[2]);
  }
  gl.uniform2f(progObj.u.uPass, minAdd * (frame.pen || 1), mulAdd);
  if (progObj.u.uThin) gl.uniform1f(progObj.u.uThin, thin === 3 ? 3 : (poly.fine ? thin : 0));
  gl.uniform4f(progObj.u.uColor, r, g, b, a);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, entry.collapsed ? 4 : geom.vertCount, instCount);
}

function drawCuspHorodisks(ctx, frame, fillStrands, f, colLin, cullPxMin) {
  const { isEuclid, isDisc, isUhp, isKlein, G, W, H, sceneIdeal, useCull } = frame;
  if (isEuclid || !sceneIdeal || !sceneIdeal.length || !ctx.cuspFillP) return;
  if (G && G.chartId === RADIAL_ID) return;                  // (a horodisc is a round disc in Poincare's and in Klein's alone)
  let cuspE = 0;
  for (let fi = 0; fi < fillStrands.length; fi++) {
    const e = fillStrands[fi].poly.cuspE;
    if (e > 0) cuspE = cuspE > 0 ? Math.max(cuspE, e) : e;
  }
  if (!(cuspE > 0)) return;
  let capCount = 0;
  for (let i = 0; i < sceneIdeal.length; i++) if (sceneIdeal[i].f === f) capCount++;
  if (!capCount) return;
  const { gl, cuspFillP, funnelVbo, funnelVao } = ctx;
  ctx.ensureFunnelCap(capCount * 16);
  const buf = ctx.funnelBuf;
  let count = 0;
  const invE = 1 / cuspE;
  for (let i = 0; i < sceneIdeal.length; i++) {
    const item = sceneIdeal[i];
    if (item.f !== f || !item.X) continue;
    const x0 = item.X[0] * invE, x1 = item.X[1] * invE, x2 = item.X[2] * invE;
    if (useCull) {
      if (isDisc) {
        const rPx = G.Rpx / (1 + x2);
        if (rPx < cullPxMin * 0.5) continue;
        const sx = G.cx + rPx * x0, sy = G.cy - rPx * x1;
        if (sx + rPx < -24 || sx - rPx > W + 24 || sy + rPx < -24 || sy - rPx > H + 24) continue;
      } else if (isKlein) {
        const d2 = 1 + x2 * x2, rPx = G.Rpx / Math.sqrt(d2);
        if (rPx < cullPxMin * 0.5) continue;
        const k = G.Rpx * (x2 / d2), sx = G.cx + k * x0, sy = G.cy - k * x1;
        if (sx + rPx < -24 || sx - rPx > W + 24 || sy + rPx < -24 || sy - rPx > H + 24) continue;
      } else if (isUhp) {
        const rx = G.cosA * x0 - G.sinA * x1, ry = G.sinA * x0 + G.cosA * x1, a = x2 - ry;
        if (a > 1e-5) {
          const rPx = G.S / a;
          if (rPx < cullPxMin * 0.5) continue;
          const cxPx = G.cx + G.S * (rx / a);
          if (cxPx + rPx < -24 || cxPx - rPx > W + 24 || G.y0 - 2 * rPx > H + 24) continue;
        }
      }
    }
    const o = count * 16;
    buf[o] = x0; buf[o + 1] = x1; buf[o + 2] = x2; buf[o + 3] = 0;
    buf[o + 4] = 0; buf[o + 5] = 0; buf[o + 6] = 0; buf[o + 7] = 0;
    buf[o + 8] = 0; buf[o + 9] = 0; buf[o + 10] = 0; buf[o + 11] = 0;
    buf[o + 12] = colLin[0]; buf[o + 13] = colLin[1]; buf[o + 14] = colLin[2]; buf[o + 15] = 1;
    count++;
  }
  if (!count) return;
  uploadSubBuf(gl, funnelVbo, buf, count * 16);
  bindChartProgram(ctx, frame, cuspFillP, funnelVao, false, frame.chartRpx, true);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
}

function drawFillStrandList(ctx, frame, fillStrands, f, baseList, extraList, totalAt, colLin, cullPxMin, flipFilter = 0, highCount = 0, cosetFilter = -1) {
  if (!fillStrands.length) return;
  if (flipFilter >= 0 && cosetFilter <= 0) drawCuspHorodisks(ctx, frame, fillStrands, f, colLin, cullPxMin);
  const { gl, commaP, instVbo } = ctx;
  const { W, H, G, isEuclid, isDisc, isUhp, scaleE } = frame;
  // The smooth edges still need their transforms after the fill. The fill
  // list includes low-detail and differently culled copies. Keep its upload
  // beyond the high-detail edges already in the shared instance buffer.
  const byteOff = highCount * 36;
  ctx.ensureInstCap(highCount + totalAt);
  const instBuf = ctx.instBuf;
  bindChartProgram(ctx, frame, commaP);
  gl.uniform4f(commaP.u.uColor, colLin[0], colLin[1], colLin[2], 1.0);
  for (let fi = 0; fi < fillStrands.length; fi++) {
    const { poly, entry, cullReach } = fillStrands[fi];
    setFadeZUniform(gl, commaP.u.uFadeZ, isEuclid, G, frame.sceneR, !!(poly && (poly.open || poly.half > 0)));
    const euPad = isEuclid ? scaleE * entry.maxExtent + 20 : 0;
    const cullPad = 24;
    let count = 0;
    for (let li = 0; li < 2; li++) {
      const list = li === 0 ? baseList : extraList;
      if (!list || !list.length) continue;
      for (let i = 0; i < list.length; i++) {
        const c = list[i], T = c.T;
        if (flipFilter && ((T[0] * T[4] - T[1] * T[3] < 0) ? -1 : 1) !== flipFilter) continue;
        if (cosetFilter >= 0 && (c.coset ?? 0) !== cosetFilter) continue;
        if (isEuclid) {
          if (c.p) {
            const px = G.cx + scaleE * c.p[0], py = G.cy - scaleE * c.p[1];
            if (px + euPad < 0 || px - euPad > W || py + euPad < 0 || py - euPad > H) continue;
          }
        } else {
          if (cullHypBall(frame, entry, T, 0.92, cullPad) < 0) continue;
          const sm = c.p ? (isDisc ? G.Rpx / (1 + c.p[2]) : scaleMax(G, c.p)) : G.Rpx;
          if (cullReach > 0 && c.p && cullReach * sm < cullPxMin) continue;
        }
        writeInstMat3(instBuf, count++, T, isUhp ? G : null);
      }
    }
    if (!count) continue;
    uploadSubBuf(gl, instVbo, instBuf, count * 9, byteOff);
    ctx.bindCommaInstAttrib(entry.slot, instVbo, byteOff);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, entry.slot.vertCount, count);
  }
}

function packStrandInstances(ctx, frame, sInfo, baseList, extraList, tinyBase, midBase, loBase, hiBase, allowStripLod, cullPxMin, hiPxMin, outCounts, flipFilter = 0, cosetFilter = -1) {
  const { cullReach, entry, poly } = sInfo;
  const { isEuclid, isDisc, isUhp, isKlein, scaleE, zWmax, levelGap, G, W, H } = frame;
  const { instBuf, loInstBuf, midInstBuf, tinyInstBuf } = ctx;
  let tinyCount = 0, midCount = 0, loCount = 0, hiCount = 0;
  const padWmax = ctx.strandWmaxPad(poly, zWmax);
  const euPad = isEuclid ? scaleE * entry.maxExtent + padWmax + 4 : 0;
  const cullPad = padWmax + 12;
  const useLodHere = allowStripLod && !entry.collapsed && !!(entry.tiny || entry.mid);
  const hasLevel = poly.level !== undefined && levelGap > 0;
  const levelCulled = (scalePx) => {
    if (!hasLevel) return false;
    const gapL = levelGap * scalePx;
    const every = gapL >= 7 ? 1 : gapL >= 3.5 ? 2 : gapL >= 1.75 ? 4 : 8;
    return poly.level % every !== 0;
  };

  for (let li = 0; li < 2; li++) {
    const list = li === 0 ? baseList : extraList;
    if (!list || !list.length) continue;
    for (let i = 0; i < list.length; i++) {
      const c = list[i], T = c.T;
      if (flipFilter && ((T[0] * T[4] - T[1] * T[3] < 0) ? -1 : 1) !== flipFilter) continue;
      if (cosetFilter >= 0 && (c.coset ?? 0) !== cosetFilter) continue;
      let bucket = 2;
      if (isEuclid) {
        if (levelCulled(scaleE)) continue;
        if (c.p) {
          const px = G.cx + scaleE * c.p[0], py = G.cy - scaleE * c.p[1];
          if (px + euPad < 0 || px - euPad > W || py + euPad < 0 || py - euPad > H) continue;
        }
        bucket = entry.hi && scaleE >= 10 ? 3 : 2;
      } else {
        const k0 = cullHypBall(frame, entry, T, 1.04, cullPad);
        if (k0 < 0) continue;
        const sm = c.p ? (isDisc ? G.Rpx / (1 + c.p[2]) : scaleMax(G, c.p)) : G.Rpx;
        if (levelCulled(sm)) continue;
        if (cullReach > 0 && c.p && cullReach * sm < cullPxMin) continue;
        const sLod = isKlein && c.p ? G.Rpx / (c.p[2] * Math.sqrt(Math.max(1, c.p[2]))) : sm;
        if (entry.hi && (!c.p || entry.hiFactor * sLod >= hiPxMin)) bucket = 3;
        else if (useLodHere) {
          const radPx = (k0 > 0 ? k0 : sm) * entry.sinhMaxR;
          if (entry.tiny && radPx <= 12) bucket = 0;
          else if (entry.mid && radPx <= 36) bucket = 1;
        }
      }
      const matG = isUhp ? G : null;
      if (bucket === 3) writeInstMat3(instBuf, hiBase + hiCount++, T, matG);
      else if (bucket === 2) writeInstMat3(loInstBuf, loBase + loCount++, T, matG);
      else if (bucket === 1) writeInstMat3(midInstBuf, midBase + midCount++, T, matG);
      else writeInstMat3(tinyInstBuf, tinyBase + tinyCount++, T, matG);
    }
  }
  outCounts.tinyCount = tinyCount; outCounts.midCount = midCount;
  outCounts.loCount = loCount; outCounts.hiCount = hiCount;
}

function runRibbonPassList(ctx, frame, batches, wantLook, minAdd, mulAdd, r, g, b, a, thin = 0) {
  for (let bi = 0; bi < batches.length; bi++) {
    const bInfo = batches[bi];
    if (wantLook && bInfo.look !== wantLook) continue;
    drawRibbonBatchPass(ctx, frame, bInfo.poly, bInfo.entry, bInfo.geom, bInfo.instCount, bInfo.vbo, bInfo.byteOff, minAdd, mulAdd, r, g, b, a, thin);
  }
}

export function drawRibbonsLayer(ctx, frame) {
  const { collar, n, byF, collarByF = null, rimByF, isEuclid, lod, useBlur, colors, sharpLinear, edgeRgb, gRgb, dark, selC, litBands = selC, hiCol } = frame;
  if (!collar || !collar.length) return;
  const tileMode = !!(collarByF && collar.byTile);
  const activeByF = tileMode ? collarByF : byF;
  const activeRimByF = tileMode ? null : rimByF;
  const activeN = tileMode ? collar.length : n;
  const { gl, instVbo, loInstVbo, midInstVbo, tinyInstVbo, _strandCounts } = ctx;
  const cullPxMin = 0.9, hiPxMin = 1.8 + 2.4 * lod, allowStripLod = !isEuclid && (useBlur || lod > 0);
  const activeStrands = ctx._activeStrands || (ctx._activeStrands = []);
  const fillStrands = ctx._fillStrands || (ctx._fillStrands = []);
  const batches = ctx._batches || (ctx._batches = []);
  const tierBatches = ctx._tierBatches || (ctx._tierBatches = [[], [], [], []]);
  const tierTotals = ctx._tierTotals || (ctx._tierTotals = [0, 0, 0, 0]);
  const tierVbos = [tinyInstVbo, midInstVbo, loInstVbo, instVbo];
  const tierKeys = ['tiny', 'mid', 'lo', 'hi'];

  for (let f = activeN - 1; f >= 0; f--) {
    const got = collar[f];
    if (!got) continue;
    const strands = got.strands ? got : [got];
    const baseList = activeByF[f] || [], extraList = activeRimByF ? activeRimByF[f] : null;
    const totalAt = baseList.length + (extraList ? extraList.length : 0);
    if (!totalAt) continue;

    activeStrands.length = 0;
    fillStrands.length = 0;
    for (let si = 0; si < strands.length; si++) {
      const poly = strands[si];
      const minLen = got.strands && poly && poly.open ? 2 : 3;
      if (!poly || poly.length < minLen) continue;
      const look = poly.look || 'mail';
      if (look === 'edge' && frame.noLines) continue;   // (they are in a field of their own: drawLineField)
      if (look === 'fill') {
        const entry = ctx.getFillPolyEntry(poly, isEuclid);
        if (!entry.slot) continue;
        const reach = Number.isFinite(poly.reach) ? poly.reach : got.reach;
        const isOpenFill = !!(poly.open || poly.half > 0);
        fillStrands.push({ poly, entry, cullReach: !isEuclid ? (isOpenFill ? entry.maxExtent : (Number.isFinite(reach) ? 2.0 * Math.exp(reach) : entry.maxExtent)) : 0 });
        continue;
      }
      const entry = ctx.getPolyEntry(poly, isEuclid);
      if (entry.collapsed && poly.level !== undefined) continue;
      const reach = Number.isFinite(poly.reach) ? poly.reach : got.reach;
      const cullReach = !isEuclid ? (poly.open ? entry.maxExtent : (Number.isFinite(reach) ? 2.0 * Math.exp(reach) : entry.maxExtent)) : 0;
      activeStrands.push({ poly, entry, cullReach, look });
    }
    if (!activeStrands.length && !fillStrands.length) continue;

    const fallbackCol = colors[f % Math.max(1, colors.length)] || '#0072B2';
    const colRgb = parseHexRgb(fallbackCol);
    const colLin = toColor3(colRgb, sharpLinear);
    const borderLin = toColor3(mixRgb(colRgb, edgeRgb, 0.62), sharpLinear);
    // (the faint outline of each piece, under the prints of figures, is as bright here as in the atlas of domain-gl.js,
    // which mixes light: by the stored values its colour changed at once wherever the one painter gave way to the other)
    const outlineInk = (rgb) => (sharpLinear ? [...toColor3(rgb, true), OUTLINE_STRENGTH] : inkAsInLight(rgb, OUTLINE_STRENGTH, gRgb, dark));
    const flipHex = got.flipColor || null;
    const cosetCols = Array.isArray(got.cosetColors) && got.cosetColors.length ? got.cosetColors : null;

    const runGroup = (groupActive, groupFill, flipFilter, cosetFilter, hex) => {
      const rgb = parseHexRgb(hex);
      const cLin = toColor3(rgb, sharpLinear);
      const bLin = toColor3(mixRgb(rgb, edgeRgb, 0.62), sharpLinear);
      if (!groupActive.length) {
        drawFillStrandList(ctx, frame, groupFill, f, baseList, extraList, totalAt, cLin, cullPxMin, flipFilter, 0, cosetFilter);
        return;
      }
      ctx.ensureInstCap((groupActive.length + (groupFill.length ? 1 : 0)) * totalAt);
      for (let t = 0; t < 4; t++) { tierBatches[t].length = 0; tierTotals[t] = 0; }
      for (let si = 0; si < groupActive.length; si++) {
        const sInfo = groupActive[si];
        packStrandInstances(ctx, frame, sInfo, baseList, extraList, tierTotals[0], tierTotals[1], tierTotals[2], tierTotals[3], allowStripLod, cullPxMin, hiPxMin, _strandCounts, flipFilter, cosetFilter);
        const counts = [_strandCounts.tinyCount, _strandCounts.midCount, _strandCounts.loCount, _strandCounts.hiCount];
        for (let t = 0; t < 4; t++) {
          const cnt = counts[t];
          if (!cnt) continue;
          tierBatches[t].push({ poly: sInfo.poly, entry: sInfo.entry, look: sInfo.look, geom: sInfo.entry[tierKeys[t]], instCount: cnt, vbo: tierVbos[t], byteOff: tierTotals[t] * 36 });
          tierTotals[t] += cnt;
        }
      }
      if (!tierTotals[0] && !tierTotals[1] && !tierTotals[2] && !tierTotals[3]) {
        if (groupFill.length) drawFillStrandList(ctx, frame, groupFill, f, baseList, extraList, totalAt, cLin, cullPxMin, flipFilter, 0, cosetFilter);
        return;
      }
      const bufs = [ctx.tinyInstBuf, ctx.midInstBuf, ctx.loInstBuf, ctx.instBuf];
      batches.length = 0;
      for (let t = 0; t < 4; t++) {
        if (!tierTotals[t]) continue;
        uploadSubBuf(gl, tierVbos[t], bufs[t], tierTotals[t] * 9);
        for (let bi = 0; bi < tierBatches[t].length; bi++) batches.push(tierBatches[t][bi]);
      }
      if (!tileMode && litBands.has(f)) {
        runRibbonPassList(ctx, frame, batches, 'mail', 4.0, 0.9, hiCol[0], hiCol[1], hiCol[2], hiCol[3]);
        runRibbonPassList(ctx, frame, batches, 'edge', 5.0, 0.0, hiCol[0], hiCol[1], hiCol[2], hiCol[3]);
        runRibbonPassList(ctx, frame, batches, 'plain', 4.0, 0.0, hiCol[0], hiCol[1], hiCol[2], hiCol[3]);
      }
      if (groupFill.length) drawFillStrandList(ctx, frame, groupFill, f, baseList, extraList, totalAt, cLin, cullPxMin, flipFilter, tierTotals[3], cosetFilter);
      runRibbonPassList(ctx, frame, batches, 'mail', 1.1, 0.34, bLin[0], bLin[1], bLin[2], 1.0, 1);
      const eInk = got.outlineOnly ? outlineInk(mixRgb(rgb, edgeRgb, 0.62)) : [bLin[0], bLin[1], bLin[2], 1.0];
      runRibbonPassList(ctx, frame, batches, 'edge', 0.0, 0.0, eInk[0], eInk[1], eInk[2], eInk[3], 3);
      runRibbonPassList(ctx, frame, batches, 'mail', 0.0, 0.0, cLin[0], cLin[1], cLin[2], 1.0, 2);
      runRibbonPassList(ctx, frame, batches, 'plain', 0.0, 0.0, cLin[0], cLin[1], cLin[2], 1.0, 0);
    };

    const hasStrandCols = activeStrands.some((s) => s.poly.color || s.poly.flipColor)
      || fillStrands.some((s) => s.poly.color || s.poly.flipColor);

    if (cosetCols) {
      for (let ci = 0; ci < cosetCols.length; ci++) {
        runGroup(activeStrands, fillStrands, 0, ci, cosetCols[ci]);
      }
    } else if (hasStrandCols) {
      const groups = new Map();
      const pushTo = (ff, hex, isFill, sInfo) => {
        const key = `${ff}:${hex}`;
        let g = groups.get(key);
        if (!g) groups.set(key, (g = { ff, hex, active: [], fill: [] }));
        (isFill ? g.fill : g.active).push(sInfo);
      };
      const addList = (list, isFill) => {
        for (let si = 0; si < list.length; si++) {
          const sInfo = list[si], p = sInfo.poly;
          const uCol = p.color || fallbackCol;
          const fCol = p.flipColor || flipHex || null;
          if (fCol && fCol !== uCol) {
            pushTo(1, uCol, isFill, sInfo);
            pushTo(-1, fCol, isFill, sInfo);
          } else {
            pushTo(0, uCol, isFill, sInfo);
          }
        }
      };
      addList(fillStrands, true);
      addList(activeStrands, false);
      for (const g of groups.values()) runGroup(g.active, g.fill, g.ff, -1, g.hex);
    } else if (!flipHex) {
      runGroup(activeStrands, fillStrands, 0, -1, fallbackCol);
    } else {
      runGroup(activeStrands, fillStrands, 1, -1, fallbackCol);
      runGroup(activeStrands, fillStrands, -1, -1, flipHex);
    }
  }
}

/** One strand's strips for a field, as fine as there are, whatever the size: the field is laid once, and looked at from every distance. */
function layFieldStrips(ctx, frame, progObj, f, poly, reach, flipFilter = 0, cosetFilter = -1) {
  const { gl, instVbo, _strandCounts } = ctx, baseList = frame.byF[f] || [], extraList = frame.rimByF ? frame.rimByF[f] : null;
  const total = baseList.length + (extraList ? extraList.length : 0), entry = ctx.getPolyEntry(poly, false);
  if (!total || (entry.collapsed && !progObj.dot)) return;
  ctx.ensureInstCap(total);
  packStrandInstances(ctx, frame, { entry, poly, cullReach: 0 }, baseList, extraList, 0, 0, 0, 0, false, 0, 0, _strandCounts, flipFilter, cosetFilter);
  const fine = _strandCounts.hiCount > 0, count = fine ? _strandCounts.hiCount : _strandCounts.loCount;
  if (!count) return;
  const prog = entry.collapsed ? progObj.dot : progObj.strip, geom = fine ? entry.hi : entry.lo;
  uploadSubBuf(gl, instVbo, fine ? ctx.instBuf : ctx.loInstBuf, count * 9);
  if (entry.collapsed) ctx.bindDotInstAttrib(instVbo, 0); else ctx.bindInstAttrib(geom, instVbo, 0);
  bindChartProgram(ctx, frame, prog, null, false, frame.chartRpx, true);
  gl.uniform1f(prog.u.uReach, reach);
  if (entry.collapsed) gl.uniform3f(prog.u.uPt, entry.pt[0], entry.pt[1], entry.pt[2]);
  if (progObj.tell) progObj.tell(prog);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, entry.collapsed ? 4 : geom.vertCount, count);
}
const strandsOf = (got) => (got.strands ? got : [got]);

/**
 * The bands as a field, in place of a picture: for each of `feats` (four at most), in a channel of its own, how far
 * every place lies from the nearest band of that feature, in the plane's own unit (BAND_FIELD_FS). The picture it goes
 * into has been cleared to a distance nothing is at.
 */
function drawBandField(ctx, frame, feats) {
  const { gl, bandFieldP, bandDotP } = ctx, progs = { strip: bandFieldP, dot: bandDotP };
  gl.enable(gl.BLEND);
  gl.blendEquation(gl.MIN);
  for (let ch = 0; ch < Math.min(4, feats.length); ch++) {
    const { f, reach } = feats[ch];
    gl.colorMask(ch === 0, ch === 1, ch === 2, ch === 3);
    for (const poly of strandsOf(frame.collar[f])) layFieldStrips(ctx, frame, progs, f, poly, reach);
  }
  gl.colorMask(true, true, true, true);
  gl.blendEquation(gl.FUNC_ADD);
}

/**
 * The thin lines of a print (the pieces' faint outlines, the pebbles' rims) as a field: the way to the nearest of them
 * (LINE_FIELD_FS), or with `ink` the colour they have there, laid in the order and at the strength drawRibbonsLayer has.
 * Into a picture with a depth buffer, which the first of the two passes leaves for the second.
 */
function drawLineField(ctx, frame, { reach, ink }) {
  const { gl, lineFieldP } = ctx, { collar, n, colors, edgeRgb, sharpLinear } = frame;
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(ink ? gl.LEQUAL : gl.LESS);
  gl.depthMask(!ink);
  if (ink) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); } else gl.disable(gl.BLEND);
  for (let f = n - 1; f >= 0; f--) {
    const got = collar[f];
    if (!got) continue;
    const a = got.outlineOnly ? OUTLINE_STRENGTH : 1;
    const flipHex = got.flipColor || null;
    const cosetCols = Array.isArray(got.cosetColors) && got.cosetColors.length ? got.cosetColors : null;
    const runEdge = (poly, hex, flipFilter, cosetFilter) => {
      const c = ink ? toColor3(mixRgb(parseHexRgb(hex), edgeRgb, 0.62), sharpLinear) : [0, 0, 0];
      const progs = { strip: lineFieldP, tell: ({ u }) => { gl.uniform4f(u.uInk, a * c[0], a * c[1], a * c[2], ink ? a : 0); gl.uniform1f(u.uNear, ink ? LINE_NEAR : 0); } };
      layFieldStrips(ctx, frame, progs, f, poly, reach, flipFilter, cosetFilter);
    };
    for (const poly of strandsOf(got)) {
      if (!poly || poly.look !== 'edge') continue;
      if (cosetCols) {
        for (let ci = 0; ci < cosetCols.length; ci++) runEdge(poly, cosetCols[ci], 0, ci);
      } else {
        const uCol = poly.color || colors[f];
        const fCol = poly.flipColor || flipHex || null;
        if (fCol && fCol !== uCol) {
          runEdge(poly, uCol, 1, -1);
          runEdge(poly, fCol, -1, -1);
        } else {
          runEdge(poly, uCol, 0, -1);
        }
      }
    }
  }
  gl.depthMask(true);
  gl.depthFunc(gl.LESS);
  gl.disable(gl.DEPTH_TEST);
}

// ---- 7. Open funnel cuffs ----

function drawFunnelCuffsLayer(ctx, frame, funnelCount) {
  if (!(funnelCount > 0)) return;
  const { gl, funnelCuffP, funnelVao } = ctx;
  const { G, hiCol } = frame;
  bindChartProgram(ctx, frame, funnelCuffP, funnelVao, false, G.Rpx);
  gl.uniform4f(funnelCuffP.u.uHiCol, hiCol[0], hiCol[1], hiCol[2], hiCol[3]);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, funnelCount);
}

// ---- 8. Analytic geodesic lines, crown segments, and ideal cusp dots ----

function writeLineTip(buf, o, rOff, lOff, tip) {
  if (tip && tip.r1 > 0) {
    const r0sq = tip.r0 * tip.r0, r1sq = tip.r1 * tip.r1;
    buf[o + rOff] = tip.x; buf[o + rOff + 1] = tip.y; buf[o + rOff + 2] = r0sq;
    buf[o + rOff + 3] = 1 / Math.max(1e-5, r1sq - r0sq);
    buf[o + lOff] = tip.least;
  } else {
    buf[o + rOff] = 0; buf[o + rOff + 1] = 0; buf[o + rOff + 2] = 0; buf[o + rOff + 3] = 0;
    buf[o + lOff] = 1;
  }
}

function drawLinesAndIdealLayer(ctx, frame) {
  if (!frame.drawLines) return;
  const {
    W, H, G, isEuclid, isEuclidRing, euclidGeom, isFluidMarks, isDisc, isUhp, isBand, isKlein, scaleE, chartScale,
    dark, sharpLinear, gRgb, gCol, hiCol, mirrorInk, inkLin,
    lines, segs, glides, ideal, selC, selK, useCull, pen,
  } = frame;
  const { gl, lineP, lineVbo, lineVao, lineStripVao, coneP, coneVbo, coneVao, _pA, _pB } = ctx;

  let lineCount = 0;
  let hasRingCircles = false;
  const pushLineInst = (n0, n1, n2, halfW, ax, ay, bx, by, col, dashOn, dashOff, isSeg, clipRim, tip0 = null, tip1 = null) => {
    ctx.ensureLineCap(lineCount + 1);
    const b = ctx.lineBuf, o = lineCount * LINE_FLOATS;
    b[o] = n0; b[o + 1] = n1; b[o + 2] = n2; b[o + 3] = halfW;
    b[o + 4] = ax; b[o + 5] = ay; b[o + 6] = bx; b[o + 7] = by;
    b[o + 8] = col[0]; b[o + 9] = col[1]; b[o + 10] = col[2]; b[o + 11] = col[3];
    b[o + 12] = dashOn; b[o + 13] = dashOff; b[o + 14] = isSeg; b[o + 15] = clipRim;
    writeLineTip(b, o, 16, 24, tip0);
    writeLineTip(b, o, 20, 25, tip1);
    if ((frame.fluidMarks || (isEuclidRing && isFluidMarks)) && !frame.generatorLine && (col === mirrorCol || col === transCol)) {
      frame.generatorLine = generatorLineSample(col === mirrorCol ? 'mirror' : 'translation', col,
        dark, sharpLinear, W, H, ax, ay, bx, by);
    }
    lineCount++;
  };

  const fluidRing = !!(isEuclidRing && (isFluidMarks || frame.fluidMarks));
  const halfWidth = frame.fluidMarks ? 0.55 : 0.65;
  const mirrorFallback = fluidRing ? mirrorInk4Fluid(dark) : mirrorInk4(dark, frame.fluidMarks && !isEuclid);
  const mirrorCol = toColor4Over(parseCssColor(mirrorInk, mirrorFallback), sharpLinear, gRgb, gCol);
  const transColBase = transInk4(dark, frame.fluidMarks || fluidRing);
  const transCol = toColor4Over([transColBase[0], transColBase[1], transColBase[2], transColBase[3]], sharpLinear, gRgb, gCol);
  const arrowInsts = [];
  const pushArrowRuns = (runs, size, col) => {
    const arrowOpts = { spacing: 85, minLen: 20, edgeMargin: 16 };
    const kind = isEuclid ? 'E' : 'H';
    const minSz = 1.1 * pen;
    for (let r = 0; r < runs.length; r++) {
      const placed = polylineArrowPlacements(runs[r], arrowOpts);
      for (let k = 0; k < placed.length; k++) {
        const pk = placed[k];
        const sz = markArrowSize(kind, isEuclidRing && euclidGeom ? euclidGeom : G, pk.x, pk.y, size, scaleE, minSz);
        if (sz > 0) arrowInsts.push({ x: pk.x, y: pk.y, r: sz, ang: pk.ang, col });
      }
    }
  };

  if (isEuclid && isEuclidRing && euclidGeom) {
    const Ge = euclidGeom;
    const ringHalf = Ge.ringHalf || DEFAULT_RING_HALF;
    const halfWMir = fluidRing ? 0.55 : 0.65;
    const halfWCr = fluidRing ? 0.55 : 0.625;
    const crossColE = toColor4Over(
      fluidRing
        ? (dark ? CROSS_COL_E_FLUID_DARK : CROSS_COL_E_FLUID_LIGHT)
        : (dark ? CROSS_COL_E_DARK : CROSS_COL_E_LIGHT),
      sharpLinear, gRgb, gCol,
    );
    const pushRingLine = (p, t, halfW, col, dashOn, dashOff) => {
      const tl = Math.hypot(t[0], t[1]) || 1, ux = t[0] / tl, uy = t[1] / tl;
      if (Math.abs(uy) < 1e-4) {
        const r = Ge.ringMid * Math.exp(Math.max(-6, Math.min(6, p[1] / Ge.ringKappa)));
        if (!(r >= 0.5)) return;
        let dOn = dashOn, dOff = dashOff;
        if (dOn > 0) {
          const per = dOn + dOff, circ = 2 * Math.PI * r;
          const sc = circ / (per * Math.max(1, Math.round(circ / per)));
          dOn *= sc; dOff *= sc;
        }
        pushLineInst(Ge.cx, Ge.cy, r, halfW, 0, Math.PI, 0, 0, col, dOn, dOff, 0, 0);
        pushLineInst(Ge.cx, Ge.cy, r, halfW, Math.PI, Math.PI, 0, 0, col, dOn, dOff, 0, 0);
        hasRingCircles = true;
        return;
      }
      const N = 64, big = 10;
      for (let i = 0; i < N; i++) {
        const s0 = -big + (2 * big * i) / N, s1 = -big + (2 * big * (i + 1)) / N;
        projectEuclidInto(Ge, [p[0] + ux * s0, p[1] + uy * s0, 1], _pA);
        projectEuclidInto(Ge, [p[0] + ux * s1, p[1] + uy * s1, 1], _pB);
        pushLineInst(0, 0, 0, halfW, _pA[0], _pA[1], _pB[0], _pB[1], col, dashOn, dashOff, 1, 0);
      }
    };
    if (lines) for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!l || !l.p || !l.t) continue;
      if (l.mirror) pushRingLine(l.p, l.t, halfWMir, mirrorCol, 0, 0);
      else if (l.cross) pushRingLine(l.p, l.t, halfWCr, crossColE, 7, 5);
      else if (l.trans) pushRingLine(l.p, l.t, fluidRing ? 0.575 : 0.65, transCol, 0, 0);
    }
    if (segs) for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      if (!Array.isArray(seg) || seg.length < 2) continue;
      const a = seg[0], b = seg[1], xm = 0.5 * (a[0] + b[0]);
      if (xm < -ringHalf - 1e-6 || xm >= ringHalf - 1e-6) continue;
      if (Math.abs(a[0] - b[0]) < 1e-4) {
        projectEuclidInto(Ge, a, _pA);
        projectEuclidInto(Ge, b, _pB);
        pushLineInst(0, 0, 0, halfWMir, _pA[0], _pA[1], _pB[0], _pB[1], mirrorCol, 0, 0, 1, 0);
      } else {
        const N = 16;
        for (let k = 0; k < N; k++) {
          const t0 = k / N, t1 = (k + 1) / N;
          projectEuclidInto(Ge, [a[0] + t0 * (b[0] - a[0]), a[1] + t0 * (b[1] - a[1]), 1], _pA);
          projectEuclidInto(Ge, [a[0] + t1 * (b[0] - a[0]), a[1] + t1 * (b[1] - a[1]), 1], _pB);
          pushLineInst(0, 0, 0, halfWMir, _pA[0], _pA[1], _pB[0], _pB[1], mirrorCol, 0, 0, 1, 0);
        }
      }
    }
    if (glides) for (let i = 0; i < glides.length; i++) {
      const g = glides[i];
      if (g && g.p && g.t) pushRingLine(g.p, g.t, halfWCr, crossColE, 7, 5);
    }
  } else if (isEuclid) {
    const big = Math.hypot(W, H) / Math.max(1e-6, scaleE) + 2;
    const halfDiag = 0.5 * Math.hypot(W, H) + 20, midX = 0.5 * W, midY = 0.5 * H;
    const crossColE = toColor4Over(dark ? CROSS_COL_E_DARK : CROSS_COL_E_LIGHT, sharpLinear, gRgb, gCol);
    const specE = euclidDashSpec(scaleE / Math.max(1e-6, frame.zoom || 1), false);
    const aSpecE = euclidArrowSpec(scaleE / Math.max(1e-6, frame.zoom || 1), 85);
    const eView = frame.view || frame.model?.st?.view || null;
    const eArrowG = { cx: G.cx, cy: G.cy, scaleE };
    const pushInfE = (l, halfW, col, dashOn, dashOff, withArrows = false) => {
      const px0 = G.cx + scaleE * l.p[0], py0 = G.cy - scaleE * l.p[1];
      const tl = Math.hypot(l.t[0], l.t[1]) || 1, tx = l.t[0] / tl, ty = -l.t[1] / tl;
      if (Math.abs((px0 - midX) * (-ty) + (py0 - midY) * tx) > halfDiag) return;
      const dx = scaleE * l.t[0] * big, dy = -scaleE * l.t[1] * big;
      const ax = px0 - dx, ay = py0 - dy, bx = px0 + dx, by = py0 + dy;
      const sEndA = dashOn > 0 ? euclidLineCoord(eView, l, l.p[0] - l.t[0] * big, l.p[1] - l.t[1] * big) : 0;
      const dashTip = dashOn > 0 ? { x: specE.periodE, y: specE.dashE, z: sEndA, w: scaleE } : null;
      pushLineInst(0, 0, 0, halfW, ax, ay, bx, by, col, dashOn, dashOff, 1, 0, dashTip);
      if (withArrows) {
        const seg = clipSegmentRect(ax, ay, bx, by, -12, -12, W + 12, H + 12);
        if (seg) {
          const minSz = 1.1 * pen;
          const placed = euclidLineArrowPlacements(eArrowG, eView, l, seg, aSpecE, {
            size: 6.2 * pen,
            sizeAt: (px, py) => markArrowSize('E', G, px, py, 6.2 * pen, scaleE, minSz),
          });
          for (let k = 0; k < placed.length; k++) {
            const pk = placed[k];
            arrowInsts.push({ x: pk.x, y: pk.y, r: pk.size, ang: pk.ang, col });
          }
        }
      }
    };
    if (lines) for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!l.p || !l.t) continue;
      if (l.mirror) pushInfE(l, 0.65 * pen, mirrorCol, 0, 0);
      else if (l.cross) pushInfE(l, 0.625 * pen, crossColE, 7 * pen, 5 * pen, true);
      else if (l.trans) pushInfE(l, (frame.fluidMarks ? 0.575 : 0.65) * pen, transCol, 0, 0, true);
    }
    if (segs) for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      if (Array.isArray(seg) && seg.length >= 2) {
        pushLineInst(0, 0, 0, 0.65 * pen, G.cx + scaleE * seg[0][0], G.cy - scaleE * seg[0][1], G.cx + scaleE * seg[1][0], G.cy - scaleE * seg[1][1], mirrorCol, 0, 0, 1, 0);
      }
    }
    if (glides) for (let i = 0; i < glides.length; i++) {
      const g = glides[i];
      if (g && g.p && g.t) pushInfE(g, 0.625 * pen, crossColE, 7 * pen, 5 * pen, true);
    }
  } else {
    const crossColH = toColor4Over(dark ? CROSS_COL_H_DARK : CROSS_COL_H_LIGHT, sharpLinear, gRgb, gCol);
    const arcColH = toColor4Over(dark ? ARC_COL_H_DARK : ARC_COL_H_LIGHT, sharpLinear, gRgb, gCol);
    const vTopUhp = (G.y0 + 8) / G.S;
    const baseHyp = hypBasePx(G);
    const hypAnchors = frame.scene && frame.model ? getHypLineAnchors(frame.scene, frame.model) : null;
    const emitHypLine = (rawN, halfW, col, dashOn, dashOff, dashTip = null) => {
      let n0 = rawN[0], n1 = rawN[1], n2 = rawN[2];
      const nn = Math.sqrt(n0 * n0 + n1 * n1 - n2 * n2);
      if (!(nn > 1e-9)) return;
      n0 /= nn; n1 /= nn; n2 /= nn;
      if (isUhp) {
        const rx = G.cosA * n0 - G.sinA * n1, ry = G.sinA * n0 + G.cosA * n1;
        n0 = rx; n1 = ry;
        const a = n2 - n1, b = n2 + n1;
        if (Math.abs(a) <= 1e-4) {
          if (Math.abs(n0) < 1e-6) return;
          const sg = n0 >= 0 ? 1 : -1;
          const uhpX = (v) => G.cx + G.S * ((b + a * v * v) / (n0 + sg * Math.sqrt(Math.max(0, 1 - a * a * v * v))));
          pushLineInst(n0, n1, n2, halfW, uhpX(0), G.y0, uhpX(vTopUhp), G.y0 - G.S * vTopUhp, col, dashOn, dashOff, 0, 1, dashTip);
          return;
        }
        const sx = G.cx + G.S * (n0 / a), rPx = G.S / Math.abs(a);
        if (sx + rPx < -10 || sx - rPx > W + 10 || rPx < 0.4) return;
        pushLineInst(n0, n1, n2, halfW, sx + rPx, G.y0, sx - rPx, G.y0, col, dashOn, dashOff, 0, 1, dashTip);
        return;
      }
      if (isBand) {
        if (bandLineScale(G, [n0, n1, n2])) pushLineInst(-n1, n0, n2, halfW, 0, 0, 0, 0, col, dashOn, dashOff, 0, 1, dashTip);
        return;
      }
      if (isKlein) {
        const h = Math.hypot(n0, n1);
        if (!(h > 1e-9)) return;
        const phi = Math.atan2(n1, n0), al = Math.acos(Math.max(-1, Math.min(1, n2 / h)));
        const ax = G.cx + G.Rpx * Math.cos(phi + al), ay = G.cy - G.Rpx * Math.sin(phi + al);
        const bx = G.cx + G.Rpx * Math.cos(phi - al), by = G.cy - G.Rpx * Math.sin(phi - al);
        if (useCull && !clipSegmentRect(ax, ay, bx, by, -16, -16, W + 16, H + 16)) return;
        pushLineInst(n0, n1, n2, halfW, ax, ay, bx, by, col, dashOn, dashOff, 0, 1, dashTip);
        return;
      }
      const L = discLine([n0, n1, n2], G.cx, G.cy, G.Rpx);
      if (!L) return;
      if (useCull) {
        if (Number.isFinite(L.R) && L.R < 1e7) {
          const px = Math.max(0, Math.min(W, L.Cx)), py = Math.max(0, Math.min(H, L.Cy));
          const fx = L.Cx < 0.5 * W ? W : 0, fy = L.Cy < 0.5 * H ? H : 0;
          if (Math.hypot(px - L.Cx, py - L.Cy) > L.R + 16 || Math.hypot(fx - L.Cx, fy - L.Cy) < L.R - 16) return;
        } else if (!clipSegmentRect(L.ax, L.ay, L.bx, L.by, -16, -16, W + 16, H + 16)) {
          return;
        }
      }
      pushLineInst(n0, n1, n2, halfW, L.ax, L.ay, L.bx, L.by, col, dashOn, dashOff, 0, 1, dashTip);
    };

    const pushHypArrows = (item, rawN, orient, size, col) => {
      const anc = hypAnchors && hypAnchors.get(item);
      if (anc) {
        const aSpec = hypArrowSpec(baseHyp, anc.stepL, 85);
        const { s0 } = hypLinePhase(rawN, anc.q, aSpec.periodH);
        const minSz = 1.1 * pen;
        const placed = hypLineArrowPlacements(G, { W, H, cx: G.cx, cy: G.cy, Rpx: G.Rpx, isUhp, isBand, isKlein }, rawN, orient, aSpec, s0, {
          size,
          sizeAt: (px, py) => markArrowSize('H', G, px, py, size, scaleE, minSz),
        });
        for (let k = 0; k < placed.length; k++) {
          const pk = placed[k];
          arrowInsts.push({ x: pk.x, y: pk.y, r: pk.size, ang: pk.ang, col });
        }
      } else {
        pushArrowRuns(hypLineScreenRuns(G, W, H, G.cx, G.cy, G.Rpx, isUhp, isKlein, rawN, orient), size, col);
      }
    };
    if (lines && lines.length) {
      const selList = [];
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        if (l.mirror) {
          if (selK && selK.has(l.c)) selList.push(l);
          else emitHypLine(l.n, halfWidth, mirrorCol, 0, 0);
        } else if (l.cross) {
          const sel = !!(selK && selK.has(l.c));
          if (sel) selList.push(l);
          else {
            const anc = hypAnchors && hypAnchors.get(l);
            const spec = hypDashSpec(baseHyp, anc ? anc.stepL : 0, false);
            const phaseH = anc ? hypLinePhase(l.n, anc.q, spec.periodH).phaseH : 0;
            emitHypLine(l.n, halfWidth, crossColH, 7, 5, { x: spec.periodH, y: spec.dashH, z: phaseH, w: 1 });
          }
          pushHypArrows(l, l.n, l.orient || 1, 6.0, sel ? hiCol : crossColH);
        } else if (l.trans) {
          const sel = !!(selK && selK.has(l.c));
          if (sel) selList.push(l);
          else emitHypLine(l.n, halfWidth, transCol, 0, 0);
          pushHypArrows(l, l.n, l.orient || 1, 6.2, sel ? hiCol : transCol);
        } else if (l.arc) {
          const anc = hypAnchors && hypAnchors.get(l);
          const spec = hypDashSpec(baseHyp, anc ? anc.stepL : 0, true);
          const phaseH = anc ? hypLinePhase(l.n, anc.q, spec.periodH).phaseH : 0;
          emitHypLine(l.n, 0.525, arcColH, 3, 5, { x: spec.periodH, y: spec.dashH, z: phaseH, w: 1 });
        }
      }
      for (let i = 0; i < selList.length; i++) {
        emitHypLine(selList[i].n, 3.0, hiCol, 0, 0);
        emitHypLine(selList[i].n, 0.65, selList[i].trans ? transCol : mirrorCol, 0, 0);
      }
    }
    if (!frame.marksOff && frame.funnels && frame.funnels.length) {
      const fColors = frame.colors;
      for (let i = 0; i < frame.funnels.length; i++) {
        const fn = frame.funnels[i];
        funnelView(G, fn.n, G.Rpx, funnelSeen);
        if (funnelSeen[0]) continue;
        const fcRgb = safeHexRgb(fColors && fColors[fn.f], gRgb);
        const fCol = toColor4Over([fcRgb[0], fcRgb[1], fcRgb[2], 0.9], sharpLinear, gRgb, gCol);
        pushHypArrows(fn, fn.n, fn.orient || 1, 6.2, fCol);
      }
    }

    if (segs && segs.length) {
      const FADE_LO = 1, FADE_HI = 3.2, SMALL = 4, FADE_LEVELS = 8, FADE_SCALE = Math.sqrt(FADE_LO / FADE_HI);
      const tipCache = new Map();
      const makeTip = (T) => {
        if (!T) return null;
        let cached = tipCache.get(T);
        if (cached !== undefined) return cached;
        const pt = projectIdeal(G, T);
        if (pt.atInf) { cached = { atInf: true, r1: 0 }; tipCache.set(T, cached); return cached; }
        const r1 = isDisc ? Math.sqrt((4 * G.Rpx * FADE_HI) / T[2]) : Math.sqrt(4 * pt.rad * FADE_HI);
        if (!(r1 > SMALL)) { cached = { atInf: false, r1: 0 }; tipCache.set(T, cached); return cached; }
        const least = r1 >= 2 * SMALL ? 0 : Math.round(FADE_LEVELS * (2 - r1 / SMALL)) / FADE_LEVELS;
        cached = { atInf: false, x: pt.x, y: pt.y, r0: r1 * FADE_SCALE, r1, least };
        tipCache.set(T, cached);
        return cached;
      };
      for (let i = 0; i < segs.length; i++) {
        const seg = segs[i], a = seg[0], b = seg[1], spread = seg[2], tips = seg[3];
        if (!isUhp && spread !== undefined && 4 * chartScale * spread <= FADE_LO) continue;
        projectInto(G, a, _pA);
        projectInto(G, b, _pB);
        let ax = _pA[0], ay = _pA[1], bx = _pB[0], by = _pB[1];
        if (!Number.isFinite(ax + ay + bx + by)) continue;
        if (useCull && Math.abs(ax - bx) < 0.35 && Math.abs(ay - by) < 0.35) continue;
        if (useCull && !isUhp && ((ax < -24 && bx < -24) || (ax > W + 24 && bx > W + 24) || (ay < -24 && by < -24) || (ay > H + 24 && by > H + 24))) continue;
        const tip0 = tips && tips.length > 0 ? makeTip(tips[0]) : null;
        const tip1 = tips && tips.length > 1 ? makeTip(tips[1]) : null;
        const hasAtInf = isUhp && ((tip0 && tip0.atInf) || (tip1 && tip1.atInf));
        if (!hasAtInf && spread !== undefined && 4 * chartScale * spread <= FADE_LO) continue;
        if (useCull && !hasAtInf && ((ax < -24 && bx < -24) || (ax > W + 24 && bx > W + 24) || (ay < -24 && by < -24) || (ay > H + 24 && by > H + 24))) continue;
        let n0 = a[1] * b[2] - a[2] * b[1], n1 = a[2] * b[0] - a[0] * b[2], n2 = -(a[0] * b[1] - a[1] * b[0]);
        const nn = Math.sqrt(n0 * n0 + n1 * n1 - n2 * n2);
        if (!(nn > 0)) continue;
        n0 /= nn; n1 /= nn; n2 /= nn;
        if (isUhp) {
          const rx = G.cosA * n0 - G.sinA * n1, ry = G.sinA * n0 + G.cosA * n1;
          n0 = rx; n1 = ry;
          const aU = n2 - n1;
          if (useCull && Math.abs(aU) > 1e-4) {
            const sxU = G.cx + G.S * (n0 / aU), rU = G.S / Math.abs(aU);
            if (sxU + rU < -10 || sxU - rU > W + 10 || rU < 0.3) continue;
          }
        }
        if (isBand) { const t = n0; n0 = -n1; n1 = t; }
        if (isUhp && Math.abs(n2 - n1) <= 1e-4 && (ay < -2000 || by < -2000)) {
          if (ay < -20 && by < -20) continue;
          if (ay < -20) { const t = (-20 - by) / (ay - by); ax = bx + t * (ax - bx); ay = -20; }
          else if (by < -20) { const t = (-20 - ay) / (by - ay); bx = ax + t * (bx - ax); by = -20; }
        }
        pushLineInst(n0, n1, n2, halfWidth, ax, ay, bx, by, mirrorCol, 0, 0, 1, 1, tip0, tip1);
      }
    }
  }

  if (lineCount || arrowInsts.length) frame.submitted = true;
  if (lineCount > 0) {
    const useArcStrip = (!isEuclid && !isKlein) || hasRingCircles;
    uploadSubBuf(gl, lineVbo, ctx.lineBuf, lineCount * LINE_FLOATS);
    bindChartProgram(ctx, frame, lineP, useArcStrip ? lineStripVao : lineVao);
    if (lineP.u.uArcStrip) gl.uniform1f(lineP.u.uArcStrip, useArcStrip ? 1.0 : 0.0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, useArcStrip ? LINE_STRIP_VERTS : 4, lineCount);
  }

  if (arrowInsts.length > 0) {
    ctx.ensureConeCap(arrowInsts.length);
    const coneBuf = ctx.coneBuf;
    for (let i = 0; i < arrowInsts.length; i++) {
      const a = arrowInsts[i];
      writeConeInst(coneBuf, i, a.x, a.y, a.r, 0, a.col, ZERO4, -1, a.ang);
    }
    uploadSubBuf(gl, coneVbo, coneBuf, arrowInsts.length * CONE_FLOATS);
    bindChartProgram(ctx, frame, coneP, coneVao, frame.fluidMarks && isEuclid);
    if (coneP.u.uClipRim) gl.uniform1f(coneP.u.uClipRim, isEuclidRing ? 0.0 : 1.0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, arrowInsts.length);
  }

  if (!isEuclid && ideal && ideal.length) {
    const hiCuspCol = toColor4Over(dark ? HI_CUSP_DARK : HI_CUSP_LIGHT, sharpLinear, gRgb, gCol);
    let hiCount = 0;
    const inkItems = [], cuspArrows = [];
    for (let i = 0; i < ideal.length; i++) {
      const c = ideal[i], pt = projectIdeal(G, c.X);
      if (pt.atInf || pt.rad < 2.5) continue;
      if (useCull) {
        const x0 = isBand && G.upright ? G.xLeft : 0, x1 = isBand && G.upright ? G.xRight : W;
        const y0 = isBand ? G.yTop : 0, y1 = isUhp || isBand ? G.y0 : H;
        if (pt.x < x0 - 32 || pt.x > x1 + 32 || pt.y < y0 - 32 || pt.y > y1 + 32) continue;
      }
      const on = selC.has(c.f);
      if (on) hiCount++;
      inkItems.push(pt.x, pt.y, Math.max(1.3, Math.min(3.6, 0.2 * pt.rad)), on ? 1 : 0);
      if (!frame.marksOff && pt.rad >= 5) {
        let ix = 0, iy = -1;
        if (isBand) {
          if (G.upright) { ix = pt.up; iy = 0; }
          else iy = pt.up;
        } else if (!isUhp) {
          const dx = G.cx - pt.x, dy = G.cy - pt.y, d = Math.hypot(dx, dy);
          if (d > 1e-3) { ix = dx / d; iy = dy / d; }
        }
        const ca = cuspArcParams(pt.x, pt.y, ix, iy, pt.rad, false);
        if (ca) cuspArrows.push(ca, Math.atan2(-iy, -ix));
      }
    }
    const totalDots = hiCount + (inkItems.length >> 2) + cuspArrows.length;
    if (totalDots > 0) {
      ctx.ensureConeCap(totalDots);
      const coneBuf = ctx.coneBuf;
      let cnt = 0;
      if (hiCount > 0) {
        for (let i = 0; i < inkItems.length; i += 4) {
          if (inkItems[i + 3]) writeConeInst(coneBuf, cnt++, inkItems[i], inkItems[i + 1], inkItems[i + 2] + 2.6, 0, hiCuspCol, ZERO4);
        }
      }
      const ink4 = [inkLin[0], inkLin[1], inkLin[2], 1];
      const cuspArrow4 = [inkLin[0], inkLin[1], inkLin[2], 0.82];
      for (let i = 0; i < inkItems.length; i += 4) {
        writeConeInst(coneBuf, cnt++, inkItems[i], inkItems[i + 1], inkItems[i + 2], 0, ink4, ZERO4);
      }
      for (let i = 0; i < cuspArrows.length; i += 2) {
        const ca = cuspArrows[i], base = cuspArrows[i + 1];
        writeConeInst(coneBuf, cnt++, ca.cx, ca.cy, ca.hR, 0, cuspArrow4, ZERO4, -2, base);
        writeConeInst(coneBuf, cnt++, ca.tipX, ca.tipY, 5.2, 0, cuspArrow4, ZERO4, -1, ca.tipAng);
      }
      frame.submitted = true;
      uploadSubBuf(gl, coneVbo, coneBuf, cnt * CONE_FLOATS);
      bindChartProgram(ctx, frame, coneP, coneVao, false);
      if (coneP.u.uClipRim) gl.uniform1f(coneP.u.uClipRim, 0.0);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, cnt);
    }
  }
}

// ---- 9. Cone-point & corner marks ----

function drawConesLayer(ctx, frame) {
  const { drawCones, cones, inkRgb, inkLin, sharpLinear, gRgb, gCol, orders, frames, mark, markUnit, colors, isEuclid, isEuclidRing, euclidGeom, isFluidMarks, G, pen, scaleE, W, H } = frame;
  if (!drawCones) return false;
  if (!cones || !cones.length) return true;
  const { gl, coneP, coneVbo, coneVao, _p3 } = ctx;

  const fluid = !!(frame.fluidMarks || (isEuclidRing && isFluidMarks));
  const outline = fluid && toColor4Over(frame.dark ? [12 / 255, 18 / 255, 17 / 255, 0.72] : [1, 1, 1, 0.78], sharpLinear, gRgb, gCol);
  const coneMarkCol = toColor4Over([inkRgb[0], inkRgb[1], inkRgb[2], fluid ? 0.85 : MARK_FADE], sharpLinear, gRgb, gCol);
  const ink4 = [inkLin[0], inkLin[1], inkLin[2], 1];
  const kRef = markRefScale(isEuclid ? 'E' : 'H', isEuclidRing && euclidGeom ? euclidGeom : G, scaleE);
  const ringHalf = euclidGeom?.ringHalf || DEFAULT_RING_HALF;
  ctx.ensureConeCap(fluid ? 2 * cones.length : cones.length);
  const coneBuf = ctx.coneBuf;
  let count = 0;
  const bigList = [];
  const ringDir = [1, 0];
  const shapeOf = (c, r) => {
    const nn = orders ? orders[c.f] : 0;
    if (!marked(nn) || r < MARK_SHAPE_MIN || !c.T) return [0, 0];
    if (isEuclidRing && euclidGeom) {
      const C = c.corner ? null : frames && frames[c.f];
      const c0 = C ? C[0] : 1, c3 = C ? C[3] : 0;
      ringDir[0] = c.T[0] * c0 + c.T[1] * c3;
      ringDir[1] = c.T[3] * c0 + c.T[4] * c3;
      return [nn, euclidMarkAngle(euclidGeom, c.p, ringDir)];
    }
    return [nn, isEuclid
      ? markAngle(false, c.T, c.corner ? null : frames && frames[c.f], c.p)
      : markAngleChart(G.chart, G.uhpAngle, c.T, c.corner ? null : frames && frames[c.f], c.p, !!G.upright, G.deep || null)];
  };
  const projectCone = (p) => {
    if (isEuclidRing && euclidGeom) {
      if (!p || p[0] < -ringHalf - 1e-6 || p[0] >= ringHalf - 1e-6) return false;
      projectEuclidInto(euclidGeom, p, _p3);
      return _p3[0] >= -24 && _p3[0] <= W + 24 && _p3[1] >= -24 && _p3[1] <= H + 24;
    }
    return projectPointCulled(ctx, frame, p, 20, 24, _p3);
  };
  for (let i = 0; i < cones.length; i++) {
    const c = cones[i];
    if ((c.port && !c.corner) || (c.corner && !(orders && marked(orders[c.f])))) continue;
    if (mark && mark.has(c.f)) { bigList.push(c); continue; }
    if (!projectCone(c.p)) continue;
    const u = (markUnit && markUnit[c.f]) || MARK_UNIT;
    const rRes = markLocalRadius(_p3[2], kRef, (mark ? 0.8 : 1) * u, { pen, maxR: mark ? 0.8 * MARK_MAX : MARK_MAX });
    if (!(rRes.alpha > 0)) continue;
    const rad = rRes.r;
    const [nn, ang] = shapeOf(c, rad);
    const fill = rRes.alpha < 0.99 ? [coneMarkCol[0], coneMarkCol[1], coneMarkCol[2], coneMarkCol[3] * rRes.alpha] : coneMarkCol;
    // Canvas strokes under the fill on fluid. Keep both in one instanced draw.
    if (fluid) {
      const outCol = rRes.alpha < 0.99 ? [outline[0], outline[1], outline[2], outline[3] * rRes.alpha] : outline;
      const outSw = Math.min(1.4, Math.max(0.35, rad * 0.38));
      writeConeInst(coneBuf, count++, _p3[0], _p3[1], rad, outSw, ZERO4, outCol, nn, ang);
    }
    writeConeInst(coneBuf, count++, _p3[0], _p3[1], rad, 0, fill, ZERO4, nn, ang);
  }
  for (let i = 0; i < bigList.length; i++) {
    const c = bigList[i];
    if (!projectCone(c.p)) continue;
    const u = (markUnit && markUnit[c.f]) || MARK_UNIT;
    const rRes = markLocalRadius(_p3[2], kRef, 1.3 * u, { pen, maxR: 8.5 });
    if (!(rRes.alpha > 0)) continue;
    const r2 = rRes.r;
    const fc = toColor3(safeHexRgb(colors[c.f], inkRgb), sharpLinear);
    const [nn, ang] = shapeOf(c, r2);
    const strokeCol = rRes.alpha < 0.99 ? [ink4[0], ink4[1], ink4[2], rRes.alpha] : ink4;
    writeConeInst(coneBuf, count++, _p3[0], _p3[1], r2, Math.max(0.4, r2 * 0.22), [fc[0], fc[1], fc[2], rRes.alpha], strokeCol, nn, ang);
  }
  if (count > 0) {
    frame.submitted = true;
    uploadSubBuf(gl, coneVbo, coneBuf, count * CONE_FLOATS);
    bindChartProgram(ctx, frame, coneP, coneVao);
    if (coneP.u.uClipRim) gl.uniform1f(coneP.u.uClipRim, isEuclidRing ? 0.0 : 1.0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
  }
  return true;
}

// ---- Scene orchestrator ----

export function renderSceneContent(ctx, params, fluidMarks = false) {
  const { gl } = ctx;
  const frame = ctx._frame;
  const isEuclid = params.isEuclid, G = params.G, sharpLinear = params.sharpLinear;
  // (a radial view, chart 5, radial-chart.js: a line there is neither the disc's arc nor Klein's chord, which is what
  //  this painter's lines, funnels and cusps' discs are drawn as. They are left to the 2D painter, which draws a line
  //  through its points; the strands, the fills, the figures and the cone marks go through proj() and are drawn here.)
  const radialView = !isEuclid && G && G.chartId === RADIAL_ID;
  const zoom = params.zoom ?? 1, scaleE = params.scaleE ?? 1, drawLines = params.drawLines !== false && !radialView;

  const gRgb = parseHexRgb(params.ground), gCol = fluidMarks ? null : toColor3(gRgb, sharpLinear);
  const edgeRgb = parseHexRgb(params.edge);
  const hiCol = toColor4Over(params.dark ? HI_DARK : HI_LIGHT, sharpLinear, gRgb, gCol);
  const inkRgb = safeHexRgb(params.ink, params.dark ? DEFAULT_INK_DARK : DEFAULT_INK_LIGHT);
  const inkLin = toColor3(inkRgb, sharpLinear);

  let rimByF = null;
  const rims = params.rims, n = params.n;
  if (rims && rims.length) {
    const buckets = ctx._rimByF;
    while (buckets.length < n) buckets.push([]);
    for (let i = 0; i < n; i++) buckets[i].length = 0;
    for (let i = 0; i < rims.length; i++) {
      const r = rims[i];
      if (r && r.f >= 0 && r.f < n) buckets[r.f].push(r);
    }
    rimByF = buckets;
  }

  Object.assign(frame, {
    W: params.W, H: params.H, targetW: params.targetW, targetH: params.targetH,
    fboDpr: params.fboDpr, G, isEuclid,
    isEuclidRing: !!(isEuclid && params.euclidChart === 'ring' && params.euclidGeom),
    euclidGeom: params.euclidGeom || null,
    isFluidMarks: !!params.isFluidMarks,
    isDisc: !isEuclid && G.chartId === 0, isUhp: !isEuclid && G.chartId === 1, isKlein: !isEuclid && G.chartId === 2, isBand: !isEuclid && G.chartId === BAND_ID,
    // (pen: what a pixel of the picture at zoom 1 is here. A wallpaper's zoom is a magnifying glass: at zoom 2 a band,
    // a mark and a mirror are twice as wide, and at a half, half, as they are in the atlas the other painter lays out,
    // so that nothing changes its size where a zoom goes from one painter to the other. Elsewhere a mark and a mirror
    // keep their pixels, and the widest band grows with the zoom and does not shrink with it)
    sharpLinear, pen: params.magnify && zoom > 0 ? zoom : 1, zWmax: params.wholeBands ? 1e4 : params.magnify && zoom > 0 ? zoom : Math.max(1, Number.isFinite(zoom) && zoom > 0 ? zoom : 1),
    chartScale: isEuclid ? scaleE : (G.chartId === 1 || G.chartId === BAND_ID ? G.S : G.Rpx), chartRpx: isEuclid ? scaleE : G.Rpx,
    gRgb, gCol, edgeRgb, hiCol, inkRgb, inkLin, rimByF,
    dark: params.dark, ribbon: params.ribbon, collar: params.collar, byF: params.byF, collarByF: params.collarByF || null,
    colors: params.colors, selC: params.selC, selK: params.selK, litBands: params.litBands || params.selC, n,
    cones: params.cones, mark: params.mark, mirrorInk: params.mirrorInk,
    funnels: params.funnels, orders: params.orders, frames: params.frames, markUnit: params.markUnit,
    lines: params.lines, segs: params.segs, glides: params.glides, ideal: params.ideal, sceneIdeal: params.sceneIdeal || params.ideal,
    weave: params.weave, woven: params.woven, gap: params.gap, levelGap: params.levelGap, commas: params.commas,
    scaleE, zoom, scene: params.scene || null, model: params.model || null, view: params.view || null,
    lod: params.lod || 0, sceneR: params.sceneR || 0,
    useBlur: !!params.useBlur, travel: params.travel || 0,
    fluidMarks, submitted: false, generatorLine: null,
    drawGround: !fluidMarks && params.drawGround !== false, drawCones: !!params.drawCones,
    drawLines, useCull: params.useCull !== false, noLines: !!params.noLines, marksOff: !!params.marksOff,
  });

  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  ctx._sceneRes.leftToCanvas = false;                        // (the record is kept between frames: said anew by each)
  if (params.bandField) { drawBandField(ctx, frame, params.bandField); return ctx._sceneRes; }
  if (params.lineField) { drawLineField(ctx, frame, params.lineField); return ctx._sceneRes; }
  drawGroundLayer(ctx, frame);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  if (fluidMarks) {
    // Only transparent ink above a separately rendered picture. Match the
    // Canvas order and count work actually submitted, even for empty scenes.
    drawConesLayer(ctx, frame);
    drawLinesAndIdealLayer(ctx, frame);
    return { drewCones: true, drewLines: true, drewSegs: true, drewIdeal: !isEuclid, submitted: frame.submitted, generatorLine: frame.generatorLine };
  }
  const outlineFirst = isOutlineOnlyCollar(frame.collar);
  drawEuclidOpenTintLayer(ctx, frame);
  const funnelCount = params.noFunnelFill || radialView ? 0 : drawFunnelTintLayer(ctx, frame);
  if (outlineFirst) drawRibbonsLayer(ctx, frame);
  drawCommasLayer(ctx, frame);
  drawWeaveLayer(ctx, frame);
  if (!outlineFirst) drawRibbonsLayer(ctx, frame);
  if (funnelCount > 0) drawFunnelCuffsLayer(ctx, frame, funnelCount);
  drawLinesAndIdealLayer(ctx, frame);
  const drewCones = drawConesLayer(ctx, frame);

  const res = ctx._sceneRes;
  res.drewCones = drewCones;
  res.drewLines = drawLines;
  res.drewSegs = drawLines;
  res.drewIdeal = drawLines && !isEuclid;
  // (in a radial view the lines, the funnels and the cusps were left to the 2D painter, above: said apart from
  //  drewLines, which is also false where a caller asked for no lines and the overlay still counts as drawn here)
  res.leftToCanvas = radialView;
  res.submitted = frame.submitted;
  res.generatorLine = frame.generatorLine;
  return res;
}
