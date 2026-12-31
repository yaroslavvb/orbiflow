// tours.mjs — walks with an aim: each goes through one part of the page on purpose (every chart, every print, a cut from its
// first press to its card, the paths, the ways home, the two folding views, the catalogue, the field and its pad, Time and
// Color, Draw …), on a surface of each kind that has that part. walks.mjs has the walks without one. A tour is
// { id, device, address, theme, steps }, with `still` and `person` as there; `safari`, the laptop's other browser; `live`, at the
// page's live address; `answered`, where what it fetches is taken (network.mjs); and `stumbles`, where a frame is late now and
// then (play.mjs). hand.mjs has what each step does.

import { EQUATION_IDS } from '../../../src/fields.js';

const rest = (n = 3) => Array.from({ length: n }, () => ({ act: 'rest' }));
const mark = (words) => ({ act: 'mark', words });
/** A line of the page's language, `o` the page's own object (window.orbiflow). */
const run = (js, n = 3) => [{ act: 'run', js }, ...rest(n)];
const click = (on, n = 0, after = 3) => [{ act: 'click', on, n }, ...rest(after)];
const key = (name, after = 3) => [{ act: 'key', key: name }, ...rest(after)];
const write = (text, end = '', after = 3) => [{ act: 'write', on: '#custom-in', text, end }, ...rest(after)];
const range = (on, places, n = 0) => [
  ...places.map((f) => ({ act: 'range', on, n, f })), { act: 'range', on, n, f: places.at(-1), last: true }, ...rest(3),
];
const hold = (on, frames = 40, type = 'touch', n = 0) => [
  { act: 'pointerdown', on, n, type }, ...rest(frames), { act: 'pointerup', type }, ...rest(3),
];
const over = (on, n) => [{ act: 'over', on, n, type: 'mouse' }, ...rest(4)];
const away = () => [{ act: 'over', on: '' }, ...rest(3)];
const drag = (dx = 0.1, dy = 0.04, n = 6, type = 'mouse') => [
  { act: 'down', x: 0.45, y: 0.5, type },
  ...Array.from({ length: n }, (_, i) => ({ act: 'move', x: 0.45 + (dx * (i + 1)) / n, y: 0.5 + (dy * (i + 1)) / n, type })),
  { act: 'up', x: 0.45 + dx, y: 0.5 + dy, type }, ...rest(6),
];
const zoom = (way, n = 5) => [
  ...Array.from({ length: n }, () => ({ act: 'wheel', x: 0.55, y: 0.45, dx: 0, dy: -100 * way, pinch: true })), ...rest(6),
];
/** A mouse's wheel, a notch at a time: in and out, and round while Shift is held (which a Mac's browser takes for a wheel sideways). */
const notches = () => {
  const three = (dx, dy, shift = false) => [
    ...Array.from({ length: 3 }, () => [{ act: 'wheel', x: 0.55, y: 0.45, dx, dy, shift, notch: true }, ...rest(4)]).flat(), ...rest(20),
  ];
  return [
    mark('notches'), ...three(0, -100), ...three(0, 100), { act: 'holdkey', key: 'Shift' }, ...three(100, 0, true), ...three(-100, 0, true),
    ...three(0, 100, true), { act: 'letkey', key: 'Shift' }, ...rest(4),
  ];
};
/** A phone's screen that beats twice as often under a finger and a while after, and then as before. */
const bursts = () => [
  mark('bursts'), ...[0.12, -0.12].flatMap((dx) => [
    { act: 'beats', n: 2 }, ...drag(dx, 0.04, 14, 'touch'), ...rest(20), { act: 'beats', n: 1 }, ...rest(40),
  ]),
];
/** Two fingers on a Mac's trackpad, as Safari alone tells of them: parted and turned at once, then let go. */
const twist = () => {
  const at = (type, i) => ({ act: 'gesture', type, x: 0.52, y: 0.48, scale: 1 + 0.05 * i, rotation: 3 * i });
  const turning = Array.from({ length: 10 }, (_, i) => at('gesturechange', i + 1));
  return [mark('twist'), at('gesturestart', 0), ...turning, at('gestureend', 10), ...rest(40)];
};
/** A finger that comes down on an element and goes dx, dy from there in `n` frames. */
const sweep = (on, dx, dy, n = 6, after = 24) => [
  { act: 'pointerdown', on, type: 'touch' },
  ...Array.from({ length: n }, (_, i) => ({ act: 'pointerslip', type: 'touch', dx: (dx * (i + 1)) / n, dy: (dy * (i + 1)) / n })),
  { act: 'pointerup', type: 'touch', dx, dy }, ...rest(after),
];
const quoted = (v) => JSON.stringify(v);

// ---- the parts of the page, one after another

const charts = (names) => [
  mark('charts'),
  ...names.flatMap((name) => [...run(`o.setChart(${quoted(name)})`, 4), ...drag(0.06, 0.05, 4), ...zoom(0.35, 3)]),
  ...run('o.nextView()', 6), ...run('o.nextView()', 6), ...run('return o.views()'), ...key('v', 4),
  ...click('#views-key', 0, 5), ...click('#views-rows button', 1, 6), ...hold('#views-key'), ...click('#views-rows button', 4, 6),
];
const prints = (names) => [
  mark('prints'), ...names.flatMap((name) => [...run(`o.setPrint(${quoted(name)})`, 6), ...drag(0.05, -0.04, 3)]),
  ...run('o.setMarks(false)', 4), ...run('o.setMarks(true)', 4), ...key('g'), ...key('g'),
  ...click('#print-pick', 0, 5), ...click('#print-menu button', 3, 5), ...key('Escape'),
];
const FIRST_CUT = '(o.state().cuts[0] && (o.state().cuts[0].id ?? o.state().cuts[0]))';
/** `press`: the key that cuts, #cut, or #cut2 for the pair that can be cut two ways. */
const cuts = (press = '#cut') => [
  mark('cuts'), ...run('o.setDecompose(true)', 8), ...click('#feats .feat', 0), ...click('#feats .feat', 1),
  ...click(press, 0, 30), ...run('return o.state().cuts', 2), ...click('#feats .feat', 1), ...click('#feats .feat', 2),
  ...run('return o.cut()', 30), ...click('#cards .card-pick', 0, 5), ...range('#cards input', [0.3, 0.4, 0.55, 0.6], 0),
  ...range('#cards input', [0.3, 0.8, 0.55], 1), ...run(`o.show(${FIRST_CUT})`, 34), ...drag(0.2, 0.1, 6),
  ...click('#cards .show', 0, 34), ...run(`return o.join(${FIRST_CUT})`, 30), ...click('#cards button', 3, 20),
  ...click('#cards button', 4, 20), ...click('#startover', 0, 20), ...run('o.setDecompose(false)', 8),
];
/** The same with the Surface in front, which is drawn anew as a slider moves and as the scissors come and go. */
const cutsInFront = () => [
  mark('cuts in front'), ...run('o.setMain("surface")', 8), ...run('o.setDecompose(true)', 24), ...click('#feats .feat', 0),
  ...click('#feats .feat', 1), ...click('#cut', 0, 40), ...run('return o.state().cuts', 1), ...range('#cards input', [0.3, 0.5, 0.42]), ...rest(20),
  ...range('#cards input', [0.7, 0.45], 1), ...rest(20), ...drag(0.2, 0.1, 8), ...rest(12), ...run('o.setDecompose(false)', 24),
  ...run('o.setDecompose(true)', 24), ...run(`return o.join(${FIRST_CUT})`, 30), ...run('o.setDecompose(false)', 24),
];
const home = () => [
  mark('home'), ...run('o.centre.open()', 6), ...over('#centre-pop button', 1), ...over('#centre-pop button', 2),
  ...away(), ...click('#centre-pop button', 1, 10), ...drag(0.12, 0.05, 6), ...click('#reset2', 0, 10),
  ...run('o.centre.open()', 6), ...click('#centre-pop button', 1, 10), ...run('o.centre.open()', 6),
  ...click('#centre-pop button', 3, 10), ...run('o.centre.close()'), ...hold('#reset2', 45), ...key('Escape'),
  ...key('r', 8), ...hold('#reset2', 45, 'mouse'),
];
const paths = () => [
  mark('paths'), ...run('o.path.open()', 6), ...over('#path-pop .path-way', 1), ...over('#path-pop .path-way', 2),
  ...away(), ...click('#path-pop .path-way', 1, 24), ...range('#path-rate', [0.7, 0.8, 0.2]),
  ...run('return o.path.link()', 1), ...click('#path-pop .path-way', 2, 24), ...click('#path-help'),
  ...run('o.path.set({ rate: 2, dir: 30 })', 12), ...run('o.path.set({ rate: -1, dir: 90 })', 12),
  ...click('#path-close'), ...run('o.goOn(true)', 30), ...drag(0.08, 0.08, 4), ...rest(10), ...run('o.goOn(false)', 14),
  ...key(' ', 12), ...key(' ', 12), ...run('o.togglePrintPaused()', 6), ...run('o.togglePrintPaused()', 6),
  ...run('return o.goLine()', 1),
];
/** The two folding views, Zip it up and Unfold, and the surface's own keys. */
const folds = () => [
  mark('folds'), ...run('o.setMain("surface")', 6), ...run('return o.zip.open(0)', 10), ...run('o.zip.play()', 24),
  ...run('o.zip.pause()'), ...run('o.zip.go(1)', 16), ...range('#zip-range', [0.3, 0.5]), ...run('o.zip.to(1)', 6),
  ...click('#zip-next', 0, 10), ...run('o.zip.reset()', 6), ...run('return o.unfold.open()', 14),
  ...run('o.unfold.play(1)', 24), ...run('o.unfold.pause()'), ...range('#unf-range', [0.2, 0.6, 0.9]),
  ...click('#unf-next', 0, 14), ...drag(0.1, 0.06, 5), ...run('o.setPrint("weave")', 10),
  ...run('o.unfold.to(1)', 8), ...run('o.setChart("klein")', 6), ...run('o.unfold.close()', 14),
  ...click('#unf-open', 0, 14), ...click('#unf-kind', 0, 10), ...key('Escape', 8), ...click('#zip-kind', 0, 14),
  ...key('Escape', 10), ...click('#sv-key', 0, 6), ...click('#sv-board .sv-tile', 1, 10), ...click('#sv-key', 0, 6),
  ...click('#sv-board .sv-tile', 0, 10), ...run('o.setPrint("jets")', 10), ...click('#sv-key', 0, 6),
  ...click('#sv-board .sv-tile', 2, 10), ...run('o.setMain("pattern")', 6), ...run('o.setMain("surface")', 6),
  ...click('#reset3', 0, 6), ...run('o.setMain("pattern")', 6),
];
/**
 * A hand on what Unfold has laid open, which is the Pattern's from the flat tile on (page-open-hand.js): a stroke and its run, the other hands of that screen, a key, home by 0; a stroke among the copies
 * while the thumb goes on, and the thumb back into the fold; a hand that was down on the figure before the tile lay flat; a stroke and another chart on the way to the end, and there, and back.
 */
const laidOpen = (chart, type = 'mouse', others = []) => {
  const at = (act, i, more = {}) => ({ act, x: 0.45 + 0.02 * i, y: 0.5 - 0.01 * i, type, ...more }), moves = (from) => Array.from({ length: 4 }, (_, i) => at('move', from + i));
  const thumb = (f) => ({ act: 'range', on: '#unf-range', f }), to = (j) => run(`o.unfold.to(${j})`, 8), play = (way, n) => run(`o.unfold.play(${quoted(way)})`, n);
  const slides = Array.from({ length: 8 }, () => ({ act: 'wheel', x: 0.45, y: 0.5, dx: -24, dy: 9 }));
  const pair = [at('down', -4, { id: 7 }), at('down', 4, { id: 8 }), ...Array.from({ length: 8 }, (_, i) => at('two', i / 2, { apart: 0.08 + 0.01 * i })), at('up', -4, { id: 7 }), at('up', 8, { id: 8 })];
  return [
    mark('laid open'), ...to(0.5), ...drag(0.12, 0.05, 6, type), ...rest(30), ...(type === 'touch' ? pair : slides), ...rest(30), ...others, ...key('+', 12), ...key('0', 50),
    ...to(0.75), ...drag(-0.3, 0.08, 6, type), ...rest(4), at('down', 0), ...moves(1), thumb(0.86), ...moves(5), at('up', 9), ...rest(12), ...range('#unf-range', [0.7, 0.56, 0.3]), ...rest(70),
    at('down', 0), ...moves(1), thumb(0.44), ...moves(5), thumb(0.6), ...moves(1), ...rest(3), at('up', 5), ...rest(20),
    ...to(0.9), ...drag(0.1, 0.1, 6, type), ...run(`o.setChart(${quoted(chart)})`, 12), ...play('pattern', 60), ...run('o.nextView()', 30), ...drag(0.1, -0.05, 6, type), ...play('surface', 90), ...run('o.unfold.close()', 14),
  ];
};
const catalogue = () => [
  mark('catalogue'), ...click('#famous-key', 0, 10), ...click('#famous-tabs button', 1, 6),
  ...click('#famous-list button', 0, 10), ...click('#famous-next', 0, 20), ...click('#famous-prev', 0, 20),
  ...click('#famous-back', 0, 6), ...run('o.famous.close()', 6), ...run('o.famous.open()', 6),
  ...run('o.famous.walk(1)', 24), ...run('o.famous.slideStep(1)', 30), ...run('o.famous.slideStep(-1)', 30),
  ...run('o.famous.dive()', 6), ...run('o.famous.close()', 6), ...key('ArrowRight', 20), ...key('ArrowLeft', 20),
];
const information = () => [
  mark('information'), ...click('#info-btn', 0, 8), ...run('return o.about.state()', 1),
  ...click('#about-body a, #about-body button', 0, 6), ...click('#about-back', 0, 5), ...run('o.about.open("cost")', 6),
  ...run('o.about.back()', 4), ...click('#about-close', 0, 6), ...key('i', 6), ...key('Escape', 5),
];
/** The sheets under a finger: pulled a little and let go, pulled away, swept to the next; and the page's own head. */
const sweeps = () => [
  mark('sweeps'), ...run('o.about.open("cost")', 10), ...sweep('.about-head', 0, 40, 12), ...sweep('.about-head', 4, 260),
  ...run('o.famous.open()', 10), ...sweep('.famous-sheet', 0, -200), ...sweep('.famous-sheet', -170, 4),
  ...sweep('.famous-sheet', 170, 4), ...sweep('.famous-head', 2, 220), ...sweep('.famous-head', 2, 260), ...run('o.famous.close()', 6),
  ...sweep('#ctrl-bar', -200, 5), ...sweep('#ctrl-bar', 200, 5),
];
const backspace = (end, after) => [{ act: 'write', on: '#custom-in', back: 1, end }, ...rest(after)];
const field = () => [
  mark('field'), ...click('#custom-in'), ...write('2', '', 4), ...write('22', '', 4), ...write('22i', 'Enter', 14),
  ...write('3x', 'Enter', 14), ...write('zz9', '', 6), ...write('', 'Escape', 8), ...write('*2', '', 4),
  ...write('*23', '', 4), ...write('*237', 'Enter', 14), ...write('7', '', 6), ...write('1', 'Enter', 8),
  ...write('4444', 'Enter', 14), ...click('#sig-cost'), ...backspace('', 6), ...backspace('Enter', 12),
];
const padKey = (on, n = 0, after = 3) => [{ act: 'tap', on, n }, ...rest(after)];
const pad = () => [
  mark('pad'), ...padKey('#custom-in', 0, 4),
  ...[0, 3, 5, 8, 11, 1, 2, 4].flatMap((n) => padKey('#sig-pad .sig-key', n)),
  ...padKey('#sig-pad .sig-key[data-pad="kbd"]', 0, 4), ...write('33', '', 4), ...padKey('#c2', 0, 30),
  ...padKey('#custom-in', 0, 4), ...padKey('#sig-pad .sig-key[data-pad="back"]', 0, 4),
  ...padKey('#sig-pad .sig-key[data-pad="done"]', 0, 30),
];
const screen = () => [
  mark('screen'), ...run('o.setFull(true)', 10), ...drag(0.05, 0.05, 4), ...rest(160),
  { act: 'hover', u: 0.5, type: 'mouse' }, ...rest(6), ...key('f', 8), ...key('f', 8), ...click('#full-exit', 0, 8),
  ...click('#full-btn', 0, 8), ...run('o.setFull(false)', 8), { act: 'size', dw: -900, dh: -120 }, ...rest(8),
  ...run('o.setToy(true)', 10), ...drag(0.05, 0.02, 4), ...run('o.setToy(false)', 8), { act: 'size', dw: 0, dh: 0 },
  ...rest(8), ...run('o.setTheme("light")', 6), ...run('o.setTheme("dark")', 6), ...run('o.theme("light")', 6),
  ...run('o.usePane(false)', 6), ...run('o.usePane(true)', 6), ...run('return o.idleSleep.pause()', 4),
  ...run('return o.idleSleep.wake()', 4),
];
const timeAndColour = () => [
  mark('time and colour'), ...run('o.setPrint("jets")', 10), ...click('#print-tc', 0, 8),
  ...click('#tc-tab-color', 0, 4), ...click('#tc-pop [data-act="tab"]', 1, 4), ...click('#tc-pop .tc-chip', 1, 10),
  ...click('#tc-pop .tc-chip', 3, 10), ...over('#tc-pop .tc-name', 0), ...over('#tc-pop .tc-name', 1), ...away(),
  ...click('#tc-pop .tc-dir[data-val="1"]', 0, 6), ...click('#tc-generic', 0, 6), ...click('#tc-pop [data-act="none"]', 0, 6),
  ...click('#tc-tab-coupled', 0, 4), ...click('#tc-pop [data-act="step"]', 1, 10), ...click('#tc-pop [data-act="pair"]', 1, 6), ...click('#tc-pop [data-act="none"]', 0, 6),
  ...run('return o.tc("c2.0.0.1_t2.0.0.1")', 14), ...run('return o.tcCard("color")', 4),
  ...run('o.setPrint("clocks")', 12), ...run('return o.clocks(1.25)', 4), ...run('return o.clocks(null)', 6),
  ...run('return o.tcCard("time")', 6), ...run('o.setPrint("scrolls")', 8), ...run('o.setPrint("chain")', 6),
  ...run('return o.tcCard(false)', 4), ...run('return o.tc("")', 6),
  ...run('return o.tcCarry([[200, 200], [300, 240]])', 1),
];
const drawing = (type = 'mouse') => [
  mark('drawing'), ...run('o.setPrint("draw")', 10),
  ...['line', 'wheel', 'cannon', 'pen', 'pencil', 'select'].flatMap((tool) => [
    ...run(`return o.drawDo("tool", ${quoted(tool)})`), ...drag(0.08, 0.06, 6, type),
  ]),
  ...click('#draw-bar button', 1, 4), ...click('#draw-bar button', 3, 4), ...run('return o.drawDo("items")', 1),
  ...run('o.drawDo("undo")', 4), ...run('o.drawDo("redo")', 4), ...run('return o.draw(0.5)', 4),
  ...run('return o.draw(null)', 6), ...run('o.goOn(true)', 16), ...run('o.goOn(false)', 8), ...run('o.drawDo("save")'),
  ...run('o.drawDo("clear")', 4), ...run('o.setPrint("fluid")', 8), ...drag(0.1, 0.1, 6, type),
  ...click('#draw-btn', 0, 5), ...drag(0.1, 0.1, 6, type), ...click('#draw-btn', 0, 5),
];
const flow = () => [
  mark('flow'), ...run('o.setPrint("jets")', 10), ...run('o.fluid.viscosity(0.4)', 4), ...hold('#print-pick'),
  ...range('#nozzle-range', [0.6, 0.1]), ...range('#visc-range', [0.2, 0.6]), ...range('#wells-range', [0.4, 0.8]),
  ...click('#jet-style-toggle', 0, 4),
  ...['curl', 'speed', 'kick', 'trail'].flatMap((name) => range(`#jet-${name}`, [0.3, 0.7])),
  ...click('#jet-fresh', 0, 4), ...click('#jet-style-kick', 0, 6), ...click('#jet-style-reset', 0, 6),
  ...key('Escape', 4), ...run('o.setJetsLook("ink")', 6), ...run('return o.jetStyle({ curl: 0.3 })', 4),
  ...run('return o.jetWells(4)', 6), ...run('o.setPrint("fields")', 12), ...hold('#print-pick'), ...range('#equation-range', [0.3, 0.7, 1]),
  ...range('#fsize-range', [0.2, 0.7]), ...range('#fshape-range', [0.3, 0.9]), ...key('Escape', 4), ...run('return o.fieldLook({ equation: null })', 12),
  ...run('return o.fields().equation', 2), ...run('o.setPrint("waves")', 10), ...run('return o.waveInks("own")', 6),
  ...run('return o.waveInks("kind")', 6), ...run('o.setPrint("pants")', 8), ...hold('#print-pick'),
  ...range('#cut-range', [0.4, 0.9]), ...key('Escape', 4), ...run('return o.pantsCut()', 2),
  ...run('o.flags.set({ "layout.bleed": false })', 6), ...run('o.flags.reset()', 6),
  ...run('o.knobs.set({ "gl3.meshLod": "low" })', 6),
];
const penOver = (on) => [{ act: 'over', on, n: 0, type: 'pen' }, ...rest(4)];
/** A pencil that slips a little (a tap all the same), and one that slips far (none). */
const penSlip = (on, dx, dy, after) => [
  { act: 'pointerdown', on, type: 'pen' }, { act: 'pointerslip', type: 'pen', dx, dy }, { act: 'pointerup', type: 'pen', dx, dy }, ...rest(after),
];
const pencil = () => [
  mark('pencil'), ...penOver('#go2'), ...penOver('#views-key'), ...away(), ...penSlip('#go2', 6, 3, 20),
  ...hold('#go2', 60, 'pen'), ...hold('#print-pick', 5, 'pen'), ...penSlip('#views-key', 40, 30, 6),
  ...hold('#print-menu button', 4, 'pen', 1), { act: 'pointerdown', on: '#go2', type: 'pen' },
  { act: 'pointercancel', type: 'pen' }, ...rest(6),
  ...run('const now = (x) => (typeof x === "function" ? x() : x); return [now(o.penTaps), now(o.penHover)]', 2),
  ...drag(0.1, 0.05, 5, 'pen'),
];

/** The marks of the pattern in each of some charts: looked at, pressed, pressed with a slip, clicked with the other button. */
const marks = (names) => [
  mark('marks'), ...run('o.setMarks(true)', 6), ...names.flatMap((name) => [
    ...run(`o.setChart(${quoted(name)})`, 8), ...['mouse', 'touch', 'mouse'].flatMap((type, i) => [
      { act: 'look', mark: 1 + 3 * i, type: 'mouse' }, ...rest(3), { act: 'down', type }, ...rest(1), { act: 'up', type, click: true }, ...rest(14),
      { act: 'rightclick' }, ...rest(12),
    ]), ...run('return [o.play(), o.gone()]', 1), ...run('o.goOn(false)', 8), ...drag(0.07, 0.05, 4),
  ]),
];
const PANE_KEYS = `ArrowUp ArrowDown ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight + - = 0 Home [ ] . , x c s v`.split(' ');
/** The keys a pane takes while it has the focus. */
const paneKeys = (pane) => [
  mark(`the keys of ${pane}`), ...run(`document.querySelector(${quoted(pane)}).focus()`, 2), ...PANE_KEYS.flatMap((name) => key(name, 5)),
];

/** window.orbiflow as the tools and his console have it: each name, what it is and how many arguments it takes, four deep. */
const NAMES = `const out = [], met = new Set(), look = (x, at, deep) => {
  if (!x || !/object|function/.test(typeof x) || met.has(x) || deep > 3 || Array.isArray(x) || ArrayBuffer.isView(x)) return;
  met.add(x);
  for (const [k, p] of Object.entries(Object.getOwnPropertyDescriptors(x))) {
    if (typeof x === 'function' && /^(length|name|prototype|arguments|caller)$/.test(k)) continue;
    out.push(at + k + ' ' + (p.get ? 'a getter' : typeof p.value + (typeof p.value === 'function' ? ' of ' + p.value.length : '')));
    if (!p.get) look(p.value, at + k + '.', deep + 1);
  }
}; look(o, '', 0); return out.join(', ');`.replace(/\n\s*/g, ' ');
/** Its calls, each once, right and wrong: what it answers is a line. */
const CALLS = `perf.summary(3)|perf.config()|perf.stages()|perf.tier()|perf.tier("auto")|flags.defs()|knobs.defs()
  |knobs.setOne("gl3.meshLod", "low")|knobs.force({ "gl3.meshLod": "high" })|knobs.clearForced()|loop.stages()
  |loop.request("me")|fluid.nozzle()|fluid.nozzle(0.2)|fluid.nozzle(null)
  |fluid.viscosity()|fluid.viscosity(NaN)|fluid.multiscale()|fluid.multiscale(false)
  |fluid.multiscale(null)|fluid.hold()|fluid.hold(0.5)|fluid.hold(null)|jetStyle()|jetWells()|waveInks()|domainGL()
  |geoWorker()|lodStill(0.5, 1)|lodStill()|kagome()|kagomePile()|kagomeStatus()|weaveParts()|about.go("cost")|about.token()
  |about.close()|famous.where()|famous.step(1)|famous.go("wallpaper")|famous.back()|famous.tree()|famous.close()|zip.open(1)
  |zip.settle()|zip.close()|unfold.open(0.5)|unfold.probe([0.1, 0.2])|unfold.close()|motion.set({ shutter: 0.4 })
  |motion.blurInfo()|motion.lod()|topline()|setTopline(true)|setTopline(false, false)|setTopline(true)|pantsCut("own")
  |pantsCut("nope")|describe()|marksShown()|commaStats()|setPrintPaused(true, 1.5)|setPrintPaused(false)|path.can()|path.ticks()|place()|shaders()|coi()|choose(0)|choose(null)|setZoom(1.8)|setZoom(0.4)
  |setZoom(1)|repro.state()|drawDo("nope")|setInfo(true)|setInfo(false)|theme()|setPrint("nope")|setPrint("weave", true)
  |setChart("nope")|setMain("nope")`.split(/\s*\|/);
const ownObject = () => [mark('the page\'s own object'), ...run(NAMES, 1), ...CALLS.flatMap((call) => run(`return o.${call}`, 4))];

/** An episode with a step of every kind the replay knows, as an address carries it. */
const EPISODE = (sig, print, chart) => {
  const steps = [
    ['orbifold', 0, { to: sig }], ['print', 0, { to: print }], ['chart', 0, { to: chart }], ['marks', 100, { to: 'on' }],
    ['drag', 200, { target: 'pattern', from: [0.4, 0.5], to: [0.6, 0.55], dx: 120, dy: 30, dt: 300 }],
    ['wheel', 700, { target: 'pattern', dx: 0, dy: 160, dt: 200 }],
    ['zoom', 1000, { target: 'pattern', dy: -120, dt: 200 }],
    ['zoom-pinch', 1300, { target: 'pattern', from: 1, to: 1.4, dt: 260 }], ['print-menu', 1700, { to: 'open' }],
    ['print-menu', 1900, { to: 'close' }], ['views-note', 2000, { to: 'open' }], ['views-note', 2200, { to: 'close' }],
    ['marks', 2300, { to: 'off' }], ['play', 2400, { to: 'on' }], ['play', 3400, { to: 'off' }],
    ['fullscreen', 3500, { to: 'on' }], ['fullscreen', 3700, { to: 'off' }], ['decompose', 3800, { to: 'on' }],
    ['cut-select', 3900, { cutId: 'clear', to: 's=' }], ['cut-select', 4000, { cutId: '0', to: 's=0' }],
    ['cut-select', 4100, { cutId: '1', to: 's=01' }], ['cut', 4300, { label: 'apply', cutId: '01' }],
    ['slide', 5000, { cutId: '0', from: 0.3, to: 0.6, dt: 300 }], ['decompose', 5500, { to: 'off' }],
    ['tab', 5600, { to: 'surface' }], ['zip', 5800, { to: 'open' }], ['zip', 6300, { to: 'close' }],
    ['unfold', 6500, { to: 'open' }], ['unfold', 7000, { to: 'close' }],
    ['surface-drag', 7200, { target: 'surface', dx: 60, dy: 20, dt: 200 }], ['tab', 7500, { to: 'pattern' }],
    ['jetStyle', 7700, { to: 'ink' }], ['wells', 7800, { to: 4 }], ['tc', 7900, { from: '', to: 'c2.0.0.1_t2.0.0.1' }],
    ['idle', 8400, { dt: 300 }],
  ];
  const trace = steps.map(([op, t, more]) => ({ op, t, ...more }));
  const episode = { id: 77, sig, print, chart, durationMs: 9000, buildId: 'a build', fidelity: {}, trace };
  return `inline:${Buffer.from(JSON.stringify(episode)).toString('base64url')}`;
};
const REPLAY_SAYS = `const r = o.repro.lastResult();
  return [o.repro.state(), r && { ...r, steps: r.steps.map((s) => [s.op, s.status, s.reason]) }];`.replace(/\n\s*/g, ' ');
const replayed = () => [mark('a replayed episode'), ...rest(1000), ...run(REPLAY_SAYS, 4)];

// ---- the tours

const DISC_CHARTS = ['band', 'uhp', 'band', 'disc', 'band', 'klein', 'equi', 'log', 'area', 'soft', 'uhp', 'band'];
const PLANE_CHARTS = ['proj', 'riemann', 'plane', 'riemann'], STRIP_CHARTS = ['ring', 'plane', 'ring'];
const BALL_CHARTS = ['stereo', 'peirce', 'projdisc', 'lambert', 'globe'];
const PRINTS = `commas scrolls pinwheels drops weave kagome pebbles rings ripples quotient pants fluid jets fields waves clocks draw
  chain`.split(/\s+/);

/** Addresses with something to read in them, right and wrong: each opened, moved, left for another and come back to. */
const READ = `#k=2223&print=chain&at=a|#k=333&at=f0&print=commas|#k=532&at=f1|#k=3333&play=1&go=a
  |#k=3333&play=1&path=b&rate=2|#k=2223&chart=band&band=0&p=012|#k=9z|#k=|#nonsense|?k=333|#k=3333&print=nope&chart=nope
  |#k=oo&s=ab&dec=1&cut=other&unf=0.5|#k=2222&unf=1&print=jets|#k=o&zip=0.5|#k=3333&theme=light&marks=1&full=1
  |#k=22i&chart=ring&ga=0.3&gx=0.2|#k=632&chart=riemann&rv=1_0_0_0
  |#k=3333&tc=c2.0.0.1_t2.0.0.1&print=clocks&time=1.5&paused=1|#k=237&f=famous&book=1|#k=*532&coat=jets&tab=surface&sv=1
  |#k=3333&info=cost&tab=surface|#k=iii&z=8&dr=0.3&da=1&chart=uhp|?theme=light&debug=1#k=f22&print=pants&pc=2
  |?opt=slider.worker:0,pen.ink:0#k=33333&dec=1|#k=x&print=waves&inks=kind&visc=0.2|#k=2*22&print=draw|#k=*i&print=scrolls
  |#k=7.&print=jets&wells=5&jets=ink&nozzle=0.2|#k=2223&print=fields&eq=${EQUATION_IDS.at(-1)}&size=1.4&shape=1.5&paused=1&time=3|#k=442&print=fields&eq=nope&size=9`.split(/\s*\|/);
const readAndReturn = () => [
  ...drag(0.05, 0.05, 4), ...run('return o.state()', 6), { act: 'keep' }, { act: 'address', hash: 'k=333' }, ...rest(8),
  { act: 'back' }, ...rest(12), ...click('#reset2', 0, 8),
];

/** What a visitor's page sends of itself: a stroke, Play, a zoom, each left long enough for its episode to go; then the tab goes. */
const wait = (seconds) => [{ act: 'rest', ms: seconds * 1000 }, ...rest(3)];
const sending = (type = 'mouse') => [
  mark('sending'), ...drag(0.1, 0.05, 12, type), ...wait(13), ...wait(16), ...key('g', 40), ...key('g'), ...wait(20),
  ...zoom(0.35, 6), ...wait(5), ...run('o.setPrint("jets")', 10), ...drag(-0.1, 0.02, 8, type), { act: 'hide' },
  ...wait(30), { act: 'show' }, ...rest(6), ...wait(60), ...drag(0.05, 0.05, 4, type), { act: 'hide' }, ...rest(3),
];

const tour = (id, address, steps, { device = 'laptop', theme = 'dark', ...more } = {}) => ({ id, device, address, theme, ...more, steps });
export const TOURS = [
  // hyperbolic surfaces
  tour('charts of the disc', '#k=3333&print=chain', charts(DISC_CHARTS)),
  tour('prints of the disc', '#k=2223&print=chain', [...prints(PRINTS), ...run('o.goOn(true)', 20), ...prints(['weave', 'jets', 'ripples'])]),
  tour('cuts', '#k=33333&print=chain', cuts()),
  tour('cuts in the band', '#k=oo&print=chain&chart=band', [...cuts('#cut2'), ...run('o.show(0)', 34)]),
  tour('cuts with the Surface in front', '#k=33333&print=chain', cutsInFront()),
  tour('cuts of a handle with the Surface in front', '#k=o22&print=weave', cutsInFront()),
  tour('ways home', '#k=2223&print=chain', [...home(), ...run('o.setChart("band")', 5), ...home()]),
  tour('paths', '#k=3333&print=weave', [...paths(), ...run('o.setChart("uhp")', 6), ...paths()]),
  tour('folding views', '#k=3333&print=chain', folds()),
  tour('folding views of a pillow', '#k=2222&print=chain', folds()),
  tour('folding views of a torus', '#k=o&print=jets', folds()),
  tour('a hand on what Unfold lays open', '#k=3333&print=quotient&tab=surface&unf=0.5', laidOpen('band')),
  tour('a hand on the plane that Unfold lays open', '#k=442&print=pebbles&tab=surface&unf=0.5', laidOpen('riemann', 'touch'), { device: 'ipad-chrome' }),
  tour('a hand on the ball that Unfold lays open, in Safari', '#k=532&tab=surface&coat=plane&unf=0.5', laidOpen('stereo', 'mouse', twist()), { safari: true }),
  // the page around the picture
  tour('catalogue', '', catalogue()),
  tour('information', '#k=3333', information(), { theme: 'light' }),
  tour('the field', '#k=3333', field()),
  tour('the field under a finger', '#k=3333', [...pad(), ...field()], { device: 'ipad-chrome' }),
  tour('the field on a phone', '#k=333', [...pad(), ...field()], { device: 'pixel-9' }),
  tour('the whole screen', '#k=3333&print=jets', screen()),
  tour('the whole screen of a phone', '#k=22i&print=jets', screen(), { device: 'pixel-9' }),
  tour('time and colour of the disc', '#k=2223', timeAndColour()),
  tour('time and colour of the plane', '#k=333', timeAndColour()),
  tour('time and colour of the ball', '#k=532', timeAndColour()),
  tour('drawing on the disc', '#k=3333', drawing()),
  tour('drawing on the plane', '#k=442', drawing('touch'), { device: 'ipad-chrome' }),
  tour('drawing on the ball', '#k=332', drawing('pen'), { device: 'ipad-chrome' }),
  tour('flows of the disc', '#k=3333', flow()),
  tour('flows of the plane', '#k=*442', flow()),
  tour('flows of a frieze', '#k=22i', flow()),
  // the plane, the friezes, the ball, the rosettes
  tour('charts of the plane', '#k=632&print=chain', charts(PLANE_CHARTS)),
  tour('prints of the plane', '#k=*632&print=chain', prints(PRINTS)),
  tour('ways home and paths of the plane', '#k=442&print=commas', [...home(), ...paths()]),
  tour('cuts of the plane', '#k=2222&print=chain', cuts()),
  tour('charts of a frieze', '#k=22i&print=chain', charts(STRIP_CHARTS)),
  tour('prints of a frieze', '#k=*22i&print=chain', prints(PRINTS)),
  tour('ways home and paths of a frieze', '#k=ii&print=scrolls', [...home(), ...paths()]),
  tour('ways home and paths round the ring', '#k=2*i&print=scrolls&chart=ring', [...home(), ...paths()]),
  tour('charts of the ball', '#k=532&print=chain', charts(BALL_CHARTS)),
  tour('prints of the ball', '#k=*432&print=chain', prints(PRINTS)),
  tour('ways home and paths of the ball', '#k=332&print=commas', [...home(), ...paths()]),
  tour('charts of a rosette', '#k=5.&print=chain', charts(['riemann', 'plane'])),
  tour('a rosette', '#k=(13).&print=commas', [...home(), ...paths(), ...prints(PRINTS)]),
  // surfaces with something of their own
  tour('mirrors', '#k=*3333&print=commas', [...prints(PRINTS), ...home(), ...paths(), ...cuts()]),
  tour('cusps', '#k=iii&print=chain', [...charts(DISC_CHARTS), ...home(), ...paths(), ...cuts()]),
  tour('funnels', '#k=ooo&print=chain', [...charts(DISC_CHARTS), ...home(), ...paths(), ...cuts()]),
  tour('crosscaps', '#k=xxx&print=chain', [...charts(['band', 'uhp', 'klein']), ...home(), ...paths(), ...cuts()]),
  tour('a surface of the catalogue', '#k=f&print=pants', [...prints(['pants', 'weave', 'quotient', 'pants']), ...home(), ...cuts(), ...folds()]),
  tour('no orbifold', '#k=23', [...home(), ...charts(['klein']), ...prints(['weave', 'jets']), ...field(), ...information()]),
  // other hands, other screens
  tour('a pencil', '#k=3333&print=chain', [...pencil(), ...home(), ...paths()], { device: 'ipad-chrome' }),
  tour('a pencil in a frame', '#k=22i&print=jets', pencil(), { device: 'ipad-frame' }),
  tour('a mouse\'s wheel', '#k=3333&print=chain', [
    ...notches(), ...run('o.setChart("band")', 6), ...notches(), ...run('o.setMain("surface")', 8), ...notches(),
  ]),
  tour('a mouse\'s wheel on the plane and the ball', '#k=632&print=weave', [
    ...notches(), { act: 'address', hash: 'k=532&print=chain' }, ...rest(12), ...notches(),
  ]),
  tour('two fingers on a trackpad in Safari', '#k=3333&print=chain', [
    ...twist(), ...run('o.setChart("uhp")', 6), ...twist(), ...run('o.setMain("surface")', 8), ...twist(),
    ...run('return o.zip.open(0)', 10), ...twist(),
  ], { safari: true }),
  tour('Safari on the plane and the ball', '#k=632&print=jets', [
    ...twist(), ...drag(), { act: 'address', hash: 'k=532&print=weave' }, ...rest(12), ...twist(), ...key('g', 30), ...key('g'),
    ...prints(['fluid', 'chain']),
  ], { safari: true }),
  tour('sweeps on an iPad', '', sweeps(), { device: 'ipad-chrome' }),
  tour('sweeps on a phone', '', sweeps(), { device: 'pixel-9', theme: 'light' }),
  tour('a screen that beats faster under a finger', '#k=3333&print=chain', [...bursts(), ...run('o.setPrint("jets")', 10), ...bursts()], { device: 'pixel-10' }),
  tour('a page that stumbles', '#k=3333&print=jets', [...paths(), ...prints(['weave', 'fluid', 'clocks']), ...folds()], { stumbles: true }),
  tour('a phone that stumbles', '#k=22i&print=jets', [...home(), ...prints(['chain', 'waves', 'fields']), ...flow()], { device: 'pixel-9', stumbles: true }),
  tour('the toy', '?toy=1#k=3333&print=jets', [...home(), ...paths(), ...prints(['weave', 'jets']), ...cuts()], { device: 'pixel-9' }),
  tour('little motion', '#k=2223&print=chain', [...home(), ...paths(), ...cuts(), ...charts(['band', 'uhp', 'klein'])], { still: true }),
  // marks, keys, and what the tools and his console ask
  tour('marks of the disc', '#k=2223&print=chain', marks(['disc', 'band', 'uhp', 'klein'])),
  tour('marks of the plane', '#k=632&print=chain', marks(['plane', 'riemann'])),
  tour('marks of a frieze and its ring', '#k=22i&print=commas', marks(['plane', 'ring'])),
  tour('marks of the ball', '#k=532&print=chain', marks(['globe', 'stereo'])),
  tour('the keys of the panes', '#k=3333&print=commas', [
    ...paneKeys('#c2'), ...run('o.setMain("surface")', 6), ...paneKeys('#c3'), ...run('o.usePane(true)', 8), ...paneKeys('#p2'),
  ]),
  tour('the page\'s own object', '#k=3333&print=weave', ownObject()),
  tour('the page\'s own object on the plane', '#k=632&print=kagome', ownObject()),
  tour('a replayed episode', `?repro=${EPISODE('3333', 'chain', 'disc')}#k=3333&print=chain`, replayed()),
  tour('a replayed episode of the plane', `?repro=${EPISODE('2222', 'jets', 'plane')}#k=2222&print=jets`, replayed()),
  // (at the page's live address, as a visitor: it sends its episodes, and network.mjs lets none of them out)
  tour('what a visitor sends', '#k=3333', sending(), { person: true, live: true }),
  tour('what a phone sends', '#k=333&print=pebbles', sending('touch'), { device: 'pixel-9', person: true, live: true }),
  tour('what a visitor sends of a page that stumbles', '#k=2223&print=jets', sending(), { person: true, live: true, stumbles: true }),
  tour('what an iPad sends', '#k=3333&print=jets', sending('touch'), { device: 'ipad-chrome', person: true, live: true }),
  tour('what a visitor sends, taken', '#k=3333', sending(), { person: true, live: true, answered: true }),
  ...READ.map((address) => tour(`the address ${address}`, address, readAndReturn())),
];
