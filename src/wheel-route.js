// wheel-route.js — Locks a trackpad slide stream's mode at start (preventing mid-coast Ctrl zoom takeover),
// tracks live modifier keydown/keyup state so stuck OS/Chrome modifier flags (e.g. Alt/Option) never hijack
// two-finger trackpad navigation into zoom, and passes real browser pinches.
import { createWheelKind } from './wheel-kind.js';

export const WHEEL_ROUTE = Object.freeze({ gap: 220 });

const MOD_KEYS = {
  ctrl: (k) => k === 'Control',
  alt: (k) => k === 'Alt' || k === 'AltGraph',
  meta: (k) => k === 'Meta' || k === 'OS',
  shift: (k) => k === 'Shift',
};
const MOD_FLAG = { ctrl: 'ctrlKey', alt: 'altKey', meta: 'metaKey', shift: 'shiftKey' };
const MODS = Object.keys(MOD_FLAG);

/**
 * Track live modifier key presses on a window/document so trusted WheelEvents carrying a stuck OS/browser
 * modifier bit (without an observed keydown while focused) are ignored instead of hijacking trackpad panning.
 */
export function createModifierTracker(
  win = typeof window !== 'undefined' ? window : null,
  doc = typeof document !== 'undefined' ? document : null,
) {
  const down = { ctrl: false, alt: false, meta: false, shift: false };
  let watching = false;
  const clearAll = () => { down.ctrl = down.alt = down.meta = down.shift = false; };
  function watch() {
    if (watching || !win || typeof win.addEventListener !== 'function') return;
    watching = true;
    win.addEventListener('keydown', (ev) => {
      if (ev) for (const mod of MODS) if (MOD_KEYS[mod](ev.key)) down[mod] = true;
    }, true);
    win.addEventListener('keyup', (ev) => {
      if (ev) for (const mod of MODS) if (MOD_KEYS[mod](ev.key) || !ev[MOD_FLAG[mod]]) down[mod] = false;
    }, true);
    win.addEventListener('pointerdown', (ev) => {
      if (ev && ev.isTrusted === true) for (const mod of MODS) if (!ev[MOD_FLAG[mod]]) down[mod] = false;
    }, { capture: true, passive: true });
    win.addEventListener('blur', clearAll);
    if (doc && typeof doc.addEventListener === 'function') {
      doc.addEventListener('visibilitychange', () => { if (doc.hidden) clearAll(); });
    }
  }
  function held(mod) { watch(); return !!down[mod]; }
  function wheelMod(ev, mod, override) {
    watch();
    if (!ev) return false;
    const flag = !!ev[MOD_FLAG[mod]];
    if (!flag) {
      if (ev.isTrusted === true) down[mod] = false;
      return false;
    }
    if (ev.isTrusted !== true) return true;
    return override !== undefined ? !!override : !!down[mod];
  }
  return { watch, held, wheelMod, clear: clearAll };
}

const mods = createModifierTracker();
/** Ensure live modifier keydown/keyup/blur listeners are attached (once; in a browser). */
export const watchModifiers = () => mods.watch();
/** Is the Control key currently down, as far as the focused page has observed? */
const ctrlHeld = () => mods.held('ctrl');
/**
 * Whether `mod` ('ctrl' | 'alt' | 'meta' | 'shift') should count as actively held on wheel event `ev`.
 * Untrusted synthetic events honor their modifier bit directly; trusted browser events require an observed keydown.
 */
export const wheelModHeld = (ev, mod, override) => mods.wheelMod(ev, mod, override);
/**
 * Is that key held at this event of a pointer? The event says so itself; but a system shortcut can leave a key stuck in what the system tells,
 * and an ordinary drag would take the whole picture along then, or turn it. So the page has to have seen the key go down, or to have had no
 * keyboard as the event came: a page in another page's frame, and a window behind another, have none until they are pressed.
 */
export const pressHolds = (ev, mod) => !!ev && !!ev[MOD_FLAG[mod]] && (wheelModHeld(ev, mod) || (typeof document !== 'undefined' && !!document.hasFocus && !document.hasFocus()));

/**
 * Is this wheel event the browser's own pinch (ctrl that no key gave), and so no part of a slide?
 * `held`: whether the Control key is down, where the event itself does not tell.
 */
export function wheelIsPinch(ev, held = ctrlHeld()) {
  if (!ev.ctrlKey || ev.deltaMode === 1 || ev.deltaMode === 2) return false;
  const dx = ev.deltaX || 0, dy = ev.deltaY || 0, wy = ev.wheelDeltaY, wx = Number.isFinite(ev.wheelDeltaX) ? ev.wheelDeltaX : -3 * dx;
  if (dx) return false;
  if (Number.isFinite(wy) && (wy || wx)) {
    // (one whole notch whatever the size, nothing sideways: Chrome's pinch; a wheel's notch with Control is the
    //  same to look at, and is no slide either. 40 px is the one size at which a slide has a whole notch too)
    if (!wx && Math.abs(wy) === 120 && Math.abs(dy) !== 40) return true;
    // (three to the pixel, both ways, a slide that goes straight across included: the ctrl on it is a key's)
    if (wy === -3 * dy && wx === -3 * dx) return false;
  }
  return !held;
}

/**
 * A reader of a pane's slides: `of(want, t)` says what the event at time t does, where `want` is what the keys held
 * now ask for ('slide', 'zoom', 'turn'): `want` itself where the stream began so or begins here; 'slide' where a
 * slide's stream goes on under a key that came down part-way; 'none' where the key of a zoom or a turn was let go.
 */
export function createWheelRoute({ gap = WHEEL_ROUTE.gap } = {}) {
  watchModifiers();
  let last = -1e9, began = '';
  return {
    of(want, t) {
      const fresh = !(t - last <= gap);
      last = t;
      if (fresh || !began) began = want;
      if (want === began) return want;
      return began === 'slide' ? 'slide' : 'none';
    },
    /** What the stream under way began as ('' where none is). */
    began: (t) => (t - last <= gap ? began : ''),
    stop() { last = -1e9; began = ''; },
  };
}

/**
 * What each wheel event over a pane asks of it, read alike by the Pattern and the Surface. read(ev, t), t the event's
 * own time, fills the reader:
 *   kind                    'mouse' or 'pad' (wheel-kind.js)
 *   pinch                   the browser's own pinch
 *   ctrl, alt, meta, shift  is that key held
 *   keyed                   is a zoom asked for by a pinch or by a key (zoomKey(): is the pane's own key for it down)
 *   mouse                   a mouse's wheel with nothing held: it zooms
 *   does                    'slide', 'zoom', 'none', or with Shift alone `shifted`
 * A slide of two fingers does what it began as, to the end of its coast (his note of Wed 9 Dec 2026, 10:31: "when I
 * release ... the trackpad on my laptop and I press down Control, it, uh, zooms in rapidly ... If I'm not touching,
 * the Control should not zoom it in"): a key that comes down part-way makes no zoom, and no turn, of what is left of
 * it, and a key let go ends the zoom or the turn it began. A pinch, and a mouse's notch, are no part of a slide: each
 * does what it asks as it comes.
 */
export function createWheelReader({ zoomKey = () => false, shifted = 'slide' } = {}) {
  const kinds = createWheelKind(), route = createWheelRoute();
  const W = {
    kind: '', pinch: false, ctrl: false, alt: false, meta: false, shift: false, keyed: false, mouse: false, does: '',
    read(ev, t) {
      const pinch = W.pinch = wheelIsPinch(ev);
      // Keep browser trackpad pinches (ctrlKey + 120-notch wheelDeltaY) from poisoning kinds into 'mouse'.
      W.kind = pinch ? 'pad' : kinds.kind(ev, t);
      // On trusted browser events, wheelModHeld requires an observed keydown so a stuck OS/Chrome modifier flag
      // (e.g. Option/Alt stuck after a global hotkey or tab switch) never hijacks two-finger trackpad pan/rotation into zoom.
      W.ctrl = wheelModHeld(ev, 'ctrl'); W.alt = wheelModHeld(ev, 'alt'); W.meta = wheelModHeld(ev, 'meta'); W.shift = wheelModHeld(ev, 'shift');
      W.keyed = !!(pinch || W.ctrl || W.alt || W.meta || zoomKey());
      W.mouse = W.kind === 'mouse' && !W.keyed && !W.shift;
      const want = W.keyed || W.mouse ? 'zoom' : W.shift ? shifted : 'slide';
      const inSlide = route.began(t) === 'slide';
      W.does = W.kind === 'mouse' || (!(inSlide && (ctrlHeld() || zoomKey())) && pinch) ? want : route.of(want, t);
    },
    /** Is the event just read one small step of the browser's pinch, dy px of it? (It zooms by a measure of its own.) */
    pinched: (ev, dy) => W.pinch && !W.alt && !W.meta && !zoomKey() && ev.deltaMode === 0 && Math.abs(dy) < 40,
  };
  return W;
}
