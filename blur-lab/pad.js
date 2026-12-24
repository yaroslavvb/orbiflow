// A map of the two numbers that matter: the speed goes across, the blur goes up. Press on it to set both.
import { limitOf, settle } from './predict.js';
import { method, speedOf, speeds, speedScale, within } from './settings.js';

const [W, H] = [296, 176];
const [left, right, top, bottom] = [20, 8, 22, 32]; // with room for a mark at no blur
const across = (speed) => left + (W - left - right) * within(speedScale.to(speed), [0, 1]);
const up = (blur) => top + (H - top - bottom) * (1 - blur / 2);

function svg(name, attributes, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}
const text = (x, y, words, kind = '') => svg('text', { x, y, class: kind }, words);
const path = (points, kind) =>
  svg('path', { class: kind, d: points.map(([v, b, anew], i) => (i && !anew ? 'L' : 'M') + across(v).toFixed(1) + ',' + up(b).toFixed(1)).join('') });

/**
 * `now` gives what is to be drawn: the state, the look, and for each side its blur, its rate and the curve of how much
 * would be enough. `set` takes a speed and a blur, `hover` the same or nothing, and `hold` gives a way back.
 */
export function pad({ now, set, hover, hold }) {
  const node = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'pad', role: 'img', 'aria-label': 'Speed across, blur up. The sliders set the same.' });
  const inside = (e) => {
    const box = node.getBoundingClientRect();
    return [((e.clientX - box.left) * W) / box.width, ((e.clientY - box.top) * H) / box.height];
  };
  const at = (e) => {
    const [x, y] = inside(e);
    const blur = 2 * (1 - (y - top) / (H - top - bottom));
    return [speedOf(speedScale.from(within((x - left) / (W - left - right), [0, 1]))), Math.round(20 * within(blur, [0, 2])) / 20];
  };
  // A finger may only want to scroll the panel. What it moves goes back then, unless it began on the mark.
  let back;
  let mark = [0, 0];
  node.addEventListener('touchstart', (e) => {
    const [x, y] = inside(e.changedTouches[0]);
    if (Math.hypot(x - mark[0], y - mark[1]) < 24) e.preventDefault();
  }, { passive: false }); // prettier-ignore
  node.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    node.setPointerCapture(e.pointerId);
    back = hold();
    if (e.pointerType !== 'touch') set(...at(e));
  });
  node.addEventListener('pointermove', (e) => (node.hasPointerCapture(e.pointerId) ? set : hover)(...at(e)));
  node.addEventListener('pointerup', (e) => back && set(...at(e)));
  node.addEventListener('pointercancel', () => back?.());
  for (const type of ['pointerup', 'pointercancel']) node.addEventListener(type, () => (back = null));
  node.addEventListener('pointerleave', () => hover());

  /** Orbiflow's rule goes by the window, and seldom changes. */
  let known = '';
  let rule;
  function today(state, look) {
    const key = [state.kind === 'spin', state.angle, look.k, look.unit, look.rim, look.size].join();
    if (key !== known) {
      const shutter = method('today');
      rule = Array.from({ length: 41 }, (_, i) => speedScale.from(i / 40)).map((speed) => [speed, settle({ ...state, speed }, shutter, look).blur]);
      known = key;
    }
    return path(rule, 'today');
  }
  /** Where a curve is on the map, as far as there is an answer. */
  function enough({ curve, rate }) {
    // (Where the line of a pair of eyes rises there can be one again after a gap.)
    const points = curve.flatMap(([step, blur, does], i) => (does ? [[step * rate, blur, i > 0 && !curve[i - 1][2]]] : []));
    const inside = points.filter(([speed]) => speed >= speeds[0] && speed <= speeds[1]);
    if (!inside.length) return [];
    // Slower than its first point a curve stays as it is there.
    const before = points.findLast(([speed]) => speed < speeds[0]) ?? inside[0];
    const after = points.find(([speed]) => speed > speeds[1]);
    return [between(before, inside[0], speeds[0]), ...inside, ...(after ? [between(inside.at(-1), after, speeds[1])] : [])];
  }
  const between = ([x, a], [y, b], speed) => [speed, x === y ? a : a + ((b - a) * Math.log(speed / x)) / Math.log(y / x)];

  function draw() {
    const { state, look, sides } = now();
    const marks = [];
    // Where no eye keeps up any more.
    const limit = limitOf(state, look);
    if (limit < speeds[1]) {
      const x = across(limit);
      marks.push(svg('rect', { class: 'blind', x, y: top - 6, width: W - right - x, height: up(0) + 6 - top + 6 }));
      marks.push(text(W - right - 4, up(0) - 6, 'hard to track', 'end'));
    }
    for (const blur of [0, 1, 2]) marks.push(svg('line', { class: 'grid', x1: left, x2: W - right, y1: up(blur), y2: up(blur) }), text(left - 6, up(blur) + 4, blur, 'end'));
    for (const v of [480, 960, 1920, 3840, 7680]) marks.push(text(across(v), H - 6, v.toLocaleString('en'), 'middle'));
    marks.push(text(left - 6, H - 6, 'px/s'), text(2, 11, 'frames of blur'));
    const sample = (x, kind) => svg('path', { class: kind, d: `M${x},7h16` });
    marks.push(sample(120, 'today'), text(140, 11, 'Orbiflow'), today(state, look));
    // The side that the panel changes lies on top.
    const order = state.side === 'a' ? ['b', 'a'] : ['a', 'b'];
    let upper;
    for (const side of order) {
      const line = sides[side].curve ? enough(sides[side]) : [];
      if (line.length > 1) marks.push(path(line, (upper = 'least ' + side)));
    }
    if (upper) marks.push(sample(204, upper), text(224, 11, 'just enough'));
    const x = across(state.speed);
    const near = Math.abs(sides.a.blur - sides.b.blur) < 0.25 ? 9 : 0; // equal ones stand side by side
    for (const side of order) {
      const place = [x + (side === 'a' ? -near : near), up(sides[side].blur)];
      if (side === state.side) mark = place;
      marks.push(
        svg('g', { class: 'side ' + side }, svg('circle', { cx: place[0], cy: place[1], r: 9 }), text(place[0], place[1] + 4, side.toUpperCase(), 'middle')),
      );
    }
    node.replaceChildren(...marks);
  }
  return { node, draw };
}
