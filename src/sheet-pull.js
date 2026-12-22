// sheet-pull.js — Touch pull-down gesture recognizer and sheet/board follower for modal drawers.

import { nowMs } from './browser.js';

export const PULL = {
  slop: 10,        // px a finger may wander before the pull is told from a tap
  steep: 1.2,      // the pull is downward: at least this many px down for each px across, as it begins
  far: 0.22,       // let go after this share of the sheet's height, the sheet goes
  farMin: 64,      // ... and after no less than this many px
  farMax: 180,     // ... and no more than this many is ever asked for
  flick: 0.5,      // px a millisecond: let go faster than this, downward, the sheet goes too
  flickMin: 24,    // ... after at least this many px
  ms: 160,         // the sheet's way out, and its way back, in milliseconds
};

/** How far down the finger must let go for a sheet of this height to go. */
export const pullFar = (height, P = PULL) => Math.min(P.farMax, Math.max(P.farMin, P.far * (height > 0 ? height : 0)));

/**
 * The finger has moved. s: { x, y, t } where it came down; p: { x, y, t } where it is; state: null before the
 * pull is decided, 'pull' once it is one, 'no' once it is not (a sweep across, a scroll upward).
 * free: whether a pull may begin here (the finger came down on the sheet's head, or on a board that is scrolled
 * to its top). Returns { state, dy }: dy is how far the sheet stands below its place (0 unless pulling).
 */
export function pullMove(s, p, state, free, P = PULL) {
  const dx = p.x - s.x, dy = p.y - s.y;
  if (state === 'no') return { state, dy: 0 };
  if (state !== 'pull') {
    if (Math.hypot(dx, dy) <= P.slop) return { state: null, dy: 0 };
    if (!free || dy <= 0 || dy < P.steep * Math.abs(dx)) return { state: 'no', dy: 0 };
    state = 'pull';
  }
  return { state, dy: Math.max(0, dy - P.slop) };
}

/**
 * The finger has left. v: its pace downward over its last moves, in px a millisecond. Returns 'go' (the sheet goes
 * on down and away) or 'back' (it returns to its place); 'none' where there was no pull.
 */
export function pullEnd(s, p, state, height, v = 0, P = PULL) {
  if (state !== 'pull') return 'none';
  const dy = Math.max(0, p.y - s.y - P.slop);
  if (dy >= pullFar(height, P)) return 'go';
  if (v >= P.flick && dy >= P.flickMin) return 'go';
  return 'back';
}

/**
 * The finger's pace downward, px a millisecond, from its last points [{ y, t }, ...]: over the last 100 ms of them,
 * and over the last step alone where that took longer (a browser that is busy hands over few points). With `now`
 * (when the finger let go): none where the finger lay still for `rest` ms before that.
 */
export function pullPace(points, span = 100, now = null, rest = 80) {
  if (!points || points.length < 2) return 0;
  const last = points[points.length - 1];
  if (now !== null && now - last.t > rest) return 0;
  let first = points[points.length - 2];
  for (let i = points.length - 3; i >= 0; i--) { if (last.t - points[i].t > span) break; first = points[i]; }
  const dt = last.t - first.t;
  return dt > 0 ? (last.y - first.y) / dt : 0;
}

/**
 * A sheet that follows a finger pulled down on it, and goes when the finger lets go far enough down.
 *   dlg     the dialog the touches are heard on
 *   sheet   the element that moves
 *   opts    free(target): may a pull begin where this finger came down (the head; a board at its top);
 *           go(): the sheet has gone (it is out of sight: the page puts it away, or brings it back with other
 *           things on it);  still(): less motion is asked for (the sheet goes at once);
 *           el(): what this pull moves, asked as the finger comes down: the sheet, unless the page names a thing on
 *           it;  begin(): a pull has begun;
 *           hand(dy, el, v): the finger has let go far enough. Where the page answers true it has taken the thing
 *           from where it stands, dy px down, and plays the rest itself: no way out is played here, and go() is not
 *           called. v: the finger's pace down as it let go, px a millisecond (none where it lay still first);
 *           clock(): milliseconds
 * Returns { state(), cancel() }.
 */
export function attachPull(dlg, sheet, opts = {}) {
  const free = opts.free || (() => true), go = opts.go || (() => {}), still = opts.still || (() => false);
  const elOf = opts.el || (() => sheet), begin = opts.begin || (() => {}), hand = opts.hand || (() => false);
  const clock = opts.clock || nowMs;
  let s = null, state = null, ok = false, pts = [], dy = 0, busy = 0, pulls = 0, gone = 0, handed = 0, el = sheet;
  const put = (y, how) => {
    el.style.transition = how ? `transform ${PULL.ms}ms ${how}` : 'none';
    el.style.transform = y ? `translateY(${Math.round(y * 10) / 10}px)` : '';
    if (!y && !how) el.style.transition = '';
  };
  const rest = () => { s = null; state = null; pts = []; dy = 0; };
  const back = () => { if (dy > 0 && !still()) { put(0, 'cubic-bezier(0.2, 0.7, 0.2, 1)'); clearTimeout(busy); busy = setTimeout(() => { busy = 0; put(0, ''); }, PULL.ms + 30); } else put(0, ''); rest(); };
  dlg.addEventListener('touchstart', (ev) => {
    if (busy) return;
    if (!ev.touches || ev.touches.length !== 1) { if (state === 'pull') back(); else rest(); return; }
    const t = ev.touches[0];
    el = elOf() || sheet;
    s = { x: t.clientX, y: t.clientY, t: clock() }; state = null; dy = 0; pts = [{ y: s.y, t: s.t }];
    ok = ev.target instanceof Element && !!free(ev.target);
  }, { passive: true });
  dlg.addEventListener('touchmove', (ev) => {
    if (!s || busy || !ev.touches || ev.touches.length !== 1) return;
    const t = ev.touches[0], p = { x: t.clientX, y: t.clientY, t: clock() };
    const r = pullMove(s, p, state, ok);
    if (r.state === 'pull' && state !== 'pull') { pulls++; begin(); }
    state = r.state;
    if (state !== 'pull') return;
    if (ev.cancelable) ev.preventDefault();
    pts.push({ y: p.y, t: p.t }); if (pts.length > 24) pts.shift();
    dy = r.dy;
    put(dy, '');
  }, { passive: false });
  dlg.addEventListener('touchend', (ev) => {
    if (!s || busy) return;
    const t = ev.changedTouches && ev.changedTouches[0];
    if (!t || (ev.touches && ev.touches.length)) { if (state === 'pull') back(); else rest(); return; }
    const p = { x: t.clientX, y: t.clientY, t: clock() }, h = sheet.getBoundingClientRect().height;
    const what = pullEnd(s, p, state, h, pullPace(pts));
    if (what === 'go') {
      gone++;
      // (the page takes the thing from where it stands, and plays the rest)
      if (hand(dy, el, Math.max(0, pullPace(pts, 100, p.t)))) { handed++; el.style.transition = ''; rest(); return; }
      const done = () => { busy = 0; put(0, ''); rest(); go(); };
      if (still()) { done(); return; }
      put(h + 24, 'cubic-bezier(0.4, 0, 1, 1)');
      busy = setTimeout(done, PULL.ms);
      s = null;
    } else if (what === 'back') back();
    else rest();
  }, { passive: true });
  dlg.addEventListener('touchcancel', () => { if (busy) return; if (state === 'pull') back(); else rest(); }, { passive: true });
  return { state: () => ({ pulling: state === 'pull', dy, busy: !!busy, pulls, gone, handed, part: el !== sheet }), cancel: () => { clearTimeout(busy); busy = 0; put(0, ''); rest(); } };
}
