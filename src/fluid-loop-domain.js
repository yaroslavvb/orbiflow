// fluid-loop-domain.js — the piece of surface that the loop's fluid is kept on (fluid-domain.js): made when the surface
// changes, handed to the engine with the ink that stays, and, while a slider changes the surface at every frame, rebuilt in
// slices after a frame is handed over, no more often than a rebuild costs (slider-pace.js).

import { ABOUT, baseFluidDomain, buildFluidDomain, domainShapeKey, pieceAbout, shapeOfKey, tcKeySuffix, picToDomMatrix } from './fluid-domain.js';
import { jetVelocityGrid } from './jet-velocity-grid.js';
import { tcTakeUp, tcToldFrom } from './tc-kernel.js';
import { mul, inv } from './hyp.js';
import { specksBetween, waysBetween } from './tc-inks.js';
import { isSlid, middleOf, slideBetween } from './fluid-domain-slide.js';
import { readRealNow } from './perf.js';
import { flag } from './flags.js';
import { SLIDER_SLOW_WAIT, sliderWait, sliceSharesTurn } from './slider-pace.js';
import { createSlideShow } from './fluid-loop-slide.js';
import { showsLength } from './fluid-ring-round.js';
import { pieceBurst, jetsSlice } from './plan-fluid-loop.js';

const SLIDER_DOMAIN_STRIDE = 4;
// (the slack's own wait between two rebuilds: src/slider-pace.js, sliderWait; SLIDER_SLOW_WAIT where a rebuild is dear)
const NOOP_GPU = () => {};

function domainTopologyKey(m, shapeKey) {
  if (!m || !shapeKey) return '';
  if (m.kind === 'H') {
    const p1 = shapeKey.indexOf('|'), p2 = p1 >= 0 ? shapeKey.indexOf('|', p1 + 1) : -1, p3 = p2 >= 0 ? shapeKey.indexOf('|', p2 + 1) : -1;
    return p3 >= 0 ? shapeKey.slice(0, p3) : shapeKey;
  }
  if (m.kind === 'E') {
    // (a colouring or a timing is on: the fluid's torus is another one, tcKeySuffix. And 2222 is told in other coordinates after a Cut, also after one about the two points that it is told from: with a Twist past a quarter the
    // loop about them goes another way. That is no slider's doing, whose piece may wait)
    return 'E|' + String(m.euclid ? m.st?.key || '' : tcToldFrom(m.st).at) + tcKeySuffix(m);
  }
  return shapeKey;
}

/** Two pieces of one surface in one shape, whatever assignment each is for (domainShapeKey has the assignment's number in it). */
const sameShapeH = (a, b) => !!(a && b && a.kind === 'H' && b.kind === 'H' && shapeOfKey(a.key) === shapeOfKey(b.key));
/**
 * The place of the picture where the two are laid on one another. Under a slider the ink goes over from the piece of a moment ago to the next as one picture, and stays in sight where the next one lies; its other copies have it from there.
 * So it lies in the middle of the pane then, which the slider holds (slider-hold.js), and not in that of the disc: in a picture that is zoomed in these may be two copies. Until Mon 28 Dec 2026 four fifths of the pane leapt under a
 * Length of 22222 with each new piece, once in nine pictures and as the slider was let go of.
 */
const laidAt = (m, a, b) => { const { st } = m, held = st._held; return st.elementary ? st.heldAt : held && held.now === st.view && shapeOfKey(a.key) !== shapeOfKey(b.key) ? held.at : undefined; };
/**
 * How the ink goes over from the piece `a` to the piece `b`, both under the picture as it stands: `M`, from b's frame to a's, and `ways`, the same with the colours and for every sheet of b (tc-inks.js, waysBetween); `from` and `to`, the ways from the
 * picture into either, by which the window of finer ink goes over. Where a slider leads from the one to the other they are of two shapes, and one motion has the pattern right in the middle of the pane alone: `slide`, how they lie tile by tile
 * (fluid-domain-slide.js). `pic`: where the picture lies on b. `was`: where it lay on `a`, for two that no slider leads between. null: there is no way.
 */
export function goesOver(m, a, b, was, isShown = false) {
  const slid = isSlid(a, b);
  if (a?.kind !== 'H' || b?.kind !== 'H' || !(slid || was?.M)) return null;
  const at = laidAt(m, a, b), pa = slid ? picToDomMatrix(m, a, at) : was, pb = picToDomMatrix(m, b, at), ways = waysBetween(a, pa, b, pb);
  return { M: mul(pa.M, inv(pb.M)), ways, from: pa.M, to: pb.M, pic: pb, slide: slid ? slidTo(m, a, pa, b, pb, ways, isShown) : null };
}
/** How the piece `b` lies over the piece `a` that a slider has made it of, and `back`: how that one lies over it, for the specks and the sparks, which stand on it. `isShown`: for a picture alone, which has none of them to carry. */
function slidTo(m, a, pa, b, pb, ways, isShown) {
  const mid = (a.middle ??= middleOf(m)), slide = slideBetween(m, a, pa, b, pb, ways, mid);
  if (isShown) return slide;
  const { ways: ofSpecks, spread } = specksBetween(a, b, ways[0]), back = ofSpecks.map((M) => ({ M }));
  return { ...slide, back: { ...slideBetween(m, b, pb, a, pa, back, mid), ways: back, spread } };
}
// While the Jets run, a picture is carried into a piece under another assignment ("Time + Color") and the jets lay
// the new one over it within seconds. While they are stopped nothing would: the picture would go on showing the old
// offsets. It is then made anew, as a stopped print's first picture is (fluid-step.js).
const otherLaw = (a, b) => ((a && a.tc && a.tc.uid) || 0) !== ((b && b.tc && b.tc.uid) || 0)
  && ((a && a.tc && a.tc.text) || '') !== ((b && b.tc && b.tc.text) || '');

/**
 * The piece of one loop (loop.fluidDomain, loop.fluidDomainKey). `host` is what the page lends the loop: the meter, the
 * frames, what is put off to after one (fluid-loop.js); `settings` makes the set of jets for a piece, `solve` finds its
 * film, `ui` is the bar and its words, and `devLoop` the device as the plan's levers are handed it.
 */
export function createLoopDomain({ deps, host, loop, ask, settings, solve, strokeRound, fluidGL, devLoop, showEngine, ui }) {
  const { perf, spans, reqFrame, scheduleLater, unscheduleLater, isPrintPaused } = host;
  const { standsIn, isFields, isJetsOn, isClocksOverlay, usesFluidLayer, overlayEngaged, engineLive } = ask;

  let fluidDomainTopo = '';
  let lastDomainRebuildFrame = -999, lastDomainKeyChangeFrame = -999, lastSeenDomainKey = '';
  // The rebuild that waits: the pose its ink is taken over from, what is made of it so far, whether its next slice is asked for.
  let deferredDomainPending = false, pendingOldPicToDom = null, stagedRebuild = null, slackQueued = false;
  let asideSince = -1;                                     // (the step at which a piece that is to lie about another place began to wait: isCarryComing)
  // (what the rebuild that is staged has taken so far, and what the last whole one took: slider-pace.js goes by it)
  let rebuildCostMs = 0, lastRebuildCostMs = null;
  // (what a slider makes of a hyperbolic piece, shown at every picture while the fluid stays on that one)
  const slides = createSlideShow({ loop, fluidGL, pieceNow: (m) => pieceNow(m), goesOver: (m, a, b) => goesOver(m, a, b, null, true), isApart: () => standsIn() || isClocksOverlay(), isByLength: () => !standsIn() && showsLength(loop.fluidDomain, deps.getChartKind?.()), getLevel: () => (typeof deps.getTier === 'function' ? deps.getTier() : 0) });
  // (for the meters)
  let pendingSlackMs = 0, slackSlices = 0, slackTotalMs = 0, slackMaxMs = 0, slackCommits = 0;

  function captureOldPicToDom(at = undefined) {
    const m = deps.getModel();
    if (!usesFluidLayer() || !m || m.kind !== 'H' || !loop.fluidDomain || loop.fluidDomain.kind !== 'H') return null;
    return picToDomMatrix(m, loop.fluidDomain, at);
  }

  function clearDeferredDomain() {
    if (slackQueued && unscheduleLater) unscheduleLater('fluid.domain');
    slackQueued = false;
    stagedRebuild = null;
    deferredDomainPending = false;
    pendingOldPicToDom = null;
    asideSince = -1;
  }

  function resetDomainEmpty(nextKey) {
    loop.fluidDomain = null;
    loop.fluidDomainKey = nextKey;
    fluidDomainTopo = '';
    settings.dropSet();
    deps.onJetWells?.();
    clearDeferredDomain();
    showEngine(false);
    ui.sync();
    return null;
  }

  // ---- which piece it is to be

  /**
   * Where the piece is to lie: about the place that a closed figure which wears the print is read about (torus-print.js, flowPlace), or null: about the surface's own middle, as the Pattern has it. So has a piece of several copies ("Time + Color"), and the Waves and the Ripples, which have no ink.
   * And a flow that was stopped there stays there: it has the window of finer ink that it was seen by, and on another piece it would have none, nor ever make any (test/stopped-print.test.js).
   */
  const placeNow = (m, key) => (m.kind === 'H' && shapeOfKey(key) === key && !standsIn() && !isClocksOverlay() && !(isPrintPaused() && isOnOwn(m, key)) ? deps.getFlowPlace?.() ?? null : null);
  /** Has the fluid the surface's own piece now, in whatever shape a slider has made of it since? */
  const isOnOwn = (m, key) => !!loop.fluidDomain && !loop.fluidDomain.own && fluidDomainTopo === domainTopologyKey(m, key);
  /** The key of the piece that the surface as it is has now … */
  function keyNow(m) { const key = domainShapeKey(m); return placeNow(m, key) ? key + ABOUT : key; }
  /** The last one about a place, and the surface's own beside it: the scissors come and go, and the tabs, and Unfold, with nothing of the surface another. To seek the walls of the one and of the other anew took a T4's machine 30 to 60 ms in the picture of the press, on 237 and ∗237. */
  let aside = null;
  /**
   * … and that piece. (Its key says which of the two it is: where a piece about that place has no finer ink for the figure it is the surface's own.) The Waves are worked out on the surface's own whatever an assignment costs, and tell its copies
   * from that (field-piece.js); or on the one that the page keeps for them over a cut.
   */
  function pieceNow(m) {
    if (isFields()) return deps.getOwnPiece?.(m) ?? baseFluidDomain(m);
    const key = domainShapeKey(m), C0 = placeNow(m, key), { fluidDomain: now } = loop;
    if (aside?.own.key !== key) aside = null;
    if (!C0) return now?.own && aside ? aside.own : buildFluidDomain(m);
    // (told of none as well, where it has more walls there than the card holds: else it was sought again for every picture)
    const at = aside?.C0 === C0 ? aside : pieceAbout(m, C0, now?.key === key ? now : aside?.own), isFiner = deps.isFinerThere(at);
    aside = at ?? aside; return at && isFiner ? at : at?.own ?? buildFluidDomain(m);
  }
  /** Are two keys those of one surface in one shape, whose pieces lie about two places? Nothing moves then, and no slider is at work. */
  const isMoved = (a, b) => a !== b && a.replace(ABOUT, '') === b.replace(ABOUT, '');

  // ---- a piece takes the place of the one before

  const burstIn = { printKind: '' };
  function commitDomain(m, next, nextKey, nextTopo, preserve, remap, prebuiltJets = null) {
    strokeRound.clear();                                        // (they were laid out in the piece that goes)
    const cutFrom = fluidDomainTopo !== nextTopo && remap ? { piece: loop.fluidDomain, M: remap.M } : null;
    loop.fluidDomain = next;
    loop.fluidDomainKey = nextKey;
    fluidDomainTopo = nextTopo;
    lastDomainRebuildFrame = loop.stepFrame;
    const printKind = deps.getPrintKind();
    settings.installSet(m, printKind === 'jets' ? prebuiltJets || settings.buildSet(m, next) : null, cutFrom);
    if (printKind === 'clocks') {
      if (overlayEngaged() && !standsIn()) settings.activateClocksGL(next, preserve, remap);
      loop.needsSeed = false;
      loop.seedRemaining = 0;
    } else if (!standsIn()) {
      fluidGL.setTuning(settings.numbersFor(printKind, next));
      burstIn.printKind = printKind;
      fluidGL.setDomain(next, {
        jetGrid: jetVelocityGrid(next, loop.jetSet),
        preserve,
        remapM: remap?.M ?? null,
        remapWays: remap?.ways ?? null,
        over: remap,
        burst: pieceBurst(devLoop, burstIn),
        chart: typeof deps.getChartKind === 'function' ? deps.getChartKind() : undefined,
        worn: deps.getWornInk?.() ?? 0,
      });
      if (!preserve) { loop.needsSeed = true; loop.seedRemaining = 0; }
    }
    // (the film is of the piece that went: the solve, where one ran, is over, and the new piece's begins when it has stood)
    solve.arm(!preserve, isPrintPaused());
    loop.fluidNeedsRender = true;
  }

  // ---- the slices of a rebuild under a slider
  //
  // Slice 1 (after Frame N handover): pure CPU domain + picToDom build, then yield so
  // Slice 1b (buildJets when in Jets mode) and Slice 2 (WebGL remap + LUT bake + commit)
  // each stay well inside a single 120 Hz touch slack window on mobile CPUs. (A flat
  // surface's three slices are short enough to share a turn: slider-pace.js.)

  const sliceIn = { printKind: '' };
  function stageDomain(m) {
    const wantKey = keyNow(m);
    if (wantKey === loop.fluidDomainKey) {
      clearDeferredDomain();
      return false;
    }
    const nextTopo = domainTopologyKey(m, wantKey);
    if (nextTopo !== fluidDomainTopo) return false;
    const next = slides.pieceOf(wantKey) || pieceNow(m);
    if (!next) {
      resetDomainEmpty(wantKey);
      return false;
    }
    const nextKey = next.key;
    if (nextKey === loop.fluidDomainKey) { clearDeferredDomain(); return false; }
    // (the ink goes over from where it lies in this very picture. Until Sun 27 Dec 2026 it was taken as it had lain when the rebuild was put off, some nine pictures before: on the band it was not turned with its line, and where a hand
    // had moved the picture meanwhile it fell back by as much)
    const over = goesOver(m, loop.fluidDomain, next, captureOldPicToDom(laidAt(m, loop.fluidDomain, next)) ?? pendingOldPicToDom);
    sliceIn.printKind = deps.getPrintKind();
    stagedRebuild = {
      domain: next,
      key: nextKey,
      topo: nextTopo,
      over,
      jets: null,
      needsJets: jetsSlice(devLoop, sliceIn),
    };
    return true;
  }

  // Slice 2: upload & remap GL domain and commit state.
  function commitStaged(m) {
    const staged = stagedRebuild;
    stagedRebuild = null;
    if (!loop.fluidDomain || loop.fluidDomain.kind !== staged.domain.kind || fluidDomainTopo !== staged.topo) return;
    // (where the pictures show it as it goes the two are laid under that of now, which has gone on for two or three since the first slice)
    const over = staged.over?.slide && slides.may() ? goesOver(m, loop.fluidDomain, staged.domain, null) : staged.over;
    commitDomain(m, staged.domain, staged.key, staged.topo, true, over, staged.jets);
    if (ui.isStale()) ui.sync();

    if (keyNow(m) !== staged.key) {
      deferredDomainPending = true;
      pendingOldPicToDom = captureOldPicToDom();
    } else {
      deferredDomainPending = false;
      pendingOldPicToDom = null;
    }
    slackCommits++;
    reqFrame('fluid-domain-slack');
  }

  /** One slice of the staged rebuild. True: another slice is staged behind it. */
  function sliderSlice(m) {
    if (!stagedRebuild) return stageDomain(m);
    // Slice 1b (Jets only): build new jet packets on its own slack turn so buildFluidDomain + buildJets never stack.
    if (stagedRebuild.needsJets) {
      stagedRebuild.needsJets = false;
      if (deps.getPrintKind() === 'jets') stagedRebuild.jets = settings.buildSet(m, stagedRebuild.domain);
      return true;
    }
    commitStaged(m);
    return false;
  }

  function runSliderSlackSlice() {
    slackQueued = false;
    const m = deps.getModel();
    if (!usesFluidLayer() || !engineLive() || !m || !loop.fluidDomain || loop.fluidDomain.kind !== m.kind) {
      clearDeferredDomain();
      rebuildCostMs = 0;
      return false;
    }

    const tSlack0 = readRealNow();
    perf.startSpan(spans.slack);
    let more, closed = false;
    try {
      for (;;) {
        const commits = slackCommits;
        more = sliderSlice(m);
        slackSlices++;
        const turnMs = Math.max(0, readRealNow() - tSlack0);
        // (what a whole rebuild took: the turns before this one, and this one up to its upload)
        if (slackCommits !== commits) lastRebuildCostMs = rebuildCostMs + turnMs;
        if (!more) { closed = true; break; }                        // (made, or given up)
        if (!sliceSharesTurn(m.kind, turnMs)) break;                // (the next slice waits for the next frame's slack)
      }
      if (more) slackQueued = true;
      return more;
    } finally {
      perf.endSpan(spans.slack, NOOP_GPU);
      const dtSlack = Math.max(0, readRealNow() - tSlack0);
      rebuildCostMs = closed ? 0 : rebuildCostMs + dtSlack;
      pendingSlackMs += dtSlack;
      slackTotalMs += dtSlack;
      if (dtSlack > slackMaxMs) slackMaxMs = dtSlack;
    }
  }

  // ---- the piece for the picture as it stands

  // The rebuild waits, and its ink will be taken over from the picture as it stood when it began to.
  function holdBack(oldPicToDom) {
    if (deferredDomainPending) return;
    pendingOldPicToDom = oldPicToDom || captureOldPicToDom();
    deferredDomainPending = true;
  }

  // Whether what carries a piece to another place is still being made (fluid-gl-compile.js, carryAwaited): the figure wears the piece that there is till then, and no picture stands for it. That is so in a visit's first seconds; and nobody waits
  // longer than for 240 steps.
  function isCarryComing() {
    if (!fluidGL.carryAwaited?.()) return false;
    if (asideSince < 0) asideSince = loop.stepFrame;
    return loop.stepFrame - asideSince < 240;
  }

  // Whether the rebuild for a surface that a slider changes is put off, to the slack after this frame or to a later one. (`isAside`: the piece is to lie about another place, and there is nothing else to wait for: isMoved)
  function putOff(m, oldPicToDom, isAside) {
    if (isAside && isCarryComing()) { holdBack(oldPicToDom); return true; }
    const sinceRebuild = loop.stepFrame - lastDomainRebuildFrame;
    const sinceChange = loop.stepFrame - lastDomainKeyChangeFrame;
    if (flag('fluid.sliderDomainSlack') && scheduleLater) {
      holdBack(oldPicToDom);
      // Start the next search for the Ripples or the Waves as soon as the previous one is
      // done. The engine has no picture to take over between searches.
      if (!slackQueued && (isAside || (slides.may() ? slides.isDue(sinceChange) : standsIn() || sinceRebuild >= sliderWait(m.kind, lastRebuildCostMs) || sinceChange >= 1))) {
        slackQueued = true;
        scheduleLater('fluid.domain', runSliderSlackSlice, 0.01);
      }
      return true;
    }
    if (!(sinceRebuild < SLIDER_DOMAIN_STRIDE && sinceChange < 1)) return false;
    holdBack(oldPicToDom);
    return true;
  }

  function rebuildNow(m, nextKey, nextTopo, preserve, oldPicToDom) {
    // (what the caller has is of now, and one that waits of when it began to)
    const effectiveOldPicToDom = oldPicToDom || pendingOldPicToDom;
    clearDeferredDomain();
    if (fluidDomainTopo !== nextTopo) lastRebuildCostMs = null;   // (another surface: its rebuild has not been timed)

    perf.startSpan(spans.domain);
    try {
      const prev = loop.fluidDomain;
      const next = pieceNow(m);
      if (!next) return resetDomainEmpty(nextKey);
      // (the Waves' own piece may have been made under another assignment, and be called by that)
      if (!standsIn()) nextKey = next.key;
      const keep = preserve && !(isPrintPaused() && isJetsOn() && !standsIn() && otherLaw(prev, next));
      // (another assignment on the same surface, "Time + Color": its piece may have a middle of its own, fluid-domain-kernel.js,
      // openDomainH, and the view may stand on another of the last piece's copies. So the ink goes over through the picture
      // as it stands. Taken over in the pieces' own coordinates, a press on fff or o∞ put another picture up in one frame)
      const stood = effectiveOldPicToDom || (keep && sameShapeH(prev, next) ? picToDomMatrix(m, prev) : null);
      const remap = keep ? goesOver(m, prev, next, stood) : null;
      const engage = !isClocksOverlay() || overlayEngaged();
      if (engage && !engineLive()) showEngine(true);
      commitDomain(m, next, nextKey, nextTopo, keep, remap);
      ui.sync();
      return next;
    } finally {
      perf.endSpan(spans.domain, fluidGL.finishGl);
    }
  }

  /**
   * The piece for the surface as it is, made if it must be; null where there is none. `preserve`: its ink stays, carried from
   * the pose `oldPicToDom` (or the picture as it stands); a slider's rebuild may then wait, unless `opts.force`.
   */
  function ensure(preserve = false, oldPicToDom = null, opts = null) {
    const m = deps.getModel();
    if (!usesFluidLayer() || !m) return null;
    const nextKey = keyNow(m);
    if (loop.fluidDomainKey === nextKey && (loop.fluidDomain || !pieceNow(m))) {
      clearDeferredDomain();
      lastSeenDomainKey = nextKey;
      // (the offsets are said for the piece that the print stands on, and the pencil's ink over the Clocks lies on another one since a Cut. Until Sat 26 Dec 2026 the two said them anew in turn, twice in every picture, and the
      // address was never written while that ink was there)
      if (loop.fluidDomain?.tc && !isClocksOverlay()) tcTakeUp(loop.fluidDomain.tc); else if (loop.jetSet?.fields && loop.jetSet.tc) tcTakeUp(loop.jetSet.tc);
      return loop.fluidDomain;
    }

    const force = !!(opts && opts.force), isAside = isMoved(nextKey, loop.fluidDomainKey);
    const nextTopo = domainTopologyKey(m, nextKey);
    if (nextKey !== lastSeenDomainKey && !isAside) {
      lastSeenDomainKey = nextKey;
      lastDomainKeyChangeFrame = loop.stepFrame;
    }

    // Ripples on a lattice or a tube only need the new analytic sites, and the Waves there a new grid.
    // Waiting for the simulation's upload slot held the old lengths for
    // seven steps, then applied the whole change in one frame. General
    // hyperbolic pieces still need a wall search and a walk of the copies.
    // (nor does the way back to the surface's own piece, as the figure goes: the picture is another one anyway, and the first of the Pattern has it)
    const directWaves = standsIn() && (m.kind === 'E' || (m.kind === 'H' && m.st.elementary)), isBack = isAside && !nextKey.endsWith(ABOUT);
    if (
      !force &&
      !isBack &&
      preserve &&
      !directWaves &&
      flag('fluid.deferSliderDomain') &&
      loop.fluidDomain &&
      loop.fluidDomain.kind === m.kind &&
      fluidDomainTopo === nextTopo &&
      putOff(m, oldPicToDom, isAside)
    ) return loop.fluidDomain;

    return rebuildNow(m, nextKey, nextTopo, preserve, oldPicToDom);
  }

  return {
    ensure, captureOldPicToDom,
    /** Is the piece that is there one of the surface as it is now, whatever place it lies about? */
    isOfNow() { const key = keyNow(deps.getModel()); return key === loop.fluidDomainKey || isMoved(key, loop.fluidDomainKey); },
    /** What the engine is to show in this picture in the place of its own piece, while a slider moves (fluid-loop-slide.js); null: that one. */
    slideNow: () => { const m = deps.getModel(), key = keyNow(m); return deferredDomainPending && !isMoved(key, loop.fluidDomainKey) ? slides.now(m, key) : slides.rest(); },
    /** The fluid is on the piece of now, and the picture has yet to show all of its ink (fluid-loop-slide.js, rest). */
    isComing: slides.isComing,
    /** The picture is of another view than the last one, in the middle of a pull: the fluid is to go over with it (fluid-loop-slide.js). */
    isOtherView: () => deferredDomainPending && slides.isOtherView(),
    /** A rebuild waits, or its next slice does. */
    isRebuilding: () => deferredDomainPending || slackQueued || !!stagedRebuild,
    /** A slider is at work, or was a few frames ago. */
    sliderActive: () => !!(deferredDomainPending || stagedRebuild || (loop.stepFrame - lastDomainKeyChangeFrame) <= 8),
    /** What the slices took since the last frame, for the meter. */
    countSlack() {
      if (pendingSlackMs > 0 && typeof perf.addCount === 'function') {
        perf.addCount('fluidDomainSlackMs', pendingSlackMs);
        pendingSlackMs = 0;
      }
    },
    /** No piece: the next one is made anew (`afresh`: as if no slider had been at work). */
    forget(afresh) {
      loop.fluidDomain = null;
      loop.fluidDomainKey = '';
      fluidDomainTopo = '';
      lastSeenDomainKey = '';
      if (afresh) {
        lastDomainRebuildFrame = -999;
        lastDomainKeyChangeFrame = -999;
      }
      clearDeferredDomain();
    },
    stats: () => ({
      slackSlices, slackTotalMs, slackMaxMs, slackCommits, sliderCostMs: lastRebuildCostMs,
      sliderWait: loop.fluidDomain ? sliderWait(loop.fluidDomain.kind, lastRebuildCostMs) : SLIDER_SLOW_WAIT,
    }),
  };
}
