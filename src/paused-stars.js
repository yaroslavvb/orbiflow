// paused-stars.js — The stars of a paused picture: a few bright points of a flow that stands still, carried with the view and looked at
// again, so that a picture which changes though nothing flows is seen.

import { transportChartPoints, extractBackbufferSurveyHits, measureBackbufferStarPatches } from './fidelity.js';

export function createPausedStars({ meter, getSkipLog, isPageHiddenNow }) {
  const { fidelity, scheduleFidelityReadback, markMetaDirty, schedulePaintLatency } = meter;

  const pausedStarState = { epoch: 0, nextId: 1, discoverSeq: 0, discTiles: 0, trackCount: 0, candBank: [], stars: [], pending: null, chartKey: '', fidGen: -1 };
  function resetPausedStarProbe() {
    pausedStarState.epoch++;
    pausedStarState.discoverSeq = 0;
    pausedStarState.discTiles = 0;
    pausedStarState.trackCount = 0;
    pausedStarState.candBank.length = 0;
    pausedStarState.stars.length = 0;
    pausedStarState.pending = null;
  }

  /** The paused picture's stars: a few bright points of it, carried with the view and looked at again, so that a picture which changes though nothing flows is seen. */
  function samplePausedStars(f) {
    const { t, m, print, disc, fluid, fstate, box, cameraStep, activeDraw, chartNow, discMask, slidingNow, fidZoomingNow, wheelActiveNow, stepPxCombined, dimensionsChanged, fm, pausedNow, hadQualityTransition } = f;
    if (!(activeDraw && fm?.wPx > 0 && fm?.hPx > 0)) return;
    const curW = box?.width > 0 ? box.width : fm.wPx, curH = box?.height > 0 ? box.height : fm.hPx;
    const pausedProbeOk = pausedNow && !hadQualityTransition && !dimensionsChanged && !fluid.hasActiveBrush?.() && !isPageHiddenNow();
    if (!pausedProbeOk) {
      if (pausedStarState.stars.length || pausedStarState.pending) resetPausedStarProbe();
    } else {
      const chartKey = `${m?.kind || 'H'}:${chartNow}:${curW}x${curH}:${fm.wPx}x${fm.hPx}`;
      const fidGen = fidelity.canvasGeneration();
      if (chartKey !== pausedStarState.chartKey || fidGen !== pausedStarState.fidGen) {
        resetPausedStarProbe();
        pausedStarState.chartKey = chartKey;
        pausedStarState.fidGen = fidGen;
      }
      const transportArgs = { ...cameraStep, W: curW, H: curH };
      const hasDisc = Boolean(discMask && discMask[0] > 0 && discMask[1] > 0);
      const inSafeRim = (u, v) => {
        if (!hasDisc) return true;
        const q = Math.hypot((u - (discMask[3] ?? 0.5)) / discMask[0], (v - 0.5) / discMask[1]);
        return q <= (chartNow === 'globe' ? 0.85 : 0.955);
      };
      if (pausedStarState.stars.length) {
        const movedStars = transportChartPoints({ ...transportArgs, points: pausedStarState.stars });
        const nextStars = [];
        for (let i = 0; i < pausedStarState.stars.length; i++) {
          const ms = movedStars[i], prevS = pausedStarState.stars[i];
          if (ms && inSafeRim(ms.u, ms.v)) {
            nextStars.push({
              id: prevS.id, u: ms.u, v: ms.v,
              borderStreak: prevS.borderStreak || 0,
              shiftEpoch: prevS.shiftEpoch || 0,
            });
          }
        }
        pausedStarState.stars = nextStars;
      }
      if (pausedStarState.candBank.length) {
        const movedBank = transportChartPoints({ ...transportArgs, points: pausedStarState.candBank });
        const nextBank = [];
        for (let i = 0; i < pausedStarState.candBank.length; i++) {
          const mb = movedBank[i];
          if (mb && inSafeRim(mb.u, mb.v)) nextBank.push({ u: mb.u, v: mb.v });
        }
        pausedStarState.candBank = nextBank;
      }
      if (pausedStarState.pending?.pts?.length) {
        const movedPend = transportChartPoints({ ...transportArgs, points: pausedStarState.pending.pts });
        for (let i = 0; i < pausedStarState.pending.pts.length; i++) {
          const mp = movedPend[i];
          if (mp && inSafeRim(mp.u, mp.v)) {
            pausedStarState.pending.pts[i].u = mp.u;
            pausedStarState.pending.pts[i].v = mp.v;
          } else {
            pausedStarState.pending.pts[i] = null;
          }
        }
      }
      const starMoving = Boolean(
        fstate.didMove || fstate.zoomChanged || slidingNow || fidZoomingNow
        || disc.moving() || wheelActiveNow || stepPxCombined >= 0.05
      );
      if (!pausedStarState.pending && pausedStarState.stars.length < 2) {
        const pts = [];
        const boxes = [];
        const wPx = fm.wPx, hPx = fm.hPx;
        const texU = 1 / wPx, texV = 1 / hPx;
        const seq = pausedStarState.discoverSeq++;
        if (hasDisc) {
          const rx = discMask[0], ry = discMask[1], cxFrac = discMask[3] ?? 0.5;
          const qRing = transportArgs.kind === 'H' ? [0.892, 0.908, 0.922, 0.935] : [0.896];
          for (let k = 0; k < 512 && boxes.length < 128; k++) {
            const ang = (k + 0.37 * seq) * (2 * Math.PI / 512);
            const qTarget = chartNow === 'globe' ? 0.72 : qRing[(k + seq) % qRing.length];
            const u0 = cxFrac + Math.cos(ang) * qTarget * rx, v0 = 0.5 + Math.sin(ang) * qTarget * ry;
            const sx = Math.round(u0 * wPx - 0.5), sy = Math.round(v0 * hPx - 0.5);
            const u = (sx + 0.5) * texU, v = (sy + 0.5) * texV;
            if (sx >= 4 && sx <= wPx - 5 && sy >= 4 && sy <= hPx - 5 && inSafeRim(u, v)) {
              const slot = boxes.length;
              pts.push({ u, v });
              boxes.push({ sx, sy, dx: slot & 31, dy: slot >> 5, w: 1, h: 1 });
            }
          }
        } else {
          const vBands = [0.08, 0.14, 0.86, 0.92];
          for (let i = 0; i < 128; i++) {
            const u0 = 0.06 + (((i + 0.31 * seq) % 32) / 31) * 0.88;
            const v0 = vBands[i & 3];
            const sx = Math.round(u0 * wPx - 0.5), sy = Math.round(v0 * hPx - 0.5);
            const u = (sx + 0.5) * texU, v = (sy + 0.5) * texV;
            if (sx >= 4 && sx <= wPx - 5 && sy >= 4 && sy <= hPx - 5) {
              const slot = boxes.length;
              pts.push({ u, v });
              boxes.push({ sx, sy, dx: slot & 31, dy: slot >> 5, w: 1, h: 1 });
            }
          }
        }
        const epoch = pausedStarState.epoch;
        const pend = { kind: 'discover', pts };
        const sent = boxes.length > 0 && fidelity.sampleBackbuffer(wPx, hPx, {
          boxes,
          flush: true,
          receive(bytes) {
            if (pausedStarState.pending === pend) pausedStarState.pending = null;
            if (epoch !== pausedStarState.epoch || bytes?.length !== 512) return;
            const hits = extractBackbufferSurveyHits(bytes, pend.pts, { maxOut: 16, minLuma: 0.28, maxLuma: 0.74, minDistUv: 0.025 });
            for (const pk of hits) {
              if (pausedStarState.candBank.every((s) => Math.hypot(s.u - pk.u, s.v - pk.v) >= 0.025)) {
                pausedStarState.candBank.push({ u: pk.u, v: pk.v });
                if (pausedStarState.candBank.length >= 16) break;
              }
            }
            pausedStarState.discTiles++;
            if (pausedStarState.candBank.length >= 6 || (pausedStarState.discTiles >= 3 && pausedStarState.candBank.length >= 2)) {
              pausedStarState.trackCount = 0;
              const take = pausedStarState.candBank.splice(0, 8);
              pausedStarState.stars = take.map((c) => ({
                id: pausedStarState.nextId++, u: c.u, v: c.v, borderStreak: 0, shiftEpoch: 0,
              }));
              pausedStarState.discTiles = 0;
            }
          },
        });
        if (sent) { pausedStarState.pending = pend; scheduleFidelityReadback(true); }
      } else if (!pausedStarState.pending && pausedStarState.stars.length >= 2 && starMoving) {
        const wPx = fm.wPx, hPx = fm.hPx;
        const texU = 1 / wPx, texV = 1 / hPx;
        const trackStars = pausedStarState.stars.slice(0, 8);
        const boxes = [];
        const snapPts = [];
        for (let s = 0; s < trackStars.length; s++) {
          const stUv = trackStars[s];
          const sx0 = Math.max(0, Math.min(wPx - 4, Math.round(stUv.u * wPx - 2.0)));
          const sy0 = Math.max(0, Math.min(hPx - 4, Math.round(stUv.v * hPx - 2.0)));
          boxes.push({ sx: sx0, sy: sy0, dx: s * 4, dy: 0, w: 4, h: 4 });
          snapPts.push({ id: stUv.id, u: stUv.u, v: stUv.v, sx0, sy0, shiftEpoch: stUv.shiftEpoch || 0 });
        }
        const epoch = pausedStarState.epoch, sampleT = t, speedPx = stepPxCombined;
        const zooming = fidZoomingNow, src = fm?.source || print?.kind || 'fluid-h';
        const sent = fidelity.sampleBackbuffer(wPx, hPx, {
          boxes,
          flush: true,
          receive(bytes) {
            if (epoch !== pausedStarState.epoch || bytes?.length !== 512) return;
            const meas = measureBackbufferStarPatches(bytes, snapPts.length, 32, 4);
            const obs = [];
            for (let i = 0; i < snapPts.length; i++) {
              const mStar = meas[i];
              const peakL = mStar?.peakLuma || 0;
              const contrast = mStar?.contrast || 0;
              const saturated = peakL >= 0.785;
              const interior = Boolean(mStar?.valid) && Math.abs(mStar.dxGrid) <= 0.6 && Math.abs(mStar.dyGrid) <= 0.6;
              const live = pausedStarState.stars.find((x) => x.id === snapPts[i].id);
              const epochOk = Boolean(live && snapPts[i].shiftEpoch === (live.shiftEpoch || 0));
              const flatBg = Boolean(mStar?.valid && contrast < 0.025);
              if (epochOk && !saturated && !flatBg && mStar?.valid && peakL >= 0.14) {
                const du = (snapPts[i].sx0 + mStar.dxGrid + 2.0) * texU - snapPts[i].u;
                const dv = (snapPts[i].sy0 + mStar.dyGrid + 2.0) * texV - snapPts[i].v;
                const gain = interior ? 0.20 : 0.75;
                if (!interior || Math.hypot(du * wPx, dv * hPx) > 0.45) {
                  const nu = live.u + gain * du;
                  const nv = live.v + gain * dv;
                  if (nu >= 0.005 && nu <= 0.995 && nv >= 0.005 && nv <= 0.995) {
                    live.u = nu; live.v = nv;
                    if (!interior) live.shiftEpoch = (live.shiftEpoch || 0) + 1;
                  }
                }
                live.borderStreak = interior ? 0 : (live.borderStreak || 0) + 1;
              } else if (live && flatBg) {
                live.borderStreak = (live.borderStreak || 0) + 2;
              }
              const drop = saturated || (live && live.borderStreak >= 6);
              if (drop && live) {
                const idx = pausedStarState.stars.indexOf(live);
                if (idx >= 0) pausedStarState.stars.splice(idx, 1);
              }
              obs.push({
                id: snapPts[i].id,
                valid: Boolean(epochOk && mStar?.valid && interior && !saturated && contrast >= 0.04 && peakL >= 0.24 && peakL <= 0.78),
                peakLuma: peakL,
              });
            }
            while (pausedStarState.stars.length < 8 && pausedStarState.candBank.length) {
              const c = pausedStarState.candBank.shift();
              if (c && pausedStarState.stars.every((s) => Math.hypot(s.u - c.u, s.v - c.v) >= 0.020)) {
                pausedStarState.stars.push({ id: pausedStarState.nextId++, u: c.u, v: c.v, borderStreak: 0, shiftEpoch: 0 });
              }
            }
            const pop = fidelity.observePausedStarSamples(obs, {
              t: sampleT, source: src, moving: starMoving, zooming, speedPx, paused: true,
            });
            pausedStarState.trackCount++;
            if (pausedStarState.trackCount >= 36) {
              pausedStarState.stars.length = 0;
              pausedStarState.trackCount = 0;
            }
            if (pop) {
              markMetaDirty();
              schedulePaintLatency(true);
              getSkipLog()?.onPopsChanged();
            }
          },
        });
        if (sent) scheduleFidelityReadback(true);
      } else if (pausedStarState.pending && starMoving) {
        scheduleFidelityReadback(true);
      }
    }
  }

  return { resetPausedStarProbe, samplePausedStars };
}
