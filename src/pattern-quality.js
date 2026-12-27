// pattern-quality.js — The pattern's picture where no flow draws it: its resolution and its painter's switches of quality, frame by frame, and the
// look at its canvas.

import { density, densityShare } from './browser.js';

const above0 = (v) => Number.isFinite(v) && v > 0;
/**
 * Whose picture it is. The last one shown again, moved (plan-pattern.js, planReproject), is no other painter's, and no coarser: beside the
 * same place drawn, a point of it is a fifth of a unit of CIELAB away. Until Wed 23 Dec 2026 it was told as another painter at a lower
 * level, to and fro with every second or third picture of a drag, and each time the meter took a look at once and judged it as a switch.
 */
const isAgain = (path) => path === 'reproj', painterOf = (path) => (isAgain(path) ? 'chain-gl' : path);

export function createPatternQuality({
  page, meter, tell, c2El, getDisc, getFstate, getLodGov, getLastFrameBlurred, getSkipLog, noteResChanged,
  isClocksBallActive, activeRenderPath, isPageHiddenNow,
}) {
  const { fidelity, maybeScheduleNonFluidProbe } = meter;

  /** What the last sample found; null before the first. */
  let last = null;
  /**
   * The resolution that the pattern's painter says it drew at: its scale, and how many pixels of the screen a texel of its picture covers
   * (ppt; simPpt: a texel of what that picture is made from). The painter knows the canvas alone; where that has a part of the screen's
   * pixels (page-lod.js, setShare), the picture has as much less.
   * @returns {{ ppt: number, simPpt: number, drsScale: number, transitionKind: string }} with the switch of quality since the last ('': none)
   */
  function sampleNonFluidFidelity({ slidingNow = false, exposurePx = 0, t } = {}) {
    const disc = getDisc(), fstate = getFstate(), print = page.print.kind;
    const ls = disc.lodState ? disc.lodState() : null, li = disc.lodInfo ? disc.lodInfo() : { drsScale: 1, patScale: 1 };
    const share = densityShare(), drs = share * Math.max(0.25, above0(ls?.scale) ? ls.scale : Math.min(li.drsScale || 1, li.patScale || 1));
    const path = isClocksBallActive(print) ? 'clocks-ball-gl' : (ls?.renderPath || disc.renderPath?.() || '');
    const bInfo = disc.blurInfo?.(), faceSize = Number.isFinite(bInfo?.sphereFaceSize) ? bInfo.sphereFaceSize : 0;
    const rpx = disc.Rpx?.() || 0;
    let ppt = above0(ls?.ppt) ? ls.ppt : above0(li.ppt) ? li.ppt : 1 / drs;
    if (!ls && !above0(li.ppt)) {
      if (path === 'domain-gl' && above0(bInfo?.atlasPpt)) ppt = Math.max(ppt, 1 / bInfo.atlasPpt);
      if (page.view.m?.kind === 'S' && path === 'sphere-gl' && faceSize > 0 && rpx > 0) {
        const dpr = density();
        ppt = Math.max(ppt, (2 * rpx * dpr) / faceSize);
      }
    }
    ppt /= share;
    const simPpt = above0(ls?.simPpt) ? ls.simPpt : ppt;
    tell.metrics({ ppt, simPpt, drsScale: drs, source: print, canvasW: c2El?.width || 0, canvasH: c2El?.height || 0, dyeRes: faceSize }, exposurePx);

    if (isAgain(path) && last?.print === print) return { ppt, simPpt, drsScale: drs, transitionKind: '' };
    const collar = !!(ls?.coarseCollar || fstate.fastCollar), still = !!fstate.inLodStill;
    const now = {
      print, path: painterOf(path), drs, share, ppt, collar, still,
      reduced: collar || still || !!(ls ? ls.reduced : drs < 0.97 || ppt > 1.12),
      source: ls?.source || (collar ? 'coarse-collar' : still ? 'lod-still' : drs < 0.97 ? 'drs' : 'full'),
    };
    const transitionKind = last?.print === print ? noteSwitch(now, last, fstate, slidingNow, t) : '';
    last = now;
    return { ppt, simPpt, drsScale: drs, transitionKind };
  }

  /** What the painter switched since the last sample, told to the tracker and to the episode. @returns {string} its kind ('': nothing) */
  function noteSwitch(now, was, fstate, slidingNow, t) {
    let kind = '';
    if (now.path && was.path && now.path !== was.path) {
      kind = 'render-path-switch';
      fidelity.noteTransition(kind, { t, fromPath: was.path, toPath: now.path });
    }
    if (now.drs !== was.drs) noteResChanged();
    const drsStep = Math.abs(now.drs - was.drs), switched = now.reduced !== was.reduced || now.collar !== was.collar || now.still !== was.still;
    const jumped = drsStep >= 0.08 || Math.abs(now.ppt - was.ppt) / Math.max(1, was.ppt) >= 0.14;
    if (!switched && !jumped) return kind;
    const fromDrs = +was.drs.toFixed(2), toDrs = +now.drs.toFixed(2);
    // (a scale of the painter's own. How far what it reads from is stretched is in that number too, and goes with the place on a ball's map and with the zoom: until Sun 27 Dec 2026 Play over Peirce's map was told for a scale that flickers)
    if (drsStep >= 0.15 && (now.share !== was.share || /drs|2d-pool/.test(`${now.source} ${was.source}`))) {
      const lastFrameBlurred = getLastFrameBlurred();
      const duringMotion = !!(fstate.didMove || fstate.keepMoving || fstate.animating || fstate.restSnap || lastFrameBlurred);
      fidelity.noteTransition('drs-snap', { t, fromScale: fromDrs, toScale: toDrs, abrupt: false, duringMotion });
      getSkipLog()?.recordTierChange({ kind: 'drs-snap', fromDrs, toDrs, reason: (fstate.restSnap || getLodGov().justRestored) ? 'rest-snap' : 'lod-drs' });
      return 'drs-snap';
    }
    kind = switched ? 'lod-switch' : 'quality-switch';
    fidelity.noteTransition(kind, {
      t, fromReduced: was.reduced, toReduced: now.reduced, fromScale: fromDrs, toScale: toDrs,
      fromPpt: +was.ppt.toFixed(2), toPpt: +now.ppt.toFixed(2), lodSource: now.source, renderPath: now.path,
      duringMotion: !!(fstate.didMove || fstate.keepMoving || fstate.animating || slidingNow),
    });
    getSkipLog()?.recordTierChange({ kind, fromDrs, toDrs, reason: now.source });
    return kind;
  }

  // The frame of the last look, and the last atlas that a domain was drawn from (its texels to a pixel).
  let lookedPath = '', lookedMoving = false, lookedBlur = false, lookedDrs = 1, atlasPpt = 1;

  /** A picture that a stretched atlas drew, and another painter draws sharp from this frame on. */
  function watchAtlas(path, bInfo, source) {
    if (path === 'domain-gl') {
      if (above0(bInfo?.atlasPpt)) atlasPpt = bInfo.atlasPpt;
    } else if (lookedPath === 'domain-gl' && (path === 'chain-gl' || path === '2d')) {
      if (atlasPpt < 0.72) {
        fidelity.recordAnomaly('zoom-quality-pop', {
          fromPath: 'domain-gl', toPath: path, atlasPpt: +atlasPpt.toFixed(3), severity: atlasPpt < 0.5 ? 'high' : 'medium', source,
        });
      }
      atlasPpt = 1;
    }
  }

  /** What changed since the last picture, handed to the probe that reads the canvas (meter-probes.js says which pictures). */
  function look(f) {
    const { disc, fstate, blurNow, slidingNow, nonFluidZoomSettled, sampled } = f, source = page.print.kind;
    const cStats = disc.commaStats?.();
    if (Number.isFinite(cStats?.maxSpanFrac) && cStats.maxSpanFrac > 0.85) {
      fidelity.recordAnomaly('comma-screen-fill', { maxSpanFrac: +cStats.maxSpanFrac.toFixed(3), severity: 'high', source });
    }
    const renderPath = painterOf(activeRenderPath(disc, source) || '2d');
    watchAtlas(renderPath, disc.blurInfo?.(), source);
    const moving = !!(fstate.didMove || fstate.zoomChanged || fstate.hadSlide || fstate.hadPhase), drsScale = sampled.drsScale;
    const renderPathChanged = lookedPath !== '' && renderPath !== lookedPath, motionOnset = moving && !lookedMoving;
    const blurChanged = blurNow !== lookedBlur, drsChanged = Math.abs(drsScale - lookedDrs) >= 0.05;
    lookedPath = renderPath; lookedMoving = moving; lookedBlur = blurNow; lookedDrs = drsScale;
    if (isPageHiddenNow() || !c2El || c2El.width < 32 || c2El.height < 32) return;
    maybeScheduleNonFluidProbe({
      source, renderPath, renderPathChanged, motionOnset, moving, restSnap: !!fstate.restSnap, blurChanged, drsChanged,
      lodChanged: sampled.transitionKind !== '' || drsChanged || renderPathChanged, zoomSettled: nonFluidZoomSettled,
      causeHint: sampled.transitionKind || (nonFluidZoomSettled ? 'quality-switch' : ''),
      blurActive: blurNow, drsScale, ppt: fidelity.ppt() || (1 / drsScale),
      discMask: f.discMask, isHyperbolicDisc: f.isHyperbolicDisc, isUhPlane: f.isUhPlane, isCircularOrRosette: f.isCircularOrRosette, isDeep: f.isDeep, evenSides: f.evenSides,
      stepPx: f.stepPx, zooming: f.fidZoomingNow, sliding: slidingNow, held: f.playCtrl.getPlay()?.kind !== 'go', t: f.t,
    });
  }

  return { sampleNonFluidFidelity, look };
}
