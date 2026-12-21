import { I3, compose, det, inv, mul, rebase } from './geometry.js';
import { shutter } from './shutter.js';
import { clamp, exactRate } from './navigation/config.js';
const mix = (a, b, t) => a + (b - a) * t;

// Only the surface knows the convention used by its saved v= coordinates.
function opening({ scene }, v) {
  const frame = (v && scene.model?.camera?.(v)) || scene.model?.opening || scene.world;
  return frame.every((x) => Math.abs(x) <= 1e4) ? frame : scene.world;
}

// The camera looks from chart coordinates into the current tile. Rebase
// the trajectory with the camera so a reflected orbit keeps its direction.
export function camera(canvas, state, changed) {
  const lens = shutter();
  let pending;
  let pose,
    trajectory = I3,
    width,
    height,
    unit,
    lastInput = 0,
    travel = 0;
  const zoomFor = (z) => clamp(z, ...(state.chartParameter?.zoom ?? [0.18, 128]));
  function view(p = pending?.end ?? pose) {
    return {
      ...p,
      center: [width / 2 + p.pan[0] * unit, height / 2 + p.pan[1] * unit],
      radius: unit * p.zoom,
    };
  }
  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    unit = Math.max(10, 0.47 * Math.min(width, height));
    lens.clear();
  }
  function reproject() {
    pending = null;
    travel = 0;
    const zoom = zoomFor(pose.zoom);
    // When a chart has a nearer zoom limit, keep the same point in the
    // middle. Otherwise a panned disc could end up entirely off-screen.
    if (zoom !== pose.zoom) pose = { ...pose, zoom, pan: pose.pan.map((x) => (x * zoom) / pose.zoom) };
    lens.clear();
  }
  function reset(keepZoom = false, restore = {}) {
    const { scene } = state;
    trajectory = I3;
    const follow = !restore.v && state.path?.bearing == null && (restore.dir || keepZoom);
    const frame =
      restore.pose?.matrix ??
      restore.frame ??
      (follow && state.path ? state.path.frame : opening(state, restore.v));
    const zoom = scene.kind === 'E' ? 1 / (scene.scale * 3.4) : 1;
    pose = restore.pose || {
      matrix: frame,
      copy: [0, 0, 1, det(frame) < 0 ? -1 : 1],
      zoom: restore.zoom ?? (keepZoom ? pose.zoom : zoom),
      pan: restore.pan || [0, 0],
    };
    resize();
    reproject();
    changed('reset');
  }
  function commit(time, sample, distance, action, duration = 1000 / 60) {
    const next = sample(1);
    if (!next.matrix.every(Number.isFinite)) return;
    lens.record(time, sample, duration);
    pose = rebase(state.scene, state.tc, next);
    trajectory = compose(pose.matrix, inv(next.matrix), trajectory);
    travel += distance;
    changed(action);
  }
  // A pinch can deliver a pan, zoom and twist in one tick. Record a
  // single path through all three at the same shutter fraction.
  function stage(apply, distance, action) {
    const end = apply(pending?.end ?? pose, 1);
    if (!end.matrix.every(Number.isFinite) || !end.pan.every(Number.isFinite)) return false;
    pending ??= { steps: [], pixels: 0, action };
    pending.steps.push(apply);
    pending.end = end;
    pending.pixels += distance;
    return true;
  }
  function transform(at, pixels, action) {
    return stage((p, t) => ({ ...p, matrix: mul(p.matrix, at(t)) }), pixels, action);
  }
  function turn(point, angle) {
    const { G } = state.scene;
    return transform((t) => G.rotate(point, -t * angle), unit * Math.abs(angle), 'turn');
  }
  function shift(dx, dy, source) {
    return stage(
      (p, t) => ({ ...p, pan: [p.pan[0] + (t * dx) / unit, p.pan[1] + (t * dy) / unit] }),
      Math.hypot(dx, dy),
      source,
    );
  }
  function zoom(factor, at) {
    const start = view(),
      z = zoomFor(start.zoom * factor);
    if (!(z > 0) || z === start.zoom) return false;
    // Optical zoom changes only the lens. Pin the chosen pixel throughout.
    const ratio = z / start.zoom;
    return stage(
      (p, t) => {
        const scale = mix(1, ratio, t),
          { center } = view(p);
        const pan = p.pan.map((v, i) => v + ((1 - scale) * (at[i] - center[i])) / unit);
        return { ...p, zoom: p.zoom * scale, pan };
      },
      unit * Math.abs(Math.log(ratio)),
      'zoom',
    );
  }
  function expose(now, dt, count, navigating = false) {
    if (pending) {
      const { steps, pixels, action, end } = pending,
        before = pose;
      pending = null;
      lastInput = now;
      commit(
        now,
        (t) => (t === 1 ? end : steps.reduce((p, step) => step(p, t), before)),
        pixels,
        action,
        dt * 1000 || 1000 / 60,
      );
    }
    const way = state.path;
    if (!navigating && state.playing && way && dt > 0 && now - lastInput > 100) {
      const before = pose,
        dial = way.bearing != null;
      const basis = dial ? mul(before.matrix, state.scene.local) : trajectory;
      const back = dial ? state.scene.world : mul(inv(basis), before.matrix);
      const duration = dt * exactRate(state.rate);
      commit(
        now,
        (t) => ({ ...before, matrix: compose(basis, way.motion(t * duration), back) }),
        unit * Math.abs(duration),
        'play',
        dt * 1000,
      );
      // Transport the path origin too. A hyperbolic slide relative to a
      // fixed, ever more distant origin would lose precision exponentially.
      if (!dial) trajectory = state.scene.G.fix(mul(trajectory, way.motion(duration)));
    }
    const views = lens.expose(pose, now, state.shutter, count).map(view);
    const step = travel;
    travel = 0;
    return { views, step, size: [width, height], uniforms: state.chartParameter?.uniforms };
  }
  function direction() {
    if (state.path.bearing != null) return state.path.bearing;
    const relative = mul(inv(trajectory), pose.matrix);
    const step = compose(inv(relative), state.path.motion(0.001), relative);
    return Math.hypot(step[2], step[5]) < 1e-8 ? null : (Math.atan2(step[5], step[2]) * 180) / Math.PI;
  }
  return {
    view,
    direction,
    reset,
    reproject,
    resize,
    transform,
    shift,
    turn,
    zoom,
    expose,
    cancel() {
      pending = null;
    },
    clear: lens.clear,
    pose: () => pose,
  };
}
