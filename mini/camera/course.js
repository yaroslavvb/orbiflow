// The way that Play goes: the selected path as the viewer sees it. A path repeats all
// over the tiling, and Play follows one copy of it. The course of a pose is the view from
// that copy, the identity for a view that stands on the path and looks along it. The hand
// changes it, and so does what is left of another way, see pace.js. A step along the path
// does not.
import { PERIOD } from '../clock.js';
import { homeOf } from '../fold.js';
import { I3, ORIGIN, apply, compose, dot, minus, mul, sum, times, transpose } from '../math.js';

// How a moment on the path changes a view on this course, beyond the view itself.
// Rounding stays as small as the change.
const change = ({ path, scene: { G } }, course, seconds = 1e-3) =>
  compose(G.inverse(course), minus(path.motion(seconds), I3), course);
const size = (M) => Math.hypot(...M);
// Two ways to go are the same when they differ by less than this part of them. In a
// large cell the walls are no more exact than that, and round a corner of order 99 the
// mirrors are three times as far apart.
const near = 0.01;
const same = (a, b) => size(minus(a, b)) < near * size(b);

// How much more the path moves the viewer than it moves its own points. From a line or
// a center at the distance d that is √cosh 2d, which is 2 one unit away. Further out the
// picture would race and whirl.
const limit = 2;
const strayOf = (state, course) => size(change(state, course)) / size(change(state, I3));

// The motion along the path for some seconds, for a viewer on this course. Slow down
// where every copy is far, as in a funnel. A bearing is fixed to the view.
export function headingOf({ path, scene }, course) {
  const state = { path, scene }; // as they are now, for the motion is asked for later too
  if (path.bearing != null) course = I3;
  const slow = Math.max(1, strayOf(state, course) / limit);
  return (seconds) => sum(I3, change(state, course, seconds / slow));
}

// A mirror runs along the walls of the cell, and may go round all of them before it
// closes. Rounding grows on the way, so put a view that looks along a mirror back on it.
function settle({ G, walls }, view) {
  const mirrors = walls.filter((w) => w.what.type === 'mirror');
  const lines = mirrors.map((w) => apply(transpose(view), w.normal));
  const line = lines.find(([along, , at]) => Math.hypot(along, at) < near);
  if (!line) return view;
  const onto = (p) => sum(p, times(-dot(line, p), G.dual(line)));
  return mul(view, G.frame(G.norm(onto(G.origin)), onto(I3.slice(0, 3))));
}

// How far beyond the corners of its cell a view stands, up a cusp or out in a funnel. Only
// the hyperbolic plane has these. Play turns back at the fence, where there is little left
// to see.
export const depthOf = ({ G, center, reach }, matrix) =>
  G.curvature < 0 ? G.dist(center, apply(matrix, ORIGIN)) - reach : 0;
export const fence = 2;

// Go along a path from cell to cell, both ways, until it runs through one as it did
// before, stays in one for good or comes to the fence. Every copy that runs through the
// cell of the view is one of these, each told by a view that stands on it there.
const strands = new WeakMap();
function strandsOf(state) {
  const { path, scene } = state;
  if (strands.has(path)) return strands.get(path);
  const { G, reach } = scene;
  const usual = change(state, I3);
  const isOn = (strand, view) => same(change(state, mul(G.inverse(strand), view)), usual);
  const start = homeOf(scene, path.frame);
  const list = [start];
  // A line goes from fence to fence at most before it leaves a cell. A turn on the spot
  // takes a period.
  const speed = G.dist(ORIGIN, apply(path.motion(1), ORIGIN));
  const longest = speed ? (2 * (reach + fence)) / speed : PERIOD;
  for (const way of [1, -1]) {
    const step = path.motion((way * longest) / 200);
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

// The course from where the view stands now. Two lines that differ in the last digit run
// apart, and after a hundred seconds they would be two ways. So take the very copy that
// the view has followed so far, out of those that run through the cells around it. When
// the hand has left that one too far behind, take the one that goes most nearly the same
// way at the usual pace.
export function courseOf(state, { matrix, course }, most = limit) {
  const { path, scene } = state;
  if (path.bearing != null) return I3;
  const { G, walls } = scene;
  const tiles = [matrix];
  for (const tile of tiles) if (tiles.length < 40) tiles.push(...walls.map((w) => mul(w.inward, tile)));
  const stray = strayOf(state, course);
  const lost = !(stray <= most);
  const goal = times(lost ? 1 / stray : 1, change(state, course));
  let best = { course, off: Infinity };
  for (const strand of strandsOf(state)) {
    const back = G.inverse(strand);
    for (const tile of tiles) {
      const other = mul(back, tile);
      const off = size(minus(change(state, other), goal));
      if (off < 0.999 * best.off) best = { course: other, off };
    }
  }
  return lost || best.off < near * size(goal) ? best.course : course;
}
