// An input step has already passed through smoothing, zoom and chart mapping.
// Follow its point with the camera the model actually kept, independently of
// the step requested by the controller. This does not inspect displayed pixels.
import { apply, fromDisc, inv } from './hyp.js';
import { bandPoint, unproject } from './chart.js';
import { stripPoint } from './strip-chart.js';
import { transpose3, wrapPi } from './gl-math.js';
import { liftToS2 } from './sphere.js';
import { isSheetChart } from './chart-kinds.js';

// The half-plane's slides and the band's come in their own coordinates, and
// all others in Poincaré's disc; the geodesic strip's from the pane's middle, which
// stands `aside` off its line, and goes along it or off it with the same step; and a tube's ring's are angles (`round`), by which every place of it goes alike, the one at its top too. Until Wed 23 Dec 2026 the band's were read as
// the disc's: his 642 told of a drift of 50 px in a drag that held exactly.
function hyperbolicPoint(g, p, { halfPlane, band }, aside) {
  if (aside !== undefined) return stripPoint(p[0], p[1] + aside);
  if (halfPlane) return unproject(g, g.cx + p[0] * g.S, g.y0 - p[1] * g.S)?.p;
  return band ? bandPoint(p[0], p[1]) : fromDisc(p[0], p[1]);
}

function hyperbolicMove(step, geo, disc, from, to) {
  const g = disc.hypGeom();
  if (geo !== step.geo || disc.chart !== step.chart || g.chart !== step.chart) return null;
  const a = step.round ? bandPoint(0, 0) : hyperbolicPoint(g, from, step, step.aside);
  const b = step.round ? bandPoint(wrapPi(to[0] - from[0]) / g.rn, 0) : hyperbolicPoint(g, to, step, step.aside === undefined ? undefined : disc.lineAside());
  // Too near the ideal boundary, cancellation could itself look like drift.
  if (!a || !b || !(a[2] >= 1 && b[2] >= 1 && a[2] < 256 && b[2] < 256)) return null;
  // The renderer reads M. The tile cache's camera can advance even if
  // the new pose never reached M, and can stay still while M moves.
  const after = step.after ?? geo.M?.[step.root];
  const epochs = (geo.camEpoch || 0) - step.epoch;
  if (epochs !== 0 && !(epochs === 1 && geo.camPrev)) return null;
  if (!(Math.abs(step.before?.[8]) < 1024 && Math.abs(after?.[8]) < 1024)) return null;
  // On the open tile of Unfold the rest of the eye's own way (left) lies between the pane and the Pattern (page-camera.js, inPattern).
  // Without it a drag there that held exactly told of a drift from its first step on.
  const { left } = step, end = apply(after, apply(inv(step.before), left ? apply(inv(left), a) : a));
  return [left ? apply(left, end) : end, b];
}

function movedPoints(step, m, disc, from, to) {
  if (step.geo) return hyperbolicMove(step, m.geo, disc, from, to);
  if (!step.before || !m.st?.view) return null;
  if (m.kind === 'S') {
    if (disc.sphereChart !== step.chart) return null;
    const a = liftToS2(from), b = liftToS2(to);
    if (!a || !b) return null;
    const end = apply(m.st.view, apply(transpose3(step.before), a)), { then, radius } = step;
    // (an open ball of Unfold that has drawn back by the step, open-ball.js: the disc has it as it was before that)
    return [then ? liftToS2([(end[0] * then.r) / radius, (end[1] * then.r + then.up) / radius]) : end, b];
  }
  if (m.kind !== 'E' || disc.euclidChart !== 'plane') return null;
  // An unrestricted flat pan translates the existing view.
  return [[from[0] + (m.st.view[2] - step.before[2]), from[1] + (m.st.view[5] - step.before[5]), 1],
    [to[0], to[1], 1]];
}

const round = x => Math.round(x * 100) / 100 || 0;

// Both pan meters need one unambiguous camera motion. Exclude wrapped
// tubes, translated maps of a sphere, and constrained flat cameras.
export function panCameraKind(m, disc) {
  if (m?.kind === 'H' && m.geo && !m.st.elementary) return 'H';
  if (m?.kind === 'S' && !isSheetChart(disc.sphereChart)) return 'S';
  if (m?.kind === 'E' && disc.euclidChart === 'plane' && !m.st.rosette && !m.st.frieze) return 'E';
  return null;
}

export function createPanDrift({ emit, now = () => performance.now(),
  frame = () => globalThis.document?.timeline?.currentTime } = {}) {
  let stats, run, generation = 0;
  const lastAlert = new Map();
  function reset() {
    stats = null;
    run = null;
    lastAlert.clear();
    generation++;
  }
  function begin(m, disc, source) {
    const step = { generation, model: m, kind: m.kind, source };
    const kind = panCameraKind(m, disc);
    if (kind === 'H') {
      step.geo = m.geo;
      step.root = m.st.root;
      step.before = m.geo.M?.[step.root];
      step.epoch = m.geo.camEpoch || 0;
      step.chart = disc.chart;
    } else if (kind === 'S') {
      step.chart = disc.sphereChart;
      step.before = m.st.view;
    } else if (kind === 'E') {
      step.before = m.st.view;
    } else step.excluded = true; // Includes tubes, where whole turns wrap to the same view.
    return step;
  }

  function finish(step, m, disc, from, to, accepted) {
    if (generation !== step.generation) return;
    stats ??= { v: 1, samples: 0, wheelSamples: 0, skipped: 0, flagged: 0 };
    const points = accepted && !step.excluded && m === step.model && m.kind === step.kind &&
      disc.kind === m.kind && movedPoints(step, m, disc, from, to);
    const end = points && disc.toScreen(points[0]);
    const target = points && disc.toScreen(points[1]);
    if (!end || !target || !Number.isFinite(end[0] + end[1] + target[0] + target[1])) {
      stats.skipped++;
      run = null;
      return;
    }
    const dx = end[0] - target[0], dy = end[1] - target[1], error = Math.hypot(dx, dy);
    stats.samples++;
    if (step.source === 'wheel') stats.wheelSamples++;
    if (stats.samples === 1 || error > stats.maxErrorPx) {
      stats.maxErrorPx = error;
      stats.maxDxPx = dx;
      stats.maxDyPx = dy;
    }
    // Avoid charging a single small miss at a chart boundary. Repeated
    // misses in separate frames count even when every frame was on time.
    if (error < 2) { run = null; return; }
    const t = now(), tick = frame() ?? t;
    if (!run || run.source !== step.source || run.chart !== step.chart || t - run.last > 180) {
      run = { source: step.source, chart: step.chart, first: t, tick, count: 0 };
    }
    run.last = t;
    run.count++;
    if (error < 8 && (run.tick === tick || t - run.first < 4)) return;
    // An alert from one input must not silence the other in a mixed episode.
    if (t - lastAlert.get(step.source) < 750) return;
    if (emit('pan-drift', { t, source: step.source, samples: run.count,
      driftPx: round(error), dxPx: round(dx), dyPx: round(dy), cooldownMs: 0 })) {
      lastAlert.set(step.source, t);
      stats.flagged++;
    }
    run = null;
  }

  function snapshot() {
    if (!stats || !stats.samples) return stats && { ...stats };
    return { ...stats, maxErrorPx: round(stats.maxErrorPx), maxDxPx: round(stats.maxDxPx),
      maxDyPx: round(stats.maxDyPx) };
  }
  return { begin, finish, snapshot, reset };
}
