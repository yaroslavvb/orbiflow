// The viscosity the Jets open with (his note of Fri 11 Dec 2026, 11:47: "make the default viscosity 50% higher"): one
// number, and everything that knows a default has it from there.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JETS_VISCOSITY } from '../src/viscosity.js';
import { JET_LOOKS, JET_ENGINE } from '../src/jets.js';
import { createFluidLoop } from '../src/fluid-loop.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { makeModel, parseSignature, piecesOf, cutsOf } from '../src/model.js';
import { build } from '../src/figure.js';
import { resetFlags } from '../src/flags.js';
import { createProxyMockGl } from './_gl-mock.js';
import { pageSrc } from './support/page-src.js';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

/** The Jets' loop on a page that draws nothing; `told` is every tuning it gives the fluid. */
function jetsLoop(sig) {
  const gl = createProxyMockGl();
  const canvas = { style: {}, width: 0, height: 0, setAttribute() {}, getAttribute() {}, addEventListener() {}, getContext: (kind) => (kind === 'webgl2' ? gl : null) };
  const before = globalThis.document;
  globalThis.document = { createElement: () => canvas };
  const m = makeModel(parseSignature(sig)), state = { print: 'jets' };
  const loop = createFluidLoop({
    canvas: { parentElement: { insertBefore() {} }, setAttribute() {} }, getModel: () => m, getPrintKind: () => state.print, getChartKind: () => 'disc',
    getUhpAngle: () => 0, isDark: () => true, isShown2: () => true, isDecomposing: () => false, request: () => {},
    getDisc: () => ({ rect: () => ({ width: 800, height: 600 }), stop: () => {}, paintView: () => ({ W: 800, H: 600, targetPx: 20, originScale: 200 }) }),
  });
  const told = [], fluid = loop.gl, setTuning = fluid.setTuning;
  fluid.setTuning = (t) => { told.push({ ...t }); return setTuning.call(fluid, t); };
  return { loop, state, told, restore() { if (before === undefined) delete globalThis.document; else globalThis.document = before; } };
}

test('the viscosity opens at 0.75, half as much again as the 0.5 it was, on a step of the slider', () => {
  assert.equal(JETS_VISCOSITY, 0.75);
  assert.equal(JETS_VISCOSITY, 1.5 * 0.5);
  assert.ok(Math.abs(JETS_VISCOSITY / 0.05 - Math.round(JETS_VISCOSITY / 0.05)) < 1e-9, 'a place the slider can stand at');
});

test('both looks of the Jets, the engine as it starts, the slider and the address have it from the one number', () => {
  assert.equal(JET_LOOKS.fill.viscosity, JETS_VISCOSITY);
  assert.equal(JET_LOOKS.glow.viscosity, JETS_VISCOSITY);
  assert.equal(JET_ENGINE.viscosity, JETS_VISCOSITY);
  const html = read('src/page.template.html');
  assert.match(html, /<input type="range" id="visc-range" min="0" max="1" step="0\.05" value="0\.75" aria-label="Jets viscosity">/);
  assert.match(html, /<output class="print-visc-out" id="visc-out" for="visc-range">0\.75<\/output>/);
  // an address says visc= only where the slider stands elsewhere, to three places, under the Jets alone; and reads it back
  const m = makeModel(parseSignature('3333'));
  const viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  const base = {
    m, viewOf, fresh: { key: '', v: '', g: '' }, L: build(viewOf()), chartKind: 'disc', sphereChart: 'globe', activeEuclidChart: 'plane',
    opensIn: () => 'plane', print: { kind: 'jets', theta: [0, 0, 0, 0] }, marksOn: false, marksDefault: false,
    jetsLook: 'glow', jetsViscosity: JETS_VISCOSITY, jetsMultiscale: false, patZoom: 1, stageView: { az: 0, el: 0, zoom: 1, roll: 0 }, eye0: { az: 0, el: 0, zoom: 1, roll: 0 },
    sel: [], mainTab: 'pattern', defaultTabOf: () => 'pattern', decomposing: false, aboutToken: '', toyAsked: false, toy: false,
    zipPos: null, unfPos: null, playPath: null, isPlayingGo: false,
  };
  const visc = (a) => { const hit = /(?:^|[#&?])visc=([^&]*)/.exec(a); return hit ? hit[1] : null; };
  const opts = { prints: ['jets', 'chain'], eye0: { az: 0, el: 0, zoom: 1, roll: 0 }, flatChartOf: () => 'plane', clampPatZoom: (z) => z, defaultTabOf: () => 'pattern' };
  for (const v of [JETS_VISCOSITY, JETS_VISCOSITY + 4.9e-4, JETS_VISCOSITY - 4.9e-4]) assert.equal(visc(fullAddress({ ...base, jetsViscosity: v })), null, `the slider where it opens (${v}): no visc=`);
  for (const [v, says] of [[0.25, '0.25'], [0.5, '0.5'], [1, '1'], [0, '0'], [JETS_VISCOSITY + 6e-4, '0.751'], [JETS_VISCOSITY - 6e-4, '0.749']]) {
    const a = fullAddress({ ...base, jetsViscosity: v });
    assert.equal(visc(a), says, `the slider at ${v}: visc=${says}`);
    assert.equal(lookOf('#' + a.replace(/^#/, ''), m, opts).visc, Number(says), `and read back (${a})`);
  }
  assert.equal(visc(fullAddress({ ...base, jetsViscosity: NaN })), null, 'no number, nothing said');
  assert.equal(visc(fullAddress({ ...base, print: { kind: 'chain', theta: [0, 0, 0, 0] }, jetsViscosity: 0.25 })), null, 'another print says nothing of it');
  // the loop opens with it, falls back to it, and tells the fluid it: it holds no 0.5 of its own
  const j = jetsLoop('*632');
  try {
    resetFlags();
    assert.equal(j.loop.getViscosity(), JETS_VISCOSITY, 'the loop opens with it');
    assert.equal(j.loop.state().viscosity, JETS_VISCOSITY, 'and its state says so');
    j.loop.applyOnLoad();
    assert.ok(j.told.length >= 1 && j.told.every((t) => t.viscosity === JETS_VISCOSITY), 'the fluid is told it from the first');
    for (const print of ['jets', 'fluid']) {
      j.state.print = print; j.loop.applyOnPrintChange();
      for (const not of [undefined, NaN, 'x', null, Infinity]) {
        j.loop.setViscosity(0.3);
        j.told.length = 0;
        assert.equal(j.loop.setViscosity(not), JETS_VISCOSITY, `${print}: told no number (${String(not)}), the loop falls back to it`);
        assert.ok(j.loop.getViscosity() === JETS_VISCOSITY && JET_ENGINE.viscosity === JETS_VISCOSITY, `${print}: and keeps it`);
        assert.ok(j.told.length >= 1 && j.told.every((t) => t.viscosity === JETS_VISCOSITY), `${print}: and tells the fluid it`);
      }
    }
  } finally {
    j.restore();
    resetFlags();
  }
  for (const [f, src] of [['src/page-ui-input.js', read('src/page-ui-input.js')], ['src/page.js', pageSrc()]]) {
    assert.match(src, /import \{ JETS_VISCOSITY \} from '\.\/viscosity\.js';/, f);
    assert.doesNotMatch(src, /[Vv]iscosity = 0\.5;|: 0\.5, \{ syncAddr/, f + ' holds no 0.5 of its own');
  }
});
