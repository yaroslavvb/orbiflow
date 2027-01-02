// budget.mjs: what a frame of each view may cost: the views, from the page's own lists; what is put into the page to go through one; and what is made of the numbers. tools/perf/budget.mjs runs it.
//
// 99 of his requests of 2 to 12 Dec 2026 were each one view that nobody had timed (docs/reports/skips-ghosts-refactors, r9), and he asked to "gate the laptop's frame rate" (Sat 12 Dec 2026, 19:52). A view is a surface in a chart in a
// print, with what lies over it; a cell is a view and what the hand does in it. The numbers of a cell are counts (frame-count.mjs), so they are the same on every machine and in every run, and a budget is what the cell had when it was set.
import { OF_THE_WHOLE, UNITS } from './frame-count.mjs';
import { LATER_PRINTS, gridOf, partOf } from './sharp-layers.mjs';

// ---------------------------------------------------------------------------------------------- the views

/** What the hand does in a view, each a cell of its own: nothing, a drag to and fro, a zoom in and out, and Play at its own pace (last, for it goes to another place). */
export const PHASES = Object.freeze(['rest', 'drag', 'zoom', 'play']);
/** Surfaces that ask for other work than the grid's one of each kind: mirrors (the page opens on it), a cusp, funnels, handles, a handle and a cross-cap (his), a flat one with mirrors, and one that a hand can cut only on its own shape. */
const ALSO = ['*642', '23i', 'fff', 'oo', 'o3x', '*442', '2222'];
/** Assignments of Time + Color: his own (the page opens with it), two that turn time round, colours alone and times alone on a surface of each other kind. */
const ASSIGNED = [['*642', 'c2.0.0.1_t2.0.0.1'], ['*642', 't2.r0.0.1'], ['*442', 't2.r0.r0.r0'], ['3333', 'c3.1.1.1'], ['632', 't2.1.0'], ['*532', 'c2.1.1.1'], ['22i', 't2.1.1']];
const TAKES = ['jets', 'fields', 'scrolls', 'clocks', 'draw'];
/** And with a beat that moves the colors on, under the card's tab Coupled, in the prints that go by beats (takesStep, src/print-kinds.js): by itself, and over mirrors that change the colors too, where each has a field on either side. */
const COUPLED = [['632', 'g0.1_c2'], ['*442', 'g0.1_c2.1.1.1']], BEATS = ['jets', 'fields', 'clocks'];
/** Pictures that a hand has gone far into, which are drawn in another way: past 16 times on the hyperbolic plane, a hundred times by the far point of Riemann's sphere. (A ball stands at 8, as near as the page lets anybody come: the 20 is not reached.) */
const FAR = [['3333', '20'], ['*532', '20'], ['*442', '100', '&chart=riemann']];
/** Whose generators are lit, line by line, and in which print: turns, mirrors and glides, handles, a cusp's horocycle, a ball's, a strip's. */
const LIT = [['*642', 'chain'], ['3333', 'clocks'], ['o3x', 'pebbles'], ['oo', 'weave'], ['23i', 'quotient'], ['*532', 'jets'], ['632', 'weave'], ['22i', 'scrolls']];

/** A view of the net's in a print that its surface has (a rosette has no Pebbles, and the page would show its Jets): the next of the list; and none where that view is there already, as in the Pattern's, which has every print of the list. */
function shownIn(view, prints, has) {
  const at = new URLSearchParams(view.hash), print = at.get('print'), sig = at.get('k');
  if (has(sig, print)) return view;
  // (and of a print that came later, and is on some surfaces only as the Checkerboard is, none: the others have theirs already)
  if (view.name.startsWith('pattern/') || print in LATER_PRINTS) return null;
  const n = prints.indexOf(print), next = [...prints.slice(n + 1), ...prints.slice(0, n)].find((p) => p !== 'draw' && !(p in LATER_PRINTS) && has(sig, p));
  return { ...view, name: view.name.replace(/[^/]+$/, next), hash: view.hash.replace(`print=${print}`, `print=${next}`) };
}

/**
 * The views, { name, hash, act, phases }. All that the net of sharp layers has (gridOf: every print of the page's list in every chart of every kind of surface; with the scissors; with a generator lit; and the Surface and each stage of
 * Unfold and Zip it up), and beside it
 *   page     what the bare address opens
 *   more     every print on the surfaces that ask for other work;   far   and where a hand has gone far in
 *   marks    the marks shown over every chart: news under the Jets alone, for of the other three prints that come here the page shows them anyway (marksDefault, src/page-ask.js), and the view is the grid's once more
 *   ways     each line of Play's list lit under the mouse while Play runs: the glide of *642 took 60 ms a frame for weeks, and nobody had looked (Mon 28 Dec 2026)
 *   cards    each card that the page can open, over the view that it opens in
 *   tc       Time + Color on the prints that take it (TAKES and BEATS: by name, where the page has words of its own for it, takesTc and takesStep in src/print-kinds.js)
 * `lists`: the page's own (sharp-layers-lists.mjs), so that a print or a chart that comes to them is in the table the same day.
 */
export function viewsOf(lists) {
  const { prints, has } = lists, net = gridOf(lists).map((v) => shownIn(v, prints, has)).filter(Boolean), views = [], add = (name, hash, more = {}) => views.push({ name, hash, act: '', phases: /tab=surface/.test(hash) ? PHASES.filter((p) => p !== 'play') : [...PHASES], ...more }), drawn = (print) => (print === 'draw' ? { act: 'draw' } : {});
  add('page', '');
  for (const { name, hash, act } of net) add(name, hash, { act });
  for (const sig of ALSO) for (const print of prints.filter((p) => has(sig, p))) add(`more/${sig}/${print}`, `k=${sig}&print=${print}&dec=0`, drawn(print));
  for (const { name, hash } of net.filter((v) => v.name.startsWith('lit/'))) add(name.replace('lit/', 'marks/'), `${hash}&marks=1`);
  for (const [sig, z, chart = ''] of FAR) for (const print of prints.filter((p) => has(sig, p))) add(`far/${sig}/${z}/${print}`, `k=${sig}${chart}&print=${print}&dec=0&z=${z}`, drawn(print));
  for (const [sig, print] of LIT) add(`ways/${sig}/${print}`, `k=${sig}&print=${print}&dec=0`, { phases: ['ways'] });
  add('cards/*642/jets', '', { phases: ['cards'] }); add('cards/3333/pebbles', 'k=3333&print=pebbles&dec=0', { phases: ['cards'] });
  for (const [list, takes] of [[ASSIGNED, TAKES], [COUPLED, BEATS]]) for (const [sig, tc] of list) for (const print of takes.filter((p) => lists.prints.includes(p))) add(`tc/${sig}/${tc}/${print}`, `k=${sig}&print=${print}&dec=0&tc=${tc}`, drawn(print));
  return views;
}

/** What a view is of, for the gate's sample: its stage, its surface, its chart, its print. */
const partsOf = ({ name, hash }) => { const at = new URLSearchParams(hash), stage = name.split('/')[0]; return [stage, ...['k', 'chart', 'print'].map((k) => (at.has(k) ? `${k}=${at.get(k)}` : '')).filter(Boolean), ...(at.has('tc') ? ['tc'] : [])]; };
/**
 * The gate's sample: the fewest views, one after another by how much each has that none before it had, so that every stage, surface, chart and print of the list is in one of them. Of those that have as much, one in the print that is worn
 * the least so far, and rather one in which nothing has to be done first (Draw needs strokes, and is the slowest of all to go through). A print that came to the list once the views had their budgets has its turn when the others are
 * through (LATER_PRINTS): the gate goes on asking for the views that it knows, and for one of that one's.
 */
export function sampleOf(views, first = ['page', 'ways/*642/chain']) {
  const out = views.filter((v) => first.includes(v.name)), seen = new Set(out.flatMap(partsOf)), print = (v) => new URLSearchParams(v.hash).get('print'), worn = (v) => out.filter((o) => print(o) === print(v)).length + (v.act ? 1 : 0);
  for (const isLater of [false, true]) {
    const left = views.filter((v) => !out.includes(v) && (print(v) in LATER_PRINTS) === isLater);
    for (;;) {
      const [n, , most] = left.map((v) => [partsOf(v).filter((p) => !seen.has(p)).length, worn(v), v]).reduce((a, b) => (b[0] > a[0] || (b[0] === a[0] && b[1] < a[1]) ? b : a), [0, 0, null]);
      if (!n) break;
      out.push(most); partsOf(most).forEach((p) => seen.add(p)); left.splice(left.indexOf(most), 1);
    }
  }
  return out;
}
/** A night's order of them: some of every kind first, whatever the night has time for, and another part each night. */
export function nightOrder(views, night, n = 8) {
  const day = Math.floor(Date.parse(`${night}T12:00:00Z`) / 86400000);
  return Array.from({ length: n }, (_, k) => partOf(views, `${((day + k) % n) + 1}/${n}`)).flat();
}

// ---------------------------------------------------------------------------------------------- in the page

/**
 * Given to a page after its clock, the counters and golden.mjs's answers, and before its own scripts. The hands of the net (netPage, sharp-layers.mjs) go by its window.__step.
 *   beats    the frames of a phase that are counted. 24: what comes round every second, third, fourth, sixth and eighth picture (the meter's looks, the finer window's filling) is in them as often as in any other 24
 *   setOut   the frames before them, in which a motion gets going (Play takes a third of a second for it). The hand goes half of all its frames one way and comes home in the others, so what comes after it is the same view
 *            (not where the picture is as near as it goes: a zoom does not get in there, and comes out)
 */
export function budgetPage({ beats = 24, setOut = { rest: 0, drag: 6, zoom: 6, play: 20 }, px = 24, touch = false } = {}) {
  // (a page that is timed has no counters in it, and says for each frame how long the card took for it)
  const W = window.__w, G = window.__golden, C = window.__count || { open() {}, exact() {}, beat() {}, aside: (f) => f(), shut: () => ({ took: took.splice(0) }) }, took = [], B = (window.__budget = {}), page = () => window.orbiflow, mine = new W.RawMC(), pictures = () => page().motion.get().draws;
  // (what the page paces by the machine's own time goes by the tool's: its level, the steps of a time reversal's solve to a frame. Else a busy machine is asked for another picture. src/perf.js, readRealNow)
  window.__perfRealNow = undefined;
  let waiting = null; mine.port1.onmessage = () => { const w = waiting; waiting = null; if (w) w(); };
  const S = (window.__step = { real: W.realNow, tick: () => new Promise((r) => { waiting = r; mine.port2.postMessage(0); }) });
  S.frame = async (act = null) => { const row = await W.frame(act, { skipGpuSync: !!window.__count }); if (!window.__count) took.push(row[2]); await G.quiet(); };
  S.frames = async (n) => { for (let i = 0; i < n; i++) await S.frame(); };
  C.open();

  // ---- the hands
  let held = null;
  const point = (type, buttons) => held.on.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: touch ? 7 : 1, pointerType: touch ? 'touch' : 'mouse', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons, pressure: buttons ? 0.5 : 0, clientX: held.x, clientY: held.y }));
  const drag = (by) => {
    if (!held) { const r = document.getElementById('slot-main').getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + 0.55 * r.height; held = { x, y, on: document.elementFromPoint(x, y) || document.body }; point('pointerdown', 1); }
    held.x += 0.92 * by * px; held.y += 0.39 * by * px; point('pointermove', 1);
  };
  const over = (el) => { const r = el.getBoundingClientRect(), at = { bubbles: true, cancelable: true, composed: true, pointerId: 9, pointerType: touch ? 'pen' : 'mouse', isPrimary: true, clientX: r.left + 8, clientY: r.top + 8 }; for (const type of ['pointerover', 'pointerenter', 'pointermove']) el.dispatchEvent(new PointerEvent(type, at)); };
  const way = (i) => (2 * i < beats + setOut.drag ? 1 : -1), goes = { rest: () => S.frame(), play: () => S.frame(), drag: (i) => S.frame(() => drag(way(i))), zoom: (i) => window.__net.go('zoom', way(i)) };
  const rows = () => [...document.querySelectorAll('#path-ways .path-way')].filter((b) => !b.disabled), CARDS = ['path', 'centre', 'about', 'famous'];

  /** Where time turns round the film of it is solved first, some steps to a frame, and then comes in. */
  const solves = () => { const t = page().jetsTurn?.(); return !!t?.wanted && (t.solve.armed || t.solve.left > 0 || t.shown < 1); };
  /**
   * On until the pane has its picture and what the page makes ahead of a press is made, one program after another: at rest each once nothing has been drawn for a second, and under a print that goes on by itself those of the Surface in the
   * first forty frames or so. (What is left of it would be in the first phase's count, more or less of it by a frame. A card in software takes a minute for the programs)
   */
  async function pictured() {
    let was = pictures(), ran = 0;
    const frame = async () => { await S.frame(); const n = pictures(); ran = n > was ? ran + 1 : 0; was = n; }, until = (still) => window.__untilPictured({ frame, breathe: W.breathe, real: W.realNow, still, limitMs: 90000 }), got = await until(24);
    if (got.lacks.length) return got;
    for (let i = 0; i < 1200 && solves(); i++) await frame();
    if (ran < 24) return until(120);
    await S.frames(48); return got;
  }
  /** The page up at its address with its picture there and `act` done (netPage, act). What it shows, and what it took to get there. */
  B.ready = async (act) => {
    await G.realFrame(); await G.realFrame();
    for (let i = 0; i < 600 && !page()?.state?.().sig; i++) await S.frame();
    let { lacks } = await pictured();
    if (!lacks.length && act) { await window.__net.act(act); ({ lacks } = await pictured()); }
    const s = page().state(), t = page().perf.tier();
    C.beat();
    return { is: { sig: s.sig, print: s.print, chart: s.chart, main: s.main, lacks, build: String(window.__ORBIFLOW_BUILD__ || ''), gpu: t.gpuClass, tier: t.tier }, opens: C.shut() };
  };
  /** The cells of a phase: itself, or one for each line of Play's list and each card. */
  B.cells = async (phase) => {
    if (phase === 'ways') { page().path.open(); await S.frames(6); return rows().map((b) => b.dataset.way); }
    if (phase === 'cards') return [...CARDS.filter((k) => typeof page()[k]?.open === 'function'), 'tcCard'];
    return [phase];
  };
  let at = 0, motion = 'rest';
  /** The phase sets out: what is to stand over the picture is put there, and the motion has its first frames. */
  B.begin = async (phase, cell) => {
    at = 0; motion = goes[phase] ? phase : 'play';
    if (phase === 'ways') over(rows().find((b) => b.dataset.way === cell));
    if (phase === 'cards') { if (cell === 'tcCard') page().tcCard('time'); else page()[cell].open(); await S.frames(30); }
    if (motion === 'play') page().goOn(true);
    while (at < setOut[motion]) await goes[motion](at++);
  };
  /** Its frames, counted. In two of them it is asked how many pixels the meshes cover, and in each which painter the pane had, with the zoom where that changes. */
  B.run = async () => {
    const o = page(), painters = [], was = pictures(); C.open(true); took.length = 0;
    for (let i = 0; i < beats; i++) {
      C.exact(i % 12 === 5); await goes[motion](at++); C.beat();
      const p = o.disc.renderPath(); if (painters[painters.length - 1]?.[0] !== p) painters.push([p, i ? Number(C.aside(() => o.state().zoom).toFixed(2)) : 0]);
    }
    return { ...C.shut(), pictures: pictures() - was, painters };
  };
  /** The page's own word of the shutter in the last of them (moments: how many places of the way a pixel is made of), and of its level. Then the hand lets go, and all is put away. */
  B.end = async (phase, cell) => {
    // (a print that is worked out at every pixel has a shutter of its own, and the engine and the pane say nothing of it: the Waves)
    const o = page(), f = o.fluid(), own = o.fields?.(), b = (own?.on ? own.gl : o.motion.blurInfo()) || {}, moments = motion === 'rest' ? 0 : f.active && f.flowTaps ? f.flowTaps.total ?? f.flowTaps.taps ?? 0 : b.blurActive ? b.blurTaps : 0, { tier } = o.perf.tier();
    if (motion === 'play') o.goOn(false);
    // (the hand stands before it lifts, or the picture is thrown; and a wheel's zoom runs out)
    if (held) { await S.frames(4); await S.frame(() => { point('pointerup', 0); held = null; }); }
    if (phase === 'cards') { if (cell === 'tcCard') o.tcCard(false); else o[cell].close(); }
    await S.frames(2); for (let i = 0; i < 48 && motion !== 'rest' && o.state().moving; i++) await S.frame();
    return { moments, tier };
  };
}

// ---------------------------------------------------------------------------------------------- the numbers

/** The numbers of a cell in the order that the budgets have them in: what frame-count.mjs counts, the lines of script, the shutter's moments, and how many pictures were given in the frames counted. */
export const NUMBERS = Object.freeze([...Object.keys(UNITS), 'lines', 'moments', 'pictures']);
const SAYS = { ...UNITS, lines: 'lines of script', moments: 'moments of the shutter', pictures: 'pictures given' }, NOT_A_FRAMES = [...OF_THE_WHOLE, 'moments', 'pictures'];
/** So much more than its budget a cell may have beside a twentieth of it: what no one would look for (30,000 lines are a twentieth of a millisecond). Two runs of one build have the same numbers, but for the lines of script: the page's own meter looks at the picture now and then, and one look more or less in 24 frames is some thousand lines a frame. */
const SLACK = { passes: 1, px: 3e5, corners: 2000, calls: 40, paint: 60, sent: 8000, waits: 0.5, programs: 0, allotted: 1e6, lines: 3e4, moments: 2, pictures: 1 };
const mayBe = (unit, was) => (unit === 'pictures' ? was - SLACK.pictures : 1.05 * was + SLACK[unit]), three = (v) => (v ? Number(v.toPrecision(3)) : 0);

const MEASURE = { px: [1e6, ' million'], allotted: [1048576, ' MB'], sent: [1024, ' kB'], lines: [1000, ' thousand'], corners: [1000, ' thousand'] };
/** A number in its unit's own measure: 12.1 million, 214 MB, 856. */
export function told(unit, v) { const [by, word] = MEASURE[unit] || [1, ''], x = v / by; return `${x >= 100 || x % 1 === 0 ? Math.round(x) : x.toFixed(x >= 10 ? 1 : 2)}${word}`; }

/**
 * A cell as it comes from the page, { of, who, pictures, painters, moments, tier, lines: { lines, by } }, as it is kept:
 *   n         { number: a frame's mean, or the whole phase's };   most   { number: the heaviest frame's }
 *   painter   the pane's painters, one after another with the zoom at which each came, and the canvas that most of the pixels were shaded on
 *   by        { number: [[who, how much], …] }, the three that ask for the most of it: a function, its file, and the canvas that it asked;   blind   meshes whose pixels could not be asked for
 */
export function cellOf({ of, who, pictures, painters, moments, tier, lines, blind = 0 }, map) {
  const n = { ...Object.fromEntries(Object.entries(of).map(([k, [mean]]) => [k, three(mean)])), lines: three(lines.lines), moments, pictures }, most = Object.fromEntries(['passes', 'px', 'calls', 'paint', 'sent'].map((k) => [k, three(of[k][1])])), by = {};
  const asked = who.map((w) => { const { file, name } = map.ofCaller(w.at); return [`${file ? `${name} (${file.slice(4)})` : w.at === 'numbers' ? 'the numbers of its programs' : 'the page'} on ${w.on}`, w]; });
  for (const k of Object.keys(n)) {
    const sums = new Map(k === 'lines' ? Object.entries(lines.by).map(([at, v]) => [at.replace(/^src\/(\S+) (.*)$/, '$2 ($1)'), v]) : []);
    if (k !== 'lines') for (const [at, w] of asked) if (w[k]) sums.set(at, (sums.get(at) || 0) + w[k]);
    const first = [...sums].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([at, v]) => [at, three(v)]);
    if (first.length) by[k] = first;
  }
  return { n, most, painter: `${painters.map(([p, z], i) => (i ? `${p} from ${z}` : p)).join(', ')}${by.px ? ` on ${by.px[0][0].split(' on ').pop()}` : ''}`, ...(tier ? { tier } : {}), ...(blind ? { blind } : {}), by };
}
/** What it took until a view had its picture, as a cell: the programs that were made, and all that was allotted and sent. */
export const openedAs = ({ of, beats, who }, map) => { const { n, by } = cellOf({ of, who, pictures: 0, painters: [], moments: 0, lines: { lines: 0, by: {} } }, map); return { n: { ...Object.fromEntries(NUMBERS.map((k) => [k, 0])), programs: n.programs, allotted: n.allotted, sent: three(of.sent[0] * beats) }, most: {}, painter: '', by: { programs: by.programs || [], allotted: by.allotted || [] } }; };

// ---------------------------------------------------------------------------------------------- the budgets

/** The rows of a run as cells, [{ at: '<class> <view>, <phase>', phase, klass, … }]. */
export const cellsOf = (rows) => rows.flatMap((r) => Object.entries(r.cells || {}).map(([phase, cell]) => ({ at: `${r.klass} ${r.name}, ${phase}`, klass: r.klass, phase, ...cell })));
/** The budgets as they are kept, a line a view (data/budgets.json), and as they are asked: a Map from a cell's name to { painter, n }. */
export const packed = (rows) => Object.fromEntries(rows.filter((r) => r.cells).map((r) => [`${r.klass} ${r.name}`, Object.fromEntries(Object.entries(r.cells).map(([phase, { painter, n }]) => [phase, [painter, ...NUMBERS.map((k) => n[k] ?? 0)]]))]));
export const unpacked = (cells) => new Map(Object.entries(cells).flatMap(([view, of]) => Object.entries(of).map(([phase, [painter, ...n]]) => [`${view}, ${phase}`, { painter, n: Object.fromEntries(NUMBERS.map((k, i) => [k, n[i] ?? 0])) }])));

/** What of a cell is over its budget, [{ unit, is, was, may, by }], what is the most over first. */
export function overOf(cell, was) {
  const far = (o) => Math.abs(o.is - o.may) / (Math.abs(o.may) + SLACK[o.unit] + 1);
  return NUMBERS.filter((k) => (k === 'pictures' ? cell.n[k] < mayBe(k, was[k]) : cell.n[k] > mayBe(k, was[k]))).map((unit) => ({ unit, is: cell.n[unit], was: was[unit], may: mayBe(unit, was[unit]), by: cell.by?.[unit]?.[0] ?? null, ...(cell.phase === 'opens' ? { whole: true } : {}) })).sort((a, b) => far(b) - far(a));
}
/** … in words: "calls of the 2D canvas: 96300 a frame for 1080 (1194 may be); 87200 of them by fillSmears (smear.js) on #tc-over". */
export const overWords = ({ unit, is, was, may, by, whole = false }) => `${SAYS[unit]}: ${told(unit, is)}${whole || NOT_A_FRAMES.includes(unit) ? '' : ' a frame'} for ${told(unit, was)}${may === null ? '' : ` (${told(unit, may)} may be${unit === 'pictures' ? ', no fewer' : ''})`}${by ? `; ${told(unit, by[1])} of them ${unit === 'lines' ? 'in' : 'by'} ${by[0]}` : ''}`;

/**
 * A run held to the budgets: { over: [{ at, over }], fresh: [{ at, over }], gone: [the views that the page shows no more], painters: [{ at, was, is }] }.
 * A cell with no budget (a print that is new, a chart) is held to what nine in ten of the cells of its class and phase have, so that a dear one is not let in unseen.
 */
export function judged(rows, budgets) {
  const out = { cells: 0, over: [], fresh: [], gone: [], painters: [] }, ninth = new Map(), phaseOf = (phase) => (['opens', ...PHASES].includes(phase) ? phase : 'play');
  const nine = (klass, phase, unit) => { const key = `${klass} ${phase} ${unit}`; if (!ninth.has(key)) { const all = [...budgets].filter(([at]) => at.startsWith(`${klass} `) && at.endsWith(`, ${phase}`)).map(([, b]) => b.n[unit]).sort((a, b) => a - b); ninth.set(key, all.length ? all[Math.floor(0.9 * (all.length - 1))] : Infinity); } return ninth.get(key); };
  for (const cell of cellsOf(rows)) {
    out.cells++;
    const was = budgets.get(cell.at), path = (p) => p.replace(/ on \S.*$/, '');
    if (!was) { out.fresh.push({ at: cell.at, over: overOf(cell, Object.fromEntries(NUMBERS.map((k) => [k, k === 'pictures' ? 0 : nine(cell.klass, phaseOf(cell.phase), k)]))) }); continue; }
    const over = overOf(cell, was.n);
    if (over.length) out.over.push({ at: cell.at, over });
    if (path(was.painter) !== path(cell.painter)) out.painters.push({ at: cell.at, was: was.painter, is: cell.painter });
  }
  for (const r of rows) if (r.stands && [...budgets.keys()].some((at) => at.startsWith(`${r.klass} ${r.name}, `))) out.gone.push(`${r.klass} ${r.name}: ${r.note}`);
  return out;
}

/** Two tables beside each other: the cells whose numbers moved by more than a budget lets them, either way, [{ at, more: […], less: […], painter? }], and how many both have. */
export function beside(before, after) {
  const was = new Map(cellsOf(before).map((c) => [c.at, c])), moved = []; let both = 0;
  for (const is of cellsOf(after)) {
    const b = was.get(is.at); if (!b) continue;
    both++;
    const more = overOf(is, b.n), less = overOf(b, is.n).map(({ unit, is: from, was: to, whole }) => ({ unit, is: to, was: from, ...(whole ? { whole } : {}) }));
    if (more.length || less.length || b.painter !== is.painter) moved.push({ at: is.at, more, less, ...(b.painter !== is.painter ? { painter: [b.painter, is.painter] } : {}) });
  }
  return { both, moved };
}
/** The cells that ask for the most of a number. */
export const dearest = (cells, unit, n) => cells.filter((c) => c.phase !== 'opens' && c.n[unit]).sort((a, b) => b.n[unit] - a.n[unit]).slice(0, n);
/** Where one painter takes over from another in a cell: [{ at, from, to, by }], `by` what was done: a hand came down, a zoom went past so much, a drag turned round. */
export function edgesOf(cells) {
  const rest = new Map(cells.filter((c) => c.phase === 'rest').map((c) => [c.at.replace(/, rest$/, ''), c.painter.split(', ').pop()])), out = [];
  for (const c of cells) {
    if (c.phase === 'opens' || c.phase === 'rest') continue;
    const view = c.at.slice(0, c.at.lastIndexOf(', ')), way = c.painter.replace(/ on \S.*$/, '').split(', ').map((p) => p.split(' from ')); let was = rest.get(view)?.replace(/ on \S.*$/, '');
    for (const [p, z] of way) { if (was && p !== was) out.push({ at: c.at, from: was, to: p, by: !z ? `as the ${c.phase} begins` : c.phase === 'zoom' ? `at ${z} times` : `in the middle of the ${c.phase}` }); was = p; }
  }
  return out;
}
