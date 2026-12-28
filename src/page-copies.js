// page-copies.js — the prints that lay copies of a figure of their own over the pane: the Scrolls and the Clocks
// (clocks-view.js), and Draw (draw-view.js, with the hand and the bar of draw-ui.js).
//
// They are painted in the frame that the pane draws its marks in, over them while the picture stands and through the
// pane's shutter while it moves: disc.draw, disc.blurInfo and disc.renderPath are laid round here, once for each view.
//
//   clocksSync()   the view of the print that is up is on, and the other off
//   scrollsWorn(px)   what the Surface's closed figure is told of the Clocks or the Scrolls, to work them out for itself
//   painting()     a hand is painting, with Draw or in the fluid
//   mirrorsUnder() the mirrors' lines are drawn with the print's copies, and not by the pane

import { loop, request, pictureDue } from './loop.js';
import { requestFrame, cancelFrame } from './ahead.js';
import { usesScrollLayout } from './print-kinds.js';
import { shaderCompile } from './shader-compile.js';
import { primsFor } from './draw-prims-gl.js';
import { picToPieceRaw } from './fluid-domain.js';
import { scrollToPiece } from './scroll-frame.js';
import { createClocksView } from './clocks-view.js';
import { createDrawView } from './draw-view.js';
import { createDrawUi } from './draw-ui.js';
import { blurInfoUnder } from './pane-report.js';

/**
 * Lay a view of copies round the pane. While the view is on, the pane paints its copies under the marks, through its own
 * shutter when the picture moves (disc.js, underPaint); and whenever the pane has drawn, the view is told in that very
 * frame, after `between`: marks and copies are one picture. (underLent: a view that has no shutter of its own on a flat surface's whole
 * plane either, and lends itself to the pane's there too; underPast: how far its ink stands over the edge of that round picture, px.)
 */
function layRound(disc, view, between = () => {}) {
  const paneDraw = disc.draw, paneBlur = disc.blurInfo, panePath = disc.renderPath, under = (g) => view.paintInto(g);
  disc.draw = (o) => {
    if (view.beforePane) view.beforePane(o);
    if (o && view.isOn()) {
      o.underPaint = under;
      o.underMesh = view.paintMesh;
      o.underLent = !!view.lentOnBall;
      o.underPast = view.overEdge?.() || 0;
    }
    const r = paneDraw.call(disc, o);
    between(o);
    view.sync(o);
    // (the rim of a ball does not turn with it: it is laid once the view has taken the marks through its shutter, or left them)
    // (and moves where a hand zooms, exposed as that is: pane-shutter.js)
    if (o && o.underPaint === under) { o.underShut = view.shuttered(); disc.strokeBallRim?.(); }
    // (the group's marks on the pane's WebGL canvas, and the view's own canvas over it: nobody sees them, whatever their
    // painter says. His note of Wed 23 Dec 2026, 12:51: "the generators disappear while I'm turning")
    if (view.covers?.() && disc.isGlActive?.()) o?.onGeneratorDraw?.('hidden');
    return r;
  };
  // (on the sphere a view has a shutter of its own, clocks-shutter-gl.js: while it is on, the pane says so for it, so that
  // the loop draws the sharp picture when the motion ends, and the meters know a blur is on)
  disc.blurInfo = () => blurInfoUnder(view, paneBlur.call(disc), panePath.call(disc));
  disc.renderPath = () => (view.shuttered() ? '2d-blur' : panePath.call(disc));
}

export function createPageCopies({ page, ask, parts, dom: { $, stage2 } }) {
  const { disc, fluid } = parts, { clocksCam } = parts.camera;
  const print = page.print;
  const { paintingTorus } = ask;

  /** What either view asks of the page. */
  const asked = {
    isShown: () => parts.layout.patternNeeded() && !fluid.isAwaited(), pictureDue, requestFrame, cancelFrame,
    paneAnimating: () => disc.moving() || !!page.hand.glide || !!parts.play.getPlay(),
    onIdle: () => parts.meters.endStreak('pattern'),
    getModel: () => page.view.m, getBase: parts.timeColor.scrollBase, getPlan: parts.timeColor.clocksPlan, getDisc: () => disc,
    rawToPiece: picToPieceRaw, foldedToPiece: scrollToPiece,
    dark: parts.theme.isDark, asSeen: (draw) => !fluid.isAwaited() && parts.loop.asSeen(draw),
    isRuled: () => !!parts.loop.isPrintRuled?.(),
  };
  let drawnAt = 0;                                                              // (when the pattern was last drawn, by the pane or by a view alone)
  /** A frame that a view draws while the pattern stands is the pattern's to the meters; the Surface that wears the print is painted anew by it. */
  const ownFrame = (view) => (t) => {
    drawnAt = performance.now();
    if (paintingTorus()) { parts.loop.torusPrint.paint(); return; }
    parts.loop.noteOwnFrame();
    parts.meters.recordFrame('pattern', t);
    const gm = view().getGpuMetrics?.() || null;                                // (Draw measures none)
    if (gm) parts.meters.meter.noteGpuMetrics(gm, t);
    parts.meters.getSkipLog()?.noteFrameRendered?.(gm, { pane: 'pattern', drawPerfT: performance.now() });
  };
  /**
   * A frame in which the pane drew, where a view was to draw its own things moving on. The page's loop counts the pictures of a
   * moving pattern and no other: one of a pattern at rest (a painter has come, a mark is lit) is the view's own to the meters.
   * Uncounted, it stood in them as a beat with no picture and a skip. False where the loop has counted it, and the motion is its.
   */
  const paneFrame = (t) => {
    if (paintingTorus() || parts.meters.getLastActiveAt() === t) return false;
    parts.meters.recordFrame('pattern', t);
    return true;
  };
  const redraw = (why) => { page.pane.dirty2 = true; request(why); };

  const clocksView = createClocksView({
    ...asked, canvas: $('clocks'),
    onFrame: ownFrame(() => clocksView), onPaneFrame: paneFrame,
    shutterFrames: () => parts.pacer.getConfig().shutter, getTier: () => parts.meters.governor.tier,
    // (a copy that came or went at once is a pop, and the page's meter counts it; the larger the copy, the worse. Not while Unfold has the surface lying open in front of it: this pane is out of sight then, and
    // paints now the one tile and now the whole of the disc for that to wear. Until Fri 25 Dec 2026 each such change could be a pop of 20 to 60 px)
    copyCheck: (aligned, eligible) => parts.meters.fidelity.noteCopyCheck(aligned, eligible),
    layoutCheck: checked => parts.meters.fidelity.noteLayoutCheck(checked),
    pop: (d) => {
      if (parts.loop.torusPrint.flat) return;
      if (d.kind === 'local-figure-pop') parts.meters.fidelity.noteLocalFigurePop({ ...d, source: print.kind });
      else parts.meters.fidelity.noteTransition(print.kind + '-copies', {
        abrupt: true, score: Math.min(1, 0.25 + (d.px || 0) / 40), source: print.kind,
        copies: d.copies, px: d.px, lost: d.lost, gained: d.gained,
      });
    },
    redraw: () => redraw(print.kind),
    // (the hyperbolic picture's motion since this was last asked, and how often the picture has been stood anew)
    cameraTravel: () => clocksCam.M,
    cameraMark: () => { const out = { M: clocksCam.M, serial: clocksCam.serial }; clocksCam.M = [1, 0, 0, 0, 1, 0, 0, 0, 1]; return out; },
  });
  // (the Draw print, draw-view.js and draw-ui.js: the canvas, and the hand and the bar. The view asks the hand for the
  // drawing at each frame, and the hand asks the view for the piece: each is handed the other through these closures.)
  const drawStore = (() => { try { const s = window.localStorage; s.getItem('orbiflow.draw.tool'); return s; } catch { return null; } })();
  const drawView = createDrawView({
    ...asked, canvas: $('drawing'),
    onFrame: ownFrame(() => drawView), onPaneFrame: paneFrame,                  // (its wheels and balls move while the pattern stands)
    redraw: () => redraw('draw'),
    getItems: (fr) => drawUi.itemsFor(fr), getPicked: () => drawUi.picked(), getPickedCopy: () => drawUi.pickedCopy(), onSet: () => drawUi.onSet(),
  });
  // (a drag draws while Draw is the print and the pattern is what a drag is on. With the scissors on it draws still,
  // as a drag paints the Jets there, and a tap on one of the cut view's marks is the cut view's: a surface with
  // something to cut opens with the scissors on, and Draw chosen there showed no bar and drew nothing)
  const drawHandOn = () => print.kind === 'draw' && drawView.isOn() && parts.layout.shown2();
  const drawUi = createDrawUi({
    bar: $('draw-bar'), stage: stage2, view: drawView, store: drawStore, dark: parts.theme.isDark,
    currentLoopProblem: parts.timeColor.currentLoopProblem,
    isOn: drawHandOn,
    cutTap: (p, unit) => { if (!page.layout.decomposing) return false; const hit = parts.pick.hitAt(p, unit); if (!hit) return false; parts.cuts.choose(parts.cuts.promote(hit)); return true; },
    // (where a pointer's event is on the picture: a pencil reports several places between two frames)
    placeOf: (e) => { const r = disc.rect(), x = e.clientX - r.left, y = e.clientY - r.top; return { at: disc.toPoint(x, y), xy: [x, y] }; },
    redraw: () => redraw('draw'),
    onAct: (what) => { parts.meters.getSkipLog()?.recordAction('draw-' + what); }, retell: () => parts.url.touch(),
  });
  const painting = () => (print.kind === 'draw' ? drawUi.isPainting() : fluid.isPainting());
  // What one press can bring is made before it, once nothing has been drawn for a second: the programs of a print's first
  // picture on a chart were linked in that picture, and it stood for 60 to 225 ms (his ask of Wed 23 Dec 2026, 12:40). One
  // thing at a time, and none while anything moves, by itself or by a hand: the card is held by every program it has not met,
  // 20 to 200 ms, and with it each picture of the page. Under Play the press itself has them made. Not what is two presses
  // away, and nothing while the Surface is in front: the painters of the copies have a WebGL2 context each, and a phone has
  // little room (on Android these are not opened ahead at all: clocks-view.js, prepareAhead).
  const STILL_MS = 1000;
  const up = { kind: '', chart: '', print: '' };
  let aheadTimer = 0, due = [], isOwn = false;                                  // (isOwn: the next picture may be one that this asked for itself, and no end of the rest)
  function lookAhead() {
    if (disc.hasNamesToCome()) loop.afterPicture('names', disc.nameAhead, 2);
    if (!isOwn) drawnAt = performance.now();
    isOwn = false;
    const kind = disc.kind, chart = kind === 'S' ? disc.sphereChart : kind === 'E' ? disc.euclidChart : disc.chart;
    if (!parts.layout.shown2()) return;
    if (up.kind !== kind || up.chart !== chart || up.print !== print.kind) {
      up.kind = kind; up.chart = chart; up.print = print.kind;
      due = kind === 'B' ? [] : [
        () => disc.prepareGL(),
        () => disc.prepareAhead(),
        () => clocksView.prepareAhead(usesScrollLayout(print.kind) && print.kind !== 'draw'),
        () => { if (kind !== 'S') primsFor(disc.getChainGL()?.peekGL()); },
        () => disc.firstDraw(),                                                 // (one at a time: as long as it says that there may be more)
      ];
    }
    // (not for each view once: a context that the browser took away has them all before it again when it is given back)
    if (!due.length && disc.hasFirstDraws()) due = [() => disc.firstDraw()];
    if (due.length && !aheadTimer) aheadTimer = setTimeout(prepareAhead, STILL_MS);
  }
  function prepareAhead() {
    aheadTimer = 0;
    if (!parts.layout.shown2()) { up.kind = ''; return; }
    if (loop.isPaused()) return;                                                // (the page sleeps, and nothing in it wakes by itself: its next picture asks again)
    let wait = loop.isActive() ? STILL_MS : drawnAt + STILL_MS - performance.now();
    if (!(wait > 0)) {
      wait = 100;                                                               // (first what the picture that is up waits for itself)
      if (!shaderCompile.getState().active && due.length) { if ((isOwn = due[0]() === true)) wait = 24; else due.shift(); }
    }
    if (due.length) aheadTimer = setTimeout(prepareAhead, wait);
  }
  let drawWasOn = null;
  function clocksSync() {
    if (fluid.isAwaited()) return;                                              // (they stand, as they are, until the fluid that was put on has a picture: fluid-loop.js, arrive)
    const laid = usesScrollLayout(print.kind) && !!page.view.m && page.view.m.kind !== 'B', draws = laid && print.kind === 'draw';
    clocksView.setOn(laid && !draws, print.kind === 'scrolls');
    drawView.setOn(draws);
    if (draws !== drawWasOn) { drawWasOn = draws; drawUi.sync(); }
    lookAhead();
  }
  // (the Clocks first, and Draw round them: while Draw is on they are off, and hand its `o` on as it is, and they give the
  // sphere its overlay for either)
  layRound(disc, clocksView, (o) => {
    // The sphere's canvas above the scrolls contains only the transparent
    // marks and names (the rim is laid later, layRound). Expose them along
    // with the scrolls.
    if (o?.kind === 'S' && o.underPaint && (o.marks || o.names?.some(Boolean))) o.sphereOverlay = $('c2');
    clocksSync();
  });
  layRound(disc, drawView);

  /**
   * Are the mirrors' lines this print's own to draw, with its copies (clocks-fold-gl.js)? On a hyperbolic surface, with the marks on
   * and none of them chosen or left out. The scene is then of the other marks alone (page-scene-reach.js), and says so to the pane.
   */
  const mirrorsUnder = () => usesScrollLayout(print.kind) && !page.choice.sel.length && page.choice.active === null && !page.choice.pv
    && !parts.pane.on && !parts.timeColor.tcOverlay?.omitFilter?.() && (print.kind === 'draw' ? drawView : clocksView).foldsMirrors();

  /** The Clocks or the Scrolls, for a closed figure that works them out for itself (clocks-view.js, worn); null in any other print. The Pattern may never have been drawn in this one yet. */
  function scrollsWorn(px) {
    if (!usesScrollLayout(print.kind) || print.kind === 'draw') return null;
    parts.cuts.ensureGeoFresh(); clocksSync();
    return clocksView.worn(px);
  }

  return { clocksView, drawView, drawUi, painting, clocksSync, mirrorsUnder, scrollsWorn };
}
