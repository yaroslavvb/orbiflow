// fluid-ppt.js — how far the fluid's texels are stretched on the screen, in pixels per texel (PPT): sampled over the visible
// part of the picture in every chart, with the zoom window that lies over it.

import { chartGeom, unproject as unprojectHyp, scaleMax, bandPoint } from './chart.js';
import { straightRim } from './chart-kinds.js';
import { ballInPane, sphereChartGeom, sphereScaleAt, sheetOf, unprojectSphere } from './sphere-chart.js';
import {
  euclidChartGeom, euclidSubtype, unprojectEuclid, euclidScaleAt,
} from './euclid-chart.js';
import { I3, apply3 } from './gl-math.js';
import { edgeTexel } from './fluid-shaders-common.js';
import { visibleDisc, HYP_CHILD_FEATHER, screenToWorld, SPHERE_WIN_OPAQUE } from './fluid-child-plan.js';
import { toWin, shrinkAt } from './fluid-hyp-window.js';
import { alongRing, besideWaist } from './ring-chart.js';
import { ownScale } from './fluid-ring-round.js';
import { DISC_ID, UHP_ID, KLEIN_ID, BAND_ID, RADIAL_ID, PROJ_ID, RIEMANN_ID, RING_ID, GLOBE_ID, STEREO_ID, PEIRCE_ID, PROJDISC_ID, LAMBERT_ID } from './chart-ids.js';

function computePercentile95(values) {
  if (!Array.isArray(values) || values.length === 0) return 0;
  const sorted = values.filter(Number.isFinite).slice().sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  const pos = 0.95 * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  const frac = pos - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

// Keep the projected spacing in observer coordinates. A sharp edge
// outside a blurry zone cannot conceal the coarsest sample inside it.
// Zero means the visible chart supplied no samples to that region.
export function regionPpt(samples, W, H) {
  const r = { top: 0, bottom: 0, left: 0, right: 0, center: 0 };
  const x0 = W * .25, x1 = W * .75, y0 = H * .25, y1 = H * .75;
  for (const { sx, sy, ppt } of samples) {
    if (sx < 0 || sy < 0 || sx > W || sy > H || !(ppt > 0 && Number.isFinite(ppt))) continue;
    if (sy < y0) r.top = Math.max(r.top, ppt);
    if (sy > y1) r.bottom = Math.max(r.bottom, ppt);
    if (sx < x0) r.left = Math.max(r.left, ppt);
    if (sx > x1) r.right = Math.max(r.right, ppt);
    if (sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1) r.center = Math.max(r.center, ppt);
  }
  return r;
}

function blendWithChildPpt(parentPpt, childPpt, blendWeight) {
  if (!(childPpt > 0) || !(blendWeight > 0.05)) return parentPpt;
  const target = Math.min(parentPpt, childPpt);
  const w = Math.max(0, Math.min(1, blendWeight));
  return parentPpt + (target - parentPpt) * w;
}

// Same descent test as worstWallGLSL. Hitting the step limit alone
// doesn't establish a miss. Another wall must still be nearer.
function nearerWall(qx, qy, qz, walls, wallCount) {
  let best = -1;
  let bestZn = qz * (1 - 1e-5);
  for (let wi = 0; wi < wallCount; wi++) {
    const w = walls[wi].w;
    const zn = qz * w[2] - qx * w[0] - qy * w[1];
    if (zn < bestZn) {
      bestZn = zn;
      best = wi;
    }
  }
  return best;
}

function foldHyperboloidQ(qPic, M, walls, maxFoldSteps, wallCount = walls?.length ?? 0, inradiusCosh = 0) {
  let qx = M[0] * qPic[0] + M[1] * qPic[1] + M[2] * qPic[2];
  let qy = M[3] * qPic[0] + M[4] * qPic[1] + M[5] * qPic[2];
  let qz = Math.sqrt(1 + qx * qx + qy * qy);
  for (let step = 0; step < maxFoldSteps && wallCount > 0 && qz > inradiusCosh; step++) {
    const best = nearerWall(qx, qy, qz, walls, wallCount);
    if (best < 0) break;
    const g = walls[best].gInv;
    const nx = g[0] * qx + g[1] * qy + g[2] * qz;
    const ny = g[3] * qx + g[4] * qy + g[5] * qz;
    qx = nx;
    qy = ny;
    qz = Math.sqrt(1 + nx * nx + ny * ny);
  }
  return [qx, qy, qz];
}

// Look along both sides of the actual upper half-plane viewport. Use
// the base pass's period and wall limit, including the shutter's direct
// fold. Leave the adaptive resolution grid and its decisions alone.
const edgeRows = [0.05, 0.5, 0.85, 0.95, 0.99];
export function sampleUhpFold(G, M, walls, wallCount, inradiusCosh, maxSteps, periodPx) {
  if (G?.chartId !== UHP_ID || !(G.W >= 4 && G.H >= 4 && G.S > 0) || !M ||
      !Number.isInteger(wallCount) || !(wallCount > 0 && wallCount <= walls?.length) ||
      !(inradiusCosh >= 1 && Number.isFinite(inradiusCosh)) || !Number.isInteger(maxSteps) ||
      maxSteps < 1 || !Number.isFinite(periodPx) || periodPx < 0) return null;
  const limit = Math.min(48, maxSteps);
  const sample = { n: 2 * edgeRows.length, left: 0, right: 0, unknown: 0, limit, periodPx, views: 1 };
  for (const side of ['left', 'right']) for (const inset of [0.5, G.W / 8]) {
    let x = side === 'left' ? inset : G.W - inset;
    if (periodPx) x -= periodPx * Math.round((x - G.cx) / periodPx);
    for (const y of edgeRows) {
      const point = unprojectHyp(G, x, G.H * y);
      if (!point) { sample.unknown++; continue; }
      const [qx, qy, qz] = foldHyperboloidQ(point.p, M, walls, limit, wallCount, inradiusCosh);
      if (!Number.isFinite(qz)) sample.unknown++;
      else if (qz > inradiusCosh && nearerWall(qx, qy, qz, walls, wallCount) >= 0) sample[side]++;
    }
  }
  return sample;
}

const onWin = [0, 0];
// A sample of the parent's stretch with the fine window laid over it, where the point `qPic` of the picture lies in the window.
function blendWithHypChild(parentPpt, hypChild, qPic, screenPxPerHyp, flow) {
  const qChild = hypChild.invC ? apply3(hypChild.invC, qPic) : qPic;
  const mode = hypChild.mode || 0;
  const cx = hypChild.center ? hypChild.center[0] : 0;
  const cy = hypChild.center ? hypChild.center[1] : 0;
  const hx = hypChild.half ? hypChild.half[0] : hypChild.halfR;
  const hy = hypChild.half ? hypChild.half[1] : hypChild.halfR;
  const dw = hypChild.dyeW > 0 ? hypChild.dyeW : hypChild.dyeRes;
  const dh = hypChild.dyeH > 0 ? hypChild.dyeH : hypChild.dyeRes;
  const feather = hypChild.feather > 0 ? hypChild.feather : HYP_CHILD_FEATHER;
  const [ux0, uy] = toWin(mode, qChild[0], qChild[1], Math.hypot(1, qChild[0], qChild[1]), onWin), round = hypChild.round || 0;
  const ux = round > 0 ? ux0 - round * Math.round((ux0 - cx) / round) : ux0;       // (round a tube's ring the window's picture comes again)
  const lamChild = 1 / Math.max(0.04, shrinkAt(mode, ux, uy));
  const nx = Math.abs(ux - cx) / (2 * hx);
  const ny = Math.abs(uy - cy) / (2 * hy);
  const uvRad = Math.max(nx, ny);
  if (uvRad < 0.5) {
    const texHypChild = Math.max((2 * hx) / dw, (2 * hy) / dh) * lamChild;
    const childPpt = texHypChild * screenPxPerHyp;
    // applyHypChild uses the same quintic edge as the sphere. A coarse
    // window can displace finer parent samples where the view shrinks.
    const weight = sphereDyeCoverage(uvRad, hypChild.blendWeight ?? 1, feather);
    if (flow) flow.ppt += (childPpt * flow.child - flow.ppt) * weight;
    return parentPpt + (childPpt - parentPpt) * weight;
  }
  return parentPpt;
}

// How many px a unit of length takes at a pixel of a deep zoom (hyp-deep-zoom.js), where the horizon passes `h0Px` from the
// middle of the picture.
function deepPxPerHyp({ mode, scalePx, nx, ny, h0Px, kap: bend }, dx, dy) {
  if (mode === 2) return Math.max(1, scalePx);
  const tx = dx * ny - dy * nx;
  const eps = h0Px - (dx * nx + dy * ny);
  const kap = Math.max(0, bend);
  if (mode === 4) return Math.max(0.12, kap > 1e-12 ? Math.sin(Math.max(0, Math.min(Math.PI, eps * kap))) / kap : eps);
  const numer = Math.max(0.12, eps - 0.5 * kap * (tx * tx + eps * eps));
  return mode === 3 && kap > 0 ? Math.sqrt((2 * numer) / kap) : numer;
}

// The point of the hyperboloid that a pixel of the picture shows, and how many px a unit of length takes there: one record,
// written again at each pixel. Null where the pixel is off the picture. own: on a tube's ring, how long a repeat is in the piece for one of the ring (fluid-ring-round.js, ownScale).
const hypPlace = { q: null, pxPerHyp: 0 };
function placeOnHyp(G, sx, sy, own) {
  const at = hypPlace;
  if (G.deep || G.chartId === RADIAL_ID) {
    const hit = unprojectHyp(G, sx, sy);
    if (!hit) return null;
    at.q = own === 1 ? hit.p : besideWaist(own * alongRing(hit.p), hit.p[1]);
    // (a radial view, radial-chart.js: the larger of its two scales, along the radius or across it, as Klein's below)
    at.pxPerHyp = G.deep ? deepPxPerHyp(G.deep, sx - 0.5 * G.W, sy - 0.5 * G.H) : scaleMax(G, hit.p);
    return at;
  }
  if (G.chartId === UHP_ID) {
    if (sy < 2 || sy >= G.y0 - 2) return null;
    const u = (sx - G.cx) / G.S;
    const v = Math.max(0.02, (G.y0 - sy) / G.S);
    const r2 = u * u + v * v;
    const rx = u / v;
    const ry = (r2 - 1) / (2 * v);
    const pz = (r2 + 1) / (2 * v);
    at.q = [G.cosA * rx + G.sinA * ry, -G.sinA * rx + G.cosA * ry, pz];
    at.pxPerHyp = G.S * v;
    return at;
  }
  if (G.chartId === BAND_ID) {
    const x = G.upright ? (G.cy - sy) / G.S : (sx - G.cx) / G.S;
    const y = G.upright ? (G.cx - sx) / G.S : (G.cy - sy) / G.S;
    if (!(Math.abs(y) < 1.5)) return null;
    at.q = bandPoint(x, y);
    at.pxPerHyp = G.S * Math.cos(y);
    return at;
  }
  const x = (sx - G.cx) / G.Rpx;
  const y = -(sy - G.cy) / G.Rpx;
  const r2 = x * x + y * y;
  if (r2 >= 0.9995) return null;
  if (G.chartId === KLEIN_ID) {
    const pz = 1 / Math.sqrt(1 - r2);
    at.q = [x * pz, y * pz, pz];
    // Radial: d_px / (Rpx * (1 - r^2)), Tangential: d_px / (Rpx * sqrt(1 - r^2)); tangential yields larger px/hyp (worstPpt).
    at.pxPerHyp = G.Rpx * Math.sqrt(1 - r2);
  } else {
    const k = 1 / (1 - r2);
    at.q = [2 * x * k, 2 * y * k, (1 + r2) * k];
    at.pxPerHyp = 0.5 * G.Rpx * (1 - r2);
  }
  return at;
}

function sampleHyperbolicPptAt(sx, sy, G, M, walls, maxFoldSteps, texDisc, hypChild, flow, own) {
  const at = placeOnHyp(G, sx, sy, own);
  if (!at) return null;
  const { q, pxPerHyp } = at;

  // The place in the disc of the piece, whose texels are the finer the nearer it is to the rim.
  let zx = 0, zy = 0;
  if (M || (walls && walls.length)) {
    const qDom = foldHyperboloidQ(q, M || I3, walls, maxFoldSteps);
    const inv = 1 / (1 + Math.max(1, qDom[2]));
    zx = qDom[0] * inv;
    zy = qDom[1] * inv;
  } else if (G.chartId === DISC_ID) {
    zx = (sx - G.cx) / G.Rpx;
    zy = -(sy - G.cy) / G.Rpx;
  }
  const texHypParent = (2 * texDisc) / Math.max(0.05, 1 - (zx * zx + zy * zy));
  const parentPpt = texHypParent * pxPerHyp;
  if (flow) flow.ppt = parentPpt * flow.parent;

  return hypChild && hypChild.active && (hypChild.halfR > 0 || (hypChild.half && hypChild.half[0] > 0 && hypChild.half[1] > 0)) && hypChild.dyeRes > 0
    ? blendWithHypChild(parentPpt, hypChild, q, pxPerHyp, flow) : parentPpt;
}

// Largest screen step made by a texel on one face. The face spans [-1,1].
// Normalizing its direction contributes |p[i]|. The chart stretches the
// radial and tangential directions equally except on the globe and Lambert.
export function cubeStepCss(g, inverse, p, world, faceRes, scale) {
  const ax = Math.abs(world[0]), ay = Math.abs(world[1]), az = Math.abs(world[2]);
  const i = ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2;
  const a = world[i], z = p[2];
  const step = 2 * Math.abs(a) * scale / faceRes;
  if (g.chartId !== GLOBE_ID && g.chartId !== LAMBERT_ID) return step;
  // The two eigenvalues of the projected face's squared Jacobian
  // follow from its trace and determinant. Work in units of chart scale.
  const h = inverse[3 * i + 2] - z * a;
  let trace = a * a + z * z + h * h, det = a * a * z * z;
  if (g.chartId === LAMBERT_ID) {
    const k2 = (1 + z) / 2;
    if (k2 >= 1 - 1e-12) return step;
    const radial2 = h * h / (1 - z * z);
    trace = k2 * (1 - radial2) + (a * a + radial2) / k2;
    det = a * a;
  }
  return step * Math.sqrt((trace + Math.sqrt(Math.max(0, trace * trace - 4 * det))) / 2);
}

// Same edge fade as the sphere zoom compositor. A coarse child can cover
// a finer cube. Taking the minimum of the two hides that case.
export function sphereDyeCoverage(uvRadius, blend, feather = 0.085) {
  const t = Math.max(0, Math.min(1, (0.5 - uvRadius - 0.004) / Math.max(1e-4, feather)));
  return t * t * t * (t * (6 * t - 15) + 10) * Math.max(0, Math.min(1, blend));
}

// (the picture the samples are laid over, as its caller says it or as it opens: written again at each call)
const gridOut = { W: 600, H: 600, zoom: 1, dpr: 1, dyeRes: 512, gridN: 5 };
function gridOf(opts, side = 5) {
  const o = gridOut;
  o.W = Number.isFinite(opts.W) && opts.W > 0 ? opts.W : 600;
  o.H = Number.isFinite(opts.H) && opts.H > 0 ? opts.H : 600;
  o.zoom = Number.isFinite(opts.zoom) && opts.zoom > 0 ? opts.zoom : 1;
  o.dpr = Number.isFinite(opts.dpr) && opts.dpr > 0 ? opts.dpr : 1;
  o.dyeRes = Math.max(64, Number.isFinite(opts.dyeRes) && opts.dyeRes > 0 ? opts.dyeRes : 512);
  o.gridN = Math.max(3, Math.min(9, Math.round(opts.gridSize || side)));
  return o;
}

// The sphere's: over what the pane shows of the globe's face or of the picture's plane, by its chart; `at`: where a map with a middle of its own has it, CSS px (disc.js), else in the middle of the pane. (Lee's triangle and Mercator's strip are read at
// nine places by nine: by a knot of Lee's the ball is spread without bound, and where one of five by five places fell by one
// the page called the whole picture blurry for it. sphere-sheet.js, `readAt`. A place by a knot counts as ten times the
// sheet's even scale at the most, which is where Peirce's formula is cut off; and the strip is read no farther than `readTo`:
// with its poles in it, a phone's picture at rest was 28 to 49 px a texel, and every minute on it a blurry one)
function spherePptGrid(chart, opts) {
  const { W, H, zoom, dpr, dyeRes, gridN } = gridOf(opts, (sheetOf(chart) || {}).readAt);
  const samples = [];
  const Gs = sphereChartGeom(chart, W, H, opts.peircePan || null, zoom, opts.fitW || W);
  if (opts.at) [Gs.cx, Gs.cy] = opts.at;
  const texRad = 2.0 / dyeRes, seen = ballInPane(Gs, W, H);
  const sheet = sheetOf(Gs.chartId), most = sheet && sheet.readAt ? 10 * sheet.evenScale * Gs.S : Infinity;
  const mid = Gs.cy - Gs.S * Gs.oy, far = sheet && sheet.readTo ? sheet.readTo * Gs.S : Infinity, top = Math.max(0, mid - far), foot = Math.min(H, mid + far);
  const scChild = opts.sphereChild && opts.sphereChild.active && opts.sphereChild.halfR > 0 && opts.sphereChild.dyeRes > 0
    ? opts.sphereChild
    : null;
  const spacing = opts.dyeFaceRes > 0 ? [] : null;
  const inverse = scChild || spacing ? screenToWorld(opts.view) : null;
  const evalSpherePt = (pScr) => {
    const scale = Math.min(most, sphereScaleAt(Gs, pScr));
    const parentPpt = texRad * scale * dpr;
    if (!inverse) return parentPpt;
    const pWorld = apply3(inverse, pScr);
    if (spacing) spacing.push(cubeStepCss(Gs, inverse, pScr, pWorld, opts.dyeFaceRes, scale));
    if (!scChild?.B) return parentPpt;
    const B = scChild.B;
    // B^T * pWorld
    const qx = B[0] * pWorld[0] + B[3] * pWorld[1] + B[6] * pWorld[2];
    const qy = B[1] * pWorld[0] + B[4] * pWorld[1] + B[7] * pWorld[2];
    const qz = B[2] * pWorld[0] + B[5] * pWorld[1] + B[8] * pWorld[2];
    if (qz <= -0.5) return parentPpt;
    const inv = 1 / (1 + qz);
    const wx = qx * inv;
    const wy = qy * inv;
    const extent = Math.max(Math.abs(wx), Math.abs(wy));
    if (extent >= scChild.halfR) return parentPpt;
    // (`cell`: how long a cell of the film is that it shows, where time runs backwards. By that where it is the longer, or, `byEdges`, by the edges that the window draws of it)
    const texel = ((2 * scChild.halfR) / scChild.dyeRes) * (2 / (1 + wx * wx + wy * wy)), { cell = 0, byEdges = false } = scChild;
    const childStep = (cell > 0 && byEdges ? edgeTexel(cell, texel) : Math.max(texel, cell)) * scale * (Gs.chartId === LAMBERT_ID ? Math.sqrt(2 / (1 + pScr[2])) : 1);
    const weight = sphereDyeCoverage(extent / (2 * scChild.halfR), scChild.blendWeight ?? 1);
    if (spacing) spacing[spacing.length - 1] += (childStep - spacing[spacing.length - 1]) * weight;
    // (as on the hyperbolic plane, blendWithHypChild: what is laid there is what is seen, be it the coarser of the two inks. Until Thu 31 Dec 2026 the finer one was counted. On an iPad 432 had 5.0 px of the
    //  screen to a texel at 1.6 times, under a window that was coarser than the ball's own ink, and this said 2.1)
    return parentPpt + (childStep * dpr - parentPpt) * weight;
  };

  const centerPScr = sheet ? sheet.toBall(-Gs.ox, -Gs.oy) : (seen && unprojectSphere(Gs, seen.x, seen.y)?.p) || [0, 0, 1];
  const centerPpt = Math.max(texRad * 10 * dpr, evalSpherePt(centerPScr));
  const centerSpacing = spacing?.pop();
  for (let iy = 0; iy < gridN; iy++) {
    for (let ix = 0; ix < gridN; ix++) {
      let sx, sy, p;
      if (Gs.chartId === GLOBE_ID || Gs.chartId === PROJDISC_ID || Gs.chartId === LAMBERT_ID) {
        // (over the part of the disc that is seen: from about twice as near on nothing but its very middle was asked, and that may stand outside)
        if (!seen) continue;
        sx = seen.x + (-0.88 + (1.76 * ix) / (gridN - 1)) * seen.halfX; sy = seen.y - (-0.88 + (1.76 * iy) / (gridN - 1)) * seen.halfY;
        const ux = (sx - Gs.cx) / Gs.Rpx, uy = (Gs.cy - sy) / Gs.Rpx, r2 = ux * ux + uy * uy;
        if (r2 >= 0.92) continue;
        if (Gs.chartId === GLOBE_ID) {
          p = [ux, uy, Math.sqrt(1 - r2)];
        } else if (Gs.chartId === PROJDISC_ID) {
          const inv = 1 / (1 + r2);
          p = [2 * ux * inv, 2 * uy * inv, (1 - r2) * inv];
        } else {
          const s = 2 * Math.sqrt(Math.max(0, 1 - r2));
          p = [s * ux, s * uy, 1 - 2 * r2];
        }
      } else {
        sy = top + ((iy + 0.5) / gridN) * (foot - top); sx = ((ix + 0.5) / gridN) * W;
        if (Gs.chartId === STEREO_ID) {
          const u = (sx - Gs.cx) / Gs.S, v = -(sy - Gs.cy) / Gs.S, r2 = u * u + v * v, inv = 1 / (1 + r2);
          p = [2 * u * inv, 2 * v * inv, (1 - r2) * inv];
        } else {
          p = sheet.toBall((sx - Gs.cx) / Gs.S - Gs.ox, -(sy - Gs.cy) / Gs.S - Gs.oy);
        }
      }
      samples.push({ sx, sy, ppt: evalSpherePt(p) });
    }
  }
  const grid = { centerPpt, worstPpt: Math.max(centerPpt, computePercentile95(samples.map((s) => s.ppt))), samples };
  if (spacing) grid.dyeFootprintCssPx = Math.max(centerSpacing, computePercentile95(spacing));
  return grid;
}

// A flat surface's.
function flatPptGrid(domain, chart, opts) {
  const { W, H, zoom, dpr, dyeRes, gridN } = gridOf(opts);
  const samples = [];
  const subtype = opts.subtype || euclidSubtype(domain) || 'wallpaper';
  const eMax = domain && domain.e1 && domain.e2
    ? Math.max(Math.hypot(domain.e1[0], domain.e1[1]), Math.hypot(domain.e2[0], domain.e2[1]))
    : 2.0;
  const Ge = euclidChartGeom(chart, W, H, {
    subtype, zoom, scaleE: opts.scaleE, cellScale: opts.cellScale || 1, riemannView: opts.riemannView,
  });
  if (opts.cx !== undefined) Ge.cx = opts.cx;
  if (opts.cy !== undefined) Ge.cy = opts.cy;
  if (opts.Rpx !== undefined) Ge.Rpx = opts.Rpx;
  const texWorld = eMax / dyeRes;
  const ec = opts.euclidChild && opts.euclidChild.active && opts.euclidChild.span > 0 && opts.euclidChild.dyeRes > 0 ? opts.euclidChild : null;
  const Vi = Array.isArray(opts.Vi) && opts.Vi.length >= 6 ? opts.Vi : [1, 0, 0, 0, 1, 0];

  const evalEuclidSample = (unp, sc) => {
    const parentPpt = texWorld * sc * dpr;
    if (!ec || !unp || !unp.p) return parentPpt;
    const wx = unp.p[0], wy = unp.p[1];
    const xm0 = Vi[0] * wx + Vi[1] * wy + Vi[2], xm1 = Vi[3] * wx + Vi[4] * wy + Vi[5];
    // On the ring every angular copy samples the same complete ink
    // period. The solver can still be holding a flat strip while fading.
    const wrapped = Ge.chartId === RING_ID && eMax < 0.85 * ec.span;
    if ((wrapped || (xm0 >= ec.originX + 0.02 * ec.span && xm0 <= ec.originX + 0.98 * ec.span)) &&
        xm1 >= ec.originY + 0.02 * ec.span && xm1 <= ec.originY + 0.98 * ec.span) {
      return blendWithChildPpt(parentPpt, (ec.span / ec.dyeRes) * sc * dpr, ec.blendWeight ?? 1);
    }
    return parentPpt;
  };

  // The centre of the ring is a hole. Measure at its middle radius,
  // and omit points beyond the two rims when estimating screen pitch.
  // (of a ball that reaches past the picture, the middle of what is in it, as hypPptGrid has it: a zoom about a pointer leaves the
  // ball's own up to half a million px outside, and where infinity is in front the plane there is a thousand times as large)
  const crop = Ge.chartId === RIEMANN_ID || Ge.chartId === PROJ_ID ? visibleDisc(Ge, W, H) : null;
  const centerUnp = crop ? unprojectEuclid(Ge, (crop.left + crop.right) / 2, (crop.top + crop.bottom) / 2) : unprojectEuclid(Ge, Ge.cx, Ge.cy - (Ge.chartId === RING_ID ? Ge.ringMid : 0));
  const centerPpt = Ge.chartId === RING_ID
    ? evalEuclidSample(centerUnp, Ge.ringMid / Ge.ringKappa)
    : evalEuclidSample(centerUnp, centerUnp ? euclidScaleAt(Ge, centerUnp.p) : Ge.originScale);

  for (let iy = 0; iy < gridN; iy++) {
    const sy = ((iy + 0.5) / gridN) * H;
    for (let ix = 0; ix < gridN; ix++) {
      const sx = ((ix + 0.5) / gridN) * W;
      const unp = unprojectEuclid(Ge, sx, sy);
      if (Ge.chartId === RING_ID && unp && Math.abs(Vi[3] * unp.p[0] + Vi[4] * unp.p[1] + Vi[5]) > (domain.stripHalf || 1.5)) continue;
      const sc = unp ? euclidScaleAt(Ge, unp.p) : 0;
      if (sc > 0) samples.push({ sx, sy, ppt: evalEuclidSample(unp, sc) });
    }
  }
  return { centerPpt, worstPpt: Math.max(centerPpt, computePercentile95(samples.map((s) => s.ppt))), samples };
}

// A hyperbolic surface's: disc, uhp (including upper viewport y up to visible top), klein, band
function hypPptGrid(domain, chart, opts) {
  const { W, H, zoom, dpr, dyeRes, gridN } = gridOf(opts);
  const samples = [];
  const G = opts.G || chartGeom(chart, W, H, Number.isFinite(opts.uhpAngle) ? opts.uhpAngle : 0, zoom);
  const dh = domain && domain.domHalf ? domain.domHalf : [0.96, 0.96];
  const texDisc = (2 * Math.max(dh[0], dh[1])) / dyeRes;
  const M = opts.M || (opts.picToDom && opts.picToDom.M) || null;
  const walls = domain && Array.isArray(domain.walls) ? domain.walls : null;
  const maxFoldSteps = Number.isFinite(opts.maxFoldSteps) ? opts.maxFoldSteps : 24, own = ownScale(domain, G);
  const hypChild = opts.hypChild || null;
  const flow = opts.simRes > 0 && hypChild?.active && hypChild.simRes > 0
    ? {
        parent: dyeRes / opts.simRes,
        child: Math.max((hypChild.dyeW || hypChild.dyeRes) / (hypChild.simW || hypChild.simRes), (hypChild.dyeH || hypChild.dyeRes) / (hypChild.simH || hypChild.simRes)),
        ppt: 0,
        samples: [],
      }
    : null;
  const flatRim = G.chartId === UHP_ID || G.chartId === BAND_ID;
  const clipped = !flatRim && (G.cx - G.Rpx < 0 || G.cx + G.Rpx > W || G.cy - G.Rpx < 0 || G.cy + G.Rpx > H);
  // A deep zoom about a pointer can leave every sample of the full disc
  // outside the picture. Measure the visible crop in screen coordinates,
  // up to the shader's radial clamp. Never substitute the hidden origin.
  const crop = clipped ? visibleDisc(G, W, H) : null;
  if (clipped && !crop) return { centerPpt: 0, worstPpt: 0, samples };
  const { left, right, top, bottom } = crop || {};
  const centerX = clipped ? (left + right) / 2 : G.cx;
  const centerY = clipped ? (top + bottom) / 2 : G.chartId === UHP_ID ? G.y0 - G.S : G.cy;
  const rawCenter = sampleHyperbolicPptAt(centerX, centerY, G, M, walls, maxFoldSteps, texDisc, hypChild, flow, own);
  const centerPpt = (rawCenter ?? (clipped ? 0 : texDisc * 2 * G.originScale)) * dpr;
  const centerFlow = flow?.ppt;

  const yTop = 4, yBot = G.chartId === BAND_ID ? H - 4 : G.chartId === UHP_ID ? Math.max(8, Math.min(H - 4, G.y0 - 4)) : 0;
  for (let iy = 0; iy < gridN; iy++) {
    for (let ix = 0; ix < gridN; ix++) {
      let sx, sy;
      if (flatRim) {
        sy = yTop + ((yBot - yTop) * iy) / (gridN - 1);
        sx = 8 + ((W - 16) * ix) / (gridN - 1);
      } else if (clipped) {
        sx = left + (right - left) * (ix + 0.5) / gridN;
        sy = top + (bottom - top) * (iy + 0.5) / gridN;
      } else {
        const uy = -0.88 + (1.76 * iy) / (gridN - 1), ux = -0.88 + (1.76 * ix) / (gridN - 1);
        if (ux * ux + uy * uy >= 0.92) continue;
        sx = G.cx + ux * G.Rpx; sy = G.cy - uy * G.Rpx;
        if (sx < 0 || sx > W || sy < 0 || sy > H) continue;
      }
      const val = sampleHyperbolicPptAt(sx, sy, G, M, walls, maxFoldSteps, texDisc, hypChild, flow, own);
      if (val === null) continue;
      samples.push({ sx, sy, ppt: val * dpr });
      if (flow) flow.samples.push(flow.ppt);
    }
  }
  const grid = { centerPpt, worstPpt: Math.max(centerPpt, computePercentile95(samples.map((s) => s.ppt))), samples };
  if (flow) {
    grid.centerSimPpt = dpr * centerFlow;
    grid.simPpt = Math.max(grid.centerSimPpt, dpr * computePercentile95(flow.samples));
  }
  return grid;
}

/** How many px of the screen a texel of the piece's own ink takes at a place (sx, sy) of that picture: what hypPptGrid tells of its own places. 0: there is no picture. */
export function pieceInkAt(domain, { G, M = null, dpr = 1, dyeRes, maxFoldSteps = 24 }) {
  const half = domain?.domHalf || [0.96, 0.96], texel = (2 * Math.max(half[0], half[1])) / dyeRes, walls = Array.isArray(domain?.walls) ? domain.walls : null, own = ownScale(domain, G);
  return (sx, sy) => (sampleHyperbolicPptAt(sx, sy, G, M, walls, maxFoldSteps, texel, null, null, own) ?? 0) * dpr;
}

/**
 * How many px a texel of a piece's ink takes at the most in a picture W by H of the hyperbolic plane, `res` of them over a box `half` disc
 * units to either side of its middle: a texel of that middle, where the chart shows the plane largest, upwards or to the side. Out in the
 * piece a texel is larger yet, so where this says that the ink is soft it is (computeViewportPptGrid counts it there, once it is drawn).
 * It goes by the chart, the zoom and the piece, and by no place, so that a hand that drags the picture does not change it.
 */
export function inkPitchH(chart, W, H, zoom, half, res) {
  if (!(W > 2 && H > 2)) return 0;
  const G = chartGeom(chart, W, H, 0, zoom), reach = straightRim(G.chart) ? Infinity : G.Rpx;
  const across = 0.95 * Math.min(W / 2, reach), up = 0.95 * Math.min(H / 2, reach);
  let most = G.originScale;
  for (let i = 1; i <= 4; i++) for (const [x, y] of [[0, -up], [across, 0]]) {
    const at = unprojectHyp(G, W / 2 + (i / 4) * x, H / 2 + (i / 4) * y);
    if (at) most = Math.max(most, scaleMax(G, at.p));
  }
  return (4 * half * most) / res;
}

/**
 * How many times as fine the ink of the hyperbolic plane's window would stand on the screen as the piece's own under it: each at its worst (the 95th of a hundred places, as the picture's), or, where the window is no coarser there, in the
 * mean if that is more. `win`: where the window would lie (its chart `mode`, `invC`, `center`, `half`, `feather`) and its texels (dyeW, dyeH). Under 1 the window is the coarser of the two. `both`: that also where it is the coarser in the
 * mean, whatever it is at the worst, and there a texel that is less than a pixel counts for one: finer than that no screen shows.
 */
export function windowGain(domain, chart, opts, win, both = false) {
  const of = (hypChild) => { const { centerPpt, samples } = computeViewportPptGrid(domain, chart, { ...opts, hypChild }); return [centerPpt, ...samples.map((s) => s.ppt)]; };
  const own = of(null), with_ = of({ active: true, blendWeight: 1, halfR: Math.max(...win.half), dyeRes: Math.max(win.dyeW, win.dyeH), ...win });
  const under = own.flatMap((x, i) => (x !== with_[i] && x > 0 && with_[i] > 0 ? [i] : [])), worst = (list) => computePercentile95(under.map((i) => list[i]));
  if (!under.length) return 1;
  const shown = (x) => (both ? Math.max(1, x) : x), atWorst = worst(own) / worst(with_), inMean = Math.exp(under.reduce((s, i) => s + Math.log(shown(own[i]) / shown(with_[i])), 0) / under.length);
  const least = both ? Math.min(atWorst, inMean) : atWorst;
  return least < 1 ? least : Math.max(atWorst, inMean);
}

/** A texel of the ball's cube, `face` of them along a side of a face, is 2 |a| / face of a radian long (cubeStepCss), and a, the largest coordinate of its place, is this in the mean over all the ways that a ball can be turned. */
const EVEN_FACE = 0.825;
/** A texel of a ball's window is shorter toward its sides, and so much of that the mean of a picture has: all of it on the maps that keep angles, and less where a map presses the places together that lie far out. (With these the gain below is what is read place by place, over 80 ways to turn a ball in five panes, within 1.3 in 100) */
const FAR_OUT = Object.freeze({ [GLOBE_ID]: 0.4, [LAMBERT_ID]: 0.6 });
/**
 * How many times as fine the ink of a ball's window is as the ball's own under it, in the mean of the picture: under 1 it is the coarser of the two. (At its worst places it is the finer by a tenth more on the globe, and by a fifth to a third on the others.) `face`: how many texels a side a face of the ball's cube has, and `cell`, how long a
 * cell of the film is that it shows, radians, where time runs backwards (0: none); `halfR`, `dyeRes`: half a side of the window on the stereographic picture about its middle, and its texels; `shape`: the pane's width by its height.
 *
 * A texel of the window is 4 halfR / dyeRes of a radian in its middle, and 1 + w² times as short w out from there; and the picture reaches as far as the window is whole. So this goes by the map and by the window's side, and by no place of the ball: no window comes or goes as a hand turns the ball under it.
 */
export function ballWindowGain(chartId, { face, cell = 0 }, { halfR, dyeRes }, shape) {
  const far = SPHERE_WIN_OPAQUE * halfR, along = Math.min(shape, 1 / shape);
  return ((Math.max((2 * EVEN_FACE) / face, cell) * dyeRes) / (4 * halfR)) * (1 + ((FAR_OUT[chartId] ?? 1) * far * far * (1 + along * along)) / 3);
}

/**
 * Sample pixels-per-texel (PPT, in CSS px per fluid texel, or physical px if `opts.dpr` is provided)
 * across the visible viewport for any H (`disc`, `uhp`, `klein`), S (`globe`, `stereo`, `peirce`),
 * or E (`plane`, `frieze`, `proj`, `ring`, `riemann`) chart.
 *
 * Accepts optional active child patch descriptors (`opts.hypChild`, `opts.euclidChild`, `opts.sphereChild`)
 * so `worstPpt` reflects the composite. For H, supplying both `simRes` values
 * measures the velocity lattice used to advect dye in the same projection walk.
 * In one-scale mode that lattice resamples the parent flow.
 * Returns `{ centerPpt, worstPpt, samples }` where `worstPpt = max(centerPpt, p95(samples))`.
 * Supply the actual dyeFaceRes to also measure the displayed sphere dye in CSS
 * pixels. Keep it independent of the nominal grid used to allocate zoom windows.
 */
export function computeViewportPptGrid(domain, chart, opts = {}) {
  const kind = domain && domain.kind ? domain.kind : (opts.kind || 'H');
  if (kind === 'S') return spherePptGrid(chart, opts);
  if (kind === 'E') return flatPptGrid(domain, chart, opts);
  return hypPptGrid(domain, chart, opts);
}
