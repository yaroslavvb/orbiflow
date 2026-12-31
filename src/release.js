// release.js — Pure fling velocity retention on pointer release (quadratic endpoint slope + rest-time decay + pen lift).
/**
 * The run a picture let go goes on with, on the Pattern and in the 3D views: its speed falls to 1/e in RUN_TAU ms (a
 * pinch's zoom in ZOOM_RUN_TAU), a hand slower than RUN_MIN px a ms starts none, and below RUN_END it is over. A pointer
 * that comes down on one faster than CATCH_SPEED px a ms, or with more than CATCH_LEFT px still to go, stops it and
 * chooses nothing.
 */
export const RUN_TAU = 500, ZOOM_RUN_TAU = 250, RUN_MIN = 0.08, RUN_END = 0.02, CATCH_SPEED = 0.15, CATCH_LEFT = 12;
/** The most a turn runs on at (radians a ms: once round in all), and a zoom (log scale a ms: twice the size in all). */
export const TURN_RUN_MAX = (2 * Math.PI) / RUN_TAU, ZOOM_RUN_MAX = Math.LN2 / ZOOM_RUN_TAU;
/** The last of a trail that a release is measured over, ms. */
const SPAN = 90;
export const REST_SLACK = 1.25, REST_RAMP = 30, SLOW_SLACK = 0.85, STEP_MIN = 4, STEP_MAX = 20, FIT_MIN = 4, FIT_SPAN = 30;

const sTailInt = (u) => u - u * u + (u * u * u) / 3;
const sTailVel = (u) => { const w = 1 - u; return w * w; };

/**
 * Integrate an exponential coasting decay until `3 * runEnd`, then switch to a quadratic tail
 * matching velocity and acceleration at both joins (lasting `2 * tau`). Mutates `run[key]`.
 * Shared by pattern-gestures.js and gl3.js.
 */
export function stepCoastingTail(run, speed, dt, tau, key, runEnd) {
  const tailV = 3 * runEnd;
  const k = Math.exp(-dt / tau);
  if (!run[key] && speed * k > tailV) return { k, far: tau * (1 - k) };
  const first = !run[key] && speed > tailV ? Math.min(dt, tau * Math.log(speed / tailV)) : 0;
  const u0 = run[key] || 0, duration = 2 * tau;
  const u1 = Math.min(1, u0 + (dt - first) / duration);
  const end = Math.exp(-first / tau), gain = end / sTailVel(u0);
  run[key] = u1;
  return {
    far: tau * (1 - end) + gain * duration * (sTailInt(u1) - sTailInt(u0)),
    k: gain * sTailVel(u1),
  };
}

/**
 * The time a hand's filter or a run takes its next step over, ms: the pace the page gives (`paced`), or how long ago the
 * step before was (now, prev: the frames' own times), or, where neither says, what a frame has taken so far (ms; `start`
 * before any; n: how many it is the mean of; pace: the last pace given).
 *   step(now, prev, paced)          a filter's step, 40 at most; what a frame takes is learned from these
 *   since(now, prev, paced, none)   what waits for a step since `prev`, 50 at most; `none` where nothing says
 *   ofRun(run, now, paced)          a run's, since run.prev, which is `now` after it: as `since`, but 2 where no time went by
 */
export function createStepClock(start) {
  const given = (paced) => Number.isFinite(paced) && paced > 0;
  const upTo = (most, ms) => Math.min(most, Math.max(2, ms));
  const c = {
    ms: start, n: 0, pace: 0,
    step(now, prev, paced) {
      if (given(paced)) {
        const dt = upTo(50, paced);
        if (dt >= 3 && dt <= 35) c.pace = dt;
        return dt;
      }
      if (!prev) return c.ms;
      const raw = now - prev;
      if (raw >= 3 && raw <= 35) {
        const k = c.n < 6 ? 0.5 : 0.15;
        c.ms = c.n === 0 ? raw : c.ms * (1 - k) + raw * k;
        c.n++;
      }
      return raw > 0 ? upTo(40, raw) : c.ms;
    },
    since(now, prev, paced, none = c.ms) {
      const raw = given(paced) ? paced : prev ? now - prev : 0;
      return raw > 0 ? upTo(50, raw) : none;
    },
    ofRun(run, now, paced) {
      const dt = given(paced) ? upTo(50, paced) : run.prev ? upTo(50, now - run.prev) : c.ms;
      run.prev = now;
      return dt;
    },
  };
  return c;
}

/**
 * The part that a frame of dt ms plays out of what a hand's filter holds back, tau ms the time that this takes; `loose`: it holds back so much of what it would in full, 0 to 1. A hand that takes a moving picture over from two fingers has it as closely as they had it at first, and over
 * LOOSENS ms more and more loosely. (With all of the filter at once the picture went at half its pace for two pictures, and took ten to be back at it. Until Wed 30 Dec 2026)
 */
export const LOOSENS = 250;
export const playedPart = (dt, tau, loose = 1) => { const full = 1 - Math.exp(-dt / tau); return full / (full + loose * (1 - full)); };

/** An event's own time (ms, on the page's clock); the clock's, where an event tells none. */
export const stampOf = (ev) => (ev && ev.timeStamp > 0 ? ev.timeStamp : (typeof performance !== 'undefined' ? performance.now() : 0));

/**
 * A finger's pace along `axis` ('x' or 'y') as it lets go, px a millisecond, from its last points [{ x or y, t }, ...]: over the last
 * `span` ms of them, and over the last step alone where that took longer (a browser that is busy hands over few points). None where the
 * finger lay still for `rest` ms before it let go (`now`: when it did, or null).
 */
export function fingerPace(points, axis, span, rest, now) {
  if (!points || points.length < 2) return 0;
  const last = points[points.length - 1];
  if (now !== null && now - last.t > rest) return 0;
  let first = points[points.length - 2];
  for (let i = points.length - 3; i >= 0; i--) { if (last.t - points[i].t > span) break; first = points[i]; }
  const dt = last.t - first.t;
  return dt > 0 ? (last[axis] - first[axis]) / dt : 0;
}

/** When a hand was at a place of its trail: by the event's own time (s); the page's (t) where the place has none, as a pair's. */
const when = (q) => (Number.isFinite(q.s) ? q.s : q.t);

/** A trail keeps its last `ms` (t: the page's time, as its places have it), and two places however far apart they stand. */
export function trimTrail(trail, t, ms) {
  while (trail.length > 2 && t - trail[0].t > ms) trail.shift();
}

/** A speed held to the most it may be, the same way. */
export const atMost = (v, most) => (Math.abs(v) > most ? Math.sign(v) * most : v);

/** The oldest place of a trail's last `ms`; the one before the last where the places come further apart, as where a frame takes long. */
function windowStart(trail, ms) {
  const n = trail.length, tEnd = when(trail[n - 1]);
  let from = n - 1;
  for (let i = n - 2; i >= 0 && tEnd - when(trail[i]) <= ms; i--) from = i;
  return from === n - 1 ? n - 2 : from;
}

/**
 * The share of its mean speed that a run sets out with.
 *   trail: the hand's last places, oldest first, each { x, y, s } (css px; s: the event's own time in ms; t is read
 *          where a place has no s);
 *   from:  the index of the oldest place the mean speed is taken over (to the last of the trail);
 *   up:    when the hand let go (the event's own time); not a number: it let go as it made its last move.
 * → { keep, rest, step, slope }: keep is the share, 0 to 1. The others say how it came about: the ms the hand had
 *   stood, the step of its samples, and its speed at the end as a share of its mean (below 0: it had turned back).
 */
export function releaseKeep(trail, from, up, opts = null) {
  const n = trail ? trail.length : 0, whole = { keep: 1, rest: 0, step: 0, slope: 1 };
  if (n < 2 || !(from >= 0) || from > n - 2) return whole;
  const end = trail[n - 1], first = trail[from], tEnd = when(end);
  const gaps = [];
  for (let i = from + 1; i < n; i++) gaps.push(when(trail[i]) - when(trail[i - 1]));
  gaps.sort((a, b) => a - b);
  const stepFloor = opts && Number.isFinite(opts.stepFloor) ? opts.stepFloor : STEP_MIN;
  const step = Math.min(STEP_MAX, Math.max(stepFloor, gaps[gaps.length >> 1]));
  const rest = Number.isFinite(up) ? Math.max(0, up - tEnd) : 0;
  const byRest = Math.max(0, 1 - Math.max(0, rest - REST_SLACK * step) / REST_RAMP);
  let slope = 1;
  const dx = end.x - first.x, dy = end.y - first.y, far = Math.hypot(dx, dy), span = tEnd - when(first);
  if (n - from >= FIT_MIN && span >= FIT_SPAN && far > 0) {
    // q = a + b u + c u²: u the time from the last place, in spans (-1 at the first, 0 at the last); q the way gone
    // along the line from the first place to the last, in px from the last. The mean speed is `far` a span; b is the
    // speed at the end in the same unit.
    const ux = dx / far, uy = dy / far;
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, q0 = 0, q1 = 0, q2 = 0;
    for (let i = from; i < n; i++) {
      const p = trail[i], u = (when(p) - tEnd) / span, q = (p.x - end.x) * ux + (p.y - end.y) * uy, uu = u * u;
      s0 += 1; s1 += u; s2 += uu; s3 += uu * u; s4 += uu * uu; q0 += q; q1 += q * u; q2 += q * uu;
    }
    const det = s0 * (s2 * s4 - s3 * s3) - s1 * (s1 * s4 - s3 * s2) + s2 * (s1 * s3 - s2 * s2);
    if (Math.abs(det) > 1e-9) slope = (s0 * (q1 * s4 - s3 * q2) - q0 * (s1 * s4 - s3 * s2) + s2 * (s1 * q2 - q1 * s2)) / det / far;
  }
  const bySlope = Math.max(0, Math.min(1, slope / SLOW_SLACK));
  return { keep: byRest * bySlope, rest, step, slope };
}

/**
 * The speed a hand lets go with (css px / ms): its mean over the trail's last SPAN, times releaseKeep's share;
 * null below `min`, or where the places are too close in time. trail, up: as releaseKeep's. isPen: releaseKeep's 12 ms
 * step, and penThrowFrom's window below a quarter (the 3D views); lockY: nothing down the screen; tailPeak: the last
 * 35 ms where they were much faster and went the window's way (the Pattern's whip); max: the most (the Pattern clamps
 * after its chart's gain). → { vx, vy, speed, first, end, dt, keep }: the places it was taken between, the time between
 * them (the window's, or a pencil's throw), the share.
 */
export function flingVelocity(trail, up = NaN, { isPen = false, min = 0, max = Infinity, lockY = false, tailPeak = false } = {}) {
  if (!trail || trail.length < 2) return null;
  const n = trail.length, end = trail[n - 1], tEnd = when(end), from = windowStart(trail, SPAN);
  let first = trail[from], dt = tEnd - when(first);
  if (dt < 4) return null;
  let keep = releaseKeep(trail, from, up, isPen ? { stepFloor: 12 } : null).keep;
  if (isPen && keep < 0.25) {
    const w = penThrowFrom(trail, from, up, min);
    if (w >= 0) { first = trail[w]; dt = tEnd - when(first); keep = 1; }
  }
  if (dt < 4) return null;
  let vx = (keep * (end.x - first.x)) / dt, vy = lockY ? 0 : (keep * (end.y - first.y)) / dt;
  let s = Math.hypot(vx, vy);
  // (the peak of an accelerating flick: a slow approach in the window does not dilute a fast whip at its end)
  if (tailPeak && keep >= 0.85 && n - from >= 3) {
    let tailFrom = n - 1;
    for (let i = n - 2; i >= from && tEnd - when(trail[i]) <= 35; i--) tailFrom = i;
    if (n - 1 - tailFrom >= 2) {
      const tailFirst = trail[tailFrom], tailDt = tEnd - when(tailFirst);
      if (tailDt >= 12) {
        const tvx = (keep * (end.x - tailFirst.x)) / tailDt, tvy = lockY ? 0 : (keep * (end.y - tailFirst.y)) / tailDt;
        const ts = Math.hypot(tvx, tvy);
        if (ts > 1.25 * s && ts >= 1.0 && (tvx * vx + tvy * vy) > 0.85 * s * ts) { vx = tvx; vy = tvy; s = ts; }
      }
    }
  }
  if (!Number.isFinite(s) || s < min) return null;
  if (s > max) { vx *= max / s; vy *= max / s; }
  return { vx, vy, speed: Math.min(s, max), first, end, dt, keep };
}

/** Stylus fallback fling window when pointerup arrives slightly late after fast motion, while guarding against stationary lifts. */
export const PEN_LIFT = 100, PEN_SPAN = 35;
export function penThrowFrom(trail, from, up, runMin = 0) {
  const n = trail ? trail.length : 0;
  if (n < 2 || !(from >= 0) || from > n - 2) return -1;
  const end = trail[n - 1], first = trail[from], tEnd = when(end);
  if (Number.isFinite(up) && up - tEnd >= PEN_LIFT) return -1;
  const w = windowStart(trail, PEN_SPAN), dt = tEnd - when(trail[w]), dx = end.x - trail[w].x, dy = end.y - trail[w].y;
  if (!(dt >= 4) || Math.hypot(dx, dy) / dt < runMin) return -1;
  return (end.x - first.x) * dx + (end.y - first.y) * dy > 0 ? w : -1;
}

/** Virtual half-span (css px) for Safari trackpad gesture release, matching a typical 140 px two-finger touch span on iPad. */
export const GEST_R = 70;

function axisGestureVelocity(trail, up) {
  if (!trail || trail.length < 2) return 0;
  const end = trail[trail.length - 1], from = windowStart(trail, SPAN), first = trail[from], dt = when(end) - when(first);
  if (!(dt >= 8)) return 0;
  const keep = releaseKeep(trail, from, up).keep;
  if (!(keep > 0)) return 0;
  const v = (keep * (end.x - first.x)) / (dt * GEST_R);
  return Number.isFinite(v) ? v : 0;
}

/**
 * Release velocities for Safari two-finger trackpad gestures (rotation in CW+ rad/ms and log-scale zoom in 1/ms),
 * matching iPad two-finger twist/pinch release (`createTwinRelease`'s thresholds, `TWIN_MIX`, caps, and `releaseKeep`
 * rest/deceleration attenuation). Shared by Pattern (`pattern-gestures.js`) and Surface (`gl3.js`).
 *   rotTrail:  cumulative CW+ angle samples `{ x: rotRad * GEST_R, y: 0, t, s }` (only pushed when rotation changes)
 *   zoomTrail: cumulative log-scale samples `{ x: logScale * GEST_R, y: 0, t, s }` (only pushed when scale changes)
 *   up:        `gestureend` timestamp (ms)
 * → `{ w, z, r }` or `null` when both axes are at rest / below threshold.
 */
export function gestureReleaseVelocity(rotTrail, zoomTrail, up = NaN, { allowSpin = true } = {}) {
  const wRaw = allowSpin ? axisGestureVelocity(rotTrail, up) : 0, zRaw = axisGestureVelocity(zoomTrail, up);
  const spinSp = Math.abs(wRaw) * GEST_R, zoomSp = Math.abs(zRaw) * GEST_R;
  const w = spinSp >= RUN_MIN && spinSp >= TWIN_MIX * zoomSp ? atMost(wRaw, TURN_RUN_MAX) : 0;
  const z = zoomSp >= RUN_MIN && zoomSp >= TWIN_MIX * spinSp ? atMost(zRaw, ZOOM_RUN_MAX) : 0;
  return w || z ? { w, z, r: GEST_R } : null;
}

const DEG = Math.PI / 180, PINCH_LEAP = 0.35, TWIST_LEAP = 40;
/**
 * What Safari tells of two fingers on a trackpad in its gesture events, for the Pattern and the Surface. ev.scale and
 * ev.rotation (degrees, clockwise positive) are counted from the start of the gesture; what moves the picture is what
 * they changed by since they were last seen. A pinch and a twist made together may come as one run of events or as two
 * that overlap, each with the other's number at rest (1, or 0): so each has its own count, a number at rest is not
 * read, and the counts begin anew only when no run is under way. A number that leaps (a run whose start or end was not
 * seen here) is taken up from where it is, and moves nothing.
 *   T.runs                 how many runs are under way;  T.start(), T.end()  one more, one fewer;  T.reset()  none
 *   T.read(ev)             takes a gesturechange in: what it changed is T.dZm (the log of the scale) and T.dRo (radians,
 *                          clockwise). False where no run was under way: its numbers are only taken up
 *   T.zoomed(d, t, s), T.turned(d, t, s)   the picture went that far, at the page's time t and the event's own s (ms)
 *   T.release(up, opts)    the speeds the fingers let go with (gestureReleaseVelocity)
 */
export function createGestureTracker() {
  const rotTrail = [], zoomTrail = [];
  let scale = 1, rot = 0, rotAcc = 0, zoomAcc = 0;
  // seamZm, seamRo: a second run has begun, or one of two has ended, with the fingers still on the pad. WebKit
  // keeps one count of each number (its public source: EventHandler.h, m_gestureLastDiameter and
  // m_gestureLastRotation), made up from what each trackpad event adds; whether it counts on across such a seam or
  // begins again from rest is in the part of it that is not public. So the next number is read against both, where
  // the count stood and rest, and the nearer is what Safari did: nothing leaps either way.
  let seamZm = false, seamRo = false;
  const mark = (trail, far, t, s) => { trail.push({ x: far * GEST_R, y: 0, t, s }); trimTrail(trail, t, 140); };
  const T = {
    runs: 0, dZm: 0, dRo: 0,
    reset() {
      T.runs = 0; scale = 1; rot = 0; rotAcc = 0; zoomAcc = 0;
      rotTrail.length = 0; zoomTrail.length = 0;
      seamZm = false; seamRo = false;
    },
    start() {
      if (T.runs <= 0) T.reset(); else { seamZm = true; seamRo = true; }
      T.runs++;
    },
    end() {
      T.runs = Math.max(0, T.runs - 1);
      if (T.runs > 0) { seamZm = true; seamRo = true; }
    },
    read(ev) {
      const sc = Number.isFinite(ev.scale) && ev.scale > 0 && ev.scale !== 1 ? ev.scale : null;
      const ro = Number.isFinite(ev.rotation) && ev.rotation !== 0 ? ev.rotation : null;
      if (T.runs <= 0) { T.reset(); T.runs = 1; scale = sc || 1; rot = ro || 0; return false; }
      T.dZm = 0; T.dRo = 0;
      if (sc !== null) {
        if (seamZm) { seamZm = false; if (Math.abs(Math.log(sc)) < Math.abs(Math.log(sc / scale))) scale = 1; }
        const d = Math.log(sc / scale); scale = sc; if (Math.abs(d) < PINCH_LEAP) T.dZm = d;
      }
      if (ro !== null) {
        if (seamRo) { seamRo = false; if (Math.abs(ro) < Math.abs(ro - rot)) rot = 0; }
        const d = ro - rot; rot = ro; if (Math.abs(d) < TWIST_LEAP) T.dRo = d * DEG;
      }
      return true;
    },
    zoomed(d, t, s) { zoomAcc += d; mark(zoomTrail, zoomAcc, t, s); },
    turned(d, t, s) { rotAcc += d; mark(rotTrail, rotAcc, t, s); },
    release: (up, opts) => gestureReleaseVelocity(rotTrail, zoomTrail, up, opts),
  };
  return T;
}

/** Shared two-finger touch release constants for Pattern and Surface (n-1214-091547); TWIN_SPREAD: a pair no further apart (px) tells no turn and no zoom. */
export const TWIN_LIFT = 70, TWIN_SLIDES = 1.5, TWIN_MIX = 0.5, TWIN_SPREAD = 24;

/**
 * Whole-frame two-finger pair snapshot tracker: waits until both fingers report before stamping `trail`
 * so alternating single-finger pointermove deliveries never inflate angular or spread velocity.
 */
export function createTwinTracker(maxSpanMs = 120) {
  const trail = [];
  let half = null, solo = 0;
  const keep = (mk) => {
    trail.push(mk);
    trimTrail(trail, mk.t, maxSpanMs);
  };
  return {
    trail,
    mark(ax, ay, bx, by, t, id = undefined) {
      const at = { x: (ax + bx) / 2, y: (ay + by) / 2, d: Math.hypot(bx - ax, by - ay), a: Math.atan2(by - ay, bx - ax), t };
      if (id === undefined || (half && half.id !== id)) { half = null; solo = 0; keep(at); }
      else { if (half) { keep(half.at); solo++; } half = { id, at }; }
    },
    finish() {
      const h = half; half = null;
      if (h && solo > 0) keep(h.at);
    },
    reset() {
      trail.length = 0; half = null; solo = 0;
    },
  };
}

/**
 * Summarize a two-finger touch trail over its last SPAN for release inertia; null where the pair has stood 70 ms.
 * Shared by Pattern (`pattern-gestures.js`) and Surface (`gl3.js`).
 */
export function twinWindow(tr, { now, lockY = false }) {
  if (!tr || tr.length < 2) return null;
  const end = tr[tr.length - 1];
  if (now - end.t > 70) return null;
  const first = tr[windowStart(tr, SPAN)], dt = end.t - first.t;
  if (dt < 8) return null;
  const sx = end.x - first.x, sy = lockY ? 0 : end.y - first.y;
  const da = Math.atan2(Math.sin(end.a - first.a), Math.cos(end.a - first.a));
  const parted = Math.abs(end.d - first.d) / 2, arc = (Math.abs(da) * (end.d + first.d)) / 4;
  return { first, end, dt, sx, sy, slid: Math.hypot(sx, sy), da, parted, arc };
}
/** The same, where the pair stood apart and did more than slide (the way of a turn or of a zoom); null where it did not. */
export function twinRound(tr, opts) {
  const wv = twinWindow(tr, opts);
  if (!wv || !(wv.end.d > TWIN_SPREAD && wv.first.d > TWIN_SPREAD)) return null;
  return wv.slid > TWIN_SLIDES * Math.max(wv.arc, wv.parted) ? null : wv;
}

/**
 * Two-finger touch spin (CW+ rad/ms) and zoom (log-scale/ms) release velocities for 3D views (Surface `gl3.js`),
 * matching Pattern's thresholds (`createTwinRelease`), `TWIN_MIX`, `TWIN_SLIDES`, and velocity caps (n-1214-091547).
 */
export function twinReleaseVelocities(tr, { now, allowSpin = true, allowZoom = true }) {
  const wv = twinRound(tr, { now });
  if (!wv) return null;
  const far = Math.max(wv.end.d / 2, 1);
  let w = 0, z = 0;
  if (allowSpin && wv.arc >= TWIN_MIX * wv.parted) {
    const rw = wv.da / wv.dt;
    if (Number.isFinite(rw) && Math.abs(rw) * far >= RUN_MIN) w = atMost(rw, TURN_RUN_MAX);
  }
  if (allowZoom && wv.parted >= TWIN_MIX * wv.arc) {
    const rz = Math.log(wv.end.d / wv.first.d) / wv.dt;
    if (Number.isFinite(rz) && Math.abs(rz) * far >= RUN_MIN) z = atMost(rz, ZOOM_RUN_MAX);
  }
  return w || z ? { w, z, r: far } : null;
}
