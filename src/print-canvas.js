// print-canvas.js: what the prints with a canvas of their own under the pattern's marks share: the Clocks and the
// Scrolls (clocks-view.js) and what he drew (draw-view.js). The frame's time, the picture's size and its frame against
// the piece's, the ground behind the canvas, and the exposure of a sphere that turns.

import { invIso } from './tc-group.js';
import { tcViewInto } from './tc-kernel.js';
import { softEnd } from './exposure.js';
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
/** A canvas emptied, whatever its context was set to. */
export function wipe(cv) { const g = cv.getContext('2d'); g.save(); g.resetTransform(); g.clearRect(0, 0, cv.width, cv.height); g.restore(); }

/**
 * The picture's frame against the piece's: { toPicM (a point of the piece's frame to the picture), toPieceM }, or null.
 * `deps`: a view's, for rawToPiece and foldedToPiece (createClocksView has what they are); `tc`: the assignment's plan.
 */
export function pieceFrames(deps, m, base, tc) {
  if (m.kind === 'H') {
    const T = tc ? tcViewInto(tc, deps.rawToPiece(m, base)) : deps.foldedToPiece(m, base);
    return T ? { toPicM: invIso('H', T), toPieceM: T } : null;
  }
  const V = m.st.view;
  return { toPicM: V, toPieceM: invIso(m.kind === 'S' ? 'S' : 'E', V) };
}
/** Where the page's deep camera stands (disc.deep()), as part of a picture's key; '' where it is not on. */
export const deepKey = (d) => (d ? `d${d.mode}_${d.logZ.toFixed(4)}_${d.h0Px.toFixed(1)}_${d.nx.toFixed(4)}_${d.ny.toFixed(4)}` : '');

/**
 * A sphere that moved in a frame, as the prints' shutter (clocks-shutter-gl.js, blur) is to expose it. `o`: what the
 * shutter is given, with the picture's size (W, H), the chart's `mode` (plan-draw.js, planDrawSphereShutter) and the
 * whole way of the exposure (the turn's axis and angle, or Peirce's slide); its geom, taps and soft are filled in here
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
  const most = mode === 1 ? travel * 0.5 * (1 + (G.rVis || 1) ** 2) : (mode === 3 ? 2 * travel : travel);
  o.taps = Math.max(6, Math.min(96, Math.ceil((most * ramp * (1 + o.soft)) / 0.75)));
  o.geom = [G.cx, G.cy, (mode === 0 || mode === 3 || mode === 4) ? G.Rpx : G.S];
  o.angle *= ramp;
  if (slide) { slide[0] *= ramp; slide[1] *= ramp; }
  return o;
}
