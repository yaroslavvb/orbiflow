// nozzle-row.test.js — how large the Jets' nozzles are, as a hand sets it: the row "Nozzle" at the foot of the long list of prints
// (src/print-settings.js), the word `nozzle` of an address (src/page-address.js), and what the telemetry's log hears of a slide.
//
// His ask, typed Mon 28 Dec 2026, about 16:54, when Orbiflow Mini's Jets had got a very small nozzle in place of large soft balls of
// ink: "Can you make this a parameter to Jets, which appears on long press? I want to experiment with it. Identify the relevant
// parameter which lets me get the old view and the new view, and expose it under Control Panel on the long press in the menu."
//
// Which of the two lists has the row, and how the keys come to it: print-list-forms.test.js. On the whole page, over a reload and to
// another surface: address-page.test.js.
import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JETS_NOZZLE, NOZZLE_LEAST, NOZZLE_MOST, NOZZLE_STEP, nozzleOf } from '../src/nozzle.js';
import { createNozzleRow, createViscosityRow } from '../src/print-settings.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { cutsOf, makeModel, parseSignature, piecesOf } from '../src/model.js';
import { build } from '../src/figure-layout.js';
import { PRINTS } from '../src/print-kinds.js';
import { formatUiEventStep } from '../src/skip-log-format.js';
import { fakeClock } from './_clock.js';

const template = fs.readFileSync(new URL('../src/page.template.html', import.meta.url), 'utf8');
/** Every size that the slider can stand at, the smallest first. */
const SIZES = Array.from({ length: Math.round((NOZZLE_MOST - NOZZLE_LEAST) / NOZZLE_STEP) + 1 }, (_, i) => nozzleOf(NOZZLE_LEAST + i * NOZZLE_STEP));

// (the end of a slide by two fingers is a timer, wheel-slide.js: it goes by a clock of the test's own)
let clock = null;
beforeEach(() => { clock = fakeClock().install(['timers']); });
afterEach(() => { clock.uninstall(); });

/** An element of the page; a slider keeps its value as a browser does, within its ends and on its steps. */
class El extends EventTarget {
  constructor(id, more = {}) { super(); Object.assign(this, { id, hidden: true, disabled: false, textContent: '', ...more }); }
  get value() { return this.kept; }
  set value(v) { this.kept = this.min === undefined ? String(v) : String(Number(Math.max(+this.min, Math.min(+this.max, +this.min + Math.round((v - this.min) / this.step) * this.step)).toFixed(6))); }
  getBoundingClientRect() { return { width: 180 }; }
}
/** The row on a page that shows `print`, over a fluid that keeps a size as the page's own does (fluid-settings.js), and all that it tells. */
function rowOn(print = { kind: 'jets', surfacePrint: '' }, make = createNozzleRow) {
  const at = (id, more) => [id, new El(id, more)];
  const els = Object.fromEntries([
    at('print-nozzle'), at('nozzle-out'), at('nozzle-range', { min: '0.1', max: '1', step: '0.05', kept: String(JETS_NOZZLE) }),
    at('print-visc'), at('visc-out'), at('visc-range', { min: '0', max: '1', step: '0.05', kept: '0.75' }),
  ]);
  const page = { print, view: { m: { kind: 'H' } } }, told = [], sizes = [], fluid = { size: JETS_NOZZLE, getNozzle: () => fluid.size, setNozzle: (v) => { sizes.push(v); return (fluid.size = nozzleOf(v)); }, getViscosity: () => 0.75 };
  const row = make({
    $: (id) => els[id] ?? null, page, getFluid: () => fluid, getSkipLog: () => ({ recordEvent: (op, of) => told.push([op, of.from, of.to]) }),
    list: { setPrintTuning: (on, el) => told.push(['the rest makes way', on, el.id]), restPrintTuning: () => told.push(['the fingers rest']) }, touch: () => told.push('touch'), address: () => told.push('address'),
  });
  const range = els['nozzle-range'], fire = (type, more = {}) => range.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), more));
  /** The hand has the slider's knob at `v`. */
  const to = (v) => { range.value = v; fire('input'); };
  return { els, page, fluid, row, range, fire, to, sizes, told, heard: (what) => told.filter((t) => t[0] === what || t === what), out: () => els['nozzle-out'].textContent };
}

test('the row stands in the list as its neighbours do: a drawing with its name for a reader of the screen and in the title, a slider over the sizes that there are, and the one that the page opens with', () => {
  const [row] = /<div class="print-visc" id="print-nozzle" hidden>[\s\S]*?<\/div>/.exec(template);
  assert.match(row, /<label class="print-visc-lab" for="nozzle-range" title="Nozzle"><svg class="print-visc-ico" viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"[^>]*>(?:<path [^>]*\/>)+<\/svg><span class="jsr">Nozzle<\/span><\/label>/);
  const [slider] = /<input type="range" id="nozzle-range"[^>]*>/.exec(row), its = (name) => new RegExp(` ${name}="([^"]*)"`).exec(slider)[1];
  assert.deepEqual(['min', 'max', 'step', 'value'].map((name) => Number(its(name))), [NOZZLE_LEAST, NOZZLE_MOST, NOZZLE_STEP, JETS_NOZZLE]);
  assert.equal(its('aria-label'), 'Jets nozzle');
  assert.match(row, new RegExp(`<output class="print-visc-out" id="nozzle-out" for="nozzle-range">${JETS_NOZZLE.toFixed(2)}</output>`));
  // (first among what the Jets have to set, for he wants to try it)
  assert.match(template, /<div class="print-rows" id="print-rows" hidden>\s*<div class="print-visc" id="print-nozzle"/);
  assert.ok(SIZES.includes(1) && SIZES.includes(0.2), 'the large soft ball, and the very small nozzle');
  assert.equal(JETS_NOZZLE, 0.8, 'his word of Tue 29 Dec 2026');
  assert.equal(SIZES.length, 19);
});

test('it is there where the Jets are what the pane draws, as their viscosity is, and nowhere else: under no other print, not on a Shape in Plain, and not on a bad orbifold', () => {
  for (const kind of PRINTS) for (const surfacePrint of ['', kind, 'plane']) for (const m of ['H', 'E', 'S', 'B', null]) {
    const seen = [createNozzleRow, createViscosityRow].map((make) => {
      const { els, page, row } = rowOn({ kind, surfacePrint }, make);
      page.view.m = m && { kind: m };
      row.sync();
      assert.equal(row.stops().length, els['print-nozzle'].hidden && els['print-visc'].hidden ? 0 : 1, 'the keys come to it where it is in sight');
      return !els[make === createNozzleRow ? 'print-nozzle' : 'print-visc'].hidden;
    });
    assert.deepEqual(seen, Array(2).fill(kind === 'jets' && surfacePrint !== 'plane' && m !== 'B'), `${kind}, ${surfacePrint || 'the Pattern'}, ${m}`);
  }
});

test('under a hand the fluid has each step as it comes, the row says it with two decimals, and the rest of the list makes way for the picture; the address is written once the hand lets go', () => {
  const r = rowOn();
  r.row.sync();
  assert.deepEqual([r.range.value, r.out()], ['0.8', '0.80']);
  r.fire('pointerdown');
  assert.deepEqual(r.told, [['the rest makes way', true, 'print-nozzle']], 'before the slider has moved');
  for (const v of [1, 0.45, 0.2]) { r.to(v); assert.deepEqual([r.fluid.size, r.range.value, r.out()], [v, String(v), v.toFixed(2)]); }
  assert.deepEqual([r.heard('touch').length, r.heard('address').length], [3, 0]);
  r.fire('change');
  assert.equal(r.told.at(-1), 'address');
  assert.equal(r.sizes.length, 3, 'and letting go sets nothing anew');
});

test('the log hears of a slide once, as the hand lets go, with the size before it and the one after; and of one that comes back to where it began, or of a press that moves nothing, it hears nothing', () => {
  const r = rowOn(), log = () => r.heard('nozzle').map(([, ...size]) => size);
  for (let i = 0; i < 100; i++) r.to(1 - 0.008 * i);
  assert.deepEqual(log(), [], 'none for a hundred inputs');
  r.fire('change');
  assert.deepEqual(log(), [[0.8, 0.2]]);
  r.to(0.6); r.to(0.2); r.fire('change'); r.fire('pointerdown'); r.fire('change');
  assert.equal(log().length, 1);
  // (a key moves it by a step and lets go at once)
  for (const v of [0.25, 0.3]) { r.to(v); r.fire('change'); }
  assert.deepEqual(log().slice(1), [[0.2, 0.25], [0.25, 0.3]]);
  // (and an episode has it as an event of its own, both sizes in it)
  assert.deepEqual(formatUiEventStep('nozzle', { from: 1, to: 0.2 }, 5000, 1000), { op: 'nozzle', t: 4000, dt: 0, from: 1, to: 0.2 });
});

test('two fingers on a trackpad slide it, from anywhere over the row, and that is one entry of the log too, once they are still', () => {
  const r = rowOn();
  r.row.sync();
  const wheel = (deltaX) => r.els['print-nozzle'].dispatchEvent(Object.assign(new Event('wheel', { cancelable: true }), { deltaX, deltaY: 0, deltaMode: 0, ctrlKey: false }));
  // (180 px are the way from one end to the other: 120 of them are two thirds of it)
  for (let i = 0; i < 30; i++) wheel(4);
  assert.deepEqual([r.fluid.size, r.out()], [0.2, '0.20']);
  assert.deepEqual(r.heard('the rest makes way')[0], ['the rest makes way', true, 'print-nozzle']);
  assert.deepEqual([r.heard('nozzle'), r.heard('address'), r.heard('the fingers rest')], [[], [], []]);
  clock.tick(260);
  assert.deepEqual([r.heard('nozzle'), r.heard('address'), r.heard('the fingers rest')], [[['nozzle', 0.8, 0.2]], ['address'], [['the fingers rest']]]);
});

test('set by the page\'s own object it is what the row shows and the address says, held to the slider\'s steps; and no size at all is the one that the page opens with', () => {
  const r = rowOn();
  for (const [v, size] of [[0.2, 0.2], ['0.35', 0.35], [0.23, 0.25], [7, 1], [0, 0.1], [0.5, 0.5], [null, 0.8], [0.5, 0.5], ['none', 0.8]]) {
    r.told.length = 0;
    assert.equal(r.row.setNozzle(v), size, String(v));
    assert.deepEqual([r.range.value, r.out(), r.told], [String(size), size.toFixed(2), ['touch']], String(v));
  }
  // (a page with no fluid yet shows the size that it opens with)
  const none = rowOn(); none.fluid.getNozzle = undefined; none.row.sync();
  assert.equal(none.out(), '0.80');
});

test('an address says the size where it is another than the page opens with, under the Jets alone, and has it back at every step of the slider; what is no number says nothing', () => {
  const m = makeModel(parseSignature('3333')), viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) }), eye = { az: 0, el: 0, zoom: 1, roll: 0 };
  const page = { m, viewOf, fresh: {}, L: build(viewOf()), chartKind: 'disc', marksOn: false, marksDefault: false, jetsLook: 'glow', jetsViscosity: 0.5, tc: 'c3.0.1.2', patZoom: 1, stageView: eye, eye0: eye, sel: [], mainTab: 'pattern', defaultTabOf: () => 'pattern', decomposing: false };
  const words = (jetsNozzle, kind = 'jets') => fullAddress({ ...page, print: { kind, theta: [] }, jetsNozzle }), look = (a) => lookOf('#' + a, m, { prints: PRINTS, eye0: eye, flatChartOf: () => null, defaultTabOf: () => 'pattern' }).nozzle;
  for (const size of SIZES) {
    const a = words(size), said = new URLSearchParams(a).get('nozzle');
    assert.equal(said, size === JETS_NOZZLE ? null : String(size));
    assert.equal(look(a), size === JETS_NOZZLE ? null : size, a);
  }
  assert.match(words(0.2), /&print=jets&nozzle=0\.2&visc=0\.5&tc=c3\.0\.1\.2/, 'beside the viscosity');
  for (const kind of PRINTS.filter((k) => k !== 'jets')) assert.doesNotMatch(words(0.2, kind), /nozzle/, kind);
  for (const none of [undefined, null, NaN]) assert.doesNotMatch(words(none), /nozzle/);
  // what somebody types is held to the slider's ends and steps
  for (const [said, size] of [['0.2', 0.2], ['0.23', 0.25], ['5', 1], ['1', 1], ['0', 0.1], ['-3', 0.1], ['', null], ['%20', null], ['small', null], ['NaN', null], ['Infinity', null]]) assert.equal(look(`k=3333&print=jets&nozzle=${said}`), size, `nozzle=${said}`);
  assert.equal(look('k=3333&print=jets'), null);
});
