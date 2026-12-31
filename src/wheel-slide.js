// wheel-slide.js — two fingers on a trackpad slide any slider of the page: the knob goes as far as they go.
//
// The cut cards' Length and Twist had it first (his note of Fri 4 Dec 2026: "the control should be uniform"). His
// note of Sat 12 Dec, 19:50, in Unfold: "the slider should support the two-fingered left and right ... I shouldn't need
// to click the button. I should be able to slide left and right with two fingers, and it will advance the animation
// left and right". So every slider has it now: those two, the rails of Unfold and of Zip it up, the Jets' viscosity
// and Play's pace.

import { wheelUnit } from './wheel-kind.js';

/**
 * Two fingers going left or right over a slider move it; going up or down they scroll the page, as anywhere.
 *   over      what the fingers may be over: by default the slider's row of a card; a rail's whole strip, keys and all
 *   track()   how many px the knob has to go from one end to the other (by default the slider's own width)
 *   onStart() a slide begins: whatever a press on the slider stops or opens, this does too;  onEnd() it is over, after its 'change'
 * 'input' events go out as it moves, and one 'change' when the fingers have been still for a moment. Where they stopped
 * between two steps of the slider is kept, so that a slow creep with pauses in it moves the knob as far as a quick slide.
 */
export function wheelSlide(inp, { over = (inp.closest && inp.closest('.row')) || inp, track = null, onStart = null, onEnd = null } = {}) {
  let lock = '', sx = 0, sy = 0, value = null, rest = 0, px = 0, left = { shown: null, value: 0 };
  over.addEventListener('wheel', (ev) => {
    if (ev.ctrlKey || inp.disabled) return;                                 // (a pinch is no drag)
    const unit = wheelUnit(ev), dx = ev.deltaX * unit, dy = ev.deltaY * unit;
    clearTimeout(rest);
    rest = setTimeout(() => { const moved = value !== null; lock = ''; sx = sy = 0; value = null; px = 0; if (moved) { inp.dispatchEvent(new Event('change', { bubbles: true })); if (onEnd) onEnd(); } }, 180);
    if (!lock) { sx += dx; sy += dy; if (Math.abs(sx) + Math.abs(sy) >= 3) lock = Math.abs(sx) > Math.abs(sy) ? 'x' : 'y'; }
    if (lock === 'y' || (!lock && Math.abs(dx) <= Math.abs(dy))) return;     // (the page scrolls)
    ev.preventDefault();
    if (!dx) return;
    // (the knob follows the fingers: with macOS's natural scrolling they give a negative deltaX going right; WebKit says when it is the other way)
    const dir = ev.webkitDirectionInvertedFromDevice === false ? 1 : -1, lo = Number(inp.min), hi = Number(inp.max);
    if (value === null) { if (onStart) onStart(); value = inp.value === left.shown ? left.value : Number(inp.value); px = (track ? track() : inp.getBoundingClientRect().width) || 200; }
    value = Math.max(lo, Math.min(hi, value + (dir * dx * (hi - lo)) / px));
    const before = inp.value;
    inp.value = String(value);
    if (inp.value !== before) {
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      // (the slider now shows what the surface took: further than a step from what was asked, it was refused)
      const got = Number(inp.value), step = Number(inp.step) || 0.01 * (hi - lo);
      if (Math.abs(got - value) > step) value = got;
    }
    left = { shown: inp.value, value };
  }, { passive: false });
}

/** The way of a rail's thumb (timeline.js, enhanceRange): the box it slides in, less the thumb itself. */
export function railTrack(scrub) {
  const r = scrub.getBoundingClientRect(), thumb = parseFloat(getComputedStyle(scrub).getPropertyValue('--thumb'));
  return Math.max(1, r.width - (thumb > 0 ? thumb : 22));
}
