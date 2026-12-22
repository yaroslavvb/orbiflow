import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { chartGeom } from '../src/chart.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { registerApi, extendApi, getApi } from '../src/api.js';
import { makeModel, parseSignature, piecesOf, cutsOf } from '../src/model.js';
import { build } from '../src/figure-layout.js';
import { pageSrc, uiSrc, loopSrc } from './support/page-src.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('page.js defaults dark mode everywhere while honoring explicit theme=light override', () => {
  const pageHtml = fs.readFileSync(path.join(ROOT, 'src/page.template.html'), 'utf8');
  const pageJs = pageSrc() + '\n' + uiSrc() + '\n' + ['page-loop.js', 'page-fidelity.js', 'page-api.js']
    .map((f) => fs.readFileSync(path.join(ROOT, 'src', f), 'utf8')).join('\n');

  assert.match(pageHtml, /<html[^>]*\bdata-theme="dark"/, 'page.template.html defaults dark before script runs');
  assert.match(pageJs, /const THEME_KEY = 'fn_theme_v1'/);
  assert.match(pageJs, /const FRAMED_ELSEWHERE = \(\(\) =>/);
  assert.match(pageJs, /else if \(FRAMED_ELSEWHERE\) rootEl\.dataset\.theme = 'dark';/);
  assert.match(pageJs, /rootEl\.dataset\.theme = kept === 'light' \? 'light' : 'dark';/);
  assert.match(pageJs, /theme: \(want\) =>/);
});

test('chart.test: zoomed-out UHP pins horizon at y0Base with zero bottom gap', () => {
  for (const [W, H] of [[1280, 800], [390, 844], [800, 600]]) {
    const g1 = chartGeom('uhp', W, H, 0, 1);
    const gOut = chartGeom('uhp', W, H, 0, 0.35);
    assert.ok(gOut.y0 >= g1.y0Base, `${W}x${H}: zoomed-out y0=${gOut.y0} >= y0Base=${g1.y0Base}`);
    assert.equal(gOut.y0, gOut.y0Base, `${W}x${H}: zoomed-out y0 pinned at y0Base`);
  }
});

test('page.template.html, page.js, api.js, and page-address.js wire Jets viscosity UI and persistence', () => {
  const pageHtml = fs.readFileSync(path.join(ROOT, 'src/page.template.html'), 'utf8');
  const pageCss = fs.readFileSync(path.join(ROOT, 'src/page.css'), 'utf8');
  const pageJs = pageSrc() + '\n' + uiSrc() + '\n' + loopSrc() + '\n' + ['page-fidelity.js', 'page-api.js']
    .map((f) => fs.readFileSync(path.join(ROOT, 'src', f), 'utf8')).join('\n');

  // Template slider markup
  assert.match(pageHtml, /id="print-visc"[^>]*hidden/);
  // (the slider opens at 0.75 since his note of Fri 11 Dec 2026, 11:47: "make the default viscosity 50% higher")
  assert.match(pageHtml, /id="visc-range"[^>]*min="0"[^>]*max="1"[^>]*step="0\.05"[^>]*value="0\.75"/);
  assert.match(pageCss, /\.print-visc\s*\{/);
  assert.match(pageCss, /\.print-visc input\[type="range"\]:focus-visible/);

  // Guarded fluid.setViscosity / getViscosity & API wiring
  assert.ok(pageJs.includes("typeof fluid.setViscosity === 'function'"));
  assert.ok(pageJs.includes("typeof fluid.getViscosity === 'function'"));
  assert.ok(pageJs.includes("extendApi('fluid'"));
  assert.ok(pageJs.includes('disc.setWhole(opensWhole ? ROSETTE_WHOLE : 0);'));

  // DRS hysteresis, dwell, and non-fluid rest recovery wiring
  assert.ok(pageJs.includes('const DRS_DWELL_MS = 260;'));
  assert.ok(pageJs.includes('lodGov.justRestored'));
  assert.ok(pageJs.includes('function stepLodDrsTier('));
  assert.ok(pageJs.includes('function sampleNonFluidFidelity('));
  assert.ok(pageJs.includes('fstate.drewNonFluid2'));

  // extendApi preserves callable orbiflow.fluid() while adding orbiflow.fluid.viscosity
  let cur = 0.5;
  registerApi({ fluid: () => ({ ok: true }) }, { override: true });
  extendApi('fluid', { viscosity: (v) => (v === undefined ? cur : (cur = v)) }, { override: true });
  const api = getApi();
  assert.deepEqual(api.fluid(), { ok: true });
  assert.equal(api.fluid.viscosity(), 0.5);
  assert.equal(api.fluid.viscosity(0.25), 0.25);
  assert.equal(api.fluid.viscosity(), 0.25);
});

test('addresses preserve a held print independently of Play', () => {
  const m = makeModel(parseSignature('532'));
  const viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  const opts = {
    prints: ['clocks', 'waves', 'jets', 'fluid', 'chain'], defaultTabOf: () => 'pattern',
    eye0: { az: 0, el: 0, zoom: 1, roll: 0 }, clampPatZoom: z => z,
  };
  const state = {
    ...opts, m, viewOf, fresh: {}, L: build(viewOf()), sphereChart: 'globe',
    stageView: opts.eye0, patZoom: 1, sel: [], mainTab: 'pattern', decomposing: false,
  };
  for (const kind of opts.prints) {
    const print = { kind, theta: [] };
    const read = flags => lookOf(fullAddress({ ...state, print, ...flags }), m, opts);
    assert.equal(read({}).printPaused, false);
    assert.equal(read({ printPaused: true }).printPaused, true);
    for (const printTime of [0, 1.234567890123]) {
      const held = read({ printPaused: true, printTime });
      assert.equal(held.printTime, ['clocks', 'waves'].includes(kind) ? printTime : null);
    }
    const playing = read({ printPaused: true, printTime: 1, isPlayingGo: true });
    assert.equal(playing.printPaused, true);
    assert.equal(playing.printTime, ['clocks', 'waves'].includes(kind) ? 1 : null);
    assert.equal(playing.go, true);
    assert.equal(lookOf('#k=532&play=1&paused=1', m, opts).printPaused, true);
    assert.equal(lookOf('#k=532&play=1&paused=1', m, opts).go, true);
  }
  for (const time of ['', '-1', 'NaN', 'Infinity']) {
    assert.equal(lookOf('#k=532&print=clocks&paused=1&time=' + time, m, opts).printTime, null);
  }
});

test('page.template.html, page.css, and page-ui-input.js wire #anim-pause inside .stage-tools', () => {
  const pageHtml = fs.readFileSync(path.join(ROOT, 'src/page.template.html'), 'utf8');
  const pageCss = fs.readFileSync(path.join(ROOT, 'src/page.css'), 'utf8');
  const pageJs = pageSrc() + '\n' + uiSrc() + '\n' + ['play-controller.js', 'page-api.js']
    .map((f) => fs.readFileSync(path.join(ROOT, 'src', f), 'utf8')).join('\n');

  assert.match(pageHtml, /class="stage-tools"[^>]*id="stage-tools"/);
  assert.match(pageHtml, /id="anim-pause"[^>]*aria-pressed="false"[^>]*hidden/);
  assert.match(pageCss, /\.stage-tools\s*\{/);
  assert.match(pageCss, /\.btn-icon\.on-stage\.anim-pause\b/);
  assert.ok(pageJs.includes("getAnimPauseBtn: () => $('anim-pause')"));
  assert.ok(pageJs.includes('play.togglePrintPaused()'));
  assert.ok(pageJs.includes("owner !== $('anim-pause')"));
});

test('page-address persists non-default Jets viscosity as visc=... and omits the default, 0.75', () => {
  const m = makeModel(parseSignature('3333'));
  const viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  const baseState = {
    m,
    viewOf,
    fresh: { key: '', v: '', g: '' },
    L: build(viewOf()),
    chartKind: 'disc',
    sphereChart: 'globe',
    activeEuclidChart: 'plane',
    opensIn: () => 'plane',
    print: { kind: 'jets', theta: [0, 0, 0, 0] },
    marksOn: false,
    marksDefault: false,
    jetsLook: 'glow',
    jetsViscosity: 0.75,
    patZoom: 1,
    stageView: { az: 0, el: 0, zoom: 1, roll: 0 },
    eye0: { az: 0, el: 0, zoom: 1, roll: 0 },
    sel: [],
    mainTab: 'pattern',
    defaultTabOf: () => 'pattern',
    decomposing: false,
    aboutToken: '',
    toyAsked: false,
    toy: false,
    zipPos: null,
    unfPos: null,
    playPath: null,
    isPlayingGo: false,
  };

  // The default, 0.75, is omitted; the 0.5 it was until Fri 11 Dec 2026 is said
  const addrDefault = fullAddress(baseState);
  assert.equal(/(^|&)visc=/.test(addrDefault), false, `default 0.75 omitted: ${addrDefault}`);
  assert.match(fullAddress({ ...baseState, jetsViscosity: 0.5 }), /(^|&)visc=0\.5(&|$)/);

  // Non-default 0.25 persisted
  const addrCustom = fullAddress({ ...baseState, jetsViscosity: 0.25 });
  assert.match(addrCustom, /(^|&)visc=0\.25(&|$)/, `custom visc persisted: ${addrCustom}`);

  // Non-jets print omits visc
  const addrChain = fullAddress({ ...baseState, print: { kind: 'chain', theta: [0, 0, 0, 0] }, jetsViscosity: 0.25 });
  assert.equal(/(^|&)visc=/.test(addrChain), false, `non-jets omits visc: ${addrChain}`);

  // lookOf parses and clamps visc
  const lookOpts = {
    prints: ['jets', 'chain'],
    eye0: { az: 0, el: 0, zoom: 1, roll: 0 },
    flatChartOf: () => 'plane',
    clampPatZoom: (z) => z,
    defaultTabOf: () => 'pattern',
  };
  assert.equal(lookOf('#k=3333&print=jets&visc=0.25', m, lookOpts).visc, 0.25);
  assert.equal(lookOf('#k=3333&print=jets&visc=2.5', m, lookOpts).visc, 1);
  assert.equal(lookOf('#k=3333&print=jets&visc=-1', m, lookOpts).visc, 0);
  assert.equal(lookOf('#k=3333&print=jets', m, lookOpts).visc, null);
});
