// Measure motion *in* the print. A wheel event, the actuator's dt and a
// completed frame are all different from dye travelling across the view.
// Two looks at the same sixteen patches, separated by about 100 ms, use
// one coordinate system (CSS pixels). No pixel data leaves the page.
import { FRINGE_CONTRAST, FRINGE_PATCH_LIMIT } from '../tools/jerk-daily/lib/fringe.mjs';
import { BAND_MAX, RIB, bandBytes, measureBandSample, ribsFlagged } from './jet-bands.js';
import { GROUND_LIMIT, GROUND_LUMA } from '../tools/jerk-daily/lib/jet-ground.mjs';
export const PATCH_COUNT = 16, SIDE = 16, LOOK_BYTES = PATCH_COUNT * SIDE * SIDE;
// A burst spans two whole cycles when the picture advances only on
// every fourth draw. Nine 16 by 16 RGB samples share one async read.
export const PICTURE_COUNT = 9, PICTURE_BYTES = 16 * 16 * 4;
const isPulse = (peak, typical) => peak >= 1 && peak >= 4 * typical;

// fidelity-gl samples a square 90% of the short side. Keep the 120
// points inside a 35% radius. No rim, exterior or additional readback.
const interior = [];
for (let i = 0; i < 256; i++) {
  const r2 = (i % 16 - 7.5) ** 2 + (Math.floor(i / 16) - 7.5) ** 2;
  if (r2 * (0.9 / 16) ** 2 <= 0.35 ** 2) interior.push(i * 4);
}

function sampleGround(m, frames, pixels) {
  if (!frames.every(f => f.ground)) return false;
  const moving = frames.some(f => f.ground === 'moving');
  const bins = new Uint8Array(256);
  let raised = 0, peak = 0;
  for (let f = 0; f < PICTURE_COUNT; f++) {
    bins.fill(0);
    let bright = 0;
    for (const offset of interior) {
      const i = f * PICTURE_BYTES + offset;
      const luma = Math.round(0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]);
      bins[luma]++;
    }
    // The 18th darkest sample. Require bright ink in the same frame
    // so a uniform clear, loading screen or flat fill cannot fire.
    let k = 0, count = bins[0];
    while (count < 18 && k < 255) count += bins[++k];
    for (let i = Math.max(110, k + 30); i < 256 && bright < 3; i++) bright += bins[i];
    peak = Math.max(peak, k);
    if (k >= GROUND_LUMA && bright >= 3) raised++;
  }
  const g = m.ground ??= { bursts: 0, raised: 0, moving: 0, raisedMoving: 0, peak: 0 };
  g.bursts++;
  if (moving) g.moving++;
  g.peak = Math.max(g.peak, peak);
  if (raised < 8) return false;
  g.raised++;
  if (moving) g.raisedMoving++;
  return g.raised === GROUND_LIMIT;
}

function comparePictures(m, frames, pixels) {
  if (pixels.length < PICTURE_COUNT * PICTURE_BYTES) return;
  if (m.picturePairs == null) Object.assign(m, {
    picturePairs: 0, pictureHeld: 0, pictureMaxRun: 0, pictureMs: 0, pictureUnclear: 0,
    pictureFixedPairs: 0, pictureFixedHeld: 0, pictureFixedMs: 0,
  });
  // A flat or unseeded patch cannot show motion. Ignore alpha. Hold
  // means identical sampled RGB values, with no perceptual threshold.
  const before = m.pictureHeld, unclear = m.pictureUnclear, fixed = m.pictureFixedPairs;
  const changes = [];
  let shortest = Infinity, longestMs = 0;
  let streak = 0, longest = 0, previousDetailed = false;
  for (let i = 0; i < PICTURE_COUNT; i++) {
    const base = i * PICTURE_BYTES;
    let detailed = false, difference = 0;
    for (let j = base; j < base + PICTURE_BYTES; j += 4) {
      for (let c = 0; c < 3; c++) {
        const v = pixels[j + c];
        if (Math.abs(v - pixels[base + c]) >= 8) detailed = true;
        if (i) difference += Math.abs(v - pixels[j + c - PICTURE_BYTES]);
      }
    }
    if (i > 0) {
      if (detailed && previousDetailed) {
        const dt = frames[i].t - frames[i - 1].t;
        const identical = difference === 0;
        m.picturePairs++; m.pictureMs += dt;
        streak = identical ? streak + 1 : 0;
        if (identical) m.pictureHeld++;
        longest = Math.max(longest, streak);
        if (frames[i].fixed && frames[i - 1].fixed) {
          m.pictureFixedPairs++; m.pictureFixedMs += dt;
          if (identical) m.pictureFixedHeld++;
          shortest = Math.min(shortest, dt);
          longestMs = Math.max(longestMs, dt);
          changes.push(difference / (PICTURE_BYTES * 0.75));
        }
      } else {
        m.pictureUnclear++; streak = 0;
      }
    }
    previousDetailed = detailed;
  }
  m.pictureMaxRun = Math.max(m.pictureMaxRun, longest);
  // Flag the reported half/quarter-rate pattern only in a complete
  // run with evidence of change. A perfectly still scene and a blank
  // one both retain their measurements without a motion verdict.
  const held = m.pictureHeld - before, pairs = PICTURE_COUNT - 1;
  if (unclear === m.pictureUnclear && held >= pairs / 2 && held < pairs) {
    return { kind: 'sampled-scene-repeat', t: frames[pairs].t, zeroFrac: held / pairs, streak: longest };
  }
  // At 532 every scene changed. Every sixth update was much larger.
  // Only compare equal-cadence draws with the camera at rest. A long
  // browser interval is itself sufficient to produce a larger delta.
  if (!held && m.pictureFixedPairs - fixed === pairs && longestMs <= shortest * 1.25) {
    const typical = median(changes), peak = changes[pairs - 1];
    m.pictureDeltaRuns = (m.pictureDeltaRuns || 0) + 1;
    // Keep the burst that emitted the episode's first alert. A bigger
    // absolute change during steady motion can have a smaller ratio.
    if (m.pictureDeltaRuns === 1 || (!isPulse(m.pictureDeltaPeak, m.pictureDeltaMedian) &&
        (isPulse(peak, typical) || peak - typical > m.pictureDeltaPeak - m.pictureDeltaMedian))) {
      m.pictureDeltaMedian = typical;
      m.pictureDeltaPeak = peak;
    }
    if (isPulse(peak, typical)) {
      return { kind: 'sampled-scene-pulse', t: frames[pairs].t, score: +(peak / typical).toFixed(2), thresh: 4 };
    }
  }
}
const median = a => {
  a.sort((x, y) => x - y);
  return (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2;
};

// Match the central 8 by 8 texels with four texels of search room on each
// side. Work on differences from the patch mean, so a uniform change in
// brightness alone has no displacement. Reject flat or one-dimensional
// patches, a minimum on the search boundary, and poor fits.
function patchShift(a, b, offset) {
  let xx = 0, xy = 0, yy = 0, energy = 0, sum = 0;
  for (let y = 4; y < 12; y++) for (let x = 4; x < 12; x++) {
    const i = offset + y * SIDE + x;
    const gx = (a[i + 1] - a[i - 1]) / 2, gy = (a[i + SIDE] - a[i - SIDE]) / 2;
    xx += gx * gx; xy += gx * gy; yy += gy * gy;
    sum += a[i]; energy += a[i] * a[i];
  }
  energy -= sum * sum / 64;
  if (energy < 64 * 4 || xx * yy - xy * xy < 0.01 * (xx + yy) ** 2 || !(xx + yy)) return null;
  function cost(dx, dy) {
    const d = dy * SIDE + dx;
    let s = 0, q = 0;
    for (let y = 4; y < 12; y++) for (let i = offset + y * SIDE + 4, end = i + 8; i < end; i++) {
      const v = a[i] - b[i + d];
      s += v; q += v * v;
    }
    return q - s * s / 64;
  }
  let best = cost(0, 0), dx = 0, dy = 0;
  if (!best) return 0;
  for (let v = -4; v <= 4; v++) for (let u = -4; u <= 4; u++) {
    const c = cost(u, v);
    if (c < best || (c === best && u * u + v * v < dx * dx + dy * dy)) {
      best = c; dx = u; dy = v;
    }
  }
  if (best > energy * 0.35 || Math.abs(dx) === 4 || Math.abs(dy) === 4) return null;
  if (!best) return Math.hypot(dx, dy);
  // Subpixel correction by a least-squares fit of both components of the
  // image gradient. Recompute at the matched position, excluding a DC shift.
  let sx = 0, sy = 0, sd = 0, xd = 0, yd = 0;
  xx = xy = yy = 0;
  for (let y = 4; y < 12; y++) for (let x = 4; x < 12; x++) {
    const i = offset + y * SIDE + x, j = i + dy * SIDE + dx;
    const gx = (b[j + 1] - b[j - 1]) / 2, gy = (b[j + SIDE] - b[j - SIDE]) / 2, d = a[i] - b[j];
    xx += gx * gx; xy += gx * gy; yy += gy * gy;
    sx += gx; sy += gy; sd += d; xd += gx * d; yd += gy * d;
  }
  xx -= sx * sx / 64; xy -= sx * sy / 64; yy -= sy * sy / 64;
  xd -= sx * sd / 64; yd -= sy * sd / 64;
  const det = xx * yy - xy * xy;
  if (!(det > 0.01 * (xx + yy) ** 2)) return null;
  const u = (yy * xd - xy * yd) / det, v = (xx * yd - xy * xd) / det;
  if (Math.hypot(u, v) > 1.2) return null;
  return Math.hypot(dx + u, dy + v);
}

export function dyeShift(a, b, pitch) {
  const shifts = [];
  for (let i = 0; i < PATCH_COUNT; ++i) {
    const shift = patchShift(a, b, i * SIDE * SIDE);
    if (shift !== null) shifts.push(shift);
  }
  return shifts.length < 3 ? null : { travelPx: pitch * median(shifts), patches: shifts.length };
}

export function createJetMotion({ emit, tc } = {}) {
  let window = null, last = null, first = null, due = 0, fixedSince = null;
  let lastW, lastH, lastSolver, lastChild;
  let burst = null, nextBurst = 0, tile = 0;
  const reported = new Set();
  function interrupt() {
    burst = first = last = fixedSince = null;
  }
  // Keep the GPU budget across window boundaries, including rapid view changes.
  function reset() { interrupt(); tc?.reset(); window = null; reported.clear(); }
  function frame(t, solver, fixed, w, h, child, clock) {
    if (!Number.isFinite(t)) { interrupt(); return null; }
    const m = window ??= {
      v: 1, solver, frames: 0, wallMs: 0, clockFrames: 0, clockMs: 0, simMs: 0, steps: 0,
      childFrames: 0, childClockMs: 0, childSimMs: 0, childSteps: 0,
      fixedFrames: 0, pairs: 0, unmatchedPairs: 0, observedMs: 0, travelPx: 0, patches: 0,
      dyeRequests: 0, dyeReads: 0,
    };
    if (solver !== m.solver) m.solver = 'mixed';
    // The CSS pane can change while the texture stays the same size.
    // Never pair opposite sides of a solver or zoom-layer transition.
    if (last != null && (w !== lastW || h !== lastH || solver !== lastSolver || child !== lastChild))
      burst = first = fixedSince = null;
    lastW = w; lastH = h; lastSolver = solver; lastChild = child;
    const elapsed = last == null ? 0 : t - last;
    last = t;
    m.frames++;
    if (child) m.childFrames++;
    if (elapsed > 0) {
      m.wallMs += elapsed;
      // No interval before the first frame. Zero advance on a held step
      // is a reading. Missing instrumentation is not.
      if (Number.isFinite(clock?.ms)) {
        m.clockFrames++; m.clockMs += elapsed; m.simMs += clock.ms; m.steps += clock.steps;
      }
      if (child && Number.isFinite(clock?.childMs)) {
        m.childClockMs += elapsed; m.childSimMs += clock.childMs; m.childSteps += clock.childSteps;
      }
    }
    if (!fixed || !Number.isFinite(w) || !Number.isFinite(h) || Math.min(w, h) < 96 || elapsed < 0 || elapsed > 250) {
      first = fixedSince = null;
      return null;
    }
    m.fixedFrames++;
    fixedSince ??= t;
    if (first && t - first.t > 200) first = null;
    if (t - fixedSince < 32 || (first ? t - first.t < 90 : t < due)) return null;
    m.dyeRequests++;
    if (!first) {
      // Cover a tenth of the short edge per patch. Sparse jets may
      // leave most of a new scene blank for the first second.
      const edge = Math.min(w, h);
      first = { t, edge, pitch: Math.min(8, Math.max(1, edge / 160)), bytes: null };
      due = t + 1000;
      const a = first;
      return { w, h, pitch: a.pitch, receive(bytes) {
        if (m !== window) return;
        m.dyeReads++;
        a.bytes = bytes.slice();
      } };
    }
    const a = first;
    first = null;
    return { w, h, pitch: a.pitch, receive(bytes) {
      if (m !== window) return;
      m.dyeReads++;
      if (!a.bytes) return;
      const match = dyeShift(a.bytes, bytes, a.pitch);
      if (!match) { m.unmatchedPairs++; return; }
      m.pairs++; m.observedMs += t - a.t; m.travelPx += match.travelPx; m.patches += match.patches;
      // Normalize each matched distance before summing. Neither the last
      // canvas size nor the clamped sampling pitch identifies earlier panes.
      m.travelPct = (m.travelPct ?? 0) + 100 * match.travelPx / a.edge;
      m.minShortPx = Math.min(m.minShortPx ?? a.edge, a.edge);
      m.maxShortPx = Math.max(m.maxShortPx ?? a.edge, a.edge);
    } };
  }
  // Unlike the dye measurement this also observes a moving camera. A
  // missed draw, resize, context loss or reset invalidates the sequence.
  function picture(t, fixed, w, h, magnified = false, ground = null) {
    const m = window;
    if (!m || t !== last || !(Math.min(w, h) >= 96)) { burst = null; return null; }
    if (burst && (burst.w !== w || burst.h !== h || burst.frame + 1 !== m.frames ||
        t <= burst.t || t - burst.t > 250)) burst = null;
    if (!burst) {
      if (t < nextBurst) return null;
      burst = { w, h, frames: [] };
      nextBurst = t + 1000;
    }
    const b = burst, index = b.frames.length;
    b.t = t; b.frame = m.frames;
    const inspect = magnified && Math.min(w, h) >= 320;
    b.frames.push({ t, fixed: !!fixed, inspect, ground });
    if (index + 1 === PICTURE_COUNT) burst = null;
    tile = tile % 4096 + 1;
    const bandLength = inspect && index + 1 === PICTURE_COUNT ? Math.min(w, h, BAND_MAX) : 0;
    return { index, tile: inspect ? tile : 0, bandLength, sequence: b, receive(pixels) {
      const size = PICTURE_COUNT * PICTURE_BYTES;
      if (window !== m || index + 1 !== PICTURE_COUNT || pixels.length < size) return;
      if (bandLength && pixels.length === size + bandBytes(bandLength)) {
        const reading = measureBandSample(pixels.subarray(size));
        const total = m.bands ??= { profiles: 0, matched: 0, longestSpanPx: 0 };
        total.profiles += reading.profiles;
        total.matched += reading.matched;
        total.longestSpanPx = Math.max(total.longestSpanPx, reading.longestSpanPx);
        // A stream that shows the fluid's steps as a row of spots (RIB of jet-bands.js): the picture is not as
        // sharp as its sampling says, and the episode says so by name.
        const ribs = m.ribs ??= { profiles: 0, ribbed: 0 };
        ribs.profiles += reading.ribs.profiles;
        ribs.ribbed += reading.ribs.ribbed;
        const kind = 'sampled-scene-ribs';
        if (ribsFlagged(ribs) && !reported.has(kind)) {
          reported.add(kind);
          emit?.(kind, { t, score: ribs.ribbed, thresh: RIB.run, severity: 'low', source: 'scene' });
        }
      }
      pixels = pixels.subarray(0, size);
      if (sampleGround(m, b.frames, pixels)) {
        emit?.('sampled-scene-raised-ground', { t, score: m.ground.raised, thresh: GROUND_LIMIT, severity: 'low', source: 'scene' });
      }
      if (b.frames.every(f => f.inspect)) {
        const fringe = m.fringe ??= { patches: 0, ridges: 0, peak: 0 };
        for (let i = 3; i < PICTURE_COUNT * PICTURE_BYTES; i += 4) {
          fringe.peak = Math.max(fringe.peak, pixels[i]);
          fringe.patches++;
          if (pixels[i] >= FRINGE_CONTRAST) fringe.ridges++;
        }
        const kind = 'sampled-scene-fringe';
        if (fringe.ridges >= FRINGE_PATCH_LIMIT && !reported.has(kind)) {
          reported.add(kind);
          emit?.(kind, { t, score: fringe.peak, thresh: FRINGE_CONTRAST, severity: 'low', source: 'scene' });
        }
      }
      const event = comparePictures(m, b.frames, pixels);
      if (event && !reported.has(event.kind)) {
        const { kind, ...detail } = event;
        reported.add(kind);
        emit?.(kind, { ...detail, severity: 'low', source: 'scene' });
      }
    } };
  }
  function snapshot() {
    if (!window) return null;
    const m = { ...window };
    if (m.fringe) m.fringe = { ...m.fringe };
    if (m.bands) m.bands = { ...m.bands };
    if (m.ribs) m.ribs = { ...m.ribs };
    if (m.ground) m.ground = { ...m.ground };
    if (m.pairs) m.travelPct = Math.round(m.travelPct * 1e6) / 1e6;
    const ink = tc?.snapshot();
    if (ink) m.tcInk = ink;
    for (const k of ['wallMs', 'clockMs', 'simMs', 'childClockMs', 'childSimMs', 'observedMs', 'travelPx']) {
      m[k] = Math.round(m[k] * 1000) / 1000;
    }
    if (m.picturePairs != null) {
      m.pictureMs = Math.round(m.pictureMs * 1000) / 1000;
      m.pictureFixedMs = Math.round(m.pictureFixedMs * 1000) / 1000;
    }
    if (m.pictureDeltaRuns) {
      m.pictureDeltaMedian = +m.pictureDeltaMedian.toFixed(4);
      m.pictureDeltaPeak = +m.pictureDeltaPeak.toFixed(4);
    }
    return m;
  }
  return { frame, picture, reset, interrupt, snapshot, tc };
}
