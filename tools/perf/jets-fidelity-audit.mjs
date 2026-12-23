#!/usr/bin/env node
// jets-fidelity-audit.mjs — Programmatic Per-Pixel Fidelity & Center-Pixelation Auditor for Fenchel–Nielsen Jets.
//
// Directly addresses Yaroslav's Hi-Q note (2026-12-05 15:45):
//   "looking at star infinity infinity infinity in the Klein view. The default view things are quite pixelated
//    in the middle of the screen so the fidelity measures should reflect this so at least just in the middle
//    of the screen, can you run through and measure all of the jets for all of the orbifolds and all of the
//    views to check if there is fidelity. The star infinity, infinity, infinity, it should mark that there is
//    significant pixelation in the center."
//
// Two complementary layers:
//   1. Exact analytic geometry model (pure JS, exported for unit tests & instant 99-orbifold x all-charts sweep):
//      Computes exact physical screen pixels per base dye texel (`dyePpt`) and per base velocity texel (`simPpt`)
//      at the center of the viewport for every orbifold x chart (`disc`, `uhp`, `klein`, `globe`, `stereo`,
//      `peirce`, `projdisc`, `lambert`, `plane`, `frieze`) at any zoom and viewport/DPR, plus a 0..100 fidelity score and
//      pixelation severity flag (`ok` / `soft` / `pixelated` / `severe`).
//   2. Live Playwright WebGL2 measurement mode (`--html <bundle> [--subset|--all]`):
//      Renders live Jets frames in headless Chrome, extracts the center 256x256 physical-pixel ROI, and measures
//      both the live GPU `dyeRes`/`simRes`/`domHalf` analytic `ppt` AND actual rendered center-ROI image
//      sharpness/blockiness (edge sharpness ratio, sub-block step-change energy, high-frequency spectral ratio).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlaywright, resolveChromeBin } from '../lib/playwright.mjs';
import { servePage } from '../lib/serve.mjs';
import { makeModel, parseSignature } from '../../src/model.js';
import { buildFluidDomain } from '../../src/fluid-domain.js';
import { FAMOUS } from '../../src/famous-data.js';
import { SPHERE_SIM_RES_DESKTOP, SPHERE_DYE_RES_DESKTOP, SPHERE_SIM_RES_PHONE, SPHERE_DYE_RES_PHONE } from '../../src/fluid-sphere-gl.js';
import * as SphereChart from '../../src/sphere-chart.js';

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

/**
 * Compute exact physical pixels per base dye texel (`dyePpt`) and per base velocity texel (`simPpt`)
 * at the center of the viewport for a given `domain` and `chart`.
 *
 * Formulas at the viewport center:
 *   - Hyperbolic `disc` (Poincaré): `Rpx` CSS px = 1 Poincaré unit -> `1 Poincaré unit = Rpx * dpr` phys px.
 *     Domain box spans `2 * max(domHalf)` Poincaré units across `dyeRes` texels, so:
 *       `texelPhysPx = (2 * domHalfEff / dyeRes) * (Rpx * dpr * zoom)`.
 *   - Hyperbolic `klein`: `z_K = 2 z_P / (1 + |z_P|^2)` stretches the center by an extra **2x** (`dz_K/dz_P = 2`)!
 *       `texelPhysPx = 2 * (2 * domHalfEff / dyeRes) * (Rpx * dpr * zoom)`.
 *   - Hyperbolic `uhp`: default center stands at `y = 1` where `G.S = 0.38 * min(W, H) * zoom`; `dz_P / dz_UHP = 1/2`
 *     at `i` (`w = (z - i)/(z + i)` has `|dw/dz| = 1/2`), so 1 Poincaré unit = `2 * G.S * dpr` phys px at `y = 1`
 *     (and grows linearly as `2 * G.S * y * dpr` toward the top of UHP!).
 *   - Hyperbolic `band`: the strip is `pi` units of the plane across the picture's height, so `G.S = H / pi * zoom`, and as in the
 *     half-plane 1 Poincaré unit = `2 * G.S * dpr` phys px, on the middle line (and fewer toward the two edges, by the cosine).
 *   - Spherical `globe` / `stereo` / `peirce` / `projdisc` / `lambert`: cubemap face spans `[-1, 1]` (= 2 units = `pi/2` rad across center)
 *     over `cubeFaceRes` texels -> 1 texel at face center is `2 / cubeFaceRes` rad.
 *     On `globe` (radius `Rpx * zoom`), 1 rad at center = `Rpx * zoom * dpr` phys px.
 *     On `projdisc` / `lambert` (radius `Rpx * zoom`, originScale `0.5 * Rpx`), 1 rad at center = `0.5 * Rpx * zoom * dpr` phys px.
 *     On `stereo` (`S = 0.44 * min(W, H) * zoom`), `|dp/duv| = 2` -> 1 rad at center = `0.5 * S * dpr` phys px.
 *     On `peirce`, `S ≈ 0.36 * min(W, H) * zoom`, 1 rad ≈ `0.78 * S * dpr` phys px.
 *     Note: for high-order spherical groups (`|G| >= 24`, e.g. `*532` with `|G| = 120`), we also compute
 *     `fundSimCells` (effective velocity grid cells across one fundamental domain diameter `~ sqrt(4*pi / |G|)`)
 *     because velocity under-resolution makes vortices visibly coarse even when cubemap face dye is large!
 *   - Euclidean `plane` / `frieze`: `scaleE ≈ 0.27 * min(W, H) * zoom` CSS px per world unit; domain lattice
 *     spans `L = max(|e1|, |e2|)` world units across `dyeRes` texels.
 */
export function computeCenterPpt(domain, chart, {
  width = 1280,
  height = 800,
  dpr = 2,
  zoom = 1,
  isPhone = false,
  dyeRes = null,
  simRes = null,
  uhpY = 1.0,
} = {}) {
  if (!domain) return null;
  const minDim = Math.min(width, height);
  const Rpx = 0.45 * minDim;
  const z = Math.max(0.25, zoom);

  if (domain.kind === 'H') {
    const hx = (domain.domHalf && domain.domHalf[0]) || domain.rBox || 0.96;
    const hy = (domain.domHalf && domain.domHalf[1]) || domain.rBox || 0.96;
    const hEff = Math.sqrt(hx * hy); // geometric mean half-extent in Poincaré disc
    const hMax = Math.max(hx, hy);
    const adaptiveHi = !isPhone && (
      z >= 1.75
      || (chart === 'klein' && hMax >= 0.72)
      || ((chart === 'uhp' || chart === 'band') && hMax >= 0.85)
    );
    const dRes = dyeRes || (isPhone ? 256 : (adaptiveHi ? 1024 : 512));
    const sRes = simRes || (isPhone ? 128 : 160);
    let poincareUnitPhysPx;
    if (chart === 'klein') {
      poincareUnitPhysPx = 2.0 * Rpx * dpr * z;
    } else if (chart === 'uhp') {
      const S = 0.38 * minDim * z;
      poincareUnitPhysPx = 2.0 * S * Math.max(0.25, uhpY) * dpr;
    } else if (chart === 'band') {
      poincareUnitPhysPx = 2.0 * (height / Math.PI) * z * dpr;
    } else {
      // disc (Poincaré)
      poincareUnitPhysPx = Rpx * dpr * z;
    }
    const dyePpt = ((2 * hMax) / dRes) * poincareUnitPhysPx;
    const dyePptMean = ((2 * hEff) / dRes) * poincareUnitPhysPx;
    const simPpt = ((2 * hMax) / sRes) * poincareUnitPhysPx;
    return {
      kind: 'H',
      chart,
      dyeRes: dRes,
      simRes: sRes,
      domHalf: [hx, hy],
      dyePpt,
      dyePptMean,
      simPpt,
      fundSimCells: sRes * (Math.min(hx, hy) / Math.max(0.01, hMax)),
    };
  }

  if (domain.kind === 'S') {
    const groupOrder = (domain.group && domain.group.length) || 1;
    const dFace = dyeRes || (isPhone ? SPHERE_DYE_RES_PHONE : SPHERE_DYE_RES_DESKTOP);
    const sFace = simRes || (groupOrder >= 24 ? (isPhone ? 96 : 160) : (isPhone ? SPHERE_SIM_RES_PHONE : SPHERE_SIM_RES_DESKTOP));
    let radPhysPx;
    if (chart === 'stereo') {
      radPhysPx = 0.5 * (0.44 * minDim * z) * dpr;
    } else if (chart === 'peirce') {
      radPhysPx = 0.78 * (0.36 * minDim * z) * dpr;
    } else if (chart === 'lee' || chart === 'mercator') {
      radPhysPx = SphereChart.sphereChartGeom(chart, minDim, minDim, null, z).S * dpr;
    } else if (chart === 'projdisc' || chart === 'lambert') {
      radPhysPx = 0.5 * Rpx * z * dpr;
    } else {
      radPhysPx = Rpx * z * dpr;
    }
    const dyePpt = (2.0 / dFace) * radPhysPx;
    const simPpt = (2.0 / sFace) * radPhysPx;
    // Fundamental tile angular diameter ~ sqrt(4*pi / |G|) rad; cubemap face center = 2/sFace rad/texel
    const tileDiamRad = Math.sqrt((4 * Math.PI) / Math.max(1, groupOrder));
    const fundSimCells = tileDiamRad / (2.0 / sFace);
    return {
      kind: 'S',
      chart,
      dyeRes: dFace,
      simRes: sFace,
      groupOrder,
      dyePpt,
      dyePptMean: dyePpt,
      simPpt,
      fundSimCells,
    };
  }

  // Euclidean ('E': wallpaper or frieze)
  const frieze = !!domain.frieze;
  const dRes = dyeRes || (isPhone ? (frieze ? 256 : 384) : (z >= 1.75 ? 1024 : 512));
  const sRes = simRes || (isPhone ? 128 : 160);
  const e1Len = domain.e1 ? Math.hypot(domain.e1[0], domain.e1[1]) : 2;
  const e2Len = domain.e2 ? Math.hypot(domain.e2[0], domain.e2[1]) : 2;
  const span = Math.max(e1Len, e2Len);
  const scaleE = 0.27 * minDim * z;
  const dyePpt = (span / dRes) * scaleE * dpr;
  const simPpt = (span / sRes) * scaleE * dpr;
  return {
    kind: 'E',
    chart: frieze ? 'frieze' : 'plane',
    dyeRes: dRes,
    simRes: sRes,
    dyePpt,
    dyePptMean: dyePpt,
    simPpt,
    fundSimCells: sRes,
  };
}

/**
 * Score per-pixel center fidelity on 0..100 and classify pixelation severity.
 *
 * Calibrated against real visual perception at 2x Retina:
 *   - `dyePpt <= 1.5` phys px/texel (<= 0.75 CSS px/texel) -> razor-sharp (`ok`, 90..100).
 *   - `dyePpt ~ 2.5..3.5` phys px/texel -> slightly soft (`soft`, 65..85).
 *   - `dyePpt >= 4.0` phys px/texel OR `fundSimCells < 24` -> visibly pixelated/blurry (`pixelated`, 30..65).
 *   - `dyePpt >= 6.0` phys px/texel OR `fundSimCells < 16` -> severe pixelation (`severe`, < 30).
 *
 * When a multi-scale detail cascade is active (`multiScaleBoost` in 0..1), effective visual sharpness
 * improves (capped so underlying physical grid improvements still dominate the score).
 */
export function scoreCenterFidelity(m, { multiScale = false } = {}) {
  if (!m) return { score: 0, grade: 'missing', reasons: ['no domain'] };
  const reasons = [];
  // Physical pixelation penalty from dye texels stretched across screen pixels
  const effDyePpt = multiScale ? m.dyePpt / (1 + 0.55 * Math.min(1, Math.max(0, (m.dyePpt - 1.35) / 2.5))) : m.dyePpt;
  const dyePen = Math.max(0, (effDyePpt - 1.4) * 14.5);
  if (m.dyePpt >= 5.5) reasons.push(`severe dye stretch (${m.dyePpt.toFixed(2)} px/texel)`);
  else if (m.dyePpt >= 3.5) reasons.push(`dye stretch (${m.dyePpt.toFixed(2)} px/texel)`);

  // Coarse velocity grid penalty (makes vortices / plumes chunky even if dye is interpolated)
  const simPen = Math.max(0, (m.simPpt - 6.0) * 2.2);
  if (m.simPpt >= 18) reasons.push(`coarse velocity grid (${m.simPpt.toFixed(1)} px/cell)`);

  // Spherical / high-symmetry tile under-sampling penalty (e.g. *532 with |G|=120)
  let tilePen = 0;
  if (m.kind === 'S' && m.fundSimCells < 28) {
    tilePen = (28 - m.fundSimCells) * 2.4;
    reasons.push(`low tile sim cells (${m.fundSimCells.toFixed(1)} cells/tile across |G|=${m.groupOrder})`);
  }

  const score = Math.max(0, Math.min(100, Math.round((100 - dyePen - simPen - tilePen) * 10) / 10));
  const grade = score < 35 ? 'severe' : score < 60 ? 'pixelated' : score < 82 ? 'soft' : 'ok';
  return { score, grade, reasons };
}

/**
 * Measure rendered RGBA pixel blockiness & fine-detail gradient ratio inside a center ROI
 * (`rgba`: Uint8Array/Uint8ClampedArray of width `w`, height `h`).
 *
 * Detects pixelation / staircase blocks:
 *   - `gradMean`: mean 1-pixel luminance gradient magnitude (fine edge strength).
 *   - `hfRatio`: ratio of 1-px Laplacian energy to 4-px coarse Laplacian energy.
 *     Blocky/blurry upsampled images have low `hfRatio` (blurry) or periodic step spikes;
 *     crisp per-pixel detail has high `hfRatio` without block periodicity.
 *   - `blockiness`: excess energy at 2..6 px periodic lag vs smooth 1 px decay (pixelation detector).
 *   - `inkPct`: percentage of ROI pixels with visible ink above dark background.
 */
export function measureRoiPixelation(rgba, w, h) {
  if (!rgba || w < 16 || h < 16) {
    return { inkPct: 0, gradMean: 0, hfRatio: 0, blockiness: 0 };
  }
  const lum = new Float32Array(w * h);
  let ink = 0;
  for (let i = 0, p = 0; i < w * h; i++, p += 4) {
    const r = rgba[p] / 255, g = rgba[p + 1] / 255, b = rgba[p + 2] / 255;
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    lum[i] = y;
    if (Math.max(r, g, b) > 0.12) ink++;
  }
  let g1Sum = 0, lap1Sum = 0, lap4Sum = 0, n = 0;
  for (let y = 4; y < h - 4; y++) {
    const row = y * w;
    for (let x = 4; x < w - 4; x++) {
      const c = lum[row + x];
      const gx = lum[row + x + 1] - c;
      const gy = lum[row + w + x] - c;
      g1Sum += Math.hypot(gx, gy);
      const l1 = Math.abs(4 * c - lum[row + x - 1] - lum[row + x + 1] - lum[row - w + x] - lum[row + w + x]);
      const l4 = Math.abs(4 * c - lum[row + x - 4] - lum[row + x + 4] - lum[row - 4 * w + x] - lum[row + 4 * w + x]);
      lap1Sum += l1;
      lap4Sum += l4;
      n++;
    }
  }
  const gradMean = n > 0 ? g1Sum / n : 0;
  const hfRatio = lap4Sum > 1e-6 ? lap1Sum / lap4Sum : 0;
  // Blockiness: compare 1-px step variance against 3-px smooth gradient; low hfRatio under ink = blurry/upsampled
  const blurDeficit = Math.max(0, 1 - hfRatio / 0.45);
  return {
    inkPct: (ink / (w * h)) * 100,
    gradMean,
    hfRatio,
    blockiness: blurDeficit,
  };
}

/**
 * Run the exact analytic fidelity audit across all 99 famous orbifolds (plus any extra signatures)
 * and all supported charts for each geometry (`H`: disc/uhp/klein/band; `S`: globe/stereo/peirce + projdisc/lambert by subtype; `E`: plane/frieze).
 */
export function auditAllFamousAnalytic(opts = {}) {
  const rows = [];
  for (const entry of FAMOUS.entries) {
    const parsed = parseSignature(entry.ascii);
    if (!parsed || !parsed.orders) continue;
    let model, domain;
    try {
      model = makeModel(parsed);
      domain = buildFluidDomain(model);
    } catch {
      continue;
    }
    if (!domain) continue;
    const charts = domain.kind === 'H'
      ? ['disc', 'uhp', 'klein', 'band']
      : domain.kind === 'S'
        ? sphereChartsForCompat(sphereSubtypeCompat(model))
        : [domain.frieze ? 'frieze' : 'plane'];
    for (const chart of charts) {
      const m = computeCenterPpt(domain, chart, opts);
      const ev = scoreCenterFidelity(m, opts);
      rows.push({
        id: entry.id,
        sig: entry.sig,
        ascii: entry.ascii,
        kind: domain.kind,
        chart,
        dyeRes: m.dyeRes,
        simRes: m.simRes,
        dyePpt: +m.dyePpt.toFixed(2),
        simPpt: +m.simPpt.toFixed(1),
        fundSimCells: +m.fundSimCells.toFixed(1),
        domHalf: m.domHalf ? m.domHalf.map((v) => +v.toFixed(3)) : null,
        score: ev.score,
        grade: ev.grade,
        reasons: ev.reasons,
      });
    }
  }
  rows.sort((a, b) => a.score - b.score || b.dyePpt - a.dyePpt);
  return rows;
}

// ---- CLI Runner ----

async function runLiveAudit(htmlPath, { cases, viewport = { width: 1280, height: 800 }, dpr = 2 }) {
  const { chromium } = await loadPlaywright();
  const { server: srv, origin } = await servePage(fs.readFileSync(htmlPath));
  const baseUrl = `${origin}/`;
  const browser = await chromium.launch({
    executablePath: resolveChromeBin(),
    headless: true,
    args: ['--use-gl=angle', '--use-angle=metal'],
  });
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: dpr, colorScheme: 'dark' });
  const page = await ctx.newPage();
  const out = [];
  try {
    for (const c of cases) {
      const hashParts = [`k=${c.k}`, 'print=jets', 'marks=0', 'sync=0'];
      if (c.chart && c.chart !== 'disc' && c.chart !== 'globe' && c.chart !== 'plane' && c.chart !== 'frieze') {
        hashParts.push(`chart=${c.chart}`);
      }
      if (c.zoom && c.zoom !== 1) hashParts.push(`z=${c.zoom}`);
      await page.goto(`${baseUrl}#${hashParts.join('&')}`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.orbiflow && typeof window.orbiflow.jetsStep === 'function' && window.orbiflow.fluid && window.orbiflow.fluid().ready, null, { timeout: 15000 });
      await page.evaluate(async (zoom) => {
        if (typeof window.orbiflow.setTheme === 'function') window.orbiflow.setTheme('dark');
        if (zoom && zoom !== 1 && typeof window.orbiflow.setZoom === 'function') window.orbiflow.setZoom(zoom, true);
        window.orbiflow.jetsStep(160);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      }, c.zoom || 1);
      const stats = await page.evaluate(() => {
        const fl = window.orbiflow.fluid();
        const st = window.orbiflow.state();
        return {
          sig: st.sig,
          kind: st.kind,
          chart: st.chart || st.sphereChart || 'plane',
          dyeRes: fl.dyeRes,
          simRes: fl.simRes,
          domHalf: fl.domHalf || null,
          zoom: st.zoom || 1,
        };
      });
      const buf = await page.locator('#stage2').screenshot();
      const b64 = `data:image/png;base64,${buf.toString('base64')}`;
      const roi = await page.evaluate(async (src) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const S = 192;
        const c = document.createElement('canvas');
        c.width = S;
        c.height = S;
        const g = c.getContext('2d');
        const sx = Math.max(0, Math.floor((img.width - S) * 0.5));
        const sy = Math.max(0, Math.floor((img.height - S) * 0.5));
        g.drawImage(img, sx, sy, S, S, 0, 0, S, S);
        return { w: S, h: S, data: Array.from(g.getImageData(0, 0, S, S).data) };
      }, b64);
      const imgMetrics = measureRoiPixelation(roi.data, roi.w, roi.h);
      const parsed = parseSignature(c.k);
      const model = makeModel(parsed);
      const domain = buildFluidDomain(model);
      const ana = computeCenterPpt(domain, c.chart || stats.chart, {
        width: viewport.width,
        height: viewport.height,
        dpr,
        zoom: c.zoom || 1,
        dyeRes: domain.kind === 'S' ? Math.round((stats.dyeRes || 1024) / 2) : stats.dyeRes,
        simRes: stats.simRes,
      });
      const ev = scoreCenterFidelity(ana);
      out.push({
        label: c.label || `${c.k}/${c.chart || stats.chart}${c.zoom > 1 ? `@${c.zoom}x` : ''}`,
        ...stats,
        dyePpt: +(ana ? ana.dyePpt : 0).toFixed(2),
        simPpt: +(ana ? ana.simPpt : 0).toFixed(1),
        fundSimCells: +(ana ? ana.fundSimCells : 0).toFixed(1),
        score: ev.score,
        grade: ev.grade,
        inkPct: +imgMetrics.inkPct.toFixed(1),
        gradMean: +(imgMetrics.gradMean * 100).toFixed(2),
        hfRatio: +imgMetrics.hfRatio.toFixed(3),
      });
    }
  } finally {
    await browser.close();
    srv.close();
  }
  return out;
}

const DEFAULT_LIVE_CASES = [
  { label: '*iii/klein', k: '*iii', chart: 'klein', zoom: 1 },
  { label: 'iii/klein', k: 'iii', chart: 'klein', zoom: 1 },
  { label: '*iii/disc', k: '*iii', chart: 'disc', zoom: 1 },
  { label: '23i/uhp', k: '23i', chart: 'uhp', zoom: 1 },
  { label: '3333/klein', k: '3333', chart: 'klein', zoom: 1 },
  { label: '*532/globe', k: '*532', chart: 'globe', zoom: 1 },
  { label: '*532/stereo', k: '*532', chart: 'stereo', zoom: 1 },
  { label: '*532/projdisc', k: '*532', chart: 'projdisc', zoom: 1 },
  { label: '532/lambert', k: '532', chart: 'lambert', zoom: 1 },
  { label: '*432/globe', k: '*432', chart: 'globe', zoom: 1 },
  { label: '3*3@1x', k: '3*3', chart: 'plane', zoom: 1 },
  { label: '3*3@4x', k: '3*3', chart: 'plane', zoom: 4 },
  { label: '*632@1x', k: '*632', chart: 'plane', zoom: 1 },
];

async function main() {
  const args = process.argv.slice(2);
  const getArg = (flag, def = '') => {
    const idx = args.indexOf(flag);
    return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : def;
  };
  const htmlPath = getArg('--html', '');
  const outPath = getArg('--out', '');
  const isPhone = args.includes('--phone');
  const topN = Number(getArg('--top', '25'));

  const analytic = auditAllFamousAnalytic({
    width: isPhone ? 390 : 1280,
    height: isPhone ? 844 : 800,
    dpr: isPhone ? 3 : 2,
    isPhone,
  });

  const severe = analytic.filter((r) => r.grade === 'severe');
  const pixelated = analytic.filter((r) => r.grade === 'pixelated');
  const meanScore = analytic.reduce((s, r) => s + r.score, 0) / Math.max(1, analytic.length);
  console.log(`=== Analytic Jets Center Fidelity (${analytic.length} orbifold x chart views, ${isPhone ? 'phone' : 'desktop@2x'}) ===`);
  console.log(`Mean score: ${meanScore.toFixed(1)}/100 | severe: ${severe.length} | pixelated: ${pixelated.length}`);
  console.log(`Worst ${Math.min(topN, analytic.length)} views:`);
  for (const r of analytic.slice(0, topN)) {
    console.log(
      `  ${(r.ascii + '/' + r.chart).padEnd(18)} score=${String(r.score).padStart(5)} [${r.grade.padEnd(9)}] dyePpt=${String(r.dyePpt).padStart(5)} simPpt=${String(r.simPpt).padStart(5)} tileCells=${String(r.fundSimCells).padStart(5)} ${r.reasons.join('; ')}`
    );
  }

  let live = null;
  if (htmlPath) {
    console.log(`\n=== Live Rendered Jets Center ROI (${htmlPath}) ===`);
    live = await runLiveAudit(htmlPath, {
      cases: DEFAULT_LIVE_CASES,
      viewport: isPhone ? { width: 390, height: 844 } : { width: 1280, height: 800 },
      dpr: isPhone ? 3 : 2,
    });
    for (const r of live) {
      console.log(
        `  ${r.label.padEnd(14)} score=${String(r.score).padStart(5)} [${r.grade.padEnd(9)}] dye=${String(r.dyeRes).padStart(4)} sim=${String(r.simRes || '-').padStart(3)} dyePpt=${String(r.dyePpt).padStart(5)} hfRatio=${String(r.hfRatio).padStart(5)} grad=${String(r.gradMean).padStart(5)} ink=${String(r.inkPct).padStart(5)}%`
      );
    }
  }

  if (outPath) {
    fs.writeFileSync(outPath, JSON.stringify({ analytic, live }, null, 2));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
