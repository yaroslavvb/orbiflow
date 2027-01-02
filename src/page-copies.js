// page-copies.js — the prints that lay copies of a figure of their own over the pane: the Scrolls and the Clocks
// (clocks-view.js), and Draw (draw-view.js, with the hand and the bar of draw-ui.js).
//
// They are painted in the frame that the pane draws its marks in, over them while the picture stands and through the
// pane's shutter while it moves: disc.draw, disc.blurInfo and disc.renderPath are laid round here, once for each view.
//
//   clocksSync()   the view of the print that is up is on, and the other off
//   scrollsWorn(px)   what the Surface's closed figure is told of the Clocks or the Scrolls, to work them out for itself
//   painting()     a hand is painting, with Draw or in the fluid
//   isRunning()    the print that is up is one of these and goes on by itself, in sight
//   mirrorsUnder() the mirrors' lines are drawn with the print's copies, and not by the pane
//   isNear(what)   a press may be about to choose another of the 'prints', or of the 'views', to bring the 'figure', or to move the 'piece' under its fluid

import { loop, request, pictureDue } from './loop.js';
import { requestFrame, cancelFrame } from './ahead.js';
import { usesScrollLayout } from './print-kinds.js';
import { shaderCompile } from './shader-compile.js';
import { thePace } from './first-draw.js';
import { hasRoomForAll } from './rooms.js';
import { noPrintOn } from './print-on.js';
import { isBackAtHand } from './programs-ahead.js';
import { primsFor } from './draw-prims-gl.js';
import { picToPieceRaw } from './fluid-domain.js';
import { scrollToPiece } from './scroll-frame.js';
import { createClocksView } from './clocks-view.js';
import { createDrawView } from './draw-view.js';
import { createDrawUi } from './draw-ui.js';
import { blurInfoUnder } from './pane-report.js';
import { nearKey } from './float-place.js';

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
  const { paintingTorus, fluidy } = ask;

  /** What either view asks of the page. */
  const asked = {
    isShown: () => parts.layout.patternNeeded() && !fluid.isAwaited(), pictureDue, requestFrame, cancelFrame,
    paneAnimating: () => disc.moving() || !!page.hand.glide || !!parts.play.getPlay(),
    onIdle: () => parts.meters.endStreak('pattern'), onStood: () => { if (paintingTorus()) parts.loop.torusPrint.paint(); },
    // (what a view draws goes on by itself: the Surface that wears it is due for its next picture, whoever had drawn this one. A closed shape works the Swirls out for itself from the time that it is told, and where the stage's own turn came
    // before the view's in a frame it had been told already: nothing was new to it, nobody asked for the next picture, and until Thu 31 Dec 2026 it had one in every second frame for as long as it stood there, on his phone and on every screen of
    // 120 Hz. Which of the two turns is the first is settled by who asked first)
    onGoingOn: () => { if (paintingTorus()) parts.stage.request?.(); },
    getModel: () => page.view.m, getBase: parts.timeColor.scrollBase, getPlan: parts.timeColor.clocksPlan, getDisc: () => disc,
    rawToPiece: picToPieceRaw, foldedToPiece: scrollToPiece,
    dark: parts.theme.isDark, asSeen: (draw) => !fluid.isAwaited() && parts.loop.asSeen(draw), isForPress: () => isForPress(),
    isRuled: () => !!parts.loop.isPrintRuled?.(),
  };
  let drawnAt = 0, ownAt = -Infinity;                                           // (when the pattern was last drawn, by the pane or by a view alone; and when by a view alone)
  /** A frame that a view draws while the pattern stands is the pattern's to the meters; the Surface that wears the print is painted anew by it. */
  const ownFrame = (view) => (t) => {
    drawnAt = ownAt = performance.now();
    if (paintingTorus()) { parts.loop.torusPrint.paint(); return; }
    parts.loop.noteOwnFrame();
    parts.meters.recordFrame('pattern', t);
    const gm = view().getGpuMetrics?.() || null;                                // (Draw measures none)
    if (gm) parts.meters.meter.noteGpuMetrics(gm, t);
    parts.meters.sampleGovernor(t, { isFluid: false });      // (at rest these are the only pictures: a card that is late with them is late too)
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
  // 20 to 200 ms, and with it each picture of the page. Not what is two presses
  // away, and nothing while the Surface is in front: the painters of the copies have a WebGL2 context each, and a phone has
  // little room (on Android these are not opened ahead at all: clocks-view.js, prepareAhead).
  //
  // Under the Jets, the Clocks and Play that second never comes, and until Sun 27 Dec 2026 every press out of the home view set out cold: a
  // softer stand-in for 0.6 to 2.5 s, and then a jump. There it is begun when a press is near: a hand is at the key of the prints or of the views, or
  // their list is open. A card that links beside its line does that behind the pictures. One that links in its line, a phone's, would hold each of
  // them, and the open list with them: there only what it has made on an earlier visit. And of the first draws those alone that a print at rest
  // needs: the rest, a shutter's among them, hold the card for longest, and are made when that print has rested.
  //
  // And a print that runs by itself is no hand. Once nothing has been made and nobody has touched the page for a while the pane's painter is opened beside it, and what the short list is drawn with is linked, one program
  // to a step: on a card that does that beside its line no picture waits for it, and a press then finds all but the first draws. (These hold the card, and are left to the hand at the list, but for those that it built
  // on an earlier visit.)
  const STILL_MS = 1000, CALM_MS = 3000, ASIDE_MS = 250;
  // Before all of it the page that rests draws with what the pane's own prints of the short list are drawn with, under its own picture (disc.js, prepareList; the Waves have a painter of their own, below). Until Tue 29 Dec 2026 none of that was made ahead, and the first press of each showed the 2D
  // canvas's picture for two to thirteen pictures (n-1229-164402). Where the system has kept what is built of the programs (isBackAtHand) nobody need wait a second for that, nor three beside a print that runs by itself.
  // (once a motion has ended the picture at rest is drawn within that: page-lod.js, untilRest)
  const SOON_MS = 200;
  /** The Clocks' own painters, of which one has a context of its own. */
  const copies = () => clocksView.prepareAhead(usesScrollLayout(print.kind) && print.kind !== 'draw');
  /** Does the picture go on, by the page's loop or by a view that draws alone? */
  const goesOn = () => loop.isActive() || performance.now() - ownAt < 100;
  const hand = { prints: false, views: false, figure: false, piece: false }, LISTS = { prints: () => parts.printMenu.isPrintMenuOpen(), views: () => parts.views.isNoteOpen(), piece: () => !!parts.timeColor.tcDialog?.isOpen() };
  /** May a press be about to choose another of these, the 'prints' or the 'views', or to bring the 'figure'; or to move the 'piece' of surface under its fluid, by a slider under the scissors or by another assignment? */
  const isNear = (what) => hand[what] || !!LISTS[what]?.();
  /** Is one near that these painters may be made for under a picture that moves? (Another view of a fluid is the fluid's own to make: page-fluid.js.) */
  const isForPress = () => goesOn() && (isNear('prints') || (isNear('views') && !fluidy())) && disc.mayComeAhead();
  /**
   * What the Waves are drawn with, their context among it: the picture's program, and those that work their field out on the card. They are made once a hand has the list open, one press from there, behind all else, and nobody else pays for
   * them. (At the first rest of every visit they were eight programs more, on each of its views.) Not where the browser has no room for every painter's context: there it is opened by the press. True while they are on their way.
   */
  const waves = () => parts.printMenu.isPrintMenuOpen() && hasRoomForAll() && !!page.view.m && !noPrintOn(page.view.m, 'fields') && fluid.prepareFields(disc.kind) === true;
  /** One first draw more of those that a print waits for as it is pressed. True while there may be more. */
  const drawForPress = () => isNear('prints') && disc.firstDrawForPress({ moves: !!parts.play.getPlay(), whole: parts.printMenu.isWholeListOpen() });
  const up = { kind: '', chart: '', print: '' };
  // (beside: how far that has come, 'soon', 'now' or 'done'; and since when nothing else has been made)
  const beside = { is: 'done', from: 0 };
  /** Is it for next to nothing here, and the card in time with the pictures as it is? */
  const isLight = () => isBackAtHand() && !parts.meters.governor.tier;
  /** Has the print run by itself for a while, with no hand on the page and nothing else that moves? */
  const isCalm = () => !disc.hasHand() && !disc.moving() && !page.hand.glide && !parts.play.getPlay() && performance.now() - Math.max(beside.from, page.hand.lastInputAt || 0) >= (isLight() ? SOON_MS : CALM_MS);
  /** A step of what goes on beside it: how long until the next, ms. */
  function goBeside() {
    // (the Surface's own go first: they are finished one after another between the pictures, and each waits for whatever is being linked. Joined as they were, the print of the Surface was drawn with 0.6 s after a mouse had come to its tab, for 0.2)
    // (whether it need not wait shows with the first programs of the print that is up)
    const isQuick = isLight(), pause = isQuick ? 24 : beside.is === 'now' || !thePace.isTold() ? ASIDE_MS : STILL_MS, isMaking = shaderCompile.getState().active || (!isQuick && parts.stage.isComing(page.view.m?.st?.key === 'o'));
    if (isMaking && beside.is === 'soon') beside.from = performance.now();
    // (a hand at the Surface's tab has the programs of that figure drawn with, one after another, and each waits for what is being made here: page-boot.js, warmStageLater)
    if (isMaking || hand.figure || !isCalm()) return pause;
    beside.is = disc.prepareAside() ? 'now' : 'done';
    if (beside.is === 'done' && isQuick && disc.kind === 'H' && clocksView.isMet()) copies();     // (what a hyperbolic surface's Clocks are painted by, at every pixel)
    return beside.is === 'done' ? STILL_MS : pause;
  }
  /** What the prints of the long list are drawn with, and then all else that a press or a hand may ask for. */
  const theRest = () => !isForPress() && (disc.prepareList(true) || disc.firstDraw());
  let aheadTimer = 0, due = [], isListed = true, isOwn = false;                 // (isListed: the prints of the list have all that they are drawn with; isOwn: the next picture may be one that this asked for itself, and no end of the rest)
  function lookAhead() {
    if (disc.hasNamesToCome()) loop.afterPicture('names', disc.nameAhead, 2);
    if (!isOwn) drawnAt = performance.now();
    isOwn = false;
    const kind = disc.kind, chart = kind === 'S' ? disc.sphereChart : kind === 'E' ? disc.euclidChart : disc.chart;
    if (!parts.layout.shown2()) return;
    if (up.kind !== kind || up.chart !== chart || up.print !== print.kind) {
      up.kind = kind; up.chart = chart; up.print = print.kind;
      beside.is = 'soon'; beside.from = performance.now();
      isListed = kind === 'B';
      due = kind === 'B' ? [] : [
        () => { disc.prepareGL(); if (isForPress()) copies(); },                // (the Clocks have a context of their own: where a press is near both are begun at once)
        () => disc.prepareAhead(),
        copies,
        () => { if (kind !== 'S') primsFor(disc.getChainGL()?.peekGL()); },
        ...(kind === 'S' ? [] : [() => !isForPress() && disc.prepareBall()]),   // (one of them at a time, and not under a picture that moves)
        theRest,                                                                // (one at a time: as long as it says that there may be more)
        waves,                                                                  // (where the list is open as another surface comes; and else as it opens, below)
      ];
    }
    // (not for each view once: a context that the browser took away has them all before it again when it is given back)
    if (!due.length && disc.hasFirstDraws()) { due = [theRest]; isListed = false; }
    if (due.length && !aheadTimer) aheadIn(isListed ? STILL_MS : SOON_MS);
  }
  /** The next of them so much later; and where a picture moves right after one of its pictures, or in a turn of its own where they leave no time over (the press comes a second later). */
  function aheadIn(ms) {
    clearTimeout(aheadTimer);
    aheadTimer = setTimeout(() => { if (isForPress()) loop.soon('ahead', prepareAhead, 100, 2); else prepareAhead(); }, ms);
  }
  function prepareAhead() {
    aheadTimer = 0;
    if (!parts.layout.shown2()) { up.kind = ''; return; }
    if (loop.isPaused()) return;                                                // (the page sleeps, and nothing in it wakes by itself: its next picture asks again)
    // (out of sight nothing is made ahead, nor while a fluid was put on and the card is at its programs)
    if (globalThis.document?.hidden || fluid.isAwaited()) { aheadIn(STILL_MS); return; }
    const isNow = isForPress(), rests = !isNow && !goesOn(), rested = performance.now() - drawnAt;
    if (rests && !isListed && rested >= (isBackAtHand() ? SOON_MS : STILL_MS)) {
      if (disc.prepareList(isBackAtHand())) { aheadIn(24); return; }
      isListed = true;
    }
    let wait = isNow ? 0 : rests ? STILL_MS - rested : beside.is === 'done' ? STILL_MS : goBeside(), more = false;
    if (!(wait > 0)) {
      wait = isNow ? 24 : 100;                                                  // (first what the picture that is up waits for itself)
      if (!shaderCompile.getState().active) {
        more = isNow && drawForPress();                                         // (as soon as a painter is there, before the next one is begun)
        if (!more && due.length && !(more = due[0]() === true)) due.shift();
        if (!more && !due.length) more = waves();                               // (the list was opened after its turn had gone by; and in the turn that ends the others, for none comes after it)
        if ((isOwn = more)) wait = 24;
      }
    }
    // (whether the list's can come sooner shows as the painter does)
    if (due.length || more) aheadIn(rests && !isListed ? Math.min(wait, SOON_MS) : wait);
  }
  for (const [what, id] of [['prints', 'print-pick'], ['views', 'views-key']]) nearKey($(id), { comes() { hand[what] = true; aheadIn(0); }, leaves() { hand[what] = false; } });
  // (and it goes from the key into the list that it has opened: what that has is asked for then, and as either form opens, under a finger that held the key)
  nearKey($('print-menu'), { comes: () => aheadIn(0) });
  const onList = () => aheadIn(0);
  nearKey($('tab-surface'), { comes() { hand.figure = true; }, leaves() { hand.figure = false; } });
  // (from a finger's press of the scissors on it stays so: with them the sliders come)
  for (const id of ['dec', 'print-tc']) nearKey($(id), { comes() { hand.piece = true; } });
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

  /** Where this print has its ink in a copy, if that is at a few places only (ink-side.js); null where it has it all over, undefined while that is not known yet. */
  function inkPlaces() {
    if (!usesScrollLayout(print.kind)) return null;
    parts.cuts.ensureGeoFresh(); clocksSync();
    return (print.kind === 'draw' ? drawView : clocksView).ink() ?? undefined;
  }

  /** Does the print that is up go on by itself, and is it in sight? (Not one that has been stopped, nor a drawing in which nothing moves) */
  const isRunning = () => clocksView.goesOn() || drawView.goesOn();

  return { clocksView, drawView, drawUi, painting, isRunning, clocksSync, mirrorsUnder, scrollsWorn, inkPlaces, isNear, onList };
}
