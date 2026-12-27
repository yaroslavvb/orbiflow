// paused-stars.js — The stars of a paused picture: a few bright points of a flow that stands still, carried with the view and looked at
// again, so that a picture which changes though nothing flows is seen.

import { transportChartPoints, extractBackbufferSurveyHits, measureBackbufferStarPatches, middleOf } from './fidelity.js';

// A look reads 32 × 4 px: a survey one from each of its sites, a look at the stars 4 × 4 around each of at most eight.
const LOOK_BYTES = 32 * 4 * 4, SITES = 128, WATCHED = 8, WAITING = 16;

/** The disc that the picture ends at, as far out as a star can be trusted (null: it ends at none). (The places of this file count from the foot, as the card's do) */
const rimOf = ({ chartNow, discMask }) => (discMask && discMask[0] > 0 && discMask[1] > 0
  ? { rx: discMask[0], ry: discMask[1], cx: middleOf(discMask)[0], cy: 1 - middleOf(discMask)[1], most: chartNow === 'globe' ? 0.85 : 0.955 } : null);
const inRim = (rim, u, v) => !rim || Math.hypot((u - rim.cx) / rim.rx, (v - rim.cy) / rim.ry) <= rim.most;

const allFar = (list, p, dist) => list.every((s) => Math.hypot(s.u - p.u, s.v - p.v) >= dist);

/** Where the picture is searched for stars, others at each turn: along the rim of its disc, or in four bands near its upper and its lower edge. */
function surveySites({ kind, chart }, rim, { wPx, hPx }, turn) {
  const texU = 1 / wPx, texV = 1 / hPx, pts = [], boxes = [];
  const take = (u0, v0) => {
    const sx = Math.round(u0 * wPx - 0.5), sy = Math.round(v0 * hPx - 0.5);
    const u = (sx + 0.5) * texU, v = (sy + 0.5) * texV, slot = boxes.length;
    if (!(sx >= 4 && sx <= wPx - 5 && sy >= 4 && sy <= hPx - 5 && inRim(rim, u, v))) return;
    pts.push({ u, v });
    boxes.push({ sx, sy, dx: slot & 31, dy: slot >> 5, w: 1, h: 1 });
  };
  if (rim) {
    const rings = chart === 'globe' ? [0.72] : kind === 'H' ? [0.892, 0.908, 0.922, 0.935] : [0.896];
    for (let k = 0; k < 512 && boxes.length < SITES; k++) {
      const ang = (k + 0.37 * turn) * (2 * Math.PI / 512), q = rings[(k + turn) % rings.length];
      take(rim.cx + Math.cos(ang) * q * rim.rx, rim.cy + Math.sin(ang) * q * rim.ry);
    }
  } else {
    const bands = [0.08, 0.14, 0.86, 0.92];
    for (let i = 0; i < SITES; i++) take(0.06 + (((i + 0.31 * turn) % 32) / 31) * 0.88, bands[i & 3]);
  }
  return { pts, boxes };
}

export function createPausedStars({ meter, tell, isPageHiddenNow }) {
  const { fidelity, scheduleFidelityReadback } = meter;

  // The stars that are watched, those that wait for a place, and the sites of a survey that is on its way (null: none).
  let stars = [], waiting = [], survey = null;
  // What was asked before the last reset is not heard. The surveys asked for and answered since, the looks since the last search, and the next star's name.
  let epoch = 0, surveys = 0, answers = 0, looks = 0, nextId = 1;
  let pictureKey = '', canvasGen = -1;

  function reset() {
    epoch++;
    surveys = 0; answers = 0; looks = 0;
    waiting.length = 0; stars.length = 0;
    survey = null;
  }

  const starOf = ({ u, v }) => ({ id: nextId++, u, v, borderStreak: 0, shiftEpoch: 0 });

  /** The view has moved: every point goes with it, and is lost where it leaves the picture or its safe rim. */
  function carry(step, rim) {
    const moved = (list) => transportChartPoints({ ...step, points: list }).map((p) => (p && inRim(rim, p.u, p.v) ? p : null));
    const kept = (list) => {
      const at = moved(list);
      at.forEach((p, i) => { if (p) { list[i].u = p.u; list[i].v = p.v; } });
      return list.filter((_, i) => at[i]);
    };
    if (stars.length) stars = kept(stars);
    if (waiting.length) waiting = kept(waiting);
    if (survey) moved(survey).forEach((p, i) => { survey[i] = p; });
  }

  /** A search for stars: single pixels all over their sites. The bright ones wait for a place, and with enough of them the watch begins. */
  function search(f, rim) {
    const { wPx, hPx } = f.fm, { pts, boxes } = surveySites(f.cameraStep, rim, f.fm, surveys++), asked = epoch;
    const sent = boxes.length > 0 && fidelity.sampleBackbuffer(wPx, hPx, {
      boxes,
      flush: true,
      receive(bytes) {
        if (survey === pts) survey = null;
        if (asked !== epoch || bytes?.length !== LOOK_BYTES) return;
        for (const hit of extractBackbufferSurveyHits(bytes, pts, { maxOut: WAITING, minLuma: 0.28, maxLuma: 0.74, minDistUv: 0.025 })) {
          if (!allFar(waiting, hit, 0.025)) continue;
          waiting.push({ u: hit.u, v: hit.v });
          if (waiting.length >= WAITING) break;
        }
        answers++;
        if (waiting.length >= 6 || (answers >= 3 && waiting.length >= 2)) {
          stars = waiting.splice(0, WATCHED).map(starOf);
          looks = 0; answers = 0;
        }
      },
    });
    if (sent) { survey = pts; scheduleFidelityReadback(true); }
  }

  /** A look at the stars: the pixels around each. */
  function look(f) {
    const { wPx, hPx } = f.fm;
    const sites = stars.map(({ id, u, v, shiftEpoch }) => ({
      id, u, v, shiftEpoch,
      sx: Math.max(0, Math.min(wPx - 4, Math.round(u * wPx - 2.0))), sy: Math.max(0, Math.min(hPx - 4, Math.round(v * hPx - 2.0))),
    }));
    const asked = epoch;
    const told = { t: f.t, source: f.fm.source || f.print.kind || 'fluid-h', moving: true, zooming: f.fidZoomingNow, speedPx: f.stepPxCombined, paused: true };
    const sent = fidelity.sampleBackbuffer(wPx, hPx, {
      boxes: sites.map(({ sx, sy }, i) => ({ sx, sy, dx: i * 4, dy: 0, w: 4, h: 4 })),
      flush: true,
      receive(bytes) {
        if (asked !== epoch || bytes?.length !== LOOK_BYTES) return;
        const seen = measureBackbufferStarPatches(bytes, sites.length, 32, 4);
        const pop = fidelity.observePausedStarSamples(samplesOf(sites, seen, wPx, hPx), told);
        looks++;
        if (looks >= 36) { stars.length = 0; looks = 0; }
        if (pop) tell.pop();
      },
    });
    if (sent) scheduleFidelityReadback(true);
  }

  /** What a look saw of each star, for the tracker. A star that is lost makes room for one that waits. */
  function samplesOf(sites, seen, wPx, hPx) {
    const samples = sites.map((site, i) => judge(site, seen[i], wPx, hPx));
    while (stars.length < WATCHED && waiting.length) {
      const next = waiting.shift();
      if (allFar(stars, next, 0.020)) stars.push(starOf(next));
    }
    return samples;
  }

  /** One star in a look: where its light stands mends its place; blown out, or on the border or in a flat ground too long, it is let go. */
  function judge(site, light, wPx, hPx) {
    const valid = Boolean(light?.valid), peakLuma = light?.peakLuma || 0, contrast = light?.contrast || 0;
    const saturated = peakLuma >= 0.785, flat = valid && contrast < 0.025;
    const interior = valid && Math.abs(light.dxGrid) <= 0.6 && Math.abs(light.dyGrid) <= 0.6;
    const star = stars.find((s) => s.id === site.id), inPlace = Boolean(star && site.shiftEpoch === star.shiftEpoch);
    if (inPlace && !saturated && !flat && valid && peakLuma >= 0.14) {
      const du = (site.sx + light.dxGrid + 2.0) * (1 / wPx) - site.u, dv = (site.sy + light.dyGrid + 2.0) * (1 / hPx) - site.v;
      if (!interior || Math.hypot(du * wPx, dv * hPx) > 0.45) {
        const gain = interior ? 0.20 : 0.75, u = star.u + gain * du, v = star.v + gain * dv;
        if (u >= 0.005 && u <= 0.995 && v >= 0.005 && v <= 0.995) {
          star.u = u; star.v = v;
          if (!interior) star.shiftEpoch++;
        }
      }
      star.borderStreak = interior ? 0 : star.borderStreak + 1;
    } else if (star && flat) star.borderStreak += 2;
    if (star && (saturated || star.borderStreak >= 6)) stars.splice(stars.indexOf(star), 1);
    return { id: site.id, valid: inPlace && interior && !saturated && contrast >= 0.04 && peakLuma >= 0.24 && peakLuma <= 0.78, peakLuma };
  }

  /** The stars in one frame of a flow's picture. */
  function frame(f) {
    const { m, fm, box, disc, fluid, fstate, chartNow } = f;
    if (!(f.activeDraw && fm?.wPx > 0 && fm?.hPx > 0)) return;
    if (!f.pausedNow || f.hadQualityTransition || f.dimensionsChanged || fluid.hasActiveBrush?.() || isPageHiddenNow()) {
      if (stars.length || survey) reset();
      return;
    }
    const W = box?.width > 0 ? box.width : fm.wPx, H = box?.height > 0 ? box.height : fm.hPx;
    const key = `${m?.kind || 'H'}:${chartNow}:${W}x${H}:${fm.wPx}x${fm.hPx}`, gen = fidelity.canvasGeneration();
    if (key !== pictureKey || gen !== canvasGen) {
      reset();
      pictureKey = key; canvasGen = gen;
    }
    const rim = rimOf(f);
    carry({ ...f.cameraStep, W, H }, rim);
    const moving = fstate.didMove || f.slidingNow || f.fidZoomingNow || disc.moving() || f.wheelActiveNow || f.stepPxCombined >= 0.05;
    if (!survey && stars.length < 2) search(f, rim);
    else if (moving && survey) scheduleFidelityReadback(true);
    else if (moving) look(f);
  }

  return { reset, frame };
}
