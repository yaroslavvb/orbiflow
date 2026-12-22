import { zoomRange } from './charts.js';
import { exactRate } from './clock.js';
import { rebase } from './geometry.js';
import { I3, ORIGIN, apply, bearingOf, clamp, compose, minus, mix, mul, sum } from './math.js';
import { shutter } from './shutter.js';

// Only the surface knows the convention of its saved views, the v= of a link.
function openingOf(scene, v) {
  const frame = (v && scene.savedView(v)) || scene.opening;
  return frame.every((x) => Math.abs(x) <= 1e4) ? frame : scene.world;
}

// The matrix of a pose looks from the chart into the current tile, and its
// copy is the action of the walls crossed on the way there. Zoom and pan
// belong to the lens. The course is the same view measured from the selected
// path. Neither a wall crossing nor a step along that path changes it, only
// the hand and a bearing do.
export function camera(canvas, state, changed) {
  const film = shutter();
  let pose,
    move,
    width,
    height,
    unit,
    lastInput = 0;
  const toModel = (z) => state.projection.toModel(z, state.chartParameter?.value);
  const fromModel = (q) => state.projection.fromModel(q, state.chartParameter?.value);
  const zoomFor = (z) => clamp(z, ...(state.projection.zoom ?? zoomRange));

  function view(p = move?.end ?? pose) {
    const center = [width / 2 + p.pan[0] * unit, height / 2 + p.pan[1] * unit];
    return { ...p, center, radius: unit * p.zoom };
  }
  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    unit = Math.max(10, 0.47 * Math.min(width, height));
    film.clear();
  }
  function reproject() {
    move = null;
    const zoom = zoomFor(pose.zoom);
    // When a chart has a nearer zoom limit, keep the same point in the
    // middle. Otherwise a panned disc could end up entirely off-screen.
    if (zoom !== pose.zoom) pose = { ...pose, zoom, pan: pose.pan.map((x) => (x * zoom) / pose.zoom) };
    film.clear();
  }
  // Take up a saved pose, stand in a given frame or at the start of a named
  // path, or return to the opening of the surface.
  function reset(keepZoom = false, { pose: saved, frame, dir, v, zoom, pan } = {}) {
    const { scene, path } = state;
    const matrix = frame || (dir && !v && path.frame) || openingOf(scene, v);
    const fit = scene.kind === 'E' ? 1 / (scene.scale * 3.4) : 1;
    pose = {
      matrix,
      copy: [0, 0, 1, scene.G.hand(matrix)],
      zoom: zoom ?? (keepZoom ? pose.zoom : fit),
      pan: pan ?? [0, 0],
      ...saved,
    };
    pose.course = pose.matrix;
    resize();
    reproject();
    changed('reset');
  }

  // A move is the path of the pose during one tick, as t runs from 0 to 1.
  // A pinch can pan, zoom and twist in the same tick. Each edit extends the
  // path at the same t, so the film records one motion through all three.
  function edit(step, action) {
    const start = pose,
      before = move?.at ?? (() => start);
    const at = (t) => step(before(t), t),
      end = at(1);
    if (![...end.matrix, ...end.pan].every(Number.isFinite)) return;
    move = { action, ...move, at, end };
  }
  function transform(at, action) {
    const carry = (p, t) => {
      const M = at(t);
      return { ...p, matrix: mul(p.matrix, M), course: mul(p.course, M) };
    };
    edit(carry, action);
  }
  function turn(point, angle) {
    transform((t) => state.scene.G.rotate(point, t * angle), 'turn');
  }
  function shift(dx, dy, action) {
    const slide = (p, t) => ({ ...p, pan: [p.pan[0] + (t * dx) / unit, p.pan[1] + (t * dy) / unit] });
    edit(slide, action);
  }
  // Optical zoom changes only the lens. Pin the chosen pixel throughout.
  function zoom(factor, at) {
    const start = view().zoom,
      ratio = zoomFor(start * factor) / start;
    if (ratio === 1) return;
    const magnify = (p, t) => {
      const scale = ratio ** t,
        { center } = view(p);
      const pan = p.pan.map((v, i) => v + ((1 - scale) * (at[i] - center[i])) / unit);
      return { ...p, zoom: p.zoom * scale, pan };
    };
    edit(magnify, 'zoom');
  }

  // The selected path as the viewer sees it. A bearing is fixed to the view,
  // any other path to the tiling. Carry over only what its motion changes, or
  // the rounding that many drags leave in the course would add to every step.
  function heading() {
    const { path, scene } = state,
      { course } = pose;
    if (path.bearing != null) return path.motion;
    const back = scene.G.inverse(course),
      change = (seconds) => minus(path.motion(seconds), I3);
    return (seconds) => sum(I3, compose(back, change(seconds), course));
  }
  function bearing() {
    const [x, y] = apply(heading()(0.001), ORIGIN);
    return Math.hypot(x, y) < 1e-8 ? null : bearingOf([x, y]);
  }

  // What a path does to the picture. A point of the model that is seen now
  // through the lens stood at back times it, in the old lens, when it began.
  function motion(at) {
    const [from, to] = [at(0), at(1)].map(view),
      lens = ({ center, radius }) => [...center, radius];
    return { lens: lens(to), old: lens(from), back: mul(state.scene.G.inverse(from.matrix), to.matrix) };
  }
  // How many pixels it takes the picture along, at one of the fastest points of
  // the part of the screen that the chart covers. The very fastest may lie on a
  // seam of the chart.
  const spots = [0.1, 0.3, 0.5, 0.7, 0.9];
  function travel(at) {
    const { projection } = state,
      { lens, old, back } = motion(at),
      [cx, cy, radius] = lens;
    function across(c, size, beyond) {
      const r = projection.edge(beyond) < 0 ? radius : Infinity;
      return spots.map((u) => mix(Math.max(0, c - r), Math.min(size, c + r), u));
    }
    function way([x, y]) {
      const z = [(x - cx) / radius, (cy - y) / radius];
      if (projection.edge(z) * radius < 2) return [];
      // Peirce repeats its square, and only the first one comes back.
      const [now, then] = [toModel(z), apply(back, toModel(z))].map(fromModel);
      const [u, v] = then ? sum(z, minus(then, now)) : z;
      return Math.hypot(old[0] + old[2] * u - x, old[1] - old[2] * v - y);
    }
    const ys = across(cy, height, [0, 2]),
      ways = across(cx, width, [2, 0]).flatMap((x) => ys.flatMap((y) => way([x, y])));
    return ways.sort((a, b) => a - b)[Math.floor(0.8 * ways.length)] ?? 0;
  }

  // Take the step of one tick, from the hand or along the path, and expose it.
  // When the view stands still the pattern itself may move, and says how many
  // instants show that.
  function expose(now, dt, choose, { navigating, instants } = {}) {
    if (move) lastInput = now;
    else if (state.playing && !navigating && now - lastInput > 100) {
      const along = heading(),
        seconds = dt * exactRate(state.rate);
      const at = (t) => along(t * seconds);
      if (state.path.bearing != null) transform(at, 'play');
      else edit((p, t) => ({ ...p, matrix: mul(p.matrix, at(t)) }), 'play');
    }
    const step = move ? travel(move.at) : 0;
    if (move) {
      film.record({ at: move.at, pixels: step, instants });
      pose = rebase(state.scene, state.tc, move.end);
      changed(move.action);
      move = null;
    } else film.record(instants && { at: () => pose, pixels: 0, instants });
    const { poses, pixels, gap } = film.expose(pose, state.shutter / 100, Math.min(width, height), choose);
    // The pixels to a unit of length in the middle of the chart.
    const scale = (1e-3 * view().radius) / state.scene.G.dist(toModel([0, 0]), toModel([1e-3, 0]));
    return {
      views: poses.map(view),
      step,
      smear: step && gap ? { ...motion(gap.at), pixels: gap.pixels } : null,
      exposure: { samples: poses.length, pixels },
      scale,
      size: [width, height],
      uniforms: state.chartParameter?.uniforms,
    };
  }
  return { view, bearing, reset, reproject, resize, transform, shift, turn, zoom, expose, pose: () => pose };
}
