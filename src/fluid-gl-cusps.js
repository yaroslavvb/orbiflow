// fluid-gl-cusps.js — Hyperbolic cusp visibility probing and adaptive pacing schedule for the fluid's engine (fluid-gl.js
// and its parts).

import { flag } from './flags.js';
import { bandPoint, toBand, unproject, projectInto } from './chart.js';
import { MAX_FLUID_WALLS } from './fluid-shaders-sim.js';
import { deviceView } from './device-profile.js';
import { cuspCadence, cuspZoomedNext } from './plan-fluid-parts.js';
import { UHP_ID, KLEIN_ID, BAND_ID, RADIAL_ID } from './chart-ids.js';

/** How far up a cusp the point (x, y, z) of the model is, by the cusp's own chart `m` (its Finv): s, or far below where it has none. */
function heightIn(m, x, y, z) {
  const den = (m[3] * x + m[4] * y + m[5] * z) + (m[6] * x + m[7] * y + m[8] * z);
  return den > 1e-6 ? -Math.log(den) : -1e9;
}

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
      const s = heightIn(cusps[ci].Finv, cq[0], cq[1], cq[2]);
      if (s > maxS) maxS = s;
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

/** Scratch of updateCuspVisibility: a point of the model, and where the chart draws one. */
const _q = [0, 0, 0], _at = [0, 0, 0];

/** The point of the model at the pixel (px, py) of a picture whose centre is (cx, cy) and radius Rpx, into `out`; false where the chart has none. */
function pixelToModel(G, px, py, cx, cy, Rpx, out) {
  const { chartId } = G;
  if (chartId === UHP_ID) {
    if (py >= G.y0) return false;
    const ux = (px - cx) / G.S;
    const uy = Math.max(0.002, (G.y0 - py) / G.S);
    const r2 = ux * ux + uy * uy;
    const rx = ux / uy;
    const ry = (r2 - 1) / (2 * uy);
    out[0] = G.cosA * rx + G.sinA * ry;
    out[1] = -G.sinA * rx + G.cosA * ry;
    out[2] = (r2 + 1) / (2 * uy);
    return true;
  }
  if (chartId === BAND_ID || chartId === RADIAL_ID) {
    let p;
    if (chartId === RADIAL_ID) p = unproject(G, px, py)?.p;                             // (a radial view: the chart's own inverse, chart.js)
    else {
      const bx = G.upright ? (cy - py) / G.S : (px - cx) / G.S;
      const by = G.upright ? (cx - px) / G.S : (cy - py) / G.S;
      if (Math.abs(by) < 1.56) p = bandPoint(bx, by);
    }
    if (!p) return false;
    out[0] = p[0]; out[1] = p[1]; out[2] = p[2];
    return true;
  }
  const x = (px - cx) / Rpx, y = -(py - cy) / Rpx, r2 = x * x + y * y;
  if (r2 >= 0.998) return false;
  if (chartId === KLEIN_ID) {
    out[2] = 1 / Math.sqrt(1 - r2);
    out[0] = x * out[2];
    out[1] = y * out[2];
  } else {
    const k = 1 / (1 - r2);
    out[0] = 2 * x * k;
    out[1] = 2 * y * k;
    out[2] = (1 + r2) * k;
  }
  return true;
}

/** Where such a picture draws the point (x, y, z) of the model, into `out`: off its left side where it draws it nowhere. */
function modelToPixel(G, x, y, z, cx, cy, Rpx, out) {
  const { chartId } = G;
  out[0] = out[1] = -1;
  if (chartId === UHP_ID) {
    const rx = G.cosA * x - G.sinA * y;
    const ry = G.sinA * x + G.cosA * y;
    const den = z - ry;
    if (den > 1e-6) {
      const uy = 1 / den;
      const ux = rx * uy;
      out[0] = cx + ux * G.S;
      out[1] = G.y0 - uy * G.S;
    }
  } else if (chartId === BAND_ID) {
    const b = toBand([x, y, z]);
    out[0] = G.upright ? cx - b[1] * G.S : cx + b[0] * G.S;
    out[1] = G.upright ? cy - b[0] * G.S : cy - b[1] * G.S;
  } else if (chartId === RADIAL_ID) {
    projectInto(G, [x, y, z], out);
  } else if (chartId === KLEIN_ID) {
    out[0] = cx + (x / z) * Rpx;
    out[1] = cy - (y / z) * Rpx;
  } else {
    const inv = 1 / (1 + z);
    out[0] = cx + x * inv * Rpx;
    out[1] = cy - y * inv * Rpx;
  }
}

/** Bring the point `q` home into the piece with those walls: over the wall that it is farthest beyond, until it is beyond none. */
function foldHome(q, walls, wallCount, inradiusCosh, maxFoldSteps) {
  let qx = q[0], qy = q[1], qz = q[2];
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
  q[0] = qx; q[1] = qy; q[2] = qz;
}

/**
 * How much of each cusp (the first four) the picture shows, by a grid of `sampleN` probes a side: how far up it the
 * probes reach (visMaxS), and the share of them that is up in it (visCov60, visCov45).
 */
export function updateCuspVisibility(state, domain, G, cx, cy, Rpx, W, H, M, inradiusCosh, maxFoldSteps, sampleN = 15) {
  const cusps = domain && domain.cusps;
  const nC = cusps ? Math.min(4, cusps.length) : 0;
  const { visMaxS, visCov60, visCov45 } = state;
  visMaxS.fill(-1e9);
  visCov60.fill(0);
  visCov45.fill(0);
  if (nC === 0 || !(W > 0) || !(H > 0)) {
    state.visValid = false;
    return;
  }
  const walls = domain.walls || [];
  const wallCount = Math.min(MAX_FLUID_WALLS, walls.length);
  const N = Math.max(5, sampleN | 0);
  let validSamples = 0;

  for (let iy = 0; iy < N; iy++) {
    for (let ix = 0; ix < N; ix++) {
      if (!pixelToModel(G, ((ix + 0.5) / N) * W, ((iy + 0.5) / N) * H, cx, cy, Rpx, _q)) continue;
      validSamples++;
      const x = _q[0], y = _q[1], z = _q[2];
      _q[0] = M[0] * x + M[1] * y + M[2] * z;
      _q[1] = M[3] * x + M[4] * y + M[5] * z;
      _q[2] = Math.sqrt(1 + _q[0] * _q[0] + _q[1] * _q[1]);
      foldHome(_q, walls, wallCount, inradiusCosh, maxFoldSteps);
      let bestC = -1;
      let bestS = -1e9;
      for (let ci = 0; ci < nC; ci++) {
        const s = heightIn(cusps[ci].Finv, _q[0], _q[1], _q[2]);
        if (s > bestS) {
          bestS = s;
          bestC = ci;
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
    const pz = -M[2] * dx - M[5] * dy + M[8] * dz;
    if (!(pz >= 1)) continue;
    modelToPixel(G, M[0] * dx + M[3] * dy - M[6] * dz, M[1] * dx + M[4] * dy - M[7] * dz, pz, cx, cy, Rpx, _at);
    const onPicture = _at[0] >= 0 && _at[0] <= W && _at[1] >= 0 && _at[1] <= H;
    if (onPicture && visMaxS[ci] < 0.92) visMaxS[ci] = 0.92;
  }
  state.visValid = true;
}

// (what the cadence's lever is handed in a call: kept by the module and filled before each call, so that a frame
// allocates nothing for it)
const cadenceS = { raw: 'auto', optsObj: null, activeMovingTouch: false, cuspCount: 0, gpuHot: false };

export function readCuspCadence(optsObj, readKnob, isTouch, isPhone, activeMovingTouch, cuspCount, gpuHot = false, dev = null) {
  const raw = optsObj && optsObj.cuspCadence ? optsObj.cuspCadence : readKnob('fluid.cuspCadence');
  // (the rest is cuspCadence of src/plan-fluid-parts.js, the old lines word for word, handed the view this is given
  // (src/fluid-gl-pace.js gives the view of the engine's detector's two flags, and no flags), and where none is given,
  // the view of the two flags)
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
