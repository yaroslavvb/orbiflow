// chain-gl-insts.js — what the layers of the chain renderer share: how many numbers an instance has, how one is
// written, the inks, a program bound to the chart, and which tiles a picture need not draw.

import { glideInk, planeGlideInk, crossInk, arcInk, glowInk, markGlowInk, markRimInk, beyondInk, LIT_INK, LIT_RIM } from './marks.js';
import { projectInto } from './chart.js';
import { EUCLID_RING_COPIES } from './euclid-chart.js';
import { FRIEZE_PERIOD } from './euclid-rosette.js';
import { rgbaOverGroundToLin, parseCssColor } from './chain-gl-geom.js';
import { rgbToLin } from './gl-math.js';
import { DEEP_ENTER_LOG_Z } from './hyp-deep-zoom.js';
import { DISC_ID, UHP_ID, KLEIN_ID, BAND_ID, RADIAL_ID } from './chart-ids.js';
import { isStripGeom, stripToPx } from './strip-chart.js';
import { goesByLine } from './radial-chart.js';

export const DEFAULT_RING_HALF = 0.5 * EUCLID_RING_COPIES * FRIEZE_PERIOD;

export const CONE_FLOATS = 14;
export const LINE_FLOATS = 26;
export const WEAVE_FLOATS = 8;
export const WEAVE_SEGS = 16;
export const WEAVE_VERTS = (WEAVE_SEGS + 1) * 2;
export const LINE_STRIP_SEGS = 8;
export const LINE_STRIP_VERTS = (LINE_STRIP_SEGS + 1) * 2;

/** An ink of marks.js as numbers from 0 to 1, by night and by day: made once. */
const inksOf = (css) => ({ night: parseCssColor(css(true)), day: parseCssColor(css(false)) });
export const inkOf = (inks, dark) => (dark ? inks.night : inks.day);
export const GLOW = inksOf(glowInk), MARK_GLOW = inksOf(markGlowInk), MARK_RIM = inksOf(markRimInk);
/** The mark of a point that is lit, and the line round it. */
export const LIT_MARK = parseCssColor(LIT_INK), LIT_LINE = parseCssColor(LIT_RIM);
export const BEYOND = inksOf(beyondInk), BEYOND_FLUID = inksOf((dark) => beyondInk(dark, true));
export const GLIDE_E = inksOf(planeGlideInk), GLIDE_E_FLUID = inksOf((dark) => glideInk(dark, true));
export const CROSS_H = inksOf(crossInk), ARC_H = inksOf(arcInk);

export const ZERO4 = [0, 0, 0, 0];
const ONE_PX = Object.freeze([0, 1]), NONE_SMALL = Object.freeze([0, 0, 0, 0]);

/** An ink at the strength a mark of its size has, or one that is laid by and by. */
export const faded = (col, alpha) => (alpha < 0.99 ? [col[0], col[1], col[2], col[3] * alpha] : col);
export const toColor3 = (rgb, sharpLinear) => (sharpLinear ? rgbToLin(rgb) : rgb);
export function toColor4Over(rgba, sharpLinear, gRgb, gCol) {
  if (!sharpLinear) return rgba;
  // The shutter unpremultiplies transparent ink before encoding it. With
  // no ground in this layer, linearize RGB and leave coverage untouched.
  if (gCol === null) return [...rgbToLin(rgba), rgba[3]];
  return rgbaOverGroundToLin(rgba, gRgb, gCol);
}

/** Over so much of the scene's end the copies are let go (in a radial view over half of it): from so far short of its radius to so far. */
export const FADE_FROM = 0.65, FADE_TO = 0.03;
/** Past 16 times that end goes so much farther out for every e times that the zoom goes on; and from so far on, in logarithm, nothing is left of the ring: at 34 times it is half a pixel wide. */
const RING_GOES = 6, RING_GONE = 0.75;
/** So far from the disc's own middle the list goes at the least where the rim is in the window (chart.js, viewRadius). */
const TO_THE_RIM = 6.6;
/**
 * Where the scene of a picture ends, for what goes out there: sceneR from the middle, or 0 where the window holds no end of it.
 * On the disc that is a little short of the rim: at 16 times the copies go out from some 20 px off it to 10, and the last px are bare ground, or the light of the print (chain-gl-rim.js). Past 16 the scene is walked as far as the window sees, to the rim itself.
 * So the ring closes by and by there. Until Mon 28 Dec 2026 it was gone in the one picture in which a zoom passed 16, and came back in one on the way out: on 3333 the Weave's whole rim lit up at once.
 * (That list's own end is told from the middle of the camera, and with the rim beside the window it is two or three from there: hyp-deep-zoom.js, deepViewRadius. The ring lies by the rim wherever the window stands, and under a slider that has the list
 * end sooner too. Told by that end it lay in the middle of the window: at 17 times, with the rim 570 px beside it, the Quotient of 3333 had lost 30 % of its light.)
 */
export function sceneEnds(G, sceneR) {
  if (!G?.deep) return sceneR;
  const past = G.deep.logZ - DEEP_ENTER_LOG_Z;
  return sceneR > 0 && G.chartId === DISC_ID && G.deep.mode === 1 && past < RING_GONE ? Math.max(sceneR, TO_THE_RIM) + RING_GOES * Math.max(0, past) : 0;
}
/**
 * From where to where the pieces of a picture go out toward its end, by the third coordinate of a place: [z, z], with a scene that ends sceneR from the
 * middle. null: the window holds no end of it.
 */
export function fadeZ(G, sceneR) {
  // (in a radial view it ends inside the picture, where a tile is a few px wide, page-scene-reach.js, radialReach: a dark ring,
  //  and half as wide so. By a pixel's own place, not a copy's: nothing comes or goes at it as the picture moves)
  const radial = G.chartId === RADIAL_ID, end = sceneEnds(G, sceneR);
  if (G.chartId === UHP_ID || G.chartId === BAND_ID || goesByLine(G) || !(radial ? end > 1 : end > 2.5)) return null;
  return [Math.cosh(end - (radial ? 0.35 : FADE_FROM)), Math.cosh(end - FADE_TO)];
}
export function setFadeZUniform(gl, uFadeZ, isEuclid, G, sceneR, open = false) {
  if (uFadeZ === undefined || uFadeZ === null) return;
  const z = isEuclid || open ? null : fadeZ(G, sceneR);
  gl.uniform2f(uFadeZ, z ? z[0] : 0.0, z ? z[1] : 0.0);
}

/**
 * A program that a layer draws with next, told of the chart. All of that but the fade toward the scene's end is the same in the whole picture, and a program keeps what it was told: so it is told once in a picture (frame.told: chain-gl-layers.js,
 * renderSceneContent), however often it is bound. (Until Tue 29 Dec 2026 before each draw: 228 of the 724 calls for a picture of ××'s Pebbles.)
 */
export function bindChartProgram(ctx, frame, progObj, vao = null, isEuclid = frame.isEuclid, rpx = frame.chartRpx, open = false) {
  const { gl } = ctx, plane = isEuclid ? `flat ${rpx}` : rpx;
  gl.useProgram(progObj.prog);
  if (vao) gl.bindVertexArray(vao);
  if (frame.told?.get(progObj) !== plane) tellChart(ctx, frame, progObj, isEuclid, rpx);
  frame.told?.set(progObj, plane);
  setFadeZUniform(gl, progObj.u.uFadeZ, isEuclid, frame.G, frame.sceneR, open);
}
function tellChart(ctx, frame, progObj, isEuclid, rpx) {
  const { gl } = ctx;
  const { W, H, G, fboDpr } = frame;
  gl.uniform2f(progObj.u.uSize, W, H);
  gl.uniform2f(progObj.u.uCenter, G.cx, G.cy);
  gl.uniform1f(progObj.u.uRpx, !isEuclid && G.deep ? 1 : rpx);
  gl.uniform1f(progObj.u.uDpr, fboDpr);
  ctx.setChartUniforms(progObj.u, G, isEuclid);
  if (progObj.u.uPen) gl.uniform2f(progObj.u.uPen, frame.px ? frame.px[0] : 0, frame.px ? frame.px[1] : 1);
  if (progObj.u.uLineRoom) gl.uniform1f(progObj.u.uLineRoom, frame.lineRoom > 0 ? Math.min(1e6, frame.lineRoom) : 1e6);
  if (progObj.u.uLinePen) gl.uniform2f(progObj.u.uLinePen, ...(frame.linePen || ONE_PX));
  if (progObj.u.uSmall) gl.uniform4f(progObj.u.uSmall, ...((!isEuclid && frame.small) || NONE_SMALL));
}

export function uploadSubBuf(gl, vbo, buf, floatCount, byteOff = 0) {
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferSubData(gl.ARRAY_BUFFER, byteOff, buf.subarray(0, floatCount));
}

/** The first `count` squares of ctx.coneBuf, which the cones' shader cuts to marks, dots, arcs and arrowheads. */
export function drawConeInsts(ctx, frame, count, clipRim, isEuclid = frame.isEuclid) {
  const { gl, coneP } = ctx;
  uploadSubBuf(gl, ctx.coneVbo, ctx.coneBuf, count * CONE_FLOATS);
  bindChartProgram(ctx, frame, coneP, ctx.coneVao, isEuclid);
  if (coneP.u.uClipRim) gl.uniform1f(coneP.u.uClipRim, clipRim);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
}

export function writeInstMat3(buf, idx, T, G = null) {
  const o = idx * 9;
  if (G && G.chartId === UHP_ID && !G.deep) {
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

export function writeConeInst(buf, idx, px, py, r, sw, fill, stroke, nn = 0, ang = 0) {
  const o = idx * CONE_FLOATS;
  buf[o] = px; buf[o + 1] = py; buf[o + 2] = r; buf[o + 3] = sw;
  buf[o + 4] = fill[0]; buf[o + 5] = fill[1]; buf[o + 6] = fill[2]; buf[o + 7] = fill[3];
  buf[o + 8] = stroke[0]; buf[o + 9] = stroke[1]; buf[o + 10] = stroke[2]; buf[o + 11] = stroke[3];
  buf[o + 12] = nn; buf[o + 13] = ang;
}

const _strip = [0, 0];
/** Hyp Disc/UHP/Klein ball-bound frustum/scale cull; returns k0 (>= 0) or -1 if culled. */
export function cullHypBall(frame, entry, T, least, pad = 0) {
  const { G, W, isDisc, isUhp, isBand, isKlein, useCull, small } = frame, minScale = small ? Math.max(least, small[0]) : least;
  if (!useCull || frame.isEuclid || G?.deep || T[8] < 1) return 0;
  const chartId = isUhp ? UHP_ID : isKlein ? KLEIN_ID : isDisc ? DISC_ID : G?.chartId, strip = !!G && chartId === RADIAL_ID && isStripGeom(G);
  if (chartId !== DISC_ID && chartId !== UHP_ID && chartId !== KLEIN_ID && chartId !== BAND_ID && !strip) return 0;
  const p0x = T[2], p0y = T[5], p0z = T[8];
  const H = frame.H ?? G.H;
  const hasBox = Number.isFinite(W) && W > 0 && Number.isFinite(H) && H > 0;
  if (strip) {
    // (the ball reaches as far along the line as in the band, and off it as far as it is large; and a copy is as tall everywhere)
    const c = 1 / Math.sqrt(1 + p0y * p0y), [x, y] = stripToPx(G, Math.asinh(p0x * c), Math.asinh(p0y), _strip), along = G.S * Math.asinh(entry.sinhMaxR * c) + pad, off = G.S * Math.asinh(entry.sinhMaxR) + pad, [rx, ry] = G.upright ? [off, along] : [along, off];
    return hasBox && (x + rx < 0 || x - rx > W || y + ry < 0 || y - ry > H) ? -1 : G.S;
  }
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
  if (chartId === DISC_ID) {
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
  if (chartId === KLEIN_ID) {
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
export function projectPointCulled(frame, p, euMargin, hypMargin, out) {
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

// ---- 3. Hyperbolic open funnel tint & level lines ----

export const funnelSeen = new Float64Array(3);   // (a funnel's [skip, showLevels, rho]: chart.js, funnelView)
