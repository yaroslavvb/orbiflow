#!/usr/bin/env node
// perceptual-audit.mjs — Comprehensive perceptual quality audit for Orbiflow.
//
// Modes:
//   --analytic              Pure-JS 9x9 Jacobian sweep across ALL FAMOUS+CHIPS orbifolds x active charts x {1x,4x} x {desktop,phone}
//   --live                  Playwright Chrome Metal WebGL2 regression battery against built docs/index.html or --url
//   --telemetry             Fetch & summarize live telemetry episodes from fn-telemetry.mathornament.workers.dev
//   --url <url>             Target URL for --live (default: static server on docs/ or --html path)
//   --html <path>           Built HTML file to serve for --live (default: docs/index.html)
//   --json <path>           Write full JSON report
//   --screenshots <dir>     Directory to save --live evidence PNGs
//   --api <url>             Telemetry API base URL (default: https://fn-telemetry.mathornament.workers.dev)
//   --limit <n>             Episode limit for --telemetry (default: 200)
//   --headed                Run Playwright with headed Chrome

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { decodePng } from './lib/png.mjs';
import { serveFolder } from './lib/serve.mjs';

import { FAMOUS } from '../src/famous-data.js';
import { CHIPS, ascii } from './jets-list.mjs';
import { makeModel, parseSignature, sigText } from '../src/model.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { buildFluidDomain, picToDomMatrix, foldPoint, brushTargetPx, viewSplatRadius } from '../src/fluid-domain.js';
import { CHARTS, bandPoint, chartGeom, defaultUhpAngle } from '../src/chart.js';
import * as SphereChart from '../src/sphere-chart.js';
const { sphereChartGeom, peirceToS2, sheetOf, unprojectSphere } = SphereChart;
import { EUCLID_CHARTS, euclidChartsFor, euclidChartGeom, euclidSubtype, defaultRiemannView, unprojectEuclid } from '../src/euclid-chart.js';
import { snapZoomWindow } from '../src/fluid-zoom-gl.js';
import { snapHypSpan } from '../src/fluid-hyp-zoom-gl.js';
import { snapSphereSpan } from '../src/fluid-sphere-zoom-gl.js';
import {
  wantAdaptiveDyeRes,
  CHILD_PPT_THRESHOLD,
  SPHERE_CHILD_PPT_THRESHOLD,
  computeHypChildPlan,
  computeSphereChildPlan,
  computeViewportPptGrid,
} from '../src/fluid-quality.js';
import { fromDisc, toDisc, apply, mul } from '../src/hyp.js';
import { SPHERE_DYE_RES_DESKTOP, SPHERE_DYE_RES_PHONE } from '../src/fluid-sphere-gl.js';
import { BAND_ID } from '../src/chart-ids.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..');
const DEFAULT_DOCS_DIR = path.join(REPO_ROOT, 'docs');
const DEFAULT_API = 'https://fn-telemetry.mathornament.workers.dev';

export const AUDIT_THRESHOLDS = Object.freeze({
  SHARP_MAX: 1.45,
  SOFT_MAX: 1.95,
});

export const AUDIT_VIEWPORTS = Object.freeze([
  { name: 'desktop', W: 1280, H: 800, dpr: 2, isPhone: false },
  { name: 'phone', W: 390, H: 844, dpr: 3, isPhone: true },
]);

export const AUDIT_ZOOMS = Object.freeze([1, 4]);

export const ALL_AUDIT_CHARTS = Object.freeze([
  ...CHARTS,
  'globe', 'stereo', 'peirce', 'lee', 'mercator', 'projdisc', 'lambert',
  ...EUCLID_CHARTS,
]);

function sphereSubtypeCompat(model) {
  if (typeof SphereChart.sphereSubtype === 'function') return SphereChart.sphereSubtype(model);
  if (!model || model.kind !== 'S') return null;
  if (Array.isArray(model.st?.group)) {
    return model.st.group.some((g) => g?.M && g.M[0] < -0.9999 && g.M[4] < -0.9999 && g.M[8] < -0.9999) ? 'centro' : 'noncentro';
  }
  const spec = model.st?.spec || model.spec;
  const isCentro = !!(spec && (
    spec.family === 'x' || spec.family === '3*2' || spec.family === '*432' || spec.family === '*532'
    || ((spec.family === 'nx' || spec.family === '2*n') && (spec.n & 1) === 1)
    || ((spec.family === 'n*' || spec.family === '*22n') && (spec.n & 1) === 0)
  ));
  return isCentro ? 'centro' : 'noncentro';
}

function sphereChartsForCompat(subtype) {
  if (typeof SphereChart.sphereChartsFor === 'function') return SphereChart.sphereChartsFor(subtype);
  if (subtype === 'centro') return ['globe', 'stereo', 'peirce', 'lee', 'mercator', 'projdisc'];
  if (subtype === 'noncentro') return ['globe', 'stereo', 'peirce', 'lee', 'mercator', 'lambert'];
  return ['globe', 'stereo', 'peirce', 'lee', 'mercator', 'projdisc', 'lambert'];
}

function sphereChartGeomCompat(chart, W, H, peircePan = null, zoom = 1) {
  const Gs = sphereChartGeom(chart, W, H, peircePan, zoom);
  if (chart === 'projdisc' && Gs.chartId !== 3) {
    return { ...Gs, chart: 'projdisc', chartId: 3, S: Gs.Rpx, scale: Gs.Rpx, originScale: Gs.Rpx * 0.5, rVis: 1, zCut: 0 };
  }
  if (chart === 'lambert' && Gs.chartId !== 4) {
    return { ...Gs, chart: 'lambert', chartId: 4, S: Gs.Rpx, scale: Gs.Rpx, originScale: Gs.Rpx * 0.5, rVis: 1, zCut: -0.995 };
  }
  return Gs;
}

// ---- Pure Math & Classification Helpers ----

export function roundN(v, d = 3) {
  if (!Number.isFinite(v)) return 0;
  const f = 10 ** d;
  return Math.round(v * f) / f;
}

/** Compute quantile q in [0, 1] from a numeric array (does not mutate input). */
export function computePercentile(values, q) {
  if (!Array.isArray(values) || values.length === 0) return 0;
  const sorted = values.filter(Number.isFinite).slice().sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  const clamped = Math.max(0, Math.min(1, q));
  const pos = clamped * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  const frac = pos - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

/** Classify a `ppt` value against Gate 1 thresholds. */
export function classifyPpt(ppt) {
  if (!Number.isFinite(ppt)) return 'unknown';
  if (ppt <= AUDIT_THRESHOLDS.SHARP_MAX) return 'sharp';
  if (ppt <= AUDIT_THRESHOLDS.SOFT_MAX) return 'soft';
  return 'blurry';
}

/** Singular values [sigmaMax, sigmaMin] of 2x2 matrix [[a, b], [c, d]]. */
export function svd2x2(a, b, c, d) {
  const s1 = a * a + b * b + c * c + d * d;
  const det = a * d - b * c;
  const disc = Math.sqrt(Math.max(0, s1 * s1 - 4 * det * det));
  const l1 = 0.5 * (s1 + disc);
  const l2 = Math.max(0, 0.5 * (s1 - disc));
  return [Math.sqrt(l1), Math.sqrt(l2)];
}

/** Convert texel/phys-px Jacobian into { pptMax, pptMin, pptIso, anisotropy }. */
export function jacobianToPpt(dux, duy, dvx, dvy) {
  const [s1, s2] = svd2x2(dux, duy, dvx, dvy);
  const eps = 1e-6;
  const pptMax = 1 / Math.max(eps, s2);
  const pptMin = 1 / Math.max(eps, s1);
  const pptIso = Math.sqrt(pptMax * pptMin);
  const anisotropy = pptMax / Math.max(eps, pptMin);
  return { pptMax, pptMin, pptIso, anisotropy };
}

/** Build deduplicated FAMOUS + CHIPS orbifold list with active charts for each. */
export function getAuditOrbifolds() {
  const seen = new Set();
  const out = [];
  const rawList = [
    ...FAMOUS.entries.map((e) => ({ ascii: ascii(e.ascii), sig: e.sig, name: e.name, source: 'famous' })),
    ...CHIPS.map((c) => ({ ascii: ascii(c), sig: null, name: `Chip ${c}`, source: 'chip' })),
  ];
  for (const item of rawList) {
    if (seen.has(item.ascii)) continue;
    seen.add(item.ascii);
    try {
      const parsed = parseSignature(item.ascii);
      const model = makeModel(parsed);
      const domain = buildFluidDomain(model);
      if (!domain) continue;
      const sig = item.sig || sigText(model);
      const subtype = domain.kind === 'H'
        ? 'hyperbolic'
        : domain.kind === 'S'
          ? (sphereSubtypeCompat(model) || 'spherical')
          : (euclidSubtype(model) || 'wallpaper');
      let charts;
      if (domain.kind === 'H') charts = CHARTS.slice();
      else if (domain.kind === 'S') charts = sphereChartsForCompat(subtype);
      else charts = euclidChartsFor(subtype);
      out.push({
        ascii: item.ascii,
        sig,
        name: item.name,
        source: item.source,
        kind: domain.kind,
        subtype,
        charts,
        groupOrder: domain.kind === 'S' ? ((domain.group && domain.group.length) || 1) : 1,
      });
    } catch {
      // skip invalid
    }
  }
  return out;
}

function screenToQPic(G, x, y) {
  if (G.chartId === 1) {
    const u = (x - G.cx) / G.S;
    const v = Math.max(0.002, (G.y0 - y) / G.S);
    const r2 = u * u + v * v;
    const rx = u / v;
    const ry = (r2 - 1) / (2 * v);
    const pz = (r2 + 1) / (2 * v);
    return [G.cosA * rx + G.sinA * ry, -G.sinA * rx + G.cosA * ry, pz];
  }
  if (G.chartId === BAND_ID) return bandPoint((x - G.cx) / G.S, Math.max(-1.5688, Math.min(1.5688, (G.cy - y) / G.S)));
  if (G.chartId === 2) {
    let kx = (x - G.cx) / G.Rpx;
    let ky = -(y - G.cy) / G.Rpx;
    let r2 = kx * kx + ky * ky;
    if (r2 >= 0.9995) {
      const s = Math.sqrt(0.9995 / r2);
      kx *= s;
      ky *= s;
      r2 = 0.9995;
    }
    const pz = 1 / Math.sqrt(Math.max(1e-4, 1 - r2));
    return [kx * pz, ky * pz, pz];
  }
  let zx = (x - G.cx) / G.Rpx;
  let zy = -(y - G.cy) / G.Rpx;
  const r2 = zx * zx + zy * zy;
  if (r2 >= 0.9995) {
    const s = Math.sqrt(0.9995 / r2);
    zx *= s;
    zy *= s;
  }
  return fromDisc(zx, zy);
}

function screenToWorldS(Gs, V, x, y) {
  let pScreen;
  if (Gs.chartId === 0 || Gs.chartId === 3 || Gs.chartId === 4) {
    let ux = (x - Gs.cx) / Gs.Rpx;
    let vy = -(y - Gs.cy) / Gs.Rpx;
    let r2 = ux * ux + vy * vy;
    if (r2 < 0.9999 && (Gs.chartId === 0 || SphereChart.SPHERE_CHARTS.includes(Gs.chart))) {
      const unp = unprojectSphere(Gs, x, y);
      if (unp && unp.p) pScreen = unp.p;
    }
    if (!pScreen) {
      if (r2 >= 0.9999) {
        const s = Math.sqrt(0.9999 / r2);
        ux *= s;
        vy *= s;
        r2 = 0.9999;
      }
      if (Gs.chartId === 3) {
        const inv = 1 / (1 + r2);
        pScreen = [2 * ux * inv, 2 * vy * inv, (1 - r2) * inv];
      } else if (Gs.chartId === 4) {
        const s = 2 * Math.sqrt(Math.max(0, 1 - r2));
        pScreen = [s * ux, s * vy, 1 - 2 * r2];
      } else {
        pScreen = [ux, vy, Math.sqrt(Math.max(0, 1 - r2))];
      }
    }
  } else if (Gs.chartId === 1) {
    const ux = (x - Gs.cx) / Gs.S;
    const vy = -(y - Gs.cy) / Gs.S;
    const r2 = ux * ux + vy * vy;
    const inv = 1 / (1 + r2);
    pScreen = [2 * ux * inv, 2 * vy * inv, (1 - r2) * inv];
  } else {
    const ux = (x - Gs.cx) / Gs.S - Gs.ox;
    const vy = -(y - Gs.cy) / Gs.S - Gs.oy;
    pScreen = sheetOf(Gs.chartId).toBall(ux, vy);
  }
  const wx = V[0] * pScreen[0] + V[1] * pScreen[1] + V[2] * pScreen[2];
  const wy = V[3] * pScreen[0] + V[4] * pScreen[1] + V[5] * pScreen[2];
  const wz = V[6] * pScreen[0] + V[7] * pScreen[1] + V[8] * pScreen[2];
  const n = Math.hypot(wx, wy, wz) || 1;
  return [wx / n, wy / n, wz / n];
}

function cubeUvOnAxis(p, ax, sgn) {
  const denom = Math.max(1e-4, sgn * p[ax]);
  const u = (ax === 0 ? p[1] : p[0]) / denom;
  const v = (ax === 2 ? p[1] : p[2]) / denom;
  return [0.5 * (u + 1), 0.5 * (v + 1)];
}

function adaptiveDyeRes(domain, chart, zoom, isPhone) {
  if (domain.kind === 'S') {
    return isPhone ? SPHERE_DYE_RES_PHONE : SPHERE_DYE_RES_DESKTOP;
  }
  if (domain.kind === 'E') {
    if (isPhone) {
      if (domain.rosette) return 768;
      return domain.frieze ? 256 : 384;
    }
    if (domain.rosette) return 1024;
    return zoom >= 1.75 ? 1024 : 512;
  }
  const dh = domain.domHalf || [domain.rBox || 0.96, domain.rBox || 0.96];
  const maxH = Math.max(dh[0], dh[1]);
  if (isPhone) {
    return (chart === 'klein' && maxH >= 0.36) ? 512 : 256;
  }
  const wantZoomHi = zoom >= 1.75;
  const wantWideChartHi = (chart === 'klein' && maxH >= 0.36)
    || ((chart === 'uhp' || chart === 'disc' || chart === 'band') && maxH >= 0.85);
  return (wantZoomHi || wantWideChartHi) ? 1024 : 512;
}

/**
 * Evaluate the 9x9 visible viewport Jacobian grid (+ center) for an orbifold/chart/zoom/viewport.
 * Pure JS, zero DOM/WebGL required.
 */
export function evaluateViewportJacobianGrid(spec, runtime = {}) {
  const parsed = parseSignature(spec.ascii || spec.sig);
  const model = makeModel(parsed);
  const domain = buildFluidDomain(model);
  const picToDom = picToDomMatrix(model, domain);

  const W = runtime.W || 1280;
  const H = runtime.H || 800;
  const dpr = runtime.dpr || 2;
  const isPhone = runtime.isPhone !== undefined ? !!runtime.isPhone : Math.min(W, H) <= 500;
  const zoom = runtime.zoom || 1;
  const chart = spec.chart || (domain.kind === 'H' ? 'disc' : domain.kind === 'S' ? 'globe' : 'plane');
  const gridN = runtime.gridN || 9;

  const epsPhys = 0.25;
  const dxCss = epsPhys / dpr;
  const dyCss = epsPhys / dpr;
  const inv2Eps = 1 / (2 * epsPhys);

  const uhpAngle = chart === 'uhp' ? defaultUhpAngle(model) : 0;
  const G = domain.kind === 'H' ? chartGeom(chart, W, H, uhpAngle, zoom) : null;
  const Gs = domain.kind === 'S' ? sphereChartGeomCompat(chart, W, H, picToDom.peircePan, zoom) : null;

  let Ge = null;
  let cellScale = 1;
  let subtype = 'wallpaper';
  if (domain.kind === 'E') {
    subtype = euclidSubtype(model) || 'wallpaper';
    if (subtype === 'wallpaper' && model.euclid) {
      const em = modelOfEuclid(model.st);
      if (em && em.det > 4.01) cellScale = 2 / Math.sqrt(em.det);
    }
    const rawEuclidChart = chart === 'frieze' ? 'plane' : chart;
    Ge = euclidChartGeom(rawEuclidChart, W, H, {
      subtype,
      zoom,
      cellScale,
      riemannView: defaultRiemannView(subtype, chart),
    });
  }

  const wave2 = !!runtime.wave2;
  const dyeRes = runtime.dyeRes || (wave2
    ? (domain.kind === 'S'
      ? (isPhone ? SPHERE_DYE_RES_PHONE : SPHERE_DYE_RES_DESKTOP)
      : wantAdaptiveDyeRes(domain, chart, zoom, { isPhone }))
    : adaptiveDyeRes(domain, chart, zoom, isPhone));
  const domCenter = domain.domCenter || [0, 0];
  const domHalf = domain.domHalf || [domain.rBox || 0.96, domain.rBox || 0.96];
  const maxDH = Math.max(domHalf[0], domHalf[1]);

  // Nested zoom grids matching fluid-gl.js
  let hypChildHalfR = 0;
  let hypChildCinv = null;
  let hypChildRes = 0;
  if (domain.kind === 'H' && G) {
    if (wave2) {
      const hypPlan = computeHypChildPlan(chart, { W, H, uhpAngle, zoom, G });
      const parentGridH = computeViewportPptGrid(domain, chart, {
        W, H, zoom, uhpAngle, dpr: 1.0, dyeRes, M: picToDom.M, maxFoldSteps: isPhone ? 28 : 40,
      });
      if (zoom > 1.25 || maxDH >= 0.90 || parentGridH.worstPpt > CHILD_PPT_THRESHOLD) {
        hypChildHalfR = snapHypSpan(hypPlan.wantHalfR, 0);
        hypChildCinv = hypPlan.Cinv;
        hypChildRes = isPhone ? 512 : 1024;
      }
    } else {
      const parentCssPptH = ((2 * maxDH) / Math.max(64, dyeRes)) * (G.chartId === 2 ? 2.0 : 1.0) * (G.chartId === 1 ? G.S : G.Rpx);
      const parentPhysPptH = parentCssPptH * Math.min(2, dpr);
      if (zoom > 1.25 || maxDH >= 0.90 || parentPhysPptH > 1.8) {
        const wantHalfR = Math.max(0.015, Math.min(0.92, (0.27 * Math.hypot(W, H)) / Math.max(10, G.originScale)));
        hypChildHalfR = snapHypSpan(wantHalfR, 0);
        hypChildRes = isPhone ? 512 : 1024;
      }
    }
  }

  let sphereChildHalfR = 0;
  let sphereChildB = null;
  let sphereChildRes = 0;
  if (wave2 && domain.kind === 'S' && Gs) {
    const spPlan = computeSphereChildPlan(chart, { W, H, zoom, peircePan: picToDom.peircePan, view: picToDom.view, Gs });
    const parentGridS = computeViewportPptGrid(domain, chart, {
      W, H, zoom, dpr: 1.0, dyeRes: 2 * dyeRes, peircePan: picToDom.peircePan, view: picToDom.view,
    });
    if (zoom >= 1.5 || parentGridS.worstPpt > SPHERE_CHILD_PPT_THRESHOLD) {
      sphereChildHalfR = snapSphereSpan(spPlan.wantHalfR, 0);
      sphereChildB = spPlan.B;
      sphereChildRes = isPhone ? 512 : 1024;
    }
  }

  let euclidChildRect = null;
  let euclidChildRes = 0;
  if (domain.kind === 'E' && Ge) {
    const eMax = Math.max(Math.hypot(domain.e1[0], domain.e1[1]), Math.hypot(domain.e2[0], domain.e2[1]));
    const Vi = picToDom.Vi;
    const rotated = Math.abs(Vi[1]) > 0.05;
    const wantSpan = Ge.chartId === 0
      ? (rotated ? Math.hypot(W, H) * 1.06 : Math.max(W, H) * 1.12) / Math.max(1e-4, Ge.scaleE)
      : Math.max(0.25, Math.min(eMax * 0.92, (0.75 * Math.hypot(W, H)) / Math.max(1e-4, Ge.originScale || Ge.scaleE)));
    if (wave2) {
      const parentGridE = computeViewportPptGrid(domain, chart, {
        W, H, zoom, dpr: 1.0, dyeRes, subtype, cellScale, riemannView: defaultRiemannView(subtype, chart), Vi,
      });
      if (zoom > 1.25 || parentGridE.worstPpt > CHILD_PPT_THRESHOLD || (Ge.chartId === 0 && domain.rosette && wantSpan < eMax * 0.92)) {
        const simResE = domain.rosette ? (isPhone ? 160 : 256) : (isPhone ? 128 : 160);
        euclidChildRect = snapZoomWindow(Vi[2], Vi[5], wantSpan, simResE, 0);
        euclidChildRes = isPhone ? 512 : 1024;
      }
    } else if (Ge.chartId === 0 && (zoom > 1.25 || (domain.rosette && wantSpan < eMax * 0.92))) {
      const simResE = domain.rosette ? (isPhone ? 160 : 256) : (isPhone ? 128 : 160);
      euclidChildRect = snapZoomWindow(Vi[2], Vi[5], wantSpan, simResE, 0);
      euclidChildRes = isPhone ? 512 : 1024;
    }
  }

  const evalPoint = (x, y) => {
    if (domain.kind === 'H') {
      if (G.chartId === 1) {
        if (!((G.y0 - y) / G.S > 0.004)) return null;
      } else if (G.chartId === BAND_ID) {
        if (!(Math.abs(y - G.cy) / G.S < Math.PI / 2 - 0.004)) return null;
      } else {
        const ux = (x - G.cx) / G.Rpx;
        const vy = -(y - G.cy) / G.Rpx;
        if (!(ux * ux + vy * vy < 0.9985)) return null;
      }
      const qPic0 = screenToQPic(G, x, y);
      const qChild0 = hypChildCinv ? apply(hypChildCinv, qPic0) : qPic0;
      if (hypChildCinv) qChild0[2] = Math.hypot(1, qChild0[0], qChild0[1]);
      const zChild0 = toDisc(qChild0);
      if (
        hypChildHalfR > 0
        && Math.abs(zChild0[0]) <= hypChildHalfR * 0.98
        && Math.abs(zChild0[1]) <= hypChildHalfR * 0.98
      ) {
        const cAt = (xx, yy) => {
          const qp = screenToQPic(G, xx, yy);
          const qc = hypChildCinv ? apply(hypChildCinv, qp) : qp;
          if (hypChildCinv) qc[2] = Math.hypot(1, qc[0], qc[1]);
          const z = toDisc(qc);
          return [
            (z[0] / (2 * hypChildHalfR)) + 0.5,
            (z[1] / (2 * hypChildHalfR)) + 0.5,
          ];
        };
        const uL = cAt(x - dxCss, y);
        const uR = cAt(x + dxCss, y);
        const uT = cAt(x, y - dyCss);
        const uB = cAt(x, y + dyCss);
        return jacobianToPpt(
          (uR[0] - uL[0]) * inv2Eps * hypChildRes,
          (uB[0] - uT[0]) * inv2Eps * hypChildRes,
          (uR[1] - uL[1]) * inv2Eps * hypChildRes,
          (uB[1] - uT[1]) * inv2Eps * hypChildRes,
        );
      }

      const q0 = apply(picToDom.M, qPic0);
      const foldRes = foldPoint(domain, q0, isPhone ? 28 : 40);
      const T = mul(foldRes.M, picToDom.M);
      const uvAt = (xx, yy) => {
        const qp = screenToQPic(G, xx, yy);
        const q = apply(T, qp);
        q[2] = Math.hypot(1, q[0], q[1]);
        const z = toDisc(q);
        return [
          (z[0] - domCenter[0]) / (2 * domHalf[0]) + 0.5,
          (z[1] - domCenter[1]) / (2 * domHalf[1]) + 0.5,
        ];
      };
      const uL = uvAt(x - dxCss, y);
      const uR = uvAt(x + dxCss, y);
      const uT = uvAt(x, y - dyCss);
      const uB = uvAt(x, y + dyCss);
      return jacobianToPpt(
        (uR[0] - uL[0]) * inv2Eps * dyeRes,
        (uB[0] - uT[0]) * inv2Eps * dyeRes,
        (uR[1] - uL[1]) * inv2Eps * dyeRes,
        (uB[1] - uT[1]) * inv2Eps * dyeRes,
      );
    }

    if (domain.kind === 'S') {
      if (Gs.chartId === 0 || Gs.chartId === 3 || Gs.chartId === 4) {
        const ux = (x - Gs.cx) / Gs.Rpx;
        const vy = -(y - Gs.cy) / Gs.Rpx;
        if (!(ux * ux + vy * vy < 0.999)) return null;
      }
      const p0 = screenToWorldS(Gs, picToDom.view, x, y);
      if (sphereChildHalfR > 0 && sphereChildB) {
        const B = sphereChildB;
        const stereoAt = (xx, yy) => {
          const pw = screenToWorldS(Gs, picToDom.view, xx, yy);
          const qx = B[0] * pw[0] + B[3] * pw[1] + B[6] * pw[2];
          const qy = B[1] * pw[0] + B[4] * pw[1] + B[7] * pw[2];
          const qz = B[2] * pw[0] + B[5] * pw[1] + B[8] * pw[2];
          if (qz <= -0.5) return null;
          const inv = 1 / (1 + qz);
          return [qx * inv, qy * inv];
        };
        const st0 = stereoAt(x, y);
        if (st0 && Math.abs(st0[0]) <= sphereChildHalfR * 0.98 && Math.abs(st0[1]) <= sphereChildHalfR * 0.98) {
          const sL = stereoAt(x - dxCss, y) || st0;
          const sR = stereoAt(x + dxCss, y) || st0;
          const sT = stereoAt(x, y - dyCss) || st0;
          const sB = stereoAt(x, y + dyCss) || st0;
          const invS = 1 / (2 * sphereChildHalfR);
          return jacobianToPpt(
            (sR[0] - sL[0]) * inv2Eps * invS * sphereChildRes,
            (sB[0] - sT[0]) * inv2Eps * invS * sphereChildRes,
            (sR[1] - sL[1]) * inv2Eps * invS * sphereChildRes,
            (sB[1] - sT[1]) * inv2Eps * invS * sphereChildRes,
          );
        }
      }
      const ax = Math.abs(p0[0]) >= Math.abs(p0[1]) && Math.abs(p0[0]) >= Math.abs(p0[2])
        ? 0
        : (Math.abs(p0[1]) >= Math.abs(p0[2]) ? 1 : 2);
      const sgn = p0[ax] >= 0 ? 1 : -1;
      const uL = cubeUvOnAxis(screenToWorldS(Gs, picToDom.view, x - dxCss, y), ax, sgn);
      const uR = cubeUvOnAxis(screenToWorldS(Gs, picToDom.view, x + dxCss, y), ax, sgn);
      const uT = cubeUvOnAxis(screenToWorldS(Gs, picToDom.view, x, y - dyCss), ax, sgn);
      const uB = cubeUvOnAxis(screenToWorldS(Gs, picToDom.view, x, y + dyCss), ax, sgn);
      return jacobianToPpt(
        (uR[0] - uL[0]) * inv2Eps * dyeRes,
        (uB[0] - uT[0]) * inv2Eps * dyeRes,
        (uR[1] - uL[1]) * inv2Eps * dyeRes,
        (uB[1] - uT[1]) * inv2Eps * dyeRes,
      );
    }

    // Euclidean ('E') across plane / frieze / proj / ring / riemann
    const unp0 = unprojectEuclid(Ge, x, y);
    if (!unp0) return null;
    const Vi = picToDom.Vi;
    const worldAt = (xx, yy) => {
      const unp = unprojectEuclid(Ge, xx, yy);
      if (!unp) return null;
      const wx = unp.z[0];
      const wy = unp.z[1];
      const xm0 = Vi[0] * wx + Vi[1] * wy + Vi[2];
      const xm1 = Vi[3] * wx + Vi[4] * wy + Vi[5];
      const u = domain.inv[0] * xm0 + domain.inv[1] * xm1;
      const v = domain.inv[2] * xm0 + domain.inv[3] * xm1 + (domain.frieze ? 0.5 : 0);
      return [u, v, xm0, xm1];
    };
    const cE = worldAt(x, y);
    if (!cE) return null;
    if (domain.frieze && Math.abs(cE[3]) > domain.stripHalf) return null;
    if (domain.rosette) {
      if (Math.max(Math.abs(cE[0] - 0.5), Math.abs(cE[1] - 0.5)) >= 0.5) return null;
      if (Math.hypot(cE[0] - 0.5, cE[1] - 0.5) >= 0.5 * domain.rosette.rim) return null;
    }

    const eL = worldAt(x - dxCss, y) || cE;
    const eR = worldAt(x + dxCss, y) || cE;
    const eT = worldAt(x, y - dyCss) || cE;
    const eB = worldAt(x, y + dyCss) || cE;

    if (
      euclidChildRect
      && Math.abs(cE[2] - (euclidChildRect.originX + 0.5 * euclidChildRect.span)) <= 0.49 * euclidChildRect.span
      && Math.abs(cE[3] - (euclidChildRect.originY + 0.5 * euclidChildRect.span)) <= 0.49 * euclidChildRect.span
    ) {
      const invS = 1 / euclidChildRect.span;
      return jacobianToPpt(
        (eR[2] - eL[2]) * inv2Eps * invS * euclidChildRes,
        (eB[2] - eT[2]) * inv2Eps * invS * euclidChildRes,
        (eR[3] - eL[3]) * inv2Eps * invS * euclidChildRes,
        (eB[3] - eT[3]) * inv2Eps * invS * euclidChildRes,
      );
    }

    return jacobianToPpt(
      (eR[0] - eL[0]) * inv2Eps * dyeRes,
      (eB[0] - eT[0]) * inv2Eps * dyeRes,
      (eR[1] - eL[1]) * inv2Eps * dyeRes,
      (eB[1] - eT[1]) * inv2Eps * dyeRes,
    );
  };

  const samples = [];
  for (let gy = 0; gy < gridN; gy++) {
    const y = ((gy + 0.5) / gridN) * H;
    for (let gx = 0; gx < gridN; gx++) {
      const x = ((gx + 0.5) / gridN) * W;
      const r = evalPoint(x, y);
      if (r && Number.isFinite(r.pptMax)) {
        samples.push({ gx, gy, x, y, ...r });
      }
    }
  }
  const center = evalPoint(W * 0.5, H * 0.5);
  const ppts = samples.map((s) => s.pptMax);
  const centerPpt = center ? roundN(center.pptMax, 3) : roundN(computePercentile(ppts, 0.5), 3);
  const worstPpt = roundN(computePercentile(ppts, 0.95), 3);
  const maxPpt = ppts.length ? roundN(Math.max(...ppts), 3) : 0;
  const maxAniso = samples.length ? roundN(Math.max(...samples.map((s) => s.anisotropy)), 2) : 1;

  return {
    ascii: spec.ascii,
    sig: sigText(model),
    kind: domain.kind,
    subtype,
    chart,
    viewport: runtime.name || `${W}x${H}@${dpr}x`,
    zoom,
    dyeRes,
    samplesCount: samples.length,
    centerPpt,
    worstPpt,
    maxPpt,
    cssWorstPpt: roundN(worstPpt / Math.max(1, dpr), 3),
    maxAniso,
    centerGrade: classifyPpt(centerPpt),
    worstGrade: classifyPpt(worstPpt),
    cssWorstGrade: classifyPpt(worstPpt / Math.max(1, dpr)),
    samples,
  };
}

/** Run the full pure-JS analytic sweep across all FAMOUS+CHIPS orbifolds x charts x zooms x viewports. */
export function runAnalyticSweep(opts = {}) {
  const wave2 = opts.wave2 !== false;
  const orbifolds = getAuditOrbifolds();
  const rows = [];
  for (const o of orbifolds) {
    for (const chart of o.charts) {
      for (const vp of AUDIT_VIEWPORTS) {
        for (const zoom of AUDIT_ZOOMS) {
          const res = evaluateViewportJacobianGrid({ ...o, chart }, { ...vp, zoom, wave2 });
          rows.push({
            ascii: res.ascii,
            sig: res.sig,
            kind: res.kind,
            subtype: res.subtype,
            chart: res.chart,
            viewport: res.viewport,
            zoom: res.zoom,
            dyeRes: res.dyeRes,
            centerPpt: res.centerPpt,
            worstPpt: res.worstPpt,
            cssWorstPpt: res.cssWorstPpt,
            maxPpt: res.maxPpt,
            maxAniso: res.maxAniso,
            centerGrade: res.centerGrade,
            worstGrade: res.worstGrade,
            cssWorstGrade: res.cssWorstGrade,
          });
        }
      }
    }
  }

  const byChart = new Map();
  const byViewportZoom = new Map();
  const counts = { sharp: 0, soft: 0, blurry: 0 };
  const cssCounts = { sharp: 0, soft: 0, blurry: 0 };
  let dishonestCenterSharpCount = 0;

  for (const r of rows) {
    counts[r.worstGrade] = (counts[r.worstGrade] || 0) + 1;
    cssCounts[r.cssWorstGrade] = (cssCounts[r.cssWorstGrade] || 0) + 1;
    if (r.centerGrade === 'sharp' && r.worstGrade === 'blurry') dishonestCenterSharpCount++;

    if (!byChart.has(r.chart)) byChart.set(r.chart, { total: 0, sharp: 0, soft: 0, blurry: 0, worstPpts: [] });
    const c = byChart.get(r.chart);
    c.total++;
    c[r.worstGrade]++;
    c.worstPpts.push(r.worstPpt);

    const vzKey = `${r.viewport}@${r.zoom}x`;
    if (!byViewportZoom.has(vzKey)) byViewportZoom.set(vzKey, { total: 0, sharp: 0, soft: 0, blurry: 0, worstPpts: [] });
    const vz = byViewportZoom.get(vzKey);
    vz.total++;
    vz[r.worstGrade]++;
    vz.worstPpts.push(r.worstPpt);
  }

  const chartSummary = {};
  for (const [k, v] of byChart) {
    chartSummary[k] = {
      total: v.total,
      sharp: v.sharp,
      soft: v.soft,
      blurry: v.blurry,
      p50WorstPpt: roundN(computePercentile(v.worstPpts, 0.5), 3),
      p95WorstPpt: roundN(computePercentile(v.worstPpts, 0.95), 3),
      maxWorstPpt: roundN(Math.max(...v.worstPpts), 3),
    };
  }

  const viewportZoomSummary = {};
  for (const [k, v] of byViewportZoom) {
    viewportZoomSummary[k] = {
      total: v.total,
      sharp: v.sharp,
      soft: v.soft,
      blurry: v.blurry,
      p95WorstPpt: roundN(computePercentile(v.worstPpts, 0.95), 3),
    };
  }

  const worstOffenders = rows
    .slice()
    .sort((a, b) => b.worstPpt - a.worstPpt)
    .slice(0, 25);

  return {
    orbifoldCount: orbifolds.length,
    totalCombinations: rows.length,
    counts,
    cssCounts,
    dishonestCenterSharpCount,
    chartSummary,
    viewportZoomSummary,
    worstOffenders,
    rows,
  };
}

// ---- Pure Pixel & Geometry Detectors (Tested in perceptual-audit.test.js) ----

function lumaAt(rgba, idx) {
  return (0.2126 * rgba[idx] + 0.7152 * rgba[idx + 1] + 0.0722 * rgba[idx + 2]) / 255;
}

/**
 * Analyze horizontal/vertical vs diagonal (+45 / -45 deg) gradient energy on an RGBA image ROI.
 * Used to catch Voronoi diagonal-stripe collapse on 442 / 4*2.
 */
export function analyzeGradientStripes(rgba, width, height, roi = null) {
  const x0 = Math.max(1, Math.floor((roi?.x ?? 0) * width));
  const y0 = Math.max(1, Math.floor((roi?.y ?? 0) * height));
  const x1 = Math.min(width - 1, Math.floor((roi?.x1 ?? 1) * width));
  const y1 = Math.min(height - 1, Math.floor((roi?.y1 ?? 1) * height));

  let sumGx = 0, sumGy = 0, sumG45 = 0, sumG135 = 0, n = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const idx = (y * width + x) * 4;
      const lL = lumaAt(rgba, idx - 4);
      const lR = lumaAt(rgba, idx + 4);
      const lT = lumaAt(rgba, idx - width * 4);
      const lB = lumaAt(rgba, idx + width * 4);
      const lTL = lumaAt(rgba, idx - width * 4 - 4);
      const lTR = lumaAt(rgba, idx - width * 4 + 4);
      const lBL = lumaAt(rgba, idx + width * 4 - 4);
      const lBR = lumaAt(rgba, idx + width * 4 + 4);
      const gx = Math.abs(lR - lL);
      const gy = Math.abs(lB - lT);
      const g45 = Math.abs(lTR - lBL);
      const g135 = Math.abs(lBR - lTL);
      sumGx += gx;
      sumGy += gy;
      sumG45 += g45;
      sumG135 += g135;
      n++;
    }
  }
  const eps = 1e-6;
  const meanGx = sumGx / Math.max(1, n);
  const meanGy = sumGy / Math.max(1, n);
  const meanG45 = sumG45 / Math.max(1, n);
  const meanG135 = sumG135 / Math.max(1, n);
  const axisEnergy = 0.5 * (meanGx + meanGy);
  const diagEnergy = 0.5 * (meanG45 + meanG135);
  const diagToAxisRatio = diagEnergy / Math.max(eps, axisEnergy);
  const diagDominance = Math.max(meanG45, meanG135) / Math.max(eps, Math.min(meanG45, meanG135));
  const axisDominance = Math.max(meanGx, meanGy) / Math.max(eps, Math.min(meanGx, meanGy));
  // Stripe collapse: one diagonal dominates the orthogonal diagonal (> 2.2x) or diagonal >> axis
  const collapsed = (diagEnergy > 0.004 || axisEnergy > 0.004) && (diagDominance > 2.2 || diagToAxisRatio > 1.85);
  return {
    meanGx: roundN(meanGx, 5),
    meanGy: roundN(meanGy, 5),
    meanG45: roundN(meanG45, 5),
    meanG135: roundN(meanG135, 5),
    axisEnergy: roundN(axisEnergy, 5),
    diagEnergy: roundN(diagEnergy, 5),
    diagToAxisRatio: roundN(diagToAxisRatio, 3),
    diagDominance: roundN(diagDominance, 3),
    axisDominance: roundN(axisDominance, 3),
    collapsed,
  };
}

/**
 * Compute empirical sharpness metrics (mean gradient, high-frequency Laplacian energy, mean luminance)
 * within an optional normalized ROI { x0, y0, x1, y1 }.
 */
export function computeEmpiricalSharpness(rgba, width, height, roi = null) {
  const x0 = Math.max(1, Math.floor((roi?.x0 ?? 0) * width));
  const y0 = Math.max(1, Math.floor((roi?.y0 ?? 0) * height));
  const x1 = Math.min(width - 1, Math.floor((roi?.x1 ?? 1) * width));
  const y1 = Math.min(height - 1, Math.floor((roi?.y1 ?? 1) * height));

  let gradSum = 0, lapSum = 0, lumaSum = 0, lumaSq = 0, activePx = 0, n = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const idx = (y * width + x) * 4;
      const lC = lumaAt(rgba, idx);
      const lL = lumaAt(rgba, idx - 4);
      const lR = lumaAt(rgba, idx + 4);
      const lT = lumaAt(rgba, idx - width * 4);
      const lB = lumaAt(rgba, idx + width * 4);
      const gx = 0.5 * (lR - lL);
      const gy = 0.5 * (lB - lT);
      const g = Math.hypot(gx, gy);
      const lap = Math.abs(lL + lR + lT + lB - 4 * lC);
      gradSum += g;
      lapSum += lap;
      lumaSum += lC;
      lumaSq += lC * lC;
      if (g > 0.02) activePx++;
      n++;
    }
  }
  const denom = Math.max(1, n);
  const meanLuma = lumaSum / denom;
  const variance = Math.max(0, lumaSq / denom - meanLuma * meanLuma);
  const stdLuma = Math.sqrt(variance);
  const gradMean = gradSum / denom;
  const lapMean = lapSum / denom;
  const hfRatio = lapMean / Math.max(1e-5, stdLuma);
  return {
    pixels: n,
    meanLuma: roundN(meanLuma, 4),
    stdLuma: roundN(stdLuma, 4),
    gradMean: roundN(gradMean, 5),
    lapMean: roundN(lapMean, 5),
    hfRatio: roundN(hfRatio, 3),
    activeEdgeFrac: roundN(activePx / denom, 4),
  };
}

/**
 * Compare consecutive mid-scroll frames against a resting baseline to detect unblurred jagged frames
 * or discrete ghost imprints.
 */
export function detectMotionBlurAndGhosts(frames, width, height, restBaseline = null) {
  if (!Array.isArray(frames) || frames.length < 2) {
    return { unblurredCount: 0, ghostScore: 0, frameStats: [] };
  }
  const restSharp = restBaseline ? computeEmpiricalSharpness(restBaseline, width, height) : null;
  const frameStats = [];
  let unblurredCount = 0;
  let maxGhostScore = 0;

  for (let i = 0; i < frames.length; i++) {
    const sh = computeEmpiricalSharpness(frames[i], width, height);
    let diffFromPrev = 0;
    let ghostPeak = 0;
    if (i > 0) {
      const curr = frames[i];
      const prev = frames[i - 1];
      let sumAbs = 0;
      const stride = 4;
      const step = 2; // 2x2 subsample for speed
      let cnt = 0;
      for (let y = 2; y < height - 2; y += step) {
        for (let x = 2; x < width - 2; x += step) {
          const idx = (y * width + x) * stride;
          sumAbs += Math.abs(lumaAt(curr, idx) - lumaAt(prev, idx));
          cnt++;
        }
      }
      diffFromPrev = sumAbs / Math.max(1, cnt);
      // Discrete ghosting check: strong high-frequency edge double-peaks along horizontal/vertical shifts
      let lapDiff = 0;
      let lapCnt = 0;
      for (let y = 4; y < height - 4; y += 4) {
        for (let x = 4; x < width - 4; x += 4) {
          const idx = (y * width + x) * 4;
          const lc = Math.abs(lumaAt(curr, idx - 4) + lumaAt(curr, idx + 4) - 2 * lumaAt(curr, idx));
          const lp = Math.abs(lumaAt(prev, idx - 4) + lumaAt(prev, idx + 4) - 2 * lumaAt(prev, idx));
          lapDiff += Math.abs(lc - lp);
          lapCnt++;
        }
      }
      ghostPeak = (lapDiff / Math.max(1, lapCnt)) / Math.max(1e-4, sh.gradMean);
      if (ghostPeak > maxGhostScore) maxGhostScore = ghostPeak;
    }

    // If the frame is actively moving (diffFromPrev > 0.008) yet retains >= 95% of rest HF sharpness, flag unblurred
    const isMoving = i > 0 && diffFromPrev > 0.008;
    const hfRetention = restSharp && restSharp.hfRatio > 0 ? sh.hfRatio / restSharp.hfRatio : 1;
    const unblurred = isMoving && restSharp && hfRetention >= 0.95;
    if (unblurred) unblurredCount++;
    frameStats.push({
      frame: i,
      gradMean: sh.gradMean,
      hfRatio: sh.hfRatio,
      diffFromPrev: roundN(diffFromPrev, 4),
      hfRetention: roundN(hfRetention, 3),
      ghostPeak: roundN(ghostPeak, 3),
      unblurred,
    });
  }

  return {
    unblurredCount,
    ghostScore: roundN(maxGhostScore, 3),
    frameStats,
  };
}

/**
 * Pure math check for brush normalization across 1x and 4x zoom:
 * verifies intrinsic domain radius scales inversely with screen scale k and computes
 * visual pixel-intensity ratio between 1x and 4x brush strokes.
 */
export function computeBrushNormalization({ sig = '3333', chart = 'disc', W = 1280, H = 800, zoomLow = 1, zoomHigh = 4 } = {}) {
  const model = makeModel(parseSignature(ascii(sig)));
  const domain = buildFluidDomain(model);
  const g1 = chartGeom(chart, W, H, 0, zoomLow);
  const g4 = chartGeom(chart, W, H, 0, zoomHigh);
  const targetPx = brushTargetPx(W, H);
  const origin = [0, 0, 1];
  const r1 = viewSplatRadius(domain, origin, { targetPx, geom: g1 });
  const r4 = viewSplatRadius(domain, origin, { targetPx, geom: g4 });
  const ratio = r1 / Math.max(1e-9, r4);
  return {
    targetPx: roundN(targetPx, 2),
    r1: roundN(r1, 5),
    r4: roundN(r4, 5),
    zoomRatio: zoomHigh / zoomLow,
    radiusRatio: roundN(ratio, 3),
    consistentScreenWidth: Math.abs(ratio - zoomHigh / zoomLow) / (zoomHigh / zoomLow) < 0.25,
  };
}

/** Measure visual ink delta & stroke intensity ratio against a baseline image (optionally restricted to an ROI). */
export function measureBrushStrokeRatio(baseRgba, stroke1xRgba, stroke4xRgba, width, height, roi = null) {
  const x0 = Math.max(0, Math.floor((roi?.x0 ?? 0) * width));
  const y0 = Math.max(0, Math.floor((roi?.y0 ?? 0) * height));
  const x1 = Math.min(width, Math.floor((roi?.x1 ?? 1) * width));
  const y1 = Math.min(height, Math.floor((roi?.y1 ?? 1) * height));
  const measureStroke = (stroke, base) => {
    let peak = 0;
    let sumDelta = 0;
    let count = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * width + x) * 4;
        const dr = Math.abs(stroke[i] - base[i]);
        const dg = Math.abs(stroke[i + 1] - base[i + 1]);
        const db = Math.abs(stroke[i + 2] - base[i + 2]);
        const d = (dr + dg + db) / (3 * 255);
        if (d > 0.025) {
          sumDelta += d;
          count++;
          if (d > peak) peak = d;
        }
      }
    }
    return {
      peakDelta: roundN(peak, 4),
      meanDelta: roundN(sumDelta / Math.max(1, count), 4),
      litPixels: count,
    };
  };
  const base4 = roi?.base4 || baseRgba;
  const s1 = measureStroke(stroke1xRgba, baseRgba);
  const s4 = measureStroke(stroke4xRgba, base4);
  return {
    stroke1x: s1,
    stroke4x: s4,
    peakRatio4xTo1x: roundN(s4.peakDelta / Math.max(1e-4, s1.peakDelta), 3),
    meanRatio4xTo1x: roundN(s4.meanDelta / Math.max(1e-4, s1.meanDelta), 3),
    areaRatio4xTo1x: roundN(s4.litPixels / Math.max(1, s1.litPixels), 3),
  };
}

/** Summarize an array of live telemetry episodes by device, action, cause, and view (`sig|chart|print`). */
export function summarizeTelemetryEpisodes(episodes = []) {
  let totalSkips = 0;
  let totalFrames = 0;
  const byDevice = new Map();
  const byAction = new Map();
  const byCause = new Map();
  const byView = new Map();

  for (const ep of episodes) {
    if (!ep || typeof ep !== 'object') continue;
    const skips = Number(ep.skips) || 0;
    const frames = Number(ep.frames) || 0;
    totalSkips += skips;
    totalFrames += frames;

    const dev = ep.deviceLabel || ep.deviceName || ep.deviceClass || 'unknown';
    if (!byDevice.has(dev)) byDevice.set(dev, { device: dev, skips: 0, frames: 0, episodes: 0 });
    const dRec = byDevice.get(dev);
    dRec.skips += skips;
    dRec.frames += frames;
    dRec.episodes += 1;

    const act = ep.primaryAction || 'unknown';
    if (!byAction.has(act)) byAction.set(act, { action: act, skips: 0, frames: 0, episodes: 0 });
    const aRec = byAction.get(act);
    aRec.skips += skips;
    aRec.frames += frames;
    aRec.episodes += 1;

    if (ep.causes && typeof ep.causes === 'object') {
      for (const [k, v] of Object.entries(ep.causes)) {
        byCause.set(k, (byCause.get(k) || 0) + (Number(v) || 0));
      }
    }

    const viewKey = `${ep.sig || '?'}|${ep.chart || '?'}|${ep.print || '?'}`;
    if (!byView.has(viewKey)) byView.set(viewKey, { view: viewKey, skips: 0, frames: 0, episodes: 0 });
    const vRec = byView.get(viewKey);
    vRec.skips += skips;
    vRec.frames += frames;
    vRec.episodes += 1;
  }

  const withRate = (rec) => ({
    ...rec,
    skipRatePct: roundN((rec.skips / Math.max(1, rec.frames)) * 100, 2),
  });

  const devices = [...byDevice.values()].map(withRate).sort((a, b) => b.skips - a.skips);
  const actions = [...byAction.values()].map(withRate).sort((a, b) => b.skips - a.skips);
  const views = [...byView.values()].map(withRate).sort((a, b) => b.skips - a.skips);
  const causes = [...byCause.entries()].map(([cause, count]) => ({ cause, count })).sort((a, b) => b.count - a.count);

  return {
    episodeCount: episodes.length,
    totalSkips,
    totalFrames,
    overallSkipRatePct: roundN((totalSkips / Math.max(1, totalFrames)) * 100, 2),
    devices,
    actions,
    causes,
    views,
  };
}

// ---- Static Server for --live ----

async function startStaticServer(htmlFile) {
  const absHtml = path.resolve(htmlFile);
  const baseName = path.basename(absHtml);
  const { server, origin } = await serveFolder(path.dirname(absHtml), { index: baseName, headers: { 'Cache-Control': 'no-store' }, favicons: true });
  return { server, url: `${origin}/${baseName}` };
}

// ---- Live Browser Suite (--live) ----

async function capturePaneRgba(locator, savePath = null) {
  const buf = await locator.screenshot({ animations: 'allow', ...(savePath ? { path: savePath } : {}) });
  return decodePng(buf);
}

async function captureCdpBoxRgba(cdp, box, dpr, savePath = null) {
  const res = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    clip: { x: box.x, y: box.y, width: box.width, height: box.height, scale: dpr },
  });
  const buf = Buffer.from(res.data, 'base64');
  if (savePath) fs.writeFileSync(savePath, buf);
  return decodePng(buf);
}

async function openView(page, baseUrl, hash, waitMs = 900) {
  const clean = baseUrl.split('#')[0];
  await page.goto(`${clean}#${hash}`, { waitUntil: 'load' });
  await page.waitForFunction(() => !!(window.orbiflow && window.orbiflow.state && window.orbiflow.fidelity), null, { timeout: 20000 });
  await page.waitForTimeout(waitMs);
}

export async function runLiveAudit(opts = {}) {
  const { chromium } = await loadPlaywright();
  let srv = null;
  let targetUrl = opts.url || '';
  if (!targetUrl) {
    const htmlPath = opts.html || path.join(DEFAULT_DOCS_DIR, 'index.html');
    if (!fs.existsSync(htmlPath)) {
      throw new Error(`Built HTML not found at ${htmlPath}. Run npm run build or pass --url/--html.`);
    }
    srv = await startStaticServer(htmlPath);
    targetUrl = srv.url;
  }

  const shotDir = opts.screenshots ? path.resolve(opts.screenshots) : '';
  if (shotDir) fs.mkdirSync(shotDir, { recursive: true });
  const shotPath = (name) => (shotDir ? path.join(shotDir, name) : null);

  const browser = await chromium.launch({
    executablePath: resolveChromeBin(),
    headless: !opts.headed,
    args: ['--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist'],
  });

  const results = {};
  const pageErrors = [];

  try {
    const desktopCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 2,
      colorScheme: 'dark',
    });
    const page = await desktopCtx.newPage();
    page.on('pageerror', (e) => pageErrors.push(e.message));

    // (a) 442 & 4*2 (print=chain): drag/scroll mid-motion & switch 442 -> 4*2
    await openView(page, targetUrl, 'k=442&print=chain', 900);
    const pane2 = page.locator('#stage2');
    const box2 = await pane2.boundingBox();
    const cx = box2.x + box2.width * 0.5;
    const cy = box2.y + box2.height * 0.5;
    await page.mouse.move(cx - 120, cy - 60);
    await page.mouse.down();
    await page.mouse.move(cx + 80, cy + 40, { steps: 6 });
    const img442Drag = await capturePaneRgba(pane2, shotPath('a-chain-442-drag.png'));
    await page.mouse.up();
    const grad442Drag = analyzeGradientStripes(img442Drag.rgba, img442Drag.width, img442Drag.height, { x: 0.2, y: 0.2, x1: 0.8, y1: 0.8 });

    await page.evaluate(() => window.orbiflow.choose('4*2'));
    await page.waitForTimeout(500);
    await page.mouse.move(cx - 100, cy - 50);
    await page.mouse.down();
    await page.mouse.move(cx + 90, cy + 50, { steps: 6 });
    const img4s2Drag = await capturePaneRgba(pane2, shotPath('a-chain-4star2-switch-drag.png'));
    await page.mouse.up();
    const grad4s2Drag = analyzeGradientStripes(img4s2Drag.rgba, img4s2Drag.width, img4s2Drag.height, { x: 0.2, y: 0.2, x1: 0.8, y1: 0.8 });

    results.a_voronoi_442_4star2 = {
      pass: !grad442Drag.collapsed && !grad4s2Drag.collapsed,
      '442_drag': grad442Drag,
      '4star2_drag': grad4s2Drag,
    };

    // (b) 237 & *288 (disc, print=jets): fast drag/scroll (>= 30 px/frame) consecutive frames via CDP mid-motion
    const cdp = await desktopCtx.newCDPSession(page);
    const runFastScrollCheck = async (sigKey, shotName) => {
      await openView(page, targetUrl, `k=${encodeURIComponent(sigKey)}&chart=disc&print=jets`, 1000);
      const b = await pane2.boundingBox();
      const restImg = await captureCdpBoxRgba(cdp, b, 2);
      const sx = b.x + b.width * 0.2;
      const sy = b.y + b.height * 0.5;
      const motionFrames = [];
      await page.mouse.move(sx, sy);
      await page.mouse.down();
      let dragging = true;
      const dragPromise = page.mouse.move(sx + 380, sy + 70, { steps: 40 }).finally(() => { dragging = false; });
      for (let i = 0; i < 6 && dragging; i++) {
        await page.waitForTimeout(25);
        const img = await captureCdpBoxRgba(cdp, b, 2, i === 2 ? shotPath(shotName) : null);
        if (!dragging) break;
        motionFrames.push(img.rgba);
      }
      await dragPromise;
      await page.mouse.up();
      const motionState = await page.evaluate(() => ({
        motion: window.orbiflow.motion.get(),
        fluid: window.orbiflow.fluid(),
      }));
      const det = detectMotionBlurAndGhosts(motionFrames, restImg.width, restImg.height, restImg.rgba);
      return {
        framesCaptured: motionFrames.length,
        unblurredCount: det.unblurredCount,
        ghostScore: det.ghostScore,
        blurredDraws: motionState.motion.blurredDraws,
        shutFrames: motionState.fluid.shutFrames,
        pass: det.unblurredCount === 0 && det.ghostScore < 2.5,
      };
    };
    const b237 = await runFastScrollCheck('237', 'b-jets-237-fast-scroll.png');
    const b288 = await runFastScrollCheck('*288', 'b-jets-star288-fast-scroll.png');
    results.b_fast_scroll_237_288 = {
      pass: b237.pass && b288.pass,
      '237': b237,
      '*288': b288,
    };

    // (c) of & 2*32 (uhp, print=jets): empirical sharpness top-25% ROI vs center ROI & grade honesty
    const runUhpHonestyCheck = async (sigKey, shotName) => {
      await openView(page, targetUrl, `k=${encodeURIComponent(sigKey)}&chart=uhp&print=jets`, 1300);
      const img = await capturePaneRgba(pane2, shotPath(shotName));
      const topRoi = computeEmpiricalSharpness(img.rgba, img.width, img.height, { x0: 0.2, y0: 0.04, x1: 0.8, y1: 0.25 });
      const ctrRoi = computeEmpiricalSharpness(img.rgba, img.width, img.height, { x0: 0.25, y0: 0.375, x1: 0.75, y1: 0.625 });
      const fid = await page.evaluate(() => window.orbiflow.fidelity.get());
      const topToCenterHf = roundN(topRoi.hfRatio / Math.max(1e-4, ctrRoi.hfRatio), 3);
      const topToCenterGrad = roundN(topRoi.gradMean / Math.max(1e-5, ctrRoi.gradMean), 3);
      const topEdgeGrad = topRoi.gradMean / Math.max(1e-3, topRoi.activeEdgeFrac);
      const ctrEdgeGrad = ctrRoi.gradMean / Math.max(1e-3, ctrRoi.activeEdgeFrac);
      const topToCenterEdgeGrad = roundN(topEdgeGrad / Math.max(1e-5, ctrEdgeGrad), 3);
      const topCrisp = topRoi.lapMean / Math.max(1e-5, topRoi.gradMean);
      const ctrCrisp = ctrRoi.lapMean / Math.max(1e-5, ctrRoi.gradMean);
      const topToCenterCrisp = roundN(topCrisp / Math.max(1e-4, ctrCrisp), 3);
      const empiricallyBlurryTop = topToCenterEdgeGrad < 0.65 || topToCenterCrisp < 0.65;
      const honest = !empiricallyBlurryTop || fid.grade !== 'sharp';
      return {
        grade: fid.grade,
        ppt: fid.ppt ? roundN(fid.ppt, 3) : null,
        worstPpt: fid.worstPpt ? roundN(fid.worstPpt, 3) : null,
        dyeRes: fid.dyeRes,
        topRoi,
        ctrRoi,
        topToCenterGrad,
        topToCenterHf,
        topToCenterEdgeGrad,
        topToCenterCrisp,
        empiricallyBlurryTop,
        honest,
      };
    };
    const cOf = await runUhpHonestyCheck('of', 'c-uhp-of.png');
    const c232 = await runUhpHonestyCheck('2*32', 'c-uhp-2star32.png');
    results.c_uhp_of_2star32 = {
      pass: cOf.honest && c232.honest,
      of: cOf,
      '2*32': c232,
    };

    // (d) 3333 (disc, print=jets): desktop cold zoom-in latency + 1x vs 4x Draw brush ratio + phone 4x sharpness
    await openView(page, targetUrl, 'k=3333&chart=disc&print=jets', 1000);
    await page.evaluate(() => { window.orbiflow.sync.reset(); window.orbiflow.perf.reset(); window.orbiflow.fidelity.reset(); });
    const tZoom0 = Date.now();
    await page.evaluate(async () => {
      for (let i = 1; i <= 12; i++) {
        window.orbiflow.setZoom(1 + (3 * i) / 12);
        await new Promise((r) => requestAnimationFrame(r));
      }
    });
    await page.waitForTimeout(450);
    const coldZoomStats = await page.evaluate(() => ({
      wallMs: 0,
      sync: window.orbiflow.sync.get(),
      fid: window.orbiflow.fidelity.get(),
    }));
    coldZoomStats.wallMs = Date.now() - tZoom0;

    // 1x vs 4x Draw brush intensity ratio
    await openView(page, targetUrl, 'k=3333&chart=disc&print=jets', 900);
    await page.evaluate(() => window.orbiflow.setFluidMode('draw'));
    await page.waitForTimeout(250);
    const bDraw = await pane2.boundingBox();
    const base1x = await capturePaneRgba(pane2);
    await page.mouse.move(bDraw.x + bDraw.width * 0.42, bDraw.y + bDraw.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(bDraw.x + bDraw.width * 0.58, bDraw.y + bDraw.height * 0.5, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(150);
    const stroke1x = await capturePaneRgba(pane2, shotPath('d-3333-brush-1x.png'));

    await openView(page, targetUrl, 'k=3333&chart=disc&print=jets', 900);
    await page.evaluate(() => { window.orbiflow.setZoom(4); window.orbiflow.setFluidMode('draw'); });
    await page.waitForTimeout(400);
    const base4x = await capturePaneRgba(pane2);
    await page.mouse.move(bDraw.x + bDraw.width * 0.42, bDraw.y + bDraw.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(bDraw.x + bDraw.width * 0.58, bDraw.y + bDraw.height * 0.5, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(150);
    const stroke4x = await capturePaneRgba(pane2, shotPath('d-3333-brush-4x.png'));
    const brushNorm = computeBrushNormalization({ sig: '3333', chart: 'disc', W: 1280, H: 800, zoomLow: 1, zoomHigh: 4 });
    const strokeRatioRoi = measureBrushStrokeRatio(
      base1x.rgba,
      stroke1x.rgba,
      stroke4x.rgba,
      stroke4x.width,
      stroke4x.height,
      { x0: 0.36, y0: 0.43, x1: 0.64, y1: 0.57, base4: base4x.rgba },
    );

    // Phone 390x844@3x context for 3333 4x zoom sharpness (measure full stage so jets on periphery/side are sampled)
    const phoneCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 3,
      hasTouch: true,
      isMobile: true,
      colorScheme: 'dark',
    });
    const phonePage = await phoneCtx.newPage();
    phonePage.on('pageerror', (e) => pageErrors.push(e.message));
    await openView(phonePage, targetUrl, 'k=3333&chart=disc&print=jets', 1000);
    await phonePage.evaluate(() => window.orbiflow.setZoom(4));
    await phonePage.waitForTimeout(1000);
    const phonePane2 = phonePage.locator('#stage2');
    const phoneImg = await capturePaneRgba(phonePane2, shotPath('d-3333-phone-4x.png'));
    const phoneSharp = computeEmpiricalSharpness(phoneImg.rgba, phoneImg.width, phoneImg.height, { x0: 0.02, y0: 0.02, x1: 0.98, y1: 0.98 });
    const phoneFid = await phonePage.evaluate(() => window.orbiflow.fidelity.get());
    await phoneCtx.close();

    results.d_3333_phone_coldzoom_brush = {
      phone4x: {
        fidGrade: phoneFid.grade,
        ppt: phoneFid.ppt ? roundN(phoneFid.ppt, 3) : null,
        dyeRes: phoneFid.dyeRes,
        childActive: phoneFid.childActive,
        empirical: phoneSharp,
      },
      coldZoom: {
        skips: coldZoomStats.sync.skips,
        maxHandoverMs: roundN(coldZoomStats.sync.handoverMaxMs || 0, 2),
        pops: coldZoomStats.fid.pops,
        wallMs: coldZoomStats.wallMs,
      },
      brush: {
        ...brushNorm,
        peakRatio4xTo1x: strokeRatioRoi.peakRatio4xTo1x,
        meanRatio4xTo1x: strokeRatioRoi.meanRatio4xTo1x,
        areaRatio4xTo1x: strokeRatioRoi.areaRatio4xTo1x,
        stroke1x: strokeRatioRoi.stroke1x,
        stroke4x: strokeRatioRoi.stroke4x,
      },
    };

    // (e) *532 (globe, print=jets): 4x zoom sharpness + Play & drag skip count
    await openView(page, targetUrl, 'k=*532&chart=globe&print=jets', 1000);
    await page.evaluate(() => window.orbiflow.setZoom(4));
    await page.waitForTimeout(900);
    const img532 = await capturePaneRgba(pane2, shotPath('e-star532-globe-4x.png'));
    const sharp532 = computeEmpiricalSharpness(img532.rgba, img532.width, img532.height, { x0: 0.25, y0: 0.25, x1: 0.75, y1: 0.75 });
    const fid532 = await page.evaluate(() => window.orbiflow.fidelity.get());

    await page.evaluate(() => { window.orbiflow.sync.reset(); window.orbiflow.goOn(true); });
    await page.waitForTimeout(1400);
    const play532 = await page.evaluate(() => { const s = window.orbiflow.sync.get(); window.orbiflow.goOn(false); return s; });

    await page.evaluate(() => window.orbiflow.sync.reset());
    const b532 = await pane2.boundingBox();
    await page.mouse.move(b532.x + b532.width * 0.35, b532.y + b532.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(b532.x + b532.width * 0.65, b532.y + b532.height * 0.4, { steps: 20 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    const drag532 = await page.evaluate(() => window.orbiflow.sync.get());

    results.e_star532_globe = {
      zoom4x: { grade: fid532.grade, ppt: fid532.ppt ? roundN(fid532.ppt, 3) : null, dyeRes: fid532.dyeRes, empirical: sharp532 },
      playSkips: play532.skips,
      dragSkips: drag532.skips,
      playMaxHandoverMs: roundN(play532.handoverMaxMs || 0, 2),
      dragMaxHandoverMs: roundN(drag532.handoverMaxMs || 0, 2),
    };

    // (f) 22x & 4*2 (plane, print=jets): smooth 1x -> 6x zoom transition pops + max luma jump
    const runZoomPopCheck = async (sigKey, shotName) => {
      await openView(page, targetUrl, `k=${encodeURIComponent(sigKey)}&chart=plane&print=jets`, 900);
      await page.evaluate(() => window.orbiflow.fidelity.reset());
      let prevLuma = null;
      let maxLumaJump = 0;
      for (let i = 1; i <= 15; i++) {
        const z = 1 + (5 * i) / 15;
        await page.evaluate((zz) => window.orbiflow.setZoom(zz), z);
        await page.waitForTimeout(55);
        const img = await capturePaneRgba(pane2, i === 15 ? shotPath(shotName) : null);
        const sh = computeEmpiricalSharpness(img.rgba, img.width, img.height);
        if (prevLuma !== null) {
          const jump = Math.abs(sh.meanLuma - prevLuma);
          if (jump > maxLumaJump) maxLumaJump = jump;
        }
        prevLuma = sh.meanLuma;
      }
      await page.waitForTimeout(300);
      const fid = await page.evaluate(() => window.orbiflow.fidelity.get());
      return {
        pops: fid.pops,
        events: fid.events,
        maxLumaJump: roundN(maxLumaJump, 4),
        pass: fid.pops === 0 && maxLumaJump < 0.08,
      };
    };
    const f22x = await runZoomPopCheck('22x', 'f-plane-22x-zoom6x.png');
    const f4s2 = await runZoomPopCheck('4*2', 'f-plane-4star2-zoom6x.png');
    results.f_zoom_pop_22x_4star2 = {
      pass: f22x.pass && f4s2.pass,
      '22x': f22x,
      '4*2': f4s2,
    };

    // (g) *537 (disc, print=jets): 1x -> 4x zoom-in governor tier stability (no false drop to low/Tier 2)
    const tabCtx = await browser.newContext({
      viewport: { width: 820, height: 1180 },
      deviceScaleFactor: 2,
      hasTouch: true,
      colorScheme: 'dark',
    });
    const tabPage = await tabCtx.newPage();
    tabPage.on('pageerror', (e) => pageErrors.push(e.message));
    await openView(tabPage, targetUrl, 'k=*537&chart=disc&print=jets', 900);
    const tierBefore = await tabPage.evaluate(() => window.orbiflow.perf.tier());
    await tabPage.evaluate(async () => {
      for (let i = 1; i <= 16; i++) {
        window.orbiflow.setZoom(1 + (3 * i) / 16);
        await new Promise((r) => setTimeout(r, 50));
      }
    });
    await tabPage.waitForTimeout(500);
    const tierAfter = await tabPage.evaluate(() => ({
      tier: window.orbiflow.perf.tier(),
      quality: window.orbiflow.state().quality,
    }));
    await tabCtx.close();
    results.g_star537_governor = {
      pass: tierAfter.tier.tier < 2 && tierAfter.quality !== 'low',
      beforeTier: tierBefore.tier,
      afterTier: tierAfter.tier.tier,
      afterReason: tierAfter.tier.reason,
      afterQuality: tierAfter.quality,
    };

    // (h) oooo (Surface 3D view): capture gl3 frame / read handle geometry metrics for 4-handle symmetry
    await openView(page, targetUrl, 'k=oooo&tab=surface', 1200);
    const pane3 = page.locator('#stage3');
    const imgOooo = await capturePaneRgba(pane3, shotPath('h-oooo-surface.png'));
    const ooooMetrics = await page.evaluate(() => {
      const st = window.orbiflow.stage;
      const pose = st && st.pose;
      if (!pose) return { ok: false, reason: 'no stage.pose' };
      const tubes = (pose.tubes || []).map((t) => {
        const pts = t.path || [];
        let len = 0;
        for (let i = 1; i < pts.length; i++) {
          len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
        }
        const p0 = pts[0] || [0, 0, 0];
        const p1 = pts[pts.length - 1] || [0, 0, 0];
        return {
          len,
          rMid: pts.length ? Math.hypot(pts[Math.floor(pts.length / 2)][0], pts[Math.floor(pts.length / 2)][1], pts[Math.floor(pts.length / 2)][2]) : 0,
          span: Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]),
        };
      });
      return { ok: true, pieceCount: (pose.pieces || []).length, tubeCount: tubes.length, tubes };
    });
    let symmetrySpread = 0;
    if (ooooMetrics.ok && ooooMetrics.tubes.length === 4) {
      const lens = ooooMetrics.tubes.map((t) => t.len);
      const mean = lens.reduce((a, b) => a + b, 0) / lens.length;
      symmetrySpread = roundN((Math.max(...lens) - Math.min(...lens)) / Math.max(1e-6, mean), 4);
    }
    results.h_oooo_surface = {
      pass: ooooMetrics.ok && ooooMetrics.tubeCount === 4 && symmetrySpread < 0.05,
      tubeCount: ooooMetrics.tubeCount || 0,
      pieceCount: ooooMetrics.pieceCount || 0,
      symmetrySpread,
      surfaceLuma: computeEmpiricalSharpness(imgOooo.rgba, imgOooo.width, imgOooo.height).meanLuma,
    };

    // (i) Top-bar #fps-c pixel width shift when changing 60 Hz <-> 120 Hz and 0 <-> 99 skips
    await openView(page, targetUrl, 'k=3333&chart=disc&print=jets', 600);
    const measureFpsWidth = async (asObj) => page.evaluate((as) => {
      const fit = window.orbiflow.sync.paintAs(as);
      const c = document.getElementById('fps-c');
      const btn = document.getElementById('fps-meter');
      const ctx = c.getContext('2d');
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let maxX = 0;
      for (let x = c.width - 1; x >= 0; x--) {
        let hit = false;
        for (let y = 0; y < c.height; y++) {
          if (d[(y * c.width + x) * 4 + 3] > 12) { hit = true; break; }
        }
        if (hit) { maxX = x + 1; break; }
      }
      const tabVar = btn ? getComputedStyle(btn).getPropertyValue('--fps-tab').trim() : '';
      return { inkMaxX: maxX, tabVar, cssPx: fit.px };
    }, asObj);

    const w60_0 = await measureFpsWidth({ fps: '60', hz: '60', skips: '0 skips', pops: '0 pops', grade: 'sharp' });
    const w120_0 = await measureFpsWidth({ fps: '60', hz: '120', skips: '0 skips', pops: '0 pops', grade: 'sharp' });
    const w60_99 = await measureFpsWidth({ fps: '60', hz: '60', skips: '99 skips', pops: '0 pops', grade: 'sharp' });
    const hzShiftPx = Math.abs(w120_0.inkMaxX - w60_0.inkMaxX);
    const skipsShiftPx = Math.abs(w60_99.inkMaxX - w60_0.inkMaxX);
    results.i_topbar_jitter = {
      pass: hzShiftPx === 0 && skipsShiftPx === 0,
      w60_0,
      w120_0,
      w60_99,
      hzShiftPx,
      skipsShiftPx,
    };

    return {
      url: targetUrl,
      pageErrors,
      results,
    };
  } finally {
    await browser.close();
    if (srv) {
      srv.server.closeAllConnections?.();
      await new Promise((r) => srv.server.close(r));
    }
  }
}

// ---- Telemetry Mode (--telemetry) ----

export async function runTelemetryAudit(api = DEFAULT_API, limit = 200) {
  const cleanApi = api.replace(/\/+$/, '');
  const res = await fetch(`${cleanApi}/api/episodes?limit=${limit}`);
  if (!res.ok) throw new Error(`Telemetry API HTTP ${res.status}`);
  const data = await res.json();
  const episodes = Array.isArray(data.episodes) ? data.episodes : [];
  return {
    totalStored: data.total ?? episodes.length,
    fetched: episodes.length,
    summary: summarizeTelemetryEpisodes(episodes),
  };
}

// ---- CLI ----

function parseArgs(argv) {
  const out = {
    analytic: false,
    live: false,
    telemetry: false,
    url: '',
    html: '',
    json: '',
    screenshots: '',
    api: DEFAULT_API,
    limit: 200,
    headed: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--analytic') out.analytic = true;
    else if (a === '--live') out.live = true;
    else if (a === '--telemetry') out.telemetry = true;
    else if (a === '--url') out.url = argv[++i] || '';
    else if (a === '--html') out.html = argv[++i] || '';
    else if (a === '--json') out.json = argv[++i] || '';
    else if (a === '--screenshots') out.screenshots = argv[++i] || '';
    else if (a === '--api') out.api = argv[++i] || DEFAULT_API;
    else if (a === '--limit') out.limit = Math.max(1, parseInt(argv[++i] || '200', 10) || 200);
    else if (a === '--headed') out.headed = true;
    else if (a === '-h' || a === '--help') {
      console.log('Usage: node tools/perceptual-audit.mjs [--analytic] [--live] [--telemetry] [--url URL] [--html PATH] [--json PATH] [--screenshots DIR] [--api URL] [--limit N] [--headed]');
      process.exit(0);
    }
  }
  if (!out.analytic && !out.live && !out.telemetry) out.analytic = true;
  return out;
}

function printAnalyticSummary(rep) {
  console.log(`\n=== ANALYTIC JACOBIAN SWEEP (${rep.orbifoldCount} orbifolds, ${rep.totalCombinations} combinations) ===`);
  console.log(`Grades (physical worstPpt): sharp=${rep.counts.sharp}  soft=${rep.counts.soft}  blurry=${rep.counts.blurry}  | center-sharp-but-worst-blurry=${rep.dishonestCenterSharpCount}`);
  if (rep.cssCounts) {
    console.log(`Grades (CSS worstPpt/dpr):  sharp=${rep.cssCounts.sharp}  soft=${rep.cssCounts.soft}  blurry=${rep.cssCounts.blurry}`);
  }
  console.log('By viewport & zoom:');
  for (const [k, v] of Object.entries(rep.viewportZoomSummary)) {
    console.log(`  ${k.padEnd(14)} total=${String(v.total).padStart(4)}  sharp=${String(v.sharp).padStart(4)}  soft=${String(v.soft).padStart(4)}  blurry=${String(v.blurry).padStart(4)}  p95_worst=${v.p95WorstPpt}`);
  }
  console.log('By chart:');
  for (const [k, v] of Object.entries(rep.chartSummary)) {
    console.log(`  ${k.padEnd(10)} total=${String(v.total).padStart(4)}  sharp=${String(v.sharp).padStart(4)}  soft=${String(v.soft).padStart(4)}  blurry=${String(v.blurry).padStart(4)}  p50=${v.p50WorstPpt}  p95=${v.p95WorstPpt}  max=${v.maxWorstPpt}`);
  }
  console.log('Top 12 worst offenders:');
  for (const r of rep.worstOffenders.slice(0, 12)) {
    console.log(`  ${r.ascii.padEnd(9)} ${r.chart.padEnd(9)} ${r.viewport.padEnd(8)} ${r.zoom}x  dye=${String(r.dyeRes).padStart(4)}  center=${String(r.centerPpt).padStart(6)} (${r.centerGrade})  worst=${String(r.worstPpt).padStart(6)} (${r.worstGrade})`);
  }
}

function printLiveSummary(rep) {
  console.log(`\n=== LIVE CHROME METAL AUDIT (${rep.url}) ===`);
  if (rep.pageErrors.length) console.log(`Page errors (${rep.pageErrors.length}):`, rep.pageErrors);
  for (const [k, v] of Object.entries(rep.results)) {
    console.log(`- ${k}:`, JSON.stringify(v));
  }
}

function printTelemetrySummary(rep) {
  const s = rep.summary;
  console.log(`\n=== LIVE TELEMETRY SUMMARY (${rep.fetched} of ${rep.totalStored} episodes, ${s.totalSkips} skips in ${s.totalFrames} frames = ${s.overallSkipRatePct}%) ===`);
  console.log('By device:');
  for (const d of s.devices) console.log(`  ${d.device.padEnd(56)} skips=${String(d.skips).padStart(5)}  frames=${String(d.frames).padStart(6)}  rate=${d.skipRatePct}%`);
  console.log('By action:');
  for (const a of s.actions) console.log(`  ${a.action.padEnd(16)} skips=${String(a.skips).padStart(5)}  frames=${String(a.frames).padStart(6)}  rate=${a.skipRatePct}%`);
  console.log('By cause:');
  for (const c of s.causes) console.log(`  ${c.cause.padEnd(16)} ${c.count}`);
  console.log('Top views (sig|chart|print):');
  for (const v of s.views.slice(0, 12)) console.log(`  ${v.view.padEnd(24)} skips=${String(v.skips).padStart(5)}  rate=${v.skipRatePct}%`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const fullReport = {};

  if (opts.analytic) {
    const rep = runAnalyticSweep();
    printAnalyticSummary(rep);
    fullReport.analytic = { ...rep, rows: opts.json ? rep.rows : undefined };
  }
  if (opts.live) {
    const rep = await runLiveAudit(opts);
    printLiveSummary(rep);
    fullReport.live = rep;
  }
  if (opts.telemetry) {
    const rep = await runTelemetryAudit(opts.api, opts.limit);
    printTelemetrySummary(rep);
    fullReport.telemetry = rep;
  }

  if (opts.json) {
    const outPath = path.resolve(opts.json);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(fullReport, null, 2));
    console.log(`\nWrote JSON report: ${outPath}`);
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain && !process.env.NODE_TEST_CONTEXT) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
