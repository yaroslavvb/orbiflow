// clocks-view.js — Clocks and Scrolls on their shared canvas (clocks.js has what is drawn and why).
//
// A canvas of its own under the pattern's marks: every copy of the surface's piece that the picture shows gets its
// scroll, laid as an outline of points of the model and carried to the screen point by point (so a scroll far out in
// the disc is the disc's picture of a scroll, and one on the globe the globe's). Drawn at every frame while the print
// is up: all the empty scrolls, then the full parts, one path for each kind of copy, then the outlines.
//
// The count of copies under an assignment is the Jets' own (tc-kernel.js): the picture is carried into the piece's
// frame with the copy the middle stands on kept count of (tcViewInto), so that a pan across many tiles, or a switch
// to the Jets and back, changes no copy's colour or time.
//
// A scroll is drawn in one of two ways, by the chart (his notes of Fri 11 Dec 2026: 11:43, "I want to avoid this
// kind of sharp angles"; 11:54, on the globe of 2∗, "things are appearing and disappearing"):
//   whole    where the chart shows a scroll in one piece (the disc, the half plane, Klein's disc; the flat plane,
//            its projective disc and a frieze's ring): the outline as one smooth closed curve through its points,
//            and the full part as a stretch of that same curve, cut across at the two fronts.
//   pieces   where a chart hides a part of it or tears it (the globe's far side and the Riemann sphere's; Peirce's
//            square, which shows the sphere over and over in tiles turned against one another): the band as the
//            rungs of a ladder, each small four-sided piece drawn where the chart puts it, cut off at a limb and
//            laid in every tile. No scroll is left out because one of its points is not shown. By the far point of
//            the two maps of a ball that go all the way round it: by the directions seen from there (clocks-far.js).
//
// A hyperbolic surface, whose copies crowd without end, is worked out at every pixel in place of all this (clocks-fold-gl.js), at rest
// and in motion, and its mirrors with it; where its deep camera is on, or the card cannot, its scrolls are laid whole as above.
//
// The parts: which copies a picture shows (clocks-walk.js), where each scroll stands on the screen (clocks-layout.js), the
// canvas painted from that (clocks-paint.js) or the mesh (clocks-mesh-gl.js), how far the fronts go in an exposure
// (clocks-exposure.js), the sphere's shutter (clocks-shutter-gl.js), a ball for the flat surfaces (clocks-ball-gl.js), the
// hyperbolic picture by its pixels (clocks-fold-gl.js), and the scroll nearest to the pointer (clocks-nearest.js). A closed
// figure in the Surface works the scrolls out for itself, and is told here what they show (skin-scrolls.js). Here: what
// there is to draw, a frame by each of its ways, and the loop.

import { apply3, mul3 } from './tc-group.js';
import { fix0, clock, inThisFrame, printStage, BAKED_MOST, layGround, sized, wipe, pieceFrames, chartMiddle, deepKey, exposeSphere, stepOnBall } from './print-canvas.js';
import { createFigureAudit } from './figure-pop.js';
import { tcGroup, tcLocate } from './tc-kernel.js';
import { isGeoStale } from './tree.js';
import { clockInk } from './ink-palette.js';
export { clockInk };
import { carrier } from './chart-carrier.js';
import { clockAt, clocksOn, CLOCK_PERIOD } from './clocks.js';
import { createClocksWalk } from './clocks-walk.js';
import { createClocksLayout } from './clocks-layout.js';
import { createClocksPaint, kindsAt } from './clocks-paint.js';
import { nearestScroll, nearestOnBall } from './clocks-nearest.js';
import { createFrontExposure } from './clocks-exposure.js';
import { clockMesh, drawClockMesh, warmClockMesh, CLOCK_DOT_BATCH } from './clocks-mesh-gl.js';
import { isRingOrder, lineRoom } from './marks.js';
import { createClocksShutter } from './clocks-shutter-gl.js';
import { createBallPainter } from './clocks-ball-gl.js';
import { canFold, createFoldStage, drawFold, foldPainter, foldPicture } from './clocks-fold-gl.js';
import { exposureSpan } from './chain-gl-geom.js';
import { planDrawWalk } from './plan-draw.js';
import { nowMs, density } from './browser.js';
import { theLine } from './card-line.js';
import { flatSphereDisc, asBall } from './chart-kinds.js';
import { hasRoomForAll } from './rooms.js';

/**
 * deps: { canvas, getModel(), getBase() (the surface's own piece), getPlan(model, base) → { tc } | null (the
 * assignment's plan on it), getDisc(), rawToPiece(model, base) (hyperbolic: the picture into the piece's frame,
 * unfolded), foldedToPiece(model, base) (the same, folded: where no assignment is on), dark(), pop(detail) (a copy
 * came or went at once: the page's meter of pops), redraw() (ask the pane for a picture), isRuled() (nothing is to be drawn here:
 * the Surface's figure alone shows the print, and works it out for itself) }.
 *   setOn(on, still)   Scrolls stays full and only redraws with the pane. Clocks runs its own timer.
 *   foldsMirrors()     the surface that is up is worked out at every pixel, and the mirrors' lines can be this view's to draw
 *   sync()        the pane drew in this frame: draw again now, so that marks and scrolls are one picture
 *   paintInto(g)  the pane asks for the scrolls on a canvas of its own, to pass them through the picture's shutter
 *                 with everything else that moves (disc.js): the canvas here stays empty until the pane draws again
 *   worn(px)      what such a figure is told
 *   seek(t|null)  stand at the time t (seconds); null: run again
 *   state(most)   for the checks; `most`: how many of the copies' places at most (400)
 */
export function createClocksView(deps) {
  const canvas = deps.canvas;
  const none = { setOn() {}, sync() {}, seek() {}, pause() {}, pausedAt: () => null, paintInto: () => false, worn: () => null, isOn: () => false, shuttered: () => false, ground: () => '', state: () => ({ on: false }), foldsMirrors: () => false, prepareAhead() {}, isMet: () => false };
  none.painter = ({ setOn }) => clocksPainter(none, { setOn });   // (a row of the pane's painters: clocksPainter, at the end of this file)
  if (!canvas || typeof canvas.getContext !== 'function') return none;
  const ctx = canvas.getContext('2d'), { paneSize, isDark, groundBehind, groundRgb, reqTick, cancelTick } = printStage(deps, canvas);
  let on = false, still = false, raf = 0, t0 = 0, held = null;
  let set = null, setFor = null, last = { copies: 0, drawn: 0, dots: 0, ms: 0, classes: [] }, lastCls = null;
  const walk = createClocksWalk(deps), layout = createClocksLayout(), paintScrolls = createClocksPaint(canvas, () => redrawn());
  const figures = deps.pop && createFigureAudit(deps.layoutCheck);
  let rehearsing = false;
  let baked = 0, bakedNow = false;                       // (the time of the last picture the pane took through its shutter; 0: the canvas here has the picture)
  const redrawn = () => { if (on && deps.redraw) deps.redraw(); };
  // (the sphere's shutter, which is the Clocks' own, and the picture it is given: clocks-shutter-gl.js)
  const shutter = createClocksShutter(canvas, redrawn), asMesh = (cv = canvas) => cv.width * cv.height >= 1_000_000, meshOf = (cv) => (asMesh(cv) ? clockMesh : null);
  let own = false, ownSharp = false, ownMarks = false, srcCv = null, why = '', ownTaps = 0;  // (own: the picture is on the shutter's canvas; why: why the last frame was not put there)
  // (the shutter's last frame: its exposure's length in steps, its way in CSS px, and when it was drawn. The soft end
  // of the next frame's exposure reaches no further back than that way: exposure.js)
  let ownSteps = 1, shutTravelPx = 0, shutAt = -Infinity, shutSharpOk = false;
  // (and the painter of a flat surface on Riemann's sphere and the projective disc, with a canvas and a shutter of its own:
  // clocks-ball-gl.js. Until it is made the scrolls are laid on the canvas here, as where the card has none)
  const ball = createBallPainter(canvas, { scrolls: flatScrolls, ready: redrawn });
  // (and the one of a hyperbolic surface at every pixel: clocks-fold-gl.js. `folded`: the last frame was its, here or in the pane's
  // shutter, and no copy was walked to for it; `mirrorsHere`: the pane has left the mirrors' lines to it)
  const fold = createFoldStage(canvas, redrawn, false, deps.isForPress);
  let folded = false, mirrorsHere = false, resting = false, told = null;  // (resting: the pane's last picture is one of a pattern at rest; told: what a closed figure was last told, worn)
  const time = () => (held !== null ? held : (clock() - t0) / 1000);
  /** Half a round, when every scroll at home is full: where the Scrolls stand, and a link that is stopped with no time of its own. */
  const whenFull = () => (set ? set.period : CLOCK_PERIOD) / 2;
  /** What `last` says of the scrolls' own piece. The period is that after which all is back, the colours too, and a beat the time in which a scroll fills and empties once: the same but where time moves the colours. */
  const ofSet = () => ({ period: set.beats * set.period, beat: set.period, n: set.n, m: set.m, index: set.N, reach: set.r });
  const fronts = createFrontExposure();
  function holdAt(t) {
    if (t != null) { held = Number(t) || 0; fronts.reset(); }
    else if (held !== null) { t0 = clock() - held * 1000; held = null; fronts.reset(); goOn(); }
  }
  /** How far the fronts go in this frame's exposure: not at all where the time stands. */
  function clocksExposure(W, H, maxPx) {
    if (rehearsing || still || held !== null) {
      if (!rehearsing) fronts.reset();
      return { open: 0, dPhi: 0, soft: 0, nSlices: 0 };
    }
    return fronts.of(W, H, maxPx, deps.shutterFrames ? deps.shutterFrames() : 2, set ? set.period : 0);
  }

  /** The scrolls of the surface that is up, into `set`, made anew where it or its assignment has changed: what is wrong with them, or ''. */
  function standOn(m, base) {
    const grp = tcGroup(base);
    if (!grp) return 'no generators';
    // (the Scrolls take the assignment's colours as the Clocks do: his note of Sat 12 Dec 2026, 22:00. Its times they
    // leave alone: paint, below)
    const plan = deps.getPlan(m, base), tc = plan && plan.tc ? plan.tc : null;
    if (!set || setFor !== base || set.tc !== (tc || set.tc) || (!!tc) !== set.on) {
      set = clocksOn(base, grp, tc); setFor = base; walk.forget(); layout.forget(); fronts.reset();
    }
    return set ? '' : 'no room';
  }
  /** The scrolls of the flat surface that is up, under this print or another, as they stand full: what the ball rehearses with. Or null. */
  function flatScrolls() {
    const m = deps.getModel(), base = deps.getBase();
    return m && m.kind === 'E' && base && base.kind === 'E' && !isGeoStale(m) && !standOn(m, base) ? { set, kinds: kindsAt(set, true, 0) } : null;
  }
  /** What there is to draw: { m, disc, F (frames) } with `set` made for it; or null, and `last.problem` says why. */
  function scene({ W, H }) {
    const m = deps.getModel(), disc = deps.getDisc();
    last = { copies: 0, drawn: 0, dots: 0, ms: 0, classes: [], kind: m ? m.kind : null, problem: '', pops: walk.pops, baked: baked > 0 };
    if (!on || !m || !disc || m.kind === 'B' || !(W > 2) || !(H > 2)) return null;
    if (isGeoStale(m)) { last.problem = 'stale geo'; return null; }
    const base = deps.getBase();
    if (!base || base.kind !== m.kind) return null;
    last.problem = standOn(m, base);
    if (last.problem) return null;
    const F = pieceFrames(deps, m, base, set.on ? set.tc : null);
    const closed = m.kind === 'H' && !base.hasFunnel && !(base.allCusps && base.allCusps.length > 0) && !(m.st && (m.st.cusps > 0 || m.st.halfCusps > 0));
    return F ? { m, disc, F, closed } : null;
  }

  // (the picture being prepared, as the walk and the layout are told of it: one record, filled anew each time. `C`: the chart's
  // carrier; `T`: the piece's frame to the picture; `chartKey`: the chart, and what moves its picture without moving the view;
  // `onDisc`: on the Poincaré disc, with no deep camera; `travel`: the hyperbolic picture's own motion since the last walk; `rests`:
  // the pattern stands, though the scrolls' own fronts may go on)
  const pic = Object.seal({ set: null, kind: '', disc: null, chart: '', C: null, F: null, T: null, W: 0, H: 0, mesh: false, still: false, rests: false, closed: false, zoom: 1, chartKey: '', ox: 0, oy: 0, onDisc: false, travel: null, rehearsing: false });
  /** That record for a picture of this size: `at`, what there is to draw (scene). */
  function describe({ W, H }, { disc, F, closed }, C, mesh) {
    const { kind } = set, { peirce } = C;
    // These camera moves change the projection without changing the model's matrix.
    const turnsOn = planDrawWalk({ kind, chart: disc.chart, euclidChart: disc.euclidChart }), projection = turnsOn ? disc[turnsOn] : '';
    const deepNow = kind === 'H' && typeof disc.deep === 'function' ? disc.deep() : null;
    pic.set = set; pic.kind = kind; pic.disc = disc; pic.chart = kind === 'S' ? disc.sphereChart : ''; pic.C = C; pic.F = F; pic.T = F.toPicM;
    pic.W = W; pic.H = H; pic.mesh = mesh; pic.still = still; pic.rests = resting; pic.closed = closed; pic.rehearsing = rehearsing;
    pic.chartKey = (disc.chart || '') + '|' + (disc.sphereChart || '') + '|' + (disc.euclidChart || '') + '|' + projection + (deepNow ? '|' + deepKey(deepNow) : '') + '|' + C.number + (disc.finer > 1 ? '|' + disc.viewOffset() : '');
    pic.zoom = deepNow ? deepNow.logZ : (disc.zoom || 1); pic.ox = peirce ? peirce.ox : 0; pic.oy = peirce ? peirce.oy : 0;
    pic.onDisc = kind === 'H' && disc.chart === 'disc' && !deepNow;
    pic.travel = kind === 'H' && deps.cameraTravel ? deps.cameraTravel() : null;
    if (!peirce) [pic.ox, pic.oy] = chartMiddle(disc);                         // (Peirce's square has a middle of its own, set above)
  }
  /** Where the scrolls stand on the screen. `popsBefore`: the walk's count of pops as this picture began. */
  function layPicture(popsBefore) {
    const { C, travel } = pic, audit = figures && !rehearsing && !C.pieces && (pic.kind === 'E' || travel) ? figures : null;
    if (figures && !rehearsing && !audit) figures.reset();
    layout.lay(pic, walk.copies, walk.leastPx(pic), audit);
    const fault = audit && audit.finish(walk.walked, pic.T, C, pic.W, pic.H, travel, travel && deps.cameraTravel(), popsBefore !== walk.pops);
    if (fault) deps.pop(fault);
  }
  /**
   * The copies and their places on the screen for the picture as it is now: { W, H, dark, kind, chart, still, once (nothing in it moves, the fronts neither), laid (clocks-layout.js),
   * discClip (the circle the picture is cut at, or null), copies (how many), t1, tWalk, tLay (when it was begun, walked and
   * laid) }, or null where there is nothing to draw. The places are worked out once for a view and kept while it stands;
   * while the picture is moved they are worked out at every frame, the same copies in the same way.
   */
  function prepare(size = paneSize(), mesh = false) {
    const t1 = nowMs(), at = scene(size);
    if (!at) return null;
    const { kind } = set, dark = isDark(), C = carrier(at.disc, kind);
    if (!C) { last.problem = 'no chart'; return null; }
    // Torn/non-spherical piece charts (e.g. Riemann sphere in E) stay on the 2D path renderer. (And so does a radial view, whose
    // small dots are no circles, while the painter of its pixels is still being made. Who only asks where the copies are is told)
    if (mesh && ((C.pieces && kind !== 'S') || (C.both && !rehearsing))) return null;
    describe(size, at, C, mesh);
    const popsBefore = walk.pops, { chart } = pic;
    walk.follow(pic);
    const tWalk = nowMs();
    if (layout.stale(pic)) layPicture(popsBefore);
    return { W: size.W, H: size.H, dark, kind, chart, still, once: resting && (still || held !== null), finer: at.disc.finer ?? 1, laid: layout.laid, discClip: flatSphereDisc(chart) ? C.limb : C.both && !C.rim.way ? { cx: C.rim.cx, cy: C.rim.cy, R: C.rim.Rpx } : null, copies: walk.copies.length, t1, tWalk, tLay: nowMs() };
  }

  /** The picture, from what `prepare` laid, onto the canvas g (css pixels). `layers`: it is the canvas here, and the two kept pictures may be used. `target`: the mesh's, and then no canvas. */
  function paint(g, pr, layers, target = null) {
    const { W, H, dark, laid } = pr, tLay = nowMs();
    // -- what each kind of copy shows now: its colour, and between which two places on its ladder it is full
    const t = still ? whenFull() : time();
    const expo = clocksExposure(W, H, laid.maxPx || 0);
    const cls = kindsAt(set, still, t, true, expo);
    if (target) {
      const { gl, dst, w, h, flip, bg } = target;
      if (!drawClockMesh(gl, dst, w, h, flip, pr, laid, cls, bg)) return false;
      finishPaint(pr, cls, t, tLay, false);
      return true;
    }
    finishPaint(pr, cls, t, tLay, paintScrolls(g, pr, cls, expo, groundRgb(dark), layers));
  }
  /** The picture on a shutter's canvas, on which nothing is yet, and under it the ground that shows behind the canvas here: clocks-paint.js, createClocksPaint. */
  function paintOnGround(g, pr) {
    paint(g, pr, false);
    g.globalCompositeOperation = 'destination-over';
    layGround(g, groundBehind(pr.dark), pr);
    g.globalCompositeOperation = 'source-over';
  }
  function finishPaint(pr, cls, t, tLay, kept) {
    const { kind, laid } = pr, { walked, pops, popLast, lost } = walk;
    lastCls = cls;
    last = {
      ...last, mesh: laid.mesh, ball: false, copies: pr.copies, drawn: laid.drawn, dots: laid.dotted, fitted: laid.fitted, ms: nowMs() - pr.t1, kind, problem: '', t, ...ofSet(),
      least: laid.leastPx, cut: walked ? walked.cut : 0, pops, popLast, lost, baked: baked > 0, kept,
      parts: [pr.tWalk - pr.t1, pr.tLay - pr.tWalk, nowMs() - tLay],
    };
  }

  // A native source has the same opaque stage and full resolution as
  // paintInto. Canvas remains the fallback for other charts and contexts.
  function meshOnto(size, gl, dst, w, h, flip) {
    if (!on || !gl.createVertexArray) return false;
    const byPixel = foldNow(size);
    if (byPixel && drawFold(gl, dst, w, h, byPixel.pic)) { noteFold(byPixel, true); return true; }
    folded = false;
    const pr = prepare(size, true);
    if (!pr) return false;
    const bg = groundRgb(pr.dark);
    return !!bg && paint(null, pr, false, { gl, dst, w, h, flip, bg });
  }
  function paintMesh(gl, dst, w, h, flip = false) {
    const size = paneSize();
    if (!meshOnto(size, gl, dst, w, h, flip)) return false;
    clear(size, true);
    if (!flip) lentToPane();
    return true;
  }
  /** The scrolls stand in the pane's own picture now, and on no canvas here. */
  function lentToPane() {
    shutter.hide(); ball.hide(); fold.hide();
    baked = nowMs(); bakedNow = true; own = false; ownSharp = false;
    goOn();
  }
  /** The canvas here, at the picture's size, and empty. */
  function clear({ W, H }, forShutter = false) {
    const dpr = density();
    sized(canvas, Math.round(W * dpr), Math.round(H * dpr));
    // The first frame through either shutter empties this canvas. Until the sharp
    // picture returns, clearing it again only damages a full-size compositor layer.
    if (forShutter && baked > 0) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
  }

  /** One frame of a flat surface on Riemann's sphere or the projective disc, on the ball's own canvas. true if it was drawn there. */
  function drawBall(size) {
    const m = deps.getModel(), disc = deps.getDisc();
    if (!m || m.kind !== 'E' || !disc || (!asBall(disc.euclidChart) && disc.euclidChart !== 'proj') || typeof disc.euclidGeom !== 'function' || !ball.prepare(disc.zoom > 8)) return false;   // (farther in than that, with the plane's infinity in sight, the canvas's walk has no copy large enough to draw)
    const t1 = nowMs(), dark = isDark(), bg = groundRgb(dark), at = bg && scene(size);
    if (!at) return false;
    const t = still ? whenFull() : time(), cls = kindsAt(set, still, t), tLay = nowMs();
    const expo = clocksExposure(size.W, size.H, 0);
    if (!ball.draw({ set, W: size.W, H: size.H, dpr: density(), G: disc.euclidGeom(), V: at.F.toPicM, kinds: cls, still, dark, ground: bg, shutter: deps.shutterFrames ? deps.shutterFrames() : 0, open: expo.open, period: set.period, at: t1, tier: deps.getTier ? deps.getTier() : 0 })) return false;
    const b = ball.stats();
    lastCls = cls;
    last = {
      ...last, mesh: true, ball: true, moments: b.moments, scale: b.scale, copies: b.copies, drawn: b.copies, fitted: 0, ms: nowMs() - t1, t, ...ofSet(), least: 0, cut: 0, popLast: walk.popLast, lost: walk.lost, kept: false,
      parts: [0, tLay - t1, nowMs() - tLay],
    };
    return true;
  }

  /** The picture of a hyperbolic surface at every pixel (clocks-fold-gl.js, foldPicture), with what `last` says of it; or null where it is laid. */
  function foldNow(size) {
    const t1 = nowMs();
    if (!on || !fold.takes(deps)) return null;
    const at = scene(size), G = at && typeof at.disc.hypGeom === 'function' ? at.disc.hypGeom() : null;
    if (!G || !canFold(set, G)) return null;
    const t = still ? whenFull() : time(), dark = isDark(), most = set.r * (G.originScale || G.Rpx);
    const expo = clocksExposure(size.W, size.H, most), cls = kindsAt(set, still, t, false, expo);
    const pic = foldPicture({ set, G, T: at.F.toPieceM, W: size.W, H: size.H, dark, bg: groundRgb(dark), still, cls, expo, closed: at.closed, mirrors: mirrorsHere, lineRoom: lineRoom(deps.getModel()), finer: at.disc.finer });
    return pic && { pic, cls, t, t1 };
  }
  /** The frame that was drawn from it is the last one. `lent`: into the pane's own shutter. */
  function noteFold({ cls, t, t1 }, lent = false) {
    lastCls = cls; folded = true; walk.unseen();
    last = { ...last, mesh: lent, ball: false, fold: true, ms: nowMs() - t1, t, ...ofSet(), least: 0, cut: 0, popLast: walk.popLast, lost: walk.lost, kept: false, parts: [0, 0, nowMs() - t1] };
  }
  /** One frame of a hyperbolic surface on its own canvas. true if it was drawn there. */
  function drawOnFold(size) {
    const now = foldNow(size);
    if (!now || !fold.draw(now.pic, (density() * size.W) / now.pic.W)) return false;
    noteFold(now);
    return true;
  }

  /** Whether this view can draw the mirrors' lines of the surface that is up with its scrolls: the page asks it before it walks the marks' scene (page-copies.js, mirrorsUnder). */
  const foldsMirrors = () => on && fold.takes(deps) && !standOn(deps.getModel(), deps.getBase()) && canFold(set, deps.getDisc().hypGeom());
  /**
   * The picture walked and laid after all, for whoever asks how many copies it shows and where they stand (state, nearestAt): where it
   * is worked out at every pixel nobody did. Nothing of it is drawn, and the meters are not told of it.
   */
  function askedWalk(size) {
    const keep = [last, lastCls, folded];
    rehearsing = true;
    try { return prepare(size, true); } finally { rehearsing = false; [last, lastCls, folded] = keep; }
  }

  /** One frame on the canvas here. */
  function draw() {
    if (isGeoStale(deps.getModel?.())) { last = { ...last, problem: 'stale geo' }; return; }
    lastDrawAt = clock();
    const size = paneSize(), had = ball.isShown() || fold.isShown(), onBall = drawBall(size), byPixel = onBall || drawOnFold(size);
    if (!onBall) ball.hide();
    if (onBall || !byPixel) fold.hide();
    if (!byPixel) { clear(size); folded = false; } else if (!had) { clear(size); if (onBall) { walk.copies = []; walk.forget(); layout.forget(); } }          // (nothing stands under those canvases)
    baked = 0; own = false; ownSharp = false;
    shutter.hide();
    const pr = byPixel ? null : prepare(size);
    if (pr) paint(ctx, pr, true);
  }

  /**
   * One frame through the sphere's shutter: the picture as the eye has it while the sphere turns (the globe, the
   * stereographic chart) or Peirce's square slides. `motion`: what the page says of the frame's motion ({ kind: 'S',
   * omega: the turn a second, as a vector in the picture's frame; peirceVel: the square's slide a second; open: for
   * how long the shutter stands open, seconds }). true if the frame was drawn that way.
   */
  function sphereShutter(motion, overlay) {
    // (the step before this one, if the shutter drew it and the frame is the next: a frame the shutter did not draw,
    // and one over 60 ms after the last, count as rest, and after rest an exposure has no soft end)
    const at = nowMs(), stepBefore = at - shutAt <= 60 ? shutTravelPx : 0;
    shutTravelPx = 0; shutAt = at; shutSharpOk = !motion;
    why = !motion ? 'no motion' : motion.kind !== 'S' ? 'not a sphere\'s motion' : !(motion.open > 0) ? 'shutter shut' : '';
    if (why) return false;
    const disc = deps.getDisc(), G = disc && disc.sphereGeom ? disc.sphereGeom() : null;
    if (!G) { why = 'no chart'; return false; }
    // (the shutter's way is the frame's own step, the turn the picture really made since the frame before it: a
    // frame that came late has a longer way, none is longer than what was travelled, and a shutter set to less
    // than a frame is shorter than the step. One reading for every shutter: exposureSpan, chain-gl-geom.js)
    const open = exposureSpan(motion);
    if (open > 0) fronts.moved(open, clock());
    // (until it is made the sphere that turns is drawn as it stands: a tenth of a second of the same picture, sharp)
    if (!shutter.prepare(meshOf(), disc.sphereChart)) { why = 'being made'; return false; }
    const size = paneSize(), step = stepOnBall(disc.sphereChart, G, motion, open, size.W, size.H), { travel } = step;
    if (step.why) { why = step.why; return false; }
    shutSharpOk = travel >= 0.6;
    if (step.sheet && !shutter.turnsOnSheet()) { why = 'being made'; return false; }
    if (!(travel >= 1.5)) { why = 'under a pixel and a half of travel'; return false; }
    shutTravelPx = travel;
    clear(size, true); ball.hide(); fold.hide();
    const opts = exposeSphere({ W: size.W, H: size.H, geom: null, taps: 0, soft: 0, ...step }, G, motion, travel, stepBefore);
    // The globe has its own shutter. At phone sizes, resolving another
    // multisampled buffer cost more than the upload on the Pixel. The
    // iPads benefit from avoiding the full image transfer above 1 MP.
    if (asMesh() && shutter.blur({ ...opts, src: canvas, paintMesh, overlay, dark: isDark() })) return onShutter(opts.soft, overlay);
    const pr = prepare(size);
    if (!pr || typeof document === 'undefined') return false;
    srcCv = sized(srcCv, canvas.width, canvas.height);
    const g = srcCv.getContext('2d'), dpr = canvas.width / Math.max(1, pr.W);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, pr.W, pr.H);
    paintOnGround(g, pr);
    if (overlay) g.drawImage(overlay, 0, 0, pr.W, pr.H);
    const done = shutter.blur({ ...opts, src: srcCv });
    if (!done) { why = 'the shutter\'s canvas would not draw'; return false; }
    return onShutter(opts.soft, overlay);
  }
  /** The scrolls stand on the shutter's own canvas, exposed with this soft end, the pane's marks (`overlay`) with them. */
  function onShutter(soft, overlay) {
    baked = nowMs(); own = true; ownSharp = false; ownMarks = !!overlay; why = ''; ownTaps = shutter.moments(); ownSteps = 1 + soft;
    goOn();
    return true;
  }
  function sphereSharpGL() {
    if (!asMesh() || !shutter.prepare(clockMesh)) return false;
    const size = paneSize();
    clear(size, true); ball.hide(); fold.hide();
    if (!shutter.present({ W: size.W, H: size.H, src: canvas, paintMesh })) return false;
    lastDrawAt = clock(); baked = 0; own = false; ownSharp = true; ownMarks = false; ownTaps = 0; ownSteps = 0;
    return true;
  }

  // On WebKit, linking both programs and checking the multisample target
  // on the first drag can cost two frames. Prepare them in separate idle
  // turns, without changing clock time or revealing either canvas. And in a
  // third the moving picture itself, once for a surface, a chart and a size:
  // its first laying took 10 to 15 ms more than the next ones (new arrays,
  // code not run before), and it was the first turn that paid them (his note
  // of Fri 11 Dec 2026, 11:24: "I rotated and there was some jitteriness in
  // the beginning").
  let warmTimer = 0, rehearsed = {};
  /** The mesh of the picture as it stands, onto a picture nobody sees. What stands on the canvases, and its layout, stay. */
  function rehearse(gl, dst, w, h) {
    const keep = [last, lastCls, folded];
    rehearsing = true;
    try { return layout.apart(() => meshOnto(paneSize(), gl, dst, w, h, false)); } finally { rehearsing = false; [last, lastCls, folded] = keep; }
  }
  function cancelWarm() {
    if (warmTimer) { clearTimeout(warmTimer); warmTimer = 0; }
  }
  function warmAtRest(o) {
    if (!o?.rest || o.motion || !set || (!last.drawn && !last.dots && !folded)) return;
    const disc = deps.getDisc(), chain = disc?.getChainGL?.();
    if (!chain?.isReady()) return;
    const sphere = o.kind === 'S';
    // The disc can draw ordinary marks in the mesh pass. Ring badges need the overlay.
    const hasRingOrd = !!(o.marks && o.orders?.some(isRingOrder) && o.scene?.cones?.length);
    const hasRungs = !!(o.marks && o.kind === 'H' && o.scene?.rungs?.length);
    const marksOverlay = o.marks && (o.chart === 'ring' ? hasRingOrd : (o.kind !== 'H' || o.orders?.some(isRingOrder)));
    if (!sphere && ((o.kind !== 'H' && o.chart !== 'plane' && o.chart !== 'ring') || o.over || marksOverlay || hasRungs || o.preview ||
        (o.kind !== 'H' && o.names?.some(Boolean)) || o.sel?.cones?.size || o.sel?.cuts?.size || o.mark?.size || (o.scene?.funnels?.length && !folded))) return;
    // (a painter that is still being made tells the page when it is there: the pane draws anew then, and comes here again. It is
    // begun by the first picture at rest, in no turn of its own: Play pressed as the page came to rest began with six pictures
    // from the canvas, at 0.55 of their size on a laptop, the coarse start of his note of Mon 14 Dec 2026, 22:36)
    if (!(sphere ? shutter.prepare(meshOf(), disc.sphereChart) : (folded ? foldPainter : clockMesh)(chain.peekGL?.(), redrawn))) return;
    const source = sphere ? canvas : disc.canvas;
    const { width, height } = source;
    const mesh = !sphere || width * height >= 1_000_000;
    const scene = [width, height, disc.chart, disc.sphereChart, disc.euclidChart, sphere ? shutter.makings() : 0].join('|');
    const size = paneSize();
    function warm(step) {
      warmTimer = 0;
      if (!on || baked || !chain.isReady() || disc.moving() || disc.holding() ||
          width !== source.width || height !== source.height || canvas.checkVisibility?.() === false) return;
      // (nor in the first pictures of a press: behind the Surface the shutter's canvas had its size 48 ms after the press of its tab, a question to a card that was at those of the figure, 38 ms on his laptop until Thu 31 Dec 2026)
      if (theLine.isAtPress()) { warmTimer = setTimeout(() => warm(step), 48); return; }
      try {
        if (step === 2) {
          rehearsed = { set, scene };
          if (sphere) shutter.rehearse(width, height, rehearse, disc.sphereChart === 'globe', size.W, size.H); else chain.prepareMeshTarget(width, height, rehearse);
          return;
        }
        if (!step) groundBehind(isDark());
        if (sphere) {
          if (!shutter.warm(width, height, step > 0, !mesh && disc.sphereChart === 'globe', size.W, size.H) && !step) return;
        } else if (folded) {
          if (!step) chain.prepareMeshTarget(width, height, null);
        } else {
          const warmDots = last.dots >= CLOCK_DOT_BATCH;
          chain.prepareMeshTarget(width, height, step ? (gl, target, w, h) => warmClockMesh(gl, target, w, h, warmDots) : null);
        }
        if (mesh && (!step || rehearsed.set !== set || rehearsed.scene !== scene)) warmTimer = setTimeout(() => warm(step + 1), 32);
      } catch { /* An unavailable target keeps the normal draw-time fallback. */ }
    }
    warmTimer = setTimeout(() => warm(0), 48);
  }

  // (while the picture moves the pane draws at every frame and the scrolls are drawn with it, in sync(): the frame's
  // own turn then draws nothing more. One drawing a frame, whichever of the two comes first in it. And while the
  // pane has the scrolls in its own picture, blurred by the shutter, nothing is drawn here: the pane draws a sharp
  // picture when the motion ends, and the scrolls come back with it. Should it not, they come back by themselves.)
  let syncedAt = -Infinity, lastDrawAt = -Infinity, idleAnimating = false;      // (when the scrolls were drawn last: shown, below)
  const endIdleAnim = () => { if (idleAnimating) { idleAnimating = false; if (typeof deps.onIdle === 'function') deps.onIdle(); } };
  const drawSeen = () => (deps.asSeen ? deps.asSeen(draw) : draw());            // (as the page's own loop draws the pattern: page-loop.js, asSeen)
  /** Does it go on by itself, in sight? (The Scrolls stand; so do the Swirls once they have been stopped.) */
  const goesOn = () => on && !still && held === null && deps.isShown?.() !== false;
  const tick = (t) => {
    raf = 0;
    if (!on) { endIdleAnim(); return; }
    const stale = isGeoStale(deps.getModel?.()), ruled = !!deps.isRuled?.();
    // (the pane has drawn them in this frame: their own motion goes on in its picture where it stood, and ends where the pane moves)
    if (inThisFrame(syncedAt)) { syncedAt = -Infinity; idleAnimating &&= !!deps.onPaneFrame?.(t); }
    else if (baked > 0 && !ruled) {
      // (the pane has not drawn for a while: it is asked for its sharp picture, and the scrolls come back with it, in
      // sync(). They are not drawn here over the pane's blurred picture of them. Only if it does not come at all.)
      if (nowMs() - baked > BAKED_MOST) { if (deps.redraw) deps.redraw(); if (!stale && nowMs() - baked > 4 * BAKED_MOST) drawSeen(); }
    } else if (!stale && !still && held === null && deps.isShown?.() !== false && !deps.paneAnimating?.()) {
      // The colour has its own animation loop while the pattern stands still. It draws in the frames
      // that are pictures by the page's pacer. Never gate sync(), an explicit seek, or recovery of the
      // sharp picture above.
      if (!deps.pictureDue || deps.pictureDue(t)) {
        if (!ruled) drawSeen();
        idleAnimating = true;
        if (typeof deps.onFrame === 'function') deps.onFrame(t);
      }
    } else {
      endIdleAnim();
    }
    if (goesOn()) deps.onGoingOn?.();
    goOn();
    if (!raf) endIdleAnim();
  };
  // (the loop goes on while the print's time runs, and while a picture of it that went through a shutter waits for the sharp one. Until
  // Fri 25 Dec 2026 it asked for a frame at every refresh of the screen under a print that was stopped, too, and drew nothing in it)
  const goOn = () => { if (on && !raf && ((!still && held === null) || baked > 0)) raf = reqTick(tick); };
  function setOn(want, staticFill = false) {
    want = !!want;
    if (want === on && staticFill === still) return;
    cancelWarm();
    if (raf) { cancelTick(raf); raf = 0; }
    endIdleAnim();
    on = want;
    fronts.reset();
    if (figures) figures.reset();
    still = staticFill;
    canvas.hidden = !on;
    baked = 0; bakedNow = false; own = false; ownSharp = false; folded = false;
    shutter.hide(); ball.hide(); fold.hide();
    if (on) {
      syncedAt = -Infinity;
      lastDrawAt = -Infinity;
      walk.forget(); layout.forget();
      if (!still) {
        if (!t0) t0 = clock();
        if (!raf) raf = reqTick(tick);
      }
    } else {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }
  return {
    setOn, paintMesh, isOn: () => on, goesOn,
    foldsMirrors,
    /** What one press can ask of this view on the surface that is up, made before it (page-copies.js). `laid`: its print is up, and the press can be a change of chart. */
    prepareAhead(laid) {
      const disc = deps.getDisc();
      if (disc.kind !== 'S') clockMesh(disc.getChainGL?.()?.peekGL?.(), redrawn);
      // (each of the three below has a WebGL context of its own. Where the browser has no room for every painter's, one that came too early would push out one that is used: there each is opened by the first
      // picture that asks for it. rooms.js)
      if (!hasRoomForAll()) return;
      if (disc.kind === 'S') shutter.prepare(meshOf(disc.canvas), disc.sphereChart);   // (the canvas here has no size before its first picture)
      else if (disc.kind === 'H') fold.prepare(disc);
      else if (disc.euclidSubtype !== 'frieze' && (laid || disc.euclidChart !== 'plane')) ball.prepare();
    },
    /** Did the card make all that a hyperbolic surface's are painted by on an earlier visit? */
    isMet: () => clockMesh.isMet() && fold.isMet(),
    /** What the pane is about to draw (its scene): whether it has left the mirrors' lines to this view. */
    beforePane: (o) => { mirrorsHere = !!o?.scene?.mirrorsUnder && !o.omitGen?.omit?.every; },
    /** The pane has drawn (`o`: what it was asked to draw): the scrolls for that same frame. */
    sync: (o) => {
      if (!on) return;
      cancelWarm();
      syncedAt = clock(); resting = o?.rest !== false;
      if (o?.motion?.open > 0) fronts.moved(exposureSpan(o.motion), syncedAt);
      if (baked > 0 && bakedNow) { bakedNow = false; return; }              // (they are in the pane's own picture)
      if (o && o.kind === 'S' && sphereShutter(o.shown ?? o.motion, o.sphereOverlay)) {
        // Leave the sharp layer intact when the shutter cannot draw.
        if (o.sphereOverlay) wipe(o.sphereOverlay);
        return;
      }           // (or through the sphere's shutter)
      if (o && o.kind === 'S' && !o.rest && shutSharpOk && sphereSharpGL()) return;
      draw();
      warmAtRest(o);
    },
    /** Whether the scrolls now stand on the sphere's shutter's canvas (the page tells its meters that a blur is on). */
    shuttered: () => (on && own && baked > 0 ? ownTaps : on && ball.isShown() ? ball.taps() : 0),
    /** Whether that canvas is up, blurred or sharp: nothing is seen through it, so the pane's own under it is not seen. */
    covers: () => on && shutter.isShown(),
    shutterPasses: () => (ball.isShown() ? 1 : shutter.passes()),
    getGpuMetrics: () => (on && ball.isShown() ? ball.getGpuMetrics() : on && fold.isShown() ? fold.getGpuMetrics() : (on && shutter.isShown() ? shutter.getGpuMetrics() : null)),
    exposedMarks: () => on && own && baked > 0 && ownMarks,
    /** The length of that shutter's exposure, in steps of the picture: 1 the even step, up to 2 with its soft end. */
    shutterSteps: () => (on && own && baked > 0 ? ownSteps : on && ball.isShown() ? ball.steps() : 0),
    /**
     * The scrolls onto the pane's own canvas g (its transform set for css pixels), for the pane to blur with the
     * rest of the moving picture. true if they were drawn there: the canvas here is then left empty.
     */
    paintInto: (g) => {
      if (!on) return false;
      const size = paneSize(), byPixel = foldNow(size);
      if (byPixel && fold.draw(byPixel.pic, density(), false)) {
        layGround(g, groundBehind(isDark()), size);
        g.drawImage(fold.canvas(), 0, 0, size.W, size.H);
        noteFold(byPixel);
        clear(size, true);
        lentToPane();
        return true;
      }
      folded = false;
      const pr = prepare(size);
      if (!pr) return false;
      g.save();
      // (the pane's shutter is made for a picture with no see-through parts: an empty scroll's faint tint came out
      // of it a third as strong. So the picture goes in on the ground that shows behind this canvas, and is the
      // same picture to the last pixel as the one that stands here while nothing moves.)
      paintOnGround(g, pr);
      g.restore();
      clear(pr, true);
      lentToPane();
      return true;
    },
    // A key press holds the frame already on screen, and that is drawn once more: its fronts stand in it, where they were smeared by the way that they went (as in Draw: draw-view.js, stand).
    pause: (paused, at) => {
      const shown = on && !still && (Number.isFinite(lastDrawAt) || baked > 0);
      // A paused link without a saved time opens on the full scrolls.
      if (at === undefined && shown) at = last.t;
      holdAt(paused ? at ?? whenFull() : null);
      if (paused && shown && !(baked > 0) && deps.isShown?.() !== false && !deps.isRuled?.()) { drawSeen(); deps.onStood?.(); }
    },
    pausedAt: () => held,
    /**
     * What a closed figure is told of the scrolls, to work them out at each of its own pixels (skin-scrolls.js); null where there are none. px: about how far a scroll reaches there, CSS px.
     *   set, kinds, still, expo, dark, ground   as the painter of the hyperbolic picture is told them (clocks-fold-gl.js);   toPiece: from the model's home frame into the piece, the copies counted on
     *   runs   does their time go on?   isMade: has the painter that is to draw them in the Pattern got its programs, and drawn? The same record comes again for as long as nothing in it is another
     */
    worn(px) {
      const m = deps.getModel(), base = deps.getBase(), dark = isDark(), ground = groundRgb(dark);
      if (!on || !m || !base || base.kind !== m.kind || !ground || isGeoStale(m) || standOn(m, base)) return null;
      const t = still ? whenFull() : time(), runs = !still && held === null, { view } = m.st;
      // (the Scrolls stand at the moment where a stopped link without a time has the Clocks, and are full in every copy there, whatever its offset)
      if (told?.set === set && told.t === t && told.still === still && told.runs === runs && told.dark === dark && told.view === view) return told;
      const F = pieceFrames(deps, m, base, set.on ? set.tc : null), { W, H } = paneSize();
      if (!F) return null;
      const expo = clocksExposure(W, H, px);
      last = { ...last, t, ...ofSet() };
      lastDrawAt = clock();
      return (told = { set, t, view, runs, isMade: set.kind !== 'H' || fold.isShown(), still, dark, ground, expo, kinds: kindsAt(set, still, t, false, expo), toPiece: mul3(F.toPieceM, view) });
    },
    /** Where a copy has its ink (ink-side.js): the one scroll, as far as it reaches. null: not known yet. */
    ink() {
      const m = deps.getModel(), base = deps.getBase();
      if (!on || !m || !base || base.kind !== m.kind || isGeoStale(m) || standOn(m, base)) return null;
      const F = pieceFrames(deps, m, base, set.on ? set.tc : null);
      const here = set, full = whenFull();
      return F && { set, toPiece: mul3(F.toPieceM, m.st.view), discs: [{ c: set.q, r: set.r }], inside: (q) => clockAt(here, tcLocate, q, full).inside };
    },
    /** How far a scroll reaches from its middle, by the measure of the plane; 0: there is none. */
    reach: () => (on && set ? set.r : 0),
    /** The scrolls' own time now, in seconds: the held one where they stand (what the pencil's copies that run backwards come by: fluid-loop.js). */
    time: () => time(),
    seek: (t) => { holdAt(t); if (on && !(baked > 0) && !deps.isRuled?.()) draw(); else if (on && deps.redraw) deps.redraw(); return time(); },
    /** The colour behind the canvas, for whoever compares this canvas with the pane's own picture (the page's probe). */
    ground: () => groundBehind(isDark()),
    /**
     * For the checks: what is drawn, and the scrolls' places. `at`: up to 400 copies as { x, y (css pixels of the
     * canvas), px (the scroll's reach there), vi }.
     */
    state: (most = 400) => {
      const asked = on && folded ? askedWalk(paneSize()) : null, { laid } = layout, { copies, copyView } = walk;
      if (asked) last = { ...last, copies: asked.copies, drawn: asked.laid.drawn, dots: asked.laid.dotted };
      const laidAs = !last.ball && laid ? [laid.slid, laid.flats, [...laid.items, ...laid.faint.flat()]].map((lists) => lists.reduce((a, l) => a + (l ? l.length : 0), 0)) : [0, 0, 0];
      const classes = lastCls ? lastCls.map((k, v) => ({ vi: v, colour: k.colour, phase: k.ph, ...(k.back ? { back: true } : null), ...(k.emptyColour !== k.colour ? { empty: k.emptyColour } : null), ink: k.ink.map((x) => Math.round(255 * x)) })) : [];
      return {
        on, still, held: !still && held !== null, ...last, laidAs, classes, baked: baked > 0, shutter: baked > 0 ? (own ? 'own' : ownSharp ? '' : 'pane') : '', why,
        at: on && set ? copies.slice(0, most).map((c) => {
          const disc = deps.getDisc(), p = fix0(set.kind, apply3(mul3(copyView, c.M), set.q)), s = disc ? disc.toScreen(p) : null;
          return s ? { x: s[0], y: s[1], px: disc.unitAt ? set.r / disc.unitAt(p) : 0, vi: c.vi } : null;
        }).filter(Boolean) : [],
      };
    },
    /** Nearest visible scroll to screen point (lx, ly): { vi, colour, rgb, dist, x, y } or null. */
    nearestAt: (lx, ly) => {
      if (!on || !Number.isFinite(lx) || !Number.isFinite(ly)) return null;
      const size = paneSize(), at = scene(size);
      if (!at || !set) return null;
      const { m, disc, F } = at;
      const onBall = m.kind === 'E' && (asBall(disc.euclidChart) || disc.euclidChart === 'proj') && typeof disc.euclidGeom === 'function';
      if (!onBall && folded) askedWalk(size);
      else if (!onBall && (!walk.copies.length || !walk.copyView)) prepare(size);
      const C = carrier(disc, set.kind);
      if (!C) return null;
      const look = { set, C, disc, T: !onBall && walk.copyView ? walk.copyView : F.toPicM, side: Math.max(size.W, size.H), t: still ? null : time() };
      return onBall ? nearestOnBall(look, disc, F.toPieceM, lx, ly) : nearestScroll(look, walk.copies, lx, ly);
    },
    /** The Clocks as a row of the pane's painters, of this view's members (clocksPainter, at the end of this file). */
    painter({ setOn }) { return clocksPainter(this, { setOn }); },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The Clocks as a row of the pane's painters (the registry the painters' lane P2 makes, src/pane-painters.js;
// docs/reports/refactor/design/spec-painters.md, sections 2 and 3, lane C). page.js wraps the pane's draw, blurInfo and
// renderPath for the Clocks in a block of its own ("const paneDraw = disc.draw"); the row is that block's lines, kept
// here with the Clocks, for the pane to ask as it asks its other painters, so that page.js registers the row and
// replaces nothing (the painters' lane P3). The lines are page.js's at 25ee6ed8 (2135-2159), word for word but for
// what each member is handed: `b` and `p`, the pane's own answers; `setOn` for page.js's clocksSync; `o` and #c2 from
// the frame's record, f.o and f.c2, for the draw's `o` and $('c2'). test/clocks-row.test.js holds them to git's lines
// (test/legacy/clocks-row.mjs).

/**
 * The `clocks` row, made of a Clocks view's members (createClocksView's, or any record of the same members), each
 * looked up when it is asked, as page.js asks them. `setOn`: the page's word on whether the Clocks are up (page-copies.js,
 * clocksSync), said after every draw of the pane.
 *   name, layer       'clocks', 'under': their canvas lies under the pane's
 *   path(p)           the pane's word for its last picture (p) as the Clocks have it: '2d-blur' while their own
 *                     shutter holds the scrolls (renderPath)
 *   caps()            whether the Clocks are on: the pane is lent their painting (lend) only then, before it draws
 *   draw(plan, f, d)  after every draw of the pane, whether caps() said on or not: the sphere's marks laid open over
 *                     the scrolls (#c2, f.c2), the page's word, and the scrolls for that frame (sync); `o` is f.o.
 *                     It answers true: it did its part
 *   drew(b)           what the pane says it drew (b) as the Clocks have it while their own shutter is on (blurInfo)
 *   warm, release     null: the Clocks warm themselves at rest, inside sync (warmAtRest), and hold nothing to let go
 *   lend              into: the scrolls onto the pane's own canvas (paintInto); mesh: the scrolls as a mesh, through
 *                     the pane's shutter (paintMesh)
 */
export function clocksPainter(clocksView, { setOn }) {
  return {
    name: 'clocks',
    path: (p) => (clocksView.shuttered() ? '2d-blur' : p),
    layer: 'under',
    caps: () => clocksView.isOn(),
    draw: (plan, f, d) => {
      const o = f.o;
      // The sphere's canvas above the scrolls contains only the transparent
      // marks and names. Expose them along with the scrolls.
      if (o?.kind === 'S' && o.underPaint && (o.marks || o.names?.some(Boolean))) o.sphereOverlay = f.c2;
      setOn(); clocksView.sync(o);
      return true;
    },
    drew: (b) => {
      const taps = clocksView.shuttered();
      if (!taps) return b;
      const marked = clocksView.exposedMarks();
      // (the moments stand over the exposure's whole length, so over one step there are that many fewer)
      const steps = clocksView.shutterSteps() || 1;
      return { ...b, blurActive: true, blurTaps: taps, effectiveTaps: Math.max(1, Math.floor(taps / steps)), blurPasses: clocksView.shutterPasses(), blurSteps: steps, marksInTex: marked, drewCones: marked };
    },
    warm: null,
    release: null,
    lend: { into: clocksView.paintInto, mesh: clocksView.paintMesh },
  };
}
