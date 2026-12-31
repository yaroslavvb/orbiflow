// rooms.js — the page's drawing contexts (WebGL2): each is opened here, and here is known which of them are open, whose they are, and which can go.
//
// A browser keeps so many for a page and no more, eight in Chrome on Android (plan-rooms.js). For one more it takes away the one that was drawn with longest ago, whatever stands on it. That one comes
// back only when another goes, or where the page asks for it: then the browser takes another for it. The page has fourteen painters with a context of their own, by the print, the chart and the figure that
// they are for:
//
//   surface                       the Surface (gl3.js)                     pattern                  whatever the Pattern's pane draws itself, and its shutter (chain-gl.js)
//   fluid                         the Jets and the Fluid (fluid-gl.js)     ripples                  the Ripples (waves-gl.js)
//   fields                        the Waves (fields-gl.js)
//   clocks fold, clocks ball      the Clocks and the Scrolls on a hyperbolic surface, and on Riemann's sphere and the projective disc (clocks-fold-gl.js, clocks-ball-gl.js)
//   clocks shutter, draw shutter  a ball under them, or under a drawing, that turns (clocks-shutter-gl.js)
//   draw mirrors, draw tiles      the mirrors over a drawing, and the strokes of a heavy one (clocks-fold-gl.js, draw-tile-gl.js)
//   commas                        the Commas on the disc (pattern-gl.js)
//   unfold, zip                   Unfold's sheet of paper, and Zip it up (render3d.js)
//
// Until Mon 28 Dec 2026 each opened its own when it was first asked for a picture, and none ever let one go. On a phone the ninth of a visit took the Jets', the Surface's or the pattern's, and that one stood
// blank until a reload.
//
// So the page has no more of them than the browser keeps, less one. For one more it lets go of one itself: the painter's that was put away longest ago. One whose picture is in sight never goes (isUsed), and those
// that are dear to make again, or one press from every view, go last (isDear). Once the page rests it lets go of one more, so that the next press finds a room and pays for none.
//
// A painter gets its context back in one of two ways. One that made its canvas itself is told to forget both (letGo), and opens another of each when it is asked next, as it did the first time. One whose canvas
// belongs to the page asks for its context (askBack), and hears when it has come (back). In both it makes its programs again; the browser has kept what the card built of them.
//
// What the browser takes all the same, or a card that is reset, or a system short of memory, comes back in the second way, and by itself where its picture was in sight.

import { nowMs } from './browser.js';
import { askAhead } from './gl-utils.js';
import { forgetTurns } from './first-draw.js';
import { theLine } from './card-line.js';
import { restedFor } from './ahead.js';
import { planRooms, roomFor } from './plan-rooms.js';

/** The page rests once nothing has been drawn for so long, ms: a hand is back within that between two strokes. And so often is it looked for, while there is something to do then. */
const REST_MS = 500, LOOK_MS = 1000;
/** One that was asked for has so long to come, ms, and each time twice as long. Then another is let go of for it and it is asked for anew, so many times. */
const COMES_MS = 1500, ASKS = 4;
/** With fewer than this the page could not show all that it shows at once. */
const LEAST = 5;
/**
 * One that is taken again within so long of its coming back, ms, went for a picture of another page, which asks for its own again just so: where several of the page stand side by side in one, the browser counts the contexts of all
 * of them together. So it is asked for later each time, up to LATEST_MS, and nobody brings it back before it is needed. (Four of them in a browser that keeps eight took the contexts from one another for as long as they stood there)
 */
const AGAIN_MS = 5000, LATEST_MS = 60_000;

const inTime = (fn, ms) => { setTimeout(fn, ms)?.unref?.(); };

/** `plan()`: planRooms's; `rested()`: how long the page has rested, ms; `isHidden()`: is it out of sight; `wait(fn, ms)`: a timer; `now()`: the time, ms. */
export function createRooms({ plan = () => planRooms(globalThis.navigator?.userAgent), rested = restedFor, isHidden = () => globalThis.document?.visibilityState === 'hidden', wait = inTime, now = nowMs } = {}) {
  /**
   * Each that is open or may come back: { gl, canvas, who, ext (by which one is lost and asked for), at (when it was last used, by the count `turn`) and what openContext was handed;
   *   isOpen, isLetGo (by the page), isHeard (that it is lost), isWanted (somebody has asked for it), isAsked (the browser was), asks (how often in vain), isGivenUp (too often) }
   */
  const rooms = new Set(), told = { opened: 0, letGo: 0, taken: 0, back: 0 };
  /** By a painter's name: when it had a context back last (`at`), how often in a row one was taken from it soon after that (`fights`: soon beside how long the page itself waits, for so does the other), and for how long it is not asked for now (`waits`, `from`). */
  const pasts = new Map(), pastOf = (who) => pasts.get(who) ?? pasts.set(who, { at: -Infinity, fights: 0, waits: 0, from: 0 }).get(who);
  function noteTaken({ past }) {
    past.fights = now() - past.at < AGAIN_MS + 2 * past.waits ? past.fights + 1 : 0;
    past.waits = past.fights ? Math.min(LATEST_MS, COMES_MS * 2 ** (past.fights - 1)) : 0;
    past.from = now() + past.waits;
  }
  const askSoon = (it) => wait(() => ask(it), Math.max(0, it.past.from - now()));
  /** The page is out of sight: `fn` is called once it is seen again. */
  const whenSeen = (fn) => document.addEventListener('visibilitychange', () => fn(), { once: true });
  let kept = Infinity, turn = 0, isLooking = false, onTaken = () => {};
  /** So many the page has at the most: by the plan, or as many less one as the browser turned out to keep. */
  const most = () => Math.min(plan().most, kept);
  const all = () => [...rooms], roomOf = (gl) => all().find((it) => it.gl === gl);
  /** So many places are held: one that was asked for has its own already. */
  const held = () => all().filter((it) => it.isOpen || it.isAsked).length;
  /** The next to go: the one that was used longest ago, and one that is dear only where no other is left. */
  const next = () => all().filter((it) => it.isOpen && it.ext?.loseContext && !it.isUsed()).sort((a, b) => a.isDear - b.isDear || a.at - b.at)[0];
  /** Who is in sight now is noted, for the day on which he is not. */
  function noteAll() { turn++; for (const it of all()) if (it.isOpen && it.isUsed()) it.at = turn; }

  function letGo(it) {
    it.isLetGo = true; it.isOpen = it.isHeard = false; told.letGo++;
    if (it.letGo) { rooms.delete(it); it.letGo(); }
    if (!it.gl.isContextLost?.()) it.ext.loseContext();
  }
  /** So many are held at the most, as far as there are any that nobody looks at. */
  function makeRoom(n) {
    noteAll();
    for (let it; held() > n && (it = next());) letGo(it);
  }
  /** Did the browser take one of the others for the one that has just come? Then it keeps fewer than was thought, and from now on the page stays one under what it does keep. */
  function seeTaken() {
    const gone = all().filter((it) => it.isOpen && it.gl.isContextLost?.()).length, left = held() - gone;
    if (gone && left >= LEAST) kept = Math.max(LEAST, left - 1);
  }

  /**
   * The WebGL2 context of a canvas; null where there is none. `who`: the painter's name, as above; `options`: getContext's.
   *   isUsed()    is its picture in sight, or read by somebody whose picture is?
   *   isDear      it goes last
   *   letGo()     for a painter that made the canvas itself: both are forgotten here and now, and the next picture opens others
   *   lost(wasUsed), back()   the context has gone, from a picture in sight or from none; and it is there again, and holds nothing
   *   again()     asks the page for a picture: one without this painter, or with it where it is there again
   */
  function openContext(canvas, who, options, how = {}) {
    const known = all().find((it) => it.canvas === canvas);
    if (known) return askBack(known.gl);
    makeRoom(most() - 1);
    const gl = canvas.getContext('webgl2', options);
    if (!gl) return null;
    theLine.hears(gl);
    askAhead(gl);
    const it = { isUsed: () => true, isDear: false, ...how, gl, canvas, who, ext: gl.getExtension?.('WEBGL_lose_context') ?? null, at: ++turn, past: pastOf(who), isOpen: true, isLetGo: false, isHeard: false, isWanted: false, isAsked: false, isGivenUp: false, asks: 0 };
    rooms.add(it); told.opened++;
    canvas.addEventListener?.('webglcontextlost', (e) => goes(it, e));
    canvas.addEventListener?.('webglcontextrestored', () => comes(it));
    seeTaken(); lookLater();
    return gl;
  }
  function goes(it, e) {
    forgetTurns(it.gl);
    if (!rooms.has(it)) return;                                                 // (its painter was told as it was let go of, and may have another by now)
    const isTaken = !it.isLetGo, wasUsed = it.isUsed();
    it.isOpen = it.isAsked = false; it.isHeard = true;
    if (isTaken) { told.taken++; noteTaken(it); onTaken(it.who, wasUsed, all().every((one) => !one.isOpen || !!one.gl.isContextLost?.())); }
    if (isTaken && !wasUsed && it.letGo) { letGo(it); return; }
    e.preventDefault?.();                                                       // (it is not given back otherwise)
    it.lost?.(wasUsed);
    it.again?.();
    if (wasUsed) it.isWanted = true;                                            // (whoever let it go: its painter may have been put on again in the moment before this)
    if (it.isWanted) askSoon(it); else lookLater();
  }
  function comes(it) {
    if (!rooms.has(it)) { it.ext?.loseContext?.(); return; }                    // (too late: its painter has opened another meanwhile, and nobody knows of this one)
    if (!it.isLetGo) it.past.at = now();                                        // (one that the page itself had let go of was in nobody's way)
    Object.assign(it, { isOpen: true, isLetGo: false, isHeard: false, isWanted: false, isAsked: false, isGivenUp: false, asks: 0, at: ++turn });
    told.back++;
    // (Chrome keeps what it copies this canvas by, from before the loss, and a 2D canvas that the picture is drawn onto gets nothing from then on: the figure on the Surface stood without its print until the Pattern had been in front.
    // At another size it begins anew)
    if (it.canvas.width > 0) { it.canvas.width++; it.canvas.width--; }
    askAhead(it.gl);
    it.back?.();
    it.again?.();
    seeTaken(); lookLater();
  }

  /** Its painter has been asked for a picture: it is not the one that was put away longest ago. */
  function noteUse(gl) { const it = roomOf(gl); if (it) it.at = ++turn; return it; }
  /** `gl`, where it is there. Where it is away it is asked for, and its painter hears when it has come: null until then. */
  function askBack(gl) {
    const it = noteUse(gl);
    if (!it || it.isOpen) return gl?.isContextLost?.() ? null : gl;
    want(it);
    return null;
  }
  function want(it) {
    if (it.isWanted) return;
    it.isWanted = true;
    if (it.isHeard) askSoon(it);                                                // (before that the browser gives none back: goes, above)
  }
  /** The browser is asked for one that somebody wants. */
  function ask(it) {
    if (!it.isWanted || it.isAsked || it.isOpen || !rooms.has(it)) return;
    // (out of sight the page would take it from one that is looked at)
    if (isHidden()) { whenSeen(() => ask(it)); return; }
    makeRoom(most() - 1);
    it.isAsked = true;
    it.ext?.restoreContext?.();
    wait(() => { if (it.isAsked) cameNot(it); }, COMES_MS * 2 ** it.asks);
  }
  /** It did not come: there was no room for it after all, or the browser gives none back. */
  function cameNot(it) {
    it.isAsked = false;
    if (it.letGo) { it.past.at = now(); letGo(it); it.again?.(); return; }          // (another is opened now, which is as good as this one come back)
    const other = next();
    if (other) letGo(other);
    if (++it.asks < ASKS) ask(it); else Object.assign(it, { isWanted: false, isGivenUp: true, asks: 0 });   // (the next picture that needs it asks again)
  }

  // At rest one room is made free for the next press; and one that is dear and was taken is brought back before anybody needs it, where one is free then all the same.
  const isFull = () => held() >= most() && !!next(), away = () => (held() < most() - 1 ? all().find((it) => it.isDear && !it.isOpen && !it.isWanted && !it.isGivenUp && !it.past.fights) : undefined);
  function lookLater() {
    if (isLooking || !(isFull() || away())) return;
    isLooking = true;
    wait(look, LOOK_MS);
  }
  function look() {
    isLooking = false;
    if (isHidden()) { whenSeen(lookLater); return; }
    if (rested() >= REST_MS) {
      noteAll();
      if (isFull()) letGo(next()); else if (away()) want(away());
    }
    lookLater();
  }

  return {
    openContext, askBack, noteUse,
    /** One that was opened for a moment is let go of, for good. */
    closeContext(gl) { const it = roomOf(gl); if (it) { rooms.delete(it); it.ext?.loseContext?.(); } },
    /** Is there a room for every painter? Then one may be opened before its picture is asked for. */
    hasRoomForAll: () => roomFor(most()).hasAll,
    /** fn(who, wasUsed, isAll) is told of each that the browser took. isAll: the page has none left, as where the card was reset, or the page had been put away. (Of those that are taken to make room one goes, and the others stay) */
    whenTaken(fn) { onTaken = fn; },
    /** For the checks: { most, held, told (how many were opened, let go of, taken and given back so far), rooms: [{ who, is: 'open', 'away' or 'asked for', used, dear }] }, the one that was used last at the end. */
    roomsNow: () => ({ most: most(), held: held(), told: { ...told }, rooms: all().sort((a, b) => a.at - b.at).map((it) => ({ who: it.who, is: it.isOpen ? 'open' : it.isAsked ? 'asked for' : 'away', used: !!it.isUsed(), dear: it.isDear })) }),
  };
}

/** The page's own. */
export const { openContext, askBack, noteUse, closeContext, hasRoomForAll, whenTaken, roomsNow } = createRooms();
