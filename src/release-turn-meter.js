// Compare the last submitted drag with the first coast at the same
// material point. The screen tangent avoids mistaking curvature for a turn.
import { apply, inv, mul } from './hyp.js';
import { rodrigues } from './gl-math.js';
import { sphereDeltaOmega } from './sphere-shutter.js';
import { genLog, genExp, eLog, eExp } from './vendor/motion/motion-60hz.js';
import { psuToSO21Mat } from './fidelity-math.js';
import { panCameraKind } from './pan-drift.js';
import { RELEASE_TURN_DEG } from './release-turn.js';

// eye: what lies open is seen through what is left of the eye's own way (printed-unfold.js, eyeLeft),
// and there the step is another motion of the same length.
function step(kind, frame, view, sign, eye) {
  // Accumulated moves survive changes of the fundamental tile.
  if (kind === 'H') {
    if (!frame.H || frame.H[4]) return null;
    const X = genLog(frame.H, 1), back = eye && inv(eye), go = t => psuToSO21Mat(genExp(X, sign * t));
    return eye ? t => mul(eye, mul(go(t), back)) : go;
  }
  if (kind === 'E') {
    const X = eLog(frame.E, 1);
    return t => {
      const [c, s, x, y] = eExp(X, sign * t);
      return [c, -s, x, s, c, y, 0, 0, 1];
    };
  }
  const w = sphereDeltaOmega(frame.prevSphereView, view, 1);
  return w && (t => rodrigues(sign * t * w.wx, sign * t * w.wy, sign * t * w.wz));
}

function track(transform, project, width, height) {
  const full = transform(1), near = transform(0.001);
  return (p, x, y) => {
    const q = project(apply(full, p));
    if (!q || !(q[0] >= 0 && q[0] <= width && q[1] >= 0 && q[1] <= height)) return null;
    const px = Math.hypot(q[0] - x, q[1] - y);
    if (!(px >= 1 && px <= 8192)) return null;
    const v = project(apply(near, p));
    if (!v || !(Math.hypot(v[0] - x, v[1] - y) > 1e-6)) return null;
    return { x: v[0] - x, y: v[1] - y, px: Math.round(px * 10) / 10 };
  };
}

function turn(before, after, disc, {width, height}, source, kind) {
  if (!before || !after || !disc.toPoint || !disc.toScreen) return null;
  const from = track(before, disc.toScreen, width, height);
  const to = track(after, disc.toScreen, width, height);
  const r = 0.8 * Math.min(width / 2, height / 2, disc.Rpx?.() || Infinity);
  let worst = null;
  for (let i = 0; i <= 8; i++) {
    const x = width / 2 + (i ? r * Math.cos(i * Math.PI / 4) : 0);
    const y = height / 2 + (i ? r * Math.sin(i * Math.PI / 4) : 0);
    const p = disc.toPoint(x, y)?.p;
    if (!p || (kind === 'H' && !(p[2] >= 1 && p[2] < 256))) continue;
    const a = from(p, x, y), b = to(p, x, y);
    if (!a || !b) continue;
    // The first vector points backwards in time.
    const deg = Math.atan2(Math.abs(a.x * b.y - a.y * b.x), -a.x * b.x - a.y * b.y) * 180 / Math.PI;
    const angleDeg = Math.round(deg * 10) / 10;
    if (Number.isFinite(angleDeg) && (!worst || angleDeg >= worst.angleDeg)) {
      worst = { source, at: i ? 'rim' : 'center', angleDeg, beforePx: a.px, afterPx: b.px };
    }
  }
  return worst;
}

export function createReleaseTurnMeter(now = () => performance.now()) {
  let last, pending, worst, samples, flagged;
  function reset() {
    last = pending = worst = null;
    samples = flagged = 0;
  }
  reset();
  function record(value) {
    if (!value || samples >= 1e6) return;
    samples++;
    if (value.angleDeg >= RELEASE_TURN_DEG) flagged++;
    if (!worst || value.angleDeg > worst.angleDeg) worst = value;
  }
  // One missing input frame is common between wheel events. Count a tail
  // only after a gap, and discard the candidate when the stream resumes.
  function flush(t) {
    if (pending && t >= pending.until) {
      record(pending.value);
      pending = null;
    }
  }
  function idle(t) {
    flush(t);
    last = null;
  }
  function frame(t, phase, m, disc, chart, box, fid, eye = null) {
    const kind = phase && panCameraKind(m, disc);
    if (!kind || !box) return idle(t);
    const {source, seq} = phase;
    const wheel = source === 'wheel';
    if (pending && wheel && phase.stream === pending.stream && pending.seq !== seq) pending = null;
    flush(t);
    if (!wheel) pending = null;
    const prev = last;
    const held = wheel ? !(prev?.source === source && prev.seq === seq) : phase.held;
    last = {source, seq, t, m, chart, width: box.width, height: box.height, held};
    if (held) {
      last.back = step(kind, fid, m.st.view, -1, eye);
      return;
    }
    if (!prev?.held || prev.source !== source || prev.seq !== seq || m !== prev.m || chart !== prev.chart ||
        !(t > prev.t && t - prev.t <= 100) || box.width !== prev.width || box.height !== prev.height) return;
    const value = turn(prev.back, step(kind, fid, m.st.view, 1, eye), disc, box, source, kind);
    if (wheel) pending = {value, seq, stream: phase.stream, until: phase.until};
    else record(value);
  }
  function snapshot() {
    flush(now());
    return worst && {v: 1, ...worst, samples, flagged};
  }
  return { frame, idle, reset, snapshot };
}
