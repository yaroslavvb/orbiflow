// charts.js — the chart of the tutorial, drawn from the measured numbers (../lab/numbers.json). SVG at the width it has on
// the page, so that the text keeps its size on a phone. Each line has its colour (figures.css) and its name beside it. A chart is
// a picture with one sentence for those who cannot see it, and a table with all its numbers.
import numbers from '../lab/numbers.json' with { type: 'json' };

const NS = 'http://www.w3.org/2000/svg';
function dress(e, attrs, kids) {
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  e.append(...kids);
  return e;
}
const svg = (tag, attrs = {}, ...kids) => dress(document.createElementNS(NS, tag), attrs, kids);
const make = (tag, name, ...kids) => dress(document.createElement(tag), name ? { class: name } : {}, kids);
const text = (x, y, words, name = '', at = 'start') => svg('text', { x, y, class: name, 'text-anchor': at }, words);
const line = (x1, y1, x2, y2, name, more = {}) => svg('line', { x1, y1, x2, y2, class: name, ...more });
const path = (points, more) => svg('path', { d: `M${points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' L')}`, class: 'data', ...more });
const colour = (id) => `var(--${id})`, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const high = (n) => [...String(n)].map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]).join('');
/** A number to two digits; a very small one as a power of ten. */
function say(v) {
  if (v === 0 || v >= 0.001) return String(+v.toPrecision(2));
  const [a, b] = v.toExponential(0).split('e-');
  return `${a} × 10⁻${high(b)}`;
}

/** A chart that draws itself again when its width changes. `draw(picture, width)` gives its height, and `under(x, y)`: what
 *  the hand is on, as { x, y, title, says: [[colour, value, name]], line: how high the hair line through x is }. */
function chart(label, rows, draw) {
  const picture = svg('svg', { role: 'img', 'aria-label': label }), tip = make('div', 'tip'), hair = line(0, 0, 0, 0, 'hair');
  const table = make('table', 'aside', ...rows.map((row, i) => make('tr', '', ...row.map((v) => make(i ? 'td' : 'th', '', String(v))))));
  const rule = make('div'), box = make('div', 'chart', rule, picture, tip, table); // the rule has the chart's width and no height
  let read = null, wide = 0;
  const off = () => { tip.classList.remove('on'); hair.style.display = 'none'; };
  const one = ([stroke, value, name]) => {
    const key = make('i');
    key.style.background = stroke;
    return make('span', '', ...(stroke ? [key] : []), make('strong', '', value), ` ${name}`);
  };
  const show = (e) => {
    const b = picture.getBoundingClientRect(), found = read(e.clientX - b.left, e.clientY - b.top);
    if (!found) return off();
    const { x, y, title, says, line: [from, to] = [0, 0] } = found;
    tip.replaceChildren(make('b', '', title), ...says.map(one));
    tip.classList.add('on'); hair.style.display = '';
    for (const [k, v] of [['x1', x], ['x2', x], ['y1', from], ['y2', to]]) hair.setAttribute(k, v);
    const room = x + 12 + tip.offsetWidth <= wide;
    tip.style.left = `${room ? x + 12 : Math.max(0, x - 12 - tip.offsetWidth)}px`; tip.style.top = `${y}px`;
  };
  for (const kind of ['pointermove', 'pointerdown']) picture.addEventListener(kind, show);
  // a finger that lifts leaves the note standing until it presses elsewhere, or scrolls
  picture.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') off(); });
  picture.addEventListener('pointercancel', off);
  addEventListener('pointerdown', (e) => { if (!picture.contains(e.target)) off(); });
  new ResizeObserver(([{ contentRect: { width } }]) => {
    if (!width || Math.abs(width - wide) < 1) return;
    wide = width; picture.replaceChildren();
    const { height, under } = draw(picture, width);
    read = under; off(); picture.append(hair);
    picture.setAttribute('viewBox', `0 0 ${width} ${height}`); picture.style.height = `${height}px`;
  }).observe(rule);
  return box;
}

// ---- settle: how much the film still changes, sweep by sweep. The engine stops at the dashed line. One line shows what
// plain repetition does, without mixing, to jets for which it never settles
const LINES = [['star', 'Star', 'one'], ['pair', 'Pair', 'two'], ['mill', 'Mill', 'three']], ENOUGH = 0.001, UNMIXED = 'mill';
export function settleChart() {
  const all = numbers.settle;
  const until = (a) => a.slice(0, a.findIndex((v) => v < ENOUGH) + 1 || a.length);
  const lines = LINES.map(([id, name, stroke]) => ({ name, stroke: colour(stroke), a: until(all[id].mixed) })), most = Math.max(...lines.map(({ a }) => a.length));
  lines.push({ name: `${LINES.find(([id]) => id === UNMIXED)[1]}, unmixed`, stroke: 'var(--muted)', a: all[UNMIXED].plain.slice(0, most), quiet: true });
  const rows = [['Sweep', ...lines.map(({ name }) => name)], ...Array.from({ length: most }, (_, i) => [i + 1, ...lines.map(({ a }) => (i in a ? say(a[i]) : ''))])];
  return chart(`Sweeps until the film changes by less than ${ENOUGH}: ${lines.map(({ name, a, quiet }) => `${name} ${quiet ? `not in ${a.length}` : a.length}`).join(', ')}`, rows, (picture, w) => {
    const L = 36, R = w - 58, top = 24, B = top + clamp(w * 0.34, 170, 250), low = 4; // from 1 down to 10⁻⁴
    const x = (n) => L + ((R - L) * (n - 1)) / (most - 1), y = (v) => top + ((B - top) * clamp(-Math.log10(v), 0, low)) / low;
    for (let d = 0; d <= low; d++) picture.append(line(L, y(10 ** -d), R, y(10 ** -d), d === low ? 'axis' : 'grid'), text(L - 7, y(10 ** -d) + 4, d ? `10⁻${high(d)}` : '1', 'quiet', 'end'));
    picture.append(line(L, y(ENOUGH), R, y(ENOUGH), 'limit'), text(L + 6, y(ENOUGH) + 16, 'settled', 'quiet'));
    for (let n = 1; n <= most; n += n === 1 ? 9 : 10) picture.append(text(x(n), B + 18, n, 'quiet', 'middle'));
    picture.append(text(L, B + 35, 'sweeps', 'quiet'));
    for (const { name, stroke, a, quiet } of lines) {
      const n = a.length;
      picture.append(path(a.map((v, i) => [x(i + 1), y(v)]), { stroke }));
      if (quiet) picture.append(text(R, y(1) - 6, name, 'quiet', 'end')); // over the picture: the line stays near its top
      else picture.append(svg('circle', { cx: x(n), cy: y(a[n - 1]), r: 4.5, fill: stroke, class: 'ring' }), n < most ? text(x(n) + 5, y(a[n - 1]) + 19, name, 'name', 'end') : text(x(n) + 9, y(a[n - 1]) + 4, name, 'name'));
    }
    const under = (px) => {
      const n = clamp(Math.round(1 + ((px - L) / (R - L)) * (most - 1)), 1, most);
      return { x: x(n), y: top, line: [top, B], title: `Sweep ${n}`, says: lines.filter(({ a }) => n <= a.length).map(({ name, stroke, a }) => [stroke, say(a[n - 1]), name]) };
    };
    return { height: B + 40, under };
  });
}
