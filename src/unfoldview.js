// unfoldview.js — "Unfold" overlay view inside the Surface's stage: opens a surface into its tile and planar/hyperbolic pattern.

import { createRenderer, __test as R3 } from './vendor/zipper/render3d.js';
import { createTimeline } from './vendor/folding/timeline.js';
import { requestFrame, cancelFrame } from './ahead.js';
import { pictureDue } from './loop.js';
import { markPath } from './marks.js';
import { createHelp, fade } from './guesthelp.js';
import { createTurner, createSpinStepper, flingVelocity, SPIN_TAU, SPIN_TURN, SPIN_CATCH, qmul, qunit } from './turn.js';
import { stampOf } from './release.js';
import { defineFlag, flag } from './flags.js';
import { getApi } from './api.js';
import {
  buildUnfold, mapUnfold, mapLead, unfoldLines, unfoldPoints, paperOf, pageLook, mapTiling, tilingLines, layoutOf, stateWithLead,
  placeOnFigure, sheetIsSolid, leadLook, leadSecondsOf, frameFor, frameOverPattern, eyeFor, wordsAt, lineScale, stopOf, nextTarget, segmentSeconds, AT_STOP,
} from './unfold.js';

const GATHER = 3.2, KALEIDO_GATHER = 1.5, REPLAY_GATHER = 7;
export const OPEN_HOLD_MS = 450;
/**
 * What is left of that hold once the sheet is made, ms: it is counted from the press, and the figure has stood there all the
 * while. So a surface whose sheet takes longer to make (a ball's finer one, on a phone) does not begin to move any later,
 * until the making takes most of the hold.
 */
export const holdLeft = (took) => Math.max(150, OPEN_HOLD_MS - Math.max(0, took));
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
  if (j >= 1 - AT_STOP) return [{ j: lay.a, gather: REPLAY_GATHER }, { j: 1, gather: 1 }];
  const next = nextTarget(lay, j, 'pattern'), pts = [{ j: next, gather: 1 }];
  if (through && next < 1 - AT_STOP) { if (cut) pts.push({ rest: TILE_REST_MS }); pts.push({ j: 1, gather: 1 }); }
  return pts;
}
const ROOM_FOLDING = 1.1, ROOM_PAGE = 1.02;
// The page's shutter in frames (orbiflow.motion.set({ shutter }); 0: off, as a measuring tool's sharp pass asks): the
// renderer's exposure of a turn follows it (render3d.js, "The shutter"). Where no page answers, it is on.
const pageShutter = () => {
  try { const m = getApi().motion, v = m && typeof m.get === 'function' ? m.get().shutter : undefined; return Number.isFinite(v) ? v : true; } catch (e) { return true; }
};
const HAND_WHEEL_MS = 150;           // a wheel turned over the Surface no longer ago than this is a hand on the picture
const MARK_PX = 20;
/** A mark's own size along the way it is smeared over, css px: its figure (markPath's 6.2 of the 18 its box of MARK_PX holds, twice). */
const MARK_GLYPH = 2 * 6.2 * MARK_PX / 18;
const SHUT_MS = 220;
const RN = { fovY: R3.FOV_Y, margin: R3.FIT_MARGIN, zoomMin: R3.ZOOM_MIN, zoomMax: R3.ZOOM_MAX };
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const hexRgb = (h) => { const v = String(h || '').replace('#', ''), n = parseInt(v, 16); return v.length === 6 && Number.isFinite(n) ? [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255] : null; };
const css = (c) => `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`;
const focusQuiet = (el) => { if (el && typeof el.focus === 'function') try { el.focus({ preventScroll: true }); } catch {} };

/**
 * createUnfoldView(els, opts) -> { open, close, isOpen, pos, busy, to, play, pause, eye, theme, state }
 *   els    { root, canvas, labels, cap, nav, fold, next, scrub, range, help, pop, key, under }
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
 */
export function createUnfoldView(els, { isDark = () => false, host = {}, onChange = () => {}, onFrame = null, onStill = null, onIdle = null } = {}) {
  let R = null, timeline = null, scene = null, L = null, lay = null, place = null, id = '', open = false, back = null, help = null;
  // gather: the first leg's part before the sheet, of a figure in pieces (open, below); state.g: how far it has come
  let gather = null;
  const state = { t: 1, tile: 0, w: 1, g: 1 };
  let going = null;                 // the end the play under way is headed for: 'surface' | 'pattern' | null
  let lead = 'pattern';             // the way the last play went
  let route = [], leg = null;       // the legs still ahead of the play under way, and where the leg under way ends
  let loaded = null, paperKey = '', printKey = '', draws = 0, plays = 0, holdTimer = 0, eyeKey = '', shownFrame = null, alpha = { guest: 1, page: 0 };
  let resting = false;                                       // (the rest at the tile, on the way to the pattern: holdTimer has its end)
  let frameT = 0, inFrame = false, wasPlaying = false, points = [], padFull = 0, feats = [], closing = false, endFade = null;
  const markEls = [];
  let marksSmeared = 0;                    // how many marks the latest frame drew as a smear (for the checks)
  // Fallback damped quaternion flick-spin inertia (RUN_TAU = 500 ms) when Unfold drives its own renderer (!place).
  const turner = createTurner();
  const spin = createSpinStepper({ tau: SPIN_TAU, turn: SPIN_TURN });
  let spinRaf = 0, spinLastT = -Infinity;
  const dragPts = new Map();
  let dragMoved = 0, dragCrossed = false, dragLastDead = null, dragTrail = [], dragCaught = false;
  // The hand on the Surface under this view (every pointer is the Surface's own): while one is down, or a wheel has
  // just turned there, the camera's steps are a motion, which the renderer exposes; a step this view knows to be a
  // jump (its own key for the first view) is drawn sharp. What nobody's hand moves is left to the renderer's own
  // rule: it goes on from a motion, or it is a jump (render3d.js, "The shutter").
  const hands = new Set();
  let wheelAt = -1e9, jumpNext = false;
  const howEye = () => {
    if (jumpNext) { jumpNext = false; return 'cut'; }
    return hands.size > 0 || performance.now() - wheelAt < HAND_WHEEL_MS || (typeof host.moving === 'function' && host.moving()) ? 'move' : undefined;
  };
  function stopSpin(idle = false) {
    const was = spin.active() || !!spinRaf;
    spin.stop();
    if (spinRaf) { cancelFrame(spinRaf); spinRaf = 0; }
    spinLastT = -Infinity;
    if (idle && was && onIdle && !(timeline && timeline.isPlaying())) onIdle();
  }
  function startSpin(vx, vy, scale = SPIN_TURN) {
    if (!open || place || !R || still()) return false;
    stopSpin(false);
    const v0 = R.getView();
    if (!v0 || !v0.q) return false;
    turner.set(v0.q);
    if (!spin.start(vx, vy, scale)) return false;
    const tick = (t) => {
      spinRaf = 0;
      if (!open || place || !R || !spin.active()) { stopSpin(true); return; }
      if (!pictureDue(t)) { spinRaf = requestFrame(tick); return; }
      const dtMs = spinLastT > 0 ? Math.min(50, Math.max(2, t - spinLastT)) : 16.6667;
      spinLastT = t;
      const st = spin.step(t, dtMs);
      if (!st) { stopSpin(true); return; }
      const cur = R.getView();
      if (!cur || !cur.q) { stopSpin(true); return; }
      const nextQ = qunit(qmul(st.dq, cur.q));
      turner.set(nextQ);
      R.setView({ q: nextQ }, 'move');
      renderNow();
      if (onFrame && Number.isFinite(t)) onFrame(t);
      if (st.more) spinRaf = requestFrame(tick);
      else stopSpin(true);
    };
    spinRaf = requestFrame(tick);
    return true;
  }
  const still = () => !!(R && R.reducedMotion);
  const lookNow = () => pageLook((host.theme && host.theme()) || { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: [0.13, 0.13, 0.16] }, !!isDark());
  const boxOf = () => ({ w: els.canvas.clientWidth || 1, h: els.canvas.clientHeight || 1 });

  // ---- the picture --------------------------------------------------------------------------------------------
  function setPaper(t, look, tone) {
    const p = paperOf(scene, t, look, tone);
    if (p.key === paperKey) return;
    paperKey = p.key;
    if (p.printKey !== printKey) { printKey = p.printKey; R.setStyle({ ...p.style, background: null }); }
    else R.setStyle(p.colours);
  }
  /**
   * How much wider than the picture the frame is where the picture is what widens it: The Folding's own room at
   * least, and enough for the picture, which stands in the middle of the box, to end above the strip at its foot.
   */
  function roomWanted() {
    if (padFull > 0) return padFull;
    const { w, h } = boxOf(), foot = els.nav ? Math.max(0, h - els.nav.offsetTop + 4) : 0;
    const clear = h - 2 * foot > 40 ? Math.min(w, h) / (h - 2 * foot) : ROOM_FOLDING;
    padFull = Math.max(ROOM_FOLDING, Math.min(2, clear)) / ROOM_PAGE;
    return padFull;
  }
  /**
   * A frame of this view's asking: drawn, and the marks set down on it. (rendering: the renderer's word that it drew,
   * onDraw in ensure(), is then not acted on a second time.)
   */
  let rendering = false;
  function renderNow() {
    rendering = true;
    try { R.render(); } finally { rendering = false; }
    placeMarks();
  }
  /**
   * The page's marks at the points of the surface (marks.js), in their features' colours: set down where the renderer
   * sees them. In a frame the renderer exposed (its shutter, render3d.js) a mark is drawn over the way its point went
   * while the shutter was open, as the Surface's marks are (gl3.js, placeLabels): sharp beside a smeared sheet, it
   * would be the one thing left that is seen as a row of copies.
   */
  function placeMarks() {
    if (!els.labels) return;
    const look = lookNow();
    // (a mark behind a solid sheet is not seen, as no line is: his notes of Fri 11 Dec 2026, 22:03, "if they're
    //  behind, I shouldn't be able to see them", and 22:06, "make it, solid, no transparency")
    const behind = R && R.ok !== false && typeof R.hidden === 'function' && points.length && sheetIsSolid(scene) ? R.hidden(points.map((m) => m.p)) : null;
    let i = 0, smeared = 0;
    for (const m of points) {
      const s = R && R.ok !== false && !(behind && behind[i]) ? R.project(m.p) : null;
      const s0 = s && typeof R.projectStart === 'function' ? R.projectStart(m.p) : null;
      let el = markEls[i];
      if (!el) {
        el = document.createElement('span'); el.className = 'fig-label unf-mark';
        el._c = { order: -1, col: '', tf: '', op: '', vis: true };
        els.labels.appendChild(el); markEls[i] = el;
      }
      i++;
      const c = el._c, f = place ? place.match.get(m.cls) : -1;
      const rgb = f >= 0 && feats[f] && hexRgb(feats[f].color) ? hexRgb(feats[f].color) : m.onMirror ? look.mirror : look.ink, col = css(rgb);
      if (c.order !== m.order) { c.order = m.order; el.innerHTML = `<svg class="fig-mark" viewBox="-9 -9 18 18" width="${MARK_PX}" height="${MARK_PX}" aria-hidden="true" focusable="false"><path d="${markPath(m.order, 6.2)}"/></svg>`; c.col = ''; }
      if (c.col !== col) { c.col = col; el.firstChild.style.fill = col; }
      el.dataset.order = String(m.order); el.dataset.mirror = m.onMirror ? '1' : '0'; el.dataset.cls = String(m.cls);
      const on = !!s && Number.isFinite(s[0] + s[1]) && m.alpha > 0.02;
      if (c.vis !== on) { c.vis = on; el.style.visibility = on ? '' : 'hidden'; }
      if (!on) continue;
      const sm = s0 && s0[2] ? R3.smearOf(s[0] - s0[0], s[1] - s0[1], MARK_GLYPH) : null;
      const tf = sm
        ? `translate(${Math.round((s[0] + s0[0]) * 2) / 4}px, ${Math.round((s[1] + s0[1]) * 2) / 4}px) translate(-50%, -50%)` + sm.tf
        : `translate(${Math.round(s[0] * 4) / 4}px, ${Math.round(s[1] * 4) / 4}px) translate(-50%, -50%)`;
      if (c.tf !== tf) { c.tf = tf; el.style.transform = tf; }
      if (sm) smeared++;
      const a = sm ? m.alpha * sm.opacity : m.alpha;
      const op = a >= 0.999 ? '' : String(Math.round(a * 1000) / 1000);
      if (c.op !== op) { c.op = op; el.style.opacity = op; }
    }
    for (; i < markEls.length; i++) { const el = markEls[i]; if (el._c.vis) { el._c.vis = false; el.style.visibility = 'hidden'; } }
    marksSmeared = smeared;
  }
  /** How much of each picture shows: the sheet and its marks, and the page's own figure under them. */
  function setAlpha(g, p, marks) {
    alpha = { guest: g, page: p };
    const txt = (v) => (v >= 0.999 ? '' : String(Math.round(Math.max(0, v) * 1000) / 1000));
    const gs = txt(g), ps = txt(p), ms = txt(marks);
    if (els.canvas && els.canvas.style.opacity !== gs) els.canvas.style.opacity = gs;
    if (els.labels && els.labels.style.opacity !== ms) els.labels.style.opacity = ms;
    for (const el of els.under || []) if (el && el.style.opacity !== ps) el.style.opacity = ps;
  }
  /**
   * The renderer looks through the Surface's camera, as it stands now, and draws. force: draw even if the camera
   * has not moved (the picture has).
   */
  function syncEye(force) {
    if (!(open || closing) || !R || !scene) return;
    const cam = place && host.camera ? host.camera() : null;
    if (cam) {
      const { w, h } = boxOf(), key = cam.q.join() + '|' + cam.target.join() + '|' + cam.radius + '|' + cam.zoom + '|' + w + 'x' + h;
      if (!force && key === eyeKey) return;
      eyeKey = key;
      const e = eyeFor(place, cam, w / h, RN, state.tile);
      R.setView({ q: e.q, zoom: e.zoom }, howEye());
      R.setFrame({ center: e.center, radius: e.radius }, true);
    } else if (!force) return;
    renderNow();
  }
  /** The state as it stands, handed to the renderer, and the frame it asks for handed to the page. */
  function draw() {
    if (!scene || !R) return;
    draws++;
    const { w, h } = boxOf(), k = lineScale(w, h), look = lookNow(), ll = leadLook(place, state.w);
    const zip = place && place.carry ? smooth((state.w - 0.24) / 0.26) : 1;
    try {
      const figure = gather ? gather.at(state.g) : null;
      if (figure) host.figureAt(figure);
      if (figure && state.g < 1) {
        // (the pieces run together: the page's own figure alone)
        points = [];
        shownFrame = figure.frame;
        host.frame(shownFrame, true);
        setAlpha(0, 1);
        placeMarks();
        return;
      }
      let pos, n, own, pattern = false;
      if (state.t === 0 && state.tile > 0 && R.ok !== false) {
        pattern = true;
        const T = mapTiling(scene, state.tile);
        setPaper(0, look, 1);
        if (loaded !== T) { R.setSurface({ positions: T.pos, indices: T.tri, uv: T.uv, fade: T.fade || null, round: T.round || null }); loaded = T; } else R.updatePositions(T.pos);
        R.setLines(tilingLines(scene, state.tile, k, look));
        pos = T.pos; n = T.pos.length / 3; own = T.frame;
      } else {
        if (state.w < 1) mapLead(scene, place, state.w); else mapUnfold(scene, state.t);
        setPaper(state.w < 1 ? 1 : state.t, look, ll.tone);
        // (uv: every vertex's point of the paper, where the print is read)
        // (fade: a funnel's collar, which pales vertex by vertex: unfold-hyp.js)
        if (loaded !== scene) { R.setSurface({ positions: scene.pos, indices: scene.M.tri, uv: scene.M.xy, fade: scene.M.fade || null }); loaded = scene; } else R.updatePositions(scene.pos);
        const lines = unfoldLines(scene, k, look);
        if (zip < 1) {
          // The plate has the same mirror, but no zip yet. Let that seam appear as
          // the pouch turns over, without interrupting the mirror all round it.
          for (const l of lines) if (scene.edges.some((e) => !e.mirror && e.out === l.points)) l.alpha = zip;
        }
        if (state.w < 1 && place && place.sets && scene.hyp && scene.hyp.handle) {
          // Fade the cut seams in smoothly as the page's handle surface morphs into Unfold's closed ball.
          const la = smooth((state.w - 0.35) / 0.65);
          for (const l of lines) l.alpha = (l.alpha === undefined ? 1 : l.alpha) * la;
        }
        R.setLines(lines);
        pos = scene.pos; n = scene.n; own = scene.frame;
      }
      points = unfoldPoints(scene);
      if (place) {
        // (the room round the picture comes in with the first leg: on the page's figure the frame is the page's own;
        // over the pattern the eye backs away along one line: unfold.js, "the eye over the pattern")
        shownFrame = pattern ? frameOverPattern(scene, place, roomWanted(), state.tile) : frameFor(place, pos, n, 1 + (roomWanted() - 1) * smooth(state.w));
        if (host.frame) host.frame(shownFrame, ll.page > 0);
      } else if (own) { shownFrame = null; R.setFrame(own, false); }
      // The plate's mark stands a little beyond the tip. Hand it over with the zip
      // so the sheet's own mark, on the tip itself, does not make a double image.
      setAlpha(ll.guest, ll.page, ll.guest * zip);
      syncEye(true);
    } catch (e) { if (typeof console !== 'undefined') console.error('Unfold: drawing ' + id, e); }
  }
  /** The tile as the labels name it: flat, or, of a surface of the sphere, on the globe. */
  const tileWords = () => (scene && scene.hyp && scene.hyp.round ? 'tile on the globe' : 'flat tile');
  /** What is being done, for a screen reader (nothing of it is seen: the page's rule since Zip it up lost its words). */
  function say() {
    if (!els.cap || !scene) return;
    const at = stopOf(lay, timeline.get());
    let text = state.w < 1 ? '' : wordsAt(scene, state);
    if (!text) text = at === 'surface' ? 'The surface.' : at === 'tile' ? (scene.duration > 0 ? 'The ' + tileWords() + '.' : 'The tile, which is the surface.') : at === 'pattern' ? 'The pattern.' : state.w < 1 ? '' : state.t === 1 ? 'The surface, as a ' + scene.group.shape + '.' : '';
    if (R && R.ok === false) text = 'This device does not draw it. ' + text;
    if (els.cap.textContent !== text) els.cap.textContent = text;
  }

  // ---- the journey's transport (The Folding's app.js, for these two keys) -----------------------------------------
  const restLead = () => { const j = timeline.get(); return j <= AT_STOP ? 'pattern' : j >= 1 - AT_STOP ? 'surface' : lead; };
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
    const onFold = j < a - AT_STOP;
    attr(els.next, 'data-state', nextPlays ? 'pause' : onFold ? 'unfold' : 'tile');
    attr(els.next, 'data-quiet', !els.fold || solid === 'pattern' ? null : '');   // (alone, it is the solid key)
    const nextSays = nextPlays ? 'Pause' : onFold ? 'Unfold the surface into its ' + tileWords() + (flag('unfold.through') ? ', and then make the copies of the tile: the pattern' : '') : j >= 1 - AT_STOP ? 'Tile again: make the copies of the tile once more' : 'Tile: make the copies of the tile, the pattern';
    attr(els.next, 'aria-label', nextSays); attr(els.next, 'title', nextPlays ? 'Pause' : onFold ? 'Unfold' : j >= 1 - AT_STOP ? 'Tile again' : 'Tile');
    els.root.dataset.playing = playing ? '1' : '0';
    els.root.dataset.stop = stopOf(lay, j) || '';
  }
  function applyJourney(j) {
    const now = stateWithLead(L, j), part = gather ? gather.seconds / (gather.seconds + leadSecondsOf(place)) : 0;
    state.t = now.t; state.tile = now.tile;
    state.g = part > 0 ? Math.min(1, now.w / part) : 1; state.w = part > 0 ? Math.max(0, (now.w - part) / (1 - part)) : now.w;
    draw();
    syncTransport();
  }
  function onJourney(j) {
    applyJourney(j);
    if (timeline.isPlaying()) { wasPlaying = true; if (onFrame && inFrame) onFrame(frameT); }
  }
  function rest() {
    if (wasPlaying) { wasPlaying = false; if (onIdle) onIdle(); }
    say();
    onChange();
  }
  function startLeg(target, gather = 1) {
    stopSpin(false);
    const j = timeline.get();
    if (Math.abs(target - j) < 1e-9) return false;
    if (still()) { timeline.set(target); onJourney(target); return false; }
    timeline.setDuration(Math.max(0.2, segmentSeconds(lay, j, target, gather)) / Math.abs(target - j));
    leg = target;
    plays++;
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
      if (startLeg(nx.j, nx.gather)) { syncTransport(); return; }
    }
    going = null; leg = null;
    syncTransport();
    rest();
  }
  function playRoute(pts, toward) { route = pts.slice(); going = toward; lead = toward; stepRoute(); }
  function afterPlay() {
    if (!timeline || timeline.isPlaying()) return;
    if (leg !== null && Math.abs(timeline.get() - leg) < 1e-9) { stepRoute(); return; }
    route = []; going = null; leg = null;
    syncTransport();
    rest();
  }
  /** Stop where it is: a leg under way, or (`wasResting`) the rest at the tile, which cancelHold has just ended. */
  function pausePlay(wasResting = false) {
    route = [];
    if (timeline.isPlaying()) { timeline.stop(); return; }
    if (wasResting) { going = null; leg = null; syncTransport(); rest(); }
  }
  function playToward(dir) {
    if (!timeline || !lay) return;
    cancelHold();
    const j = timeline.get(), a = lay.a;
    if (dir === 'surface') {
      if (j <= AT_STOP) return;
      const pts = [];
      if (j > a + AT_STOP) pts.push({ j: a, gather: scene.duration > 0 ? GATHER : KALEIDO_GATHER });
      if (a > 0) pts.push({ j: 0, gather: 1 });
      playRoute(pts, 'surface');
      return;
    }
    // (from the surface: on through the tile to the pattern, with a rest at the tile where the surface was cut)
    playRoute(routeToPattern(lay, j, !!flag('unfold.through') && !still(), scene.duration > 0), 'pattern');
  }
  const toggle = () => { if (!timeline) return; const wasResting = cancelHold(); if (timeline.isPlaying() || wasResting) pausePlay(wasResting); else playToward(restLead()); };
  /** A wait is over before its time: the one before the first play, or the rest at the tile (then true: the route
   *  that was to go on is dropped, and the caller says what happens instead). */
  function cancelHold() {
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; }
    if (!resting) return false;
    resting = false; route = [];
    return true;
  }
  function setJourney(j) {
    stopSpin(false);
    cancelHold();
    route = []; going = null; leg = null;
    timeline.set(Math.max(0, Math.min(1, Number(j) || 0)));
    applyJourney(timeline.get());
    rest();
  }

  // ---- the parts, made when the view is first opened ---------------------------------------------------------------
  function ensure() {
    if (R) return;
    // (no layer of labels for the renderer: the points carry the page's marks, set down by placeMarks)
    const coarse = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    R = createRenderer(els.canvas, { labelLayer: null, fast: coarse, shutter: pageShutter });
    if (typeof R.setTurn === 'function') R.setTurn(pictureDue);
    // (a frame the renderer draws of its own accord, the still that follows a motion: the marks go sharp with it)
    if (typeof R.onDraw === 'function') R.onDraw(() => { if (!rendering && (open || closing)) placeMarks(); });
    const surfaceEl = (els.under || [])[0];
    if (surfaceEl && typeof surfaceEl.addEventListener === 'function') {
      const lift = (ev) => hands.delete(ev.pointerId);
      surfaceEl.addEventListener('pointerdown', (ev) => { if (open) hands.add(ev.pointerId); }, { passive: true });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) surfaceEl.addEventListener(type, lift, { passive: true });
      surfaceEl.addEventListener('wheel', () => { if (open) wheelAt = performance.now(); }, { passive: true });
      if (typeof window !== 'undefined') window.addEventListener('blur', () => hands.clear());
    }
    let paceSeq = 0;
    const paceIds = new Map();
    timeline = createTimeline({
      slider: els.range, button: null, keyTarget: null,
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
    els.scrub.addEventListener('pointerdown', () => { if (cancelHold()) { going = null; leg = null; syncTransport(); } });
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
      if (cancelHold()) { going = null; leg = null; }
      if (going === 'surface' && timeline.isPlaying()) { pausePlay(); return; }
      if (timeline.get() <= AT_STOP) { emitUnfNoop('unf-fold', 'at-surface'); return; }
      playToward('surface');
    });
    els.next.addEventListener('click', () => {
      const wasResting = cancelHold();
      if (R && R.ok === false) { emitUnfNoop('unf-next', 'renderer-unavailable'); return; }
      if (going === 'pattern' && (timeline.isPlaying() || wasResting)) pausePlay(wasResting);
      else playToward('pattern');
    });
    help = createHelp(els.help, els.pop);
    // (the box changed its size: the renderer's canvas with it, and the room the strip asks for)
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (!open) return; padFull = 0; R.resize(); draw(); }).observe(els.canvas);
    // Fallback damped quaternion flick inertia (RUN_TAU = 500 ms) when Unfold owns pointer input directly (!place).
    if (els.canvas && typeof els.canvas.addEventListener === 'function') {
      els.canvas.addEventListener('pointerdown', (ev) => {
        if (!open || place || !R || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
        const wasFast = spin.speed() > SPIN_CATCH;
        stopSpin(true);
        dragPts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY, soft: ev.pointerType === 'touch', pen: ev.pointerType === 'pen' });
        const v = R.getView();
        if (v && v.q) turner.set(v.q);
        if (dragPts.size === 1) {
          dragMoved = 0; dragCrossed = false; dragCaught = wasFast;
          const t = performance.now(), s = stampOf(ev);
          dragLastDead = { x: ev.clientX, y: ev.clientY, t, s };
          dragTrail = [dragLastDead];
        } else {
          dragTrail = []; dragMoved = 99; dragCaught = false;
        }
      });
      els.canvas.addEventListener('pointermove', (ev) => {
        if (!open || place || !R) return;
        const p = dragPts.get(ev.pointerId);
        if (!p) return;
        const dx = ev.clientX - p.x, dy = ev.clientY - p.y;
        p.x = ev.clientX; p.y = ev.clientY;
        if (dragPts.size === 1) {
          if (p.pen) dragMoved = Math.max(dragMoved, Math.abs(p.x - p.x0) + Math.abs(p.y - p.y0));
          else dragMoved += Math.abs(dx) + Math.abs(dy);
          if (dragMoved <= 5) {
            dragLastDead = { x: p.x, y: p.y, t: performance.now(), s: stampOf(ev) };
            R.setView({ q: turner.q });
            return;
          }
          if (!dragCrossed) { dragCrossed = true; dragTrail = dragLastDead ? [dragLastDead] : []; }
          const t = performance.now();
          dragTrail.push({ x: p.x, y: p.y, t, s: stampOf(ev) });
          while (dragTrail.length > 2 && t - dragTrail[0].t > 120) dragTrail.shift();
          turner.turn(dx * SPIN_TURN, dy * SPIN_TURN, t);
          R.setView({ q: turner.q }, 'move');
        } else if (dragPts.size >= 2) {
          dragMoved = 99;
          R.setView({ q: turner.q });
        }
      });
      const onDragEnd = (ev) => {
        const p = dragPts.get(ev.pointerId);
        if (!p) return;
        dragPts.delete(ev.pointerId);
        if (!open || place || !R) { dragPts.clear(); dragTrail = []; return; }
        if (dragPts.size === 1) {
          dragTrail = [];
          const v = R.getView();
          if (v && v.q) turner.set(v.q);
          return;
        }
        if (dragPts.size !== 0) return;
        if (dragMoved <= 5) {
          if (dragCaught && ev.type === 'pointerup') R.setView({ q: turner.q });
          return;
        }
        if (ev.type === 'pointerup') {
          R.setView({ q: turner.q });
          const fv = flingVelocity(dragTrail, stampOf(ev), { isPen: !!p.pen });
          if (fv) startSpin(fv.vx, fv.vy, SPIN_TURN);
        }
      };
      els.canvas.addEventListener('pointerup', onDragEnd);
      els.canvas.addEventListener('pointercancel', onDragEnd);
      els.canvas.addEventListener('wheel', () => { if (open && !place) stopSpin(true); }, { passive: true });
    }
    // (the keyboard, while it is on the strip: on the picture it is the Surface's own, and so is every pointer)
    els.root.addEventListener('keydown', (ev) => {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      const onButton = ev.target && typeof ev.target.closest === 'function' && ev.target.closest('button');
      if (ev.key === 'Escape') { api.close(); ev.preventDefault(); ev.stopPropagation(); }
      else if (ev.target === els.range) return;                               // (the scrubber's own keys: timeline.js)
      else if (ev.key === ' ' || ev.key === 'Spacebar') { if (onButton) return; if (!ev.repeat) toggle(); ev.preventDefault(); ev.stopPropagation(); }
      else if (ev.key === 'ArrowRight') { playToward('pattern'); ev.preventDefault(); ev.stopPropagation(); }
      else if (ev.key === 'ArrowLeft') { playToward('surface'); ev.preventDefault(); ev.stopPropagation(); }
      else if ((ev.key === '+' || ev.key === '=') && host.zoomBy) { host.zoomBy(1.2); ev.preventDefault(); ev.stopPropagation(); }
      else if ((ev.key === '-' || ev.key === '_') && host.zoomBy) { host.zoomBy(1 / 1.2); ev.preventDefault(); ev.stopPropagation(); }
      else if (ev.key === '0' && host.resetView) { jumpNext = true; host.resetView(); ev.preventDefault(); ev.stopPropagation(); }
    }, true);
  }
  /**
   * The view is shut: its picture gives way to the page's own figure, which comes up as it goes (shut part-way
   * through, one picture would else take the other's place at a stroke). The strip goes at once. The picture still
   * follows the camera while it fades, as the stage eases back to the frame of its figure.
   */
  function giveBack(now) {
    const under = (els.under || []).filter(Boolean), mine = [els.canvas, els.labels];
    const done = () => { endFade = null; closing = false; if (open) return; els.root.hidden = true; delete els.root.dataset.closing; for (const el of mine) if (el) el.style.opacity = ''; alpha = { guest: 1, page: 1 }; };
    closing = true;
    els.root.dataset.closing = '1';
    endFade = fade([{ els: mine, from: alpha.guest, to: 0 }, { els: under, from: alpha.page, to: 1 }], now || still() || alpha.guest < 0.02 ? 0 : SHUT_MS, done);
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
      const next = scene && id === key ? scene : buildUnfold(key);
      if (!next) return false;
      ensure();
      stopSpin(false);
      dragPts.clear(); dragTrail = [];
      cancelHold();
      if (timeline.isPlaying()) pausePlay();
      if (endFade) { endFade(); endFade = null; }
      closing = false; delete els.root.dataset.closing;
      scene = next; id = key; back = from;
      // where The Folding's coordinates lie on the figure in the stage (none: a device whose stage draws nothing)
      if (gather) { gather = null; host.figureAt(null); }
      const fig = host.figure ? host.figure() : null, fades = (p) => p.kind === 'fade' && !p.sets && !p.exact;
      feats = (fig && fig.feats) || [];
      place = fig && fig.pose && host.camera && host.camera() ? placeOnFigure(scene, fig) : null;
      // (a figure that no motion takes to the sheet, in pieces or with its points where a cut left them, comes together first)
      if (place && fades(place) && host.gather) {
        const g = host.gather(), whole = g ? placeOnFigure(scene, { pose: g.pose, feats }) : null;
        if (whole && !fades(whole)) { place = whole; gather = g; }
      }
      L = layoutOf(scene, leadSecondsOf(place) + (gather ? gather.seconds : 0));
      lay = L.lay;
      timeline.setStops(L.stops);
      els.scrub.style.setProperty('--a', String(lay.a));
      els.root.dataset.fold = scene.group.fold;
      els.root.dataset.geo = scene.hyp ? scene.hyp.geo || 'h' : 'e';         // (the note's words: a flat surface, a hyperbolic one, or one of the sphere)
      els.root.dataset.far = scene.cones.some((c) => c.ideal) ? '1' : '0';   // (and a paragraph more where the surface has a point at infinity)
      els.root.dataset.open = scene.hyp && (scene.hyp.open || scene.hyp.funnels) ? '1' : '0';   // (or runs on without end: a rosette, a frieze, a funnel)
      els.root.dataset.lead = place ? place.kind : 'none';
      els.range.setAttribute('aria-label', 'From the surface, through its ' + tileWords() + ', to the pattern');
      els.root.hidden = false; open = true;
      if (els.host) els.host.dataset.guest = 'unf';
      if (els.bar) els.bar.dataset.guest = 'unf';                             // (the bar under the picture: its scissors stand aside, page.css)
      if (els.key) els.key.setAttribute('aria-pressed', 'true');
      padFull = 0;
      R.resize();
      loaded = null; paperKey = ''; printKey = ''; eyeKey = '';
      R.setMarkers([]);
      route = []; going = null; leg = null; lead = 'pattern';
      const j0 = at === null || at === undefined || !Number.isFinite(Number(at)) ? 0 : Math.max(0, Math.min(1, Number(at)));
      timeline.set(j0);
      applyJourney(timeline.get());
      say();
      onChange();
      focusQuiet(els.next);
      if ((at === null || at === undefined) && !still() && R.ok !== false) holdTimer = setTimeout(() => { holdTimer = 0; if (open && !timeline.isPlaying() && timeline.get() <= AT_STOP) playToward('pattern'); }, holdLeft(performance.now() - asked));
      return true;
    },
    close({ focus = true, now = false } = {}) {
      if (!open) return;
      stopSpin(false);
      dragPts.clear(); dragTrail = [];
      cancelHold();
      if (timeline.isPlaying()) pausePlay();
      route = []; going = null; leg = null;
      if (help) help.close();
      wasPlaying = false;
      if (onIdle) onIdle();
      open = false;
      if (els.host && els.host.dataset.guest === 'unf') delete els.host.dataset.guest;
      if (els.bar && els.bar.dataset.guest === 'unf') delete els.bar.dataset.guest;
      if (els.key) els.key.setAttribute('aria-pressed', 'false');
      giveBack(now);
      shownFrame = null;
      if (gather) { gather = null; host.figureAt(null); }
      if (host.frame) host.frame(null, true);
      onChange();
      if (focus) focusQuiet(back);
    },
    isOpen: () => open,
    /** Where the scrubber stands, 0 .. 1 (0 the page's figure, 1 the pattern). */
    pos: () => (timeline ? timeline.get() : 0),
    /** Is a play under way (the address waits for it to rest)? */
    busy: () => !!(timeline && (timeline.isPlaying() || route.length || holdTimer)),
    to(j) { if (open) setJourney(j); },
    play(dir) { if (open) playToward(dir === 'surface' ? 'surface' : 'pattern'); },
    pause() { if (!open) return; const wasResting = cancelHold(); if (timeline.isPlaying() || wasResting) pausePlay(wasResting); },
    /** The Surface's camera moved (a hand turned it, its zoom, its round arrow): the picture follows. */
    eye() { syncEye(false); },
    /** The renderer's word on the frame it shows, or is about to draw: was it exposed, with how many moments, how far apart (render3d.js, R.blurInfo). */
    blurInfo() { return R && typeof R.blurInfo === 'function' ? R.blurInfo() : null; },
    /** The page turned to night or to day: the sheet, the lines and the marks follow. */
    theme() { if (open && scene) { paperKey = ''; draw(); } },
    /** For the checks: where it stands and what it shows. */
    state() {
      if (!scene || !lay || !timeline) return { open, id: '' };
      const j = timeline.get(), T = scene.tiling, box = boxOf();
      const marks = markEls.filter((el) => el._c.vis).map((el) => { const r = el.getBoundingClientRect(), c = els.canvas.getBoundingClientRect(); return { order: Number(el.dataset.order), mirror: el.dataset.mirror === '1', cls: Number(el.dataset.cls), alpha: el.style.opacity === '' ? 1 : Number(el.style.opacity), x: r.left + r.width / 2 - c.left, y: r.top + r.height / 2 - c.top, fill: el.firstChild ? el.firstChild.style.fill : '' }; });
      const word = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
      return {
        open, id, j, t: state.t, tile: state.tile, w: state.w, a: lay.a, lam: L.lam, lead: place ? place.kind : 'none', fit: place ? place.err : 0, stop: stopOf(lay, j), playing: timeline.isPlaying(), holding: !!holdTimer, resting, through: !!flag('unfold.through'), going, plays, draws,
        fold: els.fold ? word(els.fold.dataset.state) : '', next: word(els.next.dataset.state),
        foldOff: els.fold ? !!els.fold.disabled : true, foldQuiet: els.fold ? els.fold.hasAttribute('data-quiet') : true, nextQuiet: els.next.hasAttribute('data-quiet'),
        shape: scene.group.shape, foldType: scene.group.fold, seconds: lay.seconds, foldSeconds: lay.fold, tileSeconds: lay.tile, leadSeconds: leadSecondsOf(place), leadExact: !!(place && place.exact), gather: gather ? state.g : 1, gatherSeconds: gather ? gather.seconds : 0,
        print: scene.print ? scene.print.kind : '', nonFinite: scene.nonFinite, vertices: scene.n,
        edges: scene.edges.length, mirrors: scene.edges.filter((e) => e.mirror).length, cones: scene.cones.length,
        copies: T ? T.copies.length : 0, shown: T && state.t === 0 && state.tile > 0 ? T.shown : 0, layers: T ? T.layers : 0,
        frameRadius: R && loaded && loaded.frame ? loaded.frame.radius : 0, tileRadius: T ? T.radius : 0,
        frame: shownFrame ? { c: shownFrame.c.slice(), r: shownFrame.r } : null, home: place ? { c: place.home.c.slice(), r: place.home.r } : null, room: padFull,
        guest: alpha.guest, page: alpha.page, box: [box.w, box.h],
        marks, labels: marks.map((m) => ({ text: (m.mirror ? '∗' : '') + m.order, alpha: m.alpha })),
        ticks: els.scrub ? [...els.scrub.querySelectorAll('[data-ticks] > i')].map((i) => ({ at: parseFloat(i.style.left) / 100, label: i.dataset.label || '', main: i.dataset.main || '' })) : [],
        words: els.cap ? els.cap.textContent : '', drawn: !!(R && R.ok !== false), still: still(), dark: !!isDark(), help: !!(help && help.isOpen()), closing,
        // (solid: the sheet lets nothing show through it; stats.solid: the renderer drew it so, the nearest sheet alone, and sorted nothing; marksOf: the marks the surface has, seen or behind the sheet)
        solid: sheetIsSolid(scene), marksOf: points.length,
        view: R ? R.getView() : null, stats: R && R.stats ? { triangles: R.stats.triangles, vertices: R.stats.vertices, frames: R.stats.frames, printUploads: R.stats.printUploads, solid: !!R.stats.solid, sortMs: R.stats.sortMs || 0, moments: R.stats.moments || 0, cpuMs: R.stats.cpuMs || 0 } : null,
        // (blur: the shutter's word on the frame shown: render3d.js, R.blurInfo; marksSmeared: the marks that frame drew over their ways)
        blur: R && typeof R.blurInfo === 'function' ? R.blurInfo() : null, marksSmeared,
      };
    },
    /** For the checks: where the renderer sees a point of The Folding's world, and where the world's point it lies on is. */
    probe(p) { return { screen: R ? R.project(p) : null, world: place ? place.toWorld(p) : null }; },
  };
  return api;
}
