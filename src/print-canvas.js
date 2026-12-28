// print-canvas.js: what the prints with a canvas of their own under the pattern's marks share: the Clocks and the
// Scrolls (clocks-view.js) and what he drew (draw-view.js). The frame's time, the picture's size and its frame against
// the piece's, the ground behind the canvas, and the exposure of a sphere that turns.

import { invIso } from './tc-group.js';
import { tcViewInto } from './tc-kernel.js';
import { radialTravelPx, softEnd } from './exposure.js';
import { planDrawSphereShutter } from './plan-draw.js';
import { nowMs } from './browser.js';

export const onH = (q) => [q[0], q[1], Math.sqrt(1 + q[0] * q[0] + q[1] * q[1])];
export const fix0 = (kind, q) => (kind === 'H' ? onH(q) : q);

// (the frame's own time, the same for everything drawn in it, so that the colour moves on by one frame's worth at
// every frame however long the frame's work took: his note of Fri 11 Dec 2026, 11:48, "visible jerkiness")
const onTimeline = () => typeof document !== 'undefined' && !!document.timeline && typeof document.timeline.currentTime === 'number';
export const clock = () => (onTimeline() ? document.timeline.currentTime : nowMs());
/**
 * Whether a picture made at `at` (its clock()) is of this very frame. A print with a loop of its own asks it of the pane's last
 * picture, and draws nothing over that one. The pane's of the frame before is no picture of this frame: the page's loop can run
 * after the print's, and a print that left out the next one stood still for it (n-1212-195919, the end of a zoom).
 */
export const inThisFrame = (at) => (onTimeline() ? clock() === at : Math.abs(clock() - at) < 4);

/** Cached computed background colour lookup behind a canvas parent chain. */
function createGroundBehind(canvas) {
  const grounds = {};
  const rgbs = {};
  return {
    get(dark) {
      const k = dark ? 'd' : 'l';
      if (grounds[k] === undefined) {
        let c = '';
        if (typeof getComputedStyle === 'function') {
          for (let el = canvas.parentElement; el && !c; el = el.parentElement) {
            const b = getComputedStyle(el).backgroundColor;
            if (b && b !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(b)) c = b;
          }
        }
        grounds[k] = c;
        const m = c.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/);
        rgbs[k] = m ? [+m[1], +m[2], +m[3]] : null;
      }
      return grounds[k];
    },
    rgb(dark) {
      this.get(dark);
      return rgbs[dark ? 'd' : 'l'];
    },
    clear() {
      for (const k of Object.keys(grounds)) delete grounds[k];
      for (const k of Object.keys(rgbs)) delete rgbs[k];
    },
  };
}
/** That ground (printStage, groundBehind) over a picture of W by H css pixels. false: none is known, and nothing is laid. */
export function layGround(g, ground, { W, H }) {
  if (!ground) return false;
  g.fillStyle = ground; g.fillRect(0, 0, W, H);
  return true;
}

/** How long the pane may keep a print in its own exposed picture (ms) before the print asks it for its sharp one. */
export const BAKED_MOST = 220;
/**
 * What a print asks of the page round it, on its canvas `canvas`, with a view's `deps` (createClocksView has what they are).
 *   paneSize()                     the picture's size, css pixels: { W, H }
 *   isDark()                       the theme
 *   groundBehind(dark), groundRgb(dark)   the colour that shows behind the canvas (the page's own ground), found once for each of
 *                                  the two themes: css text, '' where none is known, and its three bytes, or null
 *   forgetGround()                 it is looked for anew
 *   reqTick(fn), cancelTick(id)    the frames of the print's own loop, asked for as the page's loop asks for its own
 *                                  (requestFrame of ahead.js, which tells the meters of every beat), or of the browser
 */
export function printStage(deps, canvas) {
  const grounds = createGroundBehind(canvas);
  return {
    // The canvas exactly overlays the pattern. Use the pane's cached size once for both clear
    // and prepare, avoiding layout reads after resizing the backing canvas.
    paneSize: () => {
      const disc = deps.getDisc(), rect = disc && disc.rect();
      return rect ? { W: Math.round(rect.width), H: Math.round(rect.height) } : { W: 0, H: 0 };
    },
    isDark: () => (deps.dark ? !!deps.dark() : true),
    groundBehind: (dark) => grounds.get(dark), groundRgb: (dark) => grounds.rgb(dark), forgetGround: () => grounds.clear(),
    reqTick: (fn) => (typeof deps.requestFrame === 'function' ? deps.requestFrame(fn) : requestAnimationFrame(fn)),
    cancelTick: (id) => (typeof deps.cancelFrame === 'function' ? deps.cancelFrame(id) : cancelAnimationFrame(id)),
  };
}
/** The canvas `cv` (null: a new one) at this size; it is emptied only where it had another. */
export const sized = (cv, w, h) => { const c = cv || document.createElement('canvas'); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } return c; };
/**
 * `forget()` is called where the picture on the 2D canvas `cv` is gone: with the browser's graphics process, which a phone ends for a page that was put away, all such pictures go, and each canvas comes back empty a moment later, by itself.
 * Who keeps one lays it anew then. (Until Mon 28 Dec 2026 a drawing had lost its strokes after that, and the Clocks on a ball or a strip their empty parts and their outlines, until something moved.) → cv
 */
export const whenEmptied = (cv, forget) => { cv?.addEventListener?.('contextrestored', () => forget()); return cv; };
/** A canvas emptied, whatever its context was set to. */
export function wipe(cv) { const g = cv.getContext('2d'); g.save(); g.resetTransform(); g.clearRect(0, 0, cv.width, cv.height); g.restore(); }

/**
 * The picture's frame against the piece's: { toPicM (a point of the piece's frame to the picture), toPieceM }, or null.
 * `deps`: a view's, for rawToPiece and foldedToPiece (createClocksView has what they are); `tc`: the assignment's plan.
 */
export function pieceFrames(deps, m, base, tc) {
  if (m.kind === 'H') {
    const T = tc ? tcViewInto(tc, deps.rawToPiece(m, base), m.st) : deps.foldedToPiece(m, base);
    return T ? { toPicM: invIso('H', T), toPieceM: T } : null;
  }
  const V = m.st.view;
  return { toPicM: V, toPieceM: invIso(m.kind === 'S' ? 'S' : 'E', V) };
}
/**
 * Where the chart's own middle stands on the screen, css pixels: a part of the picture that a print keeps, as its size, its zoom and its view are. It moves
 * while those stay: the picture alone on the whole screen stands in the middle of the window, and else in that of the room beside the controls.
 */
export const chartMiddle = (disc) => (typeof disc.cx === 'function' ? [disc.cx(), disc.cy()] : [0, 0]);
/** Where the page's deep camera stands (disc.deep()), as part of a picture's key; '' where it is not on. */
export const deepKey = (d) => (d ? `d${d.mode}_${d.logZ.toFixed(4)}_${d.h0Px.toFixed(1)}_${d.nx.toFixed(4)}_${d.ny.toFixed(4)}` : '');

/**
 * The step that the picture of a ball made, for the shutter of a print with a canvas of its own (clocks-shutter-gl.js), over the `open`
 * seconds of `motion` that are exposed, in a pane of W by H: the ball's turn or the sheet's slide, and a zoom beside it, about the chart's
 * middle. → what that shutter is told, `travel`, how far the picture went, CSS px, and `why`, where it has none. Until Thu 24 Dec 2026 a zoom had
 * no exposure here, or had that of the turn alone which brings the place under the pointer back there, so that the one place that stood still was smeared.
 * The ball itself turned on a sheet (`sheet`: which, and how far slid) has one since Sat 26 Dec 2026, the slide and the zoom of the step with it.
 * A hand that takes the whole ball along (place-hand.js) is told as a zoom about a place far off (exposure.js, SLIDE_AS_ZOOM): here that is a slide
 * like a sheet's, on every chart. Beside a turn that goes farther it is left out, for the shutter knows one of the two.
 */
export function stepOnBall(chart, G, motion, open, W, H) {
  const plan = planDrawSphereShutter(chart), om = motion.omega, w = om && om.radPerSec > 0 ? om.radPerSec : 0, [ax, ay] = motion.zoomAbout || [0, 0], along = !!(ax || ay);
  const step1 = motion.zoomLog ? motion.zoomLog * (motion.step > 1e-6 ? Math.min(1, open / motion.step) : 1) : 0, grown = along ? 0 : step1;
  const whole = [ax, ay].map((v) => v * Math.expm1(-step1)), far = Math.hypot(...whole);
  if (along && far >= w * open * G.Rpx) return { mode: 2, axis: null, angle: 0, slide: whole, grown: 0, sheet: null, zoomPx: 0, travel: far, why: '' };
  const zoomPx = grown ? radialTravelPx(grown, plan.span === 'S' ? Infinity : G.Rpx, G.cx, G.cy, W, H) : 0;
  const step = { mode: plan.mode, axis: null, angle: 0, slide: null, grown, sheet: null, zoomPx, travel: zoomPx, why: '' }, angle = w * open, axis = w > 1e-9 ? [om.wx / w, om.wy / w, om.wz / w] : null;
  if (plan.slides) {
    const v = motion.peirceVel, ball = angle * G.originScale, slide = v ? [G.S * v[0] * open, -G.S * v[1] * open] : [0, 0], travel = zoomPx + Math.hypot(slide[0], slide[1]);
    // (two fingers that part turn a little too, by a third of a degree a picture: a turn that nobody sees is left out, for the slide alone is the cheaper to expose)
    if (ball > LEAST_TURN_PX) return Object.assign(step, { mode: plan.turned, axis, angle, slide, travel: travel + ball, sheet: { chart: G.chartId, pan: [G.ox, G.oy] } });
    if (!(v || grown || ball)) step.why = 'no slide';
    return Object.assign(step, { slide, travel: Math.max(travel, ball) });
  }
  if (axis) Object.assign(step, { axis, angle, travel: zoomPx + angle * (plan.span === 'R' ? G.Rpx : plan.span === 'halfR' ? G.Rpx * 0.5 : G.S) });
  else if (!grown) step.why = 'no turn';
  return step;
}
/** How far the middle of a sheet goes in a turn of the ball, CSS px a picture, before that turn is exposed beside a slide. */
const LEAST_TURN_PX = 1.5;

/**
 * A sphere that moved in a frame, as the prints' shutter (clocks-shutter-gl.js, blur) is to expose it. `o`: what the
 * shutter is given, with the picture's size (W, H), the chart's `mode` (plan-draw.js, planDrawSphereShutter) and the
 * whole way of the exposure (stepOnBall: the turn's axis and angle, or Peirce's slide, and a zoom); its geom, taps and soft are filled in here
 * and the way is cut to what is exposed. `G`: the chart's geometry (disc.sphereGeom()); `travel`: how far the way is on
 * the screen, css px, a pixel and a half at least; `stepBefore`: the travel of the step before it.
 */
export function exposeSphere(o, G, motion, travel, stepBefore) {
  const { mode, slide } = o;
  // (the blur comes on by degrees, as the pane's does: none at a pixel and a half of travel, all of it from three on)
  const ramp = Math.min(1, (travel - 1.5) / 1.5);
  // (the exposure's soft end, as the rule asks at this step, this shutter setting and this picture's size)
  const frames = motion.shutter >= 0 ? motion.shutter : motion.open / (motion.frameT > 0 ? motion.frameT : 1 / 60);
  o.soft = softEnd(travel, frames, stepBefore, Math.min(o.W, o.H));
  // (a turn goes farther toward the edge of these two charts than it is said to, and toward a knot of a sheet; a zoom's way is the farthest place's already)
  const zoomPx = o.zoomPx || 0, most = zoomPx + (travel - zoomPx) * (mode === 1 ? 0.5 * (1 + (G.rVis || 1) ** 2) : mode === 3 || o.sheet ? 2 : 1);
  o.taps = Math.max(6, Math.min(96, Math.ceil((most * ramp * (1 + o.soft)) / 0.75)));
  o.geom = [G.cx, G.cy, (mode === 0 || mode === 3 || mode === 4) ? G.Rpx : G.S];
  o.angle *= ramp;
  o.grown = (o.grown || 0) * ramp;
  if (slide) { slide[0] *= ramp; slide[1] *= ramp; }
  return o;
}
