// render3d-shutter.js — the shutter of the 3D pane as numbers (why and how: "The shutter", at the top of render3d.js): with
// how many moments a step of the camera is exposed, where each of them stands, how they add up, and what is given up
// when the frames come late. Pure: no DOM, no GL.

import { qSlerp } from './render3d-camera.js';

export const EXPOSE_GAP = 1;              // css px: the most two neighbouring moments are apart where the picture goes fastest
export const EXPOSE_MOST = 48;            // the most moments one frame is drawn with (the cap) ...
export const EXPOSE_BUDGET = 40e6;        // ... and the starting budget in pixels: a canvas of 2.4 million pixels gets 16.
                                          // (An Apple M4 draws a million pixels of one moment in 0.21 ms: the 532 globe of 19 515
                                          // triangles with its print, 4, 8, 16, 31 and 46 moments in 5.3, 8.5, 11.3, 19.5 and 26.7 ms
                                          // a frame of the whole page against 3.9 ms sharp; headless Chrome on Metal, Sat 12 Dec 2026.
                                          // 16 leaves a third of a frame of 60 Hz for all else: frames first.)
export const EXPOSE_LEAST = 4;            // the fewest: an exposed frame is never one sharp picture (and its edges are smoothed by its moments)
export const EXPOSE_LAYERS = 8;           // so many moments are drawn, each into a layer of its own, before one pass adds them up
export const EXPOSE_MIN = 0.35;           // css px: a step in which nothing goes further is drawn sharp (as the Surface's, gl3.js SMEAR_MIN)
export const EXPOSE_SAMPLES = 128;        // so many of the surface's vertices are followed across a step
export const EXPOSE_LATE_MS = 25;         // the screen's frame after an exposed one is late when it comes later than this (a frame of 60 Hz was passed over)
export const EXPOSE_WARM_MS = 250;        // so long after a still with nothing drawn since, the shutter's buffers and pipelines are made ready
export const CONTINUE_MS = 100;           // a view set from outside goes on from a motion drawn no longer ago than this ...
export const WHEEL_MS = 150;              // ... or from a wheel turned over the canvas no longer ago than this

/** sRGB's curve and its inverse for one value in 0 .. 1 (the twins of the shaders' toLin and toSrgb). */
export function srgbToLin(v) { return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
export function linToSrgb(v) { return v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055; }

/** The most moments a frame of so many pixels is drawn with: the cap, and no more than the budget of pixels pays for. */
export function capFor(pixels) { return Math.max(EXPOSE_LEAST, Math.min(EXPOSE_MOST, Math.floor(EXPOSE_BUDGET / Math.max(1, pixels)))); }
// The fixed pixel budget left visible copies on large canvases even
// when the GPU had time to spare. Try four more full-resolution poses
// after three distinct, cheap GPU timings at the cap. Never increase
// the work by more than half, or by more than one group of layers.
// Repeated pressure, a queue or stale samples withdraw the extra work.
// The independent frame-clock guard can always lower the cap further.
export function createMotionBudget() {
  let cheap = 0, hot = 0, extra = 0, since = 0, last = 0;
  const reset = () => { cheap = hot = extra = since = last = 0; };
  function record(n, base, metrics) {
    const { gpuFrameSeq: frame, gpuSampleFrame: sample, gpuMs: ms } = metrics;
    if (n < base || !metrics.timerSupported) { reset(); return; }
    if (!since) since = frame;
    if (metrics.gpuInFlight >= 2 || frame - (last || since) > 8) { reset(); return; }
    if (!(sample >= since && sample > last && sample <= frame && ms > 0)) return;
    last = sample;
    // Leave 4.7 ms of a 60 Hz frame for compositing and other work.
    // Estimate the price of the next four poses from the current limit.
    const at = base + extra;
    cheap = n >= at && ms * (at + 4) <= 12 * at ? cheap + 1 : 0;
    hot = ms > 12 ? hot + 1 : 0;
    if (hot >= 2 || ms > 16) { reset(); return; }
    if (cheap >= 3) {
      extra = Math.min(extra + 4, Math.floor(base / 2), EXPOSE_LAYERS);
      cheap = 0;
      since = frame + 1;
    }
  }
  return { get extra() { return extra; }, record, reset };
}

/**
 * With how many moments a step is exposed in which the fastest point goes `travel` css px: so many that neighbours
 * are no more than `gap` apart, `most` at the most and EXPOSE_LEAST at the least. -> { n, gap, capped }: n = 0 for a
 * step too short to expose; gap: how far apart the moments are there; capped: `most` allowed fewer than were wanted.
 */
export function momentsFor(travel, most = EXPOSE_MOST, gap = EXPOSE_GAP) {
  if (!(travel >= EXPOSE_MIN)) return { n: 0, gap: 0, capped: false };
  const want = Math.max(EXPOSE_LEAST, Math.ceil(travel / gap - 1e-9));
  const n = Math.max(EXPOSE_LEAST, Math.min(Math.round(most) || EXPOSE_LEAST, want));
  return { n, gap: travel / n, capped: n < want };
}
/**
 * The camera at the part f (0 .. 1) of the way from the camera a to the camera b ({ q, zl, center, radius }; zl the
 * log of the zoom): the view turned at a steady rate about one axis, the zoom and the radius in proportion, the
 * centre along a line. Fills and returns `out`.
 */
export function cameraBetween(a, b, f, out) {
  qSlerp(a.q, b.q, f, out.q);
  out.zl = a.zl + (b.zl - a.zl) * f;
  for (let i = 0; i < 3; i++) out.center[i] = a.center[i] + (b.center[i] - a.center[i]) * f;
  out.radius = a.radius > 0 && b.radius > 0 ? a.radius * Math.pow(b.radius / a.radius, f) : b.radius;
  if (a.put && b.put) out.put = a.put.map((v, i) => v + (b.put[i] - v) * f);     // (and where a hand has put it in its pane)
  return out;
}
/**
 * The longest way, in css px, that one of the points pts[3k .. 3k + 2] (k = 0, stride, 2 stride ... below count)
 * goes on a canvas of cssW by cssH between the camera pvA and the camera pvB (proj * view, column-major). A point
 * counts if it is in front of the eye in both and inside the canvas in one of them: what is never in the picture
 * leaves no trace in it.
 */
export function screenTravel(pvA, pvB, pts, count, stride, cssW, cssH) {
  const hw = 0.5 * cssW, hh = 0.5 * cssH;
  let far = 0;
  for (let k = 0; k < count; k += stride) {
    const x = pts[3 * k], y = pts[3 * k + 1], z = pts[3 * k + 2];
    const wa = pvA[3] * x + pvA[7] * y + pvA[11] * z + pvA[15], wb = pvB[3] * x + pvB[7] * y + pvB[11] * z + pvB[15];
    if (!(wa > 1e-9) || !(wb > 1e-9)) continue;
    const ax = (pvA[0] * x + pvA[4] * y + pvA[8] * z + pvA[12]) / wa, ay = (pvA[1] * x + pvA[5] * y + pvA[9] * z + pvA[13]) / wa;
    const bx = (pvB[0] * x + pvB[4] * y + pvB[8] * z + pvB[12]) / wb, by = (pvB[1] * x + pvB[5] * y + pvB[9] * z + pvB[13]) / wb;
    if ((ax < -1 || ax > 1 || ay < -1 || ay > 1) && (bx < -1 || bx > 1 || by < -1 || by > 1)) continue;
    const d = Math.hypot((bx - ax) * hw, (by - ay) * hh);
    if (d > far) far = d;
  }
  return far;
}
/**
 * Where in its pixel each of the n moments of an exposure is drawn: out[2i], out[2i + 1] in device px from the
 * pixel's middle (Halton's points of bases 2 and 3, their mean taken off: within about half a px). A moment is drawn
 * with one sample a pixel; added up, the moments smooth the edges that the motion does not, as a still's samples do.
 */
export function exposureJitter(n, out) {
  let mx = 0, my = 0;
  for (let i = 0; i < n; i++) {
    let x = 0, y = 0;
    for (let k = i + 1, f = 0.5; k > 0; k >>= 1, f *= 0.5) x += f * (k & 1);
    for (let k = i + 1, f = 1 / 3; k > 0; k = Math.floor(k / 3), f /= 3) y += f * (k % 3);
    out[2 * i] = x - 0.5; out[2 * i + 1] = y - 0.5;
    mx += x - 0.5; my += y - 0.5;
  }
  for (let i = 0; i < n; i++) { out[2 * i] -= mx / n; out[2 * i + 1] -= my / n; }
  return out;
}
/** The camera Mc (cameraMatrices) with its whole picture moved by sx of the canvas's half width and sy of its half height. */
export function shiftCamera(Mc, sx, sy) {
  const p = Mc.proj, pv = Mc.pv;
  p[8] -= sx; p[9] -= sy;                  // (clip x += sx * w, with w = -z of the view)
  for (let c = 0; c < 4; c++) { pv[4 * c] += sx * pv[4 * c + 3]; pv[4 * c + 1] += sy * pv[4 * c + 3]; }
  return Mc;
}
/**
 * A mark a caller lays over the canvas, in a frame that was exposed. It is an element of the page, set down once a frame, and no
 * shutter takes it: sharp, beside a picture that is smeared, it would be seen as a row of copies. So it is drawn
 * over the way its point went while the shutter was open, as the Surface's marks are (gl3-names.js; his note
 * of Sun 6 Dec 2026, 07:03: "I'm seeing ghosting for the generator symbols ... It's missing motion blur"): stretched
 * along that way by its length, about the way's middle, and fainter by as much as it is longer, as a thing of its
 * size smeared over that way is. (wx, wy): the way, css px, from where the point stood as the shutter opened to
 * where it stands; size: the label's own size along it. null: a way shorter than LABEL_SMEAR_MIN, drawn sharp.
 * (It is the page that blends it, on stored values and not in linear light: a mark of a few px, not the picture.)
 */
export const LABEL_SMEAR_MIN = 1.5, LABEL_FAINTEST = 0.16;     // (gl3-names.js: MARK_SMEAR_MIN, MARK_FAINTEST)
export function smearOf(wx, wy, size) {
  const way = Math.hypot(wx, wy);
  if (!(way >= LABEL_SMEAR_MIN) || !Number.isFinite(way)) return null;
  const ang = Math.atan2(wy, wx), k = 1 + way / Math.max(1, size);
  return {
    way, ang, k, opacity: Math.max(LABEL_FAINTEST, 1 / k),
    // (after the translation to the way's middle; about the element's own middle, where its transforms turn)
    tf: ` rotate(${ang.toFixed(4)}rad) scaleX(${k.toFixed(3)}) rotate(${(-ang).toFixed(4)}rad)`,
  };
}

/**
 * What an exposure puts on a transparent canvas, for one channel: the moments' premultiplied values c[i] with their
 * covers a[i] (all sRGB-coded, as a canvas holds them), seen over a ground `back`. -> { x, c, a }: x, what the eye
 * is to be shown (the mean, in linear light, of what each moment shows over the ground), and the premultiplied value
 * c with the cover a that show it there: c + (1 - a) * back = x, with 0 <= c <= a. a is the mean cover where that
 * can show x, and more where it cannot (a light sheet half the time over a dark ground is lighter than half the
 * sheet's value laid over it). The twin of EXPOSE_ADD_FS and EXPOSE_OUT_FS, for the tests.
 */
export function exposedValue(c, a, back) {
  const n = c.length;
  let lin = 0, cover = 0;
  for (let i = 0; i < n; i++) { lin += srgbToLin(Math.min(1, Math.max(0, c[i] + (1 - a[i]) * back))) / n; cover += a[i] / n; }
  const x = linToSrgb(Math.min(1, Math.max(0, lin)));
  const A = Math.min(1, Math.max(cover, (x - back) / Math.max(1 - back, 1e-4), 0));
  return { x, c: Math.min(A, Math.max(0, x - (1 - A) * back)), a: A };
}

/**
 * Frames first (after blur3.js's createGuard, which keeps the Surface's shutter to its frames; here the cap is a
 * count of moments, taken down a ladder). const G = createExposureGuard(); at every frame of the screen that
 * follows an exposed one:
 *   G.heed(n, late, apart)   that exposed frame had n moments; the screen's next frame came late (a frame of 60 Hz
 *                            or more was passed over) or on time, `apart` frames after the one before it
 * When `late` of the last `watch` such frames came late, less is drawn from then on: G.most, the most moments for
 * one exposure, goes below what the late frames had, by a rung at the least and by as much as they were too long
 * (frames two apart: half the moments; what a frame costs grows with them), down to EXPOSE_LEAST and no further (a
 * moving frame is never left sharp). A late frame of fewer than EXPOSE_BLAME moments is not the moments' doing and
 * is not counted, while more than that are allowed. A frame late now and then changes nothing. What was taken is tried again a rung at a
 * time, when `calm` frames with as many moments as are allowed have come on time; a try that fails puts the next
 * one twice as far off, 64 times `calm` at the most. When the cheapest exposure comes late too and the frames are no
 * closer together than they were when the first rung was taken (SAME of that or more), the moments are not what
 * makes them late: all is given back, and the guard looks away (G.away frames, twice as long each time it happens
 * again) or until `watch` frames in a row have come on time. G.reset() gives all back at once.
 */
const EXPOSE_LADDER = [48, 40, 32, 24, 20, 16, 12, 8, 6, 4];
const EXPOSE_SAME = 0.8;
export const EXPOSE_BLAME = 8;
export function createExposureGuard(top = EXPOSE_MOST, watch = 60, late = 5, calm = 300) {
  const rungs = [top, ...EXPOSE_LADDER.filter((v) => v < top && v >= EXPOSE_LEAST)];      // from the most down
  const least = rungs[rungs.length - 1];
  const G = { cap: top, most: top, away: 0 };
  let ring = [], good = 0, wait = calm, tried = 0, fall = null, onTime = 0, lookAgain = calm;
  const below = (n) => { for (const v of rungs) if (v < n) return v; return least; };
  const above = (n) => { let r = top; for (const v of rungs) if (v > n) r = v; return r; };
  const atOrBelow = (x) => { for (const v of rungs) if (v <= x) return v; return least; };
  const forget = (keepAway) => { ring = []; good = 0; wait = calm; tried = 0; fall = null; onTime = 0; if (!keepAway) { G.away = 0; lookAgain = calm; } };
  G.heed = (n, isLate, apart = isLate ? 2 : 1) => {
    onTime = isLate ? 0 : onTime + 1;
    if (G.away > 0) { if (onTime >= watch) { G.away = 0; lookAgain = calm; } else G.away--; return; }
    if (onTime >= watch) fall = null;
    const blamed = isLate && (n >= EXPOSE_BLAME || G.most <= EXPOSE_BLAME);
    ring.push({ n: blamed ? Math.max(1, n) : 0, apart }); if (ring.length > watch) ring.shift();
    const lateOnes = ring.filter((e) => e.n > 0);
    if (lateOnes.length >= late) {
      const mean = ring.reduce((s, e) => s + e.apart, 0) / ring.length;
      if (G.most <= least) {
        if (fall && mean >= EXPOSE_SAME * fall.mean) { G.most = fall.most; forget(true); G.away = lookAgain; lookAgain = Math.min(2 * lookAgain, 64 * calm); }
        else ring = [];
        return;
      }
      if (!fall) fall = { most: G.most, mean };
      const at = Math.min(G.most, Math.max(...lateOnes.map((e) => e.n)));
      if (tried && at >= tried) wait = Math.min(2 * wait, 64 * calm);
      tried = 0;
      const tooLong = lateOnes.reduce((sum, e) => sum + e.apart, 0) / lateOnes.length;
      G.most = Math.min(below(at), atOrBelow(at / Math.max(1, tooLong)));
      ring = []; good = 0;
      return;
    }
    if (isLate) return;
    if (n >= G.most && ++good >= wait) {
      good = 0;
      if (G.most < G.cap) { G.most = above(G.most); tried = G.most; ring = []; }
      else { tried = 0; wait = calm; }                                     // (all of it is back and has held)
    }
  };
  G.reset = () => { G.most = G.cap; forget(false); };
  return G;
}
