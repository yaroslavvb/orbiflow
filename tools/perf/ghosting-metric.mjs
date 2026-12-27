#!/usr/bin/env node
// ghosting-metric.mjs — Programmatic Scrolling-Fidelity & Perceptual Ghosting Metric for Fenchel–Nielsen.
//
// Directly measures bright-line multi-imprint ghosting, intra-frame comb ripple, and perceptual
// retinal persistence error across spherical, hyperbolic, and Euclidean fast scrolling (including
// bright white mirror lines, pebbles, commas, and Jets fluid).
//
// Model:
//   - Converts rendered sRGB frames to physical linear light (IEC 61966-2-1).
//   - Extracts full luminance `lum` (Rec. 709) and achromatic bright-white signal `white = min(R, G, B)`
//     which isolates bright white mirror lines from saturated colored ribbons.
//   - Integrates consecutive 60 Hz sample-and-hold frames through a Kelly–Watson human visual temporal
//     impulse response (tau0 = 15 ms, 60 ms window) at:
//       * alpha = 0.0 (stationary gaze — exposes stroboscopic multi-imprint ghosting),
//       * alpha = 0.5 (partial pursuit — exposes saccade/pan comb artifacts),
//       * alpha = 1.0 (smooth pursuit — measures motion-blur tracking fidelity).
//   - Compares against a temporally supersampled (16x = 960 Hz) sharp continuous-motion reference.
//
// Pure-JS math functions are exported for unit tests (test/ghosting-metric.test.js).
//
// CLI usage:
//   node tools/perf/ghosting-metric.mjs [--html docs/index.html] [--scenario all|<comma-list>] [--json]

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlaywright, resolveChromeBin } from '../lib/playwright.mjs';
import { servePage } from '../lib/serve.mjs';
import { cardAtOnce, paneReadyScript } from '../lib/pane-ready.mjs';

// ---- Pure Perceptual Ghosting Math (exported for unit tests) ----

export const SRGB_TO_LIN_LUT = (() => {
  const lut = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const c = i / 255;
    lut[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
  return lut;
})();

export function srgbByteToLin(b) {
  const idx = b < 0 ? 0 : b > 255 ? 255 : b | 0;
  return SRGB_TO_LIN_LUT[idx];
}

/** Kelly–Watson human visual temporal impulse response (peak at tau0 = 15 ms). */
export function kellyWatsonWeight(ageMs, tau0 = 15) {
  if (!(ageMs > 0)) return 0;
  const u = ageMs / tau0;
  return u * Math.exp(1 - u);
}

/**
 * Extract 1D horizontal linear luminance and achromatic bright-white profiles by averaging `stripH` rows
 * of an RGBA Uint8Array (`stripW x stripH`).
 */
export function extractStripProfiles(rgba, stripW, stripH) {
  const lum = new Float32Array(stripW);
  const white = new Float32Array(stripW);
  const invH = stripH > 0 ? 1 / stripH : 1;
  for (let x = 0; x < stripW; x++) {
    let lr = 0, lg = 0, lb = 0;
    for (let y = 0; y < stripH; y++) {
      const o = (y * stripW + x) * 4;
      lr += SRGB_TO_LIN_LUT[rgba[o]];
      lg += SRGB_TO_LIN_LUT[rgba[o + 1]];
      lb += SRGB_TO_LIN_LUT[rgba[o + 2]];
    }
    lr *= invH;
    lg *= invH;
    lb *= invH;
    lum[x] = 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
    white[x] = Math.min(lr, lg, lb);
  }
  return { lum, white };
}

/**
 * Estimate dominant horizontal pixel displacement between two 1D profiles via normalized cross-correlation.
 * Returns signed lag `dx` (pixels moved from `a` to `b`, positive = rightward).
 */
export function estimateHorizontalShift(a, b, maxLag = 96, margin = 32) {
  const W = Math.min(a.length, b.length);
  const lo = Math.max(margin, maxLag);
  const hi = Math.min(W - margin, W - maxLag);
  if (hi <= lo + 8) return 0;
  let meanA = 0, meanB = 0, n = hi - lo;
  for (let i = lo; i < hi; i++) { meanA += a[i]; meanB += b[i]; }
  meanA /= n;
  meanB /= n;
  let bestLag = 0;
  let bestScore = -Infinity;
  const scores = new Float64Array(2 * maxLag + 1);
  for (let lag = -maxLag; lag <= maxLag; lag++) {
    let num = 0, da = 0, db = 0;
    for (let i = lo; i < hi; i++) {
      const va = a[i] - meanA;
      const vb = b[i + lag] - meanB;
      num += va * vb;
      da += va * va;
      db += vb * vb;
    }
    const sc = (da > 1e-12 && db > 1e-12) ? num / Math.sqrt(da * db) : 0;
    scores[lag + maxLag] = sc;
    if (sc > bestScore) { bestScore = sc; bestLag = lag; }
  }
  // Sub-pixel parabolic refinement
  const idx = bestLag + maxLag;
  if (idx > 0 && idx < scores.length - 1) {
    const sL = scores[idx - 1], s0 = scores[idx], sR = scores[idx + 1];
    const denom = 2 * (sL - 2 * s0 + sR);
    if (Math.abs(denom) > 1e-9) {
      const sub = (sL - sR) / denom;
      if (Math.abs(sub) <= 0.75) return bestLag + sub;
    }
  }
  return bestLag;
}

/**
 * Integrate a sequence of sample-and-hold frames `{ startMs, endMs, lum, white }` through the
 * Kelly–Watson retinal persistence kernel over `[winStartMs, winEndMs]`.
 * `speedPxMs` is signed rightward screen speed (px/ms).
 */
export function simulateRetina(frames, { winStartMs, winEndMs, alpha = 0, speedPxMs = 0, subMs = 0.5, tau0 = 15 }) {
  const W = frames[0].lum.length;
  const outLum = new Float64Array(W);
  const outWhite = new Float64Array(W);
  const winMid = 0.5 * (winStartMs + winEndMs);
  let wTotal = 0;
  let fi = 0;

  for (let t = winStartMs + 0.5 * subMs; t < winEndMs; t += subMs) {
    while (fi + 1 < frames.length && t >= frames[fi].endMs) fi++;
    const f = frames[fi];
    const age = winEndMs - t;
    const w = kellyWatsonWeight(age, tau0);
    if (!(w > 0)) continue;
    wTotal += w;
    // Pursuit eye moves at alpha * speedPxMs; feature at screen x = u + shift maps to retinal coord u
    const shift = alpha * speedPxMs * (t - winMid);
    const lum = f.lum;
    const whi = f.white;
    for (let u = 0; u < W; u++) {
      const sx = u + shift;
      const x0 = Math.floor(sx);
      if (x0 < 0 || x0 + 1 >= W) continue;
      const frac = sx - x0;
      outLum[u] += w * (lum[x0] * (1 - frac) + lum[x0 + 1] * frac);
      outWhite[u] += w * (whi[x0] * (1 - frac) + whi[x0 + 1] * frac);
    }
  }

  const invW = wTotal > 0 ? 1 / wTotal : 1;
  for (let u = 0; u < W; u++) {
    outLum[u] *= invW;
    outWhite[u] *= invW;
  }
  return { lum: outLum, white: outWhite };
}

/**
 * Compute phase-aligned normalized RMS error (%) between `disp` and `ref` over `[margin, W - margin)`.
 * Searches small sub-pixel lags `[-maxPhaseLag, +maxPhaseLag]` so a constant 0.5-frame shutter phase
 * offset (trailing box vs centered tent) is never penalized as ghosting error.
 */
export function rmsErrorPct(disp, ref, { margin = 48, maxPhaseLag = 0 } = {}) {
  const W = Math.min(disp.length, ref.length);
  const lo = Math.max(margin, maxPhaseLag);
  const hi = Math.min(W - margin, W - maxPhaseLag);
  if (hi <= lo + 4) return 0;

  // Estimate dark floor (10th percentile of ref) and compute RMS energy above floor
  // so densely periodic patterns that blur smoothly never blow up the denominator.
  const sorted = [];
  for (let i = lo; i < hi; i++) sorted.push(ref[i]);
  sorted.sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.1)] || 0;
  let meanRef = 0;
  for (let i = lo; i < hi; i++) meanRef += ref[i];
  meanRef /= (hi - lo);

  let denVar = 0;
  let denEnergy = 0;
  for (let i = lo; i < hi; i++) {
    const r = ref[i] - meanRef;
    const e = Math.max(0, ref[i] - floor);
    denVar += r * r;
    denEnergy += e * e;
  }
  const den = Math.max(denVar, 0.25 * denEnergy);
  if (!(den > 1e-12)) return 0;

  let bestNum = Infinity;
  for (let lag = -maxPhaseLag; lag <= maxPhaseLag; lag++) {
    let num = 0;
    for (let i = lo; i < hi; i++) {
      const d = disp[i + lag] - ref[i];
      num += d * d;
    }
    if (num < bestNum) bestNum = num;
  }
  return 100 * Math.sqrt(bestNum / den);
}

/**
 * Analyze local comb/multi-imprint peaks in a 1D bright-feature profile (`white` or `lum`).
 * Groups nearby peaks within `clusterRadiusPx` (one feature's motion blur footprint) and reports:
 *   - `imprints`: worst (max) distinct peak count inside a single moving-feature footprint (1.0 = zero ghosting)
 *   - `valleyPct`: maximum Michelson peak-to-valley modulation (%) between consecutive ghost peaks in a cluster
 *   - `clusters`: number of distinct bright features detected
 *   - `peakSignal`: peak amplitude above floor
 */
export function measureBrightLineImprints(profile, {
  margin = 24,
  clusterRadiusPx = 48,
  minModulation = 0.045,
  minPeakFrac = 0.20,
} = {}) {
  const W = profile.length;
  const lo = Math.max(2, margin);
  const hi = Math.min(W - 3, W - margin);
  if (hi <= lo + 4) return { imprints: 0, valleyPct: 0, clusters: 0, peakSignal: 0 };

  // Estimate background floor via 25th percentile
  const vals = [];
  for (let x = lo; x <= hi; x++) vals.push(profile[x]);
  vals.sort((a, b) => a - b);
  const floor = vals[Math.floor(vals.length * 0.25)] || 0;
  let maxAbove = 0;
  for (let x = lo; x <= hi; x++) {
    const a = profile[x] - floor;
    if (a > maxAbove) maxAbove = a;
  }
  if (maxAbove < 0.015) return { imprints: 0, valleyPct: 0, clusters: 0, peakSignal: +maxAbove.toFixed(4) };

  const thresh = floor + minPeakFrac * maxAbove;
  const rawPeaks = [];
  for (let x = lo + 1; x <= hi - 1; x++) {
    const v = profile[x];
    if (v >= thresh && v >= profile[x - 1] && v >= profile[x + 1]) {
      if (!rawPeaks.length || x - rawPeaks[rawPeaks.length - 1].x > 2) {
        rawPeaks.push({ x, v: v - floor });
      } else if (v - floor > rawPeaks[rawPeaks.length - 1].v) {
        rawPeaks[rawPeaks.length - 1] = { x, v: v - floor };
      }
    }
  }
  if (!rawPeaks.length) return { imprints: 0, valleyPct: 0, clusters: 0, peakSignal: +maxAbove.toFixed(4) };

  // Filter out weak ripples (< minModulation relative to intervening valley)
  const strong = [rawPeaks[0]];
  for (let i = 1; i < rawPeaks.length; i++) {
    const p = rawPeaks[i];
    const prev = strong[strong.length - 1];
    let minVal = Math.min(prev.v, p.v);
    for (let x = prev.x; x <= p.x; x++) {
      const av = Math.max(0, profile[x] - floor);
      if (av < minVal) minVal = av;
    }
    const peakAvg = 0.5 * (prev.v + p.v);
    const mod = (peakAvg - minVal) / Math.max(1e-6, peakAvg + minVal);
    if (mod >= minModulation) {
      strong.push(p);
    } else if (p.v > prev.v) {
      strong[strong.length - 1] = p;
    }
  }

  // Group peaks belonging to the same moving feature's motion footprint (adjacent gap <= clusterRadiusPx)
  const gapLim = Math.max(4, clusterRadiusPx);
  const clusters = [[strong[0]]];
  for (let i = 1; i < strong.length; i++) {
    const cur = clusters[clusters.length - 1];
    if (strong[i].x - cur[cur.length - 1].x <= gapLim) cur.push(strong[i]);
    else clusters.push([strong[i]]);
  }

  let maxImprints = 1;
  let maxValley = 0;
  for (const cl of clusters) {
    if (cl.length > maxImprints) maxImprints = cl.length;
    for (let i = 1; i < cl.length; i++) {
      const a = cl[i - 1], b = cl[i];
      let minVal = Math.min(a.v, b.v);
      for (let x = a.x; x <= b.x; x++) {
        const av = Math.max(0, profile[x] - floor);
        if (av < minVal) minVal = av;
      }
      const peakAvg = 0.5 * (a.v + b.v);
      const mod = (peakAvg - minVal) / Math.max(1e-6, peakAvg + minVal);
      if (mod > maxValley) maxValley = mod;
    }
  }

  return {
    imprints: maxImprints,
    valleyPct: +(maxValley * 100).toFixed(1),
    clusters: clusters.length,
    peakSignal: +maxAbove.toFixed(4),
  };
}

/**
 * Evaluate a 60 Hz frame sequence against an optional continuous high-Hz reference sequence.
 * Returns structured ghosting & scrolling-fidelity metrics.
 */
export function evaluateMotionFrames(dispFrames, refFrames = null, {
  speedPxMs = null,
  tau0 = 15,
  windowMs = 60,
  margin = 40,
} = {}) {
  if (!dispFrames || dispFrames.length < 2) {
    throw new Error('evaluateMotionFrames requires at least 2 display frames');
  }
  const winEndMs = dispFrames[dispFrames.length - 1].endMs;
  const winStartMs = Math.max(dispFrames[0].startMs, winEndMs - windowMs);
  const frameMs = dispFrames[1].startMs - dispFrames[0].startMs || (1000 / 60);

  let estSpeed = speedPxMs;
  if (!Number.isFinite(estSpeed)) {
    const mid = Math.max(0, dispFrames.length - 2);
    const dx = estimateHorizontalShift(dispFrames[mid].lum, dispFrames[mid + 1].lum, 96, 24);
    estSpeed = dx / frameMs;
  }
  const stepPx = Math.abs(estSpeed * frameMs);
  // Cluster peaks within one comb/frame pitch (never merge distinct orbifold lines far apart)
  const clusterRadius = Math.max(8, Math.min(34, stepPx * 1.05));

  // Stationary (alpha=0), partial pursuit (alpha=0.5), smooth pursuit (alpha=1)
  const ret0 = simulateRetina(dispFrames, { winStartMs, winEndMs, alpha: 0, speedPxMs: estSpeed, tau0 });
  const ret05 = simulateRetina(dispFrames, { winStartMs, winEndMs, alpha: 0.5, speedPxMs: estSpeed, tau0 });
  const ret1 = simulateRetina(dispFrames, { winStartMs, winEndMs, alpha: 1.0, speedPxMs: estSpeed, tau0 });

  // Measure bright-line imprints on both the stationary retina AND a single frame (intra-frame comb!)
  const midFrame = dispFrames[Math.floor(dispFrames.length / 2)];
  const useWhite = measureBrightLineImprints(ret0.white, { margin, clusterRadiusPx: clusterRadius }).peakSignal >= 0.03;
  const retImprint = measureBrightLineImprints(useWhite ? ret0.white : ret0.lum, { margin, clusterRadiusPx: clusterRadius });
  const singleImprint = measureBrightLineImprints(useWhite ? midFrame.white : midFrame.lum, { margin, clusterRadiusPx: Math.max(6, Math.min(28, stepPx * 0.85)) });

  let whiteSgiPct = null;
  let fullSgiPct = null;
  let halfPursuitPct = null;
  let pursuitPct = null;
  let refImprints = null;

  if (refFrames && refFrames.length >= 4) {
    const refEnd = refFrames[refFrames.length - 1].endMs;
    const refStart = Math.max(refFrames[0].startMs, refEnd - windowMs);
    const ref0 = simulateRetina(refFrames, { winStartMs: refStart, winEndMs: refEnd, alpha: 0, speedPxMs: estSpeed, tau0 });
    const ref05 = simulateRetina(refFrames, { winStartMs: refStart, winEndMs: refEnd, alpha: 0.5, speedPxMs: estSpeed, tau0 });
    const ref1 = simulateRetina(refFrames, { winStartMs: refStart, winEndMs: refEnd, alpha: 1.0, speedPxMs: estSpeed, tau0 });
    const phaseLag = Math.min(36, Math.max(6, Math.round(stepPx * 0.85)));
    whiteSgiPct = +rmsErrorPct(ret0.white, ref0.white, { margin, maxPhaseLag: phaseLag }).toFixed(1);
    fullSgiPct = +rmsErrorPct(ret0.lum, ref0.lum, { margin, maxPhaseLag: phaseLag }).toFixed(1);
    halfPursuitPct = +rmsErrorPct(ret05.lum, ref05.lum, { margin, maxPhaseLag: phaseLag }).toFixed(1);
    pursuitPct = +rmsErrorPct(ret1.lum, ref1.lum, { margin, maxPhaseLag: phaseLag }).toFixed(1);
    refImprints = measureBrightLineImprints(useWhite ? ref0.white : ref0.lum, { margin, clusterRadiusPx: clusterRadius }).imprints;
  }

  // Excess ghost imprints over continuous reference (isolates genuine multi-imprint ghosting from dense periodic features)
  const excessImprints = refImprints !== null
    ? Math.max(0, retImprint.imprints - Math.max(1, refImprints))
    : Math.max(0, retImprint.imprints - 1);
  // Composite scrolling fidelity score (0..100, higher = less ghosting & higher fidelity)
  const sgiPenalty = whiteSgiPct !== null
    ? 0.55 * Math.min(100, whiteSgiPct) + 0.30 * Math.min(100, fullSgiPct)
    : 0.55 * retImprint.valleyPct;
  const imprintPenalty = 8 * Math.min(6, excessImprints) + 0.15 * retImprint.valleyPct;
  const fidelityScore = +Math.max(0, Math.min(100, 100 - sgiPenalty - imprintPenalty)).toFixed(1);

  return {
    speedPxPerFrame: +stepPx.toFixed(1),
    signalKind: useWhite ? 'white' : 'lum',
    singleCopies: singleImprint.imprints,
    singleValleyPct: singleImprint.valleyPct,
    retinalImprints: retImprint.imprints,
    refImprints,
    excessImprints,
    retinalValleyPct: retImprint.valleyPct,
    whiteSgiPct,
    fullSgiPct,
    halfPursuitPct,
    pursuitPct,
    fidelityScore,
  };
}

// ---- Canonical Scrolling Scenarios (covering all bright-white-line & Hi-Q ghosting reports) ----

export const GHOSTING_SCENARIOS = [
  {
    id: 'star432-voronoi',
    hash: 'k=*432&print=chain&theme=dark',
    input: 'drag',
    speedPxSec: 1100,
    note: 'Hi-Q 10:21 — *432 spherical fast drag bright white mirror lines',
  },
  {
    id: 'star532-voronoi',
    hash: 'k=*532&print=chain&theme=dark',
    input: 'drag',
    speedPxSec: 1100,
    note: 'Hi-Q 11:20 — *532 spherical Voronoi fast drag',
  },
  {
    id: 'star532-pebbles',
    hash: 'k=*532&print=pebbles&theme=dark',
    input: 'drag',
    speedPxSec: 1100,
    note: 'Hi-Q 11:20 — *532 spherical Pebbles fast drag',
  },
  {
    id: '2star2-voronoi',
    hash: 'k=2*2&print=chain&theme=dark',
    input: 'drag',
    speedPxSec: 950,
    note: 'Hi-Q 10:42 — 2*2 spherical Voronoi drag',
  },
  {
    id: 'star732-voronoi',
    hash: 'k=*732&print=chain&theme=dark',
    input: 'wheel',
    speedPxSec: 1500,
    note: 'Hi-Q 11:23 — *732 hyperbolic bright white mirror lines fast scroll',
  },
  {
    id: '3333-voronoi',
    hash: 'k=3333&print=chain&theme=dark',
    input: 'wheel',
    speedPxSec: 1500,
    note: '3333 hyperbolic Voronoi fast scroll',
  },
  {
    id: 'star2222-voronoi',
    hash: 'k=*2222&print=chain&theme=dark',
    input: 'wheel',
    speedPxSec: 1500,
    note: 'Hi-Q 11:23 — *2222 Euclidean bright white mirror lines fast scroll',
  },
  {
    id: 'frieze-star22i',
    hash: 'k=*22i&print=commas&theme=dark',
    input: 'wheel',
    speedPxSec: 1300,
    note: 'Frieze *22i fast horizontal scroll',
  },
  {
    id: 'star432-jets',
    hash: 'k=*432&print=jets&theme=dark',
    input: 'drag',
    speedPxSec: 1100,
    note: '*432 spherical Jets fast drag',
  },
];

// ---- Browser Runner (CLI only) ----

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(HERE, '../..');
const DEFAULT_HTML = path.join(PKG_ROOT, 'docs/index.html');

function ghostingClockInitScript() {
  const real = performance.now.bind(performance);
  const RawMC = window.MessageChannel;
  globalThis.__perfRealNow = real;
  const W = (window.__gm = { real, gls: [] });

  // Force preserveDrawingBuffer=true in this offline measurement harness so drawImage() can composite WebGL2 canvases accurately
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, opts, ...rest) {
    let nextOpts = opts;
    if (/webgl/i.test(String(kind))) {
      nextOpts = Object.assign({}, opts || {}, { preserveDrawingBuffer: true });
    }
    const c = origGetContext.call(this, kind, nextOpts, ...rest);
    if (c && /webgl/i.test(String(kind)) && !W.gls.includes(c)) W.gls.push(c);
    return c;
  };

  let now = 0;
  let next = 1;
  let rafs = [];
  const timers = new Map();
  const t0 = 1796000000000;
  performance.now = () => now;
  Date.now = () => t0 + now;
  window.requestAnimationFrame = (cb) => { const id = next++; rafs.push({ id, cb }); return id; };
  window.cancelAnimationFrame = (id) => { rafs = rafs.filter((r) => r.id !== id); };
  window.setTimeout = (cb, ms, ...a) => { const id = next++; timers.set(id, { at: now + Math.max(0, Number(ms) || 0), cb, a }); return id; };
  window.clearTimeout = (id) => { timers.delete(id); };
  window.setInterval = (cb, ms, ...a) => { const id = next++; const ev = Math.max(1, Number(ms) || 0); timers.set(id, { at: now + ev, cb, a, every: ev }); return id; };
  window.clearInterval = (id) => { timers.delete(id); };

  const run = (f, ...a) => { try { if (typeof f === 'function') f(...a); } catch { /* ignore */ } };
  W.advance = (ms) => {
    const end = now + ms;
    for (let g = 0; g < 10000; g++) {
      let id = null, t = null;
      for (const [k, v] of timers) { if (v.at <= end && (!t || v.at < t.at)) { id = k; t = v; } }
      if (!t) break;
      if (t.every) t.at += t.every; else timers.delete(id);
      now = Math.max(now, Math.min(end, t.at));
      run(t.cb, ...t.a);
    }
    now = end;
    const due = rafs;
    rafs = [];
    for (const r of due) run(r.cb, now);
  };

  const mine = new RawMC();
  let waiting = null;
  mine.port1.onmessage = () => { const w = waiting; waiting = null; if (w) w(); };
  const afterTasks = () => new Promise((r) => { waiting = r; mine.port2.postMessage(0); });
  const px = new Uint8Array(4);

  W.step = async (dtMs, before) => {
    const tA = real();
    if (before) before();
    W.advance(dtMs);
    await afterTasks();
    await afterTasks();
    const cpuMs = real() - tA;
    const tB = real();
    for (const gl of W.gls) {
      try { if (gl && !gl.isContextLost()) { gl.finish(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } } catch { /* ignore */ }
    }
    const gpuMs = real() - tB;
    return { cpuMs, gpuMs };
  };
}

async function runScenario(browser, baseUrl, sc, { viewport, dpr, subSteps = 12, numFrames = 8, warmupFrames = 10 }) {
  const capturePass = async ({ shutter, sub }) => {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: dpr });
    const page = await ctx.newPage();
    await page.addInitScript(cardAtOnce);
    await page.addInitScript({ content: paneReadyScript });
    await page.addInitScript(ghostingClockInitScript);
    await page.goto(`${baseUrl}#${sc.hash}&sync=0`, { waitUntil: 'load' });
    await page.evaluate(async () => {
      for (let i = 0; i < 12; i++) await window.__gm.step(1000 / 60);
    });
    await page.waitForFunction(() => window.orbiflow && window.orbiflow.state && window.orbiflow.state().sig);
    // (an empty pane has no ghosts. The card answers at once, so both passes are through with this after as many frames)
    const lacks = await page.evaluate(async () => {
      for (let i = 0; i < 300 && window.__paneLacks().length; i++) await window.__gm.step(1000 / 60);
      return window.__paneLacks();
    });
    if (lacks.length) throw new Error(`no picture to measure at #${sc.hash}: the pane still waits for ${lacks.join(' and ')}`);

    const res = await page.evaluate(async ({ sc, shutter, sub, numFrames, warmupFrames }) => {
      const frameMs = 1000 / 60;
      const dtMs = frameMs / sub;
      if (sc.dark !== false && typeof window.orbiflow.setTheme === 'function') {
        window.orbiflow.setTheme('dark');
        await window.__gm.step(frameMs);
      }
      window.orbiflow.motion.set({ rate: sub > 1 ? 'native' : '60hz', shutter });
      if (sc.hash.includes('print=jets')) {
        // Seed jets ink before scrolling
        if (typeof window.orbiflow.jetsStep === 'function') window.orbiflow.jetsStep(120);
        for (let i = 0; i < 6; i++) await window.__gm.step(frameMs);
      }

      const c2 = document.getElementById('c2');
      const rect = c2.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const scale = c2.width / Math.max(1, rect.width);

      // Horizontal equatorial strip (middle 68% of canvas width, 10 physical px tall)
      const stripX0 = Math.round(c2.width * 0.16);
      const stripW = Math.max(64, Math.round(c2.width * 0.68));
      const stripH = 10;
      const stripY0 = Math.round(c2.height * 0.5 - stripH * 0.5);
      const scratch = document.createElement('canvas');
      scratch.width = stripW;
      scratch.height = stripH;
      const sctx = scratch.getContext('2d', { willReadFrequently: true });

      const grabStrip = () => {
        sctx.clearRect(0, 0, stripW, stripH);
        const parent = c2.parentElement;
        const layers = parent ? Array.from(parent.querySelectorAll('canvas')) : [c2];
        for (const cv of layers) {
          const st = getComputedStyle(cv);
          if (st.visibility === 'hidden' || st.display === 'none' || cv.width <= 0 || cv.height <= 0) continue;
          try {
            sctx.drawImage(cv, stripX0, stripY0, stripW, stripH, 0, 0, stripW, stripH);
          } catch { /* ignore */ }
        }
        return Array.from(sctx.getImageData(0, 0, stripW, stripH).data);
      };

      const deltaPerStep = (sc.speedPxSec * dtMs) / 1000;
      let dragX = cx + 160;
      if (sc.input === 'drag') {
        c2.dispatchEvent(new PointerEvent('pointerdown', {
          pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, isPrimary: true,
          clientX: dragX, clientY: cy, bubbles: true, cancelable: true,
        }));
      }

      const emitDelta = (delta) => {
        if (sc.input === 'drag') {
          dragX -= delta;
          if (dragX < rect.left + 8) {
            c2.dispatchEvent(new PointerEvent('pointerup', {
              pointerId: 1, pointerType: 'mouse', button: 0, buttons: 0, isPrimary: true,
              clientX: dragX + delta, clientY: cy, bubbles: true, cancelable: true,
            }));
            dragX = cx + 160;
            c2.dispatchEvent(new PointerEvent('pointerdown', {
              pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, isPrimary: true,
              clientX: dragX, clientY: cy, bubbles: true, cancelable: true,
            }));
            dragX -= delta;
          }
          c2.dispatchEvent(new PointerEvent('pointermove', {
            pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, isPrimary: true,
            clientX: dragX, clientY: cy, bubbles: true, cancelable: true,
          }));
        } else {
          c2.dispatchEvent(new WheelEvent('wheel', {
            deltaX: delta, deltaY: 0, deltaMode: 0,
            clientX: cx, clientY: cy, bubbles: true, cancelable: true,
          }));
        }
      };

      // Identical 60 Hz warmup for BOTH display and reference passes so both start at the EXACT same orbifold pose!
      const warmDelta = (sc.speedPxSec * frameMs) / 1000;
      for (let i = 0; i < warmupFrames; i++) {
        await window.__gm.step(frameMs, () => emitDelta(warmDelta));
      }
      if (sub > 1) {
        window.orbiflow.motion.set({ rate: 'native', shutter: 0 });
      }

      const emitStep = () => emitDelta(deltaPerStep);

      const totalCap = numFrames * sub;
      const frames = [];
      let cpuSum = 0, gpuSum = 0;
      let lastBlur = null;
      for (let i = 0; i < totalCap; i++) {
        const timing = await window.__gm.step(dtMs, emitStep);
        cpuSum += timing.cpuMs;
        gpuSum += timing.gpuMs;
        lastBlur = window.orbiflow.motion.blurInfo();
        if ((!lastBlur || !lastBlur.blurActive) && typeof window.orbiflow.fluid === 'function') {
          const fl = window.orbiflow.fluid();
          if (fl && fl.active && fl.shut && fl.shut.taps > 1) {
            lastBlur = { blurActive: true, blurPasses: 1, blurTaps: fl.shut.taps, blurJitter: true };
          }
        }
        frames.push({
          startMs: i * dtMs,
          endMs: (i + 1) * dtMs,
          rgba: grabStrip(),
        });
      }

      if (sc.input === 'drag') {
        c2.dispatchEvent(new PointerEvent('pointerup', {
          pointerId: 1, pointerType: 'mouse', button: 0, buttons: 0, isPrimary: true,
          clientX: dragX, clientY: cy, bubbles: true, cancelable: true,
        }));
      }

      return {
        stripW,
        stripH,
        scale,
        frames,
        meanCpuMs: cpuSum / Math.max(1, totalCap),
        meanGpuMs: gpuSum / Math.max(1, totalCap),
        blurInfo: lastBlur,
      };
    }, { sc, shutter, sub, numFrames, warmupFrames });

    await ctx.close();
    return {
      ...res,
      profiles: res.frames.map((f) => ({
        startMs: f.startMs,
        endMs: f.endMs,
        ...extractStripProfiles(f.rgba, res.stripW, res.stripH),
      })),
    };
  };

  const disp = await capturePass({ shutter: 2, sub: 1 });
  const ref = await capturePass({ shutter: 0, sub: subSteps });

  // Measure actual speed from consecutive reference frames separated by 1 frame (subSteps apart)
  const midRef0 = Math.floor(ref.profiles.length / 2);
  const midRef1 = Math.min(ref.profiles.length - 1, midRef0 + subSteps);
  const actualDx = estimateHorizontalShift(ref.profiles[midRef0].lum, ref.profiles[midRef1].lum, 120, 24);
  const speedPxMs = actualDx / (1000 / 60);

  const metrics = evaluateMotionFrames(disp.profiles, ref.profiles, { speedPxMs });
  return {
    id: sc.id,
    note: sc.note,
    ...metrics,
    blurActive: !!(disp.blurInfo && disp.blurInfo.blurActive),
    blurPasses: (disp.blurInfo && disp.blurInfo.blurPasses) || 0,
    blurTaps: (disp.blurInfo && disp.blurInfo.blurTaps) || 0,
    blurJitter: !!(disp.blurInfo && disp.blurInfo.blurJitter),
    meanCpuMs: +disp.meanCpuMs.toFixed(2),
    meanGpuMs: +disp.meanGpuMs.toFixed(2),
  };
}

async function main() {
  const argv = process.argv.slice(2);
  const hasJson = argv.includes('--json');
  const getArg = (flagName, def) => {
    const idx = argv.indexOf(flagName);
    return idx >= 0 && idx + 1 < argv.length ? argv[idx + 1] : def;
  };
  const htmlPath = path.resolve(getArg('--html', DEFAULT_HTML));
  const scenFilter = getArg('--scenario', 'all');
  const vpStr = getArg('--viewport', '448x875');
  const [vw, vh] = vpStr.split('x').map(Number);
  const dpr = Number(getArg('--dpr', '2')) || 2;
  const subSteps = Number(getArg('--sub', '12')) || 12;

  const selected = scenFilter === 'all'
    ? GHOSTING_SCENARIOS
    : GHOSTING_SCENARIOS.filter((s) => scenFilter.split(',').includes(s.id));
  if (!selected.length) {
    console.error(`No matching scenarios for --scenario ${scenFilter}`);
    process.exit(1);
  }

  const { server: srv, origin } = await servePage(fs.readFileSync(htmlPath), { headers: { 'Cache-Control': 'no-store' } });
  const baseUrl = `${origin}/`;

  const { chromium } = await loadPlaywright();
  const chromeBin = resolveChromeBin();
  const browser = await chromium.launch({
    headless: true,
    executablePath: chromeBin,
    args: ['--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist'],
  });

  const results = [];
  try {
    for (const sc of selected) {
      const r = await runScenario(browser, baseUrl, sc, { viewport: { width: vw, height: vh }, dpr, subSteps });
      results.push(r);
      if (!hasJson) {
        console.log(
          `${r.id.padEnd(18)} ` +
          `score=${String(r.fidelityScore).padStart(5)} ` +
          `impr=${String(r.retinalImprints).padStart(2)} (1f=${r.singleCopies}) ` +
          `val=${String(r.retinalValleyPct).padStart(5)}% ` +
          `wSGI=${String(r.whiteSgiPct).padStart(5)}% ` +
          `fSGI=${String(r.fullSgiPct).padStart(5)}% ` +
          `purs=${String(r.pursuitPct).padStart(5)}% ` +
          `spd=${String(r.speedPxPerFrame).padStart(5)}px/f ` +
          `blur=${r.blurActive ? `${r.blurPasses}p/${r.blurTaps}t${r.blurJitter ? 'J' : ''}` : 'OFF'.padEnd(6)} ` +
          `cpu=${r.meanCpuMs}ms gpu=${r.meanGpuMs}ms`
        );
      }
    }
  } finally {
    await browser.close();
    srv.close();
  }

  const meanScore = +(results.reduce((a, r) => a + r.fidelityScore, 0) / Math.max(1, results.length)).toFixed(1);
  if (hasJson) {
    console.log(JSON.stringify({ html: htmlPath, viewport: `${vw}x${vh}@${dpr}x`, meanScore, results }, null, 2));
  } else {
    console.log(`\nMean scrolling fidelity score: ${meanScore} / 100 across ${results.length} scenarios`);
  }
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
