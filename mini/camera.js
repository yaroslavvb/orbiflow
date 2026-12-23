// Where the viewer stands, and the way that the view came since the last picture.
import { courseOf, headingOf } from './camera/course.js';
import { zoomRange } from './charts.js';
import { exactRate } from './clock.js';
import { identity } from './copies.js';
import { fold } from './fold.js';
import { ORIGIN, apply, bearingOf, clamp, minus, mix, mul, sum } from './math.js';
import { shutter } from './shutter.js';

// Only the surface knows what the numbers of a saved view mean, the v of a link. One
// that lies too far out to draw opens in the middle of the cell.
function openingOf(scene, v) {
  const frame = (v && scene.savedView(v.numbers, v.turned)) || scene.opening;
  return frame.every((x) => Math.abs(x) <= 1e4) ? frame : scene.world;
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

// Up a cusp or out in a funnel a step can take the view further and further from its
// cell. Tell when it gets there, past so many units beyond the corners.
function sinks({ G, center, reach }, from, to, units) {
  const depth = (M) => G.dist(center, apply(M, ORIGIN)) - reach;
  return depth(to) > Math.max(units, depth(from));
}
// The hand has to stop before the numbers of a picture fail, after some fifteen units.
// Play turns back where there is little left to see.
const fence = { hand: 6, play: 2 };

// The matrix of a pose leads from the chart into the cell, and its copy
// is what the walls crossed on the way there do. Zoom and pan belong to the lens.
// The course is the same view measured from the copy of the path that Play follows,
// and the way is −1 while Play goes back along it. A hand has turned the view so many
// radians counterclockwise since it started.
export function camera(canvas, state, changed) {
  const blur = shutter();
  let pose;
  let followed; // the path of that course, or null once the view has gone elsewhere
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
  // Another chart keeps the same point in the middle. The last one may have panned far
  // away, where it repeats and this one has nothing.
  function refit(last) {
    move = null;
    const { G } = state.scene;
    const [x, y] = pose.pan;
    const at = (dx) => last.toModel([(dx - x) / pose.zoom, y / pose.zoom]);
    if (last?.pans && !state.chart.pans) {
      const M = G.frame(at(0), at(1e-4));
      pose = { ...pose, matrix: mul(pose.matrix, M), course: mul(pose.course, M), pan: [0, 0] };
      pose = fold(state.scene, state.tc, pose);
      followed = null;
    }
    // With a nearer zoom limit a panned disc could end up entirely off-screen.
    const zoom = zoomFor(pose.zoom);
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
      way: 1,
      turned: 0,
      ...saved,
    };
    pose.course = pose.matrix;
    followed = null;
    resize();
    refit();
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
    if (sinks(state.scene, start.matrix, end.matrix, fence.hand)) return;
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
    edit((p, t) => ({ ...p, turned: p.turned - t * angle }), 'turn');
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
  // The way along the path from here. Look for its copy again when a wall or the hand
  // came between.
  function heading() {
    if (followed !== state.path) pose.course = courseOf(state, pose);
    followed = state.path;
    return headingOf(state, pose.course);
  }
  // Where the path leads from the middle of the view, or null if it only turns there.
  function bearing() {
    const [x, y] = apply(heading()(0.001 * pose.way), ORIGIN);
    return Math.hypot(x, y) < 1e-8 ? null : bearingOf([x, y]);
  }

  // Take the step to the next picture, by the hand or along the path, and expose it.
  // When the view stands still the pattern itself may move, and says how many
  // instants show that.
  function expose(now, dt, choose, { navigating, instants } = {}) {
    const { scene, chart } = state;
    if (move) lastInput = now;
    else if (state.playing && !navigating && now - lastInput > 100) {
      const along = heading();
      const at = (t) => along(t * dt * exactRate(state.rate) * pose.way);
      if (sinks(scene, pose.matrix, mul(pose.matrix, at(1)), fence.play)) pose.way *= -1;
      if (state.path.bearing != null) transform(at, 'play');
      else edit((p, t) => ({ ...p, matrix: mul(p.matrix, at(t)) }), 'play');
    }
    const motion = (at) => changeOf(scene.G, view(at(0)), view(at(1)));
    const step = move ? travel(motion(move.at), chart, size) : 0;
    if (move) {
      blur.record({ at: move.at, pixels: step, instants });
      pose = fold(scene, state.tc, move.end);
      if (move.action !== 'play' || pose.copy !== move.end.copy) followed = null;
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
  const doing = { transform, shift, turn, zoom, expose };
  return { ...doing, view, bearing, reset, refit, resize, zoomFor, pose: () => pose };
}
