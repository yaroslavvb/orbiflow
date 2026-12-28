// Where the viewer stands, and the way that the view came since the last picture.
import { courseOf, depthOf, fence, headingOf, lapse, leading } from './camera/course.js';
import { pace, rise } from './camera/pace.js';
import { centerOf, waysOf } from './camera/ways.js';
import { zoomRange } from './charts.js';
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

// Where the point q of the model that one view shows is in another.
const turnOf = (G, view, other) => mul(G.inverse(other.matrix), view.matrix);
// How many pixels the picture went from one view to the next, at one of the fastest points
// of the part of the screen that the chart covers. One that crosses a seam of the chart seems to
// go over all of the map.
const spots = [0.1, 0.3, 0.5, 0.7, 0.9];
function travel(G, old, view, { edge, toModel, fromModel, middle }, [width, height]) {
  const { center, radius } = view;
  const [cx, cy] = center;
  const back = turnOf(G, view, old);
  function across(c, size, before, after) {
    const start = edge(before) < 0 ? Math.max(0, c - radius) : 0;
    const end = edge(after) < 0 ? Math.min(size, c + radius) : size;
    return spots.map((u) => mix(start, end, u));
  }
  function way([x, y]) {
    const z = [(x - cx) / radius, (cy - y) / radius];
    if (edge(z) * radius < 2) return [];
    // Peirce repeats its square, and fromModel only gives points of the middle one.
    const point = toModel(z);
    const [now, then] = [point, apply(back, point)].map(fromModel);
    const [u, v] = then ? sum(z, minus(then, now)) : z;
    return Math.hypot(old.center[0] + old.radius * u - x, old.center[1] - old.radius * v - y);
  }
  const ys = across(cy, height, [0, 2], [0, -2]);
  const all = across(cx, width, [-2, 0], [2, 0]).flatMap((x) => ys.flatMap((y) => way([x, y])));
  // A thin ring can lie between them all.
  if (middle) all.push(...[way([cx + radius * middle[0], cy - radius * middle[1]])].flat());
  const usual = all.sort((a, b) => a - b)[all.length >> 1];
  const ways = all.filter((far) => far <= 10 * usual);
  return ways[Math.floor(0.88 * ways.length)] ?? 0;
}

// A pose after a motion M of the model, which takes the course along.
const carry = (p, M) => ({ ...p, matrix: mul(p.matrix, M), course: mul(p.course, M) });

// The matrix of a pose leads from the chart into the cell, and its copy
// is what the walls crossed on the way there do. Zoom and pan belong to the lens.
// The course is the view from the copy of the path that Play follows, and the way is −1
// while Play goes back along it. A hand has turned the view so many radians
// counterclockwise since it started.
export function camera(canvas, state, changed) {
  const blur = shutter();
  const play = pace();
  let pose;
  let followed; // the path of that course, or null until there is one
  let carried; // whether a hand has moved the view since
  let joined = Infinity; // the seconds since Play began to lead the view onto a way of the dial
  let lead; // the seconds from the center where that begins to where it takes the view up
  let move;
  let size;
  let beside = 0; // how much of the width the toolbar takes from a round picture
  const zoomFor = (z) => clamp(z, ...(state.chart.zoom ?? zoomRange));
  const startOf = (chart) => (chart.fits ? 1 / (state.scene.radius * 3.4) : 1);
  function panFor([x, y], zoom) {
    const most = (state.chart.tall ?? Infinity) * zoom;
    return [x, clamp(y, -most, most)];
  }

  // A round picture stands in the middle of the room beside the toolbar, and one without
  // an end in the middle of the window.
  const room = () => [size[0] - (state.chart.round ? beside : 0), size[1]];
  const unit = () => Math.max(10, 0.47 * Math.min(...room()));

  function view(p = move?.end ?? pose) {
    const center = room().map((s, i) => s / 2 + p.pan[i] * unit());
    return { ...p, center, radius: unit() * p.zoom };
  }
  function resize(taken = beside) {
    beside = taken;
    size = [canvas.clientWidth, canvas.clientHeight];
    blur.clear();
  }
  // Another chart keeps the same point in the middle. The last one may have panned far
  // away, where it repeats and this one has nothing.
  function refit(last) {
    move = null;
    const { G, figure } = state.scene;
    // No hand could bring the point of a rosette back to the middle of its plane.
    if (last && figure === 'rosette')
      pose = carry(pose, G.translate(ORIGIN, apply(G.inverse(pose.matrix), ORIGIN)));
    const [x, y] = pose.pan;
    const at = (dx) => last.toModel([(dx - x) / pose.zoom, y / pose.zoom]);
    if ((last?.pans && !state.chart.pans) || (last?.fits && !state.chart.fits)) {
      const middle = G.frame(at(0), at(1e-4));
      pose = fold(state.scene, state.tc, { ...carry(pose, middle), pan: [0, 0] });
      followed = null;
    }
    // With a nearer zoom limit a panned disc could end up off-screen, and nothing moves a level chart back.
    const zoom = zoomFor(last ? (pose.zoom * startOf(state.chart)) / startOf(last) : pose.zoom);
    const pan = last && state.chart.level ? [0, 0] : pose.pan.map((x) => (x * zoom) / pose.zoom);
    pose = { ...pose, zoom, pan: panFor(pan, zoom) };
    blur.clear();
  }
  // Take up a saved pose, stand in a given frame or at the start of a named
  // path, or return to the opening of the surface.
  function reset({ pose: saved, frame, dir, v, zoom, pan, course } = {}) {
    const { scene, path } = state;
    const matrix = frame || (dir && !v && path.frame) || openingOf(scene, v);
    pose = {
      matrix,
      copy: identity.with(3, scene.G.hand(matrix)),
      zoom: zoom ?? startOf(state.chart),
      pan: pan ?? [0, 0],
      way: 1,
      turned: 0,
      ...saved,
    };
    pose.course = course ?? mul(scene.G.inverse(path.frame ?? pose.matrix), pose.matrix);
    followed = null;
    if (!course) joined = Infinity;
    play.clear();
    resize();
    refit();
    changed('reset');
  }

  // A move is how the pose goes from one picture to the next, as t runs from 0 to 1.
  // A pinch can pan, zoom and twist at once. Each edit adds its part at the same t, so
  // that one exposure shows all three as one motion. Tell whether the view can go there.
  // The hand has to stop six units up a cusp, before the numbers of a picture fail.
  function edit(step, action, furthest = 6) {
    const { scene, tc } = state;
    const start = pose;
    const before = move?.at ?? (() => start);
    const at = (t) => step(before(t), t);
    const end = fold(scene, tc, at(1));
    if (![...end.matrix, ...end.pan].every(Number.isFinite)) return false;
    if (depthOf(scene, end.matrix) > Math.max(furthest, depthOf(scene, view().matrix))) return false;
    move = { action, ...move, at, end };
    return true;
  }
  const transform = (at, action) => edit((p, t) => carry(p, at(t)), action);
  function turn(point, angle) {
    transform((t) => state.chart.go?.(-t * angle) ?? state.scene.G.rotate(point, t * angle), 'turn');
    edit((p, t) => ({ ...p, turned: p.turned - t * angle }), 'turn');
  }
  function shift(dx, dy, action) {
    edit((p, t) => ({ ...p, pan: panFor(sum(p.pan, times(t / unit(), [dx, dy])), p.zoom) }), action);
  }
  // Optical zoom changes only the lens. Pin the chosen pixel throughout.
  function zoom(factor, at) {
    const start = view().zoom;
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
  // Where the path leads from the middle of the view, or null if it only turns there. After
  // the hand it may be that of another copy.
  function bearing() {
    const course = followed === state.path && !carried ? pose.course : courseOf(state, pose);
    const [x, y] = placeOf(headingOf(state, course)(0.001 * pose.way));
    return Math.hypot(x, y) < 1e-8 ? null : bearingOf([x, y]);
  }

  // Take the step of Play. It goes on under the hand, which carries its line along. When the
  // hand has gone, another copy of the path may lie nearer.
  function playOn(dt, navigating) {
    const { G } = state.scene;
    const turns = followed !== state.path || (carried && !navigating);
    const course = turns && joined ? courseOf(state, view()) : view().course;
    if (carried) joined = Infinity;
    [followed, carried] = [state.path, navigating && carried];
    const [then, now] = [joined, (joined += dt)].map((age) => rise(age / 3));
    const onto = then < 1 ? leading(state, course, lead, (now - then) / (1 - then)) : () => I3;
    const along = headingOf(state, course);
    const pace = exactRate(state.rate) * pose.way;
    const seconds = (dt * pace) / lapse(state, Math.sign(pace));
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
    const step = move ? travel(G, view(move.at(0)), view(move.at(1)), chart, size) : 0;
    const start = pose;
    blur.record({ at: move?.at ?? (() => start), pixels: step, dt });
    if (move) {
      const crossed = move.end.copy !== pose.copy;
      pose = move.end;
      if (crossed) {
        const { matrix, copy } = pose;
        const home = mul(matrix, G.inverse(move.at(1).matrix));
        blur.follow((p) => ({ ...p, matrix: mul(home, p.matrix), copy }));
      }
      if (move.action !== 'play') carried = true;
      else if (crossed && joined > 1) pose.course = courseOf(state, pose, Infinity);
      changed(move.action);
      move = null;
    }
    const { middle, pixels, passes } = blur.expose(pose, state.shutter / 100, Math.min(...size));
    // A pass takes light from other places of the way. There the model stood elsewhere behind
    // the lens. Where the lens itself was another, a lens as far off on the other side shows
    // what was seen there where it is now.
    function pass({ to, from, share }) {
      const { center, radius, matrix } = view(to);
      const others = from.map(view);
      return {
        share,
        places: from.length,
        lens: [...center, radius],
        lenses: others.flatMap(({ center: c, radius: r }) => [
          ...center.map((x, i) => x + (x - c[i]) * (radius / r)),
          radius ** 2 / r,
        ]),
        turns: others.map((other) => turnOf(G, other, { matrix })),
      };
    }
    // How long a thousandth of the radius is in the middle of the chart.
    const [x, y] = chart.middle ?? [0, 0];
    const near = G.dist(chart.toModel([x, y]), chart.toModel([x + 1e-3, y]));
    return {
      views: [view(middle)],
      step,
      smear: (close) => passes(close).map(pass),
      exposure: { pixels },
      scale: (1e-3 * view().radius) / near, // the pixels to a unit of length there
      size,
    };
  }
  const doing = { transform, shift, turn, zoom, expose };
  // Follow one of the ways of the dial. Within a second Play leads the view to the center where that begins. But a
  // view that was on a line through this center keeps its time, so that flowers go on to bloom in the middle.
  function join(way, old = state.path) {
    const { G } = state.scene;
    const course = mul(G.inverse(way.frame), pose.matrix);
    const [x, y] = apply(rotation((-bearing() * TAU) / 360), placeOf(course));
    const speed = G.dist(ORIGIN, placeOf(old.motion(1)));
    const onLine = speed > 1e-6 && Math.abs(y) < 1e-2 && (state.playing || old === way);
    const seconds = (Math.sign(x) * G.dist(ORIGIN, placeOf(course))) / speed;
    const lasts = (path) => lapse({ ...state, path }, Math.sign(state.rate) * pose.way);
    lead = onLine ? (seconds * lasts(old)) / lasts(way) : 0;
    [state.path, pose.course, joined, carried] = [way, course, 0, false];
  }
  // These ways, and the one of any center that the view stands on, which goes by such an angle.
  function ways() {
    const place = state.scene.figure ? null : centerOf(state, pose);
    return place ? waysOf(state.scene, pose, place) : [];
  }
  function wayAt(angle) {
    const all = state.scene.places.filter((p) => p.order < Infinity).map((p) => waysOf(state.scene, pose, p));
    return all.flat().find((way) => way.angle === angle && way.aside < 1e-3);
  }
  const paths = { bearing, ways, wayAt, join };
  return { ...doing, ...paths, view, reset, refit, resize, zoomFor, pose: () => pose };
}
