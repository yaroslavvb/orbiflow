// page-time-color.js — "Time + Color" on the page (his ask of Thu 10 Dec 2026): the card that gives each generator of the
// surface's group an offset in time and an offset of the colours (tc-ui.js), the generator under the pointer drawn over
// the picture (tc-over.js), and the pieces of the surface that both, and the Clocks and Draw, say their generators in.
//
//   tcFluidDomain()        the fluid's own piece, where it is this surface's and has the assignment on it
//   tcBase()               that one, or one built here once
//   scrollBase()           the piece that the Scrolls, the Clocks and Draw are laid on
//   tcCardBase()           the piece that Play's and Reload's lists and the generator that is lit from them go by
//   tcListed()             the piece whose generators the card lists: the one that the offsets are said on
//   clocksPlan(m, base)    the assignment's plan on such a piece, for the Swirls, for Draw and for the Waves; and currentLoopProblem(), why it has none
//   planNow()              the plan that the print in front goes by
//   countOn()              the copies are counted on to the surface as it is now, before a cut and after it

import { request, later, soon } from './loop.js';
import { keepsFrame, runsOn, takesStep } from './print-kinds.js';
import { rosetteFlows } from './print-on.js';
import { isRosette } from './euclid-chart.js';
import { isGeoStale } from './tree.js';
import { tcSigOf, tcAddressText, baseFluidDomain, scrollLayoutDomain, domainShapeKey, shapeOfKey, picToDomMatrix, tcPlanOn } from './fluid-domain.js';
import { tcGet, tcIsPlain, tcListen, tcLive, tcUid, tcInfo } from './tc-store.js';
import { tcApplies, tcGroup, tcTakeUp } from './tc-kernel.js';
import { tellJets, tellJetsOnce } from './jets.js';
import { createTcDialog } from './tc-ui.js';
import { createTcOverlay } from './tc-over.js';
import { groundUnder } from './plan-pane.js';

export function createPageTimeColor({ page, ask, parts, dom: { $ } }) {
  const { fluid, disc } = parts;
  const print = page.print;
  const { fluidy } = ask;
  /**
   * The Waves (fields.js) are a flow to the page and have the fluid's loop, but the piece that it keeps for them is the surface's own, with no assignment on it. They go by the plan on that piece, as the Swirls do: the loop asks for it
   * (page-fluid.js, getPlan) and keeps it in its set. After a cut that is the piece of before, as the Swirls have it: scrollBase, below (getOwnPiece). This is that plan, where it is of the assignment that is on: null for the moment until the loop has taken up another.
   */
  const isField = () => !!fluid?.isFields?.(), fieldPlan = () => { const tc = fluid.getJetSet()?.tc; return tc && tc.uid === tcUid() ? tc : null; };

  // "Time + Color" (his ask of Thu 10 Dec 2026): the card that gives each generator of the surface's group an offset in
  // time and an offset of the colours (tc-ui.js), and the generator under the pointer drawn over the picture (tc-over.js).
  // The surface's own piece for the fluid, whatever assignment is on: the fluid's own where it is this surface's, else the
  // last one of this shape, else built here once. (Kept by the shape: a piece's key has the assignment's number in it, and
  // until 23 Dec 2026 every press on a chip built the same piece again, 5 ms of it on ∗642 and 12 on ∗237 on an Intel Mac.)
  // (`scrollMemo`: the last piece of a print's own, below)
  let tcBaseMemo = { of: null, shape: '', base: null }, scrollMemo = null;
  const tcFluidDomain = () => {
    // (one that lies about another place, for a closed figure that wears the print, has the surface's own beside it: fluid-domain.js, pieceAbout. The generators are said by the walls of that)
    const its = fluid && fluid.getDomain ? fluid.getDomain() : null, d = its?.own ?? its;
    if (!d || !page.view.m || page.view.m.kind === 'B' || d.kind !== page.view.m.kind) return null;
    if (d.key === domainShapeKey(page.view.m)) return d;
    // (a slider is moving and the fluid's piece is a frame or two behind: its generators are the ones the offsets are said in.
    //  Under a print with no fluid nothing brings it up again. Until Fri 25 Dec 2026 the Clocks under an assignment were left
    //  on the piece of the slider's first step: o3 at a length of 3 had the scrolls of 2, and its address the offsets of those)
    return fluidy() && d.tc && d.tc.sig === tcSigOf(page.view.m) && d.tc.uid === tcUid() ? d : null;
  };
  function tcBase() {
    const m = page.view.m;
    if (!m || m.kind === 'B') return null;
    // (a slider's new length is there at once, and the geometry with the next picture: until then the piece is the last one.
    //  The card's timer and the Surface ask in between. A piece made then was one of the old geometry, and was kept for the
    //  new length: the card's generators had no names, and after a Cut Draw stood a step behind the slider, Fri 25 Dec 2026)
    if (isGeoStale(m)) return tcBaseMemo.of === m ? tcBaseMemo.base : null;
    // (the Waves' piece after a cut is a print's own, and not the surface's)
    const d = tcFluidDomain(), own = d && (d.tc ? d.tc.base : d);
    if (own && !(print.scrollFrame && own === scrollMemo?.base)) { if (tcBaseMemo.base !== own) tcBaseMemo = { of: m, shape: shapeOfKey(own.key), base: own }; return own; }
    const shape = shapeOfKey(domainShapeKey(m));
    if (tcBaseMemo.shape !== shape) { let base = null; try { base = baseFluidDomain(m); } catch { /* it has none */ } tcBaseMemo = { of: m, shape, base }; }
    return tcBaseMemo.base;
  }
  // (a rosette of more symmetries than the fluid has room for has a piece of its own for the Scrolls, and what is lit is told on that under every print)
  const tcCardBase = () => tcBase() || (keepsFrame(print.kind) || isRosette(page.view.m) ? scrollBase() : null);
  // (after a Cut the Scrolls, the Clocks, Draw and the Waves go on round the place where they stood, scroll-frame.js, and the offsets are said for the
  //  generators of that piece. Until Fri 25 Dec 2026 the card listed the surface's new piece there: on 3333 with a third on P3, the second
  //  and the third point cut round, its first row was Q3 with a third)
  const tcListed = () => (keepsFrame(print.kind) ? scrollBase() : tcBase());
  const tcOverlay = createTcOverlay({
    // (under the Clocks and the Scrolls, which have no fluid, a generator is drawn on the surface's own piece)
    // (and under every other print with no fluid, the Weave, the Chain, Draw: Play's list and Reload's light a generator
    //  there too. Until Thu 17 Dec 2026 nothing was drawn under those: his note of that day, 11:51, "hovering with a
    //  mouse on my computer it does nothing", was the Weave, not the mouse)
    // (`row`: for one that a row of the card tells of)
    canvas: $('tc-over'), getModel: () => page.view.m, getDisc: () => disc, getTheta: () => parts.figures.figureTheta(), ground: () => groundUnder(print.kind, parts.theme.isDark()), picToDom: picToDomMatrix,
    getDomain: (row) => { const b = row ? tcListed() : null; return b && b !== tcCardBase() ? b : tcFluidDomain() || (fluidy() ? null : tcCardBase()); },
    getGroup: (row) => { const b = row ? tcListed() : tcCardBase(); return b ? tcGroup(b) : null; },
    getPlan: () => { if (isField()) return fieldPlan(); const b = keepsFrame(print.kind) ? scrollBase() : null; return b ? clocksPlan(page.view.m, b)?.tc : null; }, planNow: () => planNow(), still: () => !runsOn(print.kind),
    // (the pane lays the marks of the group, and those of what is lit in yellow; but what is chosen it leaves in its own ink and glow)
    hasMarks: () => ask.marksOn() && !page.choice.sel.length && page.choice.active === null,
    defer: (fn) => later('tc-over', fn), soon: (fn) => soon('tc-look', fn),
    // (a frame that is only asked for draws nothing: frame-state.js, gate)
    again: () => { page.pane.dirty2 = true; request('tc-over'); },
    // (what a row lights, or puts out, is another picture to the meter, as an assignment is, below. Until Tue 29 Dec 2026 a mouse over the rows of Play's list on ∗237 was 8 pops in 21 rows)
    onChange: () => { page.pane.dirty2 = true; parts.meters?.fidelity?.suppress(450); if (fluid && (fluidy() || fluid.hasOverlay?.())) fluid.setOverlayDirty(true); request('tc-over'); },
  });
  const tcDialog = createTcDialog({
    pop: $('tc-pop'), key: $('print-tc'), back: $('print-tc'), getBase: tcListed, overlay: { show: (M) => tcOverlay.show(M, { row: true }), hide: tcOverlay.hide },
    defer: (fn, ms) => later('tc-ready', fn, ms),
    atRest: () => !parts.playWarm.busy() && performance.now() - page.hand.lastInputAt > 1500,
    // (the Scrolls are the Clocks standing still: they take the colours and no times. His note of Sat 12 Dec 2026,
    // 22:00, "the scrolls view should have the color offset editor, just like I have in Clockwork")
    still: () => print.kind === 'scrolls', couples: () => takesStep(print.kind),
    // (every other floating dialog goes before Time + Color opens)
    onBeforeOpen: () => parts.popups.closePopups('tc'),
    onCentreGen: (base, setIdx, genIdx) => parts.places.centreOnGen(base, setIdx, genIdx),
    onOpen: () => parts.printMenu.syncTimeColorKey(),
    onClose: () => parts.printMenu.syncTimeColorKey(),
    onTabSwitch: detail => parts.meters.getSkipLog()?.recordEvent('tc-tab', detail),
    page,
  });
  // (the Clocks print, clocks-view.js, and the Waves: the assignment's plan on the surface's own piece. The Jets' fluid has a plan of its
  // own, and a view stands on one copy for all: tc-kernel.js, standsIn)
  let clocksPlanMemo = { base: null, uid: -1, plan: null, problem: '' };
  function currentLoopProblem() {
    if (print.kind === 'jets') return fluid.loopProblem();
    // (the plan's, or why the equation that is on does not keep all of it. Whatever piece it was made on: under a slider the loop is a step behind the page, and the words are not to come and go with every step)
    if (isField()) return (clocksPlanMemo.uid === tcUid() && clocksPlanMemo.problem) || (fieldPlan() && fluid.getJetSet().problem) || '';
    if (print.kind !== 'draw' && print.kind !== 'clocks') return '';
    return page.view.m && clocksPlanMemo.problem && clocksPlanMemo.uid === tcUid() && clocksPlanMemo.base === scrollBase() ? clocksPlanMemo.problem : '';
  }
  /** What is on is nothing but what time does by itself (tc-store.js, `step`), and the print in front goes by no beats: it waits, and there is no plan. (With one Draw would count its inks by those colours) */
  const stepWaits = () => !!tcGet().step && !takesStep(print.kind) && tcIsPlain({ ...tcGet(), step: 0 });
  function clocksPlan(model, base, waits = false) {
    if (!waits && (!tcLive() || stepWaits())) return null;
    const uid = tcUid();
    if (clocksPlanMemo.base !== base || clocksPlanMemo.uid !== uid) {
      let plan = null;
      try { plan = tcPlanOn(model, base, waits); if (plan) tellJetsOnce(model, plan.tc); } catch { /* no plan, and tcInfo says why */ }
      const problem = !plan && tcAddressText(model)
        ? 'No solution found. ' + (tcInfo().problem || 'These offsets could not be applied.') : '';
      const previous = clocksPlanMemo.problem;
      clocksPlanMemo = { base, uid, plan, problem };
      if (previous || problem) parts.printMenu.syncTimeColorKey();
    } else if (clocksPlanMemo.plan) tcTakeUp(clocksPlanMemo.plan.tc);
    return clocksPlanMemo.plan;
  }
  function scrollBase() {
    const frame = print.scrollFrame;
    if (!frame && (!isRosette(page.view.m) || rosetteFlows(page.view.m))) return tcBase();
    const own = tcBase(), shape = shapeOfKey(own ? own.key : domainShapeKey(page.view.m));
    if (scrollMemo?.shape !== shape || scrollMemo.frame !== frame) {
      const base = scrollLayoutDomain(page.view.m, frame, own);
      scrollMemo = { shape, frame, base: base && tcGroup(base) ? base : own };
    }
    return scrollMemo.base;
  }
  // (a change of the assignment is a new piece of surface for the fluid, which the loop takes up at its next frame, and
  // a new address; the key in the list of prints says what is on)
  tcListen((_, how) => {
    parts.printMenu.syncTimeColorKey(); parts.printMenu.syncJetStyle();
    if (!page.view.m) return;
    parts.charts.syncRingCopies();
    // (the same assignment said in the generators of a reshaped surface is no change of the picture: the address alone)
    // The pane is drawn again whatever the print: a stopped one has no clock to draw it by, and the Clocks stood with
    // the old offsets until something else moved (his note of Sat 12 Dec 2026, 21:53: "If my animation is stopped ...
    // if I change the generator offsets under time and color, it doesn't actually update them").
    if (!(how && how.rewrite)) { page.pane.dirty2 = true; if (fluid && fluidy()) fluid.markDirty(); }
    // (and to the meter it is another picture, as another print is: his press on two colors was "1 pop", Sun 27 Dec 2026, 19:18)
    if (!(how && how.rewrite)) parts.meters?.fidelity.suppress(450);
    if (!(how && how.rewrite) && fluid && fluid.isOverlayActive?.()) fluid.ensureDomain(true);
    parts.url.touch(); request('tc');
  });

  /** The plan that the print in front goes by, where an assignment is on; null while the Jets' piece is still to be made, or the Waves'. */
  const planNow = () => (isField() ? fieldPlan() : (fluidy() ? tcFluidDomain() : clocksPlan(page.view.m, scrollBase()))?.tc ?? null);
  /**
   * The copies are counted on to the surface as it is now, whatever print is up. The page asks for it right before a cut and right after it: a cut has other pairs of pants, and its pieces are laid over the last one of before
   * (tc-kernel.js, tcCutAnew), which has to have this very shape. (Under a print without colours the assignment waits, and a slider that moved there had been seen by nobody: after a cut the Jets came back in other colours,
   * Fri 25 Dec 2026) And what each jet has is told there and here, for the Jets to have it when they are up again. (The Jets lay it themselves on the fluid's piece. The Waves lay none, and are counted on as the Swirls are, on the piece that
   * they have.)
   */
  const countOn = () => { if ((!fluidy() || isField()) && tcApplies(tcSigOf(page.view.m), true)) tellJets(page.view.m, clocksPlan(page.view.m, scrollBase(), true)?.tc); };
  // (who asks for the fluid's piece from outside reads the assignment off it, as for how many copies go round a ring: page-charts.js)
  /** The piece that the Waves are worked out on where it is not the surface's own: after a cut. */
  const ownPiece = () => (print.scrollFrame ? scrollBase() : null);
  return { tcFluidDomain: () => (isField() ? null : tcFluidDomain()), tcBase, ownPiece, tcCardBase, tcOverlay, tcDialog, currentLoopProblem, clocksPlan, scrollBase, planNow, countOn };
}
