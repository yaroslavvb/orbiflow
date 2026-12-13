// fluid-quality.js — Single source of truth for adaptive simulation/dye grid resolution,
// viewport pixels-per-texel (PPT) sampling across all H/S/E charts, child-zoom framing,
// and brush normalization.

import { chartGeom, unproject as unprojectHyp } from './chart.js';
import { sphereChartGeom, sphereScaleAt, peirceToS2, peirceConformalScale } from './sphere-chart.js';
import {
  euclidChartGeom,
  euclidSubtype,
  unprojectEuclid,
  euclidScaleAt,
} from './euclid-chart.js';
import { mul as hypMul, rot as hypRot, ty as hypTy, inv as hypInv, toDisc as hypToDisc } from './hyp.js';

/** Half-width threshold in Poincare disc units above which a hyperbolic domain counts as wide. */
export const WIDE_PIECE = 0.85;

/** PPT threshold above which nested fine-scale zoom child solvers activate. */
export const CHILD_PPT_THRESHOLD = 1.45;

/** PPT threshold above which spherical tangent-plane zoom child solver activates. */
export const SPHERE_CHILD_PPT_THRESHOLD = 1.60;

const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/**
 * How large a moving picture is drawn before the shutter goes over it, as a part of the still one's size: `least`
 * where the frame's smear hides what is left out, and all of it where the picture hardly moves. `smear` is how far
 * the picture goes while the frame is exposed, in device px.
 *
 * The half-plane on a tablet was drawn at 0.68 as soon as it moved at all, and whole again in the first frame after
 * the shutter had closed: as a drag came to rest the picture was 14 % sharper from one frame to the next, under his
 * eye ("I don't want to have these sharp transitions between qualities while I'm looking at the picture", 7 Dec 2026,
 * 14:31). By the smear it is whole before the shutter closes. Every device goes by this rule: a phone (0.67) and the
 * laptop (0.78) went by the speed of the hand, and were still small in their last moving frame.
 */
export function movingScale(smear, least) {
  const t = Math.max(0, Math.min(1, (smear - 2) / 8));
  return 1 - (1 - least) * t * t * (3 - 2 * t);
}

function isEuclid3ViewChart(chart) {
  return chart === 'proj' || chart === 'ring' || chart === 'logpolar' || chart === 'riemann';
}

/**
 * Compute adaptive velocity/pressure simulation grid resolution for a domain & chart.
 */
export function wantAdaptiveSimRes(domain, chart = 'disc', opts = {}) {
  const baseSimRes = Number.isFinite(opts.baseSimRes) && opts.baseSimRes > 0
    ? opts.baseSimRes
    : (opts.isPhone ? 128 : 160);
  if (!domain || domain.kind === 'S') return baseSimRes;
  if (opts.displayFilter === 'bilinear' || opts.stepRate === 2) {
    return baseSimRes;
  }
  const isPhone = !!opts.isPhone;
  // Rosette cell is 6.40 units wide (~3.2x wider than a wallpaper cell): boost velocity grid so
  // rosette turbulence fidelity matches wallpapers on both flagship phones and desktop/tablets.
  if (domain.kind === 'E' && domain.rosette) {
    return isPhone ? 160 : 256;
  }
  if (domain.kind === 'E' && isEuclid3ViewChart(chart)) {
    if (chart === 'riemann') return isPhone ? 160 : 256;
    return isPhone ? 160 : 224;
  }
  const dh = domain.domHalf;
  const fallbackHx = Number.isFinite(opts.domHx) ? opts.domHx : 0.96;
  const fallbackHy = Number.isFinite(opts.domHy) ? opts.domHy : 0.96;
  const maxH = dh ? Math.max(dh[0], dh[1]) : Math.max(fallbackHx, fallbackHy);
  if (domain.kind === 'H' && ((chart === 'klein' && maxH >= 0.36) || maxH >= 0.88)) {
    return isPhone ? 160 : 224;
  }
  return baseSimRes;
}

/**
 * Compute adaptive dye texture resolution for a domain, chart, and zoom level.
 */
export function wantAdaptiveDyeRes(domain, chart = 'disc', zoom = 1, opts = {}) {
  const dyeResFlat = Number.isFinite(opts.dyeResFlat) && opts.dyeResFlat > 0
    ? opts.dyeResFlat
    : (opts.isPhone ? 256 : 512);
  if (!domain || domain.kind === 'S') return dyeResFlat;
  if (opts.displayFilter === 'bilinear' || opts.stepRate === 2) {
    return dyeResFlat;
  }
  const isPhone = !!opts.isPhone;
  // Rosettes live on one 6.40-unit square (~3.2x wider than 2222): upgrade dye grid so 3., 5., *3.
  // match wallpaper crispness on both Pixel 10 phones (768) and desktop/tablets (1024).
  if (domain.kind === 'E' && domain.rosette) {
    return isPhone ? 768 : 1024;
  }
  if (domain.kind === 'E' && isEuclid3ViewChart(chart) && !(chart === 'ring' && domain.frieze && !isPhone)) {
    return isPhone ? 512 : 1024;
  }
  const dh = domain.domHalf;
  const fallbackHx = Number.isFinite(opts.domHx) ? opts.domHx : 0.96;
  const fallbackHy = Number.isFinite(opts.domHy) ? opts.domHy : 0.96;
  const maxH = dh ? Math.max(dh[0], dh[1]) : Math.max(fallbackHx, fallbackHy);
  if (isPhone) {
    if (opts.dyeOnly) return 512;
    if (domain.kind === 'H' && chart === 'klein' && maxH >= 0.36) return 512;
    return (domain.kind === 'E' && !domain.frieze) ? 384 : dyeResFlat;
  }
  const curDyeRes = Number.isFinite(opts.currentDyeRes) && opts.currentDyeRes > 0 ? opts.currentDyeRes : dyeResFlat;
  const wantZoomHi = curDyeRes >= 1024 ? (zoom >= 1.55) : (zoom >= 1.75);
  const wantWideChartHi = domain.kind === 'H'
    && ((chart === 'klein' && maxH >= 0.36) || ((chart === 'uhp' || chart === 'disc') && maxH >= WIDE_PIECE));
  return (wantZoomHi || wantWideChartHi) ? 1024 : dyeResFlat;
}

function applyMat3(M, p) {
  const x = M[0] * p[0] + M[1] * p[1] + M[2] * p[2];
  const y = M[3] * p[0] + M[4] * p[1] + M[5] * p[2];
  const z = M[6] * p[0] + M[7] * p[1] + M[8] * p[2];
  return [x, y, z];
}

function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function norm3(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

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

function blendWithChildPpt(parentPpt, childPpt, blendWeight) {
  if (!(childPpt > 0) || !(blendWeight > 0.05)) return parentPpt;
  const target = Math.min(parentPpt, childPpt);
  const w = Math.max(0, Math.min(1, blendWeight));
  return parentPpt + (target - parentPpt) * w;
}

/**
 * Compute optimal child frame (C, Cinv in SO+(2,1)) and Poincaré-disc half-extent `wantHalfR`
 * for any hyperbolic chart (`disc`, `uhp`, `klein`) so UHP biases onto the upper visible region
 * and Disc/Klein tightly frame the visible viewport without overshooting.
 */
export function computeHypChildPlan(chart, { W = 800, H = 600, uhpAngle = 0, zoom = 1, G = null } = {}) {
  const g = G || chartGeom(chart, W, H, uhpAngle, zoom);
  if (g.chartId === 1) {
    const vBot = Math.max(0.04, (g.y0 - H) / Math.max(10, g.S));
    const vTop = Math.max(vBot + 0.25, (g.y0 - 4) / Math.max(10, g.S));
    // Bias center high toward upper visible UHP region so top-25% stays crystal sharp across full width
    const vCenter = Math.max(1.0, Math.sqrt(vBot * vTop), 0.72 * vTop);
    const C = hypMul(hypRot(-g.uhpAngle), hypTy(Math.log(vCenter)));
    const Cinv = hypInv(C);
    const probes = [
      [0.5 * W, 6],
      [0.02 * W, 6],
      [0.98 * W, 6],
      [0.02 * W, 0.35 * H],
      [0.98 * W, 0.35 * H],
      [0.5 * W, Math.min(H - 6, g.y0 - 6)],
    ];
    let maxCoord = 0.22;
    for (let i = 0; i < probes.length; i++) {
      const unp = unprojectHyp(g, probes[i][0], probes[i][1]);
      if (!unp) continue;
      // Only let lower probes expand box down to the mid-upper region at 1x
      const vPt = (g.y0 - probes[i][1]) / Math.max(10, g.S);
      if (vPt < 0.48 * vCenter && vBot < 0.25) continue;
      const qL = applyMat3(Cinv, unp.p);
      qL[2] = Math.hypot(1, qL[0], qL[1]);
      const zL = hypToDisc(qL);
      const m = Math.max(Math.abs(zL[0]), Math.abs(zL[1]));
      if (m > maxCoord) maxCoord = m;
    }
    const wantHalfR = Math.max(0.015, Math.min(0.92, maxCoord * 1.03));
    return { C, Cinv, wantHalfR, vCenter, discPxScale: 2 * g.S * vCenter };
  }

  if (g.chartId === 2 || g.chartId === 0) {
    const kMax = Math.max(Math.min(g.chartId === 2 ? 0.96 : 0.92, (0.52 * W) / Math.max(10, g.Rpx)), Math.min(g.chartId === 2 ? 0.96 : 0.92, (0.52 * H) / Math.max(10, g.Rpx)));
    const want = g.chartId === 2 ? kMax / (1 + Math.sqrt(Math.max(1e-4, 1 - kMax * kMax))) : kMax;
    return { C: I3.slice(), Cinv: I3.slice(), wantHalfR: Math.max(0.015, Math.min(0.92, want)), vCenter: 1, discPxScale: (g.chartId === 2 ? 2 : 1) * g.Rpx };
  }
}

/**
 * Compute optimal stereographic tangent-plane half-extent `wantHalfR` and look basis `B = [e1, e2, L]`
 * for zoomed spherical charts (`globe`, `stereo`, `peirce`).
 */
export function computeSphereChildPlan(chart, { W = 800, H = 600, zoom = 1, peircePan = null, view = null, Gs = null } = {}) {
  const g = Gs || sphereChartGeom(chart, W, H, peircePan, zoom);
  const V = Array.isArray(view) && view.length === 9 ? view : I3;
  let Lscr, e1Scr, e2Scr;
  if (g.chartId === 2) {
    Lscr = peirceToS2(-g.ox, -g.oy);
    const eps = 1e-3;
    const px = peirceToS2(-g.ox + eps, -g.oy);
    const py = peirceToS2(-g.ox, -g.oy + eps);
    const d1 = [px[0] - Lscr[0], px[1] - Lscr[1], px[2] - Lscr[2]];
    const d1p = [d1[0] - dot3(d1, Lscr) * Lscr[0], d1[1] - dot3(d1, Lscr) * Lscr[1], d1[2] - dot3(d1, Lscr) * Lscr[2]];
    e1Scr = norm3(d1p);
    e2Scr = norm3([
      Lscr[1] * e1Scr[2] - Lscr[2] * e1Scr[1],
      Lscr[2] * e1Scr[0] - Lscr[0] * e1Scr[2],
      Lscr[0] * e1Scr[1] - Lscr[1] * e1Scr[0],
    ]);
  } else {
    Lscr = [0, 0, 1];
    e1Scr = [1, 0, 0];
    e2Scr = [0, 1, 0];
  }
  const e1 = norm3(applyMat3(V, e1Scr));
  const e2 = norm3(applyMat3(V, e2Scr));
  const L = norm3(applyMat3(V, Lscr));
  // Columns of B are [e1, e2, L]
  const B = [
    e1[0], e2[0], L[0],
    e1[1], e2[1], L[1],
    e1[2], e2[2], L[2],
  ];

  let wantHalfR = 0.35;
  if (g.chartId === 0) {
    const ux = Math.min(0.95, (0.52 * W) / Math.max(10, g.Rpx));
    const uy = Math.min(0.95, (0.52 * H) / Math.max(10, g.Rpx));
    const uMax = Math.max(ux, uy);
    wantHalfR = uMax / (1 + Math.sqrt(Math.max(1e-4, 1 - uMax * uMax)));
  } else if (g.chartId === 1) {
    wantHalfR = (0.52 * Math.max(W, H)) / Math.max(10, g.S);
  } else if (g.chartId === 3) {
    wantHalfR = Math.min(0.95, (0.52 * Math.max(W, H)) / Math.max(10, g.Rpx));
  } else if (g.chartId === 4) {
    const uMax = Math.min(0.95, (0.52 * Math.max(W, H)) / Math.max(10, g.Rpx));
    wantHalfR = uMax / Math.sqrt(Math.max(1e-4, 1 - uMax * uMax));
  } else {
    // Use Peirce's pole/bulk conformal scale (1/sqrt(2)) for child-window framing so the child grid
    // covers the full viewport everywhere and never jumps octaves when panning past the 4 branch corners.
    const sc = g.S * Math.SQRT1_2;
    wantHalfR = (0.52 * Math.max(W, H)) / Math.max(10, 2 * sc);
  }
  wantHalfR = Math.max(0.015, Math.min(0.92, wantHalfR));
  const originScale = g.chartId === 0
    ? g.Rpx
    : (g.chartId === 1
      ? g.S * 0.5
      : ((g.chartId === 3 || g.chartId === 4) ? 0.5 * g.Rpx : g.S * peirceConformalScale(Lscr)));
  return { B, lookDir: L, e1, e2, wantHalfR, originScale, Gs: g };
}

function foldHyperboloidQ(qPic, M, walls, maxFoldSteps) {
  let qx = M[0] * qPic[0] + M[1] * qPic[1] + M[2] * qPic[2];
  let qy = M[3] * qPic[0] + M[4] * qPic[1] + M[5] * qPic[2];
  let qz = Math.sqrt(1 + qx * qx + qy * qy);
  const wallCount = walls ? walls.length : 0;
  for (let step = 0; step < maxFoldSteps && wallCount > 0; step++) {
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

function sampleHyperbolicPptAt(sx, sy, G, M, walls, maxFoldSteps, texDisc, hypChild = null) {
  let qPic = null;
  let screenPxPerHyp = 0;
  if (G.chartId === 1) {
    if (sy < 2 || sy >= G.y0 - 2) return null;
    const u = (sx - G.cx) / G.S;
    const v = Math.max(0.02, (G.y0 - sy) / G.S);
    const r2 = u * u + v * v;
    const rx = u / v;
    const ry = (r2 - 1) / (2 * v);
    const pz = (r2 + 1) / (2 * v);
    qPic = [G.cosA * rx + G.sinA * ry, -G.sinA * rx + G.cosA * ry, pz];
    screenPxPerHyp = G.S * v;
  } else if (G.chartId === 2) {
    const kx = (sx - G.cx) / G.Rpx;
    const ky = -(sy - G.cy) / G.Rpx;
    const r2 = kx * kx + ky * ky;
    if (r2 >= 0.94) return null;
    const pz = 1 / Math.sqrt(1 - r2);
    qPic = [kx * pz, ky * pz, pz];
    // Radial: d_px / (Rpx * (1 - r^2)), Tangential: d_px / (Rpx * sqrt(1 - r^2)); tangential yields larger px/hyp (worstPpt).
    screenPxPerHyp = G.Rpx * Math.sqrt(1 - r2);
  } else {
    const zx = (sx - G.cx) / G.Rpx;
    const zy = -(sy - G.cy) / G.Rpx;
    const r2 = zx * zx + zy * zy;
    if (r2 >= 0.94) return null;
    const k = 1 / (1 - r2);
    qPic = [2 * zx * k, 2 * zy * k, (1 + r2) * k];
    screenPxPerHyp = 0.5 * G.Rpx * (1 - r2);
  }

  let oneMinusZDom2 = 1;
  if (M || (walls && walls.length)) {
    const mat = M || I3;
    const qDom = foldHyperboloidQ(qPic, mat, walls, maxFoldSteps);
    const inv = 1 / (1 + Math.max(1, qDom[2]));
    const zx = qDom[0] * inv;
    const zy = qDom[1] * inv;
    oneMinusZDom2 = Math.max(0.05, 1 - (zx * zx + zy * zy));
  } else if (G.chartId === 0) {
    const zx = (sx - G.cx) / G.Rpx;
    const zy = -(sy - G.cy) / G.Rpx;
    oneMinusZDom2 = Math.max(0.05, 1 - (zx * zx + zy * zy));
  }
  const texHypParent = (2 * texDisc) / oneMinusZDom2;
  const parentPpt = texHypParent * screenPxPerHyp;

  if (hypChild && hypChild.active && hypChild.halfR > 0 && hypChild.dyeRes > 0) {
    const qChild = hypChild.invC ? applyMat3(hypChild.invC, qPic) : qPic;
    const qz = Math.hypot(1, qChild[0], qChild[1]);
    const inv = 1 / (1 + Math.max(1, qz));
    const zcx = qChild[0] * inv;
    const zcy = qChild[1] * inv;
    if (Math.abs(zcx) <= hypChild.halfR * 0.96 && Math.abs(zcy) <= hypChild.halfR * 0.96) {
      const lamChild = 2 / Math.max(0.08, 1 - (zcx * zcx + zcy * zcy));
      const texHypChild = ((2 * hypChild.halfR) / hypChild.dyeRes) * lamChild;
      const childPpt = texHypChild * screenPxPerHyp;
      return blendWithChildPpt(parentPpt, childPpt, hypChild.blendWeight ?? 1);
    }
  }
  return parentPpt;
}

/**
 * Sample pixels-per-texel (PPT, in CSS px per fluid texel, or physical px if `opts.dpr` is provided)
 * across the visible viewport for any H (`disc`, `uhp`, `klein`), S (`globe`, `stereo`, `peirce`),
 * or E (`plane`, `frieze`, `proj`, `ring`, `logpolar`, `riemann`) chart.
 *
 * Accepts optional active child patch descriptors (`opts.hypChild`, `opts.euclidChild`, `opts.sphereChild`)
 * so `worstPpt` reflects effective composite sharpness (`min(parentPpt, childPpt)` inside active child patch).
 * Returns `{ centerPpt, worstPpt, samples }` where `worstPpt = max(centerPpt, p95(samples))`.
 */
export function computeViewportPptGrid(domain, chart, opts = {}) {
  const W = Number.isFinite(opts.W) && opts.W > 0 ? opts.W : 600;
  const H = Number.isFinite(opts.H) && opts.H > 0 ? opts.H : 600;
  const zoom = Number.isFinite(opts.zoom) && opts.zoom > 0 ? opts.zoom : 1;
  const dpr = Number.isFinite(opts.dpr) && opts.dpr > 0 ? opts.dpr : 1;
  const dyeRes = Math.max(64, Number.isFinite(opts.dyeRes) && opts.dyeRes > 0 ? opts.dyeRes : 512);
  const gridN = Math.max(3, Math.min(9, Math.round(opts.gridSize || 5)));
  const kind = domain && domain.kind ? domain.kind : (opts.kind || 'H');
  const samples = [];

  if (kind === 'S') {
    const Gs = sphereChartGeom(chart, W, H, opts.peircePan || null, zoom);
    const texRad = 2.0 / dyeRes;
    const scChild = opts.sphereChild && opts.sphereChild.active && opts.sphereChild.halfR > 0 && opts.sphereChild.dyeRes > 0
      ? opts.sphereChild
      : null;
    const V = Array.isArray(opts.view) && opts.view.length === 9 ? opts.view : I3;
    const evalSpherePt = (pScr) => {
      const parentPpt = texRad * sphereScaleAt(Gs, pScr) * dpr;
      if (!scChild || !scChild.B) return parentPpt;
      const pWorld = applyMat3(V, pScr);
      const B = scChild.B;
      // B^T * pWorld
      const qx = B[0] * pWorld[0] + B[3] * pWorld[1] + B[6] * pWorld[2];
      const qy = B[1] * pWorld[0] + B[4] * pWorld[1] + B[7] * pWorld[2];
      const qz = B[2] * pWorld[0] + B[5] * pWorld[1] + B[8] * pWorld[2];
      if (qz <= -0.5) return parentPpt;
      const inv = 1 / (1 + qz);
      const wx = qx * inv;
      const wy = qy * inv;
      if (Math.abs(wx) <= scChild.halfR * 0.96 && Math.abs(wy) <= scChild.halfR * 0.96) {
        const lamS = 2 / (1 + wx * wx + wy * wy);
        const texRadChild = ((2 * scChild.halfR) / scChild.dyeRes) * lamS;
        const childPpt = texRadChild * sphereScaleAt(Gs, pScr) * dpr;
        return blendWithChildPpt(parentPpt, childPpt, scChild.blendWeight ?? 1);
      }
      return parentPpt;
    };

    const centerPScr = Gs.chartId === 2 ? peirceToS2(-Gs.ox, -Gs.oy) : [0, 0, 1];
    const centerPpt = Math.max(texRad * 10 * dpr, evalSpherePt(centerPScr));
    for (let iy = 0; iy < gridN; iy++) {
      for (let ix = 0; ix < gridN; ix++) {
        let sx, sy, p;
        if (Gs.chartId === 0 || Gs.chartId === 3 || Gs.chartId === 4) {
          const uy = -0.88 + (1.76 * iy) / (gridN - 1), ux = -0.88 + (1.76 * ix) / (gridN - 1);
          const r2 = ux * ux + uy * uy;
          if (r2 >= 0.92) continue;
          sx = Gs.cx + ux * Gs.Rpx; sy = Gs.cy - uy * Gs.Rpx;
          if (sx < 0 || sx > W || sy < 0 || sy > H) continue;
          if (Gs.chartId === 0) {
            p = [ux, uy, Math.sqrt(1 - r2)];
          } else if (Gs.chartId === 3) {
            const inv = 1 / (1 + r2);
            p = [2 * ux * inv, 2 * uy * inv, (1 - r2) * inv];
          } else {
            const s = 2 * Math.sqrt(Math.max(0, 1 - r2));
            p = [s * ux, s * uy, 1 - 2 * r2];
          }
        } else {
          sy = ((iy + 0.5) / gridN) * H; sx = ((ix + 0.5) / gridN) * W;
          if (Gs.chartId === 1) {
            const u = (sx - Gs.cx) / Gs.S, v = -(sy - Gs.cy) / Gs.S, r2 = u * u + v * v, inv = 1 / (1 + r2);
            p = [2 * u * inv, 2 * v * inv, (1 - r2) * inv];
          } else {
            p = peirceToS2((sx - Gs.cx) / Gs.S - Gs.ox, -(sy - Gs.cy) / Gs.S - Gs.oy);
          }
        }
        samples.push({ sx, sy, ppt: evalSpherePt(p) });
      }
    }
    return { centerPpt, worstPpt: Math.max(centerPpt, computePercentile95(samples.map((s) => s.ppt))), samples };
  }

  if (kind === 'E') {
    const subtype = opts.subtype || euclidSubtype(domain) || 'wallpaper';
    const eMax = domain && domain.e1 && domain.e2
      ? Math.max(Math.hypot(domain.e1[0], domain.e1[1]), Math.hypot(domain.e2[0], domain.e2[1]))
      : 2.0;
    const Ge = euclidChartGeom(chart, W, H, {
      subtype, zoom, scaleE: opts.scaleE, cellScale: opts.cellScale || 1, riemannView: opts.riemannView, lpPanY: opts.lpPanY || 0,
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
      if (xm0 >= ec.originX + 0.02 * ec.span && xm0 <= ec.originX + 0.98 * ec.span && xm1 >= ec.originY + 0.02 * ec.span && xm1 <= ec.originY + 0.98 * ec.span) {
        return blendWithChildPpt(parentPpt, (ec.span / ec.dyeRes) * sc * dpr, ec.blendWeight ?? 1);
      }
      return parentPpt;
    };

    const centerUnp = unprojectEuclid(Ge, Ge.cx, Ge.cy);
    const centerPpt = Ge.chartId === 3
      ? evalEuclidSample(centerUnp, Ge.ringMid / Ge.ringKappa)
      : Ge.chartId === 4
        ? evalEuclidSample(centerUnp, Ge.lpScale / Math.exp(Math.max(-10, Math.min(6, Ge.lpLogCenter))))
        : evalEuclidSample(centerUnp, centerUnp ? euclidScaleAt(Ge, centerUnp.p) : Ge.originScale);

    for (let iy = 0; iy < gridN; iy++) {
      const sy = ((iy + 0.5) / gridN) * H;
      for (let ix = 0; ix < gridN; ix++) {
        const sx = ((ix + 0.5) / gridN) * W;
        const unp = unprojectEuclid(Ge, sx, sy);
        const sc = unp ? euclidScaleAt(Ge, unp.p) : 0;
        if (sc > 0) samples.push({ sx, sy, ppt: evalEuclidSample(unp, sc) });
      }
    }
    return { centerPpt, worstPpt: Math.max(centerPpt, computePercentile95(samples.map((s) => s.ppt))), samples };
  }

  // Hyperbolic ('H'): disc, uhp (including upper viewport y up to visible top), klein
  const G = chartGeom(chart, W, H, Number.isFinite(opts.uhpAngle) ? opts.uhpAngle : 0, zoom);
  const dh = domain && domain.domHalf ? domain.domHalf : [0.96, 0.96];
  const texDisc = (2 * Math.max(dh[0], dh[1])) / dyeRes;
  const M = opts.M || (opts.picToDom && opts.picToDom.M) || null;
  const walls = domain && Array.isArray(domain.walls) ? domain.walls : null;
  const maxFoldSteps = Number.isFinite(opts.maxFoldSteps) ? opts.maxFoldSteps : 24;
  const hypChild = opts.hypChild || null;

  const rawCenter = sampleHyperbolicPptAt(G.cx, G.chartId === 1 ? (G.y0 - G.S) : G.cy, G, M, walls, maxFoldSteps, texDisc, hypChild);
  const centerPpt = (rawCenter !== null ? rawCenter : (texDisc * 2 * G.originScale)) * dpr;

  const yTop = 4, yBot = G.chartId === 1 ? Math.max(8, Math.min(H - 4, G.y0 - 4)) : 0;
  for (let iy = 0; iy < gridN; iy++) {
    for (let ix = 0; ix < gridN; ix++) {
      let sx, sy;
      if (G.chartId === 1) {
        sy = yTop + ((yBot - yTop) * iy) / (gridN - 1);
        sx = 8 + ((W - 16) * ix) / (gridN - 1);
      } else {
        const uy = -0.88 + (1.76 * iy) / (gridN - 1), ux = -0.88 + (1.76 * ix) / (gridN - 1);
        if (ux * ux + uy * uy >= 0.92) continue;
        sx = G.cx + ux * G.Rpx; sy = G.cy - uy * G.Rpx;
        if (sx < 0 || sx > W || sy < 0 || sy > H) continue;
      }
      const val = sampleHyperbolicPptAt(sx, sy, G, M, walls, maxFoldSteps, texDisc, hypChild);
      if (val !== null) samples.push({ sx, sy, ppt: val * dpr });
    }
  }
  return { centerPpt, worstPpt: Math.max(centerPpt, computePercentile95(samples.map((s) => s.ppt))), samples };
}

/**
 * Compute zoom- and chart-normalized brush radius, velocity gain, and dye alpha gain
 * so interactive Fluid/Jets strokes retain consistent screen-space thickness and perceptual
 * pixel intensity across zoom levels (1x..32x) and projections.
 */
export function computeBrushNormalization(zoom, domain, chart, opts = {}) {
  const z = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const baseRadius = Number.isFinite(opts.baseRadius) && opts.baseRadius > 0
    ? opts.baseRadius
    : (domain && Number.isFinite(domain.splatRadius) && domain.splatRadius > 0 ? domain.splatRadius : 0.12);
  const kind = domain && domain.kind ? domain.kind : 'H';
  const chartBoost = kind === 'H' ? (chart === 'klein' ? 0.85 : chart === 'uhp' ? 0.92 : 1) : (kind === 'S' && chart === 'peirce' ? 0.9 : 1);
  const scaleFactor = Math.max(0.03, Math.min(2.5, (1 / Math.pow(z, 0.7)) * chartBoost));
  const splatRadius = Math.max(0.006, Math.min(0.45, baseRadius * scaleFactor));
  return {
    zoom: z,
    chart: chart || (kind === 'E' ? 'plane' : kind === 'S' ? 'globe' : 'disc'),
    scaleFactor,
    splatRadius,
    dyeRadius: Math.max(0.005, splatRadius * 0.82),
    velGain: Math.min(2.4, Math.max(1.0, Math.pow(z, 0.35))),
    alphaGain: Math.min(1.48, Math.max(1.0, 1.0 + 0.24 * Math.log2(Math.max(1, z)))),
  };
}

// One-scale mode: child zoom windows sample the parent's flow (zero sub-scale eddies) while owning fine dye.
export const MULTISCALE_DEFAULT = false;

export const ONE_SCALE = Object.freeze({ anchorRate: 0.3, parentCrisp: 0, velBox: 1 });

const clamp = (x, lo, hi) => (x < lo ? lo : (x > hi ? hi : x));

/**
 * Normalize effective velocity damping, curl confinement, explicit viscous smoothing,
 * and child synthetic cascade amplitude from a normalized viscosity parameter [0..1]
 * and active simulation grid resolution.
 *
 * At viscosity = 0.5 (default, Dec 5 look), velFade and curl match baseVelFade and
 * baseCurl without amplifying curl linearly with SIM_RES. Jets (curl <= 12) keeps
 * cascadeScale = 0 across all viscosity values so parent and child share one model.
 */
export function resolveViscosityTuning({
  velFade = 0.985,
  curl = 28,
  viscosity = 0.5,
  simRes = 160,
} = {}) {
  const baseVelFade = Number.isFinite(velFade) ? clamp(velFade, 0.9, 1) : 0.985;
  const baseCurl = Number.isFinite(curl) ? Math.max(0, curl) : 28;
  const v = Number.isFinite(viscosity) ? clamp(viscosity, 0, 1) : 0.5;
  const res = Number.isFinite(simRes) && simRes > 0 ? Math.max(96, simRes) : 160;

  const fadeScale = v <= 0.5 ? (0.55 + 0.90 * v) : (1.0 + 3.0 * (v - 0.5));
  const effVelFade = clamp(1 - (1 - baseVelFade) * fadeScale, 0.90, 0.9985);
  const curlMult = v <= 0.5 ? (2.2 - 2.4 * v) : (1.0 - 1.5 * (v - 0.5));
  const effCurl = Math.max(0, baseCurl * curlMult);

  const smoothBase = v <= 0.5 ? (0.006 * (v / 0.5)) : (0.006 + 0.134 * ((v - 0.5) / 0.5));
  const velSmooth = clamp(smoothBase * (res / 160), 0, 0.24);
  const cascadeScale = (baseCurl <= 12 || effCurl <= 12)
    ? 0
    : clamp(((effCurl - 12) / 16) * 0.28, 0, 0.45);

  return {
    viscosity: v,
    velFade: effVelFade,
    curl: effCurl,
    velSmooth,
    cascadeScale,
  };
}
