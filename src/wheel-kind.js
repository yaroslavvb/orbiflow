// wheel-kind.js — Classifies wheel events into mouse notches vs two-finger trackpad streams (sticky per stream).
export const WHEEL = Object.freeze({ gap: 220, notch: 120, zoom: 0.14, most: 0.42, turn: Math.PI / 12, turnMost: 3 });

/** True when a browser swapped a vertical wheel step into deltaX because Shift is held. */
const isShiftSwappedX = (ev) => !!(ev.shiftKey && ev.deltaX && !ev.deltaY);

/** Wheel delta count along the active axis (handling Shift-swapped horizontal mouse wheels). */
const activeWheelDelta = (ev, shiftX) => (shiftX
  ? (Number.isFinite(ev.wheelDeltaX) && ev.wheelDeltaX ? ev.wheelDeltaX : ev.wheelDeltaY)
  : ev.wheelDeltaY);

/** The px in one of the wheel's own units: a line, a page, or a px already. (The pattern's slide has longer ones of its own.) */
export const wheelUnit = (ev) => (ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 120 : 1);

/** One event alone: 'mouse', 'pad', or 'either' (it could be the one or the other). */
export function wheelLooks(ev) {
  const shiftX = isShiftSwappedX(ev);
  if (ev.deltaMode === 1 || ev.deltaMode === 2) return ev.deltaX && !shiftX ? 'pad' : 'mouse';
  if (ev.deltaX && !shiftX) return 'pad';
  const d = shiftX ? ev.deltaX : ev.deltaY;
  const w = activeWheelDelta(ev, shiftX);
  // (the old count goes against delta; an event made by a script, whose two counts need not agree, is no mouse)
  if (!Number.isFinite(w) || !w || w * d >= 0) return 'pad';
  const absW = Math.abs(w), absD = Math.abs(d);
  if (absW % WHEEL.notch === 0) {
    // (three to the pixel exactly, on a notch: a trackpad's 40 px, which counts whole pixels, or a mouse's notch sped
    // up tenfold. Anything else on a notch is a mouse's: 4.0002 px, 80 px for one notch, and 40.0024 px, a notch sped
    // up that carries the system's fixed-point dust)
    if (absW === 3 * absD) return 'either';
    return 'mouse';
  }
  // High-resolution Windows mouse wheels (e.g. Logitech MX/G-series, Precision Mouse, smooth-scroll drivers) emit
  // sub-notch wheelDeltaY (such as ±15, ±30, ±45, ±60, ±90, ±150) with deltaY = -(w / 120) * (N * 100 / 3), giving
  // |w| / |deltaY| = 3.6 / N (1.2 at the 3-line default, 1.8 at 2 lines, 0.9 at 4 lines, 3.6 at 1 line). Trackpads
  // (macOS and Windows Precision Touchpad) report 3 wheelDeltaY per CSS pixel (|w| ≈ 3 * |deltaY|).
  if (Math.abs(absW - 3 * absD) <= Math.max(1.5, 0.05 * absW)) return 'pad';
  if (absW < 2.5 * absD || Math.abs((3.6 * absD) / absW - 1) < 0.05) return 'mouse';
  return 'pad';
}

/** How many notches a mouse's event is, up (away from the hand) positive. */
export function wheelNotches(ev) {
  const shiftX = isShiftSwappedX(ev);
  const d = shiftX ? ev.deltaX : ev.deltaY;
  if (ev.deltaMode === 1) return -d / 3;
  if (ev.deltaMode === 2) return -d;
  const w = activeWheelDelta(ev, shiftX);
  return Number.isFinite(w) && w ? w / WHEEL.notch : -d / 100;
}

/** The zoom a mouse's event asks for, in log units: up zooms in. */
export function wheelZoom(ev) {
  return Math.max(-WHEEL.most, Math.min(WHEEL.most, wheelNotches(ev) * WHEEL.zoom));
}

/** The rotation a Shift+mouse-wheel event asks for, in radians (15° = π/12 per notch; down/right positive). */
export function wheelTurn(ev) {
  return -Math.max(-WHEEL.turnMost, Math.min(WHEEL.turnMost, wheelNotches(ev))) * WHEEL.turn;
}
/**
 * And the one that two fingers ask for which slide on a trackpad with Shift held, radians anticlockwise: a slide of 260 px is a quarter turn, and fingers going right, or down, turn a picture clockwise. With Shift a browser may tell of an up and down slide as a
 * sideways one, so the larger of the two is taken.
 */
export const slideTurn = (ev) => Math.max(-240, Math.min(240, (Math.abs(ev.deltaX) >= Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY) * wheelUnit(ev))) * (Math.PI / 520);

/**
 * A reader of a stream of wheel events: `kind(ev, t)` says 'mouse' or 'pad' for each.
 * `told()` is what the last event that told by itself was ('mouse', 'pad', or '' before any).
 */
export function createWheelKind() {
  let last = -1e9, stream = '', told = '';
  return {
    kind(ev, t = Number.isFinite(ev.timeStamp) ? ev.timeStamp : 0) {
      if (t - last > WHEEL.gap) stream = '';
      last = t;
      const looks = wheelLooks(ev);
      if (looks === 'pad') stream = told = 'pad';                               // (a trackpad to the stream's end)
      else if (looks === 'mouse') { if (stream !== 'pad') stream = told = 'mouse'; }
      else if (!stream) stream = told || 'mouse';
      return stream;
    },
    told: () => told,
  };
}
