// chain-gl-layers.js — Focused WebGL2 scene-layer render helpers for chain-gl.

import { isOutlineOnlyCollar } from './prints.js';
import { markRadius, marked, markAngle, MARK_UNIT, MARK_FADE, mirrorInk4 } from './marks.js';
import { projectInto, scaleMax, markAngleChart, projectIdeal } from './chart.js';
import { discLine } from './arcs.js';
import {
  rgbToLin,
  rgbaOverGroundToLin,
  parseHexRgb,
  safeHexRgb,
  parseCssColor,
  mixRgb,
} from './chain-gl-geom.js';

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
const CROSS_COL_E_DARK = [235 / 255, 196 / 255, 136 / 255, 0.72];
const CROSS_COL_E_LIGHT = [130 / 255, 78 / 255, 38 / 255, 0.62];
const CROSS_COL_H_DARK = [235 / 255, 196 / 255, 136 / 255, 0.78];
const CROSS_COL_H_LIGHT = [130 / 255, 78 / 255, 38 / 255, 0.70];
const ARC_COL_H_DARK = [190 / 255, 206 / 255, 214 / 255, 0.48];
const ARC_COL_H_LIGHT = [60 / 255, 76 / 255, 92 / 255, 0.42];
const KAG_PC1 = { side: 1, ends: 1 };
const WEAVE_BAND_MIN = 0.6;
const ZERO4 = [0, 0, 0, 0];

const toColor3 = (rgb, sharpLinear) => (sharpLinear ? rgbToLin(rgb) : rgb);
const toColor4Over = (rgba, sharpLinear, gRgb, gCol) => (
  sharpLinear ? rgbaOverGroundToLin(rgba, gRgb, gCol) : rgba
);

function setFadeZUniform(gl, uFadeZ, isEuclid, G, sceneR, open = false) {
  if (uFadeZ === undefined || uFadeZ === null) return;
  if (!isEuclid && G.chartId !== 1 && sceneR > 2.5 && !open) {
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
  gl.uniform1f(progObj.u.uRpx, rpx);
  gl.uniform1f(progObj.u.uDpr, fboDpr);
  ctx.setChartUniforms(progObj.u, G, isEuclid);
  setFadeZUniform(gl, progObj.u.uFadeZ, isEuclid, G, sceneR, open);
}

function uploadSubBuf(gl, vbo, buf, floatCount, byteOff = 0) {
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferSubData(gl.ARRAY_BUFFER, byteOff, buf.subarray(0, floatCount));
}

function writeInstMat3(buf, idx, T) {
  const o = idx * 9;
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

/** Hyp UHP/Disc ball-bound frustum/scale cull; returns k0 (>= 0) or -1 if culled. */
function cullHypBall(frame, entry, T, minScale, uhpPad) {
  const { G, W, isDisc, isUhp, useCull } = frame;
  if (!useCull || !(isDisc || isUhp) || T[8] < 1) return 0;
  const p0x = T[2], p0y = T[5], p0z = T[8];
  if (isDisc) {
    const k0 = G.Rpx / (1 + p0z);
    return k0 * entry.maxScaleMul <= minScale ? -1 : k0;
  }
  const rx = G.cosA * p0x - G.sinA * p0y;
  const ry = G.sinA * p0x + G.cosA * p0y;
  const den = p0z - ry;
  if (den <= 1e-5) return 0;
  const k0 = G.S / den;
  if (k0 * entry.maxScaleMul <= minScale) return -1;
  const sx0 = G.cx + k0 * rx;
  const rBall = k0 * entry.sinhMaxR + uhpPad;
  if (sx0 + rBall < 0 || sx0 - rBall > W) return -1;
  if (G.y0 - k0 * entry.expNegMaxR + uhpPad < 0) return -1;
  if (G.y0 - k0 * entry.maxScaleMul - uhpPad > G.y0 + uhpPad) return -1;
  return k0;
}

/** Project a model point `p` to CSS `(out[0], out[1])` and scale `out[2]`; returns false if culled. */
function projectPointCulled(ctx, frame, p, euMargin, uhpMargin, out) {
  const { isEuclid, isDisc, isUhp, scaleE, G, W, H, useCull } = frame;
  if (isEuclid) {
    const px = G.cx + scaleE * p[0], py = G.cy - scaleE * p[1];
    if (px < -euMargin || px > W + euMargin || py < -euMargin || py > H + euMargin) return false;
    out[0] = px; out[1] = py; out[2] = scaleE;
    return true;
  }
  if (isDisc) {
    const k = G.Rpx / (1 + p[2]);
    out[0] = G.cx + k * p[0]; out[1] = G.cy - k * p[1]; out[2] = k;
    return true;
  }
  projectInto(G, p, out);
  if (useCull && isUhp && (out[0] < -uhpMargin || out[0] > W + uhpMargin || out[1] < -uhpMargin || out[1] > G.y0 + uhpMargin)) {
    return false;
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
    gl.uniform1f(groundP.u.uOpaqueRim, (frame.useBlur && !isEuclid && G.chartId !== 1) ? 1.0 : 0.0);
  }
  gl.uniform3f(groundP.u.uGround, gCol[0], gCol[1], gCol[2]);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// ---- 2. Euclidean open half-plane tint ----

function drawEuclidOpenTintLayer(ctx, frame) {
  const { isEuclid, lines, W, H, scaleE, G, dark, sharpLinear, gRgb, gCol } = frame;
  if (!isEuclid || !lines || !lines.length) return;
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

export function drawFunnelTintLayer(ctx, frame) {
  const { isEuclid, funnels, dark, G, selC, colors, gRgb, gCol, sharpLinear } = frame;
  let funnelCount = 0;
  if (isEuclid || !funnels || !funnels.length) return 0;

  ctx.ensureFunnelCap(funnels.length);
  const funnelBuf = ctx.funnelBuf;
  const baseTint = dark ? 0.16 : 0.1;
  const baseLevel = dark ? 0.5 : 0.42;
  for (let i = 0; i < funnels.length; i++) {
    const l = funnels[i], fn = l.n;
    let nx = fn[0], ny = fn[1], nz = fn[2], showLevels = 0;
    if (G.chartId === 1) {
      nx = G.cosA * fn[0] - G.sinA * fn[1];
      ny = G.sinA * fn[0] + G.cosA * fn[1];
      const a = nz - ny, rhoUhp = G.S / Math.max(1e-9, Math.abs(a));
      if (a < 0 && rhoUhp < 1.5) continue;
      showLevels = rhoUhp >= 30 || a >= 0 ? 1 : 0;
    } else {
      const denom = G.chartId === 2 ? Math.hypot(nx, ny) : Math.abs(nz);
      const rho = G.Rpx / Math.max(1e-9, denom);
      if (rho < 1.5 && nz < 0) continue;
      showLevels = rho >= 30 || nz >= 0 ? 1 : 0;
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
  const { commas, n, rimByF, byF, isEuclid, isDisc, isUhp, scaleE, G, W, H, colors, sharpLinear, edgeRgb, fboDpr } = frame;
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
        if (isUhp) {
          const pad = Math.min(320, Math.max(40, k * size * 2));
          if (_p3[0] < -pad || _p3[0] > W + pad || _p3[1] < -pad || _p3[1] > G.y0 + pad) continue;
        }
      }
      if (k * size * Math.max(1, fboDpr) < 1.4) continue;
      const useHi = !entry.lo || k * size * Math.max(1, fboDpr) >= 3.5;
      writeInstMat3(useHi ? instBuf : loInstBuf, useHi ? hiCount++ : loCount++, c.T);
    }
    if (!hiCount && !loCount) continue;
    const colRgb = parseHexRgb(colors[f]);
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
  const { isEuclid, isUhp, isKlein, G, W, H, scaleE } = frame;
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
      if (isUhp) {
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
    weave, isEuclid, isUhp, isKlein, gap, scaleE, funnels, G, W, H,
    sharpLinear, edgeRgb, gCol, hiCol, useBlur, travel, fboDpr,
  } = frame;
  const {
    gl, kagomePolyP, kagomeVbo, kagomeVao,
    kagBuf, kagY3, kagPB, kagKB, kagEnx, kagEny, kagCellPool, _p3,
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

  const NP = P.length, OV = new Uint8Array(NP * NP);
  for (let i = 0; i < NP; i++) for (const j of P[i].g.over || []) if (j < NP) OV[i * NP + j] = 1;
  for (let i = 0; i < NP; i++) for (let j = i + 1; j < NP; j++) if (!OV[i * NP + j]) OV[j * NP + i] = 1;
  const ups = P.map((_, i) => {
    const L = [];
    for (let s = 0; s < NP; s++) if (s !== i && OV[s * NP + i] && !P[s].g.on && P[s].any) for (const c of P[s].ls) L.push(c);
    return L;
  });
  const flat3 = (L) => { const A = new Float64Array(3 * L.length); for (let k = 0; k < L.length; k++) { const c = L[k]; A[3 * k] = c.n0; A[3 * k + 1] = c.n1; A[3 * k + 2] = c.n2; } return A; };
  const ups3 = ups.map(flat3), ls3 = P.map((q) => flat3(q.ls));
  const farOf = (w, sin) => (hyp ? Math.asinh(Math.sinh(w) / Math.max(1e-6, sin)) : w / Math.max(1e-6, sin));
  const kagMinPx = useBlur && travel >= 2.5 ? Math.min(4.0, 1.0 + 0.10 * travel) : 1.0;
  const kagBendMul = useBlur && travel >= 4.0 ? 2.5 : 1.0;
  const frameOf = (a, b, wa, wb) => {
    const na = a.n, nb = b.n;
    if (hyp) {
      const g = na[0] * nb[0] + na[1] * nb[1] - na[2] * nb[2], den = 1 - g * g;
      if (!(den > 1e-12)) return null;
      const c0 = na[1] * nb[2] - na[2] * nb[1], c1 = na[2] * nb[0] - na[0] * nb[2], c2 = -(na[0] * nb[1] - na[1] * nb[0]);
      const cc = -(c0 * c0 + c1 * c1 - c2 * c2);
      if (!(cc > 0)) return null;
      const sc = c2 < 0 ? -1 : 1, k = sc / Math.sqrt(cc);
      kagY3[0] = c0 * k; kagY3[1] = c1 * k; kagY3[2] = c2 * k;
      projectInto(G, kagY3, _p3);
      const sin = Math.sqrt(den), px = (_p3[2] * (wa + wb)) / sin, m = 2 * px + 4;
      if (!(px > kagMinPx) || !(_p3[0] > -m && _p3[0] < W + m && _p3[1] > -m && _p3[1] < H + m)) return null;
      return { X: [kagY3[0], kagY3[1], kagY3[2]], na, nb, g, den, id: 1 / den, c: [c0, c1, c2], cc, sc, k, sin, px, ppu: _p3[2] };
    }
    const det = na[0] * nb[1] - na[1] * nb[0];
    if (!(Math.abs(det) > 1e-9)) return null;
    const x0 = (na[2] * nb[1] - na[1] * nb[2]) / det, y0 = (na[0] * nb[2] - nb[0] * na[2]) / det;
    const sin = Math.abs(det), px = (scaleE * (wa + wb)) / sin, m = 2 * px + 4, sx = G.cx + scaleE * x0, sy = G.cy - scaleE * y0;
    if (!(sx > -m && sx < W + m && sy > -m && sy < H + m)) return null;
    return { X: [x0, y0, 1], na, nb, det, sin, px, ppu: scaleE };
  };
  const buf = kagBuf, y3 = kagY3;
  let nb = 0;
  const DISC = hyp && G.chartId !== 1 && G.chartId !== 2, GR = G.Rpx, GX = G.cx, GY = G.cy;
  const put2 = (x0, x1, x2) => {
    if (DISC) { const k = GR / (1 + x2); buf[nb++] = GX + k * x0; buf[nb++] = GY - k * x1; return; }
    y3[0] = x0; y3[1] = x1; y3[2] = x2;
    projectInto(G, y3, _p3);
    buf[nb++] = _p3[0]; buf[nb++] = _p3[1];
  };
  const at = (F, u, v) => {
    const { na, nb: mb, g, id, c, k } = F, al = (u - g * v) * id, be = (v - g * u) * id;
    const ga = k * Math.sqrt(Math.max(0, 1 + al * al + be * be + 2 * al * be * g));
    put2(al * na[0] + be * mb[0] + ga * c[0], al * na[1] + be * mb[1] + ga * c[1], al * na[2] + be * mb[2] + ga * c[2]);
  };
  const piecesFor = (bend) => {
    const b = bend / kagBendMul;
    return b < 0.2 ? 1 : b < 0.8 ? 2 : b < 3.2 ? 4 : b < 12.8 ? 8 : 16;
  };
  const bendOf = (i, j, k) => Math.hypot(buf[2 * j] - 0.5 * (buf[2 * i] + buf[2 * k]), buf[2 * j + 1] - 0.5 * (buf[2 * i + 1] + buf[2 * k + 1]));
  const PC = ctx._kagPc;
  const pieces = (F, wa, wb, wi) => {
    const U = Math.sinh(wa), V = Math.sinh(wb), Vi = Math.sinh(wi);
    nb = 0; at(F, U, -V); at(F, U, 0); at(F, U, V); at(F, 0, V); at(F, -U, V); at(F, -U, 0); at(F, -U, -V); at(F, 0, -V);
    at(F, U, Vi); at(F, 0, Vi); at(F, -U, Vi); at(F, -U, -Vi); at(F, 0, -Vi); at(F, U, -Vi);
    PC.side = piecesFor(Math.max(bendOf(0, 1, 2), bendOf(4, 5, 6)));
    PC.ends = piecesFor(Math.max(bendOf(2, 3, 4), bendOf(6, 7, 0), bendOf(8, 9, 10), bendOf(11, 12, 13)));
    return PC;
  };
  const aaPx = 0.65 / Math.max(0.5, fboDpr);
  const pushPolyBuf = (dst, nPts) => {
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
  const lay = (dst, F, wa, wb, side, ends = 1) => {
    nb = 0;
    if (hyp) {
      const U = Math.sinh(wa), V = Math.sinh(wb);
      for (let i = 0; i <= side; i++) at(F, U, -V + (2 * V * i) / side);
      for (let k = 1; k < ends; k++) at(F, U - (2 * U * k) / ends, V);
      for (let i = 0; i <= side; i++) at(F, -U, V - (2 * V * i) / side);
      for (let k = 1; k < ends; k++) at(F, -U + (2 * U * k) / ends, -V);
    } else {
      const { na, nb: mb, det } = F;
      const ca0 = na[2] + wa, ca1 = na[2] - wa, cb0 = mb[2] - wb, cb1 = mb[2] + wb;
      for (const [ca, cb] of [[ca0, cb0], [ca0, cb1], [ca1, cb1], [ca1, cb0]]) {
        buf[nb++] = GX + scaleE * ((ca * mb[1] - na[1] * cb) / det);
        buf[nb++] = GY - scaleE * ((na[0] * cb - mb[0] * ca) / det);
      }
    }
    pushPolyBuf(dst, nb >> 1);
  };
  const makeLayer = () => ({ buf: new Float32Array(512), len: 0 });
  const cells = kagCellPool;
  for (const c of cells.values()) c.halo.len = c.rim.len = c.body.len = 0;
  const cellOf = (k) => {
    let c = cells.get(k);
    if (!c) cells.set(k, (c = { halo: makeLayer(), rim: makeLayer(), body: makeLayer() }));
    return c;
  };
  const PB = kagPB, pbuf = (k) => PB[k] || (PB[k] = new Float64Array(3 * 200));
  const ptInto = (F, u, v, A, j) => {
    if (hyp) {
      const { na, nb: mb, g, id, c, k } = F, al = (u - g * v) * id, be = (v - g * u) * id;
      const ga = k * Math.sqrt(Math.max(0, 1 + al * al + be * be + 2 * al * be * g));
      A[j] = al * na[0] + be * mb[0] + ga * c[0]; A[j + 1] = al * na[1] + be * mb[1] + ga * c[1]; A[j + 2] = al * na[2] + be * mb[2] + ga * c[2];
    } else {
      const { na, nb: mb, det } = F, ca = na[2] + u, cb = mb[2] + v;
      A[j] = (ca * mb[1] - na[1] * cb) / det; A[j + 1] = (na[0] * cb - mb[0] * ca) / det; A[j + 2] = 1;
    }
  };
  const polyV = (F, wa, v0, v1, side, A, ends) => {
    const U = hyp ? Math.sinh(wa) : wa;
    if (!hyp) { ptInto(F, U, v0, A, 0); ptInto(F, U, v1, A, 3); ptInto(F, -U, v1, A, 6); ptInto(F, -U, v0, A, 9); return 4; }
    let nPts = 0;
    for (let i = 0; i <= side; i++) ptInto(F, U, v0 + ((v1 - v0) * i) / side, A, 3 * nPts++);
    for (let k = 1; k < ends; k++) ptInto(F, U - (2 * U * k) / ends, v1, A, 3 * nPts++);
    for (let i = 0; i <= side; i++) ptInto(F, -U, v1 - ((v1 - v0) * i) / side, A, 3 * nPts++);
    for (let k = 1; k < ends; k++) ptInto(F, -U + (2 * U * k) / ends, v0, A, 3 * nPts++);
    return nPts;
  };
  const basePoly = (F, wa, wb, side, A, ends = 1) => polyV(F, wa, -(hyp ? Math.sinh(wb) : wb), hyp ? Math.sinh(wb) : wb, side, A, ends);
  const follow = (B, i1, x0, x1, x2, e, s, m) => {
    const p0 = B[3 * i1], p1 = B[3 * i1 + 1], p2 = B[3 * i1 + 2];
    const s1 = p0 * e.n0 + p1 * e.n1 - p2 * e.n2, s2 = x0 * e.n0 + x1 * e.n1 - x2 * e.n2, k1 = 1 / Math.sqrt(1 + s1 * s1), k2 = 1 / Math.sqrt(1 + s2 * s2);
    const a0 = (p0 - s1 * e.n0) * k1, a1 = (p1 - s1 * e.n1) * k1, a2 = (p2 - s1 * e.n2) * k1;
    const d0 = (x0 - s2 * e.n0) * k2 - a0, d1 = (x1 - s2 * e.n1) * k2 - a1, d2 = (x2 - s2 * e.n2) * k2 - a2, r = Math.sqrt(1 + s * s);
    const put = (t, j) => {
      const y0 = a0 + t * d0, y1 = a1 + t * d1, y2 = a2 + t * d2, k = r / Math.sqrt(Math.max(1e-300, y2 * y2 - y0 * y0 - y1 * y1));
      B[j] = s * e.n0 + k * y0; B[j + 1] = s * e.n1 + k * y1; B[j + 2] = s * e.n2 + k * y2;
    };
    if (m > 196) return m;
    put(0.5, 3 * m);
    nb = 0; put2(p0, p1, p2); put2(B[3 * m], B[3 * m + 1], B[3 * m + 2]); put2(x0, x1, x2);
    const N = piecesFor(bendOf(0, 1, 2));
    for (let j = 1; j < N && m < 197; j++) { put(j / N, 3 * m); m++; }
    return m;
  };
  const clipInto = (A, nPts, e, sg, S, B) => {
    let k0 = -1;
    for (let k = 0; k < nPts; k++) if (sg * (A[3 * k] * e.n0 + A[3 * k + 1] * e.n1 - A[3 * k + 2] * e.n2) - S <= 0) { k0 = k; break; }
    if (k0 < 0) return 0;
    let m = 0, ex = -1;
    for (let i = 0; i < nPts && m < 198; i++) {
      const k = (k0 + i) % nPts, p = 3 * k, r = 3 * ((k + 1) % nPts);
      const fp = sg * (A[p] * e.n0 + A[p + 1] * e.n1 - A[p + 2] * e.n2) - S, fr = sg * (A[r] * e.n0 + A[r + 1] * e.n1 - A[r + 2] * e.n2) - S;
      if (fp <= 0) { B[3 * m] = A[p]; B[3 * m + 1] = A[p + 1]; B[3 * m + 2] = A[p + 2]; m++; }
      if ((fp <= 0) !== (fr <= 0)) {
        const t = fp / (fp - fr);
        let x0 = A[p] + t * (A[r] - A[p]), x1 = A[p + 1] + t * (A[r + 1] - A[p + 1]), x2 = A[p + 2] + t * (A[r + 2] - A[p + 2]);
        if (hyp) { const k2 = 1 / Math.sqrt(Math.max(1e-300, x2 * x2 - x0 * x0 - x1 * x1)); x0 *= k2; x1 *= k2; x2 *= k2; }
        if (hyp && fp > 0 && ex >= 0) m = follow(B, ex, x0, x1, x2, e, sg * S, m);
        B[3 * m] = x0; B[3 * m + 1] = x1; B[3 * m + 2] = x2; m++;
        ex = fp <= 0 ? m - 1 : -1;
      }
    }
    return m;
  };
  const layPoly = (dst, A, nPts) => {
    if (nPts < 3) return;
    nb = 0;
    for (let k = 0; k < 3 * nPts; k += 3) {
      if (hyp) put2(A[k], A[k + 1], A[k + 2]);
      else { buf[nb++] = GX + scaleE * A[k]; buf[nb++] = GY - scaleE * A[k + 1]; }
    }
    pushPolyBuf(dst, nPts);
  };
  const cutOut = (dst, A, nPts, outs, wo, k) => {
    if (k >= outs.length) { layPoly(dst, A, nPts); return; }
    const z = outs[k], Wz = hyp ? Math.sinh(z.halo + wo) : z.halo + wo, B = pbuf(2 + 2 * k), C = pbuf(3 + 2 * k);
    const m1 = clipInto(A, nPts, z, -1, -Wz, B), m2 = clipInto(A, nPts, z, 1, -Wz, C);
    if (m1 >= 3) cutOut(dst, B, m1, outs, wo, k + 1);
    if (m2 >= 3) cutOut(dst, C, m2, outs, wo, k + 1);
  };
  const hits = [];
  for (let i = 0; i < NP; i++) {
    const q = P[i];
    if (q.g.on || !q.any || !q.g.over || !q.g.over.length) continue;
    for (const j of q.g.over) {
      const r = P[j];
      if (!r || r.g.on || !r.any) continue;
      const R3 = ls3[j], RL = r.ls;
      for (const a of q.ls) for (let t = 0, kb = 0; kb < RL.length; kb++, t += 3) {
        if (hyp) { const gv = a.n0 * R3[t] + a.n1 * R3[t + 1] - a.n2 * R3[t + 2]; if (!(gv * gv < 1 - 1e-12)) continue; }
        const b = RL[kb], F = frameOf(a, b, a.halo, b.halo);
        if (!F) continue;
        const px = 1 / F.ppu, cl = cellOf(1024 + i), pp = hyp ? pieces(F, a.halo, b.halo + px, b.halo) : KAG_PC1;
        lay(cl.halo, F, a.halo, b.halo, pp.side, pp.ends);
        lay(cl.rim, F, a.rim, b.halo + 0.5 * px, pp.side, pp.ends);
        lay(cl.body, F, a.half, b.halo + px, pp.side, pp.ends);
        if (F.px < 2 || !ups[i].length) continue;
        const lim = farOf(a.halo + b.halo + px, F.sin) + cmax + px;
        hits.push({ i, j, a, b, F, px, lim: hyp ? Math.sinh(lim) : lim });
      }
    }
  }
  const byKey = new Map(), NLS = nls, cand = [];
  for (let hi = 0; hi < hits.length; hi++) {
    const h = hits[hi], X0 = h.F.X[0], X1 = h.F.X[1], X2 = h.F.X[2], lim = h.lim, L = ups[h.i], L3 = ups3[h.i], a = h.a, b = h.b;
    let nk = 0;
    for (let k = 0, t = 0; k < L.length; k++, t += 3) {
      const off = X0 * L3[t] + X1 * L3[t + 1] - X2 * L3[t + 2];
      if (off > lim || off < -lim) continue;
      const c = L[k];
      if (!OV[c.gi * NP + h.j] || byKey.has(c.g * NLS + a.g) || byKey.has(c.g * NLS + b.g)) continue;
      if (!nk) nk = basePoly(h.F, a.halo, b.halo + h.px, 2, kagKB, 2);
      const Wc = (hyp ? Math.sinh(c.halo) : c.halo) + h.px;
      let lo = Infinity, up = -Infinity;
      for (let t2 = 0; t2 < 3 * nk; t2 += 3) { const o = kagKB[t2] * c.n0 + kagKB[t2 + 1] * c.n1 - kagKB[t2 + 2] * c.n2; if (o < lo) lo = o; if (o > up) up = o; }
      if (lo > Wc || up < -Wc) continue;
      let x = a, F = frameOf(c, a, c.halo, a.halo);
      if (!F) { x = b; F = frameOf(c, b, c.halo, b.halo); if (!F) continue; }
      const pc = 1 / F.ppu, A = pbuf(0), na = basePoly(F, c.halo, x.halo + pc, 2, A, 2), Lz = ups[c.gi], Z3 = ups3[c.gi];
      const Y0 = F.X[0], Y1 = F.X[1], Y2 = F.X[2], lz0 = farOf(c.halo + x.halo + pc, F.sin) + cmax + pc, lz = hyp ? Math.sinh(lz0) : lz0;
      let by = null;
      for (let k2 = 0, t2 = 0; k2 < Lz.length; k2++, t2 += 3) {
        const o0 = Y0 * Z3[t2] + Y1 * Z3[t2 + 1] - Y2 * Z3[t2 + 2];
        if (o0 > lz || o0 < -lz) continue;
        const z = Lz[k2], Wz = (hyp ? Math.sinh(z.halo) : z.halo) + pc;
        let lo2 = Infinity, up2 = -Infinity;
        for (let t3 = 0; t3 < 3 * na; t3 += 3) { const o = A[t3] * z.n0 + A[t3 + 1] * z.n1 - A[t3 + 2] * z.n2; if (o < lo2) lo2 = o; if (o > up2) up2 = o; }
        if (up2 > -Wz && lo2 < Wz) (by || (by = [])).push(z);
      }
      const q = { c, x, F, pc, by, outs: null, tops: null };
      cand.push(q); byKey.set(c.g * NLS + x.g, q);
    }
  }
  const after = new Map(), indeg = new Map();
  for (const q of cand) {
    const g = q.c.gi;
    if (!indeg.has(g)) indeg.set(g, 0);
    if (!q.by) continue;
    let nxt = after.get(g);
    if (!nxt) after.set(g, (nxt = new Set()));
    for (const z of q.by) {
      if (byKey.has(z.g * NLS + q.x.g)) { (q.tops || (q.tops = [])).push(z); if (!nxt.has(z.gi)) { nxt.add(z.gi); indeg.set(z.gi, (indeg.get(z.gi) || 0) + 1); } }
      else (q.outs || (q.outs = [])).push(z);
    }
  }
  const ord2 = [], free = [...indeg.keys()].filter((g) => !indeg.get(g)).sort((x, y) => x - y);
  while (free.length) {
    const g = free.shift();
    ord2.push(g);
    for (const z of after.get(g) || []) { indeg.set(z, indeg.get(z) - 1); if (!indeg.get(z)) { free.push(z); free.sort((x, y) => x - y); } }
  }
  for (const g of [...indeg.keys()].sort((x, y) => x - y)) if (!ord2.includes(g)) ord2.push(g);
  for (const q of cand) {
    const { c, x, F, pc, outs, tops } = q, cl = cellOf(2048 + c.gi), pp = hyp ? pieces(F, c.halo, x.halo + pc, x.halo) : KAG_PC1;
    if (tops && x.halo > 2 * pc) {
      const all = outs ? outs.concat(tops) : tops, vm = hyp ? Math.sinh(x.halo - pc) : x.halo - pc, A = pbuf(0);
      for (let k = 0; k < 3; k++) {
        const dst = k === 0 ? cl.halo : k === 1 ? cl.rim : cl.body, w = k === 0 ? c.halo : k === 1 ? c.rim : c.half;
        const xe = x.halo + 0.5 * k * pc, ve = hyp ? Math.sinh(xe) : xe, wo = (1 - 0.5 * k) * pc, se = Math.max(1, Math.ceil((pp.side * (ve - vm)) / (2 * ve)));
        let nPts = polyV(F, w, -vm, vm, pp.side, A, pp.ends);
        if (nPts >= 3) { if (outs) cutOut(dst, A, nPts, outs, wo, 0); else layPoly(dst, A, nPts); }
        for (const [va, vb] of [[vm, ve], [-ve, -vm]]) {
          nPts = polyV(F, w, va, vb, se, A, pp.ends);
          if (nPts >= 3) cutOut(dst, A, nPts, all, wo, 0);
        }
      }
      continue;
    }
    if (!outs) {
      lay(cl.halo, F, c.halo, x.halo, pp.side, pp.ends);
      lay(cl.rim, F, c.rim, x.halo + 0.5 * pc, pp.side, pp.ends);
      lay(cl.body, F, c.half, x.halo + pc, pp.side, pp.ends);
      continue;
    }
    for (const [dst, cw, xw, wo] of [[cl.halo, c.halo, x.halo, pc], [cl.rim, c.rim, x.halo + 0.5 * pc, 0.5 * pc], [cl.body, c.half, x.halo + pc, 0]]) {
      const nPts = basePoly(F, cw, xw, pp.side, pbuf(0), pp.ends);
      if (nPts >= 3) cutOut(dst, pbuf(0), nPts, outs, wo, 0);
    }
  }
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

function drawFillStrandList(ctx, frame, fillStrands, baseList, extraList, totalAt, colLin, cullPxMin, flipFilter = 0, highCount = 0) {
  if (!fillStrands.length) return;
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
    const uhpPad = isUhp ? 24 : 0;
    let count = 0;
    for (let li = 0; li < 2; li++) {
      const list = li === 0 ? baseList : extraList;
      if (!list || !list.length) continue;
      for (let i = 0; i < list.length; i++) {
        const c = list[i], T = c.T;
        if (flipFilter && ((T[0] * T[4] - T[1] * T[3] < 0) ? -1 : 1) !== flipFilter) continue;
        if (isEuclid) {
          if (c.p) {
            const px = G.cx + scaleE * c.p[0], py = G.cy - scaleE * c.p[1];
            if (px + euPad < 0 || px - euPad > W || py + euPad < 0 || py - euPad > H) continue;
          }
        } else {
          if (cullHypBall(frame, entry, T, 0.92, uhpPad) < 0) continue;
          const sm = c.p ? (isDisc ? G.Rpx / (1 + c.p[2]) : scaleMax(G, c.p)) : G.Rpx;
          if (cullReach > 0 && c.p && cullReach * sm < cullPxMin) continue;
        }
        writeInstMat3(instBuf, count++, T);
      }
    }
    if (!count) continue;
    uploadSubBuf(gl, instVbo, instBuf, count * 9, byteOff);
    ctx.bindCommaInstAttrib(entry.slot, instVbo, byteOff);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, entry.slot.vertCount, count);
  }
}

function packStrandInstances(ctx, frame, sInfo, baseList, extraList, tinyBase, midBase, loBase, hiBase, allowStripLod, cullPxMin, hiPxMin, outCounts, flipFilter = 0) {
  const { cullReach, entry, poly } = sInfo;
  const { isEuclid, isDisc, isUhp, isKlein, scaleE, zWmax, levelGap, G, W, H } = frame;
  const { instBuf, loInstBuf, midInstBuf, tinyInstBuf } = ctx;
  let tinyCount = 0, midCount = 0, loCount = 0, hiCount = 0;
  const padWmax = ctx.strandWmaxPad(poly, zWmax);
  const euPad = isEuclid ? scaleE * entry.maxExtent + padWmax + 4 : 0;
  const uhpPad = isUhp ? padWmax + 12 : 0;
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
      let bucket = 2;
      if (isEuclid) {
        if (levelCulled(scaleE)) continue;
        if (c.p) {
          const px = G.cx + scaleE * c.p[0], py = G.cy - scaleE * c.p[1];
          if (px + euPad < 0 || px - euPad > W || py + euPad < 0 || py - euPad > H) continue;
        }
        bucket = entry.hi && scaleE >= 10 ? 3 : 2;
      } else {
        const k0 = cullHypBall(frame, entry, T, 1.04, uhpPad);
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
      if (bucket === 3) writeInstMat3(instBuf, hiBase + hiCount++, T);
      else if (bucket === 2) writeInstMat3(loInstBuf, loBase + loCount++, T);
      else if (bucket === 1) writeInstMat3(midInstBuf, midBase + midCount++, T);
      else writeInstMat3(tinyInstBuf, tinyBase + tinyCount++, T);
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
  const { collar, n, byF, rimByF, isEuclid, lod, useBlur, colors, sharpLinear, edgeRgb, selC, litBands = selC, hiCol } = frame;
  if (!collar || !collar.length) return;
  const { gl, instVbo, loInstVbo, midInstVbo, tinyInstVbo, _strandCounts } = ctx;
  const cullPxMin = 0.9, hiPxMin = 1.8 + 2.4 * lod, allowStripLod = !isEuclid && (useBlur || lod > 0);
  const activeStrands = ctx._activeStrands || (ctx._activeStrands = []);
  const fillStrands = ctx._fillStrands || (ctx._fillStrands = []);
  const batches = ctx._batches || (ctx._batches = []);
  const tierBatches = ctx._tierBatches || (ctx._tierBatches = [[], [], [], []]);
  const tierTotals = ctx._tierTotals || (ctx._tierTotals = [0, 0, 0, 0]);
  const tierVbos = [tinyInstVbo, midInstVbo, loInstVbo, instVbo];
  const tierKeys = ['tiny', 'mid', 'lo', 'hi'];

  for (let f = n - 1; f >= 0; f--) {
    const got = collar[f];
    if (!got) continue;
    const strands = got.strands ? got : [got];
    const baseList = byF[f] || [], extraList = rimByF ? rimByF[f] : null;
    const totalAt = baseList.length + (extraList ? extraList.length : 0);
    if (!totalAt) continue;

    activeStrands.length = 0;
    fillStrands.length = 0;
    for (let si = 0; si < strands.length; si++) {
      const poly = strands[si];
      const minLen = got.strands && poly && poly.open ? 2 : 3;
      if (!poly || poly.length < minLen) continue;
      const look = poly.look || 'mail';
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

    const colRgb = parseHexRgb(colors[f]);
    const colLin = toColor3(colRgb, sharpLinear);
    const borderLin = toColor3(mixRgb(colRgb, edgeRgb, 0.62), sharpLinear);
    const flipHex = isEuclid && got.flipColor ? got.flipColor : null;

    const runOrientation = (flipFilter, cLin, bLin) => {
      if (!activeStrands.length) {
        drawFillStrandList(ctx, frame, fillStrands, baseList, extraList, totalAt, cLin, cullPxMin, flipFilter);
        return;
      }
      ctx.ensureInstCap((activeStrands.length + (fillStrands.length ? 1 : 0)) * totalAt);
      for (let t = 0; t < 4; t++) { tierBatches[t].length = 0; tierTotals[t] = 0; }
      for (let si = 0; si < activeStrands.length; si++) {
        const sInfo = activeStrands[si];
        packStrandInstances(ctx, frame, sInfo, baseList, extraList, tierTotals[0], tierTotals[1], tierTotals[2], tierTotals[3], allowStripLod, cullPxMin, hiPxMin, _strandCounts, flipFilter);
        const counts = [_strandCounts.tinyCount, _strandCounts.midCount, _strandCounts.loCount, _strandCounts.hiCount];
        for (let t = 0; t < 4; t++) {
          const cnt = counts[t];
          if (!cnt) continue;
          tierBatches[t].push({ poly: sInfo.poly, entry: sInfo.entry, look: sInfo.look, geom: sInfo.entry[tierKeys[t]], instCount: cnt, vbo: tierVbos[t], byteOff: tierTotals[t] * 36 });
          tierTotals[t] += cnt;
        }
      }
      if (!tierTotals[0] && !tierTotals[1] && !tierTotals[2] && !tierTotals[3]) {
        if (fillStrands.length) drawFillStrandList(ctx, frame, fillStrands, baseList, extraList, totalAt, cLin, cullPxMin, flipFilter);
        return;
      }
      const bufs = [ctx.tinyInstBuf, ctx.midInstBuf, ctx.loInstBuf, ctx.instBuf];
      batches.length = 0;
      for (let t = 0; t < 4; t++) {
        if (!tierTotals[t]) continue;
        uploadSubBuf(gl, tierVbos[t], bufs[t], tierTotals[t] * 9);
        for (let bi = 0; bi < tierBatches[t].length; bi++) batches.push(tierBatches[t][bi]);
      }
      if (litBands.has(f)) {
        runRibbonPassList(ctx, frame, batches, 'mail', 4.0, 0.9, hiCol[0], hiCol[1], hiCol[2], hiCol[3]);
        runRibbonPassList(ctx, frame, batches, 'edge', 5.0, 0.0, hiCol[0], hiCol[1], hiCol[2], hiCol[3]);
        runRibbonPassList(ctx, frame, batches, 'plain', 4.0, 0.0, hiCol[0], hiCol[1], hiCol[2], hiCol[3]);
      }
      if (fillStrands.length) drawFillStrandList(ctx, frame, fillStrands, baseList, extraList, totalAt, cLin, cullPxMin, flipFilter, tierTotals[3]);
      runRibbonPassList(ctx, frame, batches, 'mail', 1.1, 0.34, bLin[0], bLin[1], bLin[2], 1.0, 1);
      runRibbonPassList(ctx, frame, batches, 'edge', 0.0, 0.0, bLin[0], bLin[1], bLin[2], got.outlineOnly ? 0.42 : 1.0, 3);
      runRibbonPassList(ctx, frame, batches, 'mail', 0.0, 0.0, cLin[0], cLin[1], cLin[2], 1.0, 2);
      runRibbonPassList(ctx, frame, batches, 'plain', 0.0, 0.0, cLin[0], cLin[1], cLin[2], 1.0, 0);
    };

    if (!flipHex) {
      runOrientation(0, colLin, borderLin);
    } else {
      const flipRgb = parseHexRgb(flipHex);
      runOrientation(1, colLin, borderLin);
      runOrientation(-1, toColor3(flipRgb, sharpLinear), toColor3(mixRgb(flipRgb, edgeRgb, 0.62), sharpLinear));
    }
  }
}

/**
 * The bands as a field, in place of a picture: for each of `feats` (four at most), in a channel of its own, how far
 * every place lies from the nearest band of that feature, in the plane's own unit (BAND_FIELD_FS). The picture it goes
 * into has been cleared to a distance nothing is at.
 */
export function drawBandField(ctx, frame, feats) {
  const { gl, bandFieldP, bandDotP, instVbo, _strandCounts } = ctx;
  gl.enable(gl.BLEND);
  gl.blendEquation(gl.MIN);
  for (let ch = 0; ch < Math.min(4, feats.length); ch++) {
    const { f, reach } = feats[ch], got = frame.collar[f], strands = got.strands ? got : [got];
    const baseList = frame.byF[f] || [], extraList = frame.rimByF ? frame.rimByF[f] : null;
    const total = baseList.length + (extraList ? extraList.length : 0);
    if (!total) continue;
    gl.colorMask(ch === 0, ch === 1, ch === 2, ch === 3);
    for (const poly of strands) {
      const entry = ctx.getPolyEntry(poly, false);
      ctx.ensureInstCap(total);
      // (the finest strip there is, whatever the size: the field is laid once, and looked at from every distance)
      packStrandInstances(ctx, frame, { entry, poly, cullReach: 0 }, baseList, extraList, 0, 0, 0, 0, false, 0, 0, _strandCounts);
      const fine = _strandCounts.hiCount > 0, count = fine ? _strandCounts.hiCount : _strandCounts.loCount;
      if (!count) continue;
      const progObj = entry.collapsed ? bandDotP : bandFieldP, geom = fine ? entry.hi : entry.lo;
      uploadSubBuf(gl, instVbo, fine ? ctx.instBuf : ctx.loInstBuf, count * 9);
      if (entry.collapsed) ctx.bindDotInstAttrib(instVbo, 0); else ctx.bindInstAttrib(geom, instVbo, 0);
      bindChartProgram(ctx, frame, progObj, null, false, frame.chartRpx, true);
      gl.uniform1f(progObj.u.uReach, reach);
      if (entry.collapsed) gl.uniform3f(progObj.u.uPt, entry.pt[0], entry.pt[1], entry.pt[2]);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, entry.collapsed ? 4 : geom.vertCount, count);
    }
  }
  gl.colorMask(true, true, true, true);
  gl.blendEquation(gl.FUNC_ADD);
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
    W, H, G, isEuclid, isUhp, isKlein, scaleE, chartScale,
    dark, sharpLinear, gRgb, gCol, hiCol, mirrorInk, inkLin,
    lines, segs, glides, ideal, selC, selK, useCull, pen,
  } = frame;
  const { gl, lineP, lineVbo, lineVao, lineStripVao, coneP, coneVbo, coneVao, _pA, _pB } = ctx;

  let lineCount = 0;
  const pushLineInst = (n0, n1, n2, halfW, ax, ay, bx, by, col, dashOn, dashOff, isSeg, clipRim, tip0 = null, tip1 = null) => {
    ctx.ensureLineCap(lineCount + 1);
    const b = ctx.lineBuf, o = lineCount * LINE_FLOATS;
    b[o] = n0; b[o + 1] = n1; b[o + 2] = n2; b[o + 3] = halfW;
    b[o + 4] = ax; b[o + 5] = ay; b[o + 6] = bx; b[o + 7] = by;
    b[o + 8] = col[0]; b[o + 9] = col[1]; b[o + 10] = col[2]; b[o + 11] = col[3];
    b[o + 12] = dashOn; b[o + 13] = dashOff; b[o + 14] = isSeg; b[o + 15] = clipRim;
    writeLineTip(b, o, 16, 24, tip0);
    writeLineTip(b, o, 20, 25, tip1);
    lineCount++;
  };

  const mirrorCol = toColor4Over(parseCssColor(mirrorInk, mirrorInk4(dark)), sharpLinear, gRgb, gCol);

  if (isEuclid) {
    const big = Math.hypot(W, H) / Math.max(1e-6, scaleE) + 2;
    const halfDiag = 0.5 * Math.hypot(W, H) + 20, midX = 0.5 * W, midY = 0.5 * H;
    const crossColE = toColor4Over(dark ? CROSS_COL_E_DARK : CROSS_COL_E_LIGHT, sharpLinear, gRgb, gCol);
    const pushInfE = (l, halfW, col, dashOn, dashOff) => {
      const px0 = G.cx + scaleE * l.p[0], py0 = G.cy - scaleE * l.p[1];
      const tl = Math.hypot(l.t[0], l.t[1]) || 1, tx = l.t[0] / tl, ty = -l.t[1] / tl;
      if (Math.abs((px0 - midX) * (-ty) + (py0 - midY) * tx) > halfDiag) return;
      const dx = scaleE * l.t[0] * big, dy = -scaleE * l.t[1] * big;
      pushLineInst(0, 0, 0, halfW, px0 - dx, py0 - dy, px0 + dx, py0 + dy, col, dashOn, dashOff, 1, 0);
    };
    if (lines) for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!l.p || !l.t) continue;
      if (l.mirror) pushInfE(l, 0.65 * pen, mirrorCol, 0, 0);
      else if (l.cross) pushInfE(l, 0.625 * pen, crossColE, 7 * pen, 5 * pen);
    }
    if (segs) for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      if (Array.isArray(seg) && seg.length >= 2) {
        pushLineInst(0, 0, 0, 0.65 * pen, G.cx + scaleE * seg[0][0], G.cy - scaleE * seg[0][1], G.cx + scaleE * seg[1][0], G.cy - scaleE * seg[1][1], mirrorCol, 0, 0, 1, 0);
      }
    }
    if (glides) for (let i = 0; i < glides.length; i++) {
      const g = glides[i];
      if (g && g.p && g.t) pushInfE(g, 0.625 * pen, crossColE, 7 * pen, 5 * pen);
    }
  } else {
    const crossColH = toColor4Over(dark ? CROSS_COL_H_DARK : CROSS_COL_H_LIGHT, sharpLinear, gRgb, gCol);
    const arcColH = toColor4Over(dark ? ARC_COL_H_DARK : ARC_COL_H_LIGHT, sharpLinear, gRgb, gCol);
    const vTopUhp = (G.y0 + 8) / G.S;
    const emitHypLine = (rawN, halfW, col, dashOn, dashOff) => {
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
          pushLineInst(n0, n1, n2, halfW, uhpX(0), G.y0, uhpX(vTopUhp), G.y0 - G.S * vTopUhp, col, dashOn, dashOff, 0, 1);
          return;
        }
        const sx = G.cx + G.S * (n0 / a), rPx = G.S / Math.abs(a);
        if (sx + rPx < -10 || sx - rPx > W + 10 || rPx < 0.4) return;
        pushLineInst(n0, n1, n2, halfW, sx + rPx, G.y0, sx - rPx, G.y0, col, dashOn, dashOff, 0, 1);
        return;
      }
      if (isKlein) {
        const h = Math.hypot(n0, n1);
        if (!(h > 1e-9)) return;
        const phi = Math.atan2(n1, n0), al = Math.acos(Math.max(-1, Math.min(1, n2 / h)));
        pushLineInst(n0, n1, n2, halfW, G.cx + G.Rpx * Math.cos(phi + al), G.cy - G.Rpx * Math.sin(phi + al), G.cx + G.Rpx * Math.cos(phi - al), G.cy - G.Rpx * Math.sin(phi - al), col, dashOn, dashOff, 0, 1);
        return;
      }
      const L = discLine([n0, n1, n2], G.cx, G.cy, G.Rpx);
      if (L) pushLineInst(n0, n1, n2, halfW, L.ax, L.ay, L.bx, L.by, col, dashOn, dashOff, 0, 1);
    };

    if (lines && lines.length) {
      const selList = [];
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        if (l.mirror) {
          if (selK && selK.has(l.c)) selList.push(l);
          else emitHypLine(l.n, 0.65, mirrorCol, 0, 0);
        } else if (l.cross) {
          if (selK && selK.has(l.c)) selList.push(l);
          else emitHypLine(l.n, 0.65, crossColH, 7, 5);
        } else if (l.arc) {
          emitHypLine(l.n, 0.525, arcColH, 3, 5);
        }
      }
      for (let i = 0; i < selList.length; i++) {
        emitHypLine(selList[i].n, 3.0, hiCol, 0, 0);
        emitHypLine(selList[i].n, 0.65, mirrorCol, 0, 0);
      }
    }

    if (segs && segs.length) {
      const FADE_LO = 1, FADE_HI = 3.2, SMALL = 4, FADE_LEVELS = 8, FADE_SCALE = Math.sqrt(FADE_LO / FADE_HI);
      const makeTip = (T) => {
        if (!T) return null;
        const pt = projectIdeal(G, T);
        if (pt.atInf) return { atInf: true, r1: 0 };
        const r1 = !isUhp && !isKlein ? Math.sqrt((4 * G.Rpx * FADE_HI) / T[2]) : Math.sqrt(4 * pt.rad * FADE_HI);
        if (!(r1 > SMALL)) return { atInf: false, r1: 0 };
        const least = r1 >= 2 * SMALL ? 0 : Math.round(FADE_LEVELS * (2 - r1 / SMALL)) / FADE_LEVELS;
        return { atInf: false, x: pt.x, y: pt.y, r0: r1 * FADE_SCALE, r1, least };
      };
      for (let i = 0; i < segs.length; i++) {
        const seg = segs[i], a = seg[0], b = seg[1], spread = seg[2], tips = seg[3];
        const tip0 = tips && tips.length > 0 ? makeTip(tips[0]) : null;
        const tip1 = tips && tips.length > 1 ? makeTip(tips[1]) : null;
        const hasAtInf = isUhp && ((tip0 && tip0.atInf) || (tip1 && tip1.atInf));
        if (!hasAtInf && spread !== undefined && 4 * chartScale * spread <= FADE_LO) continue;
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
        projectInto(G, a, _pA);
        projectInto(G, b, _pB);
        let ax = _pA[0], ay = _pA[1], bx = _pB[0], by = _pB[1];
        if (!Number.isFinite(ax + ay + bx + by)) continue;
        if (useCull && Math.abs(ax - bx) < 0.35 && Math.abs(ay - by) < 0.35) continue;
        if (useCull && !hasAtInf && ((ax < -24 && bx < -24) || (ax > W + 24 && bx > W + 24))) continue;
        if (isUhp && Math.abs(n2 - n1) <= 1e-4 && (ay < -2000 || by < -2000)) {
          if (ay < -20 && by < -20) continue;
          if (ay < -20) { const t = (-20 - by) / (ay - by); ax = bx + t * (ax - bx); ay = -20; }
          else if (by < -20) { const t = (-20 - ay) / (by - ay); bx = ax + t * (bx - ax); by = -20; }
        }
        pushLineInst(n0, n1, n2, 0.65, ax, ay, bx, by, mirrorCol, 0, 0, 1, 1, tip0, tip1);
      }
    }
  }

  if (lineCount > 0) {
    const useArcStrip = !isEuclid && !isKlein;
    uploadSubBuf(gl, lineVbo, ctx.lineBuf, lineCount * LINE_FLOATS);
    bindChartProgram(ctx, frame, lineP, useArcStrip ? lineStripVao : lineVao);
    if (lineP.u.uArcStrip) gl.uniform1f(lineP.u.uArcStrip, useArcStrip ? 1.0 : 0.0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, useArcStrip ? LINE_STRIP_VERTS : 4, lineCount);
  }

  if (!isEuclid && ideal && ideal.length) {
    const hiCuspCol = toColor4Over(dark ? HI_CUSP_DARK : HI_CUSP_LIGHT, sharpLinear, gRgb, gCol);
    let hiCount = 0;
    const inkItems = [];
    for (let i = 0; i < ideal.length; i++) {
      const c = ideal[i], pt = projectIdeal(G, c.X);
      if (pt.atInf || pt.rad < 2.5 || (isUhp && (pt.x < -10 || pt.x > W + 10))) continue;
      const on = selC.has(c.f);
      if (on) hiCount++;
      inkItems.push(pt.x, pt.y, Math.max(1.3, Math.min(3.6, 0.2 * pt.rad)), on ? 1 : 0);
    }
    const totalDots = hiCount + (inkItems.length >> 2);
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
      for (let i = 0; i < inkItems.length; i += 4) {
        writeConeInst(coneBuf, cnt++, inkItems[i], inkItems[i + 1], inkItems[i + 2], 0, ink4, ZERO4);
      }
      uploadSubBuf(gl, coneVbo, coneBuf, cnt * CONE_FLOATS);
      bindChartProgram(ctx, frame, coneP, coneVao, false);
      if (coneP.u.uClipRim) gl.uniform1f(coneP.u.uClipRim, 0.0);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, cnt);
    }
  }
}

// ---- 9. Cone-point & corner marks ----

function drawConesLayer(ctx, frame) {
  const { drawCones, cones, inkRgb, inkLin, sharpLinear, gRgb, gCol, orders, frames, mark, markUnit, colors, isEuclid, G, pen } = frame;
  if (!drawCones) return false;
  if (!cones || !cones.length) return true;
  const { gl, coneP, coneVbo, coneVao, _p3 } = ctx;

  const coneMarkCol = toColor4Over([inkRgb[0], inkRgb[1], inkRgb[2], MARK_FADE], sharpLinear, gRgb, gCol);
  const ink4 = [inkLin[0], inkLin[1], inkLin[2], 1];
  ctx.ensureConeCap(cones.length);
  const coneBuf = ctx.coneBuf;
  let count = 0;
  const bigList = [];
  const shapeOf = (c, r) => {
    const nn = orders ? orders[c.f] : 0;
    if (!marked(nn) || r < 1.6 || !c.T) return [0, 0];
    return [nn, isEuclid
      ? markAngle(false, c.T, c.corner ? null : frames && frames[c.f], c.p)
      : markAngleChart(G.chart, G.uhpAngle, c.T, c.corner ? null : frames && frames[c.f], c.p)];
  };
  for (let i = 0; i < cones.length; i++) {
    const c = cones[i];
    if ((c.port && !c.corner) || (c.corner && !(orders && marked(orders[c.f])))) continue;
    if (mark && mark.has(c.f)) { bigList.push(c); continue; }
    if (!projectPointCulled(ctx, frame, c.p, 20, 24, _p3)) continue;
    const r = markRadius(_p3[2] / pen, (markUnit && markUnit[c.f]) || MARK_UNIT);
    if (r < 0.9) continue;
    const rad = (mark ? r * 0.8 : r) * pen;
    const [nn, ang] = shapeOf(c, rad);
    writeConeInst(coneBuf, count++, _p3[0], _p3[1], rad, 0, coneMarkCol, ZERO4, nn, ang);
  }
  for (let i = 0; i < bigList.length; i++) {
    const c = bigList[i];
    if (!projectPointCulled(ctx, frame, c.p, 20, 24, _p3)) continue;
    const r2 = pen * Math.max(1.6, Math.min(8.5, 1.3 * ((markUnit && markUnit[c.f]) || MARK_UNIT) * _p3[2] / pen));
    const fc = toColor3(safeHexRgb(colors[c.f], inkRgb), sharpLinear);
    const [nn, ang] = shapeOf(c, r2);
    writeConeInst(coneBuf, count++, _p3[0], _p3[1], r2, Math.max(0.6, r2 * 0.22), [fc[0], fc[1], fc[2], 1], ink4, nn, ang);
  }
  if (count > 0) {
    uploadSubBuf(gl, coneVbo, coneBuf, count * CONE_FLOATS);
    bindChartProgram(ctx, frame, coneP, coneVao);
    if (coneP.u.uClipRim) gl.uniform1f(coneP.u.uClipRim, 1.0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
  }
  return true;
}

// ---- Scene orchestrator ----

export function renderSceneContent(ctx, params) {
  const { gl } = ctx;
  const frame = ctx._frame;
  const isEuclid = params.isEuclid, G = params.G, sharpLinear = params.sharpLinear;
  const zoom = params.zoom ?? 1, scaleE = params.scaleE ?? 1, drawLines = params.drawLines !== false;

  const gRgb = parseHexRgb(params.ground), gCol = toColor3(gRgb, sharpLinear);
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
    isDisc: !isEuclid && G.chartId === 0, isUhp: !isEuclid && G.chartId === 1, isKlein: !isEuclid && G.chartId === 2,
    // (pen: what a pixel of the picture at zoom 1 is here. A wallpaper's zoom is a magnifying glass: at zoom 2 a band,
    // a mark and a mirror are twice as wide, and at a half, half, as they are in the atlas the other painter lays out,
    // so that nothing changes its size where a zoom goes from one painter to the other. Elsewhere a mark and a mirror
    // keep their pixels, and the widest band grows with the zoom and does not shrink with it)
    sharpLinear, pen: params.magnify && zoom > 0 ? zoom : 1, zWmax: params.wholeBands ? 1e4 : params.magnify && zoom > 0 ? zoom : Math.max(1, Number.isFinite(zoom) && zoom > 0 ? zoom : 1),
    chartScale: isEuclid ? scaleE : (G.chartId === 1 ? G.S : G.Rpx), chartRpx: isEuclid ? scaleE : G.Rpx,
    gRgb, gCol, edgeRgb, hiCol, inkRgb, inkLin, rimByF,
    dark: params.dark, ribbon: params.ribbon, collar: params.collar, byF: params.byF,
    colors: params.colors, selC: params.selC, selK: params.selK, litBands: params.litBands || params.selC, n,
    cones: params.cones, mark: params.mark, mirrorInk: params.mirrorInk,
    funnels: params.funnels, orders: params.orders, frames: params.frames, markUnit: params.markUnit,
    lines: params.lines, segs: params.segs, glides: params.glides, ideal: params.ideal,
    weave: params.weave, woven: params.woven, gap: params.gap, levelGap: params.levelGap, commas: params.commas,
    scaleE, lod: params.lod || 0, sceneR: params.sceneR || 0,
    useBlur: !!params.useBlur, travel: params.travel || 0,
    drawGround: params.drawGround !== false, drawCones: !!params.drawCones,
    drawLines, useCull: params.useCull !== false,
  });

  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  if (params.bandField) { drawBandField(ctx, frame, params.bandField); return ctx._sceneRes; }
  drawGroundLayer(ctx, frame);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const outlineFirst = isOutlineOnlyCollar(frame.collar);
  drawEuclidOpenTintLayer(ctx, frame);
  const funnelCount = drawFunnelTintLayer(ctx, frame);
  if (outlineFirst) drawRibbonsLayer(ctx, frame);
  drawCommasLayer(ctx, frame);
  drawWeaveLayer(ctx, frame);
  if (!outlineFirst) drawRibbonsLayer(ctx, frame);
  drawFunnelCuffsLayer(ctx, frame, funnelCount);
  drawLinesAndIdealLayer(ctx, frame);
  const drewCones = drawConesLayer(ctx, frame);

  const res = ctx._sceneRes;
  res.drewCones = drewCones;
  res.drewLines = drawLines;
  res.drewSegs = drawLines;
  res.drewIdeal = drawLines && !isEuclid;
  return res;
}
