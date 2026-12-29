// How far a picture goes from one view to the next, and how large it shows what is in the middle.
import { onScreen, through } from '../lens.js';
import { apply, minus, mix, mul, sum } from '../math.js';

// How many pixels it goes, at one of the fastest points of the part of the screen that the chart covers. One that
// crosses a seam of the chart seems to go over all of the map.
export function travel(G, old, view, { edge, toModel, fromModel, middle }, [width, height]) {
  const back = mul(G.inverse(old.matrix), view.matrix);
  // A chart ends as far on one side of its middle as on the other, or nowhere.
  function across(c, size, beyond) {
    const far = edge(beyond) < 0 ? view.radius : Infinity;
    const [start, end] = [Math.max(0, c - far), Math.min(size, c + far)];
    return [0.1, 0.3, 0.5, 0.7, 0.9].map((u) => mix(start, end, u));
  }
  function way(spot) {
    const z = through(view, spot);
    if (edge(z) * view.radius < 2) return [];
    // Peirce repeats its square, and fromModel only gives points of the middle one.
    const point = toModel(z, view.ball);
    const [now, then] = [fromModel(point, view.ball), fromModel(apply(back, point), old.ball)];
    if (edge(then) < 0) return []; // it comes in again on the other side of a ball
    return Math.hypot(...minus(onScreen(old, sum(z, minus(then, now))), spot));
  }
  const ys = across(view.center[1], height, [0, 2]);
  const spots = across(view.center[0], width, [2, 0]).flatMap((x) => ys.map((y) => [x, y]));
  // A thin ring can lie between them all.
  if (middle) spots.push(onScreen(view, middle));
  const all = spots.flatMap(way).sort((a, b) => a - b);
  const usual = all[all.length >> 1];
  const ways = all.filter((far) => far <= 10 * usual);
  return ways[Math.floor(0.88 * ways.length)] ?? 0;
}

// How many pixels a unit of length has in the middle of the chart, by a thousandth of its radius there.
export function scaleOf(G, { toModel, middle: [x, y] = [0, 0] }, radius) {
  return (1e-3 * radius) / G.dist(toModel([x, y]), toModel([x + 1e-3, y]));
}
