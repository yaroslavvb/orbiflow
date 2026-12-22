// charts.js — the three charts of the tutorial, drawn from the measured numbers (../lab/numbers.json). SVG at the width it
// has on the page, so that the text keeps its size on a phone. Each fluid has its colour (figures.css) and is named beside
// its mark. A chart is a picture with one sentence for those who cannot see it, and a table with all its numbers.
import numbers from '../lab/numbers.json' with { type: 'json' };
import { LIP } from '../engine/vortex.js';

const NS = 'http://www.w3.org/2000/svg', NAME = { honey: 'Honey', water: 'Water', ideal: 'Ideal', gas: 'Gas' };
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

// ---- home: who comes back when every motion is turned round
/** Those who come home lie on each other at nothing: one line, in turns of their colours, their names one below the other. */
export function homeChart() {
  const { seconds, ...all } = numbers.home, ids = ['water', 'ideal', 'honey', 'gas'];
  const last = seconds.length - 1, first = seconds[0], end = seconds[last];
  const off = Object.fromEntries(ids.map((id) => [id, all[id].map((v) => v / (2 * LIP))])); // in jet widths
  const home = ids.filter((id) => Math.max(...off[id]) < 0.05), dash = 8;
  const turns = (i) => ({ 'stroke-dasharray': `${dash} ${dash * (home.length - 1)}`, 'stroke-dashoffset': -dash * i, 'stroke-linecap': 'butt' });
  const back = ids.map((id) => `${NAME[id]} ${say(off[id][last])}`).join(', ');
  const label = `Distance of the ink from where it was on the way out. At the end: ${back} jet widths`;
  const rows = [['Seconds', ...ids.map((id) => NAME[id])], ...seconds.map((s, i) => [s, ...ids.map((id) => say(off[id][i]))])];
  let now = 0, medium = 'water', place = () => {};

  const el = chart(label, rows, (picture, w) => {
    const L = 20, R = w - 62, top = 46, B = top + clamp(w * 0.5, 170, 240), most = Math.max(1, ...ids.flatMap((id) => off[id])) * 1.03;
    const x = (s) => L + ((R - L) * (s - first)) / (end - first), y = (v) => B - ((B - top) * v) / most;
    const dot = svg('circle', { r: 5, class: 'ring' });
    picture.append(text(0, 12, 'Distance from where it was on the way out', 'name'), text(0, 29, 'in jet widths', 'quiet'));
    for (let v = 0; v <= most; v++) picture.append(line(L, y(v), R, y(v), v ? 'grid' : 'axis'), text(L - 8, y(v) + 4, v, 'quiet', 'end'));
    for (let s = first; s <= end; s++) picture.append(text(x(s), B + 19, `${s} s`, 'quiet', s === end ? 'end' : s === first ? 'start' : 'middle'));
    for (const id of ids) {
      const i = home.indexOf(id), alone = i < 0 || home.length < 2, at = y(off[id][last]) - (alone ? 0 : 16 * (home.length - 1 - i));
      picture.append(path(off[id].map((v, k) => [x(seconds[k]), y(v)]), { stroke: colour(id), ...(alone ? {} : turns(i)) }));
      picture.append(svg('circle', { cx: R + 10, cy: at, r: 4, fill: colour(id) }), text(R + 19, at + 4, NAME[id]));
    }
    picture.append(dot);
    place = () => {
      const at = clamp(((now - first) / (end - first)) * last, 0, last), i = Math.min(last - 1, Math.floor(at)), a = off[medium];
      dot.style.display = now > first ? '' : 'none'; dot.style.fill = colour(medium);
      dot.setAttribute('cx', x(now)); dot.setAttribute('cy', y(a[i] + (at - i) * (a[i + 1] - a[i])));
    };
    place();
    const under = (px) => {
      const i = clamp(Math.round(((px - L) / (R - L)) * last), 0, last);
      return { x: x(seconds[i]), y: top, line: [top, B], title: `${seconds[i]} s`, says: ids.map((id) => [colour(id), say(off[id][i]), NAME[id]]) };
    };
    return { height: B + 26, under };
  });
  return { el, show(t, id) { now = t; medium = id; place(); } };
}

// ---- settle: how much the film still changes, sweep by sweep. The engine stops at the dashed line
const PANELS = [['water', 'water', 'Star'], ['ideal', 'ideal', 'Star'], ['mirror', 'ideal', 'Mirror moment']];
const WAYS = [['plain', 'plain repetition'], ['mixed', 'with mixing']], ENOUGH = 0.001, GREY = 'var(--muted)';
export function settleChart() {
  const all = numbers.settle, panels = PANELS.filter(([key]) => all[key]), done = (a) => a.findIndex((v) => v < ENOUGH) + 1;
  const each = (tell) => panels.map(([key, fluid, name]) => WAYS.map(([way, how]) => tell(all[key][way], how, `${NAME[fluid]}, ${name}`)));
  const most = Math.max(...each((a) => a.length).flat());
  const words = each((a, how, name) => [name, `${how} ${done(a) || `more than ${most}`}`]).map(([[name, plain], [, mixed]]) => `${name}: ${plain}, ${mixed}`);
  const rows = [['Sweep', ...each((_, how, name) => `${name}, ${how}`).flat()]];
  for (let i = 0; i < most; i++) rows.push([i + 1, ...each((a) => (i in a ? say(a[i]) : '')).flat()]);

  return chart(`Sweeps until the film changes by less than ${ENOUGH}. ${words.join('. ')}`, rows, (picture, w) => {
    const L = 36, gap = w < 600 ? 14 : 32, wide = (w - L - gap * (panels.length - 1)) / panels.length;
    const top = 70, B = top + clamp(wide * 0.8, 170, 230), low = 12; // from 1 down to 10⁻¹²
    const left = (p) => L + p * (wide + gap), x = (p, n) => left(p) + ((wide - 8) * n) / most;
    const y = (v) => top + ((B - top) * clamp(-Math.log10(v), 0, low)) / low;
    let at = L;
    for (const [strokes, how] of [[['water', 'ideal'].map(colour), 'With mixing'], [[GREY], 'Plain repetition']]) {
      strokes.forEach((stroke, i) => picture.append(line(at + 14 * i, 8, at + 14 * i + 11, 8, 'data', { stroke })));
      picture.append(text(at + 14 * strokes.length + 4, 12, how)); at += 14 * strokes.length + 108;
    }
    panels.forEach(([key, fluid, name], p) => {
      picture.append(text(left(p), 40, NAME[fluid], 'name'), text(left(p), 57, name, 'quiet'));
      for (let d = 0; d <= low; d += 3) {
        const v = y(10 ** -d);
        picture.append(line(left(p), v, left(p) + wide, v, d === low ? 'axis' : 'grid'));
        if (!p) picture.append(text(L - 7, v + 4, d ? `10⁻${high(d)}` : '1', 'quiet', 'end'));
      }
      picture.append(line(left(p), y(ENOUGH), left(p) + wide, y(ENOUGH), 'limit'));
      for (const n of [1, 12, 24]) picture.append(text(x(p, n), B + 18, n, 'quiet', 'middle'));
      const passed = WAYS.map(([way]) => done(all[key][way]));
      WAYS.forEach(([way], k) => {
        const a = all[key][way], n = passed[k], stroke = way === 'mixed' ? colour(fluid) : GREY;
        picture.append(path(a.map((v, i) => [x(p, i + 1), y(v)]), { stroke }));
        if (!n) return;
        const [cx, cy] = [x(p, n), y(a[n - 1])];
        picture.append(svg('circle', { cx, cy, r: 4.5, fill: stroke, class: 'ring' }));
        // how many sweeps it took; once, where both took as many
        if (k) picture.append(text(cx + 9, cy - 7, n, 'name'));
        else if (passed[1] !== n) picture.append(text(cx - 9, cy + 12, n, 'name', 'end'));
      });
    });
    picture.append(text(left(0) + wide, y(ENOUGH) - 7, 'settled', 'quiet', 'end'), text(L, B + 35, 'sweeps', 'quiet'));
    const under = (px) => {
      const p = clamp(Math.floor((px - L + gap / 2) / (wide + gap)), 0, panels.length - 1), [key, fluid] = panels[p];
      const n = clamp(Math.round(((px - left(p)) / (wide - 8)) * most), 1, most);
      const both = [['mixed', colour(fluid), 'with mixing'], ['plain', GREY, 'plain']].filter(([way]) => n <= all[key][way].length);
      const says = both.map(([way, stroke, how]) => [stroke, say(all[key][way][n - 1]), how]);
      return { x: x(p, n), y: top, line: [top, B], title: `Sweep ${n}`, says };
    };
    return { height: B + 40, under };
  });
}

// ---- bits: what 6 s cost. Behind the ideal fluid's bar a pale one reaches as far as the worst of the arrangements
export function bitsChart() {
  const all = [...numbers.bits].sort((a, b) => b.bits - a.bits), most = Math.max(...all.map(({ bits, to = 0 }) => Math.max(bits, to)));
  const range = ({ from, to }) => (to === undefined ? '' : `${from} to ${to}`), thick = 18;
  const rows = [['Cause', 'Bits', 'Between', 'How'], ...all.map((b) => [b.cause, b.bits, range(b), b.of])];

  return chart(`Extra bits for 6 s: ${all.map(({ cause, bits }) => `${cause}, ${bits}`).join('; ')}`, rows, (picture, w) => {
    const beside = w > 640, L = beside ? 330 : 0, R = w - 46, tall = beside ? 46 : 64, x = (v) => L + ((R - L) * v) / most;
    const bar = (v, y, more) => { // square where it begins, round where it ends
      const r = Math.min(4, x(v) - L);
      const d = `M${L},${y} H${x(v) - r} q${r},0 ${r},${r} v${thick - 2 * r} q0,${r} ${-r},${r} H${L} Z`;
      return svg('path', { d, ...more });
    };
    all.forEach(({ cause, of, bits, to }, i) => {
      const [fluid, what = ''] = cause.split(': '), fill = colour(fluid.toLowerCase()), top = i * tall, y = top + (beside ? 8 : 38);
      picture.append(svg('text', { x: 0, y: top + (beside ? 14 : 12), class: 'name' }, fluid, svg('tspan', { class: 'plain', dx: 7 }, what)));
      picture.append(text(0, top + (beside ? 31 : 29), of, 'quiet'));
      if (to) picture.append(bar(to, y, { fill, opacity: 0.22 }));
      if (bits) picture.append(bar(bits, y, { fill }));
      picture.append(text(x(bits) + 8, y + 13.5, bits, 'name'));
    });
    if (beside) picture.append(line(L, 0, L, all.length * tall - 8, 'axis'));
    const under = (px, py) => {
      const i = Math.floor(py / tall), b = all[i];
      if (!b) return null;
      const says = [['', b.bits, 'bits'], ...(b.to ? [['', range(b), `over ${numbers.nudge.about.of} arrangements`]] : [])];
      const end = x(Math.max(b.bits, b.to ?? 0));
      return { x: clamp(px, L, end), y: i * tall + (beside ? 32 : 62), title: b.cause.split(': ')[0], says };
    };
    return { height: all.length * tall, under };
  });
}
