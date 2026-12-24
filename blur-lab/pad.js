// A map of the two numbers that matter: the speed goes across, the blur goes up. Press on it to set both.
import { tooFast } from './eye.js';
import { wheel } from './motion.js';
import { rateOf, settle } from './predict.js';
import { preset, speeds } from './settings.js';

const [W, H] = [292, 186];
const [left, right, top, bottom] = [20, 8, 27, 22];
const legend = 12; // the line of the names above the map
const across = (v) => left + ((W - left - right) * Math.log(v / speeds[0])) / Math.log(speeds[1] / speeds[0]);
const speedAt = (x) => speeds[0] * (speeds[1] / speeds[0]) ** ((x - left) / (W - left - right));
const up = (blur) => top + (H - top - bottom) * (1 - blur / 2);
const within = (x, low, high) => Math.max(low, Math.min(x, high));

function svg(name, attributes, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}
const path = (points, kind) =>
  svg('path', { class: kind, d: points.map(([v, b], i) => (i ? 'L' : 'M') + across(v).toFixed(1) + ',' + up(b).toFixed(1)).join('') });
// The part of a curve that is on the map.
function clipped(points) {
  const at = (v) => {
    const i = points.findIndex(([x]) => x >= v);
    if (i <= 0) return points.at(i)[1];
    const [[x, a], [y, b]] = points.slice(i - 1, i + 1);
    return a + ((b - a) * Math.log(v / x)) / Math.log(y / x);
  };
  return [[speeds[0], at(speeds[0])], ...points.filter(([v]) => v > speeds[0] && v < speeds[1]), [speeds[1], at(speeds[1])]];
}

/** `set` takes a speed and a blur, `hover` the same or nothing. */
export function pad({ set, hover }) {
  const node = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'pad', role: 'img', 'aria-label': 'Speed across, blur up. The sliders set the same.' });
  const at = (e) => {
    const box = node.getBoundingClientRect();
    const [x, y] = [((e.clientX - box.left) * W) / box.width, ((e.clientY - box.top) * H) / box.height];
    const blur = 2 * (1 - (y - top) / (H - top - bottom));
    return [+within(speedAt(x), ...speeds).toPrecision(2), Math.round(20 * within(blur, 0, 2)) / 20];
  };
  node.addEventListener('pointerdown', (e) => {
    node.setPointerCapture(e.pointerId);
    set(...at(e));
  });
  node.addEventListener('pointermove', (e) => (node.hasPointerCapture(e.pointerId) ? set : hover)(...at(e)));
  node.addEventListener('pointerleave', () => hover());

  /** `curves` has the points [step, blur] that are enough for each side by the model. */
  function draw(state, hz, look, curves) {
    const marks = [];
    const text = (x, y, words, kind = '') => svg('text', { x, y, class: kind }, words);
    // Where no eye can follow any more.
    const turn = (state.angle * Math.PI) / 180;
    const [w, h] = [look.size[0] / Math.abs(Math.cos(turn)), look.size[1] / Math.abs(Math.sin(turn))];
    const limit = tooFast(state.kind, state.kind === 'spin' ? 2 * Math.PI * wheel * look.rim : Math.min(w, h));
    if (limit < speeds[1]) {
      const x = across(Math.max(limit, speeds[0]));
      marks.push(svg('rect', { class: 'blind', x, y: top, width: W - right - x, height: H - top - bottom }));
      marks.push(svg('text', { x: W - right - 3, y: H - bottom - 5, class: 'end' }, 'too fast to track'));
    }
    for (const blur of [0, 1, 2]) {
      marks.push(svg('line', { class: 'grid', x1: left, x2: W - right, y1: up(blur), y2: up(blur) }), text(left - 6, up(blur) + 4, blur, 'end'));
    }
    for (const v of [480, 960, 1920, 3840, 7680]) marks.push(text(across(v), H - 7, v.toLocaleString('en'), 'middle'));
    marks.push(text(left, H - 7, 'px/s'), text(left, legend, 'frames of blur'));
    const sample = (x, kind) => svg('path', { class: kind, d: `M${x},${legend - 4}h16` });
    marks.push(sample(128, 'today'), text(148, legend, 'Orbiflow'), sample(206, 'least ' + state.side), text(226, legend, 'just enough'));

    const rule = Array.from({ length: 41 }, (_, i) => {
      const speed = speeds[0] * (speeds[1] / speeds[0]) ** (i / 40);
      return [speed, settle({ ...state, speed, a: preset('today') }, 'a', hz, look).blur];
    });
    marks.push(path(rule, 'today'));
    const others = state.side === 'a' ? ['b', 'a'] : ['a', 'b']; // the one that the panel changes lies on top
    for (const side of others) {
      const rate = rateOf(state[side], hz);
      if (curves[side].length) marks.push(path(clipped(curves[side].map(([step, blur]) => [step * rate, blur])), 'least ' + side));
    }
    const rate = rateOf(state[state.side], hz);
    for (const [step, blur] of state.mine) marks.push(svg('circle', { class: 'tap', cx: across(within(step * rate, ...speeds)), cy: up(blur), r: 4 }));
    for (const side of others) {
      const { blur } = settle(state, side, hz, look, state.mine.length ? state.mine : curves[side]);
      const [x, y] = [across(within(state.speed, ...speeds)) + (side === 'a' ? -3 : 3), up(blur)];
      marks.push(svg('g', { class: 'side ' + side }, svg('circle', { cx: x, cy: y, r: 9 }), svg('text', { x, y: y + 4, class: 'middle' }, side.toUpperCase())));
    }
    node.replaceChildren(...marks);
  }
  return { node, draw };
}
