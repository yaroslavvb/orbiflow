// fluid-gl-cusps.js — Hyperbolic cusp visibility probing and adaptive pacing schedule for fluid-gl.js.

import { flag } from './flags.js';
import { bandPoint, toBand, BAND_ID, RADIAL_ID, unproject, projectInto } from './chart.js';
import { MAX_FLUID_WALLS } from './fluid-shaders-sim.js';
import { deviceView } from './device-profile.js';
import { cuspCadence, cuspZoomedNext } from './plan-fluid-parts.js';

/** Where a radial view draws a point (scratch for updateCuspVisibility). */
const _radialAt = [0, 0, 0];

/**
 * Whether a packet is a well's ink far up a cusp, which the cusp's own solver alone draws: ink with no push, marked
 * `deep`, and every one of its copies past where the display shows nothing but the cusp's ink (s less the ink's
 * radius above 1.0; the display's blend of the disc's grid into the cusp's ink ends at s = 0.95). The disc's grid
 * never shows such ink, so it does not take the packet; and nor does the zoom window that stands in for the disc's
 * grid (fluid-hyp-zoom-gl.js), or a zoom near a cusp would have ink the surface's own grid has not.
 *   cusps      the domain's cusps, each with `Finv` (a 3 by 3 matrix in rows: the cusp's own chart). The first four
 *              have a solver.
 *   count      how many of the packet's copies are laid; dyeRadius: the radius its ink is laid with
 */
export function isPureCuspWell(pkt, cusps, count, dyeRadius) {
  if (!pkt || !pkt.inkOnly || !(pkt.deep > 0) || !Array.isArray(cusps) || cusps.length === 0) return false;
  const copies = pkt.copies || [];
  if (!(count > 0) || count > copies.length) return false;
  const nC = Math.min(4, cusps.length);
  const sCutoff = 1.0 + dyeRadius;
  for (let i = 0; i < count; i++) {
    const cq = copies[i].q;
    let maxS = -1e9;
    for (let ci = 0; ci < nC; ci++) {
      const m = cusps[ci].Finv;
      const den = (m[3] * cq[0] + m[4] * cq[1] + m[5] * cq[2])
        + (m[6] * cq[0] + m[7] * cq[1] + m[8] * cq[2]);
      if (den > 1e-6) {
        const s = -Math.log(den);
        if (s > maxS) maxS = s;
      }
    }
    if (!(maxS > sCutoff)) return false;
  }
  return true;
}

export function createCuspState() {
  return {
    visValid: false,
    warmupFrames: 0,
    tick: 0,
    visMaxS: new Float32Array(4),
    visCov60: new Float32Array(4),
    visCov45: new Float32Array(4),
    zoomed: [false, false, false, false],
    pacingScratch: [0, 1, 2, 3].map(() => ({
      stepVel: true,
      stepDye: true,
      dtVel: 1 / 60,
      dtDye: 1 / 60,
      velScale: 1,
      dyeAdvect: null,
    })),
  };
}

export function updateCuspVisibility(state, domain, G, cx, cy, Rpx, W, H, M, inradiusCosh, maxFoldSteps, sampleN = 15) {
  const cusps = domain && domain.cusps;
  const nC = cusps ? Math.min(4, cusps.length) : 0;
  const { visMaxS, visCov60, visCov45 } = state;
  for (let i = 0; i < 4; i++) {
    visMaxS[i] = -1e9;
    visCov60[i] = 0;
    visCov45[i] = 0;
  }
  if (nC === 0 || !(W > 0) || !(H > 0)) {
    state.visValid = false;
    return;
  }
  const walls = domain.walls || [];
  const wallCount = Math.min(MAX_FLUID_WALLS, walls.length);
  const chartId = G.chartId;
  const N = Math.max(5, sampleN | 0);
  let validSamples = 0;

  for (let iy = 0; iy < N; iy++) {
    const py = ((iy + 0.5) / N) * H;
    if (chartId === 1 && py >= G.y0) continue;
    for (let ix = 0; ix < N; ix++) {
      const px = ((ix + 0.5) / N) * W;
      let qPicX, qPicY, qPicZ;
      if (chartId === 1) {
        const ux = (px - cx) / G.S;
        const uy = Math.max(0.002, (G.y0 - py) / G.S);
        const r2 = ux * ux + uy * uy;
        const rx = ux / uy;
        const ry = (r2 - 1) / (2 * uy);
        qPicZ = (r2 + 1) / (2 * uy);
        qPicX = G.cosA * rx + G.sinA * ry;
        qPicY = -G.sinA * rx + G.cosA * ry;
      } else if (chartId === BAND_ID) {
        const bx = G.upright ? (cy - py) / G.S : (px - cx) / G.S;
        const by = G.upright ? (cx - px) / G.S : (cy - py) / G.S;
        if (!(Math.abs(by) < 1.56)) continue;
        const p = bandPoint(bx, by);
        qPicX = p[0]; qPicY = p[1]; qPicZ = p[2];
      } else if (chartId === RADIAL_ID) {
        // (a radial view: the chart's own inverse, chart.js)
        const hit = unproject(G, px, py);
        if (!hit) continue;
        qPicX = hit.p[0]; qPicY = hit.p[1]; qPicZ = hit.p[2];
      } else if (chartId === 2) {
        const kx = (px - cx) / Rpx;
        const ky = -(py - cy) / Rpx;
        const r2 = kx * kx + ky * ky;
        if (r2 >= 0.998) continue;
        qPicZ = 1 / Math.sqrt(1 - r2);
        qPicX = kx * qPicZ;
        qPicY = ky * qPicZ;
      } else {
        const zx = (px - cx) / Rpx;
        const zy = -(py - cy) / Rpx;
        const r2 = zx * zx + zy * zy;
        if (r2 >= 0.998) continue;
        const k = 1 / (1 - r2);
        qPicX = 2 * zx * k;
        qPicY = 2 * zy * k;
        qPicZ = (1 + r2) * k;
      }
      validSamples++;
      let qx = M[0] * qPicX + M[1] * qPicY + M[2] * qPicZ;
      let qy = M[3] * qPicX + M[4] * qPicY + M[5] * qPicZ;
      let qz = Math.sqrt(1 + qx * qx + qy * qy);
      for (let step = 0; step < maxFoldSteps && qz > inradiusCosh; step++) {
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
      let bestC = -1;
      let bestS = -1e9;
      for (let ci = 0; ci < nC; ci++) {
        const m = cusps[ci].Finv;
        const ply = m[3] * qx + m[4] * qy + m[5] * qz;
        const plz = m[6] * qx + m[7] * qy + m[8] * qz;
        const den = ply + plz;
        if (den > 1e-6) {
          const s = -Math.log(den);
          if (s > bestS) {
            bestS = s;
            bestC = ci;
          }
        }
      }
      if (bestC >= 0) {
        if (bestS > visMaxS[bestC]) visMaxS[bestC] = bestS;
        if (bestS > 0.60) visCov60[bestC]++;
        if (bestS > 0.45) visCov45[bestC]++;
      }
    }
  }

  const invValid = validSamples > 0 ? 1 / validSamples : 0;
  for (let ci = 0; ci < nC; ci++) {
    visCov60[ci] *= invValid;
    visCov45[ci] *= invValid;
  }

  // Also project each cusp's canonical s = ln(2.5) ~ 0.916 interior point through M^-1 = J M^T J
  // so a small on-screen cusp spike that lands between grid probes is never misclassified as off-screen.
  const lx = 0.1;
  const ly = 1.0625;
  const lz = 1.4625;
  for (let ci = 0; ci < nC; ci++) {
    const F = cusps[ci].F;
    if (!F) continue;
    const dx = F[0] * lx + F[1] * ly + F[2] * lz;
    const dy = F[3] * lx + F[4] * ly + F[5] * lz;
    const dz = F[6] * lx + F[7] * ly + F[8] * lz;
    const pxH = M[0] * dx + M[3] * dy - M[6] * dz;
    const pyH = M[1] * dx + M[4] * dy - M[7] * dz;
    const pzH = -M[2] * dx - M[5] * dy + M[8] * dz;
    if (!(pzH >= 1)) continue;
    let sx = -1;
    let sy = -1;
    if (chartId === 1) {
      const rx = G.cosA * pxH - G.sinA * pyH;
      const ry = G.sinA * pxH + G.cosA * pyH;
      const den = pzH - ry;
      if (den > 1e-6) {
        const uy = 1 / den;
        const ux = rx * uy;
        sx = cx + ux * G.S;
        sy = G.y0 - uy * G.S;
      }
    } else if (chartId === BAND_ID) {
      const b = toBand([pxH, pyH, pzH]);
      sx = G.upright ? cx - b[1] * G.S : cx + b[0] * G.S;
      sy = G.upright ? cy - b[0] * G.S : cy - b[1] * G.S;
    } else if (chartId === RADIAL_ID) {
      projectInto(G, [pxH, pyH, pzH], _radialAt);
      sx = _radialAt[0]; sy = _radialAt[1];
    } else if (chartId === 2) {
      sx = cx + (pxH / pzH) * Rpx;
      sy = cy - (pyH / pzH) * Rpx;
    } else {
      const inv = 1 / (1 + pzH);
      sx = cx + pxH * inv * Rpx;
      sy = cy - pyH * inv * Rpx;
    }
    if (sx >= 0 && sx <= W && sy >= 0 && sy <= H) {
      if (visMaxS[ci] < 0.92) visMaxS[ci] = 0.92;
    }
  }
  state.visValid = true;
}

// (what the cadence's lever is handed in a call: kept by the module and filled before each call, so that a frame
// allocates nothing for it)
const cadenceS = { raw: 'auto', optsObj: null, activeMovingTouch: false, cuspCount: 0, gpuHot: false };

export function readCuspCadence(optsObj, readKnob, isTouch, isPhone, activeMovingTouch, cuspCount, gpuHot = false, dev = null) {
  const raw = optsObj && optsObj.cuspCadence ? optsObj.cuspCadence : readKnob('fluid.cuspCadence');
  // (the rest is cuspCadence of src/plan-fluid-parts.js, the old lines word for word, handed the view this is given
  // (src/fluid-gl.js gives the view of its detector's two flags, and no flags), and where none is given, the view of
  // the two flags)
  cadenceS.raw = raw; cadenceS.optsObj = optsObj; cadenceS.activeMovingTouch = activeMovingTouch;
  cadenceS.cuspCount = cuspCount; cadenceS.gpuHot = gpuHot;
  return cuspCadence(dev || deviceView({ isPhone, isTouch }), cadenceS);
}

// (what the zoomed cusp's lever is handed in a call, kept as cadenceS is)
const zoomedS = { state: null, ci: 0 };

function isCuspZoomed(state, ci) {
  if (!state.visValid) return false;
  // (a rule with memory: cuspZoomedNext of src/plan-fluid-parts.js, the old lines word for word; it reads no device)
  zoomedS.state = state; zoomedS.ci = ci;
  const next = cuspZoomedNext(null, zoomedS);
  if (state.zoomed) state.zoomed[ci] = next;
  return next;
}

export function anyCuspZoomed(state, cuspCount) {
  const nC = Math.min(4, cuspCount || 0);
  if (nC <= 0 || !state.visValid) return false;
  for (let ci = 0; ci < nC; ci++) {
    if (isCuspZoomed(state, ci)) return true;
  }
  return false;
}

export function anyCuspVisible(state, cuspCount) {
  if (!state.visValid) return true;
  const nC = Math.min(4, cuspCount || 0);
  for (let ci = 0; ci < nC; ci++) {
    if (state.visMaxS[ci] > 0.55) return true;
  }
  return false;
}

function setPc(pc, stepVel, stepDye, dtVel, dtDye, velScale, dyeAdvect) {
  pc.stepVel = stepVel;
  pc.stepDye = stepDye;
  pc.dtVel = dtVel;
  pc.dtDye = dtDye;
  pc.velScale = velScale;
  pc.dyeAdvect = dyeAdvect;
}

export function buildCuspPacing(
  state, dt, cuspCount, cuspCadence = 'auto', highMotion = false, holdCusps = false,
  hasLastViewH = false, sliderActive = false, preferStagger = false
) {
  const nC = cuspCount || 0;
  if (nC <= 0 || cuspCadence === 'off') return null;
  const { visMaxS, visCov60, pacingScratch } = state;
  const cuspTick = state.tick;
  const lazyEnabled = flag('fluid.lazyCusp') !== false;
  const useLazy = !!(flag('fluid.lazyCusp') && state.visValid && state.warmupFrames >= 6);
  if (!useLazy && !highMotion && !holdCusps && !sliderActive && cuspCadence === 'auto' && !(lazyEnabled && (nC >= 2 || preferStagger || hasLastViewH))) return null;

  const zoomAdv = highMotion ? 'semilag' : null;
  const visKnown = !!state.visValid;
  const setWarm = (pc, doWarm, period) => {
    const wDt = Math.min(1 / 20, dt * period);
    setPc(pc, doWarm, doWarm, wDt, wDt, 1, 'semilag');
  };
  const setStagger = (pc, stepVel, stride) => setPc(pc, stepVel, true, Math.min(1 / 20, dt * stride), dt, stride, 'semilag');

  for (let ci = 0; ci < nC; ci++) {
    const pc = pacingScratch[ci];
    const zoomed = isCuspZoomed(state, ci);
    if (sliderActive && lazyEnabled) {
      const dye = zoomed || !visKnown || (visMaxS[ci] > 0.45 && visCov60[ci] >= 0.025);
      setPc(pc, zoomed, dye, dt, dt, 1, zoomed ? null : 'semilag');
      continue;
    }
    if (zoomed) {
      setPc(pc, true, true, dt, dt, 1, zoomAdv);
      continue;
    }
    const maxS = visKnown ? visMaxS[ci] : 1.0;
    const cov60 = visKnown ? visCov60[ci] : 1.0;
    if (cuspCadence === 'zoom') {
      if (!holdCusps && !highMotion && visMaxS[ci] > 0.45) setStagger(pc, ((cuspTick + ci) % 3) === 0, 3);
      else setPc(pc, false, false, dt, dt, 1, 'semilag');
    } else if (cuspCadence === 'half') {
      const rrStride = Math.max(2, nC);
      const halfMax = useLazy ? visMaxS[ci] : 1.0;
      if (holdCusps) setPc(pc, false, halfMax > 0.45, dt, dt, 1, 'semilag');
      else if (highMotion && useLazy && halfMax <= 0.55) setPc(pc, false, false, dt, dt, 1, 'semilag');
      else if (halfMax > 0.45) setStagger(pc, (cuspTick % rrStride) === ci, rrStride);
      else setWarm(pc, (cuspTick % rrStride) === ci && ((Math.floor(cuspTick / rrStride) & 1) === 0), rrStride * 2);
    } else if (lazyEnabled && (nC >= 2 || preferStagger || hasLastViewH)) {
      if (holdCusps || (highMotion && visKnown && (maxS <= 0.55 || cov60 < 0.025))) {
        setPc(pc, false, holdCusps && (!visKnown || (maxS > 0.45 && cov60 >= 0.025)), dt, dt, 1, 'semilag');
      } else if (!visKnown || maxS > 0.45) {
        const stride = nC >= 2 ? (hasLastViewH ? nC * 2 : nC) : ((hasLastViewH && preferStagger) ? 4 : 2);
        setStagger(pc, (cuspTick % stride) === ci, stride);
      } else if (nC >= 2) {
        setWarm(pc, (cuspTick % nC) === ci && ((Math.floor(cuspTick / nC) & 1) === 0), nC * 2);
      } else {
        setWarm(pc, (cuspTick & 3) === 0, 4);
      }
    } else {
      if (holdCusps) setPc(pc, false, maxS > 0.45 && cov60 >= 0.025, dt, dt, 1, 'semilag');
      else if (highMotion && visKnown && (maxS <= 0.55 || cov60 < 0.025)) setPc(pc, false, false, dt, dt, 1, 'semilag');
      else if (maxS > 0.45 && cov60 >= 0.06) setPc(pc, true, true, dt, dt, 1, zoomAdv);
      else if (useLazy && maxS > 0.45) {
        const stride = (nC >= 3 || cov60 < 0.025) ? 3 : 2;
        setStagger(pc, ((cuspTick + ci) % stride) === 0, stride);
      } else if (useLazy) setWarm(pc, ((cuspTick + ci) % 4) === 0, 4);
      else setPc(pc, true, true, dt, dt, 1, zoomAdv);
    }
  }
  return pacingScratch;
}
