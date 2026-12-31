// surface-quality.js — The Surface's picture: its resolution, the facets of its handles and the bands of its cuts once it rests, and the look at
// its canvas.

import { createTorusMeter } from './fidelity-torus.js';
import { createPrintMeter } from './fidelity-printed.js';
import { engineDraws, runsOn } from './print-kinds.js';
import { figureMask } from './fidelity.js';
import { picToDomMatrix } from './fluid-domain.js';
import { inv, mul } from './hyp.js';
import { coatInk } from './plan-surface.js';
import { begunLate } from './rhythm.js';

export function createSurfaceQuality({
  page, meter, guests, c3El, getStage, getCutSelection, getSkipLog, isShown3, isDark, isPageHiddenNow,
}) {
  const { fidelity, clearSurfaceProbe, maybeScheduleSurfaceProbe } = meter;

  // A sharp raster can still contain a visibly faceted handle. Test the
  // last settled mesh off the drawing path, including a still first view.
  // The renderer declines stale, moving, cut or veiled meshes.
  let handleTimer = null, handleSample = null;
  function checkHandles() {
    handleTimer = null;
    if (!isShown3() || isPageHiddenNow() || guests.active()) return;
    const stage = getStage();
    // Highlight joins are measurable in cut views where the outer handle
    // silhouette is deliberately unavailable.
    const bands = stage?.cutBandInfo?.();
    if (bands) {
      getSkipLog()?.noteVisiblePanes();
      fidelity.observeCutBands({ ...bands, selection: getCutSelection?.(stage.deco?.selected) ?? null });
    }
    const sample = stage?.handleStats?.();
    if (!sample) return;
    handleSample = { stage, model: page.view.m, sample };
    if (sample.handleErrorPx >= 2) {
      fidelity.recordAnomaly('surface-faceting', { source: 'surface', ...sample, cooldownMs: 2000 });
    }
  }

  /** The page falls asleep: no mesh is waited for. */
  function rest() {
    if (handleTimer !== null) { clearTimeout(handleTimer); handleTimer = null; }
  }

  /** The mesh in sight, for the episode: what its stage counts of it, with the last look at its handles. */
  function getStats() {
    if (!isShown3() || guests.active()) return null;
    const stage = getStage(), stats = stage?.meshStats?.();
    return handleSample && handleSample.stage === stage && handleSample.model === page.view.m
      ? { ...stats, ...handleSample.sample } : stats || null;
  }

  // (a print that stands is asked at a quarter of the places: it is asked in every picture of a turn, where a flow is drawn anew in each)
  const torusMeter = createTorusMeter(), torusMeterStill = createTorusMeter(8), printMeter = createPrintMeter();
  /**
   * The ink that the picture of a flow is made of (fidelity-printed.js): the piece's own, or that of the window of finer ink where the engine has laid one over all that the figure reads. On a card alone that has finer ink for a figure
   * (plan-surface.js, coatInk): elsewhere the count goes by the picture, as it did. Its places are told anew for every picture of Play and of a slider there, and with the ink's that took twice to three times as long.
   */
  function inkOf(worn, m, fluid) {
    if (m?.kind !== 'H') return inkOnSheet(worn, m, fluid);
    const fm = (worn.frame?.near || worn.fine) && fluid.getFidelityMetrics?.(), piece = fm && fluid.getDomain?.(); if (piece?.kind !== 'H' || !piece.domHalf || piece.colorSym?.sheets) return null;
    // (a window of finer ink has all that the figure reads, or there is none: fluid-display-hyp-child.js. Its texels are as wide in the picture as in the middle of that, to a twentieth. Until Wed 30 Dec 2026 f× and 23f, which have one, were counted by the picture alone)
    if (fm.childActive) { const covers = inSteps(fm.centerPpt); return covers > 0 ? { piece, side: covers, covers } : null; }
    return { piece, side: fm.dyeRes, toPiece: (view) => mul(picToDomMatrix(m, piece).M, mul(m.st.view, inv(view))) };
  }
  /** Does the figure wear a flow, on a card that has finer ink for that? */
  const countsInk = (stage, print, fluid) => coatInk(stage.card?.(), begunLate(), 0, 1) > 0 && engineDraws(print.kind) && !!fluid?.isActive?.();
  /**
   * The picture of that flow as large as the engine drew it. On a lower level of the quality it has fewer pixels than the stage, and lies drawn out on that: 1000 a side for 2048, and 620 on the lowest.
   * (Until Thu 31 Dec 2026 nobody counted that. On a late card the top line gave 3333 1.1 px of the laptop's screen to one, sharp, where it had 1.9)
   */
  function asDrawn(worn, fluid) {
    const out = fluid.getFidelityMetrics?.()?.canvasUpscale;
    return out > 1 ? { ...worn, size: worn.size / out, ...(worn.high && { high: worn.high / out }) } : worn;
  }
  /** In steps of a fiftieth: while a window comes a texel of it is another number in every picture, and for another one the places of two thousand corners are read anew. */
  const inSteps = (many) => 2 ** (Math.round(32 * Math.log2(many)) / 32);
  /**
   * The same of a flat figure and of a round one, whose picture is laid over their sheet (torus-print.js, overSheet), by what the engine says of that: how many of its pixels a texel of the ink covers, with the window of finer ink over it, on the plane anywhere and
   * on the ball in the middle of the globe. (Until Wed 30 Dec 2026 their ink was not counted. 226 had 2.9 px of the laptop's screen to one by its picture, and a texel of its ink covers nine)
   */
  function inkOnSheet({ frame, size }, m, fluid) {
    const { cell } = frame ?? {}, fm = cell?.sides && fluid.getFidelityMetrics?.(), piece = fm && fluid.getDomain?.(); if (!piece || piece.kind !== m?.kind) return null;
    const flat = m.kind === 'E', many = flat ? (size * cell.k) / fm.ppt : (0.47 * cell.lens * size) / 2 / fm.centerPpt; if (!(many > 0 && many < Infinity)) return null;
    const side = inSteps(many);
    // (a step on the sheet is twice as long on the ball in the middle of the globe, and as long at its rim)
    return { piece, side, texels: flat ? () => side : (u, v) => (2 * side) / (1 + u * u + v * v) };
  }
  /** So many of its pixels to one of what it wears, { ppt, worstPpt }: of a picture that is stretched over the torus, or over another printed figure. null: a texel is a pixel. */
  function wornPpt({ stage, m, print, fluid }) {
    const canvasW = c3El?.width || 0, canvasH = c3El?.height || 0;
    // (any picture on the donut, and not a flow's alone: until Thu 31 Dec 2026 the top line called its stones sharp at a Length of 5, where one px of their picture lay over forty of his laptop's)
    const onDonut = print.torusMode === 'paint' && m?.kind === 'E' && m.st?.key === 'o', printedFluid = onDonut && engineDraws(print.kind);
    const tile = onDonut && (printedFluid || !runsOn(print.kind)) && !guests.active() && stage?.torusSampling?.();
    // (what lies open says so itself, `lies`, and the donut under a flow is asked nothing else here: until Fri 25 Dec 2026 its open tile was one pixel to a texel at any zoom, and sharp)
    const said = !tile && print.torusMode === 'paint' && !guests.active() && stage?.printSampling?.(), isInk = !!said && countsInk(stage, print, fluid), worn = isInk ? asDrawn(said, fluid) : said;
    return (tile && (printedFluid ? torusMeter : torusMeterStill)(tile, canvasW, canvasH)) || (worn && (worn.lies || !printedFluid) && printMeter({ ...worn, ink: isInk ? inkOf(worn, m, fluid) : null }, canvasW, canvasH)) || null;
  }
  /** Its resolution. */
  function sample(f) {
    const detail = wornPpt(f), { fluid } = f;
    const fm = detail && fluid?.hasDomain?.() && fluid.isActive?.() && fluid.getFidelityMetrics?.();
    // The hidden Pattern canvas supplies the solver's grid sizes. The
    // visible Surface supplies the display size and texel magnification.
    fidelity.sampleMetrics({
      source: 'surface', canvasW: c3El?.width || 0, canvasH: c3El?.height || 0, drsScale: 1,
      ...(detail || { ppt: 1, simPpt: 1 }),
      ...(fm?.source === 'fluid-e' && { simRes: fm.simRes, dyeRes: fm.dyeRes, displayFilter: fm.displayFilter, bloomLevels: fm.bloomLevels }),
    });
  }
  /**
   * What is told of the small Pattern's picture, with the scissors on, while the shape stands beside it: as sharp as the coarser of the two is. (Until Wed 30 Dec 2026 the shape was not asked: the top line said sharp, where oo had 2.9 px of the screen to one)
   */
  function withShape(picture, f) {
    const shape = wornPpt(f);
    return shape?.ppt > (picture.ppt ?? 0) ? { ...picture, ppt: shape.ppt, worstPpt: Math.max(shape.worstPpt ?? 0, picture.worstPpt ?? 0) } : picture;
  }

  /** What lies open, flat, and goes so many CSS px in one picture though nothing has moved it, has leapt: a pop, which no look at 32 px of the picture would tell. */
  const LEAP_PX = 2;
  let stood = null, gone = 0;                  // (gone: how far it has gone in all, CSS px. From one look of the meter to the next that is known, however many pictures lie between them)
  /**
   * How far what lies open went in this picture, CSS px. What moves it is a move or a zoom of the Pattern, by a hand, its run, a key or on the way back (page-open-hand.js), or the way of Unfold. (With little motion asked for it is home
   * at a stroke, and no hand has a part in it any more: until Fri 25 Dec 2026 that was a picture at rest to the meter, and another one: 16 pops in 24 ways home)
   */
  function wayOf(t, slid, ownWay) {
    const was = stood, view = page.view.m?.st?.view, zoom = page.view.patZoom, moved = !!was && (was.view !== view || was.zoom !== zoom);
    stood = slid && { view, zoom };
    if (!slid) return 0;
    if (was && !moved && !ownWay && slid.wentPx > LEAP_PX) fidelity.noteLocalFigurePop({ t, channel: 'layout', score: slid.wentPx, thresh: LEAP_PX, px: slid.wentPx, source: 'surface' });
    const px = slid.stepPx || (moved && !ownWay ? slid.wentPx : 0);
    gone += ownWay ? slid.wentPx : px;
    return px;
  }

  /**
   * Does the figure wear a print that goes on by itself while nothing moves the figure: the Clocks, whose scrolls fill and empty, or what he drew? (Of a flow the loop says whether it runs.) At rest the meter looks every 450 ms, and what
   * such a print does in that time is no pop. Until Sun 27 Dec 2026 nobody said it here, though on the Pattern the meter knows it by the print's name: 39 of the 53 pops that his laptop told on the evening before were of 2222 in the Clocks,
   * a closed figure that stood still. (`worn` as in sample: Plain wears none)
   */
  const goesOn = (print) => print?.torusMode === 'paint' && runsOn(print.kind) && !engineDraws(print.kind);

  let journey = null;
  /** Has the printed donut opened or closed since this was last asked? Unfold leads it there, and the Surface draws it (surface-guest.js). */
  function isUnfolding() {
    const unf = guests.view('unf'), was = journey;
    journey = unf?.onTorus?.() ? unf.pos() : null;
    return journey !== was;
  }

  /**
   * The Surface's own look, after its own draw: a decomposed view can show both panes. `step`: how far its camera went since the
   * picture before (surface-ghost.js).
   */
  function look({ t, m, stage, shown2Now, fstate, slidingNow, slid = null }, step) {
    handleSample = null;
    if (guests.active() || isPageHiddenNow()) {
      if (!shown2Now) clearSurfaceProbe();
      return;
    }
    if (!c3El || c3El.width < 32 || c3El.height < 32) return;
    // (the picture moves with the figure as well as with the eye. Until Wed 23 Dec 2026 the eye alone was asked: a printed figure on its way
    // through Unfold, played or under its slider, was looked at as one at rest is, twice a second, and judged as one. A fifth of all the
    // pops that his devices counted from 22 Dec on came of it)
    // (and where it lies open flat no eye turns it, though a hand is down on it: the hand slides it, and stands still)
    const does = stage?.loopState?.(t), turning = !slid && !!does?.animating, ownWay = isUnfolding() || !!does?.shaping, way = wayOf(t, slid, ownWay), slides = way > 0, moving = ownWay || turning || slides;
    if (!(turning || slides) && (stage?.handleStats || stage?.cutBandInfo) && handleTimer === null) handleTimer = setTimeout(checkHandles, 100);
    fidelity.observeSurfaceAlias(stage, t, isDark(), () =>
      stage === getStage() && m === page.view.m && isShown3() && !guests.active() && !isPageHiddenNow());
    if (!shown2Now) {
      // (what moves and not by its camera, as the donut that opens, moves by itself to the meter: nobody says how far it went. Nor does anybody where Unfold goes on under a hand that slides it)
      const { stepPx, zoomPx } = slid ? { stepPx: way, zoomPx: slid.zoomPx } : step ?? {}, zooming = zoomPx > 0.1, bySelf = !slidingNow && (slid ? ownWay : moving && !(stepPx > 0.05) && !zooming);
      maybeScheduleSurfaceProbe({
        moving, drawn: true, t, stepPx, zooming, sliding: slidingNow, discMask: figureMask(stage?.aside?.() ?? null), alive: !!(fstate.fluidRunning || fstate.hadPhase || bySelf || goesOn(page.print)), flat: slid && { gonePx: gone, openPx: slid.openPx, onePiece: slid.onePiece, inSight: slid.inSight },
      });
    }
  }

  return { rest, getStats, sample, withShape, look };
}
