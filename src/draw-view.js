// draw-view.js — the Draw print on its canvas: what he drew, in every copy of the surface's piece (draw-model.js has
// what a drawing is, draw-motion.js where its moving things stand).
//
// A canvas of its own under the pattern's marks, as the Clocks have (clocks-view.js), and drawn the Clocks' way: the
// copies of the piece that the picture shows are walked from the copy under the middle (clocks.js, clockCopies), and
// each copy's part of the drawing is carried to the screen point by point through the pane's own chart (the Clocks'
// carrier), so that a stroke far out in the disc is the disc's picture of that stroke, and one on the globe the
// globe's. Thirteen charts, and nothing here knows which one is up.
//
// THE LAW, which is the Clocks' own: a copy of the value v under "Time + Color" shows a thing in the colour the
// assignment carries its colour to, as the home copy had it the part τ(v) of the period earlier. A part of a stroke,
// or a leg of a ball's way, that was folded in from another copy by a symmetry of the value w, counts as that copy's:
// the copy that draws it reads the value v·w⁻¹.
//
// What is drawn, by size: a copy whose reach on the screen is under a pixel and a half is not drawn; a stroke
// thinner than half a pixel is drawn half a pixel wide and fainter (of ink that lets the ground through: as thin
// as it is, draw-outline.js); a long stretch is laid as more than one, so that it bends as the chart bends it; a
// stretch the chart tears (a limb, a seam of Peirce's square) is left out.
//
// A drawing of many strokes in many copies is not laid stroke by stroke: the strokes round one piece are painted
// once, as a tile for each value, and the graphics chip lays the tile into every copy (draw-tile.js has the reasons
// and the geometry, draw-tile-gl.js the chip's part). The few copies a tile cannot serve, because the picture shows
// them larger than the tile is fine, or cuts them at a limb, are painted here as before, and the two are joined
// along those copies' rims.
//
// While the picture moves the pane takes this canvas's picture through its own shutter (disc.js, underPaint), as it
// takes the Clocks'; on a sphere the Clocks' shutter is used (clocks-shutter-gl.js). A thing that moves by itself
// is drawn as the frame saw it: a ball as the stretch it flew in the frame, a fast wheel's spoke as the wedge it
// swept, each as much fainter as it is longer.
//
// The parts: the ink, a run of points carried to the screen and laid as lines and dots (draw-ink.js); what a frame draws with
// it (draw-paint.js); the strokes from tiles (draw-tiles.js); the pole of Riemann's sphere (draw-pole.js); a moving frame by the
// chip (draw-chip.js). Here: which copies there are and how the drawing stands on them, a frame by each of its ways, and
// the loop. They share one record, `state`.

import { apply3, mul3 } from './tc-group.js';
import { tcGroup, tcLocate } from './tc-kernel.js';
import { clocksOn, clockCopies, walkPlaces } from './clocks.js';
import { copiesRound, handRound } from './ring-copies.js';
import { carrier, isOutside, underHand } from './chart-carrier.js';
import { fix0, clock, inThisFrame, printStage, BAKED_MOST, layGround, sized, wipe, whenEmptied, pieceFrames, chartMiddle, deepKey, exposeSphere, stepOnBall } from './print-canvas.js';
import { createClocksShutter } from './clocks-shutter-gl.js';
import { sheetCopies, sheetOf } from './sphere-chart.js';
import { exposureSpan } from './chain-gl-geom.js';
import { fixPoint, dist } from './draw-geom.js';
import { planDrawWalk, planDrawSphereShutter, planDrawPole } from './plan-draw.js';
import { discsOf, reachFrom, startPlace, endFar } from './draw-model.js';
import { poleCell } from './draw-tile.js';
import { createDrawInk } from './draw-ink.js';
import { createDrawPaint, LEAST_PX } from './draw-paint.js';
import { createDrawTiles } from './draw-tiles.js';
import { createDrawPole } from './draw-pole.js';
import { createDrawChip } from './draw-chip.js';
import { primsFor } from './draw-prims-gl.js';
import { drawBeside } from './draw-beside.js';
import { canFold, createFoldStage, drawFold, foldLines } from './clocks-fold-gl.js';
import { lineRoom } from './marks.js';
import { nowMs, density } from './browser.js';

const DRAW_MOST = 1400;          // copies drawn at most
const WALK_PAD = 90;
/**
 * From so many dots and lines of the things that move by themselves on, a picture that stands is laid by the chip, and down to so many. (Below it the canvas has them in a quarter of a picture's time, on an M4, and a phone in most of one.
 * It is asked for no less: the chip needs a WebGL context for it, and of those Chrome on Android keeps eight)
 */
const CHIP_FROM = 6000, CHIP_UNTIL = 4000;
/**
 * Past so many stretches of what moves (draw-paint.js, copiesFor) the canvas is not to paint them while the chip's programs are being made, but only those of the copies in the middle that come to so many. The browser hands a canvas's paths
 * to the card, and that makes the programs too: under more than it can lay in time it came to neither, and a page that opened on three pulses and three wheels, by a link or from the store, never stood, or was ended by the browser.
 */
const FLOOD = 100000, CANVAS_MOST = 40000;

export function createDrawView(deps) {
  const canvas = deps.canvas;
  const none = {
    setOn() {}, sync() {}, seek() {}, pause() {}, pausedAt: () => null, paintInto: () => false, paintMesh: () => false, setMesh: () => 'off', beside: () => null, isOn: () => false, shuttered: () => 0, shutterPasses: () => 0,
    shutterSteps: () => 0, exposedMarks: () => false, ground: () => '', state: () => ({ on: false }), frame: () => null, setLive() {}, touch() {}, time: () => 0,
    setTiles: () => 'off', foldsMirrors: () => false,
  };
  if (!canvas || typeof canvas.getContext !== 'function') return none;
  const ctx = canvas.getContext('2d'), { paneSize, isDark, groundBehind, groundRgb, forgetGround, reqTick, cancelTick } = printStage(deps, canvas);
  let on = false, raf = 0, t0 = 0, held = null;
  /** What the parts of the view share. */
  const state = Object.seal({
    set: null,                             // the piece's copies and their values (clocks.js, clocksOn)
    // what is under the hand, drawn over the rest: { parts, style } a stroke being drawn; { items } things being stood
    // or moved, folded; { ways } cannons whose way is shown; { hide } ids of the drawing's things not to draw meanwhile
    live: null,
    reach: 0,                              // how far the drawing reaches from the place a copy is known by, a length of the surface
    flight: 0,                             // and how far from there the balls of its cannons fly, where that is farther
    half: 0, past: 0,                      // half of its widest line, the same; and in px where a round picture ends: so far the ink of a line there stands over the edge
    sink: null,                            // the chip's frame while the painter lays into it (draw-prims-gl.js); null while it paints a canvas
    tilesWant: 'auto', meshWant: true,     // which way the strokes are laid: 'auto', or 'on' and 'off' for a check; whether a moving frame is asked of the chip
    last: { copies: 0, drawn: 0, prims: 0, balls: 0, ms: 0 },   // the record of the last frame
    lastTiles: null, lastMesh: { on: false, why: '' },          // and how it went with the tiles and with the chip
    tileMakes: 0,                          // how often the shutter's tiles were made (for the checks)
  });
  const painter = createDrawPaint(state, createDrawInk(), deps), { paint, moves } = painter;
  const redrawn = () => { if (on && deps.redraw) deps.redraw(); };
  const tiles = createDrawTiles(state, paint, canvas, redrawn), { paintFrame } = tiles;
  const pole = createDrawPole(state, painter, tiles, canvas), meshFrame = createDrawChip(state, paint, tiles, pole, groundRgb, redrawn);
  let setFor = null, setTc = null, copies = [], copiesKey = '', reachKey = '', poleCut = LEAST_PX;
  const neighbourhood = {};
  let baked = 0, bakedNow = false, own = false, ownTaps = 0, ownSteps = 1, ownMarks = false, why = '';
  let shutTravelPx = 0, shutAt = -Infinity;
  let stillCv = null, stillKey = '', shownKey = '';
  const emptied = () => { stillKey = ''; shownKey = ''; redrawn(); };
  whenEmptied(canvas, emptied);
  const shutter = createClocksShutter(canvas, redrawn);
  let isMany = false, touches = 0;                           // (the picture that stands is the chip's to lay; and how often something changed that no key of it knows of)
  // (a hyperbolic surface's mirrors lie over the drawing as lines worked out at every pixel, on a canvas of their own at rest: the pane has
  // no end of them to walk then. clocks-fold-gl.js. `mirrorsHere`: the pane has left them to this view)
  const lines = createFoldStage(canvas, redrawn, true);
  let mirrorsHere = false, linesKey = '';
  let srcCv = null, syncedAt = -Infinity, prevT = null;
  // (for the checks: the moving frames the chip laid and the ones the canvas did)
  let chipFrames = 0, canvasFrames = 0;
  const time = () => (held !== null ? held : (clock() - t0) / 1000);
  function holdAt(t) {
    if (t != null) held = Number(t) || 0;
    else if (held !== null) { t0 = clock() - held * 1000; held = null; goOn(); }
  }

  /** The piece, the assignment and the frames as they are now (no walk): null where the print has nothing to stand on. */
  function ground() {
    const m = deps.getModel(), disc = deps.getDisc();
    if (!m || !disc || m.kind === 'B') return null;
    const base = deps.getBase();
    if (!base || base.kind !== m.kind) return null;
    const grp = tcGroup(base);
    if (!grp) return null;
    const plan = deps.getPlan(m, base), tc = plan && plan.tc ? plan.tc : null;
    if (!state.set || setFor !== base || setTc !== tc) {
      state.set = clocksOn(base, grp, tc); setFor = base; setTc = tc; copiesKey = ''; reachKey = '';
      stillKey = ''; shownKey = ''; touches++; tiles.newPiece(); pole.forget();
      if (state.set && deps.onSet) deps.onSet();
    }
    if (!state.set) return null;
    const F = pieceFrames(deps, m, base, tc);
    if (!F) return null;
    return { m, disc, base, tc, F };
  }

  /**
   * Where a first drawing stands on this piece in this picture (draw-model.js, startPlace): the middle of the
   * picture is asked of the pane's own chart, and the scale there is read from two points of it 8 px apart, so
   * that nothing here knows which chart is up.
   */
  function startHere(gr) {
    const { set } = state, kind = set.kind, disc = gr.disc, { W, H } = paneSize();
    const b = gr.base, edge = kind === 'E' && b.frieze && b.stripHalf > 0 ? (x) => b.stripHalf - Math.abs(x[1]) : null;
    if (!(W > 2) || !(H > 2) || typeof disc.toPoint !== 'function') return startPlace(set, null, 0, 0, edge);
    const [midX, midY] = typeof disc.middle === 'function' ? disc.middle() : [W / 2, H / 2];
    const mid = disc.toPoint(midX, midY), near = disc.toPoint(midX + 8, midY);
    if (!mid || !mid.p) return startPlace(set, null, 0, 0, edge);
    const ref = fixPoint(kind, apply3(gr.F.toPieceM, mid.p)), home = fixPoint(kind, apply3(tcLocate(set.tc, ref).f, ref));
    const span = near && near.p ? dist(kind, ref, fixPoint(kind, apply3(gr.F.toPieceM, near.p))) : 0;
    return startPlace(set, home, span > 1e-12 ? 8 / span : 0, Math.min(W, H), edge);
  }

  /** What the hand and the drawing's keeper are told of the piece: { kind, set, locate, sig, base, tc, loop, start }. */
  function lite(gr) {
    const { set } = state;
    return {
      kind: set.kind, set, locate, sig: drawnOn(gr.base), base: gr.base, tc: set.on ? set.tc : null, loop: !!(gr.tc && gr.tc.m > 1),
      start: () => startHere(gr),
    };
  }
  const locate = (x) => tcLocate(state.set.tc, x);
  /** By which name the drawing of a piece's surface is kept: its own, and on 2222 with the two points that it is told from, whose plane has coordinates of its own (flat.js). */
  const drawnOn = ({ tcSig = '', gaussPair = '' }) => (gaussPair ? `${tcSig}:${gaussPair}` : tcSig);

  /** How far the drawing reaches from the place a copy is known by, into state.reach: a copy is as large as that, on the screen. */
  function measure(items, rev) {
    const { set, live } = state, { kind } = set, pickedId = deps.getPicked ? deps.getPicked() : null;
    const rk = rev + '|' + (live ? live.rev || 0 : 0) + '|' + (pickedId || '');
    if (rk === reachKey && state.reach !== 0) return;
    reachKey = rk; state.half = painter.halfOf(items);
    let far = Math.max(reachFrom(items, kind, set.q), set.room || 0, 1e-6);
    // (the chosen thing's end is drawn too, and a cannon's stands farther out than the cannon is large)
    const chosen = pickedId ? (live && live.items ? live.items.find((it) => it.id === pickedId) : null) || items.find((it) => it.id === pickedId) : null;
    if (chosen && chosen.type !== 'stroke' && chosen.q) far = Math.max(far, dist(kind, set.q, chosen.q) + endFar(chosen));
    if (live && live.parts) for (const p of live.parts) for (let i = 0; i + 2 < p.pts.length; i += 3) far = Math.max(far, dist(kind, set.q, [p.pts[i], p.pts[i + 1], p.pts[i + 2]]) + (live.style ? live.style.w : 0));
    if (live && live.items) far = Math.max(far, reachFrom(live.items, kind, set.q));
    // (a copy's size is asked for as the walk goes, and the walk is kept: it is made anew when the reach grows,
    // or falls to under three quarters of what the walk was made for)
    const kept = (was, now) => (now > was || now < 0.75 * was ? now : was);
    const wide = kept(state.reach, far), flight = kept(state.flight, Math.max(wide, painter.flightOf(live && live.items ? [...items, ...live.items] : items, set.q)));
    if (wide !== state.reach || flight !== state.flight) { state.reach = wide; state.flight = flight; copiesKey = ''; }
  }
  /** The copies of this picture, into `copies`: walked anew where it has moved, or the drawing reaches farther than the last walk went. */
  function walk({ disc, F }, C, W, H) {
    const { set, reach, flight } = state, { kind } = set;
    // (what moves this chart's picture without moving the view, by the plan: src/plan-draw.js)
    const turnsOn = planDrawWalk({ kind, chart: disc.chart, euclidChart: disc.euclidChart }), projection = turnsOn ? disc[turnsOn] : '';
    const peirce = C.peirce;
    const deepNow = kind === 'H' && typeof disc.deep === 'function' ? disc.deep() : null;
    const key = [W, H, ...chartMiddle(disc).map((x) => x.toFixed(2)), deepKey(deepNow) || (disc.zoom || 1), disc.chart || '', disc.sphereChart || '', disc.euclidChart || '', projection, C.number, F.toPicM.map((x) => x.toFixed(5)).join(','), peirce ? peirce.ox.toFixed(4) + ',' + peirce.oy.toFixed(4) : ''].join('|');
    if (key === copiesKey) return;
    copiesKey = key;
    const T = F.toPicM, w3 = [0, 0, 0, 0], taken = new Set(), limb = C.limb;
    // (the size a copy has on the screen, hyperbolic: what lies `reach` from its place is at most sinh(reach) of
    // the chart's own scale there away)
    const span = kind === 'H' ? Math.sinh(Math.min(reach, 6)) : reach;
    const wanted = (M, centre) => {
      if (kind === 'S') return 1;
      const st = C.put(T, centre, w3);
      if (!st) return 0;
      const sx = w3[0], sy = w3[1], px = span * w3[2];
      if (!(px >= LEAST_PX)) return 0;
      if (st === 2 && limb && !(w3[3] > -(1.2 * px) / limb.R - 0.02)) return 0;
      // (a radial view that ends at its rim shows nothing of what lies past it whole; and where it tells the lesser of its two scales, the next copy may stand the longer way off)
      if (C.both && Math.hypot(sx - C.rim.cx, sy - C.rim.cy) - C.reach(T, centre, 1.05 * flight) > C.rim.Rpx) return 0;
      const pad = px + WALK_PAD + Math.min(1.5 * Math.max(W, H), 2 * (C.both ? C.reach(T, centre, set.span || 0) : (set.span || 0) * w3[2]));
      if (!(sx > -pad && sx < W + pad && sy > -pad && sy < H + pad)) return 0;
      const spot = Math.round(sx * 2) * 65536 + Math.round(sy * 2);
      if (taken.has(spot)) return 0;
      taken.add(spot);
      return px;
    };
    // (from the copy in the middle of the picture; on Riemann's sphere from more places, as the Clocks' walk is:
    // the plane's far point may stand in the middle, where every copy is too small to draw, and a walk begun
    // there alone ends where it began. clocks.js, walkPlaces)
    const seeds = [];
    if (kind !== 'S' && !C.tube) for (const [x, y] of walkPlaces(W, H, limb)) {
      const mid = disc.toPoint(x, y);
      if (!mid || !mid.p) continue;
      const ref = fixPoint(kind, apply3(F.toPieceM, mid.p)), loc = tcLocate(set.tc, ref);
      seeds.push({ M: loc.g, vi: loc.vi });
    }
    const list = C.tube ? copiesRound(set, T, C.tube, wanted, neighbourhood) : clockCopies(set, wanted, seeds, DRAW_MOST, kind === 'H' ? neighbourhood : null);
    poleCut = list.cut ? Math.max(LEAST_PX, list.least) : LEAST_PX;
    copies = new Array(list.length);
    const once = !peirce && typeof C.reach === 'function';
    for (let i = 0; i < list.length; i++) {
      const c = list[i], PM = mul3(T, c.M);
      let px = 1e9, off = false, k = 0;
      if (kind !== 'S') {
        const st = C.put(T, c.p, w3);
        px = span * w3[2]; k = w3[2];
        // (a copy the walk went through to reach the picture, all of whose ink lies outside it: the chart's own
        // measure of how far a reach goes on the screen, and a little, says so; it is walked and not drawn. By how far
        // its balls fly: until Sun 27 Dec 2026 one went out, or came, inside the picture while its cannon stood outside)
        off = st === 1 && once && isOutside(C, T, c.p, w3, 1.05 * flight, W, H);
      }
      copies[i] = { PM, vi: c.vi, px, off, k };
    }
  }
  /** Riemann's sphere with its pole in the picture: { cell, eg, span, pxLo, pxHi }, what draw-pole.js lays it by, or null. */
  function poleSeen({ base, disc }, items) {
    const { set, live, reach } = state;
    const fills = !base.rosette && !base.frieze && !!(set.tc && set.tc.lat && !set.tc.lat.frieze);
    if (!(planDrawPole({ kind: set.kind, euclidChart: disc.euclidChart, fills }) && (items.length > 0 || !!live))) return null;
    const eg = disc.euclidGeom(), pCell = set._poleCell || (set._poleCell = poleCell(set));
    if (!pCell) return null;
    const pxLo = poleCut, pxHi = Math.max(6, 1.5 * pxLo), R = eg.riemannView;
    const minQz = -R[8] >= 0 ? -1 : -Math.sqrt(Math.max(0, 1 - R[8] * R[8]));
    const minPx = reach * (eg.Rpx / Math.max(1e-6, eg.stereoR)) * (1 + minQz) * (minQz === -1 ? 1 : 0.82);
    return minPx < pxHi + 0.5 ? { cell: pCell, eg, span: reach, pxLo, pxHi } : null;
  }
  /**
   * Everything a frame is drawn from: { W, H, dark, kind, C (the carrier), T (the piece's frame to the picture),
   * copies: [{ PM, vi, px (how far the drawing reaches from the copy's place, on the screen), off (walked and not
   * drawn), k (pixels to a length of the surface at the copy's place; 0 on a sphere, where it is not asked) }], tc, N,
   * mul, inv, loop, peirce, tiles }, or null.
   */
  function prepare(size = paneSize()) {
    const t1 = nowMs(), { W, H } = size;
    state.last = { copies: 0, drawn: 0, prims: 0, balls: 0, ms: 0, problem: '' };
    if (!on || !(W > 2) || !(H > 2)) return null;
    const gr = ground();
    if (!gr) { state.last.problem = 'no piece'; return null; }
    const { disc, tc, F } = gr, { set } = state, kind = set.kind, dark = isDark();
    const C = carrier(disc, kind);
    if (!C) { state.last.problem = 'no chart'; return null; }
    const got = deps.getItems ? deps.getItems(lite(gr)) : null, items = got ? got.items : [], rev = got ? got.rev : -1;
    measure(items, rev);
    walk(gr, C, W, H);
    state.past = C.limb && !C.inverted ? 1 + state.half * C.limb.k : 0;
    const { peirce } = C, N = set.N || 1, loop = !!(tc && tc.m > 1);
    const seen = poleSeen(gr, items), square = peirce ? sheetCopies(peirce, sheetOf(peirce.chartId).span) : null;
    state.last.copies = copies.length; state.last.ms = nowMs() - t1;
    // (`arcs`: every chart of the hyperbolic plane here shows a stretch as an arc of half a circle at most, the disc
    // and the half-plane, or straight, Klein's: what refine() goes by for a stretch that is off the picture or flat)
    return { W, H, dark, kind, C, T: F.toPicM, copies, tc: set.on ? set.tc : null, N, mul: set.mul, inv: set.tc.inv, loop, peirce, tiles: square, items, rev, toPieceM: F.toPieceM, arcs: kind === 'H', pole: seen };
  }

  // (the chip's part made ready while the picture stands, as the Clocks' is, clocks-view.js, warmAtRest: its
  // programs, and the tiles' pictures in the shutter's context, are made 300 ms after the drawing last changed and
  // not in the first frame of a motion, which would be late for it)
  // (`wantKey`: what the picture at rest asks for now; `warmed`: what was last made ready. For a hand on the Pattern alone, and so only while that is in sight, as there: isForHand)
  let warmTimer = 0, warmKey = '', warmed = '', wantKey = '', restKind = '', unmade = false;
  const cancelWarm = () => { if (warmTimer) { clearTimeout(warmTimer); warmTimer = 0; warmKey = ''; } }, isForHand = () => deps.isPaneSeen?.() !== false;
  /** The frame as it stands, onto a picture nobody sees. */
  function rehearse(gl, dst, w, h) {
    // (the record of the frame on the screen is taken before a frame is prepared, which begins a new record: this
    // lays nothing anybody sees. Until Mon 14 Dec 2026 it was taken after, so 300 ms into every rest the page said of
    // the picture on the screen that nothing was drawn and that it had no time.)
    const { last, lastMesh, lastTiles } = state;
    try {
      const pr = prepare(), laid = !!pr && meshFrame(gl, dst, w, h, false, pr, time(), 0);
      if (laid) drawFold(gl, dst, w, h, linesOf(pr));
      return laid;
    } finally { unmade = !!state.lastMesh?.making; state.last = last; state.lastMesh = lastMesh; state.lastTiles = lastTiles; }
  }
  function warmAtRest() {
    if (!on || !state.meshWant || !restKind || state.live || baked > 0 || typeof document === 'undefined' || !isForHand()) return;
    const disc = deps.getDisc(), sphere = restKind === 'S', chain = !sphere && disc && disc.getChainGL ? disc.getChainGL() : null;
    const source = sphere ? canvas : disc && disc.canvas;
    if (!source || (!sphere && !(chain && chain.isReady()))) return;
    // (what lays the strokes is still being made: the page is told when it is there, and comes here again)
    if (!(sphere ? shutter.prepare(primsFor, disc.sphereChart) : primsFor(chain.peekGL?.(), redrawn))) return;
    const key = [restKind, source.width, source.height, state.set ? state.set.kind : '', tiles.isOn() ? tiles.atlas.key : '', sphere ? shutter.makings() : 0].join('|');
    wantKey = key;
    if (key === warmed || (warmTimer && key === warmKey)) return;
    cancelWarm();
    warmKey = key;
    warmTimer = setTimeout(() => {
      warmTimer = 0; warmKey = '';
      const moving = disc.moving && disc.moving(), holding = disc.holding && disc.holding();
      if (!on || baked > 0 || state.live || moving || holding || (restKind === 'S') !== sphere || !isForHand()) return;
      try {
        if (sphere) shutter.rehearse(source.width, source.height, rehearse, planDrawSphereShutter(disc.sphereChart).globe);
        else { chain.prepareMeshTarget(source.width, source.height, null); chain.prepareMeshTarget(source.width, source.height, rehearse); }
        if (!unmade) warmed = key;                         // (else its tiles wait for programs of their own: the page is told of them, and comes here again)
      } catch { /* (the first moving frame makes them then) */ }
    }, 300);
  }

  /** The mirrors' lines of this picture, for that painter; null where they are the pane's. */
  const linesOf = (pr) => (mirrorsHere && pr.kind === 'H' ? foldLines({ set: state.set, G: deps.getDisc().hypGeom(), T: pr.toPieceM, W: pr.W, H: pr.H, dark: pr.dark, lineRoom: lineRoom(deps.getModel()) }) : null);
  /** … on their canvas over the drawing that stands. */
  function layLines(pr) {
    const over = pr && linesOf(pr), key = over ? [copiesKey, pr.dark ? 1 : 0, density()].join('|') : '';
    if (!over) lines.hide();
    else if (key !== linesKey || !lines.isShown()) lines.draw(over, density());
    linesKey = key;
  }
  function clear({ W, H }, forShutter = false) {
    const dpr = density();
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); shownKey = ''; }
    if (forShutter && baked > 0) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    shownKey = '';
  }
  /** A radial view may end at its rim where the plane goes on: what is painted on g from here on is cut there (by the chip: draw-chip.js, pastRim). */
  const cutAtRim = (g, { C }) => { if (C.both && !C.rim.way) { g.beginPath(); g.arc(C.rim.cx, C.rim.cy, C.rim.Rpx, 0, 2 * Math.PI); g.clip(); } };
  /** How long the frame before this one lasted (seconds), for what moves by itself: a sixtieth where it is not known. */
  function frameSpan(t) {
    const d = prevT === null ? 1 / 60 : t - prevT;
    prevT = t;
    return held !== null ? 0 : d > 0 && d < 0.1 ? d : 1 / 60;
  }
  /** The strokes on a canvas of their own, made again only when they, the copies or the inks have changed. */
  function layStill(pr, key) {
    if (typeof document === 'undefined') return false;
    if (!stillCv) stillCv = whenEmptied(document.createElement('canvas'), emptied);
    if (stillCv.width !== canvas.width || stillCv.height !== canvas.height) { stillCv.width = canvas.width; stillCv.height = canvas.height; stillKey = ''; }
    if (stillKey !== key) {
      const g = stillCv.getContext('2d'), dpr = canvas.width / Math.max(1, pr.W);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, stillCv.width, stillCv.height);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintFrame(g, pr, 0, 0, 'still');
      stillKey = key;
    }
    return true;
  }
  /**
   * The picture that stands, laid by the chip as one that moves is, and sharp, on the shutter's canvas: where so much moves by itself, by the record `was` of the last picture, that the canvas would be late with it. Painted copy by copy his
   * drawing on ∗642 of Sat 19 Dec 2026 took 38 to 49 ms of script a picture. `key`: what its lines are. false: the canvas is to paint it; null: so it is, until what lays it here is made.
   */
  function layAtRest(pr, key, t, dt, was) {
    // (the first picture is not to be the one that says how much there is, nor one that had not all of it)
    if (!was.drawn) isMany ||= floods(pr); else if (!was.part) isMany = was.balls + was.prims > (isMany ? CHIP_UNTIL : CHIP_FROM);
    // (a ball's shutter is rehearsed while its canvas is out of sight: warmAtRest)
    if (!isMany || !state.meshWant || (pr.kind === 'S' && !warmed)) return false;
    if (!shutter.prepare(primsFor)) return shutter.isRefused() ? false : null;
    const { ms } = state.last, paintMesh = (gl, dst, w, h, flip) => meshFrame(gl, dst, w, h, flip, pr, t, dt, `${key}|${touches}`);
    if (!shutter.present({ W: pr.W, H: pr.H, src: canvas, paintMesh })) return state.lastMesh.making ? null : false;
    state.last.ms = ms + state.lastMesh.ms;
    return true;
  }
  const floods = (pr) => painter.copiesFor(pr, FLOOD) < pr.copies.length;
  /** The frame with no more copies than the canvas can lay what moves in, while the chip's part of it is coming (FLOOD). */
  const forCanvas = (pr, isComing) => (isComing && floods(pr) ? { ...pr, copies: pr.copies.slice(0, painter.copiesFor(pr, CANVAS_MOST)) } : pr);
  /**
   * One frame of the pattern that stands: on the canvas here, or by the chip where much of it moves by itself. A drawing in which nothing moves is drawn once and left; where things move, the
   * strokes are kept on a canvas of their own and only what moves is drawn again each frame. True where the picture
   * it made has things that move by themselves: a frame of the print's own motion, which the loop below tells the
   * page's meters of.
   */
  function draw() {
    const size = paneSize(), wasBaked = baked > 0;
    baked = 0; own = false;
    const shown = state.last;
    const pr = prepare(size);
    layLines(pr);
    if (!pr) { shutter.hide(); clear(size); return false; }
    const t = time(), dt = frameSpan(t), going = goes = moves(pr);
    const key = [copiesKey, pr.rev, pr.dark ? 1 : 0, tiles.hideKey(), state.tilesWant, tiles.gl.counts().made].join('|');
    const fits = canvas.width > 0 && Math.abs(canvas.width / Math.max(1, size.W) - density()) < 0.01;
    // (the picture on the screen is this one already: its record stays, with one more frame that was not drawn)
    if (!going && !wasBaked && fits && key === shownKey) { shutter.hide(); state.last = { ...shown, copies: state.last.copies, skipped: (shown.skipped || 0) + 1 }; warmAtRest(); return false; }
    // (under the shutter's canvas this one is empty already)
    if (!shutter.isShown() || !fits) clear(size);
    const laid = going && layAtRest(pr, key, t, dt, shown), few = forCanvas(pr, laid === null);
    if (laid) { warmAtRest(); return true; }
    shutter.hide();
    ctx.save(); cutAtRim(ctx, pr);
    if (going && layStill(pr, key)) {
      pole.paintInto(ctx, pr, t, dt);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(stillCv, 0, 0); ctx.restore();
      paint(ctx, few, t, dt, 'moving');
      state.last.part = few !== pr;
    } else {
      pole.paintInto(ctx, pr, t, dt);
      paintFrame(ctx, pr, t, dt, 'all');
    }
    ctx.restore();
    shownKey = key;
    warmAtRest();
    return going;
  }

  /**
   * One frame through the Clocks' shutter for a turning sphere (clocks-view.js, sphereShutter: the same reading of the
   * motion, and the same exposure, which fades at both ends from a step an eye cannot follow: exposure.js). `overlay`:
   * the pane's canvas of marks and names, exposed with the drawing where the pane hands it over.
   */
  function sphereShutter(motion, overlay) {
    // (the step before this one, if the shutter drew it and the frame is the next: after a rest an exposure has no soft end)
    const at = nowMs(), stepBefore = at - shutAt <= 60 ? shutTravelPx : 0;
    shutTravelPx = 0; shutAt = at;
    why = !motion ? 'no motion' : motion.kind !== 'S' ? 'not a sphere\'s motion' : !(motion.open > 0) ? 'shutter shut' : '';
    if (why) return false;
    const disc = deps.getDisc(), G = disc && disc.sphereGeom ? disc.sphereGeom() : null;
    if (!G) { why = 'no chart'; return false; }
    // (until it is made the sphere that turns is drawn as it stands: a tenth of a second of the same picture, sharp)
    if (!shutter.prepare(state.meshWant ? primsFor : null, disc.sphereChart)) { why = 'being made'; return false; }
    const size = paneSize(), step = stepOnBall(disc.sphereChart, G, motion, exposureSpan(motion), size.W, size.H), { travel } = step;
    if (step.why) { why = step.why; return false; }
    if (step.sheet && !shutter.turnsOnSheet()) { why = 'being made'; return false; }
    if (!(travel >= 1.5)) { why = 'under a pixel and a half of travel'; return false; }
    shutTravelPx = travel;
    clear(size, true);
    const pr = prepare(size);
    if (!pr || typeof document === 'undefined') return false;
    const t = time(), dt = frameSpan(t);
    const opts = exposeSphere({ W: size.W, H: size.H, geom: null, taps: 0, soft: 0, past: state.past, ...step }, G, motion, travel, stepBefore);
    // (laid by the chip straight into the shutter's own source where it can be, the pane's marks over it there:
    // draw-chip.js. Else painted on a canvas first and handed over, as before.)
    let done = shutter.blur({ ...opts, src: canvas, paintMesh: (gl, dst, w, h, flip) => meshFrame(gl, dst, w, h, flip, pr, t, dt), overlay, dark: pr.dark });
    if (done) chipFrames++;
    else {
      srcCv = sized(srcCv, canvas.width, canvas.height);
      const g = srcCv.getContext('2d'), dpr = canvas.width / Math.max(1, pr.W);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!layGround(g, groundBehind(pr.dark), pr)) g.clearRect(0, 0, pr.W, pr.H);
      paintFrame(g, pr, t, dt);
      if (overlay) g.drawImage(overlay, 0, 0, pr.W, pr.H);
      done = shutter.blur({ ...opts, src: srcCv });
      if (done) canvasFrames++;
    }
    if (!done) { why = 'the shutter\'s canvas would not draw'; return false; }
    baked = nowMs(); own = true; ownMarks = !!overlay; why = ''; ownTaps = shutter.moments(); ownSteps = 1 + opts.soft; shownKey = '';
    goOn();
    return true;
  }

  // The loop asks for its frames as the page's own loop does (print-canvas.js, reqTick), and says of each picture it
  // makes of things that move by themselves that it is one, and when they stop: the page counts those frames, their rate
  // and their late ones, as it counts the pane's (onFrame, onIdle). The Clocks' loop does the same since Mon 14 Dec
  // 2026; before that neither print's own motion was in any count.
  // (goes: does anything move in the drawing, as it was last drawn?)
  let ownMotion = false, goes = false;
  const endOwnMotion = () => { if (ownMotion) { ownMotion = false; if (typeof deps.onIdle === 'function') deps.onIdle(); } };
  const drawSeen = () => (deps.asSeen ? deps.asSeen(draw) : draw());            // (as the page's own loop draws the pattern: page-loop.js, asSeen)
  const tick = (t) => {
    raf = 0;
    if (!on) { endOwnMotion(); return; }
    if (inThisFrame(syncedAt)) { syncedAt = -Infinity; ownMotion &&= !!deps.onPaneFrame?.(t); }      // (the pane drew this frame: clocks-view.js)
    else if (baked > 0) {
      if (nowMs() - baked > BAKED_MOST) { if (deps.redraw) deps.redraw(); if (nowMs() - baked > 4 * BAKED_MOST) drawSeen(); }
    } else if (held === null && deps.isShown?.() !== false && !deps.paneAnimating?.()) {
      // (the things move by themselves while the pattern stands: in the frames that are pictures by the page's own
      // pacer, as the Clocks do, and by no count of its own)
      if (!deps.pictureDue || deps.pictureDue(t)) {
        if (drawSeen()) { ownMotion = true; if (typeof deps.onFrame === 'function') deps.onFrame(t); }
        else endOwnMotion();
      }
    } else endOwnMotion();
    // (a drawing in which nothing moves does not go on: the shape that wears one was painted sixty times a second for as long as it stood there)
    if (goes && held === null && deps.isShown?.() !== false) deps.onGoingOn?.();
    goOn();
    if (!raf) endOwnMotion();
  };
  /**
   * What moves by itself has been stopped: the picture that stays is the one of that moment, and not the last moving one, in which a ball is the stretch that it flew (his things stayed pale and drawn out until something asked for another picture, up to
   * Wed 30 Dec 2026). Drawn here and now, for a page that falls asleep has no frame any more. One that the pattern's own shutter has is followed by its sharp one as it is.
   */
  const stand = () => { if (!on || baked > 0 || deps.isShown?.() === false) return; shownKey = ''; drawSeen(); deps.onStood?.(); };
  // (the loop goes on while the print's time runs, and while a picture of it that went through a shutter waits for the sharp one: clocks-view.js)
  const goOn = () => { if (on && !raf && (held === null || baked > 0)) raf = reqTick(tick); };
  function setOn(want) {
    want = !!want;
    if (want === on) return;
    if (raf) { cancelTick(raf); raf = 0; }
    endOwnMotion();
    on = want;
    canvas.hidden = !on;
    baked = 0; bakedNow = false; own = false; shownKey = ''; stillKey = '';
    shutter.hide(); lines.hide();
    if (on) {
      copiesKey = ''; prevT = null;
      if (!t0) t0 = clock();
      raf = reqTick(tick);
    } else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); stillCv = null; cancelWarm(); restKind = ''; }
  }

  return {
    setOn, isOn: () => on, time,
    /** Whether the mirrors' lines of the surface that is up can be this view's to draw, and whether they are in the picture the pane is about to draw (as the Clocks': clocks-view.js). */
    foldsMirrors: () => on && lines.takes(deps) && !!ground() && canFold(state.set, deps.getDisc().hypGeom()),
    beforePane: (o) => { mirrorsHere = !!o?.scene?.mirrorsUnder && !o.omitGen?.omit?.every; },
    /** The pane has drawn: this print for that same frame. */
    sync: (o) => {
      if (!on) return;
      syncedAt = clock();
      cancelWarm();
      // (what the pane last drew at rest: which shutter a motion from here would go through)
      restKind = o && o.rest && !o.motion ? o.kind || '' : '';
      if (baked > 0 && bakedNow) { bakedNow = false; return; }
      if (o && o.kind === 'S' && sphereShutter(o.shown ?? o.motion, o.sphereOverlay)) {
        // (the marks went through the shutter with the drawing: the sharp ones are taken off the pane's canvas)
        if (o.sphereOverlay) wipe(o.sphereOverlay);
        return;
      }
      draw();
    },
    shuttered: () => (on && own && baked > 0 ? ownTaps : 0),
    covers: () => on && shutter.isShown(),                                      // (as the Clocks': clocks-view.js)
    shutterPasses: shutter.passes,
    exposedMarks: () => on && own && baked > 0 && ownMarks,
    /** On Riemann's sphere and the projective disc a drawing goes through the pane's shutter too, where the Clocks have one of their own (clocks-ball-gl.js); and how far its ink stands over the edge there, px. */
    lentOnBall: true,
    overEdge: () => state.past,
    /** The length of that shutter's exposure, in steps of the picture: 1 the even step, up to 2 with its soft end. */
    shutterSteps: () => (on && own && baked > 0 ? ownSteps : 0),
    /** The print onto the pane's own canvas g, for the pane to take through its shutter with the rest of the moving picture. */
    paintInto: (g) => {
      if (!on) return false;
      const pr = prepare();
      if (!pr) return false;
      g.save();
      layGround(g, groundBehind(pr.dark), pr);
      cutAtRim(g, pr);
      const t = time(), dt = frameSpan(t), over = linesOf(pr);
      pole.paintInto(g, pr, t, dt);
      paintFrame(g, pr, t, dt, 'still');
      paint(g, forCanvas(pr, state.lastMesh.making), t, dt, 'moving');
      if (over && lines.draw(over, density(), false)) g.drawImage(lines.canvas(), 0, 0, pr.W, pr.H);
      g.restore();
      clear(pr, true);
      shutter.hide(); lines.hide();
      baked = nowMs(); bakedNow = true; own = false; canvasFrames++;
      goOn();
      return true;
    },
    /**
     * The print straight into the pane's shutter source, a framebuffer of the pane's own context (disc.js,
     * underMesh; draw-chip.js). false: nothing was drawn, and the pane takes paintInto.
     */
    paintMesh: (gl, dst, w, h, flip = false) => {
      if (!on) return false;
      const pr = prepare();
      if (!pr) return false;
      // (where the chip is not asked, the canvas takes this same frame and reads the frame's span itself)
      const t = time(), before = prevT;
      if (!meshFrame(gl, dst, w, h, flip, pr, t, frameSpan(t))) { prevT = before; return false; }
      drawFold(gl, dst, w, h, linesOf(pr));
      clear(pr, true);
      shutter.hide(); lines.hide();
      baked = nowMs(); bakedNow = true; own = false; chipFrames++;
      goOn();
      return true;
    },
    /** Whether a moving frame is laid by the chip where it can be: 'auto', or 'off' for a check. */
    setMesh: (want) => { state.meshWant = want !== 'off'; return state.meshWant ? 'auto' : 'off'; },
    beside: (o = {}) => (on && typeof document !== 'undefined' ? drawBeside(state, { prepare, time, canvas, groundBehind, cutAtRim, pole, tiles, meshFrame }, o) : { ok: false, why: 'not on' }),
    pause: (paused, at) => { if (at === undefined && on) at = Number.isFinite(state.last.t) ? state.last.t : time(); holdAt(paused ? at ?? 0 : null); if (paused) stand(); },
    pausedAt: () => held,
    seek: (t) => { holdAt(t); shownKey = ''; if (on && !(baked > 0)) draw(); else if (on && deps.redraw) deps.redraw(); return time(); },
    ground: () => groundBehind(isDark()),
    /** Where a copy has its ink (ink-side.js): the things of the drawing. null: not known yet. */
    ink() {
      const gr = on ? ground() : null, items = gr && deps.getItems ? deps.getItems(lite(gr))?.items : null;
      return items && { set: state.set, toPiece: mul3(gr.F.toPieceM, gr.m.st.view), discs: discsOf(items, state.set.room > 0 ? state.set.room : 1) };
    },
    /** What is under the hand, to draw with the rest (see `state`, live), or null. */
    setLive: (l) => { state.live = l; shownKey = ''; if (on && !(baked > 0) && held !== null) draw(); },
    /** Something changed that the loop would not see by itself (a paused picture, a new drawing, the theme). */
    touch: () => { touches++; copiesKey = ''; reachKey = ''; shownKey = ''; stillKey = ''; tiles.forget(); pole.forget(); forgetGround(); if (on && !(baked > 0)) draw(); },
    /**
     * For the hand: the piece and its frames as they are now, { kind, set, locate, sig (the surface's name, whatever
     * its shape), base, tc, loop, toPiece(p) (a point of the picture as a point of the piece's frame), scaleAt(p)
     * (pixels to a length of the surface at a point of the picture), screenAt(X, by) (where the picture shows the point X
     * of the piece's frame, [x, y] in its pixels, or null where the chart does not show it: a press takes the chosen
     * thing by a place that stands within GRIP_PX of it there), radial (chart-carrier.js, underHand), round
     * (on a tube's ring, else null: how a hand's place is told from nearer, ring-copies.js, handRound) }, or null.
     */
    frame: () => {
      const gr = ground();
      if (!gr) return null;
      const { kind } = state.set, Cc = carrier(gr.disc, kind), o = [0, 0, 0, 0], { scaleAt, radial } = underHand(Cc, gr.disc.toPoint), round = Cc?.tube ? handRound(state.set, gr.F, Cc.tube) : null;
      return {
        ...lite(gr),
        toPiece: (p) => fixPoint(kind, apply3(gr.F.toPieceM, fix0(kind, p))),
        scaleAt: (p) => scaleAt(fix0(kind, p)),
        screenAt: (X, by = 0) => (Cc && Cc.put(by ? mul3(gr.F.toPicM, round.from(by)) : gr.F.toPicM, X, o) === 1 ? [o[0], o[1]] : null),
        radial, round,
      };
    },
    /** Which way the strokes are laid: 'auto' (from tiles where the drawing is heavy), or 'on' and 'off' for a check. */
    setTiles: (want) => {
      // ('lose', for a check: the chip's pictures taken away as a browser takes them)
      if (want === 'lose') return tiles.gl.lose() ? 'lost' : 'kept';
      state.tilesWant = want === 'on' || want === 'off' ? want : 'auto'; tiles.again(); stillKey = ''; shownKey = ''; if (on && !(baked > 0)) draw(); return state.tilesWant;
    },
    state: () => {
      const { last, lastTiles, lastMesh, tilesWant, reach } = state;
      return { on, held: held !== null, ...last, baked: baked > 0, shutter: baked > 0 ? (own ? 'own' : 'pane') : '', why, reach, still: !!stillKey, tiles: lastTiles ? { want: tilesWant, ...lastTiles } : { want: tilesWant, on: false, why: '' }, mesh: { want: state.meshWant ? 'auto' : 'off', ...lastMesh, frames: chipFrames, byCanvas: canvasFrames, tileMakes: state.tileMakes, warmed: warmed !== '' && warmed === wantKey, atRest: !(baked > 0) && shutter.isShown() } };
    },
  };
}
