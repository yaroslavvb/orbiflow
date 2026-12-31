// unfoldview.js — "Unfold" overlay view inside the Surface's stage: opens a surface into its tile and planar/hyperbolic pattern.

import { createRenderer } from './vendor/zipper/render3d.js';
import { FOV_Y, FIT_MARGIN, ZOOM_MIN, ZOOM_MAX } from './vendor/zipper/render3d-camera.js';
import { journeyLayout, journeyOf, journeyStops, stateOf, stopOf, nextTarget, segmentSeconds, ALL_OUT, AT_STOP } from './vendor/folding/journey.js';
import { createTimeline } from './vendor/folding/timeline.js';
import { wheelSlide, railTrack } from './wheel-slide.js';
import { requestBeat, requestFrame, cancelFrame } from './ahead.js';
import { pictureDue } from './loop.js';
import { PROGRAMS_WITHIN_MS, fade, inTurns, placeGuestMarks } from './guesthelp.js';
import { defineFlag, flag } from './flags.js';
import { pageShutter } from './api.js';
import { buildUnfold, mapUnfold, mapTiling, tilingLines, layoutOf, stateWithLead, wordsAt } from './unfold.js';
import { mapLead, leadLook, leadSecondsFor } from './unfold-first-leg.js';
import { unfoldLines, unfoldPoints, paperOf, pageLook, sheetIsSolid, crossShown, lineScale } from './unfold-look.js';
import { placeOnFigure } from './unfold-figure.js';
import { createSkinBake } from './skin-bake.js';
import { frameFor, frameOverPattern, eyeFor } from './unfold-eye.js';
import { crossLines } from './unfold-cross.js';
import { openCanvasBounds } from './open-space.js';
import { smooth } from './vendor/zipper/geo/vec.js';
import { normChart } from './chart.js';
import { nowMs, coarsePointer, calmMotion } from './browser.js';

const GATHER = 3.2, KALEIDO_GATHER = 1.5, REPLAY_GATHER = 7;
export const OPEN_HOLD_MS = 450;
/**
 * What is left of that hold once the sheet is made, ms: it is counted from the press, and the figure has stood there all the
 * while. So a surface whose sheet takes longer to make (a ball's finer one, on a phone) does not begin to move any later,
 * until the making takes most of the hold.
 */
export const holdLeft = (took) => Math.max(150, OPEN_HOLD_MS - Math.max(0, took));
/** By then after the press what stood on the figure has gone over into what opens (gl3.js, GOES_OVER_MS); and so often it is asked then whether the end of the way is ready. */
const OVER_MS = 340, BEAT_MS = 16;
// One press takes the surface all the way to its pattern: it unfolds to its tile, rests there, and goes on by itself
// to the pattern (his note of Thu 10 Dec 2026, 17:29: "To unfold and tile, it requires two presses of a button. Make
// it so that it's just a single press. Maybe there is like a pause in the middle before the tiling, but it should
// happen autonomously"). TILE_REST_MS: the rest at the tile. A press on the way, or in the rest, stops it where it
// is; the key then goes on from there. With the flag off the journey stops at the tile, as it did, and the key is
// pressed once more for the pattern (`opt=unfold.through:0`; the checks that look at the tile ask for that).
export const TILE_REST_MS = 900;
defineFlag('unfold.through', true, { desc: 'One press of Unfold goes on from the tile to the pattern, after a rest at the tile' });
/**
 * The legs one press of the key plays toward the pattern from place j of the journey (0 the surface, lay.a the
 * tile, 1 the pattern), in order: { j, gather } a leg to play to j, { rest } a wait of so many ms before the next.
 * From the surface's side of the tile: to the tile, and with `through` a rest there and on to the pattern. From the
 * tile or past it: to the pattern. At the pattern: the copies gathered back onto the tile and made once more.
 *
 * cut: the surface is cut and opened on its way to the tile. The rest is for the eye to take that in. A surface
 * that is its own tile (a kaleidoscope, a wedge or a strip between mirrors) is only taken off the page's figure
 * in its first leg: nothing was done to it, so it goes on to the pattern at once (his note of Fri 11 Dec 2026,
 * 18:11: "there are some shapes which don't need unfolding. So for instance, the star 532, in that case, drop the
 * little pause, and ... go directly from surface to tile, and then go start tiling without pausing at the tile.
 * the pause only needs for the surfaces where I need to do some cuts").
 */
export function routeToPattern(lay, j, through = true, cut = true) {
  if (stopOf(lay, j) === 'pattern') return [{ j: lay.a, gather: REPLAY_GATHER }, { j: 1, gather: 1 }];
  const next = nextTarget(lay, j), pts = [{ j: next, gather: 1 }];
  if (through && next < 1 - AT_STOP) { if (cut) pts.push({ rest: TILE_REST_MS }); pts.push({ j: 1, gather: 1 }); }
  return pts;
}
const ROOM_FOLDING = 1.1, ROOM_PAGE = 1.02;
// Scrubbing draws synchronously. A stationary thumb can stay down indefinitely.
// Require actual unused display callbacks, never a timeout: a stalled frame
// must still count when the browser finally delivers the next input.
export function scrubRest(onRest, beat = requestBeat, cancel = cancelFrame) {
  let pending = null, last = 0, quiet = 0;
  function observe(t) {
    pending = null;
    if (t > last) { last = t; quiet++; }
    if (quiet >= 3) onRest();
    else pending = beat(observe);
  }
  return {
    drawn(at) {
      last = at; quiet = 0;
      if (pending === null) pending = beat(observe);
    },
    clear() {
      if (pending !== null) cancel(pending);
      pending = null;
    },
  };
}
const HAND_WHEEL_MS = 150;           // a wheel turned over the Surface no longer ago than this, or a hand that has gone since, is one on the picture
const SHUT_MS = 220;
/**
 * So long the way back takes when another key asks for the closed shape, s: the copies to the tile, and the tile to the shape; and first, where he has brought the Pattern nearer, so long home for each time that it is e times
 * as near, but no longer than `most`. FEW: up to this share of the copies' way the tile does not wait for them.
 */
const BACK = { copies: 0.35, tile: 0.8, near: 0.35, most: 1.6 }, FEW = 0.2;
const RN = { fovY: FOV_Y, margin: FIT_MARGIN, zoomMin: ZOOM_MIN, zoomMax: ZOOM_MAX };
const hexRgb = (h) => { const v = String(h || '').replace('#', ''), n = parseInt(v, 16); return v.length === 6 && Number.isFinite(n) ? [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255] : null; };
const css = (c) => `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`;
/** The two surfaces whose drawing the stage unrolls by a way of its own, where their print is drawn on it (host.torus), and each as what: { fold, shape, seconds }. */
const DRAWINGS = { o: { fold: 'torus', shape: 'torus', seconds: 6 }, '**': { fold: 'cylinder', shape: 'cylinder', seconds: 6 } };
/**
 * And every other figure, which the stage opens where it stands and in the print it wears (open-unfold.js; host.own): cut from the middle of its front, or, where
 * mirrors go all round it, laid flat as it is, which is no cut and takes no rest at the tile (routeToPattern).
 */
const OWN = { fold: 'petals', shape: 'surface', seconds: 6 }, OWN_TILE = { fold: 'disc', shape: 'surface', seconds: 2.4, whole: true };
/** How long a piece of what is still to be made of it may take in one frame, ms. */
const MAKE_MS = 8;
const focusQuiet = (el) => { if (el && typeof el.focus === 'function') try { el.focus({ preventScroll: true }); } catch {} };

/**
 * createUnfoldView(els, opts) -> { open, close, isOpen, pos, busy, to, play, pause, eye, theme, state }
 *   els    { root, canvas, labels, cap, nav, fold, next, scrub, range, key, under }
 *          root: the layer in the Surface's box; key: the key on the Surface that opens and closes the view;
 *          under: the Surface's own canvas and its labels, which fade as the sheet comes up
 *   opts   { isDark(), host, onChange(), onFrame(at), onStill(at), onIdle() }
 *   host   what the page lends: figure() -> { pose, feats } (the figure in the stage, and the surface's features);
 *          gather() -> how a figure that was cut comes together, or null (unfold-gather.js); figureAt(g | null) the stage
 *          shows the figure at a place of that way, or its own again;
 *          camera() -> the stage's camera now (gl3.js, S.camera); frame(sphere | null, shown) the stage holds this
 *          frame while the view is open (null: its own again; shown: the page's figure is in sight and is to be
 *          drawn with it); theme() -> the figure's colours; zoomBy(f), resetView(): the stage's own
 *          (figure() is asked once, as the view opens: nothing of the figure changes under an open view)
 *          picture() -> a canvas with what the Surface shows at this moment, as the view is shut
 *          uncovered() -> how much of the figure is seen under the patch of Zip it up, 0 to 1, while that goes as this view comes
 *          nearer() -> how many times nearer than at home the Pattern stands at the end
 *          warms() -> is something still to be drawn for the Pattern to be ready there? (Asked while the closed figure stands: it is drawn then)
 *          comeBack() -> what a hand has slid goes home: how many seconds that takes;  hand() -> what it has done (open-hand.js)
 */
export function createUnfoldView(els, { isDark = () => false, host = {}, onChange = () => {}, onFrame = null, onStill = null, onIdle = null } = {}) {
  let R = null, timeline = null, scene = null, L = null, lay = null, place = null, id = '', open = false, back = null;
  // gather: the first leg's part before the sheet, of a figure in pieces (open, below); state.g: how far it has come
  let gather = null;
  const state = { t: 1, tile: 0, w: 1, g: 1 };
  let going = null;                 // the end the play under way is headed for: 'surface' | 'pattern' | null
  let submitted = null;             // the line set that belongs to the renderer's current surface
  let lead = 'pattern';             // the way the last play went
  let route = [], leg = null;       // the legs still ahead of the play under way, and where the leg under way ends
  let folded = null;                // what is to be done when the shape is closed again (foldUp)
  let loaded = null, paperKey = '', printKey = '', draws = 0, plays = 0, holdTimer = 0, eyeKey = '', eyeTurn = '', eyeOpen = 0, eyeJumps = 0, shownFrame = null, alpha = { guest: 1, page: 0 };
  let resting = false;                                       // (the rest at the tile, on the way to the pattern: holdTimer has its end)
  let frameT = 0, inFrame = false, wasPlaying = false, points = [], padFull = 0, feats = [], closing = false, endFade = null;
  let making = null;                // what is still to be made for the first picture (comeUp): until then the page's own figure stands there, and nothing here is drawn
  const markEls = [];
  let marksSmeared = 0;                    // how many marks the latest frame drew as a smear (for the checks)
  let crossNow = null;                     // the red line the latest frame drew where the sheet passes through itself (unfold-look.js, crossShown; for the checks)
  // The hand on the Surface under this view (every pointer is the Surface's own): while one is down, or one that has gone or a wheel has
  // just turned there (ledAt), or the eye still goes on from one (goesOn), the camera's steps are a motion, which the renderer
  // exposes; a jump (a key's, an address's: the stage's camera counts them) is drawn sharp. What nobody's hand
  // moves is left to the renderer's own rule: it goes on from a motion, or it is a jump (render3d.js, "The shutter").
  const hands = new Set();
  let ledAt = -1e9, jumpNext = false;
  const goesOn = () => typeof host.moving === 'function' && host.moving();
  /**
   * stepped: the sheet has gone on as well, and its frame with it, which is drawn sharp. Of such a step, as of any in a play, the motion is
   * what the eye itself has turned (turned), under a hand or by what one has set going.
   */
  const howEye = (stepped, turned) => {
    if (jumpNext) { jumpNext = false; return 'cut'; }
    const hand = hands.size > 0 || performance.now() - ledAt < HAND_WHEEL_MS || goesOn();
    return hand && (turned || !(stepped || inFrame || timeline.isPlaying())) ? 'move' : undefined;
  };
  /** What the stage itself opens of a surface now: { fold, shape, seconds }, its own figure's with `own` (copies: the seconds that they take; more: and those that the pattern then takes over its share, journey.js); null where the sheet of paper is to open. */
  function ofStage(key) {
    const own = host.own?.();
    if (own) return { ...(own.whole ? OWN_TILE : OWN), own: true, ready: own.ready, copies: own.copies, more: own.more, told: own.told };
    return (host.torus?.() && DRAWINGS[key]) || null;
  }
  const printedScene = (drawing) => ({ printed: true, own: !!drawing.own, whole: !!drawing.whole, drawing: drawing.fold, group: drawing, duration: drawing.seconds, cones: [], edges: [] });
  /** Is the surface cut on its way to the tile? */
  const isCut = () => scene.duration > 0 && !scene.whole;
  const still = () => scene?.printed ? calmMotion() : !!R?.reducedMotion;
  // (still to be made: it is taken to be able)
  const canDraw = () => scene?.printed || !R || R.ok !== false;
  /** Has the stage the program that a surface opens with? (Closed, in its two colours, and as a donut in a print that is a rule, it is drawn with another: at the first press of a page load this one may still be on its way) */
  const stageReady = () => host.canUnroll?.() !== false;
  const exposure = () => scene?.printed ? host.exposure?.() : R?.blurInfo?.() ?? null;
  const lookNow = () => pageLook((host.theme && host.theme()) || { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: [0.13, 0.13, 0.16] }, !!isDark());
  const boxOf = () => ({ w: els.canvas.clientWidth || 1, h: els.canvas.clientHeight || 1 });
  const hypChartOf = () => normChart(host.chart ? host.chart() : 'disc');
  const isHypChartScene = (sc) => !!(sc && !sc.printed && sc.hyp && !sc.hyp.round && !sc.hyp.open);
  /** The hyperbolic chart the sheet is drawn in, or '' for a surface that has no choice of one. (The page's own figure opens into Klein's disc where the Pattern stands in that, and else into Poincaré's) */
  const chartShown = () => (isHypChartScene(scene) ? (scene.hyp.chart || 'disc') : scene?.own && id.startsWith('h:') ? (hypChartOf() === 'klein' ? 'klein' : 'disc') : '');
  const leadName = () => (scene.printed ? scene.drawing : place ? place.kind : 'none');

  // ---- the picture --------------------------------------------------------------------------------------------
  // The print that the figure wears in the Surface (host.wear, the page's own figure painted: skin-sheet.js), laid out on this sheet's flat
  // tile (skin-bake.js): the sheet and every copy of the tile are in it, in place of the paper's two tones and its motif.
  let bake = null, worn = null, papers = 0;
  const baker = () => (bake ??= createSkinBake(R.gl, { aniso: R.aniso, gone: () => { worn = null; paperKey = printKey = ''; R.setStyle({ print: null }); }, back: () => { if (open) draw(); } }));
  function wearNow() {
    const w = !open ? undefined : scene && !scene.printed && R && R.gl && canDraw() && host.wear ? host.wear(id) : null;
    if (w === undefined) return worn;                                         // (shut, or another surface's by now: the sheet goes in the print it has)
    if (!w) { worn = null; return null; }
    if (worn && worn.key === w.key && worn.scene === scene) return worn;
    const { w: cssW, h: cssH } = boxOf(), look = lookNow(), size = coarsePointer() || w.picture ? 1024 : 2048;
    try {
      const laid = baker().lay({ ...w, front: look.outside[0], back: look.inside[0] }, size, size / Math.max(240, 0.8 * Math.min(cssW, cssH)));
      // (a picture painted anew where the last one lay is the same paper: the renderer is told of nothing, and a hand's turn of the sheet is exposed under the Jets as under any print)
      if (!worn || worn.tex !== laid.tex || worn.box !== laid.box || worn.sides !== laid.sides) papers++;
      worn = { key: w.key, paper: papers, scene, ...laid };
    } catch (e) { worn = null; if (typeof console !== 'undefined') console.error('Unfold: the print of ' + id, e); }
    return worn;
  }
  function setPaper(t, look, tone) {
    const p = paperOf(scene, t, look, tone), w = wearNow();
    if (w) { p.key += '|worn|' + w.paper; p.printKey = 'worn|' + w.paper; p.style = { ...p.style, print: { mode: 4, tex: w.tex, box: w.box, sides: w.sides } }; }
    if (p.key === paperKey) return;
    paperKey = p.key;
    if (p.printKey !== printKey) { printKey = p.printKey; R.setStyle({ ...p.style, background: null }); }
    else R.setStyle(p.colours);
  }
  /** So much of the box's height the strip of keys at its foot takes, with a hair over it. The page is asked for it once for a size of the box. (A strip that stands higher is not at its foot) */
  let footShare = -1;
  function footNow() {
    if (footShare >= 0) return footShare;
    const { h } = boxOf(), share = els.nav?.offsetTop > 0 ? Math.max(0, h - els.nav.offsetTop + 4) / h : 0;
    return footShare = share < 0.4 ? share : 0;
  }
  /**
   * How much wider than the picture the frame is where the picture is what widens it: The Folding's own room at
   * least, and enough for the picture, which stands in the middle of the box, to end above the strip at its foot.
   */
  function roomWanted() {
    const { w, h } = boxOf(), { openW } = openCanvasBounds(els.canvas, w, h), foot = footNow() * h;
    const clear = h - 2 * foot > 40 ? Math.min(openW, h) / (h - 2 * foot) : ROOM_FOLDING;
    padFull = Math.max(ROOM_FOLDING, Math.min(2, clear)) / ROOM_PAGE;
    return padFull;
  }
  /** Is there a sheet to draw? (A printed surface unrolls on the page's own stage; and one that is still to be made has none.) */
  const sheetUp = () => !!((open || closing) && !making && R && scene && !scene.printed);
  /**
   * Is it clear, and the page's own figure alone in sight, as before the journey's first step? Nothing is drawn then for a turn of the
   * eye, nor for a picture where another lies already, as the Jets bring one in every beat: the first step takes the newest of both.
   * (A print of another kind is laid at once all the same: that step would have to make its texture.)
   */
  const isClear = () => !alpha.guest;
  const nextPicture = () => worn?.sides === 1 && !!host.wear(id)?.picture;
  /**
   * A frame of this view's asking: drawn, and the marks set down on it where anything of them has changed. (rendering: the
   * renderer's word that it drew, onDraw in ensure(), is then not acted on a second time.)
   */
  let rendering = false;
  function renderNow(marks) {
    rendering = true;
    try { R.render(); } finally { rendering = false; }
    if (marks) placeMarks();
  }
  // One drawing for all that ask for one. In one beat of the page as many as three do: the print that the Pattern has just painted
  // (wearAnew), the stage's eye that a hand has turned (eye), and a step of the journey. Until Wed 23 Dec 2026 each had a drawing of its
  // own, and the print's sent the whole sheet to the card again: two or three for every picture of the Jets, and his laptop lost 111
  // pictures in 11 s of such a play. Now each says what is due, and settle() has it drawn: as the loop's stage ends that has painted the
  // print and turned the eye (once, below); in a play when the journey's step has come as well, which it does before the loop's frame or
  // after it; and at once where neither is under way, except for the strip's thumb where a print flows or the eye goes on by itself
  // (awaitLoop).
  const due = { sheet: false, print: false, eye: false, told: 0 };      // (told: the time of the beat's step, whose picture onFrame is still to hear of)
  let held = false, promised = false, awaited = false;
  let seamsAt = -1;                                                     // (the place of the way at which the stage's seams were looked at last)
  let drawn = { sheet: false, print: false };                           // (what the latest drawing was for)
  function settle() {
    if (held || !(due.sheet || due.print || due.eye)) return;
    if (timeline.isPlaying() && !due.told) promise(); else drawDue();
  }
  /** At the beat's end, whoever comes last: when all that the browser's frame has called has run, which ahead.js calls in one task. */
  function promise() {
    if (promised) return;
    promised = true;
    queueMicrotask(() => { promised = false; drawDue(); });
  }
  /** With the loop's next picture, which comes in this same frame of the browser's; or in it all the same, where the print or the eye has just stood still. */
  function awaitLoop() {
    if (awaited) return;
    awaited = true;
    requestFrame(function next(t) { if (!pictureDue(t)) { requestFrame(next); return; } awaited = false; settle(); });
  }
  function drawDue() {
    const { sheet, print, eye, told } = due;
    due.sheet = due.print = due.eye = false; due.told = 0;
    if ((sheet || print || eye) && sheetUp()) {
      drawn = { sheet, print };
      if (sheet || !isClear() || (print && !nextPicture())) try {
        draws++;
        if (print) setPaper(state.w < 1 ? 1 : state.t, lookNow(), leadLook(place, state.w).tone);
        renderNow(sheet || eye || marksSmeared > 0);
      } catch (e) { if (typeof console !== 'undefined') console.error('Unfold: drawing ' + id, e); }
    }
    if (told && onFrame) onFrame(told);
  }
  /**
   * The page's marks at the points of the surface (marks.js), in their features' colours: set down where the renderer
   * sees them. In a frame the renderer exposed (its shutter, render3d.js) a mark is drawn over the way its point went
   * while the shutter was open, as the Surface's marks are (gl3-names.js): sharp beside a smeared sheet, it
   * would be the one thing left that is seen as a row of copies.
   */
  function placeMarks(ahead = false) {
    if (!els.labels) return;
    const look = lookNow();
    marksSmeared = placeGuestMarks(els.labels, markEls, points, {
      R, ahead,
      cls: 'unf-mark',
      checkHidden: sheetIsSolid(scene),
      hideBehind: true,
      colorOf: (m) => {
        const f = place ? place.match.get(m.cls) : -1;
        const rgb = f >= 0 && feats[f] && hexRgb(feats[f].color) ? hexRgb(feats[f].color) : m.onMirror ? look.mirror : look.ink;
        return css(rgb);
      },
    });
  }
  /** How much of each picture shows: the sheet and its marks, and the page's own figure under them. */
  function setAlpha(g, p, marks) {
    alpha = { guest: g, page: p };
    const txt = (v) => (v >= 0.999 ? '' : String(Math.round(Math.max(0, v) * 1000) / 1000));
    const gs = txt(g), ps = txt(p * (host.uncovered?.() ?? 1)), ms = txt(marks);
    if (els.canvas && els.canvas.style.opacity !== gs) els.canvas.style.opacity = gs;
    if (els.labels && els.labels.style.opacity !== ms) els.labels.style.opacity = ms;
    for (const el of els.under || []) if (el && el.style.opacity !== ps) el.style.opacity = ps;
  }
  /**
   * The renderer looks through the Surface's camera, as it stands now. stepped: the sheet has gone on, and the view with
   * it. -> has the view moved?
   */
  function aimEye(stepped) {
    const cam = sheetUp() && place && host.camera ? host.camera() : null;
    if (!cam) return false;
    const { w, h } = boxOf(), a = cam.openAspect || (w / h), put = (cam.place ?? [0, 0]).map((v) => v * (1 - smooth(state.tile))), turn = cam.q.join() + '|' + cam.zoom + '|' + put, key = turn + '|' + cam.target.join() + '|' + cam.radius + '|' + a + '|' + w + 'x' + h;
    const jumped = cam.jumps !== eyeJumps;
    eyeJumps = cam.jumps;
    if (!stepped && key === eyeKey) return false;
    jumpNext ||= jumped;
    const e = eyeFor(place, cam, a, RN, state.tile);
    // (the sheet stands where the figure stood in its pane, and as the copies come it goes to the middle: they are the Pattern, which has a place of its own)
    R.setView({ q: e.q, zoom: e.zoom, put }, howEye(stepped, eyeTurn !== '' && turn !== eyeTurn));
    R.setFrame({ center: e.center, radius: e.radius }, true);
    eyeKey = key; eyeTurn = turn; eyeOpen = a;
    return true;
  }
  /** The state as it stands, handed to the renderer, and the frame it asks for handed to the page. thumb: a step of the strip's thumb. */
  function draw(thumb = false) {
    if (making || !scene || (!scene.printed && !R)) return;
    if (scene.printed) {
      draws++;
      // The stage owns both the mesh and the changing print. Leave it visible
      // for the whole journey, including a pause with the fluid still running.
      setAlpha(0, 1, 0);
      // (passes: from its tile the way goes on at once)
      host.unroll({ t: state.t, tile: state.tile, foot: footNow(), passes: route.length > 0 && !route[0].rest });
      return;
    }
    // (a card that does not make the sheet's programs, which is known when they are taken up: the page's own figure stays, wherever the thumb stands)
    if (R.ok === false) { setAlpha(0, 1, 0); return; }
    const { w, h } = boxOf(), k = lineScale(w, h), look = lookNow(), ll = leadLook(place, state.w);
    const zip = place && place.carry ? smooth((state.w - 0.24) / 0.26) : 1;
    try {
      const figure = gather ? gather.at(state.g) : null;
      if (figure) host.figureAt(figure);
      if (figure && state.g < 1) {
        // (the pieces run together: the page's own figure alone)
        draws++;
        points = [];
        shownFrame = figure.frame;
        host.frame(shownFrame, true);
        setAlpha(0, 1);
        placeMarks();
        return;
      }
      let pos, n, own, lines, pattern = false;
      if (state.t === 0 && state.tile > 0 && R.ok !== false) {
        pattern = true;
        const T = mapTiling(scene, state.tile);
        setPaper(0, look, 1);
        if (loaded !== T) { R.setSurface({ positions: T.pos, indices: T.tri, uv: T.uv, fade: T.fade || null, round: T.round || null }); loaded = T; } else R.updatePositions(T.pos);
        lines = tilingLines(scene, state.tile, k, look);
        submitted = { scene, tiling: T, lines, look };
        crossNow = null;
        pos = T.pos; n = T.pos.length / 3; own = T.frame;
      } else {
        if (state.w < 1) mapLead(scene, place, state.w); else mapUnfold(scene, state.t);
        setPaper(state.w < 1 ? 1 : state.t, look, ll.tone);
        // (uv: every vertex's point of the paper, where the print is read)
        // (fade: a funnel's collar, which pales vertex by vertex: unfold-hyp.js)
        if (loaded !== scene) { R.setSurface({ positions: scene.pos, indices: scene.M.tri, uv: scene.M.xy, fade: scene.M.fade || null }); loaded = scene; } else R.updatePositions(scene.pos);
        lines = unfoldLines(scene, k, look);
        if (zip < 1) {
          // The plate has the same mirror, but no zip yet. Let that seam appear as
          // the pouch turns over, without interrupting the mirror all round it.
          for (const l of lines) if (scene.edges.some((e) => !e.mirror && e.out === l.points)) l.alpha = zip;
        }
        if (state.w < 1 && place && place.sets && scene.hyp && scene.hyp.handle) {
          // Fade the cut seams in smoothly as the page's handle surface morphs into Unfold's closed ball (keep cross-cap seams solid).
          const la = smooth((state.w - 0.35) / 0.65);
          for (const l of lines) if (!l.cross) l.alpha = (l.alpha === undefined ? 1 : l.alpha) * la;
        }
        // (where the sheet passes through itself, a red line: unfold-cross.js)
        for (const l of crossLines(scene, { place, lead: state.w < 1, shape: ll.shape, at: state.w < 1 ? state.w - 2 : state.t, k, look })) lines.push(l);
        crossNow = crossShown(lines);
        submitted = { scene, tiling: null, lines, look };
        pos = scene.pos; n = scene.n; own = scene.frame;
      }
      points = unfoldPoints(scene);
      if (place) {
        // (the room round the picture comes in with the first leg: on the page's figure the frame is the page's own;
        // over the pattern the eye backs away along one line: unfold-eye.js, "the eye over the pattern")
        shownFrame = pattern ? frameOverPattern(scene, place, roomWanted(), state.tile) : frameFor(place, pos, n, 1 + (roomWanted() - 1) * smooth(state.w));
        if (host.frame) host.frame(shownFrame, ll.page > 0);
      } else if (own) { shownFrame = null; R.setFrame(own, false); }
      // The plate's mark stands a little beyond the tip. Hand it over with the zip
      // so the sheet's own mark, on the tip itself, does not make a double image.
      setAlpha(ll.guest, ll.page, ll.guest * zip);
      aimEye(true);
      R.setLines(lines);                 // (the frame gives a dashed line the length of its dashes: this picture's, not the last one's)
      due.sheet = true; due.print = false;
      if (thumb && (drawn.print || goesOn())) awaitLoop(); else settle();
    } catch (e) { if (typeof console !== 'undefined') console.error('Unfold: drawing ' + id, e); }
  }
  /** The tile as the labels name it: flat, or, of a surface of the sphere, on the globe. */
  const tileWords = () => (scene && (scene.hyp ? scene.hyp.round : scene.group.told?.geo === 's') ? 'tile on the globe' : 'flat tile');
  /** What is being done, for a screen reader (nothing of it is seen: the page's rule since Zip it up lost its words). */
  function say() {
    if (!els.cap || !scene) return;
    const at = stopOf(lay, timeline.get()), own = scene.own && !at && state.tile > 0 ? host.count?.() : null;
    let text = own ? 'layer ' + own.layer + ' of ' + own.layers : scene.own ? (at || !(state.t < 1) ? '' : scene.whole ? 'The surface comes to lie as its tile.' : 'The surface opens along its seams.') : scene.printed ? (state.t === 0.5 && scene.drawing === 'torus' ? 'The tube.' : '') : state.w < 1 ? '' : wordsAt(scene, state);
    if (!text) text = at === 'surface' ? 'The surface.' : at === 'tile' ? (isCut() ? 'The ' + tileWords() + '.' : 'The tile, which is the surface.') : at === 'pattern' ? 'The pattern.' : state.w < 1 ? '' : state.t === 1 ? 'The surface, as a ' + scene.group.shape + '.' : '';
    if (!canDraw()) text = 'This device does not draw it. ' + text;
    if (els.cap.textContent !== text) els.cap.textContent = text;
  }

  // ---- the journey's transport (The Folding's app.js, for these two keys) -----------------------------------------
  const restLead = () => { const j = timeline.get(); return j <= AT_STOP ? 'pattern' : stopOf(lay, j) === 'pattern' ? 'surface' : lead; };
  function syncTransport() {
    if (!timeline || !lay) return;
    // (the rest at the tile is part of the play: the key is Pause through it)
    const j = timeline.get(), a = lay.a, playing = timeline.isPlaying() || resting;
    const foldPlays = playing && going === 'surface', nextPlays = playing && going === 'pattern';
    const attr = (node, k, v) => { if (v === null) { if (node.hasAttribute(k)) node.removeAttribute(k); } else if (node.getAttribute(k) !== v) node.setAttribute(k, v); };
    const solid = playing && going ? going : restLead();
    // (the key back is gone from the page since his note of Mon 7 Dec 2026, 10:46: "I already have a scrub bar. I
    //  don't need a reverse play button"; a host that still has one keeps it)
    if (els.fold) {
      attr(els.fold, 'data-state', foldPlays ? 'pause' : 'fold');
      attr(els.fold, 'data-quiet', solid === 'surface' ? null : '');
      const done = !foldPlays && j <= AT_STOP;
      if (els.fold.disabled !== done) els.fold.disabled = done;
      const foldSays = foldPlays ? 'Pause the folding' : 'Fold: gather the pattern onto the tile, and fold the tile back up into the surface';
      attr(els.fold, 'aria-label', foldSays); attr(els.fold, 'title', foldPlays ? 'Pause' : 'Fold it back up');
    }
    const onFold = j < a - AT_STOP, stop = stopOf(lay, j);
    attr(els.next, 'data-state', nextPlays ? 'pause' : onFold ? 'unfold' : 'tile');
    attr(els.next, 'data-quiet', !els.fold || solid === 'pattern' ? null : '');   // (alone, it is the solid key)
    const nextSays = nextPlays ? 'Pause' : onFold ? 'Unfold the surface into its ' + tileWords() + (flag('unfold.through') ? ', and then make the copies of the tile: the pattern' : '') : stop === 'pattern' ? 'Tile again: make the copies of the tile once more' : 'Tile: make the copies of the tile, the pattern';
    attr(els.next, 'aria-label', nextSays); attr(els.next, 'title', nextPlays ? 'Pause' : onFold ? 'Unfold' : stop === 'pattern' ? 'Tile again' : 'Tile');
    els.root.dataset.playing = playing ? '1' : '0';
    els.root.dataset.stop = stop || '';
  }
  function applyJourney(j, thumb) {
    const now = stateWithLead(L, j), part = gather ? gather.seconds / (gather.seconds + leadSecondsFor(scene, place)) : 0;
    state.t = now.t; state.tile = now.tile;
    state.g = part > 0 ? Math.min(1, now.w / part) : 1; state.w = part > 0 ? Math.max(0, (now.w - part) / (1 - part)) : now.w;
    draw(thumb);
    syncTransport();
  }
  function finishFrames() {
    if (!wasPlaying) return;
    wasPlaying = false;
    // The stage shares the surface streak and will end it after its own coast.
    if (onIdle && !host.stageBusy?.()) onIdle();
  }
  const scrub = scrubRest(() => {
    if (open && !timeline.isPlaying()) finishFrames();
  });
  function onJourney(j) {
    making?.now();
    const playing = timeline.isPlaying();
    const tStart = inFrame ? frameT : nowMs();
    applyJourney(j, !playing && !inFrame);
    // The live stage already reports its actual draws, including stills.
    if (scene.printed) return;
    if (playing) {
      scrub.clear();
      wasPlaying = true;
      if (inFrame) { due.told = frameT; promise(); }
    } else if (open && onFrame) {
      // Unfold scrub frames also draw heavy WebGL geometry synchronously; feed syncMon/latencyMeter/syncProbe.
      wasPlaying = true;
      onFrame(tStart);
      scrub.drawn(tStart);
    }
  }
  function rest() {
    scrub.clear();
    finishFrames();
    say();
    onChange();
  }
  function startLeg(target, gather = 1, within = 0) {
    const j = timeline.get();
    const fillNow = lay.exactPattern && target === 1 && j < 1 && j >= 1 - AT_STOP;
    if (!fillNow && Math.abs(target - j) < 1e-9) return false;
    if (fillNow || still()) { timeline.set(target); onJourney(target); return false; }
    timeline.setDuration(Math.max(0.2, within || segmentSeconds(lay, j, target, gather)) / Math.abs(target - j));
    leg = target;
    plays++;
    scrub.clear();
    timeline.play(target);
    return true;
  }
  function stepRoute() {
    while (route.length) {
      const nx = route.shift();
      if (nx.rest > 0) {
        // (a rest on the way: the picture stands, the key stays Pause, and the route goes on by itself)
        if (!route.length) break;
        resting = true;
        holdTimer = setTimeout(() => { holdTimer = 0; resting = false; if (open) stepRoute(); }, nx.rest);
        syncTransport();
        say();
        return;
      }
      if (startLeg(nx.j, nx.gather, nx.within)) { syncTransport(); return; }
    }
    const then = folded;
    dropRoute();
    syncTransport();
    rest();
    if (then) { api.close({ focus: false, now: true }); then(); }
  }
  function dropRoute() { route = []; going = null; leg = null; folded = null; }
  function playRoute(pts, toward, then = null) { route = pts.slice(); going = toward; lead = toward; folded = then; stepRoute(); }
  function afterPlay() {
    if (!timeline || timeline.isPlaying()) return;
    if (leg !== null && Math.abs(timeline.get() - leg) < 1e-9) { stepRoute(); return; }
    dropRoute();
    syncTransport();
    rest();
  }
  /** Stop where it is: a leg under way, or (`wasResting`) the rest at the tile, which cancelHold has just ended. */
  function pausePlay(wasResting = false) {
    route = [];
    if (timeline.isPlaying()) { timeline.stop(); return; }
    if (wasResting) { dropRoute(); syncTransport(); rest(); }
  }
  /** The way back from where a hand has slid the picture: that comes home first, or with the copies, for a tile folds up in the middle (page-open-hand.js). */
  function fromHand(legs) {
    const back = host.comeBack?.() ?? 0, [first] = legs;
    if (back && first?.j >= lay.a) first.within = Math.max(back, first.within || segmentSeconds(lay, timeline.get(), first.j, first.gather)); else if (back) legs.unshift({ rest: 1000 * back });
    return legs;
  }
  function playToward(dir) {
    if (!timeline || !lay) return;
    cancelHold();
    const j = timeline.get(), a = lay.a;
    if (dir === 'surface') {
      if (j <= AT_STOP) return;
      const pts = [];
      if (j > a + AT_STOP) pts.push({ j: a, gather: isCut() ? GATHER : KALEIDO_GATHER });
      if (a > 0) pts.push({ j: 0, gather: 1 });
      playRoute(fromHand(pts), 'surface');
      return;
    }
    // (from the surface: on through the tile to the pattern, with a rest at the tile where the surface was cut)
    playRoute(routeToPattern(lay, j, !!flag('unfold.through') && !still(), isCut()), 'pattern');
  }
  const toggle = () => { if (!timeline) return; const wasResting = cancelHold(); if (timeline.isPlaying() || wasResting) pausePlay(wasResting); else playToward(restLead()); };
  /** A wait is over before its time: the one before the first play (with what is still to be made for it, at once), or the
   *  rest at the tile (then true: the route that was to go on is dropped, and the caller says what happens instead). */
  function cancelHold() {
    making?.now();
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; }
    if (!resting) return false;
    resting = false; route = [];
    return true;
  }
  function setJourney(j) {
    cancelHold();
    dropRoute();
    timeline.set(Math.max(0, Math.min(1, Number(j) || 0)));
    applyJourney(timeline.get());
    rest();
  }

  // ---- the parts, made when the view is first opened ---------------------------------------------------------------
  function ensureRenderer() {
    if (R) return;
    // (no layer of labels for the renderer: the points carry the page's marks, set down by placeMarks)
    const coarse = coarsePointer();
    R = createRenderer(els.canvas, { labelLayer: null, fast: coarse, shutter: pageShutter, isUsed: () => (open || closing) && !scene?.printed });
    if (typeof R.setTurn === 'function') R.setTurn(pictureDue);
    // (a frame the renderer draws of its own accord, the still that follows a motion: the marks go sharp with it)
    if (typeof R.onExpose === 'function') R.onExpose(() => { if (!making && (open || closing)) placeMarks(true); });
    if (typeof R.onDraw === 'function') R.onDraw(() => {
      if (!rendering && !making && (open || closing)) placeMarks();
      // The paper is deliberately absent through gathering, the lead
      // fade, and the printed stage's separate Unfold path.
      if (!host.inspectSeams || !open || closing || scene?.printed || submitted?.scene !== scene ||
          state.w < 1 || state.g < 1 || alpha.guest < 0.999 || els.root.hidden) return;
      const phase = submitted.tiling ? 3 : state.t === 0 ? 2 : 1;
      const { w, h } = boxOf();
      if (w < 32 || h < 32) return;
      host.inspectSeams({ ...submitted, phase, at: Math.round(timeline.get() * 1000),
        now: performance.now(), width: w, height: h, gl: R.gl, project: R.project,
        still: !timeline.isPlaying() && !R.stats?.moments, ...drawn });
    });
  }
  function ensure() {
    if (timeline) return;
    const surfaceEl = (els.under || [])[0];
    if (surfaceEl && typeof surfaceEl.addEventListener === 'function') {
      const lift = (ev) => hands.delete(ev.pointerId), led = () => { if (open) ledAt = performance.now(); };
      surfaceEl.addEventListener('pointerdown', (ev) => { if (open) hands.add(ev.pointerId); }, { passive: true });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) surfaceEl.addEventListener(type, lift, { passive: true });
      surfaceEl.addEventListener('pointermove', (ev) => { if (hands.has(ev.pointerId)) led(); }, { passive: true });
      surfaceEl.addEventListener('wheel', led, { passive: true });
      if (typeof window !== 'undefined') window.addEventListener('blur', () => hands.clear());
    }
    let paceSeq = 0;
    const paceIds = new Map();
    timeline = createTimeline({
      slider: els.range, button: null, keyTarget: null,
      tapEnd: () => lay?.exactPattern,
      // (the play draws in the frames that the page's pacer says are pictures: sixty a second on a screen of 120 Hz, and
      //  the same frames as the page's own loop, which draws the figure under the sheet)
      raf: (f) => {
        const id = ++paceSeq;
        const step = (t) => {
          if (!paceIds.has(id)) return;
          if (!pictureDue(t)) {
            paceIds.set(id, requestFrame(step));
            return;
          }
          paceIds.delete(id);
          frameT = t; inFrame = true;
          try { f(); } finally { inFrame = false; }
        };
        paceIds.set(id, requestFrame(step));
        return id;
      },
      caf: (h) => { const rh = paceIds.get(h); if (rh !== undefined) { paceIds.delete(h); cancelFrame(rh); } },
      now: () => (inFrame ? frameT : performance.now()),
      toggle,
      onChange: (j) => onJourney(j),
      // (a play has ended or been paused: go on once the frame's last j is in; onState comes before onChange)
      onState: (st) => { if (st !== 'pause') Promise.resolve().then(afterPlay); else syncTransport(); },
    });
    // (the thumb let go, or a key on the slider: the address follows where it rests)
    els.range.addEventListener('change', () => { if (!timeline.isPlaying()) rest(); });
    els.range.addEventListener('keyup', () => { if (!timeline.isPlaying()) rest(); });
    // (and in a play that goes on by itself: a press on the very place where a leg of it ends was taken for that end)
    const handOn = () => { if (cancelHold() || folded) { dropRoute(); syncTransport(); } };
    els.scrub.addEventListener('pointerdown', handOn);
    wheelSlide(els.range, { over: els.nav || els.scrub, track: () => railTrack(els.scrub), onStart: handOn });
    if (els.nav) {
      const stopToStage = (ev) => { ev.stopPropagation(); };
      for (const type of ['pointerdown', 'mousedown', 'touchstart']) els.nav.addEventListener(type, stopToStage);
    }
    const emitUnfNoop = (control, reason) => {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('orbiflow:ui-noop', { detail: { control, sig: id || '', reason } }));
      }
    };
    if (els.fold) els.fold.addEventListener('click', () => {
      if (cancelHold()) dropRoute();
      if (going === 'surface' && timeline.isPlaying()) { pausePlay(); return; }
      if (timeline.get() <= AT_STOP) { emitUnfNoop('unf-fold', 'at-surface'); return; }
      playToward('surface');
    });
    els.next.addEventListener('click', () => {
      const wasResting = cancelHold();
      if (!canDraw()) { emitUnfNoop('unf-next', 'renderer-unavailable'); return; }
      if (going === 'pattern' && (timeline.isPlaying() || wasResting)) pausePlay(wasResting);
      else playToward('pattern');
    });
    // (the box changed its size: the renderer's canvas with it, and the room the strip asks for)
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (!open || making) return; padFull = 0; footShare = -1; if (!scene.printed) R.resize(); draw(); }).observe(els.canvas);
    // (the keyboard, while it is on the strip: on the picture it is the Surface's own, and so is every pointer)
    els.root.addEventListener('keydown', (ev) => {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      const onButton = ev.target && typeof ev.target.closest === 'function' && ev.target.closest('button');
      if (ev.key === 'Escape') api.close();
      else if (ev.target === els.range) return;                               // (the scrubber's own keys: timeline.js)
      else if (ev.key === ' ' || ev.key === 'Spacebar' || ev.code === 'Space') { if (onButton) return; if (!ev.repeat) toggle(); }
      else if (ev.key === 'ArrowRight') playToward('pattern');
      else if (ev.key === 'ArrowLeft') playToward('surface');
      else if ((ev.key === '+' || ev.key === '=') && host.zoomBy) host.zoomBy(1.2);
      else if ((ev.key === '-' || ev.key === '_') && host.zoomBy) host.zoomBy(1 / 1.2);
      else if (ev.key === '0' && host.resetView) host.resetView();
      else return;
      ev.preventDefault(); ev.stopPropagation();
    }, true);
  }
  /** Where The Folding's coordinates lie on the figure in the stage (none: a device whose stage draws nothing). */
  function placeScene() {
    if (gather) { gather = null; host.figureAt(null); }
    const fig = !scene.printed && host.figure ? host.figure() : null, fades = (p) => p.kind === 'fade' && !p.sets && !p.exact;
    feats = (fig && fig.feats) || [];
    place = fig && fig.pose && host.camera && host.camera() ? placeOnFigure(scene, fig) : null;
    // (a figure that no motion takes to the sheet, in pieces or with its points where a cut left them, comes together first)
    if (place && fades(place) && host.gather) {
      const g = host.gather(), whole = g ? placeOnFigure(scene, { pose: g.pose, feats }) : null;
      if (whole && !fades(whole)) { place = whole; gather = g; }
    }
  }
  /** How a journey that the stage draws is laid out, as the Pattern stands now. */
  const tripNow = () => { const { copies = 3, more = 0 } = ofStage(id) || {}; return journeyLayout(scene.duration, copies, more); };
  /** The journey from there, and the scrubber's stops. */
  function layScene() {
    if (scene.printed) {
      const trip = tripNow();
      trip.exactPattern = true;
      L = { lay: trip, stops: journeyStops(trip, scene.drawing === 'torus' ? [{t: 0.5, label: 'tube'}] : []), lam: 0 };
      points = []; crossNow = null; shownFrame = null;
      if (host.frame) host.frame(null, true);
    } else L = layoutOf(scene, leadSecondsFor(scene, place) + (gather ? gather.seconds : 0));
    layStops();
  }
  /** The scrubber as the journey L has it. */
  function layStops() {
    lay = L.lay;
    timeline.setStops(L.stops);
    els.scrub.style.setProperty('--a', String(lay.a));
  }
  /** What the surface is and how it opens, for the card behind (i) (about-html.js): how it is cut, its geometry, whether it has a point at infinity, and whether it runs on without end, as a rosette, a frieze and a funnel do. */
  function told() {
    const own = scene.printed && scene.group.told;
    return {
      fold: scene.group.fold, geo: own ? own.geo : scene.hyp ? scene.hyp.geo || 'h' : id.startsWith('h:') ? 'h' : 'e',
      far: !!(own ? own.far : scene.cones.some((c) => c.ideal)), endless: !!(own ? own.endless : scene.hyp && (scene.hyp.open || scene.hyp.funnels)),
    };
  }
  /** What the strip's rail goes through, for a reader of the screen. */
  const tellScene = () => { els.range.setAttribute('aria-label', 'From the surface, through its ' + tileWords() + ', to the pattern'); };
  /** The first leg's name and the chart. */
  function tellPlace() {
    els.root.dataset.lead = leadName();
    els.root.dataset.chart = chartShown();
  }
  /** The next draw hands the renderer everything anew. */
  function forgetDrawn() { submitted = null; loaded = null; paperKey = ''; printKey = ''; eyeKey = eyeTurn = ''; due.sheet = due.print = due.eye = false; due.told = 0; }
  /**
   * The first picture of a surface, a piece a frame (guesthelp.js, inTurns) while the page's own figure stands there: the
   * renderer, whose programs the card makes all at once in its own time; where the sheet lies on the figure, and with it the
   * scrubber's stops; the copies of the tile, and the eye's way over them. When the programs are made the sheet is drawn, and
   * the hold goes on for what is left of it. asked: when the press was; goesOn: the journey then plays by itself.
   */
  function* comeUp(asked, goesOn) {
    let now = false;
    if (scene.own) {
      // (mostly made by now, in the page's spare time: page-print.js, makeOpening. Where there turns out to be none, the sheet of paper opens, and with none of that either the view goes away again)
      while (host.makeOwn(now ? Infinity : MAKE_MS)) now = yield;
      if (!ofStage(id)?.own) {
        const paper = buildUnfold(id, { chart: hypChartOf() });
        if (!paper) { api.close({ focus: false, now: true }); return; }
        scene = paper; tellScene();
      }
    }
    if (!scene.printed) {
      ensureRenderer();
      if (R.gl && host.wear?.(id)) baker();
      now = yield;
    }
    placeScene();
    yield;
    layScene();
    tellPlace();
    now = yield;
    if (!scene.printed) {
      if (!now) { mapTiling(scene, 0); now = yield; }
      if (!now && place) frameOverPattern(scene, place, roomWanted(), 0);
      while (!R.ready(now) || !(now || !bake || bake.ready())) now = (yield) || performance.now() - asked > PROGRAMS_WITHIN_MS;
      R.resize(); R.setMarkers([]);
    } else while (!now && !stageReady()) now = (yield) || performance.now() - asked > PROGRAMS_WITHIN_MS;
    making = null;
    applyJourney(timeline.get());
    say();
    if (goesOn && !still() && canDraw()) holdOn(asked);
  }
  /**
   * The eye's moment at the closed figure, before it opens by itself. A surface that is cut rests at its tile, and the end of the way is made ready there. One that is its own tile goes on without a pause: its end is made
   * ready here, once what stood on the figure has gone over into the print that opens (host.warms), and it sets out when that is done. asked: when the press was
   */
  function holdOn(asked) {
    const till = performance.now() + holdLeft(performance.now() - asked), isWhole = scene.printed && !isCut();
    (function look() {
      holdTimer = 0;
      const now = performance.now(), gone = now - asked, warms = isWhole && gone >= OVER_MS && gone < PROGRAMS_WITHIN_MS && !!host.warms?.();
      if (now < till || warms) holdTimer = setTimeout(look, warms ? BEAT_MS : Math.max(1, (isWhole && gone < OVER_MS ? Math.min(till, asked + OVER_MS) : till) - now));
      else if (open && !timeline.isPlaying() && timeline.get() <= AT_STOP) playToward('pattern');
    })();
  }
  /**
   * The view is shut: its picture gives way to the page's own figure, which comes up as it goes (shut part-way
   * through, one picture would else take the other's place at a stroke). The strip goes at once. The picture still
   * follows the camera while it fades, as the stage eases back to the frame of its figure. What the stage itself had opened
   * is off it at once: `last`, the last picture of it on a canvas of its own, fades over the closed figure (host.picture).
   */
  function giveBack(now, last) {
    const under = (els.under || []).filter(Boolean), mine = [els.canvas, els.labels];
    const done = () => { endFade = null; closing = false; last?.remove(); if (open) return; els.root.hidden = true; delete els.root.dataset.closing; for (const el of mine) if (el) el.style.opacity = ''; alpha = { guest: 1, page: 1 }; };
    closing = true;
    els.root.dataset.closing = '1';
    if (last) { last.className = 'unf-last'; els.root.append(last); }
    // (the page's own figure is left alone where it was in sight all the while: Zip it up, opened within this fade, hides it, and the end of the fade brought it back under the zipped ball)
    endFade = fade([{ els: mine, from: alpha.guest, to: 0 }, ...(alpha.page < 1 ? [{ els: under, from: alpha.page, to: 1 }] : []), { els: [last], from: 1, to: 0 }], now || still() || (alpha.guest < 0.02 && !last) ? 0 : SHUT_MS, done);
  }

  const api = {
    /**
     * Open on a surface. key: a flat one as The Folding writes it ('2222', '*632' ...), a hyperbolic one by
     * unfold-hyp.js's key ('h:2.3.7'); at: where on the journey to open, standing still (0 the page's figure, the
     * tile in the middle, 1 the pattern; null: on the figure, which then unfolds by itself); from: the element the
     * keyboard goes back to. false when the surface has no unfolding.
     */
    open(key, { at = null, from = null } = {}) {
      const asked = performance.now();
      const chart = hypChartOf();
      const drawing = ofStage(key), printed = !!drawing;
      const next = printed ? printedScene(drawing)
        : scene && !scene.printed && id === key && (scene.hyp?.chart || 'disc') === chart ? scene : buildUnfold(key, { chart });
      if (!next) return false;
      making?.drop(); making = null;
      ensure();
      cancelHold();
      if (timeline.isPlaying()) pausePlay();
      if (endFade) { endFade(); endFade = null; }
      closing = false; delete els.root.dataset.closing;
      if (scene?.printed && !printed) host.unroll(null);
      scene = next; id = key; back = from;
      tellScene();
      els.root.hidden = false; open = true;
      if (els.host) els.host.dataset.guest = 'unf';
      if (els.bar) els.bar.dataset.guest = 'unf';                             // (the bar under the picture: page.css)
      if (els.key) els.key.setAttribute('aria-pressed', 'true');
      padFull = 0; footShare = -1;
      forgetDrawn();
      dropRoute(); lead = 'pattern';
      const goesOn = at === null || at === undefined, trip = journeyLayout(scene.duration, 1);
      // (the strip is up at once with its main stops: the surface, the tile, the pattern. The others, and the sheet, come in a moment)
      L = { lay: trip, stops: journeyStops(trip), lam: 0 }; place = null;
      layStops();
      timeline.set(goesOn || !Number.isFinite(Number(at)) ? 0 : Math.max(0, Math.min(1, Number(at))));
      making = inTurns(comeUp(asked, goesOn));
      if ((printed && (drawing.ready || !drawing.own) && stageReady()) || !goesOn) making.now();   // (the stage draws a printed one, and has all it needs. And a place on the way is wanted as it is)
      else { syncTransport(); setAlpha(0, 1, 0); }
      onChange();
      focusQuiet(els.next);
      return true;
    },
    close({ focus = true, now = false } = {}) {
      if (!open) return;
      making?.drop(); making = null;
      scrub.clear();
      cancelHold();
      if (timeline.isPlaying()) pausePlay();
      dropRoute();
      wasPlaying = false; due.told = 0;
      if (onIdle) onIdle();
      open = false;
      submitted = null;
      if (els.host && els.host.dataset.guest === 'unf') delete els.host.dataset.guest;
      if (els.bar && els.bar.dataset.guest === 'unf') delete els.bar.dataset.guest;
      if (els.key) els.key.setAttribute('aria-pressed', 'false');
      const last = scene.printed && !now && !still() && timeline.get() > 0 ? host.picture?.() ?? null : null;
      if (scene.printed) host.unroll(null);
      giveBack(now, last);
      shownFrame = null;
      if (gather) { gather = null; host.figureAt(null); }
      if (host.frame) host.frame(null, true);
      onChange();
      if (focus) focusQuiet(back);
    },
    /** Folds up from where it stands, quickly, and is shut; `then` is done as the closed shape stands there. (At once where it stands so already, where a sheet of paper is open, and at a second press) */
    foldUp(then) {
      if (!open) { then(); return; }
      const j = timeline.get(), a = lay?.a ?? 0;
      if (folded || making || !scene.printed || still() || j <= AT_STOP) { api.close({ focus: false }); then(); return; }
      cancelHold();
      if (timeline.isPlaying()) pausePlay();
      const { tile } = stateOf(lay, j), home = Math.max(0, (tile - ALL_OUT) / (1 - ALL_OUT)) * Math.abs(Math.log(host.nearer?.() || 1)), few = a > 0 && tile < FEW, legs = [];
      // (first home, from wherever he has brought the Pattern: that all lies in the last of the way, where the copies are all out, and went by in four pictures)
      if (home > 0.1) legs.push({ j: a + (lay.out ?? ALL_OUT) * (1 - a), within: Math.min(BACK.most, BACK.near * Math.max(1, home)) });
      // (where hardly a copy is out yet, the shape begins to fold up at once)
      if (j > a + AT_STOP && !few) legs.push({ j: a, within: BACK.copies });
      if (a > 0) legs.push({ j: 0, within: BACK.tile * Math.max(0.4, few ? j / a : 1) });
      playRoute(fromHand(legs), 'surface', then);
    },
    isOpen: () => open,
    told,
    onTorus: () => open && !!scene?.printed,
    /** The figure's print has changed, or moved: the sheet takes it up. */
    wearAnew() { if (open && sheetUp() && host.wear && (worn || host.wear(id))) { due.print = true; settle(); } },
    /** Where the scrubber stands, 0 .. 1 (0 the page's figure, 1 the pattern). */
    pos: () => (timeline ? timeline.get() : 0),
    /**
     * And where a page that opens on this same picture has it, for the address. The way to the end is laid out as Unfold opens, by how far the Pattern has to go there (journey.js, `more`), and he may have slid that since: until
     * Fri 25 Dec 2026 the copies stood further on their way in a link than he had them, by a tenth of it on ooo.
     */
    posAnew() {
      const j = api.pos();
      if (!open || making || !scene?.printed || j >= 1) return j;
      const { t, tile } = stateOf(lay, j), there = journeyOf(tripNow(), t, tile);
      return Math.abs(there - j) < 1e-9 ? j : there;
    },
    /** Is a play under way (the address waits for it to rest)? */
    busy: () => !!(making || (timeline && (timeline.isPlaying() || route.length || holdTimer))),
    to(j) { if (open) setJourney(j); },
    play(dir) { if (open) playToward(dir === 'surface' ? 'surface' : 'pattern'); },
    pause() { if (!open) return; const wasResting = cancelHold(); if (timeline.isPlaying() || wasResting) pausePlay(wasResting); },
    toggle() { if (open) toggle(); },
    /**
     * The Surface's camera moved (a hand turned it, its zoom, its target key): the picture follows. Where another part of the canvas is open,
     * as the page's bars go or come back, that is a jump, and the room round the picture may be another one too.
     */
    eye() {
      if (isClear()) { jumpNext = true; return; }
      const was = eyeOpen;
      if (!aimEye(false)) return;
      due.eye = true;
      if (open && eyeOpen !== was) { jumpNext = true; draw(); } else settle();
    },
    /** The loop's stage that paints the print and turns the eye, `run`: the sheet is drawn once for what it does, when it is done. -> is it? (in a play its step tells onFrame of the picture) */
    once(run, ctx) {
      let asked = false;
      held = true;
      try { run(ctx); } finally { held = false; asked = (due.print || due.eye) && !timeline.isPlaying(); settle(); }
      return asked;
    },
    /** The stage has drawn a picture of the figure that it opens (page-stage.js): the telemetry looks at its seams, as at those of a sheet of paper (onDraw). */
    sawStage() {
      if (!host.inspectSeams || !open || closing || making || !scene?.printed || state.t > 0 || els.root.hidden) return;
      const seams = host.seams?.(), at = Math.round(timeline.get() * 1000), sheet = at !== seamsAt;
      if (!seams || seams.width < 32 || seams.height < 32) return;
      seamsAt = at;
      host.inspectSeams(Object.assign(seams, { phase: state.tile > 0 ? 3 : 2, at, now: performance.now(), still: !timeline.isPlaying(), sheet, print: true, staged: true }));
    },
    /** Is the page's own figure alone in sight under the open view? (Then the meters ask the Surface what was drawn.) */
    clear: () => open && isClear(),
    getGpuMetrics() { return scene?.printed ? null : R?.getGpuMetrics?.(); },
    /** The renderer's word on the frame it shows, or is about to draw: was it exposed, with how many moments, how far apart (render3d.js, R.blurInfo). */
    blurInfo: exposure,
    /** Switch the active hyperbolic chart (disc, log, band, klein, equi, area, soft, uhp) while open, preserving journey progress. */
    setChart(nextChart) {
      if (!open || !scene) return false;
      making?.now();
      const chart = normChart(nextChart);
      const wantPrinted = !!ofStage(id);
      if (wantPrinted !== !!scene.printed) return api.open(id, { at: timeline.get(), from: back });
      if (scene.own && chartShown() !== els.root.dataset.chart) {
        // (into the other disc, from the same place of the way)
        host.makeOwn(Infinity);
        layScene();
        tellPlace();
        applyJourney(timeline.get());
        say();
        onChange();
        return true;
      }
      if (!isHypChartScene(scene)) return false;
      if (chartShown() === chart) {
        els.root.dataset.chart = chart;
        return false;
      }
      const rebuilt = buildUnfold(id, { chart });
      if (!rebuilt) return false;
      const j = timeline.get();
      scene = rebuilt;
      placeScene();
      layScene();
      tellPlace();
      forgetDrawn();
      applyJourney(j);
      say();
      onChange();
      return true;
    },
    /** The page turned to night or to day: the sheet, the lines and the marks follow. */
    theme() { if (open && scene) { paperKey = ''; draw(); } },
    /** For the checks: where it stands and what it shows. */
    state() {
      if (!scene || !lay || !timeline) return { open, id: '' };
      // (own: of a figure that the stage opens, what that has to say: open-count.js)
      const j = timeline.get(), T = scene.tiling, box = boxOf(), own = (scene.printed && !making && host.count?.()) || null;
      const marks = markEls.filter((el) => el._c.vis).map((el) => { const r = el.getBoundingClientRect(), c = els.canvas.getBoundingClientRect(); return { order: Number(el.dataset.order), mirror: el.dataset.mirror === '1', cls: Number(el.dataset.cls), alpha: el.style.opacity === '' ? 1 : Number(el.style.opacity), x: r.left + r.width / 2 - c.left, y: r.top + r.height / 2 - c.top, fill: el.firstChild ? el.firstChild.style.fill : '' }; });
      const word = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
      return {
        open, id, own: !!scene.own, j, t: state.t, tile: state.tile, w: state.w, a: lay.a, out: lay.out ?? ALL_OUT, lam: L.lam, lead: leadName(), fit: place ? place.err : 0, stop: stopOf(lay, j), playing: timeline.isPlaying(), holding: !!(holdTimer || making), resting, through: !!flag('unfold.through'), going, plays, draws,
        fold: els.fold ? word(els.fold.dataset.state) : '', next: word(els.next.dataset.state),
        foldOff: els.fold ? !!els.fold.disabled : true, foldQuiet: els.fold ? els.fold.hasAttribute('data-quiet') : true, nextQuiet: els.next.hasAttribute('data-quiet'),
        shape: scene.group.shape, foldType: scene.group.fold, chart: scene.printed ? (host.chart?.() || 'disc') : chartShown(), seconds: lay.seconds, foldSeconds: lay.fold, tileSeconds: lay.tile, leadSeconds: leadSecondsFor(scene, place), leadExact: !!(place && place.exact), gather: gather ? state.g : 1, gatherSeconds: gather ? gather.seconds : 0,
        print: scene.printed ? host.torus() : scene.print ? scene.print.kind : '', nonFinite: own ? own.bad : scene.printed ? 0 : scene.nonFinite, vertices: own ? own.points : scene.n,
        edges: own ? own.sides : scene.edges.length, mirrors: own ? own.mirrors : scene.edges.filter((e) => e.mirror).length, cones: scene.cones.length,
        copies: own ? own.copies : T ? T.copies.length : 0, shown: own ? own.shown : T && state.t === 0 && state.tile > 0 ? T.shown : 0, layers: own ? own.layers : T ? T.layers : 0,
        frameRadius: R && loaded && loaded.frame ? loaded.frame.radius : 0, tileRadius: T ? T.radius : 0,
        frame: shownFrame ? { c: shownFrame.c.slice(), r: shownFrame.r } : null, home: place ? { c: place.home.c.slice(), r: place.home.r } : null, room: padFull,
        guest: alpha.guest, page: alpha.page, box: [box.w, box.h],
        marks, labels: marks.map((m) => ({ text: (m.mirror ? '∗' : '') + m.order, alpha: m.alpha })),
        ticks: els.scrub ? [...els.scrub.querySelectorAll('[data-ticks] > i')].map((i) => ({ at: parseFloat(i.style.left) / 100, label: i.dataset.label || '', main: i.dataset.main || '' })) : [],
        words: els.cap ? els.cap.textContent : '', drawn: canDraw(), still: still(), dark: !!isDark(), told: told(), closing,
        // (solid: the sheet lets nothing show through it; stats.solid: the renderer drew it so, the nearest sheet alone, and sorted nothing; marksOf: the marks the surface has, seen or behind the sheet)
        solid: sheetIsSolid(scene), marksOf: points.length,
        // (the red line where the sheet passes through itself, as the last draw handed it to the renderer: how many lines, how long together in The Folding's units, the palest of them, and a few of its points for probe())
        cross: own ? own.cross : crossNow || { lines: 0, length: 0, alpha: 0, at: [] },
        // (the edges between the copies, as the last draw handed them to the renderer: how many, the palest, and how far
        //  out the farthest goes in the pattern's own disc of radius 1; whole: every edge of every copy is among them, out
        //  to the rim (tiling.js, OUTLINE_FAINT). Counted when asked for: a pattern has thousands)
        get outlines() {
          if (own) return own.outlines;
          const T = submitted && submitted.tiling, list = T && Array.isArray(T.outlines) ? T.outlines : null;
          if (!list) return { n: 0, of: 0, far: 0, faintest: 0, whole: false, capped: false };
          let n = 0, far = 0, faintest = 1;
          for (const L of list) {
            if (!L.shown || !L.out) continue;
            n++;
            if (typeof L.alpha === 'number' && L.alpha < faintest) faintest = L.alpha;
            for (let i = 0; i + 1 < L.out.length; i += 3) { const r = Math.hypot(L.out[i], L.out[i + 1]); if (r > far) far = r; }
          }
          return { n, of: list.length, far, faintest: n ? faintest : 0, whole: !!T.whole, capped: !!T.capped };
        },
        // (hand: what a hand has done with the open picture: open-hand.js)
        hand: (scene.printed && host.hand?.()) || null,
        view: scene.printed ? host.camera() : R ? R.getView() : null, stats: own ? { triangles: own.triangles } : !scene.printed && R && R.stats ? { triangles: R.stats.triangles, vertices: R.stats.vertices, frames: R.stats.frames, printUploads: R.stats.printUploads, solid: !!R.stats.solid, sortMs: R.stats.sortMs || 0, moments: R.stats.moments || 0, cpuMs: R.stats.cpuMs || 0 } : null,
        // (blur: the shutter's word on the frame shown: render3d.js, R.blurInfo; marksSmeared: the marks that frame drew over their ways)
        blur: exposure(), marksSmeared,
      };
    },
    /** For the checks: where the renderer sees a point of The Folding's world, and where the world's point it lies on is; and, of a figure that the stage opens, where a place of the flat picture stands. */
    probe(p) {
      if (scene?.printed) { const at = host.spot?.(p); return { screen: at ? [at.x, at.y, 1] : null, world: null }; }
      return { screen: R ? R.project(p) : null, world: place ? place.toWorld(p) : null };
    },
  };
  return api;
}
