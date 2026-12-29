// sphere-gl.js — Hardware WebGL2 Spherical Cubemap Renderer for ALL 3 Spherical Charts
// (3D Globe, Stereographic, Peirce Quincuncial) + Exact SO(3) / 2D-Pan Motion Blur + LRU Cache.
//
// Performance architecture:
//   1. Bakes the canonical S^2 orbifold scene ONCE into a mipmapped SRGB8_ALPHA8 cubemap using
//      precomputed base-ribbon S^2 normals, O(1) per-face bounding-cap culling, and continuous
//      2-rail ribbon subpaths (~15-25x faster than per-segment quads).
//   2. Caches up to 6 baked cubemaps (3 on phones) in an LRU texture pool keyed by orbifold/print/theme
//      (independent of chart & zoom), making globe <-> stereo <-> peirce switches and orbifold revisits 0.0 ms.
//   3. Renders ALL 3 spherical charts (globe, stereo, peirce) directly on the GPU from the same cubemap:
//      4x RGSSAA at rest. On the globe sample the turn directly, in the visible 12-gon, using the 2-pass SO(3)
//      shutter for long turns (30..132 moments, evenly along the previous step). Single-pass over the same step on
//      Stereographic & Peirce Quincuncial.
//   4. Parallel 2-pass shader compilation + 1x1 scissor PSO pre-warm at rest eliminate first-drag stalls. The flat charts'
//      programs and tables are made apart, ahead of the picture that needs them (programs-ahead.js).

import { linChanToSrgb, srgbChanToLin } from './gl-math.js';
import { MARK_FILL, MARK_MAX, mirrorInk, glideInk, glowInk, rimInk, globeLightInk, dashPen, markMost, markRim, markInks, markRimInk, markRefScale, markGlow, markGlowInk, CHOSEN_FROM, CHOSEN_LEAST } from './marks.js';
import { createSheetLut, LUT_SPECS, isSheetChart, sheetOf, onKnot, sphereChartGeom, sphereScaleAt, unprojectSphere } from './sphere-chart.js';
import { apply3, colorAt, parseHexRgb, rgbToLin, toColMajor3, transpose3, cross3, dot3, norm3 } from './gl-math.js';
import { compileProgramBatch, createColorTex, setTexParams, attachTex2D, createGlBuffer, deletePrograms, limitsOf, slantExtOf } from './gl-utils.js';
import { nowMs } from './browser.js';
import { shaderCompile } from './shader-compile.js';
import { programsAhead, programsAtOnce, onSmallPicture } from './programs-ahead.js';
import { later } from './loop.js';
import { cardIsBusy, drawFirst, nameOfTexts, turnsOf } from './first-draw.js';
import { blurOnsetRamp, exposureSpan } from './chain-gl-geom.js';
import { radialTravelPx, softEnd } from './exposure.js';
import { sphereDashSpec, buildCircleDashArcs } from './sphere-dashes.js';
import { globeMarkRadius, chartMarkSize, roomOnBall } from './sphere-marks.js';
import { featureCount, conesByFeature, collarPlaces, GLOW_WIDE } from './paint-2d.js';
import { litEntries } from './scene-by-feature.js';
import { sampleArcS2, forEachSphereKagomePatch, isFlipT3, chosenOn, chosenLine } from './sphere-draw.js';
import { bandRadius, strandCoats, weaveCoats, patchReach, PATCH_EDGE, PATCH_BODY } from './sphere-bands.js';
import { sphereMarksWithout } from './gen-omit.js';
import { CUBE_FACES, subdivideSphereSmooth, subdivideSphereQuadratic, buildBaseRibbon, capHitsFace, traceFacePoly, loadRibbonWorld, traceLoadedRibbon, buildDashedRibbons, drawFaceMark, drawFaceGlow, emitLoadedRibbonTris, emitSpherePolyTris, emitConeMarkTris, emitConeGlowTris } from './sphere-cube-faces.js';
import { GLOBE_SPECS, CHART_SPECS, SHEET_SPECS } from './sphere-gl-shaders.js';
import { GLOBE_MAP_RMAX, mulSO3, SPHERE_MAX_TAPS, chooseSphereBlurPlan, directSphereTaps, shutterWeight, sphereTurnBank, directSphereRotations, globeMapWindow, chooseChartBlurTaps, sphereShutterMoments } from './sphere-shutter.js';
import { GLOBE_ID, STEREO_ID, PEIRCE_ID, PROJDISC_ID, LAMBERT_ID, LEE_ID, MERCATOR_ID } from './chart-ids.js';

/** The triangles of a zoomed ball are made once for every zoom: none of their lines stands farther than this from its curve, in radians, a quarter of a px where the ball's radius has 8,000 (an iPad's at 8 times has 6,200). */
const ZOOM_WITHIN = 3e-5;

// The map's texture is made at rest as large as a fast turn of the view asks for: a quarter of a radian a step, and an
// exposure of two steps, its soft end and all (exposure.js).
const FAST_TURN = 0.5;
/** The turn of a ball that only grows. */
const STILL = { wx: 0, wy: 0, wz: 0, radPerSec: 0 };
/** Of a zoom that goes about the picture's own middle. */
const MIDDLE = [0, 0];
const I3_F32 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

// ---- Color helpers ----

function mixHex(a, b, t) {
  const c1 = parseHexRgb(a), c2 = parseHexRgb(b);
  const r = Math.round((c1[0] + (c2[0] - c1[0]) * t) * 255);
  const g = Math.round((c1[1] + (c2[1] - c1[1]) * t) * 255);
  const bl = Math.round((c1[2] + (c2[2] - c1[2]) * t) * 255);
  return `rgb(${r},${g},${bl})`;
}

function parseColorLin4(str, alphaMul = 1) {
  if (!str || typeof str !== 'string') return [0, 0, 0, alphaMul];
  const s = str.trim();
  if (s[0] === '#') {
    const lin = rgbToLin(parseHexRgb(s));
    return [lin[0], lin[1], lin[2], alphaMul];
  }
  const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
  if (m) {
    const lin = rgbToLin([
      Math.max(0, Math.min(255, Number(m[1]) || 0)) / 255,
      Math.max(0, Math.min(255, Number(m[2]) || 0)) / 255,
      Math.max(0, Math.min(255, Number(m[3]) || 0)) / 255,
    ]);
    const a = m[4] !== undefined ? Math.max(0, Math.min(1, Number(m[4]))) : 1;
    return [lin[0], lin[1], lin[2], a * alphaMul];
  }
  return [0, 0, 0, alphaMul];
}

/** What part of `ink` to lay on a face's `ground`, for a part of the light that the whole of it makes there: a canvas mixes the values of the screen, and the moments of a turn are averaged in light. (By the green, most of what is seen.) */
function inkShare(ink, ground) {
  const [, i, , a] = parseColorLin4(ink), under = parseColorLin4(ground)[1], g = linChanToSrgb(under), whole = a * (linChanToSrgb(i) - g);
  return (part) => (whole ? (linChanToSrgb(under + part * (srgbChanToLin(g + whole) - under)) - g) / whole : part);
}

// (the deep zoom's triangles: seven floats a corner, a place on the ball and a colour)
const PATCH_STRIDE = 7 * 4;

// ---- The scene as the pass paints it ----

// (the theme's colours where the page names none)
const groundOf = (o) => o.ground || (o.dark ? '#000000' : '#f4fbf9');
const edgeOf = (o) => o.edge || (o.dark ? '#070b0b' : '#ffffff');
const inkOf = (o) => o.ink || (o.dark ? '#eef7f4' : '#0f1c19');
/** The dark edge of a strand or a figure of the colour `col`. */
const edgeTint = (col, edge) => mixHex(col, edge, 0.62);
/** A comma's colour (edge: a figure's dark edge, painted first: sphere.js, commasSphere). */
function commaColor(p, colors, edge) {
  const own = colorAt(colors, p.colorIdx);
  return p.edge ? edgeTint(own, edge) : own;
}
/** Which generator the page has left out, if it has. */
const omitKeyOf = (o) => (o.omitGen && o.omitGen.omit ? o.omitGen.omit.key : '');
/** Which features are chosen, and whether the ball's mirror or its cross-cap is: the marks have a glow under them for it. */
const chosenKeyOf = (o) => `${[...chosenOn(o)].sort((a, b) => a - b).join()}${chosenLine(o) ? '/' : ''}`;
/** How wide the glow of a chosen mark is that is `r` px large, in parts of that, both sides together, and how much larger it is drawn than the mark, if that is small; null where it has none. (sphere-draw.js, laySphereMarks) */
function glowOf(r, most) {
  if (!(r >= CHOSEN_FROM * most)) return null;
  const large = Math.max(CHOSEN_LEAST * most, r);
  return { grown: large / r, wide: markGlow(large, most) / large };
}

/**
 * The scene's marks as they are painted: the dashes of its mirrors (or of its segments, where it has no whole mirrors)
 * and of its glides, cut into ribbons, and its cones with their orders. `rDash` and `rSeg` are the ball's radius in px
 * for the length of a circle's dashes and of a segment's, `most` the largest mark of the picture that they are for. room: how large each cone's mark may be (sphere-marks.js, roomOnBall).
 */
function markPieces(o, canonScene, rDash, rSeg, most) {
  const scene = o.omitGen && o.omitGen.omit
    ? sphereMarksWithout(canonScene, o.omitGen.omit, null)
    : canonScene;
  const dashed = (circles, kind) => {
    const out = [];
    if (!circles || !circles.length) return out;
    const spec = sphereDashSpec(rDash, kind, most);
    for (const circle of circles) {
      for (const arc of buildCircleDashArcs(circle, spec)) {
        const rb = buildBaseRibbon(arc, false);
        if (rb) out.push(rb);
      }
    }
    return out;
  };
  const mirrors = dashed(scene.mirrors, 'mirror');
  if (!(scene.mirrors && scene.mirrors.length)) {
    for (const seg of scene.segs || []) {
      if (!Array.isArray(seg) || seg.length < 2) continue;
      for (const rb of buildDashedRibbons(seg, (1.2 * most) / rSeg, (0.8 * most) / rSeg, false)) mirrors.push(rb);
    }
  }
  const cones = [];
  for (const c of scene.cones || []) if (c && c.p) cones.push({ c, ord: o.orders ? o.orders[c.f] : (c.order || 0) });
  return { mirrors, glides: dashed(scene.glides, 'glide'), cones, room: roomOnBall(canonScene.cones || []) };
}

/**
 * How large the marks of a flat chart stand on the ball, so that they are as large while the chart moves as at rest: so
 * many px, wherever they are, and in the ink they have there. A sheet's scale goes from one to many times as large (the
 * strip's towards its ends, the triangle's round its knots), and marks of one size on the ball grew and shrank by it at
 * the first frame of every drag, and back at the last. Told of the picture as a motion begins, and kept through it.
 *   px(p)     px of the picture to a radian of the ball at its point p
 *   mark(c)   the radius of the mark c on the ball, how strong it is, and whether it is a dot, as one on a knot is: there
 *             the sheet shows the ball's whole turn in half of its own, so that a mark of three corners came out as a
 *             star of six, and one point of the six faces (`texel`) is as wide as the mark: the dot is no smaller than
 *             that, and paler for it. Null where the sheet has no place for the mark (an end of the strip)
 *   in(p)     no dash is laid that near a knot
 *   size, at  what the marks' sizes go by: px to a unit of the sheet, and the view, in which the place of a mark on it counts
 *   most      the picture's largest mark, px, by which all the others and the lines are drawn (marks.js, markMost)
 * Null for the other charts (ballInk), Peirce's square among them: there one size is within a fifth of right wherever a mark stands, and
 * those of their places are no nearer to it once the ball has turned.
 */
export function sheetInk(G, view, texel) {
  if (!isSheetChart(G.chartId) || G.chartId === PEIRCE_ID) return null;
  const T = sheetOf(G.chartId), kRef = markRefScale('S', G), fade = MARK_FILL, most = markMost(G.W, G.H);
  const at = (p) => apply3(view, p), px = (p) => Math.max(1, G.S * T.scaleAt(at(p), 1e-5)), stands = view.map((x) => x.toFixed(3)).join();
  // (near a knot a place is as far from it on the sheet as the root of the angle: the factor, told a hundredth of a radian away)
  const a = 0.01, k = T.knots[0], d = norm3(cross3(k, Math.abs(k[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
  const root = T.half ? 2 * Math.sqrt(a) * G.S * T.scaleAt([0, 1, 2].map((i) => Math.cos(a) * k[i] + Math.sin(a) * d[i])) : 0;
  return {
    // (by twentieths of the size: a mark is within a twentieth of what it is at rest, and a small zoom has no faces painted anew)
    key: `${G.chartId}:${Math.round(20 * Math.log(Math.max(1, G.S)))}:${most}:${stands}`, sheet: true, flat: true, size: G.S, at: stands, most, px,
    in: (p) => !onKnot(G.chartId, at(p), 8 * texel * texel),
    mark: (c) => {
      const p = at(c.p), knot = onKnot(G.chartId, p, 1e-5);
      if (knot && !T.half) return null;
      const { r } = chartMarkSize(G.S * T.scaleAt(p), kRef, most);
      if (!knot) return { ang: r / px(c.p), dot: false, fade };
      const want = ((0.7 * r) / root) ** 2, ang = Math.max(0.6 * texel, want);
      return { ang, dot: true, fade: fade * Math.max(0.5, want / ang) };
    },
  };
}

/**
 * The same for the globe and the other charts of the ball, over which a mark goes from place to place as the ball turns: one size
 * for all of them, the one they have at rest, and so the pen of the dashes. On the globe, the projective disc and Lambert's that is
 * right wherever a mark stands. In the stereographic chart the scale grows to many times itself towards the sides, and a mark
 * at rest no further than to the picture's largest (chartMarkSize): there it is right on the average over the window.
 * Until 24 Dec 2026 the marks had their size at zoom 1 at every zoom: on a globe at zoom 4 a mark of 5 px was one of 19 from
 * the first picture of a turn to the last.
 */
export function ballInk(G) {
  const N = 9, globe = G.chartId === GLOBE_ID, kRef = markRefScale('S', G), most = markMost(G.W, G.H);
  let n = 0, lnMark = 0, lnPx = 0;
  for (let i = 0; i < N * N; i++) {
    const at = unprojectSphere(G, (((i % N) + 0.5) * G.W) / N, ((Math.floor(i / N) + 0.5) * G.H) / N);
    if (!at || (isSheetChart(G.chartId) && onKnot(G.chartId, at.p, 0.25))) continue;      // (at the knots of Peirce's square the scale is any)
    const k = sphereScaleAt(G, at.p);
    n++; lnPx += Math.log(k);
    lnMark += Math.log(Math.max(0.5, globe ? globeMarkRadius(G.Rpx, most) : chartMarkSize(k, kRef, most).r) / k);
  }
  const k = n ? Math.exp(lnPx / n) : G.originScale, ang = n ? Math.exp(lnMark / n) : 0.01;
  return { key: `${G.chartId}:${Math.round(20 * Math.log(k))}:${most}`, sheet: false, flat: !globe, most, px: () => k, in: () => true, mark: () => ({ ang, dot: false, fade: MARK_FILL }) };
}

// ---- WebGL2 Spherical Cubemap Pass Factory ----

/** What a globe's picture shows of the ball: the way `toward` its middle, and `tanCorner`, the tangent of the angle from there to the farthest
 *  corner and `pad` more (99: the picture reaches the rim, or shows too much for a patch). */
function globeSight(W, H, cx, cyUp, Rpx, pad) {
  const r = Math.max(1, Rpx);
  const qx0 = Math.max(-0.985, -cx / r), qx1 = Math.min(0.985, (W - cx) / r);
  const qy0 = Math.max(-0.985, -cyUp / r), qy1 = Math.min(0.985, (H - cyUp) / r);
  const qCx = Math.max(-0.82, Math.min(0.82, 0.5 * (qx0 + qx1)));
  const qCy = Math.max(-0.82, Math.min(0.82, 0.5 * (qy0 + qy1)));
  const toward = [qCx, qCy, Math.sqrt(Math.max(0.04, 1 - qCx * qCx - qCy * qCy))];
  let tanCorner = 99;
  const rCorner = Math.hypot(Math.max(Math.abs(qx0), Math.abs(qx1)), Math.max(Math.abs(qy0), Math.abs(qy1)));
  if (rCorner < 0.94) {
    let minDot = 1;
    for (const cxQ of [qx0, qx1]) {
      for (const cyQ of [qy0, qy1]) {
        const czQ = Math.sqrt(Math.max(0.01, 1 - cxQ * cxQ - cyQ * cyQ));
        const d = cxQ * toward[0] + cyQ * toward[1] + czQ * toward[2];
        if (d < minDot) minDot = d;
      }
    }
    const angCorner = Math.acos(Math.max(-1, Math.min(1, minDot))) + pad;
    if (angCorner < 0.92) tanCorner = Math.tan(angCorner);
  }
  return { toward, tanCorner };
}

/** The same of the ball's two flat discs, where the Surface wears them: which way the middle of the picture looks, and how far round from there it goes. */
function discSight(chartId, W, H, cx, cyUp, Rpx) {
  const lies = (x, y) => {
    const u = (x - cx) / Math.max(1, Rpx), v = (y - cyUp) / Math.max(1, Rpx), r = u * u + v * v;
    if (chartId === PROJDISC_ID) return [(2 * u) / (1 + r), (2 * v) / (1 + r), (1 - r) / (1 + r)];
    const k = 2 * Math.sqrt(Math.max(0, 1 - r));
    return r < 1 ? [k * u, k * v, 1 - 2 * r] : [0, 0, -1];
  };
  const toward = lies(W / 2, H / 2), at = [0, 0.5, 1].flatMap((i) => [0, 0.5, 1].map((j) => [i * W, j * H])).concat(cx > 0 && cx < W && cyUp > 0 && cyUp < H ? [[cx, cyUp]] : []);
  const far = Math.acos(Math.max(-1, Math.min(...at.map(([x, y]) => dot3(lies(x, y), toward)))));
  return { toward, tanCorner: far < 0.92 ? Math.tan(far) : 99 };
}

/** A flat chart's scale at the middle of the picture, in CSS px to the radian of the ball. */
function flatScaleAtMiddle({ chartId, S, ox, oy }, W, H, cx, cyUp, Rpx) {
  if (chartId === PROJDISC_ID || chartId === LAMBERT_ID) return 0.5 * Rpx;
  const u = (0.5 * W - cx) / Math.max(1, S), v = (0.5 * H - cyUp) / Math.max(1, S);
  if (chartId === STEREO_ID) return 0.5 * S * (1 + (u * u + v * v));
  const sheet = sheetOf(chartId);
  return S * sheet.scaleAt(sheet.toBall(u - ox, v - oy), 1e-2);
}

/** The zoom patch's axes, as a matrix's rows: right (the view's own, made square to the way `F` the patch looks), down, and `F`. */
function patchBasis(viewT, F) {
  let rx = viewT[0], ry = viewT[3], rz = viewT[6];
  const rf = rx * F[0] + ry * F[1] + rz * F[2];
  rx -= rf * F[0]; ry -= rf * F[1]; rz -= rf * F[2];
  let rl = Math.hypot(rx, ry, rz);
  if (!(rl > 1e-6)) {
    const cr = cross3(Math.abs(F[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], F);
    rx = cr[0]; ry = cr[1]; rz = cr[2];
    rl = Math.hypot(rx, ry, rz) || 1;
  }
  const R = [rx / rl, ry / rl, rz / rl], D = norm3(cross3(F, R));
  return [R[0], R[1], R[2], D[0], D[1], D[2], F[0], F[1], F[2]];
}

export function createSphereCubemapPass(gl, emptyVao, opts = {}) {
  if (!gl) return null;
  const asyncCompile = !!(opts && opts.asyncCompile);
  const onShadersReady = opts && typeof opts.onReady === 'function' ? opts.onReady : null;
  const isShown = opts && typeof opts.isShown === 'function' ? opts.isShown : () => true;   // (whether a picture is up on the context's canvas)
  const isNext = opts && typeof opts.isNext === 'function' ? opts.isNext : () => true;      // (whether the picture at hand is a ball)

  let restP = null, pass1P = null, pass2P = null, zoomPatchP = null;
  let screenWarmed = false;
  let shadersReady = !asyncCompile;
  let disposed = false;
  let compileJob = null;
  // The flat charts': a program for the picture at rest and one with the shutter, and the table that the sheet among them
  // reads (Peirce's square; Lee's triangle). Not every ball needs them: they are made when one first rests, or when such a
  // chart is first in front, and the canvas's painter draws it until then.
  const flat = chartPrograms(CHART_SPECS, PEIRCE_ID), sheets = chartPrograms(SHEET_SPECS, LEE_ID);
  function chartPrograms(specs, tableId) {
    const it = { rest: null, blur: null, lut: null };
    const made = (asyncCompile ? programsAhead : programsAtOnce)({
      context: () => gl, specs: [...specs, LUT_SPECS[tableId]],
      furnish([rest, blur, table]) {
        Object.assign(it, { rest, blur, lut: createSheetLut(gl, tableId, emptyVao, table.prog) });
        return [rest, blur].map((P) => () => onSmallPicture(gl, (fbo) => {
          setQuadState();
          gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
          gl.viewport(0, 0, 2, 2);
          drawChartQuad(P, ensureDummyCubeTex(), it.lut ? it.lut.tex : null, it.lut ? it.lut.useLut() : 0, tableId, I3_F32, 1, 1, 1, 0, 0, 2, 2, 2, 2, 1, 1, null, null, 0);
          gl.bindVertexArray(null);
        }));
      },
    });
    return Object.assign(it, { ask: () => made.ask(onShadersReady), forget: made.forget });
  }
  const programsOf = (chartId) => (chartId === LEE_ID || chartId === MERCATOR_ID ? sheets : flat);
  if (asyncCompile) {
    compileJob = shaderCompile.compileBatchAsync(gl, GLOBE_SPECS, {
      label: 'Compiling sphere pattern shaders',
      priority: 1,
      patient: true,                                         // (the canvas has the picture until they are there)
      quiet: !isNext(),                                      // (nobody waits for them beside another surface: the page's bar stood over the Weave of ∗642, pressed out of the Jets, and told of "sphere pattern shaders")
      isCancelled: () => disposed,
      // (the still ball's program and the one that ends a turn draw onto the canvas, and are made there one by one as long as nothing is
      // shown on it: the ball's first picture made both, 131 ms on an M5)
      firstDraws: (i, made) => (isShown() || (i !== 0 && i !== 2) ? [] : [{
        key: nameOfTexts(GLOBE_SPECS[i][0], GLOBE_SPECS[i][1]) + 'canvas', weight: GLOBE_SPECS[i][0].length + GLOBE_SPECS[i][1].length, last: !isNext(),
        draw() {
          if (isShown()) return false;
          if (i === 2) screenWarmed = true;
          drawFirst(gl, emptyVao, made, { into: null });
        },
      }]),
      onDone([r, p1, p2, zp]) {
        compileJob = null;
        if (disposed) return;
        restP = r; pass1P = p1; pass2P = p2; zoomPatchP = zp;
        shadersReady = true;
        if (onShadersReady) onShadersReady();
      },
      onError() {
        compileJob = null;
        shadersReady = false;
      },
      onCancel() {
        compileJob = null;
      },
    });
  } else {
    try {
      [restP, pass1P, pass2P, zoomPatchP] = compileProgramBatch(gl, GLOBE_SPECS);
    } catch {
      return null;
    }
  }

  const dummyZoomTex = createColorTex(gl, 1, 1);
  let dummyCubeTex = null;
  function ensureDummyCubeTex() {
    if (dummyCubeTex) return dummyCubeTex;
    dummyCubeTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, dummyCubeTex);
    const px = new Uint8Array([0, 0, 0, 255]);
    for (let i = 0; i < 6; i++) {
      gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    }
    setTexParams(gl, gl.TEXTURE_CUBE_MAP, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    return dummyCubeTex;
  }
  let warmZoomVbo = null;
  let zoomActiveNow = false;
  let fluidMarksNow = false;
  let zoomTex = null;
  let zoomFbo = null;
  let zoomMsaaFbo = null;
  let zoomMsaaRb = null;
  let zoomSize = 0;
  let zoomSrgb = true;
  let zoomVao = null;
  let zoomValid = false;
  let zoomPatternKey = '';
  let zoomOmitKey = '';
  let zoomMarksOn = false;
  let zoomMarksBucket = 0;
  let zoomMarksMost = 0;
  let zoomTanHalf = 1.0;
  let zoomCenterF = [0, 0, 1];
  const zoomBasisMat = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  let marksZoomVbo = null;
  let marksZoomVerts = 0;
  let marksZoomKey = '';

  function bindZoomUniforms(u) {
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, (zoomActiveNow && zoomTex) ? zoomTex : dummyZoomTex);
    if (u.uZoomTex !== undefined && u.uZoomTex !== null) gl.uniform1i(u.uZoomTex, 2);
    if (u.uZoomOn !== undefined && u.uZoomOn !== null) gl.uniform1i(u.uZoomOn, (zoomActiveNow && zoomTex) ? 1 : 0);
    if (u.uFluidMarks !== undefined && u.uFluidMarks !== null) gl.uniform1f(u.uFluidMarks, fluidMarksNow ? 1.0 : 0.0);
    if (zoomActiveNow && zoomTex) {
      if (u.uZoomBasis !== undefined && u.uZoomBasis !== null) gl.uniformMatrix3fv(u.uZoomBasis, false, zoomBasisMat);
      if (u.uZoomInvTan !== undefined && u.uZoomInvTan !== null) gl.uniform1f(u.uZoomInvTan, 1 / Math.max(1e-4, zoomTanHalf));
      if (u.uZoomSrgb !== undefined && u.uZoomSrgb !== null) gl.uniform1f(u.uZoomSrgb, zoomSrgb ? 1.0 : 0.0);
    }
  }

  function unbindZoomTex() {
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  function drawChartQuad(progObj, cubeTex, lutTex, useLutFlag, chartId, vMat, centerX, centerY, scale, ox, oy, W, H, wPx, hPx, dpr, taps, omegaT, peirceDelta, turn, rimColLin = null, soft = 0, grown = 0, about = MIDDLE) {
    const u = progObj.u;
    gl.useProgram(progObj.prog);
    bindZoomUniforms(u);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubeTex);
    gl.uniform1i(u.uCube, 0);
    if (u.uPeirceLut !== undefined && u.uPeirceLut !== null) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, lutTex);
      gl.uniform1i(u.uPeirceLut, 1);
    }
    if (u.uUsePeirceLut !== undefined && u.uUsePeirceLut !== null) gl.uniform1i(u.uUsePeirceLut, useLutFlag);
    gl.uniform1i(u.uSphereChart, chartId);
    gl.uniformMatrix3fv(u.uViewT, false, vMat);
    gl.uniform2f(u.uCenter, centerX, centerY);
    gl.uniform1f(u.uSphereScale, scale);
    gl.uniform2f(u.uPeircePan, ox, oy);
    gl.uniform2f(u.uCssSize, W, H);
    gl.uniform2f(u.uDstInv, 1 / wPx, 1 / hPx);
    if (u.uDpr !== undefined && u.uDpr !== null) gl.uniform1f(u.uDpr, dpr);
    if (u.uRimColLin !== undefined && u.uRimColLin !== null) {
      const rc = rimColLin || [0, 0, 0];
      gl.uniform3f(u.uRimColLin, rc[0], rc[1], rc[2]);
    }
    if (u.uTaps !== undefined && u.uTaps !== null) {
      gl.uniform3f(u.uOmegaT, omegaT ? omegaT[0] : 0, omegaT ? omegaT[1] : 0, omegaT ? omegaT[2] : 0);
      gl.uniform2f(u.uPeirceDelta, peirceDelta ? peirceDelta[0] : 0, peirceDelta ? peirceDelta[1] : 0);
      gl.uniform1i(u.uTaps, taps);
      if (u.uSoft !== undefined && u.uSoft !== null) gl.uniform1f(u.uSoft, soft);
      gl.uniform1f(u.uGrown, grown);
      if (u.uAbout) gl.uniform2f(u.uAbout, about[0] / scale, about[1] / scale);
      gl.uniform1f(u.uTurn, turn);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    unbindZoomTex();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
  }

  const maxTexSize = Math.max(512, limitsOf(gl).side);
  const upTo = (side) => Math.min(side, maxTexSize);
  const anisoExt = slantExtOf(gl), maxAniso = Math.min(4, limitsOf(gl).slant);

  /** Smooth between its mipmaps, held at its edge, and sharp at a slant where the card can. */
  function setTrilinear(target) {
    setTexParams(gl, target, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
    if (anisoExt && maxAniso > 1) {
      gl.texParameterf(target, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
    }
  }

  // LRU Cubemap Texture Pool: revisiting any recently browsed orbifold/print or switching charts is 0.0 ms!
  const cubeCache = new Map(); // key -> { tex, faceSize }

  function deleteEntryZoomVbo(entry) {
    if (entry) entry.meshArgs = null;
    if (entry && entry.zoomVbo && typeof gl.deleteBuffer === 'function') {
      gl.deleteBuffer(entry.zoomVbo);
      entry.zoomVbo = null;
      entry.zoomVertCount = 0;
    }
  }

  function acquireCubeTex(key, faceSize, maxEntries, sized = null) {
    const hit = cubeCache.get(key);
    if (hit && hit.faceSize === faceSize) {
      cubeCache.delete(key);
      cubeCache.set(key, hit);
      return { tex: hit.tex, entry: hit, hit: true };
    }
    // (`like`: the key without the size of its marks. A pattern has them at one size at a time: the faces that had them at another
    // are painted over, for a set of six takes 30 to 75 MB of the card's memory)
    const like = sized ? key.slice(0, -sized.key.length) : '';
    let tex = null, old = hit ? key : '', whole = false;
    if (like && !hit) for (const [k, e] of cubeCache) if (e.like === like && e.faceSize === faceSize) { old = k; whole = !e.left || e.whole; }
    if (!old && cubeCache.size >= maxEntries) old = cubeCache.keys().next().value;
    if (old) {
      const was = cubeCache.get(old);
      cubeCache.delete(old);
      deleteEntryZoomVbo(was);
      tex = was.tex;
    }
    if (!tex) {
      tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
      setTrilinear(gl.TEXTURE_CUBE_MAP);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    }
    // (`left`: the faces that are still to be painted, `whole`: meanwhile the texture has all six with the marks at another size; warmMarks)
    const entry = { tex, faceSize, like, sized, whole, left: null, paint: null, zoomVbo: null, zoomVertCount: 0, groundLin: [0.95, 0.98, 0.97, 1], groundSrgb: [0.95, 0.98, 0.97] };
    cubeCache.set(key, entry);
    return { tex, entry, hit: false };
  }

  let tmpFbo = null;
  let tmpTex = null;
  let tmpSide = 0;             // the texture's side, and how much of it this frame's map takes
  let tmpUse = 0;
  let tmpSrgb = true;
  // (chain-gl.js has asked whether the card draws in display colours, when it opened the context. Asked again in the ball's
  // first picture it answered when the card was through with all it had been told: 40 ms, and once 760)
  let srgbFboCap = typeof opts.srgb === 'boolean' ? opts.srgb : null;
  let warmed = false;
  let zoomWarmed = false;
  const turn = sphereTurnBank();
  let patchMarksR = 0;
  let patchMarksBucket = 1;
  let patchMarksMost = MARK_MAX;

  let markedPage = null, fluidPage = null;   // one canvas for the faces that carry the marks, one for the fluid's marks alone
  let barePages = null, bareSize = 0;        // the six faces without marks, kept for the faces that carry them
  let lastBareKey = '';
  let lastFaceSize = 0;
  // the travel of the frame drawn before, in CSS px, and when it was drawn: what a soft end may reach back over
  let lastTravelPx = 0, lastTravelAt = -1e9;
  let blurTurn = 0;

  const viewTMat = new Float32Array(9);
  const firstMats = new Float32Array(4 * 9);
  const firstViews = Array.from({ length: 4 }, (_, i) => firstMats.subarray(i * 9, i * 9 + 9));
  const startMat = new Float32Array(9);
  const stepMat = new Float32Array(9);
  const pass2StartMat = new Float32Array(9);
  const pass2StepMat = new Float32Array(9);

  // Keep the temporary motion target at full capacity once allocated so zooming 1 -> 8 never reallocates 64 MB mid-gesture.
  function ensureTmpFbo(side) {
    const most = Math.min(4096, maxTexSize);
    const s = Math.max(64, Math.min(most, Math.round(side)));
    tmpUse = s;
    if (tmpFbo && tmpSide >= s) return;
    const grown = tmpFbo && tmpSide < s ? 1.25 * tmpSide : 0;
    const made = Math.min(most, Math.ceil(Math.max(s, grown) / 128) * 128);
    if (tmpFbo) { gl.deleteFramebuffer(tmpFbo); tmpFbo = null; }
    if (tmpTex) { gl.deleteTexture(tmpTex); tmpTex = null; }
    const wantSrgb = srgbFboCap !== false;
    tmpTex = createColorTex(gl, made, made, wantSrgb);
    tmpFbo = gl.createFramebuffer();
    attachTex2D(gl, tmpFbo, tmpTex);
    if (wantSrgb && srgbFboCap === null) {
      srgbFboCap = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    }
    if (srgbFboCap) {
      tmpSrgb = true;
    } else {
      if (wantSrgb) {
        gl.bindTexture(gl.TEXTURE_2D, tmpTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, made, made, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
      tmpSrgb = false;
    }
    // (painted over once, now: a driver gives a texture its memory when it is first painted, and that would be the
    // first frame of the turn)
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    tmpSide = made;
  }

  function deleteZoomTargets() {
    if (zoomMsaaFbo && typeof gl.deleteFramebuffer === 'function') { gl.deleteFramebuffer(zoomMsaaFbo); zoomMsaaFbo = null; }
    if (zoomMsaaRb && typeof gl.deleteRenderbuffer === 'function') { gl.deleteRenderbuffer(zoomMsaaRb); zoomMsaaRb = null; }
    if (zoomFbo && typeof gl.deleteFramebuffer === 'function') { gl.deleteFramebuffer(zoomFbo); zoomFbo = null; }
    if (zoomTex && typeof gl.deleteTexture === 'function') { gl.deleteTexture(zoomTex); zoomTex = null; }
  }

  /** The side of the texture that is made for a patch of `wantSize`. */
  const zoomSideFor = (wantSize) => Math.max(512, Math.min(upTo(2560), Math.round(wantSize)));

  function ensureZoomFbo(wantSize) {
    const s = zoomSideFor(wantSize);
    if (zoomFbo && zoomTex && zoomSize >= s) return true;
    deleteZoomTargets();
    zoomValid = false;

    const wantSrgb = srgbFboCap !== false;
    const internalFmt = wantSrgb ? gl.SRGB8_ALPHA8 : gl.RGBA8;
    zoomTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, zoomTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFmt, s, s, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    setTrilinear(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, null);

    zoomFbo = gl.createFramebuffer();
    attachTex2D(gl, zoomFbo, zoomTex);
    // (the page does not ask: both targets are complete by the specification, and the answer comes when the card is through)
    const complete = () => asyncCompile || typeof gl.checkFramebufferStatus !== 'function' || gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    const completeSrgb = complete();
    if (wantSrgb && srgbFboCap === null) srgbFboCap = completeSrgb;
    if (wantSrgb && !completeSrgb) {
      gl.bindTexture(gl.TEXTURE_2D, zoomTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, s, s, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      zoomSrgb = false;
    } else {
      zoomSrgb = wantSrgb && completeSrgb;
    }

    const maxSamples = typeof gl.getParameter === 'function' ? (Number(gl.getParameter(gl.MAX_SAMPLES)) || 0) : 0;
    if (maxSamples >= 2 && typeof gl.createRenderbuffer === 'function' && typeof gl.renderbufferStorageMultisample === 'function' && typeof gl.blitFramebuffer === 'function') {
      try {
        const samples = Math.min(4, maxSamples);
        const rb = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, zoomSrgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, s, s);
        const mfbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, mfbo);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
        if (complete()) {
          zoomMsaaFbo = mfbo;
          zoomMsaaRb = rb;
        } else {
          gl.deleteFramebuffer(mfbo);
          gl.deleteRenderbuffer(rb);
        }
        gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      } catch {
        zoomMsaaFbo = null;
        zoomMsaaRb = null;
      }
    }

    if (!zoomVao && typeof gl.createVertexArray === 'function') {
      zoomVao = gl.createVertexArray();
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    zoomSize = s;
    return true;
  }

  function ensureMarksZoomVbo(o, canonScene, rRefMarks, zMarkBucket, most) {
    const rDashRef = rRefMarks / Math.max(1, zMarkBucket);
    const dark = !!o.dark, ink = inkOf(o), ground = groundOf(o);
    const mInkCol = o.mirrorInk || mirrorInk(dark, false);
    const mKey = `${canonScene ? canonScene.key : ''}|${o.marks !== false ? omitKeyOf(o) : ''}|${chosenKeyOf(o)}|${Math.round(rRefMarks)}|${Math.round(rDashRef)}|${most}|${dark ? 1 : 0}|${mInkCol}|${ink}|${ground}|${Array.isArray(o.orders) ? o.orders.join(',') : ''}`;
    if (marksZoomKey === mKey && marksZoomVbo) return;
    if (marksZoomVbo && typeof gl.deleteBuffer === 'function') {
      gl.deleteBuffer(marksZoomVbo);
      marksZoomVbo = null;
    }
    marksZoomVerts = 0;
    marksZoomKey = mKey;
    if (!canonScene) return;
    const { mirrors, glides, cones, room } = markPieces(o, canonScene, rDashRef, rRefMarks, most);
    const arr = [];
    const dashHalf = Math.max(0.00015, (0.5 * dashPen(false, most)) / rRefMarks);
    const mCol4 = parseColorLin4(mInkCol, 1);
    const gCol4 = parseColorLin4(glideInk(dark, false), 1);
    const [plain, lit] = [false, true].map((is) => { const inks = markInks(is, ink, dark); return [parseColorLin4(inks.ink, MARK_FILL), parseColorLin4(inks.rim)]; });
    const groundCol4 = parseColorLin4(ground, 1);
    if (chosenLine(o)) { const wide = dashHalf + (0.5 * GLOW_WIDE) / rRefMarks, col4 = parseColorLin4(glowInk(dark), 1); for (const rb of [...mirrors, ...glides]) emitLoadedRibbonTris(arr, loadRibbonWorld(rb, null), false, wide, col4, false); }
    for (const rb of mirrors) emitLoadedRibbonTris(arr, loadRibbonWorld(rb, null), false, dashHalf, mCol4, false);
    for (const rb of glides) emitLoadedRibbonTris(arr, loadRibbonWorld(rb, null), false, dashHalf, gCol4, false);
    // (a radius in px as an angle on the ball)
    const full = globeMarkRadius(rRefMarks, most), sizeOf = (c) => Math.min(full, room[c.f] * rRefMarks), sel = chosenOn(o);
    if (sel.size) for (const { c, ord } of cones) if (sel.has(c.f)) { const r = sizeOf(c), glow = glowOf(r, most); if (glow) emitConeGlowTris(arr, c, ord, (glow.grown * r) / rRefMarks, parseColorLin4(markGlowInk(dark), 1), glow.wide / 2); }
    for (const { c, ord } of cones) { const r = sizeOf(c), [inkCol4, rimCol4] = c.lit ? lit : plain; emitConeMarkTris(arr, c, ord, r / rRefMarks, inkCol4, groundCol4, { col4: rimCol4, by: markRim(r, most) / 2 / r }); }
    if (arr.length > 0) {
      marksZoomVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
      marksZoomVerts = arr.length / 7;
    }
  }

  /** The patch's program, for the part of the ball that `basis` (its axes, by columns) and `invTan` (one over its reach) name. */
  function useZoomPatch(basis, invTan) {
    gl.useProgram(zoomPatchP.prog);
    gl.uniformMatrix3fv(zoomPatchP.u.uZoomBasis, false, basis);
    gl.uniform1f(zoomPatchP.u.uZoomInvTan, invTan);
    gl.uniform1f(zoomPatchP.u.uDstSrgb, zoomSrgb ? 1.0 : 0.0);
  }

  function bindPatchVerts(vbo) {
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, PATCH_STRIDE, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, PATCH_STRIDE, 12);
  }

  /** The patch out of its many samples a texel, where it has them, into its texture. */
  function resolveZoomPatch() {
    if (zoomMsaaFbo) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, zoomMsaaFbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, zoomFbo);
      gl.blitFramebuffer(0, 0, zoomSize, zoomSize, 0, 0, zoomSize, zoomSize, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function renderZoomPatch(entry, wantSize, basisRow, centerF, tanHalf, patternKey, wantMarks, zMarkBucket, o, canonScene, rRefMarks, most) {
    if (!zoomPatchP || !entry || !entry.zoomVbo || !(entry.zoomVertCount > 0)) return false;
    if (!ensureZoomFbo(wantSize)) return false;
    toColMajor3(basisRow, zoomBasisMat);
    zoomCenterF = centerF;
    zoomTanHalf = tanHalf;
    zoomPatternKey = patternKey;
    zoomOmitKey = wantMarks ? omitKeyOf(o) : '';
    zoomMarksOn = wantMarks;
    zoomMarksBucket = zMarkBucket;
    zoomMarksMost = most;

    gl.bindFramebuffer(gl.FRAMEBUFFER, zoomMsaaFbo || zoomFbo);
    gl.viewport(0, 0, zoomSize, zoomSize);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
    const gc = zoomSrgb ? entry.groundLin : entry.groundSrgb;
    gl.clearColor(gc[0], gc[1], gc[2], 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    useZoomPatch(zoomBasisMat, 1 / Math.max(1e-4, tanHalf));

    gl.bindVertexArray(zoomVao);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    bindPatchVerts(entry.zoomVbo);
    gl.drawArrays(gl.TRIANGLES, 0, entry.zoomVertCount);

    if (wantMarks && canonScene) {
      ensureMarksZoomVbo(o, canonScene, rRefMarks, zMarkBucket, most);
      if (marksZoomVbo && marksZoomVerts > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, marksZoomVbo);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, PATCH_STRIDE, 0);
        gl.vertexAttribPointer(1, 4, gl.FLOAT, false, PATCH_STRIDE, 12);
        gl.drawArrays(gl.TRIANGLES, 0, marksZoomVerts);
      }
    }

    gl.disable(gl.BLEND);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindVertexArray(emptyVao);

    resolveZoomPatch();
    if (typeof gl.generateMipmap === 'function') {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, zoomTex);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    zoomValid = true;
    return true;
  }

  function submitPass1(cubeTex, sMat, tMat, taps, rMax, boxX = 0, boxY = 0, boxHalf = 0, reach = 2) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, tmpFbo);
    gl.viewport(0, 0, tmpUse, tmpUse);
    // (nothing of the frame before is wanted, and that is not to be said: WebKit answers an invalidateFramebuffer that
    // comes before the drawing by waiting for the card. Measured on Sun 13 Dec 2026 in Safari on his laptop, Voronoi of
    // ∗532 at ×8: 36 ms of every picture, 26 pictures a second where there are 60. After a drawing it costs nothing.)
    gl.useProgram(pass1P.prog);
    bindZoomUniforms(pass1P.u);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubeTex);
    gl.uniform1i(pass1P.u.uCube, 0);
    gl.uniformMatrix3fv(pass1P.u.uStartCan, false, sMat);
    gl.uniformMatrix3fv(pass1P.u.uStepCan, false, tMat);
    gl.uniform1i(pass1P.u.uTaps, taps);
    gl.uniform2f(pass1P.u.uDstInv, 1 / tmpUse, 1 / tmpUse);
    if (pass1P.u.uReach !== undefined && pass1P.u.uReach !== null) gl.uniform1f(pass1P.u.uReach, reach);
    gl.uniform1f(pass1P.u.uDstSrgb, tmpSrgb ? 1.0 : 0.0);
    if (pass1P.u.uRmax !== undefined && pass1P.u.uRmax !== null) gl.uniform1f(pass1P.u.uRmax, rMax);
    if (pass1P.u.uBox !== undefined && pass1P.u.uBox !== null) gl.uniform4f(pass1P.u.uBox, boxX, boxY, boxHalf, boxHalf);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    unbindZoomTex();
  }

  const pass2W = new Float32Array(SPHERE_MAX_TAPS);
  function submitPass2(cubeTex, wPx, hPx, useMesh, meshR, vMat, sRot, tRot, taps, cx, cyUp, Rpx, W, H, dpr, dark, hiTintLin, rimColLin, invSpan, boxX = 0, boxY = 0, invHalf = 0, w2 = null) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, wPx, hPx);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    screenWarmed = true;
    gl.useProgram(pass2P.prog);
    bindZoomUniforms(pass2P.u);
    gl.uniform1i(pass2P.u.uMeshMode, useMesh);
    gl.uniform1f(pass2P.u.uMeshR, meshR);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tmpTex);
    gl.uniform1i(pass2P.u.uTmp, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubeTex);
    gl.uniform1i(pass2P.u.uCube, 1);
    gl.uniformMatrix3fv(pass2P.u.uViewT, false, vMat);
    gl.uniformMatrix3fv(pass2P.u.uStartRot, false, sRot);
    gl.uniformMatrix3fv(pass2P.u.uStepRot, false, tRot);
    gl.uniform1i(pass2P.u.uTaps, taps);
    // (each moment's light: the caller's, or all alike)
    for (let j = 0; j < SPHERE_MAX_TAPS; j++) pass2W[j] = j < taps ? (w2 ? w2[j] : 1 / taps) : 0;
    if (pass2P.u.uW !== undefined && pass2P.u.uW !== null) gl.uniform1fv(pass2P.u.uW, pass2W);
    gl.uniform1f(pass2P.u.uSrcSrgb, tmpSrgb ? 1.0 : 0.0);
    gl.uniform2f(pass2P.u.uCenter, cx, cyUp);
    gl.uniform1f(pass2P.u.uRpx, Rpx);
    gl.uniform2f(pass2P.u.uCssSize, W, H);
    gl.uniform2f(pass2P.u.uDstInv, 1 / wPx, 1 / hPx);
    gl.uniform1f(pass2P.u.uDpr, dpr);
    gl.uniform1f(pass2P.u.uDark, dark ? 1 : 0);
    gl.uniform3f(pass2P.u.uHiTintLin, hiTintLin[0], hiTintLin[1], hiTintLin[2]);
    gl.uniform3f(pass2P.u.uRimColLin, rimColLin[0], rimColLin[1], rimColLin[2]);
    if (pass2P.u.uInvSpan !== undefined && pass2P.u.uInvSpan !== null) gl.uniform1f(pass2P.u.uInvSpan, invSpan);
    if (pass2P.u.uInvBox !== undefined && pass2P.u.uInvBox !== null) gl.uniform4f(pass2P.u.uInvBox, boxX, boxY, invHalf, invHalf);
    if (pass2P.u.uMapPart !== undefined && pass2P.u.uMapPart !== null) gl.uniform1f(pass2P.u.uMapPart, tmpUse / Math.max(1, tmpSide));
    gl.drawArrays(gl.TRIANGLES, 0, useMesh ? 30 : 3);
    unbindZoomTex();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  // Trigger Metal/ANGLE PSO compilation and FBO/MSAA target allocation at rest so the user's
  // very first sphere drag, switch, or deep zoom never hits a pipeline or buffer allocation stall.
  // One of the two at a time, the turn's and the deep zoom's, and true while one is left: each has a turn of its own on the
  // page (later). The ball's first picture made both, and stood for it.
  function warmMotionPipelines(side, wantZoomSize, cubeTex = null) {
    if (disposed || (warmed && zoomWarmed)) return false;
    setQuadState();
    if (!warmed) {
      warmed = true;
      ensureTmpFbo(side);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, 1, 1);
      submitPass1(cubeTex || ensureDummyCubeTex(), I3_F32, I3_F32, 1, GLOBE_MAP_RMAX);
    } else {
      zoomWarmed = true;
      if (zoomPatchP && wantZoomSize >= 512 && ensureZoomFbo(wantZoomSize) && zoomVao) {
        if (!warmZoomVbo) {
          warmZoomVbo = createGlBuffer(gl, gl.ARRAY_BUFFER, new Float32Array([
            0, 0, 1, 1, 1, 1, 1,
            0.01, 0, 1, 1, 1, 1, 1,
            0, 0.01, 1, 1, 1, 1, 1,
          ]), gl.STATIC_DRAW);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, zoomMsaaFbo || zoomFbo);
        gl.viewport(0, 0, zoomSize, zoomSize);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(0, 0, 1, 1);
        useZoomPatch(I3_F32, 1.0);
        gl.bindVertexArray(zoomVao);
        bindPatchVerts(warmZoomVbo);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        resolveZoomPatch();
      }
    }
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.disable(gl.SCISSOR_TEST);
    gl.flush?.();                                        // (sent now: it stayed with the page until the next picture, the first of the motion)
    return !zoomWarmed;
  }
  function warmMotion(side, wantZoomSize, cubeTex) {
    if (warmed && zoomWarmed) return;
    if (asyncCompile) {
      later('sphere-motion', () => {
        if (cardIsBusy()) return true;
        const more = warmMotionPipelines(side, wantZoomSize);
        turnsOf(gl).sent();
        return more;
      });
    } else while (warmMotionPipelines(side, wantZoomSize, cubeTex));
  }

  /** The second pass's first draw: on the screen, where it goes, one pixel under the still picture that is drawn next. */
  function warmOnScreen(cubeTex, W, H, wPx, hPx, cx, cyUp, Rpx, dpr) {
    if (screenWarmed) return;
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, 1, 1);
    submitPass2(cubeTex, wPx, hPx, 0, Rpx + 4, I3_F32, I3_F32, I3_F32, 1, cx, cyUp, Rpx, W, H, dpr, 0, [0.9, 0.9, 0.9], [0.5, 0.5, 0.5], 0.5 / GLOBE_MAP_RMAX);
    gl.disable(gl.SCISSOR_TEST);
  }

  /** A canvas for a face, and its context: `page` itself where it has the size already. */
  function pageOf(page, size, alpha) {
    if (page && page.canvas.width === size && page.canvas.height === size) return page;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    return { canvas, ctx: canvas.getContext('2d', { alpha }) };
  }

  function ensureBarePages(size) {
    if (barePages && bareSize === size) return;
    barePages = CUBE_FACES.map(() => pageOf(null, size, false));
    bareSize = size;
    lastBareKey = '';
  }

  /** A weave's bands in the order they are painted, and the short pieces that go over them where the band on top is not the later one. */
  function weaveLayer(o, edge, rRef) {
    const weaveBandsPre = [];
    const kagomePatchesPre = [];
    if (o.sphereWeave && o.sphereWeave.bands && o.sphereWeave.bands.length) {
      const bands = o.sphereWeave.bands;
      /** A band's colours, and the half widths of the ground it clears round itself, of its edge and of its body. */
      const coats = (b) => { const at = weaveCoats(b, o.woven, rRef); return { color: b.color, edgeColor: edgeTint(b.color, edge), haloH: at.halo, edgeH: at.edge, bodyH: at.body }; };
      if (o.woven) {
        for (let bi = 0; bi < bands.length; bi++) {
          const b = bands[bi];
          const base = buildBaseRibbon(b.pts, true);
          if (base) {
            const band = { base, ...coats(b) };
            if (bi === 0) band.haloH = 0;
            weaveBandsPre.push(band);
          }
        }
        forEachSphereKagomePatch(bands, o.sphereWeave.crossings || [], null, { bothHemispheres: true }, (band, q, tVec, near, bUnder, sinCross) => {
          const angHalf = patchReach(bands, near, bUnder, sinCross, rRef);
          const bH = buildBaseRibbon(sampleArcS2(q, tVec, angHalf, 8), false);
          const bE = buildBaseRibbon(sampleArcS2(q, tVec, angHalf * PATCH_EDGE, 8), false);
          const bB = buildBaseRibbon(sampleArcS2(q, tVec, angHalf * PATCH_BODY, 8), false);
          if (bH && bE && bB) {
            kagomePatchesPre.push({ q, bH, bE, bB, ...coats(band) });
          }
        });
      } else {
        for (const b of bands) {
          const base = buildBaseRibbon(b.pts, true);
          if (base) weaveBandsPre.push({ base, ...coats(b) });
        }
      }
    }
    return { weaveBandsPre, kagomePatchesPre };
  }

  /** The collars, the last feature's first: ONE base ribbon per strand, plus pre-rotated bounding-cap centers per copy! */
  function collarLayer(o, canonScene, colors, edge, rRef, within) {
    const nS = featureCount(o);
    const selCS = litEntries(o.collar, chosenOn(o));
    const RIB_S = o.ribbon || 0.075;
    const collarTiersPre = [];
    if (o.collar && o.collar.length) {
      const byFS = conesByFeature(canonScene, nS);
      for (let f = nS - 1; f >= 0; f--) {
        const got = o.collar[f];
        if (!got) continue;
        const strands = got.strands ? got : [got];
        const at = collarPlaces(canonScene, byFS, f);
        if (!at.length) continue;
        const col = colors[f] || '#0072B2';
        const flipCol = got.flipColor || null;
        const sel = selCS.has(f);
        const items = [];
        for (const poly of strands) {
          if (!poly || poly.length < 2) continue;
          const open = !!poly.open, look = poly.look || 'mail';
          const itCol = poly.color || col;
          const itEdgeCol = edgeTint(itCol, edge);
          const itFlipCol = poly.flipColor || flipCol || null;
          const itFlipEdgeCol = itFlipCol ? edgeTint(itFlipCol, edge) : null;
          const hasFlip = !!(itFlipCol && itFlipCol !== itCol);
          const centersOf = (p) => at.map((c) => (c.T ? apply3(c.T, p) : p));
          if (look === 'fill') {
            const smoothPoly = poly.length >= 6 ? subdivideSphereSmooth(poly, true, 0.022) : poly;
            // Compute centroid & radius for O(1) face culling of fill polygons
            let sx = 0, sy = 0, sz = 0;
            for (let i = 0; i < smoothPoly.length; i++) { sx += smoothPoly[i][0]; sy += smoothPoly[i][1]; sz += smoothPoly[i][2]; }
            const sl = Math.hypot(sx, sy, sz);
            let bcx = 0, bcy = 0, bcz = 1, bAng = Math.PI;
            if (sl > 1e-4 * smoothPoly.length) {
              bcx = sx / sl; bcy = sy / sl; bcz = sz / sl;
              let md = 1;
              for (let i = 0; i < smoothPoly.length; i++) {
                const d = smoothPoly[i][0] * bcx + smoothPoly[i][1] * bcy + smoothPoly[i][2] * bcz;
                if (d < md) md = d;
              }
              bAng = Math.acos(Math.max(-1, Math.min(1, md)));
            }
            items.push({ look, poly: smoothPoly, open, bAng, copyCenters: centersOf([bcx, bcy, bcz]), col: itCol, edgeCol: itEdgeCol, flipCol: itFlipCol, flipEdgeCol: itFlipEdgeCol, hasFlip });
          } else {
            const base = buildBaseRibbon(poly, !open, within);
            if (!base) continue;
            const { edge: borderH, body: bodyH, glow } = strandCoats(poly, RIB_S, rRef);
            items.push({ look, base, open, copyCenters: centersOf([base.cx, base.cy, base.cz]), borderH, bodyH, hiH: sel ? glow : 0, col: itCol, edgeCol: itEdgeCol, flipCol: itFlipCol, flipEdgeCol: itFlipEdgeCol, hasFlip });
          }
        }
        // (which copies are mirror images, where any strand has a colour of its own for those)
        const detFlip = items.some((it) => it.hasFlip) ? at.map((c) => isFlipT3(c.T)) : null;
        if (items.length) collarTiersPre.push({ at, sel, detFlip, outlineOnly: !!got.outlineOnly, items });
      }
    }
    return collarTiersPre;
  }

  /** All the canonical S^2 shapes of a scene, made ONCE: outside the 6-face loop, and for the deep zoom's triangles (`within`: those have rounder lines, ZOOM_WITHIN). */
  function precomputeSphereLayers(o, canonScene, rRef, within = 0) {
    const colors = o.colors || [], edge = edgeOf(o);
    const collarTiersPre = collarLayer(o, canonScene, colors, edge, rRef, within);
    return {
      ground: groundOf(o), edge, colors,
      hiStroke: glowInk(o.dark),
      ...weaveLayer(o, edge, rRef),
      collarTiersPre,
      collarsFirst: collarTiersPre.some((t) => t.outlineOnly),   // (outline-only collars paint underneath commas)
    };
  }

  function buildZoomMeshFromLayers(o, layers) {
    const { ground, edge, colors, hiStroke, weaveBandsPre, kagomePatchesPre, collarTiersPre, collarsFirst } = layers;
    const zArr = [];
    const groundCol4 = parseColorLin4(ground, 1);
    const hiCol4 = parseColorLin4(hiStroke, 1);
    if (weaveBandsPre.length) {
      for (let i = 0; i < weaveBandsPre.length; i++) {
        const wb = weaveBandsPre[i];
        const m = loadRibbonWorld(wb.base, null);
        if (wb.haloH > 0) emitLoadedRibbonTris(zArr, m, true, wb.haloH, groundCol4, false);
        emitLoadedRibbonTris(zArr, m, true, wb.edgeH, parseColorLin4(wb.edgeColor, 1), false);
        emitLoadedRibbonTris(zArr, m, true, wb.bodyH, parseColorLin4(wb.color, 1), false);
      }
      for (let i = 0; i < kagomePatchesPre.length; i++) {
        const kp = kagomePatchesPre[i];
        emitLoadedRibbonTris(zArr, loadRibbonWorld(kp.bH, null), false, kp.haloH, groundCol4, false);
        emitLoadedRibbonTris(zArr, loadRibbonWorld(kp.bE, null), false, kp.edgeH, parseColorLin4(kp.edgeColor, 1), false);
        emitLoadedRibbonTris(zArr, loadRibbonWorld(kp.bB, null), false, kp.bodyH, parseColorLin4(kp.color, 1), false);
      }
    }
    const emitCommasMesh = () => {
      if (o.sphereCommas && o.sphereCommas.polys && o.sphereCommas.polys.length) {
        const colCache = new Map();
        const getCol4 = (str) => {
          let c = colCache.get(str);
          if (!c) { c = parseColorLin4(str, 1); colCache.set(str, c); }
          return c;
        };
        for (const p of o.sphereCommas.polys) {
          emitSpherePolyTris(zArr, subdivideSphereQuadratic(p.pts, 5), null, getCol4(commaColor(p, colors, edge)));
        }
      }
    };
    const emitCollarsMesh = () => {
      for (let ti = 0; ti < collarTiersPre.length; ti++) {
        const tier = collarTiersPre[ti];
        const { at, sel, detFlip, items } = tier;
        if (sel) {
          for (let ii = 0; ii < items.length; ii++) {
            const it = items[ii];
            if (!(it.hiH > 0)) continue;
            for (let ci = 0; ci < at.length; ci++) {
              emitLoadedRibbonTris(zArr, loadRibbonWorld(it.base, at[ci].T), !it.open, it.hiH, hiCol4, it.open);
            }
          }
        }
        for (let pass = 0; pass < 2; pass++) {
          for (let ii = 0; ii < items.length; ii++) {
            const it = items[ii];
            if (pass === 0 ? it.look !== 'fill' : it.look === 'fill') continue;
            const col4 = parseColorLin4(it.col, 1);
            const edgeCol4 = parseColorLin4(it.edgeCol, 1);
            const flipCol4 = it.hasFlip ? parseColorLin4(it.flipCol, 1) : col4;
            const flipEdgeCol4 = it.hasFlip ? parseColorLin4(it.flipEdgeCol, 1) : edgeCol4;
            if (it.look === 'fill') {
              for (let ci = 0; ci < at.length; ci++) {
                const flipped = it.hasFlip && detFlip[ci];
                emitSpherePolyTris(zArr, it.poly, at[ci].T, flipped ? flipCol4 : col4);
              }
            } else if (it.look === 'edge') {
              for (let ci = 0; ci < at.length; ci++) {
                const flipped = it.hasFlip && detFlip[ci];
                emitLoadedRibbonTris(zArr, loadRibbonWorld(it.base, at[ci].T), !it.open, it.borderH, flipped ? flipEdgeCol4 : edgeCol4, it.open);
              }
            } else if (it.look === 'plain') {
              for (let ci = 0; ci < at.length; ci++) {
                emitLoadedRibbonTris(zArr, loadRibbonWorld(it.base, at[ci].T), !it.open, it.bodyH, col4, it.open);
              }
            } else {
              for (let ci = 0; ci < at.length; ci++) {
                const m = loadRibbonWorld(it.base, at[ci].T);
                emitLoadedRibbonTris(zArr, m, !it.open, it.borderH, edgeCol4, it.open);
                emitLoadedRibbonTris(zArr, m, !it.open, it.bodyH, col4, it.open);
              }
            }
          }
        }
      }
    };
    if (collarsFirst) { emitCollarsMesh(); emitCommasMesh(); }
    else { emitCommasMesh(); emitCollarsMesh(); }

    const zoomVbo = zArr.length > 0 ? createGlBuffer(gl, gl.ARRAY_BUFFER, new Float32Array(zArr), gl.STATIC_DRAW) : null;
    return {
      zoomVbo,
      zoomVertCount: zArr.length / 7,
      groundLin: groundCol4,
      groundSrgb: parseHexRgb(ground),
    };
  }

  function ensureEntryZoomMesh(entry) {
    if (!entry || entry.zoomVbo || !entry.meshArgs) return;
    const { o, canonScene, rRef } = entry.meshArgs;
    Object.assign(entry, buildZoomMeshFromLayers(o, precomputeSphereLayers(o, canonScene, rRef, ZOOM_WITHIN)));
    entry.meshArgs = null;
  }

  function paintWeave(ctx, face, S, { ground, weaveBandsPre, kagomePatchesPre }) {
    if (!weaveBandsPre.length) return;
    for (let i = 0; i < weaveBandsPre.length; i++) {
      const wb = weaveBandsPre[i];
      const b = wb.base;
      if (!capHitsFace(b.cx, b.cy, b.cz, b.boundAng, wb.haloH || wb.edgeH, face)) continue;
      const m = loadRibbonWorld(b, null);
      if (wb.haloH > 0) {
        const pH = new Path2D();
        if (traceLoadedRibbon(pH, m, true, wb.haloH, face, S, false)) {
          ctx.fillStyle = ground; ctx.fill(pH);
        }
      }
      const pE = new Path2D();
      if (traceLoadedRibbon(pE, m, true, wb.edgeH, face, S, false)) {
        ctx.fillStyle = wb.edgeColor; ctx.fill(pE);
      }
      const pB = new Path2D();
      if (traceLoadedRibbon(pB, m, true, wb.bodyH, face, S, false)) {
        ctx.fillStyle = wb.color; ctx.fill(pB);
      }
    }
    for (let i = 0; i < kagomePatchesPre.length; i++) {
      const kp = kagomePatchesPre[i];
      if (dot3(kp.q, face.F) < 0.25) continue;
      const pH = new Path2D();
      if (!traceLoadedRibbon(pH, loadRibbonWorld(kp.bH, null), false, kp.haloH, face, S, false)) continue;
      const pE = new Path2D(), pB = new Path2D();
      traceLoadedRibbon(pE, loadRibbonWorld(kp.bE, null), false, kp.edgeH, face, S, false);
      traceLoadedRibbon(pB, loadRibbonWorld(kp.bB, null), false, kp.bodyH, face, S, false);
      ctx.fillStyle = ground; ctx.fill(pH);
      ctx.fillStyle = kp.edgeColor; ctx.fill(pE);
      ctx.fillStyle = kp.color; ctx.fill(pB);
    }
  }

  function paintCommas(ctx, face, S, commas, { colors, edge }) {
    if (!(commas && commas.polys && commas.polys.length)) return;
    const byCol = new Map();
    for (const p of commas.polys) {
      if (dot3(p.center, face.F) < 0.15) continue;
      const col = commaColor(p, colors, edge);
      let path = byCol.get(col);
      if (!path) byCol.set(col, (path = new Path2D()));
      traceFacePoly(path, p.pts, null, face, S, true);
    }
    for (const [col, path] of byCol) {
      ctx.fillStyle = col;
      ctx.fill(path);
    }
  }

  /** Lays the copies of a strand that reach the face into `path`, `halfAng` wide to each side. Did any? */
  function traceCopies(path, it, at, halfAng, face, S) {
    const b = it.base;
    let any = false;
    for (let ci = 0; ci < at.length; ci++) {
      const cc = it.copyCenters[ci];
      if (!capHitsFace(cc[0], cc[1], cc[2], b.boundAng, halfAng, face)) continue;
      const m = loadRibbonWorld(b, at[ci].T);
      if (traceLoadedRibbon(path, m, !it.open, halfAng, face, S, it.open)) any = true;
    }
    return any;
  }

  function paintCollars(ctx, face, S, { hiStroke, collarTiersPre }) {
    for (let ti = 0; ti < collarTiersPre.length; ti++) {
      const tier = collarTiersPre[ti];
      const { at, sel, detFlip, items } = tier;

      if (sel) {
        const hiP = new Path2D();
        let hasHi = false;
        for (let ii = 0; ii < items.length; ii++) {
          const it = items[ii];
          if (!(it.hiH > 0)) continue;
          if (traceCopies(hiP, it, at, it.hiH, face, S)) hasHi = true;
        }
        if (hasHi) { ctx.fillStyle = hiStroke; ctx.fill(hiP); }
      }

      for (let pass = 0; pass < 2; pass++) {
        for (let ii = 0; ii < items.length; ii++) {
          const it = items[ii];
          if (pass === 0 ? it.look !== 'fill' : it.look === 'fill') continue;
          if (it.look === 'fill') {
            const fillP = new Path2D(), fillFlipP = it.hasFlip ? new Path2D() : null;
            let hasF = false, hasFF = false;
            for (let ci = 0; ci < at.length; ci++) {
              const cc = it.copyCenters[ci];
              if (!capHitsFace(cc[0], cc[1], cc[2], it.bAng, 0.02, face)) continue;
              const flipped = it.hasFlip && detFlip[ci];
              if (traceFacePoly(flipped ? fillFlipP : fillP, it.poly, at[ci].T, face, S, false)) {
                if (flipped) hasFF = true; else hasF = true;
              }
            }
            if (hasF) { ctx.fillStyle = it.col; ctx.fill(fillP); }
            if (hasFF) { ctx.fillStyle = it.flipCol; ctx.fill(fillFlipP); }
          } else if (it.look === 'edge') {
            const edgeP = new Path2D(), edgeFlipP = it.hasFlip ? new Path2D() : null;
            let hasE = false, hasEF = false;
            const b = it.base;
            for (let ci = 0; ci < at.length; ci++) {
              const cc = it.copyCenters[ci];
              if (!capHitsFace(cc[0], cc[1], cc[2], b.boundAng, it.borderH, face)) continue;
              const m = loadRibbonWorld(b, at[ci].T);
              const flipped = it.hasFlip && detFlip[ci];
              if (traceLoadedRibbon(flipped ? edgeFlipP : edgeP, m, !it.open, it.borderH, face, S, it.open)) {
                if (flipped) hasEF = true; else hasE = true;
              }
            }
            if (hasE) { ctx.fillStyle = it.edgeCol; ctx.fill(edgeP); }
            if (hasEF) { ctx.fillStyle = it.flipEdgeCol; ctx.fill(edgeFlipP); }
          } else if (it.look === 'plain') {
            const plainP = new Path2D();
            if (traceCopies(plainP, it, at, it.bodyH, face, S)) { ctx.fillStyle = it.col; ctx.fill(plainP); }
          } else {
            // Mail: load transformed ribbon ONCE per visible copy and trace BOTH border + body!
            const borderP = new Path2D(), bodyP = new Path2D();
            let hasM = false;
            const b = it.base;
            for (let ci = 0; ci < at.length; ci++) {
              const cc = it.copyCenters[ci];
              if (!capHitsFace(cc[0], cc[1], cc[2], b.boundAng, it.borderH, face)) continue;
              const m = loadRibbonWorld(b, at[ci].T);
              if (traceLoadedRibbon(borderP, m, !it.open, it.borderH, face, S, it.open)) {
                traceLoadedRibbon(bodyP, m, !it.open, it.bodyH, face, S, it.open);
                hasM = true;
              }
            }
            if (hasM) {
              ctx.fillStyle = it.edgeCol; ctx.fill(borderP);
              ctx.fillStyle = it.col; ctx.fill(bodyP);
            }
          }
        }
      }
    }
  }

  /** The dashes of a line, each with its own share of the ink (b.pale, by steps of a tenth of it). `halfOf`: how wide each is to either side. */
  function paintDashes(ctx, face, S, ribbons, ink, halfOf = (b) => b.half) {
    const paths = new Map();
    for (const b of ribbons) {
      const half = halfOf(b);
      if (!capHitsFace(b.cx, b.cy, b.cz, b.boundAng, half, face)) continue;
      const k = Math.round(8 * Math.log2(b.pale)), path = paths.get(k) ?? new Path2D();
      if (traceLoadedRibbon(path, loadRibbonWorld(b, null), false, half, face, S, false)) paths.set(k, path);
    }
    ctx.fillStyle = ink;
    for (const [k, path] of paths) { ctx.globalAlpha = 2 ** (k / 8); ctx.fill(path); }
    ctx.globalAlpha = 1;
  }

  /**
   * Bake the canonical (model-space, view = I3) spherical orbifold scene onto all 6 cubemap faces.
   * Precomputes canonical S^2 geometry ONCE outside the 6-face loop, and caches bare faces so
   * marked textures composite only marks without re-tessellating the base pattern. `sized`: how large the marks stand on
   * the ball (sheetInk, whose marks stand there as they do over a fluid, sphere-draw.js; or ballInk), where they are in it.
   */
  function bakeCubemap(targetTex, o, canonScene, S, RpxRef, marksInTex, buildMesh, sized = null) {
    const paint = facesOf(o, canonScene, S, RpxRef, marksInTex, sized);
    paint.faces(targetTex, [0, 1, 2, 3, 4, 5]);
    if (buildMesh && paint.layers) return buildZoomMeshFromLayers(o, precomputeSphereLayers(o, canonScene, Math.max(80, RpxRef || 220), ZOOM_WITHIN));
    return { zoomVbo: null, zoomVertCount: 0, groundLin: parseColorLin4(groundOf(o), 1), groundSrgb: parseHexRgb(groundOf(o)) };
  }
  /**
   * What a bake paints, worked out once: { layers, faces(targetTex, list, whole) }, the second paints some of the six (CUBE_FACES). `whole`:
   * the cube has all six then, and its smaller pictures are made. Of fewer a card makes none, and refuses the call.
   */
  function facesOf(o, canonScene, S, RpxRef, marksInTex, sized) {
    const isFluid = !!o.fluidMarks;
    const dark = !!o.dark, ground = groundOf(o), ink = inkOf(o);
    const rRef = Math.max(80, RpxRef || 220);
    const bareKey = isFluid ? '' : buildBakeKey(o, canonScene, S, RpxRef, false);
    const reuseBare = !!(!isFluid && marksInTex && lastBareKey === bareKey && bareSize === S && barePages);
    const layers = isFluid || reuseBare ? null : precomputeSphereLayers(o, canonScene, rRef);
    if (isFluid) fluidPage = pageOf(fluidPage, S, true);
    else if (marksInTex) markedPage = pageOf(markedPage, S, false);
    else ensureBarePages(S);

    // When sphere motion blur is active (marksInTex === true), bake dashed mirrors, glides, and
    // cone/corner marks into the cubemap so SO(3) / chart motion blur treats the entire spherical
    // pattern uniformly in linear light without leaving sharp unblurred overlays on #c2. At rest
    // (marksInTex === false), disc.js draws native-DPR marks crisply on #c2.
    const marks = marksInTex && o.marks !== false && canonScene ? markPieces(o, canonScene, rRef, rRef, sized.most) : null;
    // (on a flat chart the marks at rest are in the ink that they have over a fluid: sphere-draw.js)
    const asFluid = isFluid || !!(sized && sized.flat);
    const rimInkNow = markRimInk(dark), inkM = sized && sized.flat ? mirrorInk(dark, true) : o.mirrorInk || mirrorInk(dark, isFluid), inkG = glideInk(dark, asFluid);
    if (marks) {
      // (a dash is where the ball has it, and as wide as at rest. It is no narrower than a point of the face, and where it should
      // be, deep in a zoom or toward the ends of Mercator's strip, it is paler for it. Until Fri 25 Dec 2026 a sheet's were not, and an upright
      // mirror of the strip was up to 2.6 times as bright while the map moved. Over a fluid the faces hold the ink alone, and the page mixes it
      // as a canvas mixes a line at rest)
      const least = 0.0012, lay = (list, ink) => {
        const share = isFluid ? (part) => part : inkShare(ink, ground);
        return list.filter((b) => {
          const c = [b.cx, b.cy, b.cz], half = (0.5 * dashPen(asFluid, sized.most)) / sized.px(c);
          b.half = Math.max(least, half); b.pale = half < least ? share(half / least) : 1; b.glow = b.half + (0.5 * GLOW_WIDE) / sized.px(c);
          return sized.in(c);
        });
      };
      marks.mirrors = lay(marks.mirrors, inkM); marks.glides = lay(marks.glides, inkG);
    }

    function faces(targetTex, list, whole = true) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, targetTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, isFluid);

      for (const fi of list) {
        const face = CUBE_FACES[fi];
        const { canvas, ctx } = isFluid ? fluidPage : marksInTex ? markedPage : barePages[fi];
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
        if (isFluid) {
          ctx.clearRect(0, 0, S, S);
        } else if (reuseBare) {
          ctx.drawImage(barePages[fi].canvas, 0, 0);
        } else {
          ctx.fillStyle = ground;
          ctx.fillRect(0, 0, S, S);
          paintWeave(ctx, face, S, layers);
          if (layers.collarsFirst) paintCollars(ctx, face, S, layers);
          paintCommas(ctx, face, S, o.sphereCommas, layers);
          if (!layers.collarsFirst) paintCollars(ctx, face, S, layers);
        }
        if (marks) {
          if (chosenLine(o)) for (const list of [marks.mirrors, marks.glides]) paintDashes(ctx, face, S, list, glowInk(dark), (b) => b.glow);
          paintDashes(ctx, face, S, marks.mirrors, inkM);
          paintDashes(ctx, face, S, marks.glides, inkG);
          // (no two of them touch; and the line round it is as wide as at rest: marks.js, markRim)
          const angOf = (c, as) => (as.dot ? as.ang : Math.min(as.ang, marks.room[c.f])), sel = chosenOn(o);
          if (sel.size) for (const { c, ord } of marks.cones) {
            const as = sel.has(c.f) && sized.mark(c), ang = as && angOf(c, as), glow = as && glowOf(ang * sized.px(c.p), sized.most);
            if (glow) drawFaceGlow(ctx, c, as.dot ? 0 : ord, ang * glow.grown, face, S, { ink: markGlowInk(dark), wide: glow.wide });
          }
          for (const { c, ord } of marks.cones) {
            const as = sized.mark(c);
            if (!as) continue;
            const ang = angOf(c, as), r = ang * sized.px(c.p);
            drawFaceMark(ctx, c, ord, ang, ink, ground, face, S, { alpha: as.fade, colors: asFluid ? o.colors || [] : null, dot: as.dot, rim: { ink: rimInkNow, by: markRim(r, sized.most) / 2 / r } });
          }
        }
        gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + fi, 0, isFluid ? gl.RGBA8 : gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      }

      if (isFluid) gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      if (!isFluid && !marksInTex) lastBareKey = bareKey;
      if (whole) gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    }
    return { layers, faces };
  }

  // (the sizes of the marks, as the picture stood when the motion began: held through it, in which a pinch changes them
  // a little at every frame, and the six faces are not painted again before the next rest)
  let heldInk = null, markedAt = -1e9;                       // (markedAt: when a moving frame last had its marks in the texture)
  const inkOn = (G, viewS, faceSize) => sheetInk(G, viewS, 2 / faceSize) || ballInk(G);
  /**
   * `keyFor(sized)`: the key of the faces with marks of such a size. A turn that begins before the rest after a zoom has laid its marks (warmMarks) takes the
   * faces that are there, with the size of the zoom before: painted in the turn's first picture they were 77 to 200 ms of it in WebKit, after every zoom.
   * A sheet's marks have each the size of its place, so there the faces of another view will not do, and those of this one up to a quarter off.
   */
  function inkFor(G, canonScene, viewS, faceSize, fluid, began, keyFor) {
    const of = `${G.chartId}|${canonScene ? canonScene.key : ''}|${faceSize}|${fluid}`, was = heldInk && heldInk.of === of ? heldInk.sized : null;
    if (!began && was) return was;
    let sized = inkOn(G, viewS, faceSize);
    const key = keyFor(sized), like = key.slice(0, -sized.key.length);
    if (!cubeCache.has(key)) {
      if (!sized.sheet) { for (const e of cubeCache.values()) if (e.like === like && e.faceSize === faceSize) sized = e.sized; }
      else if (was && was.at === sized.at && Math.abs(Math.log(sized.size / was.size)) < 0.23 && cubeCache.has(keyFor(was))) sized = was;
    }
    heldInk = { of, sized };
    return sized;
  }

  function buildBakeKey(o, canonScene, faceSize, rBucket, marksInTex, sized = null) {
    const selStr = chosenKeyOf(o);
    const colStr = Array.isArray(o.colors) ? o.colors.join(',') : '';
    const collarSig = o.collar ? o.collar.map((c) => {
      if (!c) return '0';
      const fSig = c.flipColor ? `:${c.flipColor}` : '';
      if (c.strands) {
        const sc = Array.prototype.some.call(c, (s) => s && (s.color || s.flipColor))
          ? `:${Array.prototype.map.call(c, (s) => (s ? `${s.color || ''}/${s.flipColor || ''}` : '')).join(',')}`
          : '';
        return `s${c.length}:${c[0] && c[0].look || ''}:${c[0] && c[0].rib ? c[0].rib.toFixed(4) : ''}${fSig}${sc}`;
      }
      return `p${c.length}:${c.look || ''}:${c.rib ? c.rib.toFixed(4) : ''}${fSig}`;
    }).join('|') : '';
    const weaveKey = o.sphereWeave ? `w${o.sphereWeave.bands ? o.sphereWeave.bands.length : 0}:${o.woven ? 1 : 0}` : '';
    const commaKey = o.sphereCommas ? `c${o.sphereCommas.count || 0}:${o.sphereCommas.size ? o.sphereCommas.size.toFixed(4) : ''}:${o.sphereCommas.key || ''}` : '';
    const marksKey = marksInTex ? `${o.fluidMarks ? 'f1' : 'm1'}:${o.mirrorInk || ''}:${Array.isArray(o.orders) ? o.orders.join(',') : ''}:${omitKeyOf(o)}${sized ? ':' + sized.key : ''}` : 'm0';
    return [
      canonScene ? canonScene.key : '',
      faceSize,
      rBucket,
      o.dark ? 1 : 0,
      o.ground || '',
      o.edge || '',
      o.ink || '',
      o.ribbon ? o.ribbon.toFixed(4) : '',
      selStr,
      colStr,
      collarSig,
      weaveKey,
      commaKey,
      marksKey,
    ].join('#');
  }

  /** The cube a view reads, its marks apart: how large its faces are, the ball it is painted for, its key, and how many are kept. */
  function resolveCubeTarget(o, canonScene, refBase, Rpx, dpr, isPhone) {
    // (by the ball's size at zoom 1 where the view is zoomed out: by its size on the screen alone, a zoom out painted
    // the six faces again, smaller, in the middle of the gesture, 30 ms of it, and again at the stop for the marks)
    const wantFace = isPhone ? 512 : ((2 * Math.max(Rpx, refBase) * dpr > 960) ? 1536 : 1024);
    const faceSize = Math.max(512, Math.min(maxTexSize, wantFace));
    const rBucket = bandRadius(refBase);
    return { faceSize, rBucket, key: buildBakeKey(o, canonScene, faceSize, rBucket, false), maxCache: isPhone ? 3 : 6 };
  }

  // How large the moving globe's map may be made, and the deep zoom's patch.
  const mapSideMost = (lowTier, phone) => upTo(phone ? 1536 : lowTier ? 3072 : 4096);
  const zoomSideWanted = (lowTier, phone) => upTo(lowTier || phone ? 1536 : 2560);

  /** Ready for a plain quad: no depth, culling, scissors or blending, and no attributes. */
  function setQuadState() {
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(emptyVao);
  }

  function render({
    o, canonScene, viewS, W, H, fitW = 0, dpr, cx, cy, Rpx, RpxBase = 0,
    sphereChart = 'globe', peircePan = null, zoom = 1,
    motion = null, lowTier = false, isPhone = false, worn = false,
  }) {
    if (!shadersReady || disposed || !restP) return null;
    const wPx = Math.max(2, Math.round(W * dpr));
    const hPx = Math.max(2, Math.round(H * dpr));
    const fw = fitW || (RpxBase > 0 ? RpxBase / 0.47 : (Rpx > 0 && zoom > 0 ? (Rpx / zoom) / 0.47 : W));
    const G = sphereChartGeom(sphereChart, W, H, peircePan, zoom, fw);
    const chartId = G.chartId;
    const refBase = RpxBase > 0 ? RpxBase : G.RpxBase;
    const hasMotion = !!(motion && motion.kind === 'S' && (motion.omega || motion.peirceVel || motion.zoomLog) && motion.open > 0);
    const omega = hasMotion && motion.omega ? motion.omega : null;
    const peirceVel = hasMotion && motion.peirceVel ? motion.peirceVel : null;
    // The exposure is the step itself: from the pose of the frame before to this one, and no longer (motion.step, the
    // seconds omega and peirceVel were taken over, so omega * step is that turn exactly). The pane's own rule
    // (exposureSpan, chain-gl-geom.js): a shutter set to less than a frame is shorter than the step, and a motion
    // that names no step keeps the half of `open` it had.
    const tentT = hasMotion ? exposureSpan(motion) : 0;
    // (a zoom of the same step: the pane's, disc.js, withZoomStep. It goes about the chart's middle, and the turn or the slide beside it
    // brings the place under the pointer back there. Until Thu 24 Dec 2026 the turn alone was exposed, and smeared the one place that stood)
    const zoomStep = hasMotion && motion.zoomLog ? motion.zoomLog * (motion.step > 1e-6 ? Math.min(1, tentT / motion.step) : 1) : 0, turnPx = chartId === GLOBE_ID && omega ? omega.radPerSec * tentT * Rpx : 0;
    // (and where a hand takes the whole ball along that is a zoom about a place far off: exposure.js, SLIDE_AS_ZOOM. px from the middle, up is up)
    const [aboutX, aboutY] = (zoomStep && motion.zoomAbout) || MIDDLE, about = [aboutX, -aboutY];
    const zoomWay = zoomStep ? radialTravelPx(zoomStep, [GLOBE_ID, PROJDISC_ID, LAMBERT_ID].includes(chartId) ? Rpx : Infinity, cx, cy, W, H, -aboutX, -aboutY) : 0;
    // (the globe's two passes know no zoom, and it is left out there beside a turn that goes four times as far. Two fingers that slide the ball
    // always zoom a little too, in and out by turns, and the picture went from the one shutter to the other with it)
    const zoomed = zoomWay < 0.25 * turnPx ? 0 : zoomStep, zoomPx = zoomed ? zoomWay : 0, globeTravelPx = chartId === GLOBE_ID ? turnPx + zoomPx : 0;
    const chartTravel = chartId !== GLOBE_ID
      ? zoomPx + ((omega ? omega.radPerSec * tentT * (G.originScale || 0.5 * Rpx) : 0) + ((isSheetChart(chartId) && peirceVel) ? Math.hypot(peirceVel[0], peirceVel[1]) * tentT * G.S : 0))
      : 0;
    const blurTravel = chartId === GLOBE_ID ? globeTravelPx : chartTravel;
    // The soft end of a fast frame's exposure (exposure.js): as long as the rule asks at this step and this shutter
    // setting, and never longer than the step of the frame drawn before really was. After rest there is none: the
    // way before the step is a way the picture did not come. (A frame drawn over 60 ms after the last counts as
    // after rest: the globe is not drawn while it stands.)
    const shutterFrames = hasMotion ? (motion.shutter >= 0 ? motion.shutter : motion.open / (motion.frameT > 0 ? motion.frameT : 1 / 60)) : 0;
    const drawnAt = nowMs();
    const prevTravelPx = drawnAt - lastTravelAt <= 60 ? lastTravelPx : 0;
    const softWant = hasMotion ? softEnd(blurTravel, shutterFrames, prevTravelPx, Math.min(W, H)) : 0;
    lastTravelPx = hasMotion ? blurTravel : 0;
    lastTravelAt = drawnAt;
    const globePlan = (chartId === GLOBE_ID && omega && !zoomed) ? chooseSphereBlurPlan(globeTravelPx, { lowTier, soft: softWant, phone: isPhone }) : { passes: 0, n1: 0, n2: 0, effective: 1, soft: 0, steps: 1 };
    const fluidMarks = !!(o && o.fluidMarks);
    const wantChartBlur = chartId !== GLOBE_ID && hasMotion && chartTravel >= 0.75;
    const blurActiveNow = chartId === GLOBE_ID ? globePlan.passes === 2 || (!!zoomed && globeTravelPx >= 0.75) : wantChartBlur;
    if (fluidMarks && !blurActiveNow) return null;
    // (a zoom of next to nothing is none: the shaders divide by exp(grown) - 1, which is 0 on a card for a millionth)
    const onset = blurActiveNow ? blurOnsetRamp(blurTravel, 0.75) : 0, effTentT = tentT * onset, grown = Math.abs(zoomed * onset) > 1e-4 ? zoomed * onset : 0;
    // the exposure's soft end and its whole length in time: what the shutter reads back over
    const softNow = blurActiveNow ? (chartId === GLOBE_ID && !zoomed ? globePlan.soft : softWant) : 0;
    const reachT = effTentT * (1 + softNow);
    const cyUp = H - cy;
    const viewT = transpose3(viewS);
    toColMajor3(viewT, viewTMat);

    const { faceSize, rBucket, key: m0Key, maxCache } = resolveCubeTarget(o, canonScene, refBase, Rpx, dpr, isPhone);
    const pxDiam = 2 * (chartId === GLOBE_ID ? Rpx : flatScaleAtMiddle(G, W, H, cx, cyUp, Rpx)) * dpr;
    const wantZoomSize = zoomSideWanted(lowTier, isPhone);
    // Determine whether hardware gnomonic zoom patch (zoomTex) engages to keep deep zoom <= 1.0 ppt
    // (and for what the Surface wears of a ball, which is painted once: an open tile of 532 had one px of these faces for three of the picture, and a part of it that a hand has brought near one for twenty)
    const patched = !fluidMarks && zoomPatchP && pxDiam > 1.05 * faceSize, sight = !patched ? null : chartId === GLOBE_ID
      ? globeSight(W, H, cx, cyUp, Rpx, blurActiveNow && omega ? Math.min(0.42, 0.70 * omega.radPerSec * reachT) : 0)
      : worn && !hasMotion && (chartId === PROJDISC_ID || chartId === LAMBERT_ID) ? discSight(chartId, W, H, cx, cyUp, Rpx) : null;
    const wantZoomPatch = !!sight && sight.tanCorner < 1.15;

    // At deep zoom where zoomTex covers the full viewport, render motion-blurred marks directly into
    // zoomTex at exact screen-matched angular scale instead of baking bloated z=1 cubemap marks!
    // A gesture can beat the idle warmup or interrupt it on a change of
    // chart. A cached bare sphere then left a separate sharp layer over
    // every moving frame. Use the marked texture from the first exposure.
    const marksInTex = o.marks !== false && blurActiveNow;
    // (what the next turn of this view will want its marks' triangles for: warmMarks, at rest)
    const zMarkBucket = Math.max(1, Math.round(zoom * 2) / 2);
    patchMarksR = wantZoomPatch && o.marks !== false ? refBase * zMarkBucket : 0;
    patchMarksBucket = zMarkBucket;
    patchMarksMost = markMost(W, H);
    const sized = marksInTex && !wantZoomPatch ? inkFor(G, canonScene, viewS, faceSize, fluidMarks, drawnAt - markedAt > 200, (ink) => buildBakeKey(o, canonScene, faceSize, rBucket, true, ink)) : null;
    markedAt = marksInTex ? drawnAt : -1e9;
    const key = marksInTex && !wantZoomPatch
      ? buildBakeKey(o, canonScene, faceSize, rBucket, true, sized) : m0Key;
    const { tex: cubeTex, entry: cubeEntry, hit } = acquireCubeTex(key, faceSize, maxCache, sized);
    if (!hit) {
      const isBareKey = !fluidMarks && key === m0Key;
      Object.assign(cubeEntry, bakeCubemap(cubeTex, o, canonScene, faceSize, rBucket, !isBareKey, wantZoomPatch, sized));
      cubeEntry.meshArgs = (isBareKey && !wantZoomPatch) ? { o, canonScene, rRef: rBucket } : null;
    } else if (cubeEntry.left) paintLeft(cubeEntry, cubeEntry.whole ? 1 : 6);
    // (a cube baked before a patch was wanted has its triangles made now)
    if (wantZoomPatch) ensureEntryZoomMesh(cubeEntry);

    zoomActiveNow = false;
    if (wantZoomPatch && cubeEntry.zoomVbo && cubeEntry.zoomVertCount > 0) {
      const { toward, tanCorner } = sight;
      const Fnow = norm3(apply3(viewT, toward));
      const angShift = zoomValid ? Math.acos(Math.max(-1, Math.min(1, dot3(Fnow, zoomCenterF)))) : Math.PI;
      const edgeReach = Math.tan(Math.min(1.42, Math.atan(tanCorner) + angShift));
      const padFactor = (hasMotion || (zoomValid && angShift > 1e-3)) ? 1.12 : 1.06;
      const maxTanForSharp = Math.max(tanCorner * padFactor, (0.94 * wantZoomSize) / Math.max(1, pxDiam));
      const targetTan = Math.min(1.20, Math.max(0.025, Math.min(maxTanForSharp, tanCorner * 1.28)));
      const needsRebake = !zoomValid
        || zoomSize < zoomSideFor(wantZoomSize)
        || zoomPatternKey !== m0Key
        || zoomOmitKey !== (marksInTex ? omitKeyOf(o) : '')
        || zoomMarksOn !== marksInTex
        || (marksInTex && (zoomMarksBucket !== zMarkBucket || zoomMarksMost !== patchMarksMost))
        || zoomTanHalf < tanCorner * 1.02
        || zoomTanHalf > targetTan * 1.35
        || edgeReach > 0.96 * zoomTanHalf;
      if (needsRebake) renderZoomPatch(cubeEntry, wantZoomSize, patchBasis(viewT, Fnow), Fnow, targetTan, m0Key, marksInTex, zMarkBucket, o, canonScene, refBase * zMarkBucket, patchMarksMost);
      zoomActiveNow = zoomValid && !!zoomTex;
    }

    const effectiveFaceSize = zoomActiveNow
      ? Math.max(faceSize, Math.round(zoomSize / Math.max(1e-4, zoomTanHalf)))
      : faceSize;
    lastFaceSize = effectiveFaceSize;
    const effPpt = +(pxDiam / Math.max(1, effectiveFaceSize)).toFixed(3);

    const dark = !!o.dark;
    const hiTintLin = rgbToLin(parseHexRgb(globeLightInk(dark)));
    const rimColLin = rgbToLin(parseHexRgb(rimInk(dark)));
    const rMax = GLOBE_MAP_RMAX;
    const maxTmpSide = mapSideMost(lowTier, isPhone);
    const mapWindow = (turn) => {
      const r = Math.max(1, Rpx);
      return globeMapWindow({ qx0: Math.max(-1, -cx / r), qx1: Math.min(1, (W - cx) / r), qy0: Math.max(-1, -cyUp / r), qy1: Math.min(1, (H - cyUp) / r), turn, across: Math.max(effectiveFaceSize, pxDiam), most: maxTmpSide });
    };

    // Pre-warm motion PSOs & full-capacity FBOs once on first static sphere load to eliminate
    // 50+ ms first-drag and mid-zoom buffer/pipeline stalls on Metal.
    fluidMarksNow = false;
    warmMotion(maxTmpSide, wantZoomSize, cubeTex);
    fluidMarksNow = fluidMarks;
    const effectiveMarksInTex = marksInTex && (!wantZoomPatch || zoomActiveNow);

    setQuadState();

    // 3D Globe (chartId === 0): SO(3) shutter or 4x RGSSAA at rest.
    if (chartId === GLOBE_ID) {
      const plan = globePlan;
      // (and as far as its rim has gone in a zoom since the shutter opened: at the far end of the exposure it was so much larger or smaller, and lay aside of here)
      const was = Math.exp(-grown * (1 + softNow)), rimTo = Math.max(Rpx, Rpx * was + Math.hypot(...about) * Math.abs(1 - was));
      // Circumscribed regular 12-gon radius: R / cos(pi/12) + 3 px AA margin
      const meshR = (rimTo + 3.0) * 1.036;
      const useMesh = meshR < 0.88 * Math.hypot(W, H) ? 1 : 0;

      const softZoom = zoomed ? softNow : 0, taps = directSphereTaps(globeTravelPx * (1 + softZoom), dpr, !!zoomed);
      if (plan.passes === 2 && !taps) {
        const T = effTentT;
        // (a window of the map about what the view shows, so that a deep zoom has the map's whole sharpness where the
        // screen is instead of spending it all round; as wide as the whole exposure reaches, its soft end too)
        const { x: boxX, y: boxY, half: boxHalf, side, reach } = mapWindow(omega.radPerSec * reachT);
        ensureTmpFbo(side);

        // The exposure's way: n1 * n2 moments at equal distances over exactly its length looking back, the step and
        // its soft end (sphereShutterMoments), pass 2's weighed by the exposure's shape. (Both passes over the whole
        // of T, the first centred on this pose, made a tent over [-0.5T, 1.5T] with its two ends in clusters: half a
        // step of it ahead of the picture, and bands at speed. A soft end is all behind the picture, and its
        // moments stand as close at its ends as in its middle.)
        const { tau0_1, dt1, tau0_2, dt2, w2 } = sphereShutterMoments(T, plan.n1, plan.n2, plan.soft);
        const Rstart1 = turn(0, omega, tau0_1), Rstep1 = turn(1, omega, dt1);
        const startCan1 = mulSO3(viewT, Rstart1);
        const stepCan1 = mulSO3(mulSO3(viewT, Rstep1), viewS);
        toColMajor3(startCan1, startMat);
        toColMajor3(stepCan1, stepMat);

        submitPass1(cubeTex, startMat, stepMat, plan.n1, rMax, boxX, boxY, boxHalf, reach);

        const Rstart2 = turn(2, omega, tau0_2), Rstep2 = turn(3, omega, dt2);
        toColMajor3(Rstart2, pass2StartMat);
        toColMajor3(Rstep2, pass2StepMat);

        submitPass2(cubeTex, wPx, hPx, useMesh, meshR, viewTMat, pass2StartMat, pass2StepMat, plan.n2, cx, cyUp, Rpx, W, H, dpr, dark, hiTintLin, rimColLin, 0.5 / rMax, boxX, boxY, 0.5 / boxHalf, w2);
        gl.bindVertexArray(null);

        const tmpFaceEq = Math.round(side / Math.max(1e-4, boxHalf));
        const blurEffFace = Math.min(effectiveFaceSize, tmpFaceEq);
        lastFaceSize = blurEffFace;
        return {
          blurActive: true,
          blurPasses: 2,
          blurTaps: plan.n2,
          effectiveTaps: plan.effective,
          blurSteps: plan.steps,
          blurJitter: false,
          marksInTex: effectiveMarksInTex,
          faceSize,
          effectiveFaceSize: blurEffFace,
          ppt: +(pxDiam / Math.max(1, blurEffFace)).toFixed(3),
        };
      }

      // (a still globe has the texture of its next turn ready, at the size this view asks for: after a zoom, or a
      // change of the picture's size, the first frame of the turn would make it)
      if (!hasMotion) {
        if (warmed) ensureTmpFbo(mapWindow(FAST_TURN).side);
        warmOnScreen(cubeTex, W, H, wPx, hPx, cx, cyUp, Rpx, dpr);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, wPx, hPx);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(restP.prog);
      bindZoomUniforms(restP.u);
      gl.uniform1i(restP.u.uMeshMode, useMesh);
      gl.uniform1f(restP.u.uMeshR, meshR);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubeTex);
      gl.uniform1i(restP.u.uCube, 0);
      gl.uniform1i(restP.u.uTaps, taps);
      gl.uniform1f(restP.u.uGrown, grown);
      gl.uniform2f(restP.u.uAbout, about[0], about[1]);
      gl.uniform1f(restP.u.uSoft, softZoom);
      gl.uniform1f(restP.u.uEach, 1 / shutterWeight(Math.max(1, taps), softZoom));
      if (taps) {
        const { first, stride } = directSphereRotations(viewS, viewT, omega || STILL, effTentT * (1 + softZoom), taps, turn);
        for (let i = 0; i < 4; i++) toColMajor3(first[i], firstViews[i]);
        gl.uniformMatrix3fv(restP.u.uFirstCan, false, firstMats);
        gl.uniformMatrix3fv(restP.u.uStrideCan, false, toColMajor3(stride, stepMat));
      } else gl.uniformMatrix3fv(restP.u.uViewT, false, viewTMat);
      gl.uniform2f(restP.u.uCenter, cx, cyUp);
      gl.uniform1f(restP.u.uRpx, Rpx);
      gl.uniform2f(restP.u.uCssSize, W, H);
      gl.uniform2f(restP.u.uDstInv, 1 / wPx, 1 / hPx);
      gl.uniform1f(restP.u.uDpr, dpr);
      gl.uniform1f(restP.u.uDark, dark ? 1 : 0);
      gl.uniform3f(restP.u.uHiTintLin, hiTintLin[0], hiTintLin[1], hiTintLin[2]);
      gl.uniform3f(restP.u.uRimColLin, rimColLin[0], rimColLin[1], rimColLin[2]);
      gl.drawArrays(gl.TRIANGLES, 0, useMesh ? 30 : 3);
      unbindZoomTex();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
      gl.bindVertexArray(null);

      return {
        blurActive: taps > 0,
        blurPasses: taps ? 1 : 0,
        blurTaps: taps,
        blurSteps: taps ? 1 + softZoom : 0,
        effectiveTaps: Math.floor(taps / (1 + softZoom)) || 4,
        blurJitter: false,
        marksInTex: effectiveMarksInTex,
        faceSize,
        effectiveFaceSize,
        ppt: effPpt,
      };
    }

    // Stereographic (chartId === 1), Peirce Quincuncial (chartId === 2), Projective disc (chartId === 3), & Equal-area disc (chartId === 4),
    // and Lee's triangle and Mercator's strip, whose programs are their own
    const by = programsOf(chartId);
    if (!by.ask()) return null;
    const lut = chartId === PEIRCE_ID || chartId === LEE_ID ? by.lut : null;

    setQuadState();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, wPx, hPx);
    if (chartId === PROJDISC_ID || chartId === LAMBERT_ID || fluidMarks) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    const { taps, effective } = wantChartBlur ? chooseChartBlurTaps(chartTravel, { soft: softNow }) : { taps: 0, effective: 4 };
    if (wantChartBlur) {
      blurTurn = (blurTurn + 1) % 64;
      const ox = omega ? omega.wx * effTentT : 0;
      const oy = omega ? omega.wy * effTentT : 0;
      const oz = omega ? omega.wz * effTentT : 0;
      const px = peirceVel ? peirceVel[0] * effTentT : 0;
      const py = peirceVel ? peirceVel[1] * effTentT : 0;
      drawChartQuad(by.blur, cubeTex, lut ? lut.tex : null, lut ? lut.useLut() : 0, chartId, viewTMat, cx, cyUp, G.S, G.ox, G.oy, W, H, wPx, hPx, dpr, taps, [ox, oy, oz], [px, py], blurTurn, rimColLin, softNow, grown, about);
    } else {
      drawChartQuad(by.rest, cubeTex, lut ? lut.tex : null, lut ? lut.useLut() : 0, chartId, viewTMat, cx, cyUp, G.S, G.ox, G.oy, W, H, wPx, hPx, dpr, 0, null, null, 0, rimColLin);
    }
    gl.bindVertexArray(null);
    return {
      blurActive: wantChartBlur,
      blurPasses: wantChartBlur ? 1 : 0,
      blurTaps: taps,
      effectiveTaps: effective,
      blurSteps: wantChartBlur ? 1 + softNow : 0,
      blurJitter: wantChartBlur,
      marksInTex: effectiveMarksInTex,
      faceSize,
      effectiveFaceSize,
      ppt: effPpt,
    };
  }

  function warmMarks({
    o, canonScene, viewS = null, W, H, fitW = 0, dpr, Rpx, RpxBase = 0,
    sphereChart = 'globe', peircePan = null, zoom = 1,
    isPhone = false,
  } = {}) {
    if (!o || !canonScene || o.marks === false) return false;
    // Also build the zoom VBO off-frame at rest so zooming past 1.05 * faceSize never triangulates mid-gesture.
    const G = sphereChartGeom(sphereChart, W, H, peircePan, zoom, fitW || W), refBase = RpxBase > 0 ? RpxBase : G.RpxBase;
    const { faceSize, rBucket, key: m0Key, maxCache } = resolveCubeTarget(o, canonScene, refBase, Rpx, dpr, isPhone);
    // (asked before the ball has its first picture, which waits for its programs: the faces without marks are painted now and not in that
    // picture, and those with marks are laid on them, as they are after it)
    if (!o.fluidMarks && !cubeCache.has(m0Key)) {
      const { tex, entry } = acquireCubeTex(m0Key, faceSize, maxCache);
      Object.assign(entry, bakeCubemap(tex, o, canonScene, faceSize, rBucket, false, false), { meshArgs: { o, canonScene, rRef: rBucket } });
    }
    ensureEntryZoomMesh(cubeCache.get(m0Key));
    // A deep zoom has its marks from triangles of their own, cut for the zoom: up to 14 ms of work, and it stood in
    // the first frame of the turn.
    if (patchMarksR > 0) {
      ensureMarksZoomVbo(o, canonScene, patchMarksR, patchMarksBucket, patchMarksMost);
      return true;
    }
    const sized = inkOn(G, viewS || [1, 0, 0, 0, 1, 0, 0, 0, 1], faceSize);
    const { tex, entry, hit } = acquireCubeTex(buildBakeKey(o, canonScene, faceSize, rBucket, true, sized), faceSize, maxCache, sized);
    if (!hit && !o.fluidMarks) Object.assign(entry, bakeCubemap(tex, o, canonScene, faceSize, rBucket, true, false, sized));
    // (over a fluid the picture goes on while the view rests: one face now, and the others by and by)
    if (!hit && o.fluidMarks) { entry.left = [0, 1, 2, 3, 4, 5]; entry.paint = facesOf(o, canonScene, faceSize, rBucket, true, sized); }
    if (entry.left) paintLeft(entry, 1);
    return entry.left ? 'more' : true;
  }
  /** `count` of the faces that a set still lacks. (One that was whole before is shown while it is painted over, and has its smaller pictures made with each.) */
  function paintLeft(entry, count) {
    entry.paint.faces(entry.tex, entry.left.splice(0, count), entry.whole || !entry.left.length);
    if (!entry.left.length) { entry.left = null; entry.paint = null; }
  }

  let sides = null;                                      // (how large a turn's map is here and a deep zoom's patch, as the pane said at its last rest)
  function warmPipelines({ lowTier = false, isPhone = false, onBall = false } = {}) {
    sides = [mapSideMost(lowTier, isPhone), zoomSideWanted(lowTier, isPhone)];
    if (!shadersReady || disposed || !restP) return false;
    if (onBall) {
      // (on another surface the programs are linked and no more: these draws are a ball's as it moves, and fell under an Unfold there, Mon 28 Dec 2026. They come while that page rests: warmStep)
      warmMotion(...sides);
      // (and the flat charts': until they are there the canvas's painter draws the sheet, with other widths,
      // and the first press on Mercator's strip showed one picture and then the other)
      flat.ask(); sheets.ask();
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return true;
  }

  /**
   * The first draws of a ball as it moves, one to a call, while the page rests on another surface: a press may bring a ball, and a finger take it at once. True while there may be more, or the programs are on their way.
   * (With none of them made ahead, 532 was pressed out of 3333's Quotient four seconds into a visit, and the first move of a hand there stood for 282 ms, where it had for 111: on the tests' card, Mon 28 Dec 2026.)
   */
  function warmStep() {
    if (!sides || disposed || (warmed && zoomWarmed)) return false;
    if (!shadersReady) return !!compileJob;
    if (cardIsBusy()) return true;
    const more = warmMotionPipelines(...sides);
    turnsOf(gl).sent();
    return more;
  }

  function invalidate() {
    for (const entry of cubeCache.values()) {
      deleteEntryZoomVbo(entry);
      if (entry && entry.tex) gl.deleteTexture(entry.tex);
    }
    cubeCache.clear();
    lastBareKey = '';
    zoomValid = false;
    zoomPatternKey = '';
    zoomOmitKey = '';
  }

  function dispose() {
    disposed = true;
    shadersReady = false;
    if (compileJob) { compileJob.cancel(); compileJob = null; }
    invalidate();
    if (marksZoomVbo && typeof gl.deleteBuffer === 'function') { gl.deleteBuffer(marksZoomVbo); marksZoomVbo = null; }
    if (warmZoomVbo && typeof gl.deleteBuffer === 'function') { gl.deleteBuffer(warmZoomVbo); warmZoomVbo = null; }
    if (zoomVao && typeof gl.deleteVertexArray === 'function') { gl.deleteVertexArray(zoomVao); zoomVao = null; }
    deleteZoomTargets();
    if (dummyZoomTex && typeof gl.deleteTexture === 'function') gl.deleteTexture(dummyZoomTex);
    if (dummyCubeTex && typeof gl.deleteTexture === 'function') { gl.deleteTexture(dummyCubeTex); dummyCubeTex = null; }
    if (tmpFbo) gl.deleteFramebuffer(tmpFbo);
    if (tmpTex) gl.deleteTexture(tmpTex);
    deletePrograms(gl, [restP, pass1P, pass2P, zoomPatchP]);
    for (const it of [flat, sheets]) { it.forget(); deletePrograms(gl, [it.rest, it.blur]); it.lut?.dispose(); }
  }

  return {
    render,
    warmMarks,
    warmPipelines, warmStep,
    /**
     * The programs of the flat charts, asked for before the first picture that needs them: of all of them, for each is one press away,
     * whichever is up. (Until Fri 25 Dec 2026 of the one that was up, and the globe has none. The marks have them made too; with those off
     * the first picture of a chart was the canvas's painter's, with bands twice as wide on 33, and jumped to this one's a moment later)
     */
    prepareChart: () => { flat.ask(); sheets.ask(); },
    invalidate,
    dispose,
    get faceSize() { return lastFaceSize; },
  };
}
