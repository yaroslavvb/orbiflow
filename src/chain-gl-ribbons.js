// chain-gl-ribbons.js — the ribbons of the chainmail as the chain renderer draws them: a strand at its three sizes, the
// fills, the discs at a cusp, and the bands and lines of a field.

import { scaleMax } from './chart.js';
import { deepPixelScale, deepProjectInto, deepSquare, deepUnproject, deepWindow, writeDeepNormal } from './hyp-deep-zoom.js';
import { inkAsInLight, rimRgb } from './chain-gl-geom.js';
import { colorAt, parseHexRgb } from './gl-math.js';
import { ringStep } from './paint-2d.js';
import { FINE_PX } from './smooth.js';
import { radialDr } from './radial-chart.js';
import { DISC_ID, UHP_ID, BAND_ID, RADIAL_ID } from './chart-ids.js';
import { toColor3, setFadeZUniform, bindChartProgram, uploadSubBuf, writeInstMat3, cullHypBall } from './chain-gl-insts.js';

const DEFAULT_CENTER_PT = [0, 0, 1], deepAt = [0, 0, 0], NO_BAND = Object.freeze({});

/**
 * How many px the plane's unit has where a copy is drawn largest: at its nearest place to the middle of a round picture, and at the farthest too of a radial one, the equal-area view of which grows outward; at
 * its highest in the half-plane and in the band, but no larger than the picture has any.
 */
export function largestPx(G, p, { maxR, maxScaleMul }) {
  if (G.deep) {
    const { deep, W, H } = G;
    deepProjectInto(deep, W, H, p, deepAt);
    return Math.min(deepPixelScale(deep, W, H, deepAt[0], deepAt[1]) * maxScaleMul, windowOf(G).px);
  }
  if (G.chartId === UHP_ID) return Math.min(Math.max(1, G.y0), scaleMax(G, p) * maxScaleMul);
  if (G.chartId === BAND_ID) return Math.min(G.S, scaleMax(G, p) * maxScaleMul);
  const way = Math.acosh(Math.max(1, p[2])), at = (d) => scaleMax(G, [Math.sinh(d), 0, Math.cosh(d)]), near = at(Math.max(0, way - maxR));
  return G.chartId === RADIAL_ID ? Math.max(near, at(way + maxR)) : near;
}

const windows = new WeakMap();
/**
 * The window of the deep camera, told once for a picture: px, the most that the plane's unit has in it, by nine of its places; its middle p, and how far from there its corners lie (none where the rim comes into it).
 * (Until Fri 25 Dec 2026 the nine were asked for every copy, and the Rings of ∗237 took half as long again at 58 times)
 */
function windowOf(G) {
  let got = windows.get(G);
  if (!got) {
    const { deep, W, H } = G, [p, ...ends] = [[0.5, 0.5], [0, 0], [0, 1], [1, 0], [1, 1]].map(([x, y]) => deepUnproject(deep, W, H, x * W, y * H)?.p);
    windows.set(G, (got = {
      px: Math.max(...[0, 0.5, 1].flatMap((u) => [0, 0.5, 1].map((v) => deepPixelScale(deep, W, H, u * W, v * H)))),
      p, far: p && ends.every(Boolean) ? Math.max(...ends.map((q) => Math.acosh(Math.max(1, p[2] * q[2] - p[0] * q[0] - p[1] * q[1])))) : undefined,
    }));
  }
  return got;
}
/**
 * The circle about that window for one strand: its middle, and as cosh of how far from there, within: a point of the outline of a copy that comes into the window, and beside: the middle of such a copy. The camera shows next to nothing of
 * the plane, and is handed every copy all the same. null: any copy may come into the picture, for the rim does, or it is not that camera's.
 */
function sightFor(G, poly, entry, ribbon, maxR = entry.maxR) {
  const { p, far } = G.deep ? windowOf(G) : {};
  if (far === undefined) return null;
  // (wider by the way from any place of the outline to the nearest of its points, half its longest piece, and by what a band has to either side of it: the light round one that is chosen reaches 1.9 of its half widths, and went out
  // while it was still in the window. Fri 25 Dec 2026. A rim that is one point, and drawn as a dot, has no pieces)
  const r = far + 0.6 * Math.max(0.035, (entry.hiFactor || 0) / (2 * entry.maxScaleMul)) + 2 * (poly.rib || ribbon);
  return { x: p[0], y: p[1], z: p[2], within: Math.cosh(r), beside: Math.cosh(r + maxR) };
}
/** Does a copy lie beside it, with nothing in the window? Told by its middle and its size alone. (Such copies were drawn all the same, and looked at longer than the others: Fri 25 Dec 2026) */
const isBeside = (T, { x, y, z, beside }) => z * T[8] - x * T[2] - y * T[5] > beside;
/** Is any of a figure's copy in the window, by its middle and its size (entry: chain-gl.js, getCommaEntry)? */
export function comesInSight(frame, entry, T) {
  const sight = sightFor(frame.G, NO_BAND, entry, frame.ribbon);
  return sight ? !isBeside(T, sight) : cullHypBall(frame, entry, T, 0, 4) >= 0;
}
/** Does the outline of a copy come into it? (By the copy's size alone nearly every copy did, and all the strands of 222222 were made finer for a window that shows two of them. Fri 25 Dec 2026) */
function comesInto(poly, T, sight) {
  if (isBeside(T, sight)) return false;
  const { x, y, z, within } = sight, a = z * T[6] - x * T[0] - y * T[3], b = z * T[7] - x * T[1] - y * T[4], c = z * T[8] - x * T[2] - y * T[5];
  return poly.some((q) => a * q[0] + b * q[1] + c * q[2] <= within);
}

/** Where a unit of the plane has fewer of the picture's pixels than this, no strand's pieces stand off by FINE_PX: they are cut to a thousandth of the unit or so (smooth.js, sagTarget). */
const LEAST_ASKED = 60;
/** A stone's fill has the pieces of its line's coarser strip and ends under the line, a px and a half wide: so far inside of the line's middle it may, CSS px at zoom 1. */
const FILL_SHORT = 0.4;
/**
 * That length where the unit has k px. The line is wider with the zoom, and by the plane's own measure in a picture that the Surface wears. A cell's picture whose lines lie in a field of their own, for the moving
 * half-plane, has none to hide anything, and one of its pixels is several of the screen's there: its fills are rounder than it can show.
 */
const fillShort = ({ noLines, fboDpr, zWmax, px }, k) => (noLines ? (0.5 * FINE_PX) / fboDpr : FILL_SHORT * zWmax * (px ? px[0] * k + px[1] : 1));

/** How strong the faint outline of a piece is under the prints of figures. */
const OUTLINE_STRENGTH = 0.42;
/**
 * How far apart, in the plane's unit, two lines may lie and be taken for one: two neighbours' outlines lie on each other to
 * a hundred-thousandth along the edge they share, and part at its ends, where each is a line by itself and no darker.
 */
const LINE_NEAR = 0.0008;
/** How far out from its place, in px, a copy of a stone goes at the most that is laid with the light mesh, where the stone has one. (A sixth of a pixel off there. At 20 px slits were seen where a turn of the other mesh begins.) */
const LIGHT_PX = 10;

// ---- 6. Chainmail ribbons, fills, and collapsed dots ----

function drawRibbonBatchPass(ctx, frame, { poly, entry, geom, instCount, vbo, byteOff }, minAdd, mulAdd, r, g, b, a, thin) {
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
  let cuspE = 0;
  for (let fi = 0; fi < fillStrands.length; fi++) {
    const e = fillStrands[fi].poly.cuspE;
    if (e > 0) cuspE = cuspE > 0 ? Math.max(cuspE, e) : e;
  }
  if (!(cuspE > 0)) return;
  let capCount = 0;
  for (let i = 0; i < sceneIdeal.length; i++) if (sceneIdeal[i].f === f) capCount++;
  if (!capCount) return;
  const { gl, cuspFillP, cuspVbo, cuspVao } = ctx;
  ctx.ensureCuspCap(capCount);
  const buf = ctx.cuspBuf;
  let count = 0;
  const invE = 1 / cuspE, deep = G.deep ? deepWindow(G.deep, W, H) : null, seen = [0, 0, 0];
  for (let i = 0; i < sceneIdeal.length; i++) {
    const item = sceneIdeal[i];
    if (item.f !== f || !item.X) continue;
    const x0 = item.X[0] * invE, x1 = item.X[1] * invE, x2 = item.X[2] * invE;
    if (deep) {
      // (past 16 times: the disc as the camera has it on its own half-plane, 1 / a high over the rim, by the square of the window that it is seen in)
      const { c, r } = deep, a = x2 - x1, high = a > 1e-9 * x2 ? 1 / a : Infinity;
      if ((x2 * c[2] - x0 * c[0] - x1 * c[1]) * Math.exp(-r) > 1.02 || !deepSquare(G.deep, W, H, high < Infinity ? x0 * high : 0, high, high, seen)) continue;
    } else if (useCull) {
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
    if (deep) { writeDeepNormal(buf, o, G.deep, x0, x1, x2); buf[o + 7] = seen[0]; buf[o + 10] = seen[1]; buf[o + 11] = seen[2]; }
    count++;
  }
  if (!count) return;
  uploadSubBuf(gl, cuspVbo, buf, count * 16);
  bindChartProgram(ctx, frame, cuspFillP, cuspVao, false, frame.chartRpx, true);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
}

function drawFillStrandList(ctx, frame, fillStrands, f, baseList, extraList, totalAt, colLin, cullPxMin, flipFilter, highCount, cosetFilter) {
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
    const { poly, entry, cullReach, line } = fillStrands[fi];
    setFadeZUniform(gl, commaP.u.uFadeZ, isEuclid, G, frame.sceneR, !!(poly && (poly.open || poly.half > 0)));
    const euPad = isEuclid ? scaleE * entry.maxExtent + 20 : 0;
    const cullPad = 24, matG = isUhp ? G : null;
    // (at the top of the half-plane a stone is four to six times as large as in the disc and its line no wider, and as the line went round the curve and the fill along its old pieces, ground showed between the two: the
    // orange stone of 2223, Fri 25 Dec 2026. So a copy whose line would not hide how the fill is cut has a finer one. The line has the same points, and has told how far its pieces stand off if any copy of it has the finer strip)
    const lined = frame.nearer && line && !isEuclid ? ctx.getPolyEntry(line) : null, off = lined && (frame.noLines ? ctx.standsOff(lined, line, false) : lined.off);
    // (a stone that runs into a cusp or a funnel is filled far beyond its line)
    const sight = lined && sightFor(G, line, lined, frame.ribbon, Math.max(entry.maxR, lined.maxR));
    let count = 0, small = 0, near = null, finePx = 0;      // (small: from the list's end back, the copies that are laid with the light mesh)
    for (let li = 0; li < 2; li++) {
      const list = li === 0 ? baseList : extraList;
      if (!list || !list.length) continue;
      for (let i = 0; i < list.length; i++) {
        const c = list[i], T = c.T;
        if (flipFilter && ((T[0] * T[4] - T[1] * T[3] < 0) ? -1 : 1) !== flipFilter) continue;
        if (cosetFilter >= 0 && (c.coset ?? 0) !== cosetFilter) continue;
        let light = false;
        if (isEuclid) {
          if (c.p) {
            const px = G.cx + scaleE * c.p[0], py = G.cy - scaleE * c.p[1];
            if (px + euPad < 0 || px - euPad > W || py + euPad < 0 || py - euPad > H) continue;
          }
        } else {
          const k0 = cullHypBall(frame, entry, T, 0.92, cullPad);
          if (k0 < 0 || (sight && isBeside(T, sight))) continue;
          const sm = c.p ? (isDisc ? G.Rpx / (1 + c.p[2]) : scaleMax(G, c.p)) : G.Rpx;
          if (cullReach > 0 && c.p && cullReach * sm < cullPxMin) continue;
          light = !!entry.light && (k0 > 0 ? k0 : sm) * entry.lightR <= LIGHT_PX;
        }
        if (!light && off > 0 && (!sight || comesInto(line, T, sight))) {
          const k = largestPx(G, [T[2], T[5], T[8]], entry), short = fillShort(frame, k);
          // (in the half-plane as fine at once as its top wants it: a hand brings the copies up there, and each step would be another mesh)
          if (off * k > short) { (near ??= []).push(T); finePx = Math.max(finePx, ((isUhp ? G.y0 : k) * FINE_PX) / short); continue; }
        }
        writeInstMat3(instBuf, light ? totalAt - ++small : count++, T, matG);
      }
    }
    const draw = (mesh, many, from = 0) => {
      uploadSubBuf(gl, instVbo, from ? instBuf.subarray(from * 9) : instBuf, many * 9, byteOff + from * 36);
      ctx.bindCommaInstAttrib(mesh, instVbo, byteOff + from * 36);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.vertCount, many);
    };
    if (count) draw(entry.slot, count);
    if (small) draw(entry.light, small, totalAt - small);
    if (near) { near.forEach((T, i) => writeInstMat3(instBuf, i, T, matG)); draw(ctx.finerFill(entry, poly, finePx), near.length); }
  }
}

function packStrandInstances(ctx, frame, sInfo, baseList, extraList, tinyBase, midBase, loBase, hiBase, fineBase, allowStripLod, cullPxMin, hiPxMin, outCounts, flipFilter = 0, cosetFilter = -1) {
  const { cullReach, entry, poly } = sInfo;
  const { isEuclid, isDisc, isUhp, isKlein, scaleE, zWmax, levelGap, G, W, H } = frame;
  const { instBuf, loInstBuf, midInstBuf, tinyInstBuf, fineInstBuf } = ctx;
  let tinyCount = 0, midCount = 0, loCount = 0, hiCount = 0, fineCount = 0, finePx = 0;
  const seenAt = frame.fboDpr * frame.nearer;
  let off = seenAt ? -1 : 0;
  /** Does one see the pieces of the strand's strip where a unit has so many of the picture's pixels? How far they stand off is asked at the first copy in sight that is as large as that takes for any strand. */
  const piecesShow = (px) => {
    if (!off || px < LEAST_ASKED) return false;
    if (off < 0) off = ctx.standsOff(entry, poly, isEuclid);
    return off * px > FINE_PX;
  };
  const sight = seenAt ? sightFor(G, poly, entry, frame.ribbon) : null;
  const padWmax = ctx.strandWmaxPad(poly, zWmax);
  const euPad = isEuclid ? scaleE * entry.maxExtent + padWmax + 4 : 0;
  const cullPad = padWmax + 12;
  const useLodHere = allowStripLod && !entry.collapsed && !!(entry.tiny || entry.mid);
  const hasLevel = poly.level !== undefined && levelGap > 0;
  const levelCulled = (scalePx) => hasLevel && poly.level % ringStep(levelGap * scalePx) !== 0;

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
        if (piecesShow(scaleE * seenAt)) { bucket = 4; finePx = scaleE * seenAt; }
      } else {
        const k0 = cullHypBall(frame, entry, T, 1.04, cullPad);
        if (k0 < 0 || (sight && !comesInto(poly, T, sight))) continue;
        const sm = c.p ? (isDisc ? G.Rpx / (1 + c.p[2]) : scaleMax(G, c.p)) : G.Rpx;
        if (levelCulled(sm)) continue;
        if (cullReach > 0 && c.p && cullReach * sm < cullPxMin) continue;
        const sLod = isKlein && c.p && !G.deep ? G.Rpx / (c.p[2] * Math.sqrt(Math.max(1, c.p[2]))) : sm;
        if (entry.hi && (!c.p || entry.hiFactor * sLod >= hiPxMin)) bucket = 3;
        else if (useLodHere) {
          const radPx = (k0 > 0 ? k0 : sm) * entry.sinhMaxR;
          if (entry.tiny && radPx <= 12) bucket = 0;
          else if (entry.mid && radPx <= 36) bucket = 1;
        }
        if (off && bucket > 1) {
          const px = largestPx(G, [T[2], T[5], T[8]], entry) * seenAt;
          if (piecesShow(px)) { bucket = 4; finePx = Math.max(finePx, px); }
        }
      }
      const matG = isUhp ? G : null;
      if (bucket === 4) writeInstMat3(fineInstBuf, fineBase + fineCount++, T, matG);
      else if (bucket === 3) writeInstMat3(instBuf, hiBase + hiCount++, T, matG);
      else if (bucket === 2) writeInstMat3(loInstBuf, loBase + loCount++, T, matG);
      else if (bucket === 1) writeInstMat3(midInstBuf, midBase + midCount++, T, matG);
      else writeInstMat3(tinyInstBuf, tinyBase + tinyCount++, T, matG);
    }
  }
  outCounts.tinyCount = tinyCount; outCounts.midCount = midCount;
  outCounts.loCount = loCount; outCounts.hiCount = hiCount;
  outCounts.fineCount = fineCount; outCounts.finePx = finePx;
}

function runRibbonPassList(ctx, frame, batches, look, minAdd, mulAdd, r, g, b, a, thin = 0) {
  for (let bi = 0; bi < batches.length; bi++) {
    if (batches[bi].look === look) drawRibbonBatchPass(ctx, frame, batches[bi], minAdd, mulAdd, r, g, b, a, thin);
  }
}

/** How many px the plane's unit has in the middle of a round picture; 0 of any other. */
export const middleScale = ({ chartId, Rpx, rk, ra }) => (chartId === DISC_ID ? Rpx / 2 : chartId === RADIAL_ID ? Rpx * radialDr(rk, ra, 0) : 0);
/** The light about the bands of a chosen end is so wide at the least, px. */
const LIT_LEAST = 0.8;
/**
 * That light: `px` wide at every place of the picture, so that each copy of what is chosen is told from the others, by the rim as well. But in a picture that the Surface wears (frame.pxUnit) it is
 * `px` wide in the middle, and farther out as much narrower as the bands themselves are: one width in every copy, as the pattern measures. A closed surface reads its print off several copies, and until
 * Thu 24 Dec 2026 the light had a step there, or a row of teeth, wherever one of them met the next: Pebbles on oo with two ends chosen for Cut.
 */
function runLitPassList(ctx, frame, batches, look, px, mulAdd, [r, g, b, a]) {
  const { ribbon } = frame, middle = frame.pxUnit > 0 ? 1 / frame.pxUnit : 0;
  for (const q of batches) if (q.look === look) drawRibbonBatchPass(ctx, frame, q, middle ? LIT_LEAST : px, middle ? Math.max(mulAdd, (px * (frame.pen || 1)) / (2 * (q.poly.rib || ribbon) * middle)) : mulAdd, r, g, b, a, 0);
}

export const strandsOf = (got) => (got.strands ? got : [got]);
const cosetColsOf = (got) => (Array.isArray(got.cosetColors) && got.cosetColors.length ? got.cosetColors : null);
/** How far a strand goes from its tile's place, for the test of its size: 0 is no test (the plane). An open one is as long as it is drawn. */
function cullReachOf(got, poly, entry, open, isEuclid) {
  if (isEuclid) return 0;
  const reach = Number.isFinite(poly.reach) ? poly.reach : got.reach;
  return !open && Number.isFinite(reach) ? 2.0 * Math.exp(reach) : entry.maxExtent;
}

export function drawRibbonsLayer(ctx, frame) {
  const { collar, n, byF, collarByF = null, rimByF, isEuclid, lod, useBlur, colors, sharpLinear, edgeRgb, gRgb, dark, selC, litBands = selC, hiCol } = frame;
  if (!collar || !collar.length) return;
  if (collar.byTile && ctx.sheets && ctx.sheets.draw(ctx, frame)) return;
  const tileMode = !!(collarByF && collar.byTile);
  const activeByF = tileMode ? collarByF : byF;
  const activeRimByF = tileMode ? null : rimByF;
  const activeN = tileMode ? collar.length : n;
  const { gl, instVbo, loInstVbo, midInstVbo, tinyInstVbo, fineInstVbo, _strandCounts } = ctx;
  const cullPxMin = 0.9, hiPxMin = 1.8 + 2.4 * lod, allowStripLod = !isEuclid && (useBlur || lod > 0);
  const activeStrands = ctx._activeStrands || (ctx._activeStrands = []);
  const fillStrands = ctx._fillStrands || (ctx._fillStrands = []);
  const batches = ctx._batches || (ctx._batches = []);
  const tierBatches = ctx._tierBatches || (ctx._tierBatches = [[], [], [], [], []]);
  const tierTotals = ctx._tierTotals || (ctx._tierTotals = [0, 0, 0, 0, 0]);
  // (the last of them holds the copies that are large on the screen, in a strip as fine as the largest of them wants: finerStrip)
  const tierVbos = [tinyInstVbo, midInstVbo, loInstVbo, instVbo, fineInstVbo];
  const tierKeys = ['tiny', 'mid', 'lo', 'hi'], tierBufs = ['tinyInstBuf', 'midInstBuf', 'loInstBuf', 'instBuf', 'fineInstBuf'];

  for (let f = activeN - 1; f >= 0; f--) {
    const got = collar[f];
    if (!got) continue;
    const strands = strandsOf(got);
    const baseList = activeByF[f] || [], extraList = activeRimByF ? activeRimByF[f] : null;
    const totalAt = baseList.length + (extraList ? extraList.length : 0);
    // (a stone at a cusp may show by its disc alone, with none of its copies near)
    if (!totalAt && !(strands.some((s) => s && s.cuspE > 0) && frame.sceneIdeal?.some((c) => c.f === f))) continue;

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
        const line = strands[si + 1]?.look === 'edge' ? strands[si + 1] : null;
        fillStrands.push({ poly, entry, line, cullReach: cullReachOf(got, poly, entry, poly.open || poly.half > 0, isEuclid) });
        continue;
      }
      const entry = ctx.getPolyEntry(poly, isEuclid);
      if (entry.collapsed && poly.level !== undefined) continue;
      activeStrands.push({ poly, entry, cullReach: cullReachOf(got, poly, entry, poly.open, isEuclid), look });
    }
    if (!activeStrands.length && !fillStrands.length) continue;

    const fallbackCol = colorAt(colors, f);
    // (the faint outline of each piece, under the prints of figures, is as bright here as in the atlas of domain-gl.js,
    // which mixes light: by the stored values its colour changed at once wherever the one painter gave way to the other)
    const outlineInk = (rgb) => (sharpLinear ? [...toColor3(rgb, true), OUTLINE_STRENGTH] : inkAsInLight(rgb, OUTLINE_STRENGTH, gRgb, dark));
    const flipHex = got.flipColor || null, cosetCols = cosetColsOf(got);

    const runGroup = (groupActive, groupFill, flipFilter, cosetFilter, hex) => {
      const rgb = parseHexRgb(hex);
      const cLin = toColor3(rgb, sharpLinear);
      for (let t = 0; t < 5; t++) { tierBatches[t].length = 0; tierTotals[t] = 0; }
      if (groupActive.length) ctx.ensureInstCap((groupActive.length + (groupFill.length ? 1 : 0)) * totalAt);
      for (let si = 0; si < groupActive.length; si++) {
        const sInfo = groupActive[si];
        packStrandInstances(ctx, frame, sInfo, baseList, extraList, tierTotals[0], tierTotals[1], tierTotals[2], tierTotals[3], tierTotals[4], allowStripLod, cullPxMin, hiPxMin, _strandCounts, flipFilter, cosetFilter);
        const counts = [_strandCounts.tinyCount, _strandCounts.midCount, _strandCounts.loCount, _strandCounts.hiCount, _strandCounts.fineCount];
        const fine = counts[4] ? ctx.finerStrip(sInfo.entry, sInfo.poly, isEuclid, _strandCounts.finePx) : null;
        for (let t = 0; t < 5; t++) {
          const cnt = counts[t];
          if (!cnt) continue;
          tierBatches[t].push({ poly: sInfo.poly, entry: sInfo.entry, look: sInfo.look, geom: t < 4 ? sInfo.entry[tierKeys[t]] : fine, instCount: cnt, vbo: tierVbos[t], byteOff: tierTotals[t] * 36 });
          tierTotals[t] += cnt;
        }
      }
      batches.length = 0;
      for (let t = 0; t < 5; t++) {
        if (!tierTotals[t]) continue;
        uploadSubBuf(gl, tierVbos[t], ctx[tierBufs[t]], tierTotals[t] * 9);
        for (let bi = 0; bi < tierBatches[t].length; bi++) batches.push(tierBatches[t][bi]);
      }
      if (batches.length && !tileMode && litBands.has(f)) {
        runLitPassList(ctx, frame, batches, 'mail', 4.0, 0.9, hiCol);
        runLitPassList(ctx, frame, batches, 'edge', 5.0, 0.0, hiCol);
        runLitPassList(ctx, frame, batches, 'plain', 4.0, 0.0, hiCol);
      }
      drawFillStrandList(ctx, frame, groupFill, f, baseList, extraList, totalAt, cLin, cullPxMin, flipFilter, tierTotals[3], cosetFilter);
      if (!batches.length) return;
      const bRgb = rimRgb(rgb, edgeRgb), bLin = toColor3(bRgb, sharpLinear);
      runRibbonPassList(ctx, frame, batches, 'mail', 1.1, 0.34, bLin[0], bLin[1], bLin[2], 1.0, 1);
      const eInk = got.outlineOnly ? outlineInk(bRgb) : [bLin[0], bLin[1], bLin[2], 1.0];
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
  packStrandInstances(ctx, frame, { entry, poly, cullReach: 0 }, baseList, extraList, 0, 0, 0, 0, 0, false, 0, 0, _strandCounts, flipFilter, cosetFilter);
  const { hiCount, loCount, fineCount, finePx } = _strandCounts;
  if (hiCount) layFieldStrip(ctx, frame, progObj, poly, reach, entry, entry.hi, ctx.instBuf, hiCount);
  if (loCount) layFieldStrip(ctx, frame, progObj, poly, reach, entry, entry.lo, ctx.loInstBuf, loCount);
  if (fineCount) layFieldStrip(ctx, frame, progObj, poly, reach, entry, ctx.finerStrip(entry, poly, false, finePx), ctx.fineInstBuf, fineCount);
}
function layFieldStrip(ctx, frame, progObj, poly, reach, entry, geom, places, count) {
  const { gl, instVbo } = ctx, prog = entry.collapsed ? progObj.dot : progObj.strip;
  uploadSubBuf(gl, instVbo, places, count * 9);
  if (entry.collapsed) ctx.bindDotInstAttrib(instVbo, 0); else ctx.bindInstAttrib(geom, instVbo, 0);
  bindChartProgram(ctx, frame, prog, null, false, frame.chartRpx, true);
  gl.uniform1f(prog.u.uReach, reach);
  if (entry.collapsed) gl.uniform3f(prog.u.uPt, entry.pt[0], entry.pt[1], entry.pt[2]);
  if (progObj.tell) progObj.tell(prog);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, entry.collapsed ? 4 : geom.vertCount, count);
}

/**
 * The bands as a field, in place of a picture: for each of `feats` (four at most), in a channel of its own, how far
 * every place lies from the nearest band of that feature, in the plane's own unit (BAND_FIELD_FS). The picture it goes
 * into has been cleared to a distance nothing is at.
 */
export function drawBandField(ctx, frame, feats) {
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
 * Into a picture with a depth buffer. The second of the two passes is handed what the first one laid, `way`.
 */
export function drawLineField(ctx, frame, { reach, ink, way = null }) {
  const { gl, lineFieldP } = ctx, { collar, n, colors, edgeRgb, sharpLinear } = frame;
  gl.enable(gl.DEPTH_TEST);
  let turn = 0;
  if (ink) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); } else gl.disable(gl.BLEND);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ink ? way : null);
  for (let f = n - 1; f >= 0; f--) {
    const got = collar[f];
    if (!got) continue;
    const a = got.outlineOnly ? OUTLINE_STRENGTH : 1;
    const cosetCols = cosetColsOf(got);
    const runEdge = (poly, hex, flipFilter, cosetFilter) => {
      const c = ink ? toColor3(rimRgb(parseHexRgb(hex), edgeRgb), sharpLinear) : [0, 0, 0];
      const progs = { strip: lineFieldP, tell: ({ u }) => { gl.uniform4f(u.uInk, a * c[0], a * c[1], a * c[2], ink ? a : 0); gl.uniform1f(u.uNear, LINE_NEAR); gl.uniform1f(u.uTurn, turn); gl.uniform1i(u.uWay, 0); } };
      layFieldStrips(ctx, frame, progs, f, poly, reach, flipFilter, cosetFilter);
      turn++;
    };
    for (const poly of strandsOf(got)) {
      if (!poly || poly.look !== 'edge') continue;
      if (cosetCols) {
        for (let ci = 0; ci < cosetCols.length; ci++) runEdge(poly, cosetCols[ci], 0, ci);
      } else {
        const uCol = poly.color || colors[f];
        const fCol = poly.flipColor || got.flipColor;
        if (fCol && fCol !== uCol) {
          runEdge(poly, uCol, 1, -1);
          runEdge(poly, fCol, -1, -1);
        } else {
          runEdge(poly, uCol, 0, -1);
        }
      }
    }
  }
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.disable(gl.DEPTH_TEST);
}
