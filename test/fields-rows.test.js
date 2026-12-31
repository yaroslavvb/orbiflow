// fields-rows.test.js — what is set of the Waves, as a hand sets it: the three rows at the foot of the long list of prints (src/print-settings.js), which equation, how large its waves are, and a third number that is
// the equation's own; the words `eq`, `size` and `shape` of an address (src/page-address.js); and what the telemetry's log hears of a slide.
//
// His ask, typed Wed 30 Dec 2026, about 21:30: "Come up with and implement another layer … with some extra choices of layers using other differential equations. Differential equations that obey the color and time symmetries … I
// basically want to play around with novel animations after specifying orbifolds/symmetries".
//
// The class is every equation of the table (src/fields.js, EQUATIONS) with every stop of its sliders: one that is added there is in all of this by itself. Which of the two lists has the rows, and how the keys come to them:
// print-list-forms.test.js. On the whole page, over a reload and to another surface: address-page.test.js.
import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { EQUATIONS, EQUATION_IDS, FIELD_LOOK, FIELD_SIZE, equationOf, shapeOf, sizeOf } from '../src/fields.js';
import { createFieldRows } from '../src/print-settings.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { cutsOf, makeModel, parseSignature, piecesOf } from '../src/model.js';
import { build } from '../src/figure-layout.js';
import { PRINTS } from '../src/print-kinds.js';
import { formatUiEventStep } from '../src/skip-log-format.js';
import { fakeClock } from './_clock.js';

const template = fs.readFileSync(new URL('../src/page.template.html', import.meta.url), 'utf8');
/** Every number that a slider can stand at, the smallest first. */
const stopsOf = ({ min, max, step }) => Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Number((min + i * step).toFixed(3)));
const OPENS = { equation: FIELD_LOOK.equation, size: FIELD_SIZE.value, shape: equationOf(FIELD_LOOK.equation).shape.value };

// (the end of a slide by two fingers is a timer, wheel-slide.js: it goes by a clock of the test's own)
let clock = null;
const doc = globalThis.document;
beforeEach(() => { clock = fakeClock().install(['timers']); globalThis.document = { createElement: () => ({}) }; });
afterEach(() => { clock.uninstall(); if (doc === undefined) delete globalThis.document; else globalThis.document = doc; });

/** An element of the page; a slider keeps its value as a browser does, within its ends and on its steps. */
class El extends EventTarget {
  constructor(id, more = {}) { super(); Object.assign(this, { id, hidden: true, disabled: false, textContent: '', title: '', said: {}, kids: [], ...more }); }
  get value() { return this.kept; }
  set value(v) { this.kept = this.min === undefined ? String(v) : String(Number(Math.max(+this.min, Math.min(+this.max, +this.min + Math.round((v - this.min) / this.step) * this.step)).toFixed(6))); }
  setAttribute(k, v) { this.said[k] = String(v); }
  replaceChildren(...kids) { this.kids = kids; }
  getBoundingClientRect() { return { width: 180 }; }
}
/** The rows on a page that shows `print`, over a fluid that keeps the look as the page's own does (fluid-settings.js), and all that they tell. */
function rowsOn(print = { kind: 'fields', surfacePrint: '' }) {
  const els = Object.fromEntries(['print-equation', 'equation-out', 'equation-stops', 'print-fsize', 'fsize-out', 'print-fshape', 'fshape-out', 'fshape-lab'].map((id) => [id, new El(id)]));
  // (a slider as the template has it)
  for (const id of ['equation-range', 'fsize-range', 'fshape-range']) els[id] = new El(id, { min: attr(id, 'min'), max: attr(id, 'max'), step: attr(id, 'step'), kept: attr(id, 'value') });
  const page = { print, view: { m: { kind: 'H' } } }, told = [], given = [];
  const fluid = {
    look: { ...OPENS }, getFieldLook: () => ({ ...fluid.look }),
    setFieldLook(patch) {
      given.push(patch);
      const { look } = fluid, equation = 'equation' in patch ? patch.equation ?? OPENS.equation : look.equation, own = equationOf(equation).shape.value, first = equation === look.equation ? look.shape : own;
      fluid.look = { equation, size: 'size' in patch ? sizeOf(patch.size) ?? 1 : look.size, shape: 'shape' in patch ? shapeOf(equation, patch.shape) ?? own : first };
    },
  };
  const rows = createFieldRows({
    $: (id) => els[id] ?? null, page, getFluid: () => fluid, getFidelity: () => ({ suppress: () => told.push('another picture') }), getSkipLog: () => ({ recordEvent: (op, of) => told.push([op, of.from, of.to]) }),
    list: { setPrintTuning: (on, el) => told.push(['the rest makes way', on, el.id]), isTuning: () => false, isOpen: () => false }, touch: () => told.push('touch'), address: () => told.push('address'), syncTimeColorKey: () => told.push('the key'),
  });
  const fire = (name, type, more = {}) => els[`${name}-range`].dispatchEvent(Object.assign(new Event(type, { cancelable: true }), more));
  /** The hand has the knob of that slider at `v`. */
  const to = (name, v) => { els[`${name}-range`].value = v; fire(name, 'input'); };
  /** What the rows show: the three words and numbers at their right ends, and the name of the third. */
  const says = () => ['equation-out', 'fsize-out', 'fshape-lab', 'fshape-out'].map((id) => els[id].textContent);
  return { els, page, fluid, rows, fire, to, given, told, heard: (what) => told.filter((t) => t[0] === what || t === what), says, seen: () => ['print-equation', 'print-fsize', 'print-fshape'].filter((id) => !els[id].hidden) };
}
/** What the template says of an element, by its id. */
const attr = (id, name) => new RegExp(` id="${id}"[^>]* ${name}="([^"]*)"`).exec(template)?.[1];
const rowOf = (id) => new RegExp(`<div class="print-visc" id="${id}" hidden>[\\s\\S]*?</div>`).exec(template)?.[0] ?? '';

test('the rows stand at the foot of the list as the Jets\' do, after those: a drawing with its name for the equation and for the size, a name for the third, and sliders over what there is of each, as the page opens with it', () => {
  for (const [id, range, name] of [['print-equation', 'equation-range', 'Equation'], ['print-fsize', 'fsize-range', 'Size']]) {
    assert.match(rowOf(id), new RegExp(`<label class="print-visc-lab" for="${range}" title="${name}"><svg class="print-visc-ico" viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"[^>]*>(?:<path [^>]*/>)+</svg><span class="jsr">${name}</span></label>`));
  }
  assert.match(rowOf('print-equation'), /<input type="range" id="equation-range" min="0" max="0" step="1" value="0" list="equation-stops" aria-label="Equation of the waves" title="Equation" disabled>/);
  assert.match(rowOf('print-equation'), /<output class="print-visc-out" id="equation-out" for="equation-range"><\/output>\s*<datalist id="equation-stops"><\/datalist>/);
  assert.deepEqual(['min', 'max', 'step', 'value'].map((name) => Number(attr('fsize-range', name))), ['min', 'max', 'step', 'value'].map((name) => FIELD_SIZE[name]));
  assert.match(rowOf('print-fsize'), new RegExp(`<output class="print-visc-out" id="fsize-out" for="fsize-range">${FIELD_SIZE.value.toFixed(2)}</output>`));
  // (the third goes by a word, for it is another number with each equation. The template has nothing of it: the row is told as it comes, below)
  assert.match(rowOf('print-fshape'), /<label class="print-visc-lab" id="fshape-lab" for="fshape-range"><\/label>\s*<input type="range" id="fshape-range" min="0" max="0" step="1" value="0" aria-label="[^"]+">\s*<output class="print-visc-out" id="fshape-out" for="fshape-range"><\/output>/);
  const at = (id) => template.indexOf(`id="${id}"`), ids = ['print-nozzle', 'print-visc', 'print-wells', 'print-cut', 'jet-style', 'print-equation', 'print-fsize', 'print-fshape', 'views-note'];
  assert.deepEqual([...ids].sort((a, b) => at(a) - at(b)), ids);
  // (each name of the table is one short word, and both columns have the room of the longest: page.css, 4.4em)
  for (const { name, shape } of EQUATIONS) for (const word of [name, shape.name]) assert.match(word, /^[A-Z][a-z]{2,7}$/);
});

test('they are there where the Waves are what the pane draws, and nowhere else: under no other print, the Ripples among them, not on a Shape in Plain, and not on a bad orbifold; and the keys come to them where they are in sight', () => {
  for (const kind of PRINTS) for (const surfacePrint of ['', kind, 'plane']) for (const m of ['H', 'E', 'S', 'B', null]) {
    const { page, rows, seen, els } = rowsOn({ kind, surfacePrint }), here = kind === 'fields' && surfacePrint !== 'plane' && m !== 'B';
    page.view.m = m && { kind: m };
    rows.sync();
    assert.deepEqual([seen().length, rows.stops().length, els['equation-range'].disabled], here ? [3, 3, false] : [0, 0, true], `${kind}, ${surfacePrint || 'the Pattern'}, ${m}`);
  }
  // (a page without them, as a tool may build one, has no rows and no fault)
  const none = createFieldRows({ $: () => null, page: {}, list: {} });
  none.sync(); assert.deepEqual(none.stops(), []);
});

test('a hand that draws the first slider goes through the equations, one at each stop: the fluid has each as it comes, the row says its name, and to a reader of the screen what it is; and the third slider is that equation\'s, by its name, its ends, its steps and the number that it comes with', () => {
  const r = rowsOn();
  r.rows.sync();
  assert.deepEqual([r.els['equation-range'].max, r.els['equation-stops'].kids.map((o) => [o.value, o.label])], [String(EQUATIONS.length - 1), EQUATIONS.map(({ name }, i) => [String(i), name])], 'a stop to each');
  r.fire('equation', 'pointerdown');
  assert.deepEqual(r.told, [['the rest makes way', true, 'print-equation']], 'before the slider has moved');
  for (const [i, { id, name, says, shape }] of [...EQUATIONS.entries(), [0, EQUATIONS[0]]]) {
    r.fluid.look.size = 1.35;
    if (r.fluid.look.equation !== id) r.to('equation', i);
    assert.deepEqual(r.fluid.look, { equation: id, size: 1.35, shape: shape.value }, `${name}: its own number comes with it, and the size stays`);
    assert.deepEqual([r.els['equation-out'].textContent, r.els['equation-range'].said['aria-valuetext'], r.els['equation-out'].title], [name, `${name}: ${says}`, says]);
    const { min, max, step, value } = r.els['fshape-range'];
    assert.deepEqual([min, max, step, value].map(Number), [shape.min, shape.max, shape.step, shape.value], name);
    assert.deepEqual([r.els['fshape-lab'].textContent, r.els['fshape-range'].said['aria-label'], r.els['fshape-lab'].title.startsWith(shape.name)], [shape.name, shape.name, true]);
    assert.equal(r.els['fshape-out'].textContent, shape.value.toFixed(shape.step < 1 ? 2 : 0), `${name}: with as many digits as a step changes`);
  }
  // each stop is another picture to the meters and to the key of "Time + Color" (one equation keeps the colours of a law that another can not), and the address waits for the hand
  const stops = EQUATIONS.length;
  assert.deepEqual(['another picture', 'the key', 'touch', 'address'].map((what) => r.heard(what).length), [stops, stops, stops, 0]);
  r.fire('equation', 'change');
  assert.equal(r.told.at(-1), 'address');
  assert.equal(r.given.length, stops, 'and letting go sets nothing anew');
});

test('the size, and the third number of every equation: the fluid has each step as it comes, and the row says it', () => {
  const r = rowsOn();
  r.rows.sync();
  for (const v of stopsOf(FIELD_SIZE)) { r.to('fsize', v); assert.deepEqual([r.fluid.look.size, r.els['fsize-range'].value, r.els['fsize-out'].textContent], [v, String(v), v.toFixed(2)]); }
  EQUATIONS.forEach(({ id, shape }, i) => {
    if (i) r.to('equation', i);
    for (const v of stopsOf(shape)) { r.to('fshape', v); assert.deepEqual([r.fluid.look.equation, r.fluid.look.shape, r.els['fshape-range'].value, Number(r.els['fshape-out'].textContent)], [id, v, String(v), v], `${id}, ${shape.name}`); }
  });
  assert.equal(r.fluid.look.size, FIELD_SIZE.max, 'and nothing of that has touched the size');
  assert.deepEqual([...new Set(r.heard('the rest makes way').map(([, on, id]) => `${on} ${id}`))].sort(), ['true print-equation', 'true print-fshape', 'true print-fsize']);
});

test('the log hears of a slide once, as the hand lets go, with what there was before it and what there is after; and of one that comes back to where it began, or of a press that moves nothing, it hears nothing', () => {
  const r = rowsOn(), log = () => r.told.filter((t) => Array.isArray(t) && /^(equation|field)/.test(t[0])), last = EQUATIONS.length - 1, own = EQUATIONS[last].shape;
  r.rows.sync();
  for (let i = 1; i <= last; i++) r.to('equation', i);
  assert.deepEqual(log(), [], 'none for the stops that it goes through');
  r.fire('equation', 'change');
  for (let i = 0; i < 40; i++) r.to('fsize', 1 + 0.025 * i);
  r.fire('fsize', 'change');
  r.to('fshape', own.max); r.fire('fshape', 'change');
  const said = [['equation', EQUATION_IDS[0], EQUATION_IDS[last]], ['fieldSize', 1, 2], ['fieldShape', own.value, own.max]];
  assert.deepEqual(log(), said);
  r.to('fsize', 1.5); r.to('fsize', 2); r.fire('fsize', 'change'); r.fire('fsize', 'pointerdown'); r.fire('fsize', 'change');
  r.to('equation', 0); r.to('equation', last); r.fire('equation', 'change');
  assert.deepEqual(log(), said);
  // (and an episode has each as an event of its own, both ends of it in it)
  const [from, to] = [EQUATION_IDS[0], EQUATION_IDS[last]];
  assert.deepEqual(formatUiEventStep('equation', { from, to }, 5000, 1000), { op: 'equation', t: 4000, dt: 0, from, to });
  assert.deepEqual(formatUiEventStep('fieldSize', { from: 1, to: 2 }, 5000, 1000), { op: 'fieldSize', t: 4000, dt: 0, from: 1, to: 2 });
});

test('two fingers on a trackpad slide each of them, from anywhere over its row, and that is one entry of the log too, once they are still', () => {
  const r = rowsOn();
  r.rows.sync();
  const wheel = (row, deltaX) => r.els[row].dispatchEvent(Object.assign(new Event('wheel', { cancelable: true }), { deltaX, deltaY: 0, deltaMode: 0, ctrlKey: false }));
  // (180 px are the way from one end to the other; with macOS's own way of scrolling the fingers give less than nothing as they go right)
  for (let i = 0; i < 45; i++) wheel('print-equation', -4);
  assert.equal(r.fluid.look.equation, EQUATION_IDS.at(-1), 'all the way, over every one of them');
  clock.tick(260);
  for (let i = 0; i < 15; i++) wheel('print-fsize', -4);
  assert.deepEqual([r.fluid.look.size, r.els['fsize-out'].textContent], [1.5, '1.50'], 'a third of it');
  assert.deepEqual([r.heard('fieldSize').length, r.heard('address').length], [0, 1]);
  clock.tick(260);
  for (let i = 0; i < 45; i++) wheel('print-fshape', 4);
  clock.tick(260);
  const { shape } = EQUATIONS.at(-1);
  assert.deepEqual([r.heard('equation'), r.heard('fieldSize'), r.heard('fieldShape'), r.heard('address').length], [[['equation', EQUATION_IDS[0], EQUATION_IDS.at(-1)]], [['fieldSize', 1, 1.5]], [['fieldShape', shape.value, shape.min]], 3]);
});

test('set by the page\'s own object it is what the rows show and the address says; null for one of them is as the page opens', () => {
  const r = rowsOn(), last = EQUATIONS.at(-1);
  assert.deepEqual(r.rows.setFieldLook({ equation: last.id, size: 0.5, shape: last.shape.max }), { equation: last.id, size: 0.5, shape: last.shape.max });
  assert.deepEqual(r.says(), [last.name, '0.50', last.shape.name, last.shape.max.toFixed(last.shape.step < 1 ? 2 : 0)]);
  assert.equal(r.told.at(-1), 'touch');
  assert.deepEqual(r.rows.setFieldLook({ equation: null, size: null, shape: null }), OPENS);
  assert.deepEqual(r.says(), [EQUATIONS[0].name, '1.00', EQUATIONS[0].shape.name, EQUATIONS[0].shape.value.toFixed(2)]);
  // (a page with no fluid yet shows what it opens with)
  const none = rowsOn(); none.fluid.getFieldLook = undefined; none.rows.sync();
  assert.deepEqual(none.says(), r.says());
});

test('an address says of the Waves what is not as the page opens with it, under the Waves alone, and has it back at every stop of every slider; a word that is missing is as the page opens', () => {
  const m = makeModel(parseSignature('3333')), viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) }), eye = { az: 0, el: 0, zoom: 1, roll: 0 };
  const page = { m, viewOf, fresh: {}, L: build(viewOf()), chartKind: 'disc', marksOn: false, marksDefault: false, jetsLook: 'glow', jetsNozzle: 0.2, jetsViscosity: 0.5, tc: 'c3.0.1.2', patZoom: 1, stageView: eye, eye0: eye, sel: [], mainTab: 'pattern', defaultTabOf: () => 'pattern', decomposing: false };
  const words = (fieldLook, kind = 'fields', more = {}) => fullAddress({ ...page, print: { kind, theta: [] }, fieldLook, ...more }), read = (a) => lookOf('#' + a, m, { prints: PRINTS, eye0: eye, flatChartOf: () => null, defaultTabOf: () => 'pattern' }), said = (a) => ['eq', 'size', 'shape'].map((word) => new URLSearchParams(a).get(word));
  /** The look that a page opens with, by what an address gave it (fluid-settings.js, setFieldLook). */
  const opened = ({ field }) => { const equation = field.equation ?? OPENS.equation; return { equation, size: field.size ?? FIELD_SIZE.value, shape: field.shape ?? equationOf(equation).shape.value }; };
  let n = 0;
  for (const { id, shape } of EQUATIONS) for (const [size, v] of [...stopsOf(FIELD_SIZE).map((s) => [s, shape.value]), ...stopsOf(shape).map((s) => [1.35, s])]) {
    const look = { equation: id, size, shape: v }, a = words(look), got = read(a);
    assert.deepEqual(said(a), [id === OPENS.equation ? null : id, size === FIELD_SIZE.value ? null : String(size), v === shape.value ? null : String(v)], a);
    assert.deepEqual([got.print, opened(got)], ['fields', look], a); n++;
  }
  assert.equal(n, EQUATIONS.reduce((sum, { shape }) => sum + stopsOf(FIELD_SIZE).length + stopsOf(shape).length, 0));
  assert.deepEqual(said(words(OPENS)), [null, null, null]);
  const [{ id, shape }] = EQUATIONS.slice(-1);
  assert.match(words({ equation: id, size: 0.75, shape: shape.min }), new RegExp(`&print=fields&eq=${id}&size=0\\.75&shape=${shape.min}&tc=c3\\.0\\.1\\.2(&|$)`), 'before the assignment, which it takes as the Jets do');
  // (and no word of another print is among them, nor any of theirs under another)
  assert.doesNotMatch(words({ equation: id, size: 0.75, shape: shape.min }), /nozzle|visc|wells|tune|inks/);
  for (const kind of PRINTS.filter((k) => k !== 'fields')) assert.deepEqual(said(words({ equation: id, size: 0.75, shape: shape.min }, kind)), [null, null, null], kind);
  // what somebody types is held to the slider's ends and steps, and what is no equation, or no number, says nothing
  const NONE = { equation: null, size: null, shape: null }, typed = (more) => read(`k=3333&print=fields${more}`).field;
  assert.deepEqual(typed(''), NONE);
  for (const [more, want] of [['&eq=constructor', {}], ['&eq=', {}], ['&eq=ginzburg', {}], ['&size=1.33', { size: 1.35 }], ['&size=9', { size: 2 }], ['&size=-1', { size: 0.5 }], ['&size=', {}], ['&size=%20', {}], ['&size=large', {}], ['&size=Infinity', {}], ['&size=NaN', {}]]) assert.deepEqual(typed(more), { ...NONE, ...want }, more);
  for (const { id, name, shape: { min, max, step, value } } of EQUATIONS) {
    assert.deepEqual([typed(`&eq=${id}`), typed(`&eq=${name}`)], [{ ...NONE, equation: id }, { ...NONE, equation: id }], `${id}: in small letters, or as the slider has it`);
    const near = Number((value + 0.3 * step).toFixed(6)), [first] = EQUATIONS;
    for (const [said, is] of [[1e6, max], [-1e6, min], [near, value], [max, max], ['', null], ['much', null]]) assert.deepEqual(typed(`&eq=${id}&shape=${said}`), { ...NONE, equation: id, shape: is }, `${id}, ${said}`);
    // (a word that is none leaves the first equation as the page opens with it: the number beside it is another's. And with no word it is the first's)
    assert.deepEqual([typed('&eq=nonsense&shape=1e6').shape, typed('&shape=1e6').shape], [null, first.shape.max]);
  }
  // a stopped picture is told by its time, as the Ripples' and the Swirls' are; the Jets' ink is what has flowed until then, and no time says that
  for (const kind of PRINTS) assert.equal(new URLSearchParams(words(OPENS, kind, { printPaused: true, printTime: 1.25 })).get('time'), ['fields', 'waves', 'clocks', 'draw'].includes(kind) ? '1.25' : null, kind);
  assert.deepEqual([read('k=3333&print=fields&paused=1&time=1.25').printTime, read('k=3333&print=fields&time=1.25').printTime], [1.25, null]);
});
