// page-copies.js — the prints that lay copies of a figure of their own over the pane: the Scrolls and the Clocks
// (clocks-view.js), and Draw (draw-view.js, with the hand and the bar of draw-ui.js).
//
// They are painted in the frame that the pane draws its marks in, over them while the picture stands and through the
// pane's shutter while it moves: disc.draw, disc.blurInfo and disc.renderPath are laid round here, once for each view.
//
//   clocksSync()   the view of the print that is up is on, and the other off
//   painting()     a hand is painting, with Draw or in the fluid

import { request, pictureDue } from './loop.js';
import { requestFrame, cancelFrame } from './ahead.js';
import { usesScrollLayout } from './motifs.js';
import { picToPieceRaw } from './fluid-domain.js';
import { scrollToPiece } from './scroll-frame.js';
import { createClocksView } from './clocks-view.js';
import { createDrawView } from './draw-view.js';
import { createDrawUi } from './draw-ui.js';

export function createPageCopies({
  page, ask, $, isDark, fluid, clocksCam, patternNeeded, stage2, motionPacer, disc, pageLoop, pageFidelity, governor, fidelity,
  choose, promote, shown2, hitAt, playCtrl, scrollBase, clocksPlan, currentLoopProblem,
}) {
  const print = page.print;
  const { paintingTorus } = ask;

  const clocksView = createClocksView({
    isShown: patternNeeded, pictureDue, requestFrame, cancelFrame,
    paneAnimating: () => disc.moving() || !!page.hand.glide || !!playCtrl.getPlay(),
    onFrame: (t) => {
      if (paintingTorus()) { pageLoop.torusPrint.paint(); return; }
      pageFidelity.recordFrame('pattern', t);
      const gm = clocksView?.getGpuMetrics?.() || null;
      if (gm) pageFidelity.meter.noteGpuMetrics(gm, t);
      pageFidelity.getSkipLog()?.noteFrameRendered?.(gm, { pane: 'pattern', drawPerfT: performance.now() });
    },
    onIdle: () => pageFidelity.endStreak('pattern'),
    shutterFrames: () => motionPacer.getConfig().shutter, getTier: () => (governor ? governor.tier : 0),
    canvas: $('clocks'), getModel: () => page.view.m, getBase: scrollBase, getPlan: clocksPlan, getDisc: () => disc,
    rawToPiece: picToPieceRaw, foldedToPiece: scrollToPiece,
    dark: isDark,
    // (a copy that came or went at once is a pop, and the page's meter counts it; the larger the copy, the worse)
    copyCheck: (aligned, eligible) => fidelity?.noteCopyCheck(aligned, eligible),
    layoutCheck: checked => fidelity?.noteLayoutCheck(checked),
    pop: (d) => {
      if (d.kind === 'local-figure-pop') fidelity?.noteLocalFigurePop({ ...d, source: print.kind });
      else fidelity?.noteTransition(print.kind + '-copies', {
        abrupt: true, score: Math.min(1, 0.25 + (d.px || 0) / 40), source: print.kind,
        copies: d.copies, px: d.px, lost: d.lost, gained: d.gained,
      });
    },
    redraw: () => { page.pane.dirty2 = true; request(print.kind); },
    // (the hyperbolic picture's motion since this was last asked, and how often the picture has been stood anew)
    cameraTravel: () => clocksCam.M,
    cameraMark: () => { const out = { M: clocksCam.M, serial: clocksCam.serial }; clocksCam.M = [1, 0, 0, 0, 1, 0, 0, 0, 1]; return out; },
  });
  // (the Draw print, draw-view.js and draw-ui.js: the canvas, and the hand and the bar. The view asks the hand for the
  // drawing at each frame, and the hand asks the view for the piece: each is handed the other through these closures.)
  const drawStore = (() => { try { const s = window.localStorage; s.getItem('orbiflow.draw.tool'); return s; } catch { return null; } })();
  const drawView = createDrawView({
    isShown: patternNeeded, pictureDue, requestFrame, cancelFrame,
    paneAnimating: () => disc.moving() || !!page.hand.glide || !!playCtrl.getPlay(),
    // (its wheels and balls move while the pattern stands: those frames are the pattern's to the meters, as the Clocks')
    onFrame: (t) => {
      if (paintingTorus()) { pageLoop.torusPrint.paint(); return; }
      pageFidelity.recordFrame('pattern', t);
      pageFidelity.getSkipLog()?.noteFrameRendered?.(null, { pane: 'pattern', drawPerfT: performance.now() });
    },
    onIdle: () => pageFidelity.endStreak('pattern'),
    canvas: $('drawing'), getModel: () => page.view.m, getBase: scrollBase, getPlan: clocksPlan, getDisc: () => disc,
    rawToPiece: picToPieceRaw, foldedToPiece: scrollToPiece,
    dark: isDark,
    redraw: () => { page.pane.dirty2 = true; request('draw'); },
    getItems: (fr) => drawUi.itemsFor(fr), getPicked: () => drawUi.picked(), getPickedCopy: () => drawUi.pickedCopy(), onSet: () => drawUi.onSet(),
  });
  // (a drag draws while Draw is the print and the pattern is what a drag is on. With the scissors on it draws still,
  // as a drag paints the Jets there, and a tap on one of the cut view's marks is the cut view's: a surface with
  // something to cut opens with the scissors on, and Draw chosen there showed no bar and drew nothing)
  const drawHandOn = () => print.kind === 'draw' && drawView.isOn() && shown2();
  const drawUi = createDrawUi({
    bar: $('draw-bar'), stage: stage2, view: drawView, store: drawStore, dark: isDark,
    currentLoopProblem,
    isOn: drawHandOn,
    cutTap: (p, unit) => { if (!page.layout.decomposing) return false; const hit = hitAt(p, unit); if (!hit) return false; choose(promote(hit)); return true; },
    // (where a pointer's event is on the picture: a pencil reports several places between two frames)
    placeOf: (e) => { const r = disc.rect(), x = e.clientX - r.left, y = e.clientY - r.top; return { at: disc.toPoint(x, y), xy: [x, y] }; },
    redraw: () => { page.pane.dirty2 = true; request('draw'); },
    onAct: (what) => { const sl = pageFidelity.getSkipLog(); if (sl) sl.recordAction('draw-' + what); },
  });
  const painting = () => (print.kind === 'draw' ? drawUi.isPainting() : fluid.isPainting());
  let drawWasOn = null;
  function clocksSync() {
    const laid = usesScrollLayout(print.kind) && !!page.view.m && page.view.m.kind !== 'B', draws = laid && print.kind === 'draw';
    clocksView.setOn(laid && !draws, print.kind === 'scrolls');
    drawView.setOn(draws);
    if (draws !== drawWasOn) { drawWasOn = draws; drawUi.sync(); }
  }
  // (whenever the pane has drawn its marks the commas are drawn again in that very frame: marks and commas are one picture)
  // (and while the picture moves the pane takes the scrolls onto its own canvas, through its shutter: disc.js, underPaint)
  {
    const paneDraw = disc.draw, under = (g) => clocksView.paintInto(g);
    disc.draw = (o) => {
      if (o && clocksView.isOn()) {
        o.underPaint = under;
        o.underMesh = clocksView.paintMesh;
      }
      const r = paneDraw.call(disc, o);
      // The sphere's canvas above the scrolls contains only the transparent
      // marks, names and rim. Expose them along with the scrolls.
      if (o?.kind === 'S' && o.underPaint && (o.marks || o.names?.some(Boolean))) o.sphereOverlay = $('c2');
      clocksSync(); clocksView.sync(o);
      return r;
    };
    // (on the sphere the Clocks have a shutter of their own, clocks-shutter-gl.js: while it is on, the pane says so for
    // them, so that the loop draws the sharp picture when the motion ends, and the meters know a blur is on)
    const info = disc.blurInfo, way = disc.renderPath;
    disc.blurInfo = () => {
      const b = info.call(disc), taps = clocksView.shuttered();
      if (!taps) return b;
      const marked = clocksView.exposedMarks();
      // (the moments stand over the exposure's whole length, so over one step there are that many fewer)
      const steps = clocksView.shutterSteps() || 1;
      return { ...b, blurActive: true, blurTaps: taps, effectiveTaps: Math.max(1, Math.floor(taps / steps)), blurPasses: clocksView.shutterPasses(), blurSteps: steps, marksInTex: marked, drewCones: marked };
    };
    disc.renderPath = () => (clocksView.shuttered() ? '2d-blur' : way.call(disc));
  }
  // (Draw goes round the pane as the Clocks do, in a block of its own laid round theirs: what he drew goes through the
  // pane's shutter as the scrolls do, laid by the chip where it can be, draw-prims-gl.js. The Clocks are off while Draw
  // is on, so their block hands this one's `o` on as it is, and gives the sphere its overlay for either. Their block
  // stays theirs alone: the pane's tape, tools/pane-tape.mjs, plays that text by itself.)
  {
    const laidDraw = disc.draw, underDrawn = (g) => drawView.paintInto(g);
    disc.draw = (o) => {
      if (o && drawView.isOn()) {
        o.underPaint = underDrawn;
        o.underMesh = drawView.paintMesh;
      }
      const r = laidDraw.call(disc, o);
      drawView.sync(o);
      return r;
    };
    // (on the sphere Draw has a shutter of its own too, and says so through the pane as the Clocks do)
    const info = disc.blurInfo, way = disc.renderPath;
    disc.blurInfo = () => {
      const b = info.call(disc), taps = drawView.shuttered();
      if (!taps) return b;
      const marked = drawView.exposedMarks(), steps = drawView.shutterSteps() || 1;
      return { ...b, blurActive: true, blurTaps: taps, effectiveTaps: Math.max(1, Math.floor(taps / steps)), blurPasses: drawView.shutterPasses(), blurSteps: steps, marksInTex: marked, drewCones: marked };
    };
    disc.renderPath = () => (drawView.shuttered() ? '2d-blur' : way.call(disc));
  }

  return { clocksView, drawView, drawUi, painting, clocksSync };
}
