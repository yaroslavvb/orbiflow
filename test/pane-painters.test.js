// The pane's painters (src/pane-painters.js): the registry and the shape of a row; and the disc's own rows
// (src/disc.js, D.painters), one for each painter src/plan-pane.js ROWS names, each with the name, path and layer the
// table gives it. The painters' lane P2 (docs/reports/refactor/design/spec-painters.md, section 3, step 1) made each of
// D.draw's bodies and tries a row; that the pane draws as it did is the pane tape's proof (tools/pane-tape.mjs --base),
// and these tests hold the registry and the table the walk reads.

import test from 'node:test';
import assert from 'node:assert/strict';

import { createPainters, checkRow, ROW_FIELDS, PATHS, LAYERS } from '../src/pane-painters.js';
import { ROWS } from '../src/plan-pane.js';
import { programsOfScene } from '../src/chain-gl-layers.js';
import { featuresOf, makeModel, parseSignature } from '../src/model.js';
import { makeEmptyScene, rimsMapToCollar } from '../src/page-scene.js';
import { LIT_INK, LIT_RIM } from '../src/marks.js';
import { rims, scene } from '../src/pattern.js';
import { sceneByFeature } from '../src/scene-by-feature.js';
import { SPHERE_CHARTS } from '../src/sphere-chart.js';

const row = (name, more = {}) => ({ name, path: '2d', layer: 'c2', caps: () => true, draw: () => true, drew: null, warm: null, release: null, ...more });

test('a row is whole: eight fields, a path the telemetry keeps, a layer, its caps and draw functions, the rest a function or null', () => {
  assert.deepEqual(ROW_FIELDS, ['name', 'path', 'layer', 'caps', 'draw', 'drew', 'warm', 'release']);
  assert.deepEqual(checkRow(row('a')), []);
  assert.deepEqual(checkRow(row('a', { drew: () => null, warm: () => true, release: () => {} })), []);
  for (const [why, r, re] of [
    ['not a record', null, /a record/],
    ['a list', [], /a record/],
    ['no name', row(''), /has a name/],
    ['a path nobody keeps', row('a', { path: 'chain' }), /path chain is none of/],
    ['no path', row('a', { path: undefined }), /path undefined/],
    ['a layer of no canvas', row('a', { layer: 'top' }), /layer top is none of/],
    ['caps not a function', row('a', { caps: true }), /caps is a function/],
    ['no draw', row('a', { draw: undefined }), /draw is a function/],
    ['drew neither', row('a', { drew: {} }), /drew is a function or null/],
    ['warm left out', row('a', { warm: undefined }), /warm is a function or null/],
    ['a field no row has', row('a', { why: 'x' }), /no row has a field why/],
  ]) assert.match(checkRow(r).join(' | '), re, why);
  assert.ok(PATHS.includes('2d') && PATHS.includes('reproj') && PATHS.length === 6);
  assert.deepEqual(LAYERS, ['c2', 'gl', 'under']);
});

test('the registry adds whole rows under names of their own, gives each back by its name, and lists them in the order they came', () => {
  const P = createPainters();
  const a = P.add(row('a')), b = P.add(row('b', { path: 'chain-gl', layer: 'gl' }));
  assert.equal(P.get('a'), a);
  assert.equal(P.get('b'), b);
  assert.deepEqual(P.list().map((r) => r.name), ['a', 'b']);
  assert.throws(() => P.add(row('a')), /a row a is there already/);
  assert.throws(() => P.add(row('c', { layer: 'top' })), /layer top/);
  assert.throws(() => P.get('c'), /no row c/);
  assert.deepEqual(P.list().map((r) => r.name), ['a', 'b'], 'a refused row is not added');
  // (each registry is its own)
  assert.throws(() => createPainters().get('a'), /no row a/);
});

test('ROWS names each painter once, with the path the telemetry keeps for it and the canvas it draws on', () => {
  assert.ok(Object.isFrozen(ROWS) && Object.values(ROWS).every(Object.isFrozen));
  assert.deepEqual(Object.keys(ROWS), ['bad', 'sphere-2d', '2d', 'flat-2d', 'pool', 'sphere-gl', 'folding', 'strands-gl', 'mesh', '2d-blur', 'reproject']);
  for (const [name, r] of Object.entries(ROWS)) {
    assert.equal(r.name, name);
    assert.deepEqual(Object.keys(r), ['name', 'path', 'layer']);
  }
  // (the words D.renderPath() answered before the rows, by the painter that drew: the telemetry and the meters keep them)
  const path = Object.fromEntries(Object.entries(ROWS).map(([k, r]) => [k, r.path]));
  assert.deepEqual(path, {
    bad: '2d', 'sphere-2d': '2d', '2d': '2d', 'flat-2d': '2d', pool: '2d',
    'sphere-gl': 'sphere-gl', folding: 'domain-gl', 'strands-gl': 'chain-gl', mesh: '2d-blur', '2d-blur': '2d-blur', reproject: 'reproj',
  });
  const layer = Object.fromEntries(Object.entries(ROWS).map(([k, r]) => [k, r.layer]));
  for (const k of ['bad', 'sphere-2d', '2d', 'flat-2d', 'pool']) assert.equal(layer[k], 'c2', k);
  for (const k of ['sphere-gl', 'folding', 'strands-gl', 'mesh', '2d-blur', 'reproject']) assert.equal(layer[k], 'gl', k);
});

// ---------------------------------------------------------------------------------------------------- the disc's rows

/** A WebGL2 stand-in that answers everything (chain-gl is made on it); a 2D context that answers everything. */
function makeGL() {
  let id = 1;
  const base = {
    getExtension: () => null, getSupportedExtensions: () => [], isContextLost: () => false, getError: () => 0,
    getParameter: () => 4096, getShaderParameter: () => true, getProgramParameter: () => true, getShaderInfoLog: () => '',
    getProgramInfoLog: () => '', checkFramebufferStatus: () => 0x8cd5, FRAMEBUFFER_COMPLETE: 0x8cd5,
  };
  return new Proxy(base, {
    get(t, k) {
      if (k in t) return t[k];
      if (typeof k !== 'string') return undefined;
      if (/^[A-Z][A-Z0-9_]*$/.test(k)) return 0x1000 + k.length;
      if (k.startsWith('create') || k === 'fenceSync') return () => ({ id: id++ });
      if (k === 'canvas') return undefined;
      return () => undefined;
    },
  });
}
const make2D = () => new Proxy({ measureText: (s) => ({ width: String(s || '').length * 7 }) }, { get: (t, k) => (k in t ? t[k] : typeof k === 'string' ? () => undefined : undefined), set: (t, k, v) => { t[k] = v; return true; } });
function makeCanvas(gl) {
  let ctx = null;
  return {
    width: 1800, height: 1400, style: {}, className: '', hidden: false,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 700 }),
    getContext: (t) => (t === '2d' ? (ctx || (ctx = make2D())) : t === 'webgl2' ? gl : null),
    addEventListener() {}, removeEventListener() {}, setAttribute() {}, remove() {}, setPointerCapture() {}, releasePointerCapture() {},
    parentElement: { insertBefore() {} },
  };
}
async function withDisc(t, gl) {
  const prev = { document: globalThis.document, window: globalThis.window, Path2D: globalThis.Path2D };
  t.after(() => { for (const [k, v] of Object.entries(prev)) { if (v === undefined) delete globalThis[k]; else globalThis[k] = v; } });
  globalThis.document = { createElement: () => makeCanvas(gl) };
  globalThis.window = { devicePixelRatio: 2, addEventListener() {}, matchMedia: () => ({ matches: false }), innerWidth: 900, innerHeight: 700 };
  globalThis.Path2D = class { moveTo() {} lineTo() {} arc() {} rect() {} closePath() {} };
  const { createDisc } = await import('../src/disc.js');
  return createDisc(makeCanvas(gl));
}

test('the disc has a row for each painter ROWS names, in its order, each whole and with the name, path and layer the table gives it', async (t) => {
  const D = await withDisc(t, makeGL());
  const rows = D.painters.list();
  assert.deepEqual(rows.map((r) => r.name), Object.keys(ROWS));
  for (const r of rows) {
    assert.deepEqual(checkRow(r), [], r.name);
    assert.equal(r.path, ROWS[r.name].path, r.name);
    assert.equal(r.layer, ROWS[r.name].layer, r.name);
    assert.equal(D.painters.get(r.name), r);
  }
  // (what each GL painter drew is what its engine says; the folding pass's, its last answer; the 2D painters', nothing)
  for (const name of ['bad', 'sphere-2d', '2d', 'flat-2d', 'pool']) assert.equal(D.painters.get(name).drew, null, name);
  for (const name of ['sphere-gl', 'folding', 'strands-gl', 'mesh', '2d-blur', 'reproject']) assert.equal(typeof D.painters.get(name).drew, 'function', name);
  // (the two warmers are the pane's own, the doors page-loop.js calls)
  assert.equal(D.painters.get('folding').warm, D.warmDomainGL);
  assert.equal(D.painters.get('sphere-gl').warm, D.warmSphereMarks);
  for (const r of rows) if (r.name !== 'folding' && r.name !== 'sphere-gl') assert.equal(r.warm, null, r.name);
  for (const r of rows) assert.equal(r.release, null, r.name);
});

test('a row says whether it can draw with no effect: the 2D painters always, the GL painters as chain-gl is ready', async (t) => {
  const D = await withDisc(t, makeGL());
  const chain = D.getChainGL();
  assert.ok(chain, 'chain-gl is made on the stand-in');
  const calls = [];
  for (const k of ['render', 'blurCanvas2D', 'renderSphere', 'reproject', 'setVisible', 'invalidateSharpAnchor', 'prepare2DTargets']) chain[k] = () => { calls.push(k); return true; };
  for (const ready of [false, true]) {
    chain.isReady = () => ready;
    for (const name of ['bad', 'sphere-2d', '2d', 'flat-2d', 'pool']) assert.equal(D.painters.get(name).caps(), true, name);
    for (const name of ['strands-gl', 'mesh', '2d-blur', 'reproject', 'sphere-gl']) assert.equal(D.painters.get(name).caps(), ready, `${name} ready ${ready}`);
    // (the folding pass is made the first time it is asked for, never by its caps)
    assert.equal(D.painters.get('folding').caps(), false, 'no folding pass before one is asked for');
  }
  assert.deepEqual(calls, [], 'caps tried nothing');
  assert.equal(D.domainGLStats(), null, 'and made no folding pass');
});

test('the globe lays the mark of the highlighted generator in the yellow of what is lit, in GL and on refusal in 2D, and in its own ink on the next draw', async (t) => {
  const D = await withDisc(t, makeGL());
  const chain = D.getChainGL();
  chain.isReady = () => true;
  chain.blurInfo = () => ({ blurActive: false });
  chain.setVisible = () => {};
  // The turn takes the fivefold cone away from the pole and the threefold cone to it.
  // Match in the canonical frame, applying the inverse turn only to the already turned scene.
  const sphereView = [0.8, 0, 0.6, 0, 1, 0, -0.6, 0, 0.8];
  const sphereCanonScene = { cones: [{ f: 0, order: 5, p: [0, 0, 1] }, { f: 1, order: 3, p: [-0.6, 0, 0.8] }] };
  const turned = { cones: [{ f: 0, order: 5, p: [0.6, 0, 0.8] }, { f: 1, order: 3, p: [0, 0, 1] }] };
  const omitGen = {
    omit: { kind: 'S', hasCentre: true, hasPoint: (p) => p[2] > 0.999 },
    fromMat: [0.8, 0, -0.6, 0, 1, 0, 0.6, 0, 0.8],
  };
  // With no collars or names, only the cone outlines close a path on the overlay: two for each mark, the line round it and its own.
  let outlines = 0;
  const g = D.canvas.getContext('2d'), inks = new Set(), told = (ctx) => Object.defineProperties(ctx, { fill: { value: () => { inks.add(ctx.fillStyle); } } });
  Object.defineProperties(told(g), {
    createRadialGradient: { value: () => ({ addColorStop() {} }) },
    closePath: { value: () => { outlines++; } },
  });
  for (const [label, scene, accepts] of [['canonical GL', null, true], ['turned GL', turned, true], ['GL refused', turned, false]]) {
    let tries = 0;
    chain.renderSphere = () => { tries++; return accepts; };
    const options = { kind: 'S', sphereChart: 'globe', sphereCanonScene, sphereView, scene, colors: [], collar: [] };
    for (const highlighted of [true, false]) {
      outlines = 0; inks.clear();
      D.draw(highlighted ? { ...options, omitGen } : options);
      assert.equal(D.renderPath(), accepts ? 'sphere-gl' : '2d', label);
      // (until Mon 28 Dec 2026 it was left out, and where its yellow copy was too small to be drawn there was nothing)
      assert.deepEqual([D.marksShown().cones, D.marksShown().lit], highlighted ? [1, 1] : [2, 0], label);
      assert.deepEqual(D.marks().n, { 3: 1, 5: 1 }, label);
      assert.equal(outlines, 4, label);
      assert.deepEqual([LIT_INK, LIT_RIM].map((ink) => inks.has(ink)), [highlighted, highlighted], label);
    }
    assert.equal(tries, 2, label);
  }
  // (and in every other chart of the ball, whose sheets keep what they have lifted from picture to picture, and Peirce's its marks on a canvas of their own)
  const { createElement } = document; document.createElement = (tag) => { const c = createElement(tag); told(c.getContext('2d')); return c; };
  for (const sphereChart of SPHERE_CHARTS) for (const [label, scene, accepts] of [['canonical GL', null, true], ['turned GL', turned, true], ['GL refused', turned, false]]) {
    chain.renderSphere = () => accepts;
    const options = { kind: 'S', sphereChart, sphereCanonScene, sphereView, scene, colors: [], collar: [], ink: '#e8e8ee', orders: [5, 3] };
    D.setChart(sphereChart);
    for (const highlighted of [true, false]) {
      inks.clear(); D.draw(highlighted ? { ...options, omitGen } : options);
      assert.deepEqual([D.marksShown().lit, inks.has(LIT_INK), inks.has('#e8e8ee')], [highlighted ? 1 : 0, highlighted, true], `${sphereChart}, ${label}, ${highlighted}`);
    }
  }
});

test('D.reprojectGL is the row reproject: the same answer, the path it keeps written where the picture moved', async (t) => {
  const D = await withDisc(t, makeGL());
  const chain = D.getChainGL();
  // (nothing drawn yet: nothing kept to move)
  assert.equal(D.reprojectGL({ reprojPsu: [1, 0, 0, 1], chart: 'disc' }), false);
  assert.equal(D.painters.get('reproject').draw({ reprojPsu: [1, 0, 0, 1], chart: 'disc' }), false);
  assert.equal(D.reprojectGL(), false, 'no options: the door\'s defaults');
  assert.equal(D.renderPath(), '2d');
  // (a picture kept on the GL canvas, its rim alone on #c2: chain-gl moves it, and the path is the row's)
  chain.isReady = () => true;
  chain.hasSharpAnchor = () => true;
  let moved = 0;
  chain.reproject = () => { moved++; return true; };
  chain.render = () => true;
  chain.blurInfo = () => ({ blurActive: false, drewCones: true, drewLines: true, drewSegs: true, drewOverlay: true });
  chain.setVisible = () => {};
  D.draw({
    kind: 'H', chart: 'disc', colors: ['#345'], names: null, collar: [Object.assign([Object.assign([], { look: 'mail' })], { strands: true })],
    scene: { cones: [{ f: 0, p: [0, 0, 1] }], lines: [], segs: [], glides: [], rims: [] }, useDomainGL: false, rest: true,
  });
  assert.equal(D.renderPath(), ROWS['strands-gl'].path, 'chain-gl drew the strands');
  assert.equal(D.canReprojectGL(), true, '#c2 holds the rim alone');
  assert.equal(D.reprojectGL({ reprojPsu: [1, 0, 0, 1], chart: 'disc' }), true);
  assert.equal(moved, 1);
  assert.equal(D.renderPath(), ROWS.reproject.path);
});

// (By the foot of the half-plane the strands lay their picture as the folding painter has it, which a hand brings: chain-gl-rim.js, smallOf. Over ooo a hand brings none, and until the night of Wed 30 Dec 2026, before it was live, its smallest copies went all the same)
test('at the foot of the half-plane the strands lay their smallest copies as light where the folding painter takes the picture over, and lay them all where the cell is too large for that one; over a slider\'s way what was so before it holds', async (t) => {
  const gl = makeGL(); let small = [];
  gl.getProgramParameter = (_, what) => (what === gl.ACTIVE_UNIFORMS ? 1 : true); gl.getActiveUniform = () => ({ name: 'uSmall', size: 1 }); gl.getUniformLocation = (_, name) => name;
  gl.uniform4f = (at, ...v) => { if (at === 'uSmall') small.push(v); };
  const D = await withDisc(t, gl), draw = (sig, more = {}) => {
    const model = makeModel(parseSignature(sig)), feats = featuresOf(model), collar = rimsMapToCollar(rims(model, Object.fromEntries(feats.map((f) => [f.key, 0]))), feats);
    small = []; D.kind = 'H'; D.setChart(more.chart ?? 'uhp', 0);
    D.draw({ kind: 'H', model, colors: feats.map((f) => f.color), names: null, collar, scene: makeEmptyScene('H'), useDomainGL: false, rest: true, ...more });
    assert.deepEqual([D.renderPath(), small.length > 0], [ROWS['strands-gl'].path, true]);
    return small.some((law) => law.some((v) => v > 0));
  };
  draw('3333');   // (with it the folding painter is made, which knows how large its picture of a cell is)
  D.prepareGL();
  assert.deepEqual([draw('3333'), draw('ooo'), draw('ooo', { rest: false }), draw('3333'), draw('3333', { chart: 'band' }), draw('3333', { chart: 'disc' })], [true, false, false, true, false, false]);
  // (a slider makes another surface at each step, and nobody works out its cell for this)
  draw('ooo'); assert.equal(draw('3333', { sliding: true }), false); assert.equal(draw('3333'), true); assert.equal(draw('ooo', { sliding: true }), true);
});

// (a finer part of what the open tile wears goes by it: torus-print.js, paintParts)
test('the disc says how far out the strands\' last picture has its print whole: they let go of it over the last 0.65 of their list', async (t) => {
  const D = await withDisc(t, makeGL()), chain = D.getChainGL(), sc = { cones: [{ f: 0, p: [0, 0, 1] }], lines: [], segs: [], glides: [], rims: [] };
  Object.assign(chain, { isReady: () => true, render: () => true, setVisible() {}, blurInfo: () => ({ blurActive: false, drewCones: true, drewLines: true, drewSegs: true, drewOverlay: true }) });
  const draw = (sceneR) => { D.draw({ kind: 'H', chart: 'disc', colors: ['#345'], names: null, collar: [Object.assign([Object.assign([], { look: 'mail' })], { strands: true })], scene: sc, useDomainGL: false, rest: true, sceneR }); return D.wholeTo(); };
  assert.equal(draw(5), 4.35); assert.equal(D.renderPath(), ROWS['strands-gl'].path); assert.equal(draw(2.4), Infinity, 'a list so short has no such end'); assert.equal(draw(undefined), Infinity);
});

// (Until Tue 22 Dec 2026 the two rows that hand a finished picture to chain-gl's shutter did not say that the picture stood in the deep
// camera, past 16 times. That camera has no shutter; it was exposed along the plain disc's way instead, and under a hand a deep picture
// of the Clocks was smeared across the way it went.)
// (Since Thu 24 Dec 2026 the row that paints the picture itself is not come to there: the shutter says first that it stays shut.)
test('past 16 times the pane hands the shutter the deep camera, with a print\'s own mesh and when it asks whether it opens; it stays shut, and the picture is painted sharp, on the pane\'s own canvas', async (t) => {
  const D = await withDisc(t, makeGL()), chain = D.getChainGL(), asked = [];
  Object.assign(chain, { isReady: () => true, setVisible() {}, prepare2DTargets() {}, blurInfo: () => ({ blurActive: false }) });
  chain.blurCanvas2D = (a) => { asked.push([a.paintMesh ? 'mesh' : '2d-blur', a.deep ?? null]); return !a.deep; };
  chain.opens2D = (a) => { asked.push(['opens', a.deep ?? null]); return !a.deep; };
  D.kind = 'H'; D.setChart('disc', 0);
  const deep = { chartId: 0, mode: 1, nx: 0, ny: 1, h0Px: 500, kap: 1e-4, logZ: Math.log(20), vRefPx: 400, logScalePx: 6, scalePx: 400 };
  let painted = 0;
  const draw = () => {
    asked.length = 0;
    D.draw({ kind: 'H', chart: 'disc', colors: ['#345'], names: null, collar: [], scene: { cones: [], lines: [], segs: [], glides: [], rims: [] }, useDomainGL: false,
      fluid: true, underPaint() { painted++; }, underMesh: () => true, motion: { kind: 'H', X: { k: 0, br: 2, bi: 0 }, open: 1 / 60, frameT: 1 / 60, passes: 2, taps: 12 } });
    return D.renderPath();
  };
  assert.equal(draw(), ROWS.mesh.path);
  assert.deepEqual(asked, [['mesh', null]]);
  // (as it goes with this pane, whose disc is smaller: hyp-deep-zoom.js, deepInPane)
  D.setDeep(deep); const held = D.deep(), smaller = D.RpxBase() * Math.exp(deep.logZ) * deep.kap;
  assert.ok(smaller < 1 && Math.abs(held.h0Px / deep.h0Px / smaller - 1) < 1e-9 && held.logZ === deep.logZ, `${smaller}: ${held.h0Px} px`);
  // (the picture on the way there has a part of the hand's step in each of two cameras: no shutter is asked for it)
  assert.equal(draw(), ROWS['2d'].path);
  assert.deepEqual(asked, []);
  assert.equal(draw(), ROWS['2d'].path);
  assert.deepEqual(asked, [['mesh', held], ['opens', held]]);
  assert.equal(painted, 0, 'nothing is painted for a shutter that stays shut');
});

// (QUEUE.md, item 65. The canvas laid the shade over the exposed picture itself until Tue 29 Dec 2026, by a law of its own)
test('the pane asks the shutter for the ball\'s shade over what the canvas has painted on Riemann\'s sphere, a drawing\'s ground not among it, and never on the projective chart, whose disc is no ball', async (t) => {
  const D = await withDisc(t, makeGL()), chain = D.getChainGL(), asked = [];
  Object.assign(chain, { isReady: () => true, setVisible() {}, prepare2DTargets() {}, blurInfo: () => ({ blurActive: false }), opens2D: () => true, blurCanvas2D: (a) => { asked.push([a.euclidChart, !!a.shade]); return true; } });
  D.kind = 'E'; D.setEuclidSubtype('wallpaper');
  for (const chart of ['riemann', 'proj']) for (const drawing of [false, true]) {
    D.setChart(chart);
    D.draw({ kind: 'E', chart, colors: ['#345'], names: null, collar: [], marks: false, scene: { cones: [], lines: [], segs: [], glides: [], rims: [] }, useDomainGL: false, ...(drawing && { fluid: true, underPaint() {}, underLent: true }),
      motion: { kind: 'E', X: { k: 0, br: 2, bi: 0 }, open: 1 / 60, step: 1 / 60, frameT: 1 / 60, passes: 2, taps: 12 } });
  }
  assert.deepEqual(asked, [['riemann', true], ['riemann', false], ['proj', false], ['proj', false]]);
});

// His ask of Wed 23 Dec 2026, 12:40: "problems with rendering speed, drops in frames, hitches". The globe's programs are made warm while a picture rests, by a
// pixel that is drawn on the canvas itself, and a canvas keeps nothing of a picture that has been shown: the pattern was gone from the screen until it was drawn
// again, 40 to 135 ms later where Chrome draws in software, once in a visit (3333 typed over a flat symbol in the half-plane).
test('a picture that rests is on its canvas still after the globe is made warm there', async (t) => {
  const gl = makeGL(), drawn = []; let into = null, cut = false;
  gl.bindFramebuffer = (_, to) => { into = to; };
  gl.enable = (what) => { if (what === gl.SCISSOR_TEST) cut = true; };
  gl.disable = (what) => { if (what === gl.SCISSOR_TEST) cut = false; };
  gl.drawArrays = gl.drawArraysInstanced = () => { if (!into) drawn.push(cut ? 'a pixel' : 'the picture'); };
  const D = await withDisc(t, gl), take = () => drawn.splice(0).filter((x, i, all) => x !== all[i - 1]);
  D.draw({
    kind: 'H', chart: 'disc', colors: ['#345'], names: null, collar: [Object.assign([Object.assign([], { look: 'mail' })], { strands: true })],
    scene: { cones: [{ f: 0, p: [0, 0, 1] }], lines: [], segs: [], glides: [], rims: [] }, useDomainGL: false, rest: true,
  });
  assert.equal(D.renderPath(), ROWS['strands-gl'].path);
  assert.equal(take().at(-1), 'the picture');
  D.prepareGLTargets();
  // (what is made ahead is drawn on a canvas of its own, or in a small picture that nobody sees)
  assert.deepEqual(take(), [], 'what is made ahead is drawn elsewhere');
  D.prepareGLTargets();
  assert.deepEqual(take(), [], 'once: at the next rest nothing is drawn');
});

// The same ask. At the first rest of a view what its first move draws with is made (chain-gl.js, prepareShutter): each kind of surface and chart that has come up says which shutter that is.
test('at the first rest of a view the pane has the shutter of the chart that is up made, and on a round flat chart that one\'s own', async (t) => {
  const D = await withDisc(t, makeGL()), chain = D.getChainGL(), asked = [];
  Object.assign(chain, { prepareShutter: (...a) => { asked.push(a); }, prepareChartShutter: () => { asked.push('round'); } });
  D.kind = 'H';
  for (const chart of ['disc', 'klein']) { D.setChart(chart, 0); D.prepareGLTargets(); }
  D.kind = 'E'; D.euclidChart = 'plane'; D.prepareGLTargets();
  D.euclidChart = 'riemann'; D.prepareGLTargets();
  assert.deepEqual([asked[0], asked[1], asked[2][0], asked[3], asked.length], [['H', 'disc'], ['H', 'klein'], 'E', 'round', 4]);
});

// Found on Mon 28 Dec 2026 by the browser's checks, before it went live: a picture that the folding painter has comes without its scene, so nobody told the strands' painter of the funnels, the cusps and the marks that it draws the same print
// with, from the zoom on at which the two change places. The 2D canvas had the first such zoom of a visit for some pictures, and it has other edges: 33 % of white in a cell of 23f's Pebbles. The class: every kind of end and of mark.
test('a picture that the folding painter has tells of all that the strands\' painter draws the same print with', async (t) => {
  const D = await withDisc(t, makeGL()), chain = D.getChainGL(), folding = D.painters.get('folding'), there = folding.caps; let told = null;
  Object.assign(chain, { isInitialized: () => false, foresee: (x) => { told = x; } });
  t.after(() => { folding.caps = there; });
  const strip = (look, more) => Object.assign([[0, 0, 1], [0.2, 0, Math.hypot(1, 0.2)], [0, 0.2, Math.hypot(1, 0.2)]], { look, ...more }), collar = [Object.assign([strip('mail'), strip('fill', { cuspE: 1 })], { strands: true })];
  const names = (x) => [...programsOfScene(x)].sort();
  const tell = (m, chart, scene, { isThere = true, ...more } = {}) => {
    folding.caps = () => isThere; told = null; D.kind = m.kind; if (m.kind === 'H') D.setChart(chart, 0);
    try { D.draw({ kind: m.kind, chart, colors: ['#345'], names: null, collar, scene, model: m, useDomainGL: false, rest: true, print: 'pebbles', ...more }); } catch { /* (a card that does nothing: what the pane told of came before) */ }
    return names(told);
  };
  let asked = 0; const ends = new Set();
  for (const sig of ['23∞', '*23∞', '22*∞', '23f', '3f*', '*|*|*', '*2|*3', '∞∞∞', '∞ff', 'o∞', '*2223', '237', 'oo', 'o**', '2222', '*442', '3*3', 'xx', '**']) {
    const m = makeModel(parseSignature(sig)), feats = featuresOf(m), flat = m.kind === 'E';
    const lists = flat ? { cones: [{}], lines: [{}] } : sceneByFeature(scene(m, 5, { cache: false, skipSegs: true }), m, feats, new Map(feats.map((x) => [x.key, x])), feats.map(() => null));
    const whole = names({ kind: m.kind, collar, cones: lists.cones, lines: lists.lines, funnels: lists.funnels, sceneIdeal: lists.ideal });
    for (const chart of flat ? ['plane'] : ['disc', 'uhp', 'band', 'klein']) {
      const got = tell(m, chart, makeEmptyScene(m.kind)), lacks = whole.filter((name) => !got.includes(name));
      assert.deepEqual(lacks, [], `${sig}, ${chart}: nobody told of ${lacks}`);
      asked++; for (const name of whole) ends.add(name);
      // (with its marks put away it tells of none; and one that the strands' painter draws itself, before the other is there, of what is in its scene and of no more)
      const bare = tell(m, chart, makeEmptyScene(m.kind), { marks: false });
      assert.ok(!bare.includes('cone') && !bare.includes('line') && !bare.includes('flat'), `${sig}, ${chart}: ${bare}`);
      assert.deepEqual(tell(m, chart, makeEmptyScene(m.kind), { isThere: false }), names({ kind: m.kind, collar }), `${sig}, ${chart}, at the first picture`);
    }
  }
  assert.ok(asked > 50, `${asked} views`);
  assert.deepEqual(['cone', 'cuspFill', 'funnel', 'funnelCuff', 'line'].filter((name) => !ends.has(name)), []);
});
