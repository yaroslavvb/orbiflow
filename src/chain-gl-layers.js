// chain-gl-layers.js — a scene as the chain renderer (chain-gl.js) paints it, layer by layer (renderSceneContent): the ground,
// the open ends' tint, the commas, the cuffs and the marks here; the weaves in chain-gl-weaves.js, the ribbons in
// chain-gl-ribbons.js, the lines in chain-gl-lines.js, and what the layers share in chain-gl-insts.js.

import { isOutlineOnlyCollar } from './prints.js';
import { litEntries } from './scene-by-feature.js';
import { LIT_MIRROR, litApart, MARK_SHAPE_MIN, MARK_FILL, MARK_REACH, markMost, lineRoom, markRefScale, largeMarkSize, plainMarkSize, markPen, markRim, marked, isPort, isBend, markTurn, markHeading, MARK_UNIT, beyondCorners } from './marks.js';
import { projectInto, uhpReachSeen, funnelView, bandReachSeen } from './chart.js';
import { projectEuclidInto, euclidMarkAngle } from './euclid-chart.js';
import { ringEdges } from './euclid-draw.js';
import { cornerFrom } from './chart-common.js';
import { deepSquare, deepWindow, writeDeepNormal } from './hyp-deep-zoom.js';
import { unitLn } from './hyp.js';
import { rimRgb, isCollapsedPoly } from './chain-gl-geom.js';
import { colorAt, parseHexRgb, safeHexRgb } from './gl-math.js';
import { DEFAULT_RING_HALF, faded, inkOf, MARK_RIM, LIT_MARK, LIT_LINE, GLOW, BEYOND_FLUID, BEYOND, ZERO4, toColor3, toColor4Over, bindChartProgram, uploadSubBuf, drawConeInsts, writeInstMat3, writeConeInst, projectPointCulled, funnelSeen } from './chain-gl-insts.js';
import { drawRibbonsLayer, drawBandField, drawLineField, comesInSight, largestPx, middleScale, strandsOf } from './chain-gl-ribbons.js';
import { drawLinesLayer } from './chain-gl-lines.js';
import { isBareByRim, smallOf, tellRim } from './chain-gl-rim.js';
import { drawWeaveLayer } from './chain-gl-weaves.js';
import { isLaidFlat } from './chain-gl-flat.js';
import { FINE_PX } from './smooth.js';
import { DISC_ID, UHP_ID, KLEIN_ID, BAND_ID, RADIAL_ID } from './chart-ids.js';

const DEFAULT_INK_DARK = [0.91, 0.91, 0.93];
const DEFAULT_INK_LIGHT = [0.133, 0.133, 0.165];

const RING_TINT_SEGS = 128;
const RING_COS = new Float32Array(RING_TINT_SEGS + 1);
const RING_SIN = new Float32Array(RING_TINT_SEGS + 1);
for (let i = 0; i <= RING_TINT_SEGS; i++) {
  const a = (i * 2 * Math.PI) / RING_TINT_SEGS;
  RING_COS[i] = Math.cos(a);
  RING_SIN[i] = Math.sin(a);
}

// ---- Ground ----

function drawGroundLayer(ctx, frame) {
  if (!frame.drawGround) return;
  const { gl, groundP, emptyVao } = ctx;
  const { W, targetW, H, targetH, G, isEuclid } = frame, col = ctx.sheets.ground(ctx, frame) || frame.gCol;
  gl.disable(gl.BLEND);
  bindChartProgram(ctx, frame, groundP, emptyVao);
  gl.uniform2f(groundP.u.uInvPxScale, W / targetW, H / targetH);
  if (groundP.u.uOpaqueRim !== undefined && groundP.u.uOpaqueRim !== null) {
    gl.uniform1f(groundP.u.uOpaqueRim, (frame.useBlur && !isEuclid && G.chartId !== UHP_ID && G.chartId !== BAND_ID) ? 1.0 : 0.0);
  }
  gl.uniform3f(groundP.u.uGround, col[0], col[1], col[2]);
  if (groundP.u.uPast) tellRim(gl, groundP.u, frame);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// ---- Euclidean open half-plane tint ----

const tintQuad = new Float64Array(8);
function drawEuclidOpenTintLayer(ctx, frame) {
  const { isEuclid, isEuclidRing, euclidGeom, isFluidMarks, lines, W, H, scaleE, G, dark, sharpLinear, gRgb, gCol, fboDpr } = frame;
  if (!isEuclid || !lines || !lines.length) return;
  if (isEuclidRing) {
    const edges = ringEdges(euclidGeom, lines);
    if (!edges) return;
    const [rInner, rOuter] = edges, cx = euclidGeom.cx, cy = euclidGeom.cy;
    const rFar = cornerFrom(cx, cy, W, H) + 4;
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
      const openFill = toColor4Over(inkOf(isFluidMarks ? BEYOND_FLUID : BEYOND, dark), sharpLinear, gRgb, gCol);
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
    const q = beyondCorners(tintQuad, l, big, G.cx, G.cy, scaleE), base = openCount * 12;
    ctx.ensureFlatCap(base + 12);
    const b = ctx.flatBuf;
    // (two triangles of the four corners: 0 1 2 and 0 2 3)
    for (let k = 0; k < 6; k++) b[base + k] = q[k];
    b[base + 6] = q[0]; b[base + 7] = q[1]; b[base + 8] = q[4]; b[base + 9] = q[5]; b[base + 10] = q[6]; b[base + 11] = q[7];
    openCount++;
  }
  if (openCount > 0) {
    uploadSubBuf(gl, flatVbo, ctx.flatBuf, openCount * 12);
    gl.useProgram(flatP.prog);
    gl.bindVertexArray(flatVao);
    gl.uniform2f(flatP.u.uSize, W, H);
    const openFill = toColor4Over(inkOf(BEYOND, dark), sharpLinear, gRgb, gCol);
    gl.uniform4f(flatP.u.uColor, openFill[0], openFill[1], openFill[2], openFill[3]);
    gl.drawArrays(gl.TRIANGLES, 0, openCount * 6);
  }
}

const seenIn = [0, 0, 0];
/** Past 16 times: the square of the window that a funnel's tint, its cuff and its levels are seen in, into seenIn; false where that is out of it. n: its cuff's normal, towards the pattern; win: deepWindow. */
function funnelSquare({ G: { deep }, W, H }, { c, r }, n) {
  if (Math.asinh(n[0] * c[0] + n[1] * c[1] - n[2] * c[2]) > r + 0.1) return false;
  // (in the camera's half-plane the cuff is half a circle on its foot, and the funnel lies within it, or is all the rest)
  const a = n[1] - n[2], wide = a > 1e-9 ? 1 / a : Infinity;
  return deepSquare(deep, W, H, wide < Infinity ? -n[0] * wide : 0, 0, wide, seenIn);
}

function drawFunnelTintLayer(ctx, frame) {
  const { isEuclid, funnels, dark, G, W, H, selC, colors, gRgb, gCol, sharpLinear } = frame;
  let funnelCount = 0;
  if (isEuclid || !funnels || !funnels.length) return 0;

  ctx.ensureFunnelCap(funnels.length);
  const funnelBuf = ctx.funnelBuf;
  const win = G.deep ? deepWindow(G.deep, W, H) : null;
  const baseTint = dark ? 0.16 : 0.1;
  const baseLevel = dark ? 0.5 : 0.42;
  for (let i = 0; i < funnels.length; i++) {
    const l = funnels[i], fn = l.n;
    funnelView(G, fn, G.Rpx, funnelSeen);
    if (funnelSeen[0] || (win && !funnelSquare(frame, win, unitLn(fn)))) continue;
    const showLevels = funnelSeen[1];
    let nx = fn[0], ny = fn[1];
    const nz = fn[2];
    if (G.chartId === UHP_ID) {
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
    if (win) { writeDeepNormal(funnelBuf, o, G.deep, ...unitLn(fn));   /* (the camera's frame is not the chart's) */ funnelBuf[o + 7] = seenIn[0]; funnelBuf[o + 10] = seenIn[1]; funnelBuf[o + 11] = seenIn[2]; }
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

// ---- Native WebGL2 smooth Commas ----

function drawCommasLayer(ctx, frame) {
  const { commas, n, rimByF, byF, isEuclid, isDisc, isUhp, isBand, scaleE, G, W, H, colors, sharpLinear, edgeRgb, fboDpr } = frame;
  if (!commas || !commas.polys) return;
  const { gl, commaP, instVbo, loInstVbo, fineInstVbo, _p3 } = ctx, seenAt = fboDpr * frame.nearer, matG = isUhp ? G : null;

  for (let f = n - 1; f >= 0; f--) {
    const polys = commas.polys[f], C = commas.frames && commas.frames[f], size = commas.size ? commas.size[f] : 0;
    if (!polys || !C || !(size > 0)) continue;
    const list = (commas.usesRims && commas.usesRims[f] && rimByF) ? rimByF[f] : (byF[f] || []);
    if (!list.length) continue;
    const entry = ctx.getCommaEntry(polys, C, !isEuclid);
    if (!entry.hi) continue;
    const underPolys = commas.under && commas.under[f];
    const underEntry = underPolys && underPolys.length ? ctx.getCommaEntry(underPolys, C, !isEuclid) : null;
    const widest = underEntry && underEntry.maxR > entry.maxR ? underEntry : entry, far = widest.maxR;
    const off = seenAt ? Math.max(entry.off, underEntry ? underEntry.off : 0) : 0;
    ctx.ensureInstCap(list.length);
    const { instBuf, loInstBuf, fineInstBuf } = ctx;
    let hiCount = 0, loCount = 0, fineCount = 0, finePx = 0;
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
      if (off && useHi) {
        // (finer pieces, for a copy that is in the window and so large there that one sees those of every picture)
        const px = seenAt * (isEuclid ? scaleE : largestPx(G, [c.T[2], c.T[5], c.T[8]], widest));
        if (off * px > FINE_PX && (isEuclid || comesInSight(frame, widest, c.T))) { writeInstMat3(fineInstBuf, fineCount++, c.T, matG); finePx = Math.max(finePx, px); continue; }
      }
      writeInstMat3(useHi ? instBuf : loInstBuf, useHi ? hiCount++ : loCount++, c.T, matG);
    }
    if (!hiCount && !loCount && !fineCount) continue;
    const colRgb = parseHexRgb(colorAt(colors, f));
    const col = toColor3(colRgb, sharpLinear);
    bindChartProgram(ctx, frame, commaP);
    if (loCount) uploadSubBuf(gl, loInstVbo, loInstBuf, loCount * 9);
    if (hiCount) uploadSubBuf(gl, instVbo, instBuf, hiCount * 9);
    if (fineCount) uploadSubBuf(gl, fineInstVbo, fineInstBuf, fineCount * 9);
    const drawTier = (ent, its, rgb) => {
      gl.uniform4f(commaP.u.uColor, rgb[0], rgb[1], rgb[2], 1.0);
      const lay = (mesh, vbo, many) => { ctx.bindCommaInstAttrib(mesh, vbo, 0); gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.vertCount, many); };
      if (loCount && ent.lo) lay(ent.lo, loInstVbo, loCount);
      if (hiCount && ent.hi) lay(ent.hi, instVbo, hiCount);
      if (fineCount) lay(ctx.finerFigure(ent, its, C, !isEuclid, finePx), fineInstVbo, fineCount);
    };
    if (underEntry && underEntry.hi) {
      // (the dark line round a figure is a larger one under it, and by the foot of the half-plane it goes as lines do: chain-gl-rim.js, WHOLE)
      const { small } = frame;
      if (small) gl.uniform4f(commaP.u.uSmall, small[2], small[3], small[2], small[3]);
      drawTier(underEntry, underPolys, toColor3(rimRgb(colRgb, edgeRgb), sharpLinear));
      if (small) gl.uniform4f(commaP.u.uSmall, ...small);
    }
    drawTier(entry, polys, col);
  }
}

// ---- Open funnel cuffs ----

function drawFunnelCuffsLayer(ctx, frame, funnelCount) {
  if (!(funnelCount > 0)) return;
  const { gl, funnelCuffP, funnelVao } = ctx;
  const { G, hiCol } = frame;
  bindChartProgram(ctx, frame, funnelCuffP, funnelVao, false, G.Rpx);
  gl.uniform4f(funnelCuffP.u.uHiCol, hiCol[0], hiCol[1], hiCol[2], hiCol[3]);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, funnelCount);
}

// ---- Cone-point & corner marks ----

function drawConesLayer(ctx, frame) {
  const { drawCones, cones, inkRgb, inkLin, sharpLinear, gRgb, gCol, orders, frames, mark, markUnit, most, colors, isEuclid, isEuclidRing, euclidGeom, G, pen, scaleE, W, H } = frame;
  if (!drawCones) return false;
  if (!cones || !cones.length) return true;
  const { _p3 } = ctx;

  // (the line round a mark, and the mark, as disc-paint-2d.js, paintCones, has them; and those of a point that is lit)
  const inkedIn = (rgba) => faded(toColor4Over(rgba, sharpLinear, gRgb, gCol), frame.laid), inksOf = (line, [r, g, b]) => ({ outline: inkedIn(line), fill: inkedIn([r, g, b, MARK_FILL]) });
  const plain = inksOf(inkOf(MARK_RIM, frame.dark), inkRgb), lit = inksOf(LIT_LINE, LIT_MARK);
  const ink4 = [inkLin[0], inkLin[1], inkLin[2], 1];
  const kRef = markRefScale(isEuclid ? 'E' : 'H', isEuclidRing ? euclidGeom : G, scaleE);
  const ringHalf = euclidGeom?.ringHalf || DEFAULT_RING_HALF;
  ctx.ensureConeCap(2 * cones.length);
  const coneBuf = ctx.coneBuf;
  let count = 0;
  const bigList = [];
  const ringDir = [1, 0], out = MARK_REACH * most * pen;
  const shapeOf = (c, r) => {
    const nn = orders ? orders[c.f] : 0;
    if (!marked(nn) || r < MARK_SHAPE_MIN || !c.T) return [0, 0];
    return [nn, isEuclidRing ? euclidMarkAngle(euclidGeom, c.p, markHeading(c, frames, ringDir)) : markTurn(c, frames, !isEuclid, G.chart, G.uhpAngle, G)];
  };
  const projectCone = (p) => {
    if (isEuclidRing) {
      if (!p || p[0] < -ringHalf - 1e-6 || p[0] >= ringHalf - 1e-6) return false;
      projectEuclidInto(euclidGeom, p, _p3);
      return _p3[0] >= -out && _p3[0] <= W + out && _p3[1] >= -out && _p3[1] <= H + out;
    }
    return projectPointCulled(frame, p, out, out, _p3);
  };
  for (let i = 0; i < cones.length; i++) {
    const c = cones[i];
    if (isPort(c) || isBend(c, orders)) continue;
    if (mark && mark.has(c.f)) { bigList.push(c); continue; }
    if (!projectCone(c.p)) continue;
    const u = (markUnit && markUnit[c.f]) || MARK_UNIT;
    const rRes = plainMarkSize(_p3[2], kRef, u, mark, most, pen);
    if (!(rRes.alpha > 0)) continue;
    const rad = rRes.r;
    const [nn, ang] = shapeOf(c, rad), { outline, fill } = c.lit ? lit : plain;
    // The line lies under the fill. Keep both in one instanced draw.
    writeConeInst(coneBuf, count++, _p3[0], _p3[1], rad, markRim(rad, most * pen), ZERO4, faded(outline, rRes.alpha), nn, ang);
    writeConeInst(coneBuf, count++, _p3[0], _p3[1], rad, 0, faded(fill, rRes.alpha), ZERO4, nn, ang);
  }
  for (let i = 0; i < bigList.length; i++) {
    const c = bigList[i];
    if (!projectCone(c.p)) continue;
    const u = (markUnit && markUnit[c.f]) || MARK_UNIT;
    const rRes = largeMarkSize(_p3[2], kRef, u, most, pen);
    if (!(rRes.alpha > 0)) continue;
    const r2 = rRes.r;
    const fc = toColor3(safeHexRgb(colors[c.f], inkRgb), sharpLinear);
    const [nn, ang] = shapeOf(c, r2);
    writeConeInst(coneBuf, count++, _p3[0], _p3[1], r2, markPen(r2), [fc[0], fc[1], fc[2], rRes.alpha], faded(ink4, rRes.alpha), nn, ang);
  }
  if (count > 0) {
    frame.submitted = true;
    drawConeInsts(ctx, frame, count, isEuclidRing ? 0.0 : 1.0);
  }
  return true;
}

// ---- Scene orchestrator ----

/** The lines of the group; and those of a mirror that is lit over them, in the yellow (gen-omit.js). */
function drawGroupLines(ctx, frame) {
  const apart = litApart(frame), { lines, segs, glides, funnels, mirrorInk } = frame;
  if (!apart) { drawLinesLayer(ctx, frame); return; }
  drawLinesLayer(ctx, Object.assign(frame, apart.others));
  drawLinesLayer(ctx, Object.assign(frame, apart.lit, { glides: null, funnels: null, mirrorInk: LIT_MIRROR }));
  Object.assign(frame, { lines, segs, glides, funnels, mirrorInk });
}

const some = (list) => !!(list && list.length);
/**
 * The programs that a picture of these parts is drawn with, by their names in chain-gl.js: so that each has made its first draw before the
 * picture that needs it, and what it has no need of does not keep it waiting. `alone`: the marks, over a pattern that another painter has.
 */
export function programsOfScene({ kind, alone = false, collar, isChosen = false, weave, woven, commas, funnels, cones, lines, segs, glides, sceneIdeal }) {
  const names = new Set();
  if (some(cones)) names.add('cone');
  if (some(segs) || some(glides) || (some(lines) && lines.some((l) => !l.open))) names.add('line');
  if (alone) return names;
  names.add('ground');
  if (kind === 'E' && some(lines) && lines.some((l) => l.open)) names.add('flat');
  if (some(funnels)) names.add('funnel').add('funnelCuff');
  if (commas?.polys?.some(Boolean)) names.add('comma');
  if (some(weave)) { names.add('weave'); if (woven) names.add('kagomePoly'); }
  if (!some(collar)) return names;
  if (collar.byTile && kind !== 'E') { if (collar.some((e) => e?.cusps?.length)) names.add('cuspFill'); return names.add('sheetFill').add('sheetLine'); }
  if (kind === 'E' && isLaidFlat(collar)) { names.add('flatSheet'); if (!isChosen || collar.ofNone) return names; }      // (what is chosen of the stones has a light about it, which the strands lay)
  for (const got of collar) for (const poly of got ? strandsOf(got) : []) {
    if (!poly) continue;
    if (poly.look !== 'fill') names.add(isCollapsedPoly(poly) ? 'dot' : 'ribbon');
    else { names.add('comma'); if (poly.cuspE > 0 && some(sceneIdeal)) names.add('cuspFill'); }
  }
  return names;
}

export function renderSceneContent(ctx, params, fluidMarks = false) {
  const { gl } = ctx;
  const frame = ctx._frame;
  const isEuclid = params.isEuclid, G = params.G, sharpLinear = params.sharpLinear;
  const zoom = params.zoom ?? 1, scaleE = params.scaleE ?? 1, drawLines = params.drawLines !== false;

  const gRgb = parseHexRgb(params.ground), gCol = fluidMarks ? null : toColor3(gRgb, sharpLinear);
  const edgeRgb = parseHexRgb(params.edge);
  const hiCol = toColor4Over(inkOf(GLOW, params.dark), sharpLinear, gRgb, gCol);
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

  const penHere = params.px && (isEuclid || !G.deep) ? params.px : null, { finer = 1, folded = false } = params, whole = Number.isFinite(zoom) && zoom > 0 ? zoom / finer : 1;
  Object.assign(frame, {
    W: params.W, H: params.H, targetW: params.targetW, targetH: params.targetH,
    fboDpr: params.fboDpr, G, isEuclid,
    isEuclidRing: !!(isEuclid && params.euclidChart === 'ring' && params.euclidGeom),
    euclidGeom: params.euclidGeom || null,
    isFluidMarks: !!params.isFluidMarks,
    isDisc: !isEuclid && G.chartId === DISC_ID && !G.deep, isUhp: !isEuclid && G.chartId === UHP_ID, isKlein: !isEuclid && G.chartId === KLEIN_ID, isBand: !isEuclid && G.chartId === BAND_ID, isRadial: !isEuclid && G.chartId === RADIAL_ID,
    // (pen: what a pixel of the picture at zoom 1 is here. A wallpaper's zoom is a magnifying glass: at zoom 2 a band,
    // a mark and a mirror are twice as wide, and at a half, half, as they are in the atlas the other painter lays out,
    // so that nothing changes its size where a zoom goes from one painter to the other. Elsewhere a mark and a mirror
    // keep their pixels, and the widest band grows with the zoom and does not shrink with it.
    // laid: how strong the marks and the lines are over the folding painter's picture, where they come in as those of its atlas go (domain-cell.js, marksLook)
    // px: a picture that the Surface wears has them wide by the plane's own measure, torus-print.js, penOf: so much of its
    // unit to a px, and how far that has gone over to one width all over the picture, which is what it is in the middle.
    // finer: a part of such a picture, painted so many times as large as the picture, disc.js, setPart: its pixels are the picture's. linePen: so is a px of the lines that go by no other rule, chain-gl-shaders.js; and
    // where the folding painter drew that picture, it is as wide by the plane's measure as in its cell, torus-print.js, foldedPen)
    finer, linePen: folded && penHere ? [penHere[0], 0] : [0, finer], px: penHere && [(1 - penHere[1]) * penHere[0], penHere[1] ? penHere[1] * penHere[0] * middleScale(G) : 0], pxUnit: penHere ? penHere[0] : 0,
    sharpLinear, laid: params.laid ?? 1, pen: penHere ? 1 : params.magnify ? whole * finer : finer, zWmax: params.wholeBands ? 1e4 : penHere ? 1 : (params.magnify ? whole : Math.max(1, whole)) * finer,
    chartScale: isEuclid ? scaleE : (G.chartId === UHP_ID || G.chartId === BAND_ID ? G.S : G.Rpx), chartRpx: isEuclid ? scaleE : G.Rpx,
    gRgb, gCol, edgeRgb, hiCol, inkRgb, inkLin, rimByF,
    dark: params.dark, ribbon: params.ribbon, collar: params.collar, byF: params.byF, collarByF: params.collarByF || null,
    colors: params.colors, selC: params.selC, selK: params.selK, litBands: litEntries(params.collar, params.litBands || params.selC), n,
    cones: params.cones, mark: params.mark, mirrorInk: params.mirrorInk,
    // (the picture's largest mark, by which the marks and the lines of the group are drawn: marks.js. A cell that is painted for the folding painter is told that of the picture which it is for)
    most: params.most || markMost(params.W, params.H), lineRoom: isEuclid ? 0 : params.lineRoom || lineRoom(params.model),
    funnels: params.funnels, orders: params.orders, frames: params.frames, markUnit: params.markUnit,
    lines: params.lines, segs: params.segs, glides: params.glides, sceneIdeal: params.sceneIdeal,
    weave: params.weave, woven: params.woven, gap: params.gap, levelGap: params.levelGap, commas: params.commas,
    scaleE, zoom, scene: params.scene || null, model: params.model || null, view: params.view || null,
    // (nearer: 0 where the picture stands as it opens, or from farther off; else how many times nearer than its own pixels it is looked at: 1, and more for a field)
    lod: params.lod || 0, sceneR: params.sceneR || 0, nearer: params.nearer || 0,
    useBlur: !!params.useBlur, travel: params.travel || 0,
    fluidMarks, submitted: false, generatorLine: null, told: new Map(),
    drawGround: !fluidMarks && params.drawGround !== false, drawCones: !!params.drawCones,
    drawLines, useCull: params.useCull !== false, noLines: !!params.noLines, marksOff: !!params.marksOff, alone: !!params.alone,
  });
  frame.small = smallOf(frame);

  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);
  if (params.bandField) { drawBandField(ctx, frame, params.bandField); return ctx._sceneRes; }
  if (params.lineField) { drawLineField(ctx, frame, params.lineField); return ctx._sceneRes; }
  drawGroundLayer(ctx, frame);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  if (fluidMarks) {
    // Only transparent ink above a separately rendered picture. Match the
    // Canvas order and count work actually submitted, even for empty scenes.
    if (params.openTint) drawEuclidOpenTintLayer(ctx, frame);
    drawGroupLines(ctx, frame);
    drawConesLayer(ctx, frame);
    return { drewCones: true, drewLines: true, drewSegs: true, submitted: frame.submitted, generatorLine: frame.generatorLine };
  }
  const outlineFirst = isOutlineOnlyCollar(frame.collar);
  drawEuclidOpenTintLayer(ctx, frame);
  const funnelCount = params.noFunnelFill ? 0 : drawFunnelTintLayer(ctx, frame);
  if (outlineFirst) drawRibbonsLayer(ctx, frame);
  drawCommasLayer(ctx, frame);
  drawWeaveLayer(ctx, frame);
  if (!outlineFirst) drawRibbonsLayer(ctx, frame);
  if (funnelCount > 0 && !params.noCuffs) drawFunnelCuffsLayer(ctx, frame, funnelCount);
  drawGroupLines(ctx, frame);
  const drewCones = drawConesLayer(ctx, frame);

  const res = ctx._sceneRes;
  res.drewCones = drewCones;
  res.drewLines = drawLines;
  res.drewSegs = drawLines;
  res.bareByRim = isBareByRim(frame);
  res.submitted = frame.submitted;
  res.generatorLine = frame.generatorLine;
  return res;
}
