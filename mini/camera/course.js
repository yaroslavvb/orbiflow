// The way that Play goes: the selected path as the viewer sees it. A path repeats all
// over the tiling, and Play follows one copy of it. The course of a pose is the view as
// it stands to that copy. A step along the path does not change it, only the hand does.
import { PERIOD } from '../clock.js';
import { fold } from '../fold.js';
import { I3, compose, minus, mul, sum, times } from '../math.js';

// How a time on the path changes the view, beyond the view itself. Rounding stays as
// small as the change.
const change = ({ path, scene: { G } }, course, seconds = 1) =>
  compose(G.inverse(course), minus(path.motion(seconds), I3), course);
const size = (M) => Math.hypot(...M);
// Two ways to go are the same when they differ by less than this part of them.
const near = 1e-5;
const same = (a, b) => size(minus(a, b)) < near * size(b);

// How much more the path moves the viewer than it moves its own points. From a line or
// a center at the distance d that is √cosh 2d, which is 2 one unit away. Further out the
// picture would race and whirl.
const limit = 2;
const strayOf = (state, course) => size(change(state, course)) / size(change(state, state.path.frame));

// The motion along the path for some seconds, for a viewer on this course. A bearing is
// fixed to the view, any other path to the tiling. Slow down where every copy is far, as
// in a funnel.
export function headingOf(state, course) {
  if (state.path.bearing != null) return state.path.motion;
  const slow = Math.max(1, strayOf(state, course) / limit);
  return (seconds) => sum(I3, change(state, course, seconds / slow));
}

// Go along a path from cell to cell, both ways, until it runs through one as it did
// before or stays in one for a whole period. Every copy that runs through the cell of the
// view is one of these. Each motion takes the view from there to the path.
const strands = new WeakMap();
function strandsOf(state) {
  const { path, scene } = state;
  if (strands.has(path)) return strands.get(path);
  const home = (matrix) => fold(scene, null, { matrix }).matrix;
  const list = [];
  // The view stands on the path, so its frame is the course.
  function enter(matrix) {
    const copy = mul(path.frame, scene.G.inverse(matrix));
    const way = change(state, mul(copy, scene.world));
    const known = list.some((other) => same(other.way, way));
    if (!known) list.push({ copy, way });
    return known;
  }
  const start = home(path.frame);
  enter(start);
  for (const way of [1, -1]) {
    const step = headingOf(state, path.frame)((way * PERIOD) / 200);
    let matrix = start;
    for (let rest = 200; rest && list.length < 100; rest--) {
      const next = mul(matrix, step);
      matrix = home(next);
      if (same(matrix, next)) continue;
      if (enter(matrix)) break;
      rest = 200;
    }
  }
  strands.set(path, list);
  return list;
}

// The course from where the view stands now. Two lines that differ in the last digit run
// apart, and after a hundred seconds they would be two ways. So take the very copy that
// the view has followed so far, out of those that run through the cells around it. Once
// the hand has left that one too far behind, take the one that goes most nearly the same
// way at the usual pace.
export function courseOf(state, { matrix, course }) {
  const { path, scene } = state;
  if (path.bearing != null) return matrix;
  const tiles = [matrix];
  for (const tile of tiles) if (tiles.length < 40) tiles.push(...scene.walls.map((w) => mul(w.inward, tile)));
  const stray = strayOf(state, course);
  const lost = !(stray <= limit);
  const goal = times(lost ? 1 / stray : 1, change(state, course));
  let best = { course, off: Infinity };
  for (const { copy } of strandsOf(state))
    for (const tile of tiles) {
      const other = mul(copy, tile);
      const off = size(minus(change(state, other), goal));
      if (off < 0.999 * best.off) best = { course: other, off };
    }
  return lost || best.off < near * size(goal) ? best.course : course;
}
