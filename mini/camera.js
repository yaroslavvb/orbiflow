// Where the viewer stands, and the way that the view came since the last picture.
import { courseOf, depthOf, fence, headingOf, lapse, leading, rollOf, speedOf } from './camera/course.js';
import { pace, rise } from './camera/pace.js';
import { dialOf, wayAt } from './camera/ways.js';
import { lean } from './charts.js';
import { exactRate } from './clock.js';
import { identity } from './copies.js';
import { fold } from './fold.js';
import { I3, ORIGIN, TAU, apply, bearingOf, clamp, compose, minus, mix, mul } from './math.js';
import { placeOf, rotation, sum, times } from './math.js';
import { shutter } from './shutter.js';

// Only the surface knows what the numbers of a saved view mean, the v of a link. One
// that lies too far out to draw opens in the middle of the cell.
function openingOf(scene, v) {
  const frame = (v && scene.savedView(v.numbers, v.turned)) || scene.opening;
  return frame.every((x) => Math.abs(x) <= 1e4) ? frame : scene.world;
}

// A view as seen from a frame, or from another view. It takes a point of the one to where the other has it.
const seenFrom = (G, frame, matrix) => mul(G.inverse(frame), matrix);
// How many pixels the picture went from one view to the next, at one of the fastest points
// of the part of the screen that the chart covers. One that crosses a seam of the chart seems to
// go over all of the map.
function travel(G, old, view, { edge, toModel, fromModel, middle }, [width, height]) {
  const { center, radius } = view;
  const [cx, cy] = center;
  const back = seenFrom(G, old.matrix, view.matrix);
  // A chart ends as far on one side of its middle as on the other, or nowhere.
  function across(c, size, beyond) {
    const far = edge(beyond) < 0 ? radius : Infinity;
    const [start, end] = [Math.max(0, c - far), Math.min(size, c + far)];
    return [0.1, 0.3, 0.5, 0.7, 0.9].map((u) => mix(start, end, u));
  }
  function way([x, y]) {
    const z = [(x - cx) / radius, (cy - y) / radius];
    if (edge(z) * radius < 2) return [];
    // Peirce repeats its square, and fromModel only gives points of the middle one.
    const point = toModel(z, view.ball);
    const [now, then] = [fromModel(point, view.ball), fromModel(apply(back, point), old.ball)];
    if (edge(then) < 0) return []; // it comes in again on the other side of a ball
    const [u, v] = sum(z, minus(then, now));
    return Math.hypot(old.center[0] + old.radius * u - x, old.center[1] - old.radius * v - y);
  }
  const ys = across(cy, height, [0, 2]);
  const spots = across(cx, width, [2, 0]).flatMap((x) => ys.map((y) => [x, y]));
  // A thin ring can lie between them all.
  if (middle) spots.push([cx + radius * middle[0], cy - radius * middle[1]]);
  const all = spots.flatMap(way).sort((a, b) => a - b);
  const usual = all[all.length >> 1];
  const ways = all.filter((far) => far <= 10 * usual);
  return ways[Math.floor(0.88 * ways.length)] ?? 0;
}

// A pose after a motion M of the model, which takes the course along, or of the ball that it lies on.
const carry = (p, M) => ({ ...p, matrix: mul(p.matrix, M), course: mul(p.course, M) });
const roll = (p, M) => ({ ...p, ball: mul(p.ball, M) });

// The matrix of a pose leads from the chart into the cell, and its copy
// is what the walls crossed on the way there do. Its ball leads from the picture to a ball
// that the model lies on, in a chart with one. Zoom and pan belong to the lens.
// The course is the view from the copy of the path that Play follows, and the way is −1
// while Play goes back along it.
export function camera(canvas, state, changed) {
  const blur = shutter();
  const play = pace();
  let pose; // that of the last picture
  let move; // how it goes on to the next one: at(t) for t from 0 to 1, its end, and the action that began it
  let followed; // the path of its course, or null until there is one
  let carried; // whether a hand has moved the view since, and not only the ball under it
  let joined = Infinity; // the seconds since Play began to lead the view onto a way of the dial
  let lead; // the seconds from the center where that begins to where it takes the view up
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
    // A link from before a ball had a turn of its own can have the point of a rosette elsewhere, and no hand
    // could bring that back to the middle of its plane.
    if (scene.figure === 'rosette') p = carry(p, G.lift(placeOf(G.inverse(p.matrix))));
    if ((last.pans && !chart.pans) || (last.fits && !chart.fits)) {
      const [x, y] = p.pan;
      const at = (dx) => last.toModel([(dx - x) / p.zoom, y / p.zoom]);
      p = fold(scene, tc, { ...carry(p, G.frame(at(0), at(1e-4))), pan: [0, 0] });
      followed = null;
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
      way: 1,
      course: seenFrom(G, path.frame ?? matrix, matrix),
      ...saved,
    };
    stand(within(p, p.zoom));
    followed = null;
    if (!saved?.course) joined = Infinity;
    play.clear();
    resize();
    changed('reset');
  }

  // A move is how the pose goes from one picture to the next, as t runs from 0 to 1.
  // A pinch can pan, zoom and twist at once. Each edit adds its part at the same t, so
  // that one exposure shows all three as one motion. Tell whether the view can go there.
  // The hand has to stop six units up a cusp, before the numbers of a picture fail.
  function edit(step, what, furthest = 6) {
    const { scene, tc } = state;
    const { at: before, end: from, action = what } = move;
    const at = (t) => step(before(t), t);
    const end = fold(scene, tc, at(1));
    if (![...end.matrix, ...end.pan].every((x) => Math.abs(x) <= 1e4)) return false; // too far to come back
    if (depthOf(scene, end.matrix) > Math.max(furthest, depthOf(scene, from.matrix))) return false;
    move = { at, end, action };
    return true;
  }
  const transform = (motion, what) => edit((p, t) => (state.chart.ball ? roll : carry)(p, motion(t)), what);
  function turn(point, angle) {
    const { G } = state.chart.ball ?? state.scene;
    transform((t) => state.chart.go?.(-t * angle) ?? G.rotate(point, t * angle), 'turn');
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
  // Where the picture goes in the middle of the view, or null if it only turns there. After
  // the hand the path may be that of another copy.
  function bearing() {
    const course = followed === state.path && !carried ? pose.course : courseOf(state, pose);
    const [x, y] = placeOf(headingOf(state, course)(0.001 * pose.way));
    return Math.hypot(x, y) < 1e-8 ? null : bearingOf([-x, -y]);
  }

  // On the ball that a plane lies on it is the ball that goes, and the view of the plane stays.
  function rollOn(dt, course, turns) {
    const { G } = state.chart.ball;
    const along = rollOf(state, { ...move.end, course }, view().radius);
    const [before, after] = play.step(G, dt, dt * exactRate(state.rate), along, turns);
    joined = Infinity;
    edit((p, t) => ({ ...p, course, ball: G.fix(compose(p.ball, before(t), after(t))) }), 'play');
  }
  // Take the step of Play. It goes on under the hand, which carries its line along. When the
  // hand has gone, another copy of the path may lie nearer.
  function playOn(dt, navigating) {
    const { G } = state.scene;
    const turns = followed !== state.path || (carried && !navigating);
    const course = turns && joined ? courseOf(state, move.end) : move.end.course;
    if (carried) joined = Infinity;
    [followed, carried] = [state.path, navigating && carried];
    if (state.chart.under) return rollOn(dt, course, turns);
    const [then, now] = [joined, (joined += dt)].map((age) => rise(age / 3));
    const onto = then < 1 ? leading(state, course, lead, (now - then) / (1 - then)) : () => I3;
    const along = headingOf(state, course);
    const seconds = (dt * exactRate(state.rate) * pose.way) / lapse(state, pose.way);
    const [before, after] = play.step(G, dt, seconds, along, turns);
    // What is left of another way moves the view off the line, as a hand does.
    const go = (p, t) => {
      const [M, N] = [before(t), onto(t)];
      return { ...p, matrix: compose(p.matrix, M, after(t), N), course: G.fix(compose(course, M, N)) };
    };
    if (edit(go, 'play', fence)) return;
    pose.way *= -1;
    followed = null;
    play.clear();
  }

  // Take the step to the next picture, by the hand or along the path, and expose it.
  function expose(dt, navigating) {
    const { scene, chart } = state;
    if (state.playing) playOn(dt, navigating);
    else play.clear();
    const { G } = scene;
    const { at, end, action } = move;
    const step = action ? travel(G, view(at(0)), view(at(1)), chart, size) : 0;
    blur.record({ at, pixels: step });
    let home = I3;
    if (action) {
      const { matrix, copy } = end;
      const crossed = copy !== pose.copy;
      if (crossed) {
        home = mul(matrix, G.inverse(at(1).matrix));
        blur.follow((p) => ({ ...p, matrix: mul(home, p.matrix), copy }));
      }
      if (action !== 'play' && !chart.ball) carried = true;
      else if (crossed && joined > 1) end.course = courseOf(state, end, Infinity);
      changed(action);
      stand(end);
    }
    const { middle, pixels, passes } = blur.expose(pose, Math.min(...size));
    const shown = view(middle);
    // A pass takes light from other places of the way. There the model stood elsewhere behind
    // the lens. Where the lens itself was another, a lens as far off on the other side shows
    // what was seen there where it is now.
    function pass({ from, share }) {
      const { center, radius, matrix } = shown;
      const others = from.map(view);
      return {
        share,
        places: from.length,
        lenses: others.flatMap(({ center: c, radius: r }) => [
          ...center.map((x, i) => x + (x - c[i]) * (radius / r)),
          radius ** 2 / r,
        ]),
        turns: others.map((other) => seenFrom(G, matrix, other.matrix)),
        balls: others.map((other) => other.ball),
      };
    }
    // How long a thousandth of the radius is in the middle of the chart.
    const [x, y] = chart.middle ?? [0, 0];
    const near = G.dist(chart.toModel([x, y]), chart.toModel([x + 1e-3, y]));
    return {
      pose: shown,
      home,
      step,
      smear: (close) => passes(close).map(pass),
      blur: pixels,
      scale: (1e-3 * view().radius) / near, // the pixels to a unit of length there
      size,
    };
  }
  // Follow one of the ways of the dial. Within a second Play leads the view to the center where that begins. But a
  // view that was on a line through this center keeps its time, so that flowers go on to bloom in the middle.
  function join(way) {
    const { path, playing, scene } = state;
    const { G } = scene;
    const course = seenFrom(G, way.frame, pose.matrix);
    const [x, y] = apply(rotation(((180 - bearing()) * TAU) / 360), placeOf(course));
    const speed = speedOf(G, path);
    const seconds = (Math.sign(x) * G.dist(ORIGIN, placeOf(course))) / speed;
    const lasts = (path) => lapse({ ...state, path }, pose.way);
    lead = playing && speed && Math.abs(y) < 1e-2 ? (seconds * lasts(path)) / lasts(way) : 0;
    [pose.course, joined, carried] = [course, 0, false];
  }
  // Take up the way of a link, the only choice that is made here. The view stands on it already.
  function resume() {
    const way = wayAt(state, pose);
    if (way) [state.path, pose.course] = [way, seenFrom(state.scene.G, way.frame, pose.matrix)];
  }
  const paths = { bearing, ways: () => dialOf(state, pose), join, resume };
  return { ...paths, transform, shift, turn, zoom, expose, view, reset, refit, resize, pose: () => pose };
}
