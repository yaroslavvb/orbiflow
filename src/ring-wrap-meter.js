import { EUCLID_CHART_IDS } from './euclid-chart.js';
import { readRingWrap } from './ring-wrap.js';
import { flowOf } from './tc-group.js';

const ROWS = 32, INTERVAL_MS = 500;

// tc.lat.pa lists powers of one *base* slide. The solver's domain.e1
// already spans the enlarged cell, so counting copies with it would hide
// the very mismatch we're looking for.
function closure(domain, kappa) {
  const tc = domain.tc;
  const length = (tc ? tc.lat : domain)?.e1?.[0];
  const turns = 2 * Math.PI * kappa / length;
  const copies = Math.round(turns);
  if (!(Math.abs(turns - copies) < 1e-6)) return null;
  const powers = tc?.lat?.pa;
  const period = tc ? powers?.length : 1;
  // (what a turn of the ring changes is what is seen: the values as the copies have them within a beat)
  const action = tc && powers && flowOf(tc)?.[powers[copies % period]];
  if (tc && (!action?.p || action.p.length !== tc.n)) return null;
  let moved = 0;
  if (tc) for (let i = 0; i < tc.n; i++) if (action.p[i] !== i) moved++;
  return readRingWrap({ v: 1, copies, period, colors: tc ? tc.n : 1, moved,
    steps: tc ? tc.m : 1, shift: tc ? action.t : 0, probes: 0, rows: 0, jumps: 0, hits: 0 });
}

function upright(view) {
  return view?.length === 9 && Number.isFinite(view[2]) && Number.isFinite(view[5]) &&
    Math.abs(view[0] - 1) < 1e-6 && Math.abs(view[4] - 1) < 1e-6 &&
    Math.abs(view[1]) < 1e-6 && Math.abs(view[3]) < 1e-6 &&
    Math.abs(view[6]) < 1e-6 && Math.abs(view[7]) < 1e-6 && Math.abs(view[8] - 1) < 1e-6;
}

// atan2 changes branch directly below the center. Match the radius of
// all four taps so the strip coordinate across the width stays constant.
// sampleDye expects bottom-up GL UVs. Distances here are CSS pixels.
function points(g, width, height, inner, outer) {
  const uv = new Float32Array(ROWS * 4 * 2);
  let j = 0;
  for (let i = 0; i < ROWS; i++) {
    const radius = inner + (outer - inner) * (i + 0.5) / ROWS;
    for (let x = -3; x <= 3; x += 2) {
      uv[j++] = (g.cx + x) / width;
      uv[j++] = 1 - (g.cy + Math.sqrt(radius * radius - x * x)) / height;
    }
  }
  return uv;
}

// Compare RGB, including a hue change at constant brightness. The two
// adjacent, equally spaced differences are controls for ordinary gradients.
function delta(bytes, i) {
  return Math.max(Math.abs(bytes[i] - bytes[i + 4]), Math.abs(bytes[i + 1] - bytes[i + 5]),
    Math.abs(bytes[i + 2] - bytes[i + 6]));
}

function record(stats, bytes) {
  let rows = 0, jumps = 0, run = 0, longest = 0;
  for (let i = 0; i < bytes.length; i += 16) {
    let ink = 0;
    for (let j = i; j < i + 16; j += 4) {
      if (bytes[j + 3] !== 255) { ink = 0; break; }
      ink = Math.max(ink, bytes[j], bytes[j + 1], bytes[j + 2]);
    }
    if (ink < 2) { run = 0; continue; }
    rows++;
    const center = delta(bytes, i + 4);
    const flank = Math.max(delta(bytes, i), delta(bytes, i + 8));
    if (center >= 30 && center >= 2 * flank + 12) {
      jumps++;
      longest = Math.max(longest, ++run);
    } else run = 0;
  }
  stats.probes++;
  stats.rows += rows;
  stats.jumps += jumps;
  if (rows >= 8 && longest >= 4) stats.hits++;
}

export function createRingWrapMeter() {
  let stats, active, assignment, epoch = 0, last = -Infinity;
  let previousGeom, w, h, tx, ty, z, recheckAt;
  // An old episode can still be flushing when Pattern disappears. Only
  // discard its pending readbacks here. reset starts the next episode.
  function stop() {
    if (previousGeom) epoch++;
    previousGeom = null;
    return null;
  }
  function reset() {
    stop();
    stats = active = assignment = null;
    last = -Infinity;
  }
  function frame(input) {
    if (!input) return stop();
    const { t, domain, geom, view, width, height, zoom, inspect } = input;
    if (domain !== active || domain?.tc !== assignment) {
      reset();
      active = domain;
      assignment = domain?.tc;
    }
    if (!domain?.frieze || domain.kind !== 'E' || !upright(view) ||
        !(width > 0 && height > 0) || !Number.isFinite(t)) return stop();
    const due = inspect && t - last >= INTERVAL_MS;
    if ((!due || t < recheckAt) && previousGeom && previousGeom === geom && width === w && height === h &&
        view[2] === tx && view[5] === ty && zoom === z) return null;
    const g = typeof geom === 'function' ? geom() : geom;
    if (g?.chartId !== EUCLID_CHART_IDS.ring || !(g.ringKappa > 0 && g.ringMid > 0) ||
        !(g.cx > 3 && g.cx < width - 3 && g.cy >= 0 && g.cy < height)) return stop();
    const lo = g.ringMid * Math.exp((view[5] - domain.stripHalf) / g.ringKappa);
    const hi = g.ringMid * Math.exp((view[5] + domain.stripHalf) / g.ringKappa);
    // Stay clear of the faded strip edges, the pole and the viewport edge.
    const inner = lo + Math.max(6, lo * 0.05);
    const outer = Math.min(height - g.cy - 1, hi - Math.max(6, hi * 0.05));
    previousGeom = geom;
    w = width; h = height; tx = view[2]; ty = view[5]; z = zoom;
    // Cache a clipped span as well. A stationary offscreen ring should
    // not rebuild the projection on every animation frame.
    recheckAt = outer - inner >= ROWS ? t : t + INTERVAL_MS;
    if (!(outer > inner)) { epoch++; return null; }
    if (!stats) stats = closure(domain, g.ringKappa);
    if (!stats || !due || outer - inner < ROWS) return null;
    last = t;
    const issued = epoch;
    let received = false;
    return {
      tcPoints: points(g, width, height, inner, outer),
      receive(bytes) {
        if (received || epoch !== issued || !(bytes instanceof Uint8Array) || bytes.length !== ROWS * 16) return;
        received = true;
        record(stats, bytes);
      },
    };
  }
  return { frame, reset, snapshot: () => readRingWrap(stats) };
}
