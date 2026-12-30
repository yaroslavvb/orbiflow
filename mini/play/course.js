// The way that Play goes: the selected path as the viewer sees it. A path repeats all
// over the tiling, and Play follows one copy of it. The course of a pose is the view from
// that copy, the identity for a view that stands on the path and looks along it. The hand
// changes it, and so does what is left of another way, see pace.js. A step along the path
// does not.
import { PERIOD } from '../clock.js';
import { depthOf, fold, homeOf } from '../fold.js';
import { I3, ORIGIN, TAU, apply, compose, cross, matDiff, minus, mod, mul, placeOf } from '../math.js';
import { sum, times, transpose, unit, velocityOf } from '../math.js';

// How a moment on the path changes a view on this course, beyond the view itself.
// Rounding stays as small as the change. A bearing is fixed to the view, whatever its course.
function change(G, { bearing, motion }, course, seconds = 1e-3) {
  const by = minus(motion(seconds), I3);
  return bearing == null ? compose(G.inverse(course), by, course) : by;
}
const size = (M) => Math.hypot(...M);
// Two ways to go are the same when they differ by less than this part of them. In a
// large cell the walls are no more exact than that, and round a corner of order 99 the
// mirrors are three times as far apart.
const tolerance = 0.01;
const same = (a, b) => size(minus(a, b)) < tolerance * size(b);

// How much more the path moves the viewer than it moves its own points. From a line or
// a center at the distance d that is √cosh 2d, which is 2 one unit away. Further out the
// picture would race and whirl.
const limit = 2;
const strayOf = (G, path, course) => size(change(G, path, course)) / size(change(G, path, I3));

// The motion along the path for some seconds, for a viewer on this course. Slow down
// where every copy is far, as in a funnel.
export function headingOf({ path, scene: { G } }, course) {
  const slow = Math.max(1, strayOf(G, path, course) / limit);
  return (seconds) => sum(I3, change(G, path, course, seconds / slow));
}

// How far a path goes in a second. One that turns on the spot goes nowhere.
export const speedOf = (G, path) => G.dist(ORIGIN, placeOf(path.motion(1)));

// So many periods it takes at pace 1 until the next copy of a line is there. It is one, but where the clock of
// that copy is late it is just as long, or a period more than that if it is less than a half. So a flower that
// blooms in the middle hands over to one that blooms there too. Nothing is in step with a time that runs back.
export function lapse({ scene, tc, path }, sense) {
  const { G } = scene;
  if (path.toLeft || !path.frame || !speedOf(G, path)) return 1;
  const beside = G.slide(0.01, 1); // off the walls
  const start = homeOf(scene, mul(path.frame, beside));
  const lap = compose(start, G.inverse(beside), path.motion(sense * PERIOD), beside);
  const { matrix, copy } = fold(scene, tc, { matrix: lap });
  const [, delay, forth] = copy;
  if (forth < 0 || matDiff(matrix, start) > 1e-3) return 1;
  const late = mod(-delay, 1);
  return late < 0.499 ? 1 + late : late;
}

// Play rolls the ball that a plane lies on, as the full app does, about an axis that stays in place on it. A turn of the
// plane goes about the point of its center. A line goes round the ball, past the pole of all far points, and comes back.
// One that was chosen by its name is round in a period. On any other the middle goes 100 pixels a second. Tell the motion
// for some seconds as the picture has it.
export function rollOf({ path, dir, chart, scene: { G } }, { course, ball }, radius) {
  const [x, y, turn] = velocityOf((seconds) => change(G, path, course, seconds));
  const spins = Math.abs(turn) > 1e-6;
  const axis = spins ? chart.under([-y / turn, x / turn]) : unit([-y, x, 0]);
  const speed = spins ? turn : dir && path.id ? TAU / PERIOD : 100 / radius;
  return (seconds) => compose(transpose(ball), chart.ball.G.rotate(axis, speed * seconds), ball);
}

// Lead a view on this course a part of the way to where a path is after so many seconds, for t from 0 to 1.
export function leading({ scene: { G }, path }, course, seconds, part) {
  const from = placeOf(course);
  const to = G.mix(from, placeOf(path.motion(seconds)), part);
  const go = (t) => minus(G.translate(from, G.mix(from, to, t)), I3);
  return (t) => sum(I3, compose(G.inverse(course), go(t), course));
}

// A mirror runs along the walls of the cell, and may go round all of them before it
// closes. Rounding grows on the way, so put a view that looks along a mirror back on it.
function settle({ G, walls }, view) {
  const mirrors = walls.filter((w) => w.what.type === 'mirror');
  const lines = mirrors.map((w) => apply(transpose(view), w.normal));
  const line = lines.find(([along, , at]) => Math.hypot(along, at) < tolerance);
  if (!line) return view;
  return mul(view, G.frame(G.norm(G.onto(line, ORIGIN)), G.onto(line, I3.slice(0, 3))));
}

// Play turns back so far up a cusp or out in a funnel, where there is little left to see.
export const fence = 2;

// Go along a path from cell to cell, both ways, until it runs through one as it did
// before, stays in one for good or comes to the fence. Every copy that runs through the
// cell of the view is one of these, each told by a view that stands on it there.
const strands = new WeakMap();
function strandsOf(state) {
  const { path, scene } = state;
  if (strands.has(path)) return strands.get(path);
  const { G, reach } = scene;
  const usual = change(G, path, I3);
  const isOn = (strand, view) => same(change(G, path, mul(G.inverse(strand), view)), usual);
  const start = homeOf(scene, path.frame);
  const list = [start];
  // A line goes from fence to fence at most before it leaves a cell. A turn on the spot
  // takes a period.
  const speed = speedOf(G, path);
  const longest = speed ? (2 * (reach + fence)) / speed : PERIOD;
  for (const sense of [1, -1]) {
    const step = path.motion((sense * longest) / 200);
    let strand = start;
    let view = start;
    for (let rest = 200; rest && list.length < 100; rest--) {
      view = homeOf(scene, mul(view, step));
      if (!(depthOf(scene, view) < fence)) break;
      if (isOn(strand, view)) continue;
      if (list.some((other) => isOn(other, view))) break;
      strand = view = settle(scene, view);
      list.push(strand);
      rest = 200;
    }
  }
  strands.set(path, list);
  return list;
}

// Of the courses from the copies of the path that run through the cells around a view, the one that is least off by some
// measure, and by how much it is.
function nearest(state, matrix, offOf) {
  const { G, walls } = state.scene;
  const tiles = [matrix];
  for (const tile of tiles)
    for (const { inward } of walls) {
      const next = mul(inward, tile);
      if (tiles.length < 40 && !tiles.some((other) => same(other, next))) tiles.push(next);
    }
  const all = strandsOf(state).flatMap((strand) => tiles.map((tile) => mul(G.inverse(strand), tile)));
  let best = { off: Infinity };
  for (const course of all) {
    const off = offOf(course);
    if (off < 0.999 * best.off) best = { course, off };
  }
  return best;
}

// The course from where the view stands now. Two lines that differ in the last digit run
// apart, and after a hundred seconds they would be two ways. So take the very copy that
// the view has followed so far. When the hand has left that one too far behind, take the
// one that goes most nearly the same way at the usual pace.
export function courseOf(state, { matrix, course }, most = limit) {
  const { path, scene } = state;
  if (path.bearing != null) return I3;
  const stray = strayOf(scene.G, path, course);
  const lost = !(stray <= most);
  const goal = times(lost ? 1 / stray : 1, change(scene.G, path, course));
  const best = nearest(state, matrix, (other) => size(minus(change(scene.G, path, other), goal)));
  return lost || best.off < tolerance * size(goal) ? best.course : course;
}

// Where the picture goes in the middle of a view on this course: right, up and counterclockwise, of length one. That is
// the same all along the path and tells its copies apart, so the links of both apps have it.
export function wayOf({ path, scene: { G } }, course) {
  const by = minus(change(G, path, course, -1e-4), change(G, path, course, 1e-4));
  return unit([by[2], by[5], by[3]]);
}
// The course on which the picture goes that way or back, by an angle only ahead. A ball can spin about any point.
export function courseAlong(state, { matrix }, way) {
  const { path, scene } = state;
  const [x, y, turn] = way;
  if (path.bearing != null) return size(minus(wayOf(state, I3), way)) < tolerance ? I3 : undefined;
  if (path.id === 'spin' && scene.kind === 'S') return scene.G.inverse(scene.G.lift([-y, x, turn]));
  const { course, off } = nearest(state, matrix, (c) => size(cross(wayOf(state, c), way)));
  return off < tolerance ? course : undefined;
}
