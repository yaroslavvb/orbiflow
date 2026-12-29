// Where the viewer stands, and the way that the view came since the last picture.
import { scaleOf, travel } from './camera/travel.js';
import { lean } from './charts.js';
import { identity } from './copies.js';
import { depthOf, fold } from './fold.js';
import { through } from './lens.js';
import { I3, clamp, mul, sum, times } from './math.js';
import { shutter } from './shutter.js';

// Only the surface knows what the numbers of a saved view mean, the v of a link. One
// that lies too far out to draw opens in the middle of the cell.
function openingOf(scene, v) {
  const frame = (v && scene.savedView(v.numbers, v.turned)) || scene.opening;
  return frame.every((x) => Math.abs(x) <= 1e4) ? frame : scene.world;
}

// A pose after a motion M of the model, which takes the course along, or of the ball that it lies on.
const carry = (p, M) => ({ ...p, matrix: mul(p.matrix, M), course: mul(p.course, M), loose: true });
const roll = (p, M) => ({ ...p, ball: mul(p.ball, M) });

// The matrix of a pose leads from the chart into the cell, and its copy
// is what the walls crossed on the way there do. Its ball leads from the picture to a ball
// that the model lies on, in a chart with one. Zoom and pan belong to the lens.
// The course is the view from the copy of the path that Play follows, and loose says that a hand has moved it
// since Play found that one.
export function camera(canvas, state, changed) {
  const blur = shutter();
  let pose; // that of the last picture
  let move; // how it goes on to the next one: at(t) for t from 0 to 1, its end, and the action that began it
  let size;
  let beside = 0; // how much of the width the toolbar takes from a round picture
  const zoomFor = (z) => clamp(z, ...state.chart.zoom);
  const startOf = (chart) => (chart.fits ? 1 / (state.scene.radius * 3.4) : 1);
  function panFor([x, y], zoom) {
    const most = (state.chart.pans ?? Infinity) * zoom;
    return [x, clamp(y, -most, most)];
  }

  // A round picture stands in the middle of the room beside the toolbar, and one without
  // an end in the middle of the window.
  const room = () => [size[0] - (state.chart.round ? beside : 0), size[1]];
  const unit = () => Math.max(10, 0.47 * Math.min(...room()));

  // Stand still at a pose, until something moves it on.
  function stand(p) {
    pose = p;
    move = { at: () => p, end: p };
  }
  function view(p = move.end) {
    const center = room().map((s, i) => s / 2 + p.pan[i] * unit());
    return { ...p, center, radius: unit() * p.zoom };
  }
  function resize(taken = beside) {
    beside = taken;
    size = [canvas.clientWidth, canvas.clientHeight];
    blur.clear();
  }
  // The pose with a zoom that the chart allows. A panned disc would end up off-screen if its pan stayed.
  function within(p, wanted) {
    const zoom = zoomFor(wanted);
    const pan = p.pan.map((x) => (x * zoom) / p.zoom);
    return { ...p, zoom, pan: panFor(pan, zoom) };
  }
  // Another chart keeps the same point in the middle. The last one may have panned far
  // away, where it repeats and this one has nothing.
  function refit(last) {
    const { scene, chart, tc } = state;
    const { G } = scene;
    let p = pose;
    if ((last.pans && !chart.pans) || (last.fits && !chart.fits)) {
      const at = (dx) => last.toModel(through({ center: p.pan, radius: p.zoom }, [dx, 0]));
      p = fold(scene, tc, { ...carry(p, G.frame(at(0), at(1e-4))), pan: [0, 0] });
    }
    if (chart.level) p = { ...p, pan: [0, 0] }; // nothing would move it back
    stand(within(p, (p.zoom * startOf(chart)) / startOf(last)));
    blur.clear();
  }
  // Take up a saved pose. Else go to the place that was chosen, to the v of a link, to the start of a
  // path, or to the opening of the surface.
  function reset({ pose: saved, v, zoom, pan, ball } = {}) {
    const { scene, chart, place, path, dir } = state;
    const { G } = scene;
    const chosen = place ?? (dir && !v && path);
    const matrix = saved?.matrix ?? chosen?.frame ?? openingOf(scene, v);
    const p = {
      matrix,
      copy: identity.with(3, G.hand(matrix)),
      zoom: zoom ?? startOf(chart),
      pan: pan ?? [0, 0],
      ball: ball ?? (scene.figure ? I3 : lean),
      course: mul(G.inverse(path.frame ?? matrix), matrix),
      ...saved,
    };
    stand(within(p, p.zoom));
    resize();
    changed('reset');
  }

  // A move is how the pose goes from one picture to the next, as t runs from 0 to 1.
  // A pinch can pan, zoom and twist at once. Each edit adds its part at the same t, so
  // that one exposure shows all three as one motion. Give its end, or nothing if the view can not go there.
  // The hand has to stop six units up a cusp, before the numbers of a picture fail.
  function edit(step, what, furthest = 6) {
    const { scene, tc } = state;
    const { at: before, end: from, action = what } = move;
    const at = (t) => step(before(t), t);
    const end = fold(scene, tc, at(1));
    if (![...end.matrix, ...end.pan].every((x) => Math.abs(x) <= 1e4)) return; // too far to come back
    if (depthOf(scene, end.matrix) > Math.max(furthest, depthOf(scene, from.matrix))) return;
    move = { at, end, action };
    return end;
  }
  // The view stays where it is, and is on this course from now on.
  const follow = (course) => Object.assign(pose, { course, loose: false });
  const transform = (motion, what) => edit((p, t) => (state.chart.ball ? roll : carry)(p, motion(t)), what);
  function turn(point, angle) {
    const { G } = state.chart.ball ?? state.scene;
    transform((t) => state.chart.turns?.(-t * angle) ?? G.rotate(point, t * angle), 'turn');
  }
  function shift(dx, dy, what) {
    edit((p, t) => ({ ...p, pan: panFor(sum(p.pan, times(t / unit(), [dx, dy])), p.zoom) }), what);
  }
  // Optical zoom changes only the lens. Pin the chosen pixel throughout.
  function zoom(factor, at) {
    const start = move.end.zoom;
    const ratio = zoomFor(start * factor) / start;
    if (ratio === 1) return;
    const magnify = (p, t) => {
      const scale = ratio ** t;
      const { center } = view(p);
      const pan = p.pan.map((v, i) => v + ((1 - scale) * (at[i] - center[i])) / unit());
      return { ...p, zoom: p.zoom * scale, pan: panFor(pan, p.zoom * scale) };
    };
    edit(magnify, 'zoom');
  }
  // Go on to the next picture, and expose it on the way.
  function expose() {
    const { scene, chart } = state;
    const { G } = scene;
    const { at, end, action } = move;
    const step = action ? travel(G, view(at(0)), view(at(1)), chart, size) : 0;
    const { matrix, copy } = end;
    const crossed = copy !== pose.copy;
    const home = crossed ? mul(matrix, G.inverse(at(1).matrix)) : I3;
    blur.record({ at, pixels: step }, crossed && ((p) => ({ ...p, matrix: mul(home, p.matrix), copy })));
    if (action) {
      changed(action);
      stand(end);
    }
    const { middle, pixels, passes } = blur.expose(pose, Math.min(...size));
    return {
      pose: view(middle),
      home,
      step,
      smear: (close) => passes(close).map(({ from, share }) => ({ from: from.map(view), share })),
      blur: pixels,
      scale: scaleOf(G, chart, view().radius),
      size,
    };
  }
  return { edit, follow, transform, shift, turn, zoom, expose, view, reset, refit, resize, pose: () => pose };
}
