// Where the viewer stands, and the way that the view came since the last picture.
import { zoomRange } from './charts.js';
import { exactRate } from './clock.js';
import { identity } from './copies.js';
import { fold } from './fold.js';
import { I3, ORIGIN, apply, bearingOf, clamp, compose, minus, mix, mul, sum } from './math.js';
import { shutter } from './shutter.js';

// Only the surface knows what the numbers of a saved view mean, the v of a link. One
// that lies too far out to draw opens in the middle of the cell.
function openingOf(scene, v) {
  const frame = (v && scene.savedView(v.numbers, v.turned)) || scene.opening;
  return frame.every((x) => Math.abs(x) <= 1e4) ? frame : scene.world;
}

// The selected path as the viewer sees it. A bearing is fixed to the view,
// any other path to the tiling. Carry over only what its motion changes, or
// the rounding that many drags leave in the course would add to every step.
function headingOf({ path, scene }, course) {
  if (path.bearing != null) return path.motion;
  const back = scene.G.inverse(course);
  const change = (seconds) => minus(path.motion(seconds), I3);
  return (seconds) => sum(I3, compose(back, change(seconds), course));
}

// What takes one view to another. The point q of the model that the lens shows now
// was back·q when the move began, seen through the old lens.
function changeOf(G, from, to) {
  const lens = ({ center, radius }) => [...center, radius];
  return { lens: lens(to), old: lens(from), back: mul(G.inverse(from.matrix), to.matrix) };
}
// How many pixels that takes the picture along, at one of the fastest points of
// the part of the screen that the chart covers. The very fastest may lie on a
// seam of the chart.
const spots = [0.1, 0.3, 0.5, 0.7, 0.9];
function travel({ lens: [cx, cy, radius], old, back }, { edge, toModel, fromModel }, [width, height]) {
  function across(c, size, beyond) {
    const r = edge(beyond) < 0 ? radius : Infinity;
    return spots.map((u) => mix(Math.max(0, c - r), Math.min(size, c + r), u));
  }
  function way([x, y]) {
    const z = [(x - cx) / radius, (cy - y) / radius];
    if (edge(z) * radius < 2) return [];
    // Peirce repeats its square, and fromModel only gives points of the middle one.
    const point = toModel(z);
    const [now, then] = [point, apply(back, point)].map(fromModel);
    const [u, v] = then ? sum(z, minus(then, now)) : z;
    return Math.hypot(old[0] + old[2] * u - x, old[1] - old[2] * v - y);
  }
  const ys = across(cy, height, [0, 2]);
  const ways = across(cx, width, [2, 0]).flatMap((x) => ys.flatMap((y) => way([x, y])));
  return ways.sort((a, b) => a - b)[Math.floor(0.8 * ways.length)] ?? 0;
}

// The matrix of a pose leads from the chart into the cell, and its copy
// is what the walls crossed on the way there do. Zoom and pan belong to the lens.
// The course is the same view measured from the selected path. Neither a wall
// crossing nor a step along that path changes it, only the hand and a bearing do.
export function camera(canvas, state, changed) {
  const blur = shutter();
  let pose;
  let move;
  let size;
  let unit;
  let lastInput = 0;
  const zoomFor = (z) => clamp(z, ...(state.chart.zoom ?? zoomRange));

  function view(p = move?.end ?? pose) {
    const center = size.map((s, i) => s / 2 + p.pan[i] * unit);
    return { ...p, center, radius: unit * p.zoom };
  }
  function resize() {
    size = [canvas.clientWidth, canvas.clientHeight];
    unit = Math.max(10, 0.47 * Math.min(...size));
    blur.clear();
  }
  function fitZoom() {
    move = null;
    const zoom = zoomFor(pose.zoom);
    // When a chart has a nearer zoom limit, keep the same point in the
    // middle. Otherwise a panned disc could end up entirely off-screen.
    if (zoom !== pose.zoom) pose = { ...pose, zoom, pan: pose.pan.map((x) => (x * zoom) / pose.zoom) };
    blur.clear();
  }
  // Take up a saved pose, stand in a given frame or at the start of a named
  // path, or return to the opening of the surface.
  function reset({ pose: saved, frame, dir, v, zoom, pan } = {}) {
    const { scene, path } = state;
    const matrix = frame || (dir && !v && path.frame) || openingOf(scene, v);
    const fit = scene.kind === 'E' ? 1 / (scene.radius * 3.4) : 1;
    pose = {
      matrix,
      copy: identity.with(3, scene.G.hand(matrix)),
      zoom: zoom ?? fit,
      pan: pan ?? [0, 0],
      ...saved,
    };
    pose.course = pose.matrix;
    resize();
    fitZoom();
    changed('reset');
  }

  // A move is how the pose goes from one picture to the next, as t runs from 0 to 1.
  // A pinch can pan, zoom and twist at once. Each edit adds its part at the same t, so
  // that one exposure shows all three as one motion.
  function edit(step, action) {
    const start = pose;
    const before = move?.at ?? (() => start);
    const at = (t) => step(before(t), t);
    const end = at(1);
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
    const start = view().zoom;
    const ratio = zoomFor(start * factor) / start;
    if (ratio === 1) return;
    const magnify = (p, t) => {
      const scale = ratio ** t;
      const { center } = view(p);
      const pan = p.pan.map((v, i) => v + ((1 - scale) * (at[i] - center[i])) / unit);
      return { ...p, zoom: p.zoom * scale, pan };
    };
    edit(magnify, 'zoom');
  }
  // Where the path leads from the middle of the view, or null if it only turns there.
  function bearing() {
    const [x, y] = apply(headingOf(state, pose.course)(0.001), ORIGIN);
    return Math.hypot(x, y) < 1e-8 ? null : bearingOf([x, y]);
  }

  // Take the step to the next picture, by the hand or along the path, and expose it.
  // When the view stands still the pattern itself may move, and says how many
  // instants show that.
  function expose(now, dt, choose, { navigating, instants } = {}) {
    const { scene, chart } = state;
    if (move) lastInput = now;
    else if (state.playing && !navigating && now - lastInput > 100) {
      const along = headingOf(state, pose.course);
      const seconds = dt * exactRate(state.rate);
      const at = (t) => along(t * seconds);
      if (state.path.bearing != null) transform(at, 'play');
      else edit((p, t) => ({ ...p, matrix: mul(p.matrix, at(t)) }), 'play');
    }
    const motion = (at) => changeOf(scene.G, view(at(0)), view(at(1)));
    const step = move ? travel(motion(move.at), chart, size) : 0;
    if (move) {
      blur.record({ at: move.at, pixels: step, instants });
      pose = fold(scene, state.tc, move.end);
      changed(move.action);
      move = null;
    } else blur.record(instants && { at: () => pose, pixels: 0, instants });
    const { poses, pixels, gap } = blur.expose(pose, state.shutter / 100, Math.min(...size), choose);
    // How long a thousandth of the radius is in the middle of the chart.
    const near = scene.G.dist(chart.toModel([0, 0]), chart.toModel([1e-3, 0]));
    return {
      views: poses.map(view),
      step,
      smear: step && gap ? { ...motion(gap.at), pixels: gap.pixels } : null,
      exposure: { instants: poses.length, pixels },
      scale: (1e-3 * view().radius) / near, // the pixels to a unit of length there
      size,
    };
  }
  return { view, bearing, reset, fitZoom, resize, transform, shift, turn, zoom, expose, pose: () => pose };
}
