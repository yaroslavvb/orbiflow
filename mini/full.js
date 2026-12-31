// The full app beside this one, for the links between the two and for the size at which a view opens. Where a map
// repeats it tells the slide of that with the turn of the ball, in the numbers of v.
import { fold } from './fold.js';
import { TAU, clamp, times } from './math.js';
import { copyOf } from './time-color.js';

// So many cells of a surface lie around its highest center, one for each turn and twice as many with a mirror or a glide.
function cellsAround({ features, walls }) {
  const turns = Math.max(1, ...features.map((f) => f.order ?? 1));
  return walls.some((w) => w.what.flip) ? 2 * turns : turns;
}
// It has so many `units` of a plane in a view radius for 2222, and more where the lattice is larger, so that a cell of
// it looks as large on every surface.
export const wideIn = (scene, units = 2.35) => units * Math.sqrt(Math.max(1, cellsAround(scene) / 2));

// How much of a wide window its card takes from a round picture. In a narrow one we leave as much as our toolbar has.
export const cardIn = (width, height) =>
  width < 900 ? 360 : clamp(Math.min(0.27 * width, 0.5 * width - 0.32 * height), 300, 360);

// How large its links have a chart, beside ours at the same zoom, in a window of so many pixels. A view opens so. Only
// three maps of a ball took our size there since, and their zoom is still told by the one of before.
export function largerIn([width, height], { scene, chart }) {
  const least = Math.min(width, height);
  const cells = cellsAround(scene);
  // It lays a rosette by 3.2 of its units to the nearer side, but one with many cells, and the plane around a mere dot,
  // by 2.88 to a corner of its picture. That is a square in an upright window. 1.65 of them are one of ours.
  const corner = Math.hypot(width, height > 1.25 * width ? width : height);
  const across = cells > 1 && cells < 13 ? 6.4 : (5.76 * least) / corner;
  const sizes = {
    plane: scene.figure ? 1.65 / 0.47 / across : 1 / wideIn(scene),
    stereo: 0.65,
    peirce: 0.39 / 0.47,
    mercator: Math.min((4.7 * width) / TAU, height) / least, // all of its length in a high window
    band: 0.5 / 0.47, // it fills the window
  };
  return sizes[chart.id] ?? 1;
}

// The pose of a link, or as much of it as that tells, our own or in the words of the full app. A piece of a hyperbolic
// surface can lie some walls away, and what is told from it goes home over them with its inks and its clock.
export function poseIn(room, state, { pose, v, copy, zoom, pan, ball } = {}) {
  if (pose) return { ...pose, ball };
  const { scene, chart, tc } = state;
  const matrix = v && scene.savedView(v.numbers, v.turned);
  const [, shift = 0, time = 0, reverse] = copy ?? [];
  const told = matrix && { matrix, copy: copyOf(tc, { shift, time, reverse }, scene.G.hand(matrix)) };
  const place = told && scene.kind === 'H' ? fold(scene, tc, told) : told;
  const near = zoom ? zoom * largerIn(room, state) : chart.start;
  const [x, y] = v?.numbers.slice(4) ?? [];
  const slide = chart.sheet && isFinite(x + y) && times(near / chart.sheet, [x, -y]);
  return { ...place, zoom: near, pan: slide || pan, ball };
}
// The pose of our view as the full app has it.
export function inFull(room, state, pose) {
  const { sheet } = state.chart;
  const zoom = pose.zoom / largerIn(room, state);
  if (!sheet) return { ...pose, zoom };
  const [x, y] = times(sheet / pose.zoom, pose.pan);
  return { ...pose, zoom, pan: [0, 0], slide: [x, -y] };
}
