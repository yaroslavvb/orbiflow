// Where the viewer stands, and the way that the view came since the last picture.
import { scaleOf, travel } from './camera/travel.js';
import { heldIn, lean } from './charts.js';
import { identity } from './copies.js';
import { depthOf, fold } from './fold.js';
import { largerIn } from './full.js';
import { through } from './lens.js';
import { I3, blend, clamp, inReach, minus, mul, sum, times } from './math.js';
import { shutter } from './shutter.js';

// A view opens at the place that was chosen, at the start of a path or where its surface does.
const openingOf = ({ scene, place, path, dir }) => (place ?? (dir && path))?.frame ?? scene.opening;

// A pose after a motion M of the model, which takes the course along, or of the ball that it lies on.
const carry = (p, M) => ({ ...p, matrix: mul(p.matrix, M), course: mul(p.course, M), loose: true });
const roll = (p, M) => ({ ...p, ball: mul(p.ball, M) });
// The same pose with less of a pan. The point that comes to the middle of the window for it was there before, and as large.
function centered(G, { toModel }, p, by = p.pan) {
  const place = through({ center: by, radius: p.zoom }, [0, 0]);
  const at = (dx) => toModel(sum(place, [dx, 0]));
  const zoom = (p.zoom * scaleOf(G, { toModel, middle: place }, 1)) / scaleOf(G, { toModel }, 1);
  return { ...carry(p, G.frame(at(0), at(1e-4))), zoom, pan: minus(p.pan, by) };
}

// The matrix of a pose leads from the chart into the cell, and its copy
// is what the walls crossed on the way there do. Its ball leads from the picture to a ball
// that the model lies on, in a chart with one. Zoom and pan belong to the lens.
// The course is the view from the copy of the path that Play follows, and loose says that a hand has moved it
// since Play found that one.
export function camera(canvas, state, tell) {
  const blur = shutter();
  let pose; // that of the last picture
  let move; // how it goes on to the next one: at(t) for t from 0 to 1, its end, and the action that began it
  let size;
  let beside = 0; // how much of the width the toolbar takes from a round picture
  const zoomFor = (z) => clamp(z, ...state.chart.zoom);
  // A view opens as large as in the full app.
  const startOf = (chart) => chart.start ?? largerIn(room(chart), { ...state, chart });
  function panFor([x, y], zoom) {
    const most = (state.chart.pans ?? Infinity) * zoom;
    return [x, clamp(y, -most, most)];
  }

  // A round picture stands in the middle of the room beside the toolbar, and one without
  // an end in the middle of the window.
  const room = ({ round } = state.chart) => [size[0] - (round ? beside : 0), size[1]];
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
    size = [canvas.clientWidth, canvas.clientHeight].map((n) => n || 1); // a frame out of sight has none yet
    blur.clear();
  }
  // The pose at another zoom, about a place of the screen or else about the middle of the room.
  function zoomed(p, zoom, at = room().map((s) => s / 2)) {
    const about = at.map((x, i) => (x - room()[i] / 2) / unit()); // as a pan
    return { ...p, zoom, pan: panFor(blend(about, p.pan, zoom / p.zoom), zoom) };
  }
  // Another chart keeps the same point in the middle. The last one may have panned far
  // away, where it repeats and this one has nothing.
  function refit(last) {
    const { scene, chart, tc } = state;
    const { G } = scene;
    let p = pose;
    if ((last.pans && !chart.pans) || (last.fits && !chart.fits))
      p = fold(scene, tc, { ...centered(G, last, p), zoom: p.zoom });
    if (chart.level) p = { ...p, pan: [0, 0] }; // nothing would move it back
    stand(zoomed(p, zoomFor((p.zoom * startOf(chart)) / startOf(last))));
    blur.clear();
  }
  // Take up a saved pose, or as much of one as there is. One too far out to draw gives way to the middle of the cell.
  function reset({
    matrix = openingOf(state),
    copy = identity.with(3, state.scene.G.hand(matrix)),
    zoom = startOf(state.chart),
    pan = [0, 0],
    ball = state.scene.figure ? I3 : lean,
    course = I3,
    loose,
  } = {}) {
    const at = inReach(matrix) ? { matrix, copy } : { matrix: state.scene.world, copy: identity };
    stand(zoomed({ ...at, zoom, pan, ball, course, loose }, zoomFor(zoom)));
    blur.clear();
    tell('reset');
  }
  // The same view without its pan, where a slide of the model does that.
  function unpanned() {
    const { scene, chart } = state;
    if (!chart.fits && !chart.level) return pose;
    return centered(scene.G, chart, pose, scene.figure ? [pose.pan[0], 0] : pose.pan);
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
    if (!inReach([...end.matrix, ...end.pan])) return; // too far to come back
    if (depthOf(scene, end.matrix) > Math.max(furthest, depthOf(scene, from.matrix))) return;
    move = { at, end, action };
    return end;
  }
  // The view stays where it is, and is on this course from now on.
  const onCourse = (course) => Object.assign(pose, { course, loose: false });
  const transform = (motion, what) => edit((p, t) => (state.chart.ball ? roll : carry)(p, motion(t)), what);
  function turn(point, angle) {
    const { G } = heldIn(state);
    transform((t) => state.chart.turns?.(t * angle) ?? G.rotate(point, t * angle), 'turn');
  }
  function shift(dx, dy, what) {
    edit((p, t) => ({ ...p, pan: panFor(sum(p.pan, times(t / unit(), [dx, dy])), p.zoom) }), what);
  }
  // Optical zoom changes only the lens. Pin the chosen pixel throughout.
  function zoom(factor, at) {
    const start = move.end.zoom;
    const ratio = zoomFor(start * factor) / start;
    if (ratio === 1) return;
    edit((p, t) => zoomed(p, p.zoom * ratio ** t, at), 'zoom');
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
      tell(action);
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
  resize();
  return {
    edit,
    onCourse,
    transform,
    shift,
    turn,
    zoom,
    expose,
    view,
    reset,
    refit,
    resize,
    room,
    pose: () => pose,
    unpanned,
  };
}
