// The plan of the pane's picture (src/plan-pane.js), set against the old lines of src/disc.js it was made from: the
// twin of the painters' lane P2 (docs/reports/refactor/design/spec-painters.md, section 3: "twin, tools/lib/plan-proof.mjs
// against the old lines cut from git, every value ===, the questions in order").
//
// The old lines are in test/legacy/pane-walk.mjs, cut from git at BASE and held to git's text here, block for block.
// Each is run beside the plan on every cell of a grid of what it reads (the kinds and charts of a frame, the facts of
// the fluid and of chain-gl, the names, the marks, chain-gl's answers), and the two are held to the same value. The
// old lines read the page's own objects (the options, chain-gl); the plan reads plain facts, made from those objects
// as D.draw makes them (`viewOf` below is D.draw's head, src/disc.js, `view`): that D.draw makes them so is the pane
// tape's proof (tools/pane-tape.mjs --base), not this file's.
//
// CHANGES_NOTHING: the spoilings of src/plan-pane.js (node tools/plan-mutate.mjs src/plan-pane.js) that this file
// passes on, each with the reason it changes nothing.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import * as plan from '../src/plan-pane.js';
const plan_ = plan;
import * as legacy from './legacy/pane-walk.mjs';
import { cutFaults, repoOf, sameValue, show, seeded } from '../tools/lib/plan-proof.mjs';
import { isRingOrder } from '../src/marks.js';
import { chartGeomAt } from '../src/chart.js';
import { RADIAL_CHARTS } from '../src/radial-chart.js';
import { DISC_ID } from '../src/chart-ids.js';

export const CHANGES_NOTHING = {
  'planStrands: || -> ?? #2': "the default stands for a frame with no zoom's step: withZoomStep sets zoomTravelPx only at 1.5 px and more (src/disc.js:482 at BASE), so it is undefined or at the onset, and `??` and `||` differ only at a zoomTravelPx of 0, under the 1.5 px onset either way",
  'planStrands: 0 -> (-1) #2': "the default stands for a frame with no zoom's step: -1, like 0, is under the 1.5 px onset (withZoomStep sets zoomTravelPx only at 1.5 px and more, src/disc.js:482 at BASE)",
  'planStrands: 0 -> 1 #2': "the default stands for a frame with no zoom's step: 1, like 0, is under the 1.5 px onset (withZoomStep sets zoomTravelPx only at 1.5 px and more, src/disc.js:482 at BASE)",
};

const LEGACY_FILE = fileURLToPath(new URL('./legacy/pane-walk.mjs', import.meta.url));

/** What D.draw tells the plan of a frame, made as D.draw's head makes it from the options and chain-gl (src/disc.js). */
function viewOf(c = {}) {
  // (a name the cell does not give takes the frame's usual value; one it gives as undefined stays undefined)
  const kind = 'kind' in c ? c.kind : 'S', euclidChart = 'euclidChart' in c ? c.euclidChart : 'plane';
  const isFluid = !!c.isFluid, o = c.o || {}, chainGL = c.chainGL || null;
  return {
    kind, euclidChart, isFluid, sphereCanonScene: !!o.sphereCanonScene,
    chainReady: !!(chainGL && chainGL.isReady()), rendersSphere: !!(chainGL && typeof chainGL.renderSphere === 'function'),
  };
}
/** Every combination of the lists' values: [{ name: value }]. */
function grid(dims) {
  let out = [{}];
  for (const [k, vals] of Object.entries(dims)) out = out.flatMap((c) => vals.map((v) => ({ ...c, [k]: v })));
  return out;
}

test('the old lines are git\'s lines of BASE, block for block, and BASE is the plan\'s', (t) => {
  assert.equal(legacy.BASE, plan.BASE);
  const r = cutFaults({ legacyText: fs.readFileSync(LEGACY_FILE, 'utf8'), levers: legacy.CUTS, base: legacy.BASE, repo: repoOf(LEGACY_FILE) });
  assert.deepEqual(r.faults, []);
  if (r.skipped) t.skip(`not set against git: ${r.skipped}`);
  else assert.equal(r.compared, Object.values(legacy.CUTS).reduce((n, c) => n + c.from.split(',').length, 0));
});

test('ROWS: each painter once, with the path the telemetry keeps for it and the canvas it draws on', () => {
  const want = {
    bad: ['2d', 'c2'], 'sphere-2d': ['2d', 'c2'], '2d': ['2d', 'c2'], 'flat-2d': ['2d', 'c2'], pool: ['2d', 'c2'],
    'sphere-gl': ['sphere-gl', 'gl'], folding: ['domain-gl', 'gl'], 'strands-gl': ['chain-gl', 'gl'], mesh: ['2d-blur', 'gl'],
    '2d-blur': ['2d-blur', 'gl'], reproject: ['reproj', 'gl'],
  };
  assert.deepEqual(Object.keys(plan.ROWS), Object.keys(want));
  for (const [name, [path, layer]] of Object.entries(want)) assert.deepEqual(plan.ROWS[name], { name, path, layer }, name);
  assert.ok(Object.isFrozen(plan.ROWS) && Object.values(plan.ROWS).every(Object.isFrozen));
});

test('which world draws: planPane against D.draw\'s dispatch, over every kind and flat chart', () => {
  const cells = grid({ kind: ['B', 'S', 'E', 'H', 'X', '', undefined], euclidChart: ['plane', 'proj', 'ring', 'riemann', 'disc', 'plane~', '', undefined] });
  const seen = new Set();
  for (const c of cells) {
    const old = legacy.worldOld({ o: { kind: c.kind }, D: { euclidChart: c.euclidChart }, f: {}, drawBad: () => 'bad', drawSphere: () => 'sphere', drawProjected: () => 'projected', drawPlane: () => 'plane' });
    const p = plan.planPane(viewOf(c));
    assert.equal(p.world, old, show(c));
    seen.add(old);
  }
  assert.deepEqual([...seen].sort(), ['bad', 'plane', 'projected', 'sphere'], 'every world reached');
});

test('the sphere\'s rows in turn: planPane against the old condition, over the fluid, the scene and chain-gl', () => {
  const chains = [null, undefined,
    { isReady: () => false, renderSphere() {} }, { isReady: () => true, renderSphere() {} },
    { isReady: () => true }, { isReady: () => true, renderSphere: 1 }, { isReady: () => false }];
  const cells = grid({ isFluid: [false, true], canon: [null, undefined, 0, {}, { cones: [] }], chainGL: chains });
  const seen = new Set();
  for (const c of cells) {
    const o = { kind: 'S', sphereCanonScene: c.canon };
    const old = legacy.sphereTriesOld({ isFluid: c.isFluid, o, chainGL: c.chainGL });
    const p = plan.planPane(viewOf({ kind: 'S', isFluid: c.isFluid, o, chainGL: c.chainGL }));
    assert.equal(p.world, 'sphere');
    assert.ok(sameValue(p.tries, old.tries), `${show(c)}: ${show(p.tries)} against ${show(old.tries)}`);
    assert.equal(p.last, old.last);
    assert.equal(p.under, null);
    seen.add(p.tries.join());
  }
  assert.deepEqual([...seen].sort(), ['', 'sphere-gl'], 'both: the sphere tried in GL, and not');
});

test('the bad orbifold has its one row, and the two planes are planned once their scene is shown', () => {
  assert.deepEqual(plan.planPane(viewOf({ kind: 'B' })), { world: 'bad', tries: [], last: 'bad', under: null });
  for (const [kind, euclidChart, world] of [['E', 'proj', 'projected'], ['E', 'plane', 'plane'], ['H', 'plane', 'plane']]) {
    assert.deepEqual(plan.planPane(viewOf({ kind, euclidChart })), { world, tries: null, last: null, under: null });
  }
  for (const kind of ['B', 'S', 'E', 'H']) {
    const p = plan.planPane(viewOf({ kind, chainGL: { isReady: () => true, renderSphere() {} }, o: { sphereCanonScene: {} } }));
    assert.ok(Object.isFrozen(p) && (!p.tries || Object.isFrozen(p.tries)), 'a plan is frozen');
    for (const name of [...(p.tries || []), ...(p.last ? [p.last] : [])]) assert.ok(name in plan.ROWS, `${name} is a row`);
  }
});

test('what #c2 keeps over the sphere chain-gl drew: planOverlay against the old condition, over the names, the marks and chain-gl\'s answers', () => {
  const infos = ['no member', null, undefined, {}, { blurActive: false }, { blurActive: true }, { blurActive: true, marksInTex: false },
    { blurActive: true, marksInTex: true }, { blurActive: false, marksInTex: false }, { blurActive: 1, marksInTex: undefined }];
  const cells = grid({ names: [null, undefined, [], [null], ['P₂'], [null, 'Q'], [''], [0, '']], marksOff: [false, true], info: infos });
  const seen = new Set();
  for (const c of cells) {
    const chainGL = c.info === 'no member' ? {} : { blurInfo: () => c.info };
    const old = legacy.sphereKeepsOld({ o: { names: c.names }, marksOff: c.marksOff, chainGL, drew: {} });
    // (the row makes skipMarksDraw and hasNamesS by these very lines, moved word for word: src/disc.js, rowSphereGL)
    assert.equal(plan.planOverlay('sphere', { skipMarksDraw: old.skipMarksDraw, hasNamesS: old.hasNamesS }), old.keeps, show(c));
    seen.add(old.keeps);
  }
  assert.deepEqual([...seen].sort(), ['full', 'rim']);
  assert.throws(() => plan.planOverlay('nowhere', {}), /no overlay is planned for the world nowhere/);
});

test('planPane reads the facts it is said to read, and no others; it writes none', () => {
  const read = new Set();
  const watch = (v) => new Proxy(v, {
    get(t, k) { read.add(k); return t[k]; },
    set() { throw new Error('the plan wrote a fact'); },
  });
  for (const kind of ['B', 'S', 'E', 'H']) for (const euclidChart of ['plane', 'proj']) for (const isFluid of [false, true]) {
    plan.planPane(watch(viewOf({ kind, euclidChart, isFluid, o: { sphereCanonScene: {} }, chainGL: { isReady: () => true, renderSphere() {} } })));
  }
  assert.deepEqual([...read].sort(), ['chainReady', 'euclidChart', 'isFluid', 'kind', 'rendersSphere', 'sphereCanonScene']);
});

// ---------------------------------------------------------------------------------------------- the projected charts

// (the questions with an effect, or on the tape, whose order is held: the collar walked, the folding pass made. The
// others are reads with no effect, asked where the plan needs them: whether the pass can be asked, the ring's radius)
const IN_ORDER = new Set(['collarGL', 'folding.pass']);
const COLLAR = [Object.assign([Object.assign([], { look: 'mail' })], { strands: true })];
/** The projected world's facts, as drawProjected makes them (src/disc.js): the folding pass's and the ring's. */
function flatViewOf(c) {
  const o = c.o || {};
  return {
    ...viewOf({ kind: 'E', euclidChart: c.euclidChart, isFluid: c.isFluid, chainGL: c.chainGL }),
    over: !!c.over, hasAnyWeaveE: !!c.hasAnyWeaveE, hasAnyCollarE: !!c.hasAnyCollarE, useDomainGL: o.useDomainGL,
    underPaint: !!c.underPaint, underMesh: !!o.underMesh, motion: o.motion, marksOff: !!c.marksOff, chosen: !!c.chosen,
    preview: !!o.preview, hasNames: !!o.names?.some(Boolean),
  };
}

test('the projected chart\'s folding pass: planFlat against the old GL try, over its facts, the collar\'s answer and the pass, the questions in order', () => {
  const passes = [null, {}, { canRender() {} }, { render() {} }, { canRender() {}, render() {} }];
  const cells = grid({ isFluid: [false, true], over: [false, true], hasAnyWeaveE: [false, true], hasAnyCollarE: [false, true],
    collarGL: [false, true], useDomainGL: [undefined, true, false, 0, null, 'no'], pass: passes });
  const seen = new Set();
  for (const c of cells) {
    const asked = [];
    const o = { useDomainGL: c.useDomainGL, collar: COLLAR };
    const tried = legacy.flatFoldingOld({
      isFluid: c.isFluid, over: c.over, hasAnyWeaveE: c.hasAnyWeaveE, hasAnyCollarE: c.hasAnyCollarE, o,
      canUseChainGL: (collar) => { assert.equal(collar, COLLAR); asked.push('collarGL'); return c.collarGL; },
      makePass: () => { asked.push('folding.pass'); return c.pass; },
    });
    const heard = [];
    // (in the ring: on the charts that show the whole plane the Weave goes through the folding pass too, the next test)
    const v = flatViewOf({ ...c, euclidChart: 'ring', o });
    const p = plan.settle(plan.planFlat(v), { collarGL: c.collarGL, 'folding.pass': undefined, 'folding.asks': !!(c.pass && c.pass.canRender && c.pass.render), ringOpens: false }, (q) => heard.push(q));
    assert.equal(p.folding, tried, show(c));
    assert.deepEqual(heard.filter((q) => IN_ORDER.has(q)), asked, `${show(c)}: the questions`);
    assert.equal(p.ring, false);
    assert.equal(p.last, 'flat-2d');
    seen.add(`${tried} ${asked.join(',')}`);
  }
  assert.deepEqual([...seen].sort(), ['false ', 'false collarGL', 'false collarGL,folding.pass', 'false folding.pass', 'true collarGL,folding.pass', 'true folding.pass']);
});

test('the Weave goes through the folding pass on the charts that show the whole plane, where the page asks for that pass, and in the ring it does not', () => {
  for (const c of grid({ euclidChart: ['proj', 'riemann', 'ring'], useDomainGL: [undefined, true, false], hasAnyCollarE: [false, true] })) {
    const p = plan.settle(plan.planFlat(flatViewOf({ ...c, hasAnyWeaveE: true, o: { useDomainGL: c.useDomainGL } })), { collarGL: true, 'folding.pass': undefined, 'folding.asks': true, ringOpens: false });
    assert.equal(p.folding, c.useDomainGL === true && c.euclidChart !== 'ring', show(c));
  }
});

// (the shutter itself says whether it opens, since Thu 24 Dec 2026. The old lines went by the travel alone, from 1.5 px on, and are held to
// here with that for the shutter's answer. Where it says no, whatever the travel, no picture is painted for it)
test('the ring\'s rows in turn where the folding pass did not draw: planFlat against the old lines, over the chart, the fluid, the print under the pane, the motion, chain-gl, the shutter and the marks', () => {
  const chains = [null, { isReady: () => false }, { isReady: () => true }];
  const motions = [null, { open: 0, X: { k: 1 } }, { open: 1 / 30, X: { k: 0 } }, { open: 1 / 30, X: { k: 0.5 } }, { open: 1 / 30, X: { k: -0.5 } }, { open: 1 / 30, X: { k: 2 } }];
  // (a ring 45 px out, turned 0.5 at an exposure of 1/30, travels 1.5 px: the onset, and a hair either side of it)
  const cells = grid({ euclidChart: ['ring', 'proj', 'riemann'], isFluid: [false, true], underPaint: [false, true], over: [false, true],
    motion: motions, chainGL: chains, outer: [0, 44.99, 45, 45.01, 400], underMesh: [false, true], marksOff: [false, true],
    chosen: [false, true], preview: [null, {}], names: [null, [null], ['P₂']] });
  const seen = new Set();
  for (const c of cells) {
    const o = { motion: c.motion, underMesh: c.underMesh ? () => true : null, preview: c.preview, names: c.names, useDomainGL: false };
    const radii = [];
    const old = legacy.flatRingOld({
      D: { euclidChart: c.euclidChart }, isFluid: c.isFluid, underPaint: c.underPaint ? () => {} : null, over: c.over, o, chainGL: c.chainGL,
      marksOff: c.marksOff, f: { chosen: c.chosen }, ringOuterPx: (G, y) => { radii.push(y); return c.outer; }, Ge: {}, viewE: null,
    });
    const heard = [];
    const p = plan.settle(plan.planFlat(flatViewOf({ ...c, o })), { ringOpens: old.ringTravel >= 1.5, roundOpens: false }, (q) => heard.push(q));
    const tries = [...(p.ring && p.mesh ? ['mesh'] : []), ...(p.ring ? ['2d-blur'] : [])];
    assert.ok(sameValue(tries, old.tries), `${show(c)}: ${show(tries)} against ${show(old.tries)}`);
    assert.equal(p.last, old.last, show(c));
    assert.equal(p.folding, false);
    // (the two charts of the whole plane have a shutter since Sat 26 Dec 2026: the next test)
    assert.deepEqual(heard.filter((q) => q !== 'roundOpens'), radii.map(() => 'ringOpens'), 'the shutter asked where the old lines asked for the radius');
    const shut = plan.settle(plan.planFlat(flatViewOf({ ...c, o })), { ringOpens: false, roundOpens: false });
    assert.deepEqual([shut.ring, shut.mesh, shut.last], [false, false, 'flat-2d'], `${show(c)}: a shutter that stays shut`);
    seen.add(`${old.tries.join('+') || '-'} ${old.last}`);
  }
  assert.deepEqual([...seen].sort(), ['- flat-2d', '2d-blur flat-2d', '2d-blur pool', 'mesh+2d-blur pool']);
});

// (his question of Sat 26 Dec 2026, 13:41, "I thought there was a shared way of doing motion blur, or why do I keep finding new cases?": the Kagome, a rosette's figures and what he drew
// stood as sharp there in every motion as at rest. The old lines had no shutter for them)
test('on the two charts of the whole plane a picture that nobody else exposes goes through chain-gl\'s shutter, and one that somebody does goes through none twice', () => {
  const cells = grid({ euclidChart: ['proj', 'riemann', 'ring'], isFluid: [false, true], underPaint: [false, true], underLent: [false, true], underMesh: [false, true], over: [false, true], wallpaper: [false, true],
    marksOff: [false, true], chosen: [false, true], folds: [false, true], opens: [false, true], motion: [null, { open: 0 }, { open: 1 / 30, X: {} }], chainGL: [null, { isReady: () => true }] }).filter((c) => !c.underPaint || c.isFluid);
  const seen = new Set();
  for (const c of cells) {
    const heard = [], o = { motion: c.motion, underMesh: c.underMesh ? () => true : null, useDomainGL: true };
    const p = plan.settle(plan.planFlat({ ...flatViewOf({ ...c, o }), underLent: c.underLent, wallpaper: c.wallpaper, marksShown: !c.marksOff }), { 'folding.pass': undefined, 'folding.asks': c.folds, ringOpens: c.opens, roundOpens: c.opens }, (q) => heard.push(q));
    // (the fluid exposes itself, and so do the Clocks and the Scrolls, which are not lent; the folding pass, what it draws)
    const bare = c.underPaint ? c.underLent : !c.isFluid && !p.folding, could = c.euclidChart !== 'ring' && !c.over && bare && !!(c.motion && c.motion.open > 0) && !!c.chainGL;
    assert.equal(heard.includes('roundOpens'), could, `${show(c)}: asked`);
    assert.equal(p.round, could && c.opens, show(c));
    if (!p.round) continue;
    assert.equal(p.ring, false);
    assert.equal(p.mesh, c.underPaint && c.underMesh && (p.marks || (c.marksOff && !c.chosen)), `${show(c)}: its own mesh, where no mark has to be painted with it`);
    assert.equal(p.last, c.underPaint ? 'pool' : 'flat-2d', `${show(c)}: a drawing that has left its canvas is shown`);
    seen.add(`${c.underPaint ? 'lent' : 'painted'} ${p.mesh ? 'mesh' : 'pool'}${p.marks ? ', the marks over it' : ''}`);
  }
  assert.deepEqual([...seen].sort(), ['lent mesh', 'lent mesh, the marks over it', 'lent pool', 'lent pool, the marks over it', 'painted pool']);
});

test('what #c2 keeps over the flat chart the folding pass drew: planOverlay against the old condition, over all of its facts', () => {
  const names = ['glCones', 'glLines', 'glSegs', 'hasNames', 'hasPreview', 'hasRing', 'hasSelOverlay', 'marksOff', 'chosen'];
  const seen = new Set();
  for (let bits = 0; bits < 1 << names.length; bits++) {
    const d = Object.fromEntries(names.map((k, i) => [k, !!(bits & (1 << i))]));
    const old = legacy.flatKeepsOld(d);
    assert.equal(plan.planOverlay('projected', d), old, show(d));
    seen.add(old);
  }
  assert.deepEqual([...seen].sort(), ['full', 'rim']);
});

// (not in the old lines, which painted them on #c2: his notes of Tue 15 Dec 2026, 17:03, "follow the same logic to render
// generators all the way through", and of Tue 22 Dec, 12:10, on what stands at infinity on Riemann's sphere)
test('the group\'s marks over a print that has a canvas of its own: the folding pass draws them alone where the chart shows the whole plane, and in no other case', () => {
  const cells = grid({ euclidChart: ['proj', 'riemann', 'ring'], isFluid: [false, true], over: [false, true], wallpaper: [false, true], marksShown: [false, true], asks: [false, true] });
  let drawn = 0;
  for (const c of cells) {
    const heard = [], p = plan.settle(plan.planFlat({ ...flatViewOf({ ...c, o: { useDomainGL: false } }), wallpaper: c.wallpaper, marksShown: c.marksShown }), { 'folding.pass': undefined, 'folding.asks': c.asks, ringOpens: false }, (q) => heard.push(q));
    const want = c.isFluid && !c.over && c.wallpaper && c.marksShown && c.euclidChart !== 'ring';
    assert.equal(p.marks, want && c.asks, show(c));
    assert.equal(p.folding, false, show(c));
    assert.deepEqual(heard, want ? ['folding.pass', 'folding.asks'] : [], `${show(c)}: the questions`);
    if (p.marks) drawn++;
  }
  assert.equal(drawn, 2);
});

test('planFlat reads the facts it is said to read, and no others; it writes none', () => {
  const read = new Set();
  const watch = (v) => new Proxy(v, { get(t, k) { read.add(k); return t[k]; }, set() { throw new Error('the plan wrote a fact'); } });
  for (const c of grid({ euclidChart: ['ring', 'proj'], isFluid: [false, true], underPaint: [false, true], hasAnyCollarE: [false, true], marksOff: [false, true] })) {
    const o = { motion: { open: 1 / 30, X: { k: 2 } }, underMesh: () => true, useDomainGL: true };
    plan.settle(plan.planFlat(watch(flatViewOf({ ...c, o, chainGL: { isReady: () => true } }))), { collarGL: true, 'folding.pass': undefined, 'folding.asks': true, ringOpens: true, roundOpens: true });
  }
  assert.deepEqual([...read].sort(), ['chainReady', 'chosen', 'euclidChart', 'hasAnyCollarE', 'hasAnyWeaveE', 'hasNames', 'isFluid', 'marksOff', 'marksShown', 'motion', 'over', 'preview', 'underLent', 'underMesh', 'underPaint', 'useDomainGL']);
  assert.deepEqual([...plan.planFlat.asks], ['collarGL', 'folding.pass', 'folding.asks', 'ringOpens', 'roundOpens']);
});

// ---------------------------------------------------------------------------------------------- the plane

// (a seeded walk over a stage's inputs, every cell drawn from the lists below: the whole product is too large)
const PLANE_CELLS = Number(process.env.PLAN_PANE_CELLS) || 120000;
const pick = (rnd, list) => list[Math.floor(rnd() * list.length)];
const passOf = (p) => !!(p && p.render && (!p.isReady || p.isReady()));
const PASSES = [null, {}, { render() {} }, { render() {}, isReady: () => false }, { render() {}, isReady: () => true }];
const EFF = [null, { open: 0, X: {} }, { open: 1 / 30, X: {} }, { open: 1 / 30, X: {}, zoomTravelPx: 0 }, { open: 1 / 30, X: {}, zoomTravelPx: 1.49 },
  { open: 1 / 30, X: {}, zoomTravelPx: 1.5 }, { open: 1 / 30, X: {}, zoomTravelPx: 3 }];
const COMMAS = [null, { polys: [] }, { polys: [null] }, { polys: [[1]] }];

/** A cell of the plane's GL: the frame's options and facts, and what each question and try answers. */
function planeCell(rnd) {
  const isUhp = rnd() < 0.5;
  return {
    kind: pick(rnd, ['H', 'H', 'E', 'E', 'S', 'X']), isFluid: rnd() < 0.2, over: rnd() < 0.15,
    chainGL: pick(rnd, [null, { isReady: () => false }, { isReady: () => true }, { isReady: () => true }]),
    o: {
      weave: pick(rnd, [null, [], [{}]]), woven: pick(rnd, [undefined, false, true]), commas: pick(rnd, COMMAS),
      collar: pick(rnd, [null, [], COLLAR]), useDomainGL: pick(rnd, [undefined, true, false]),
    },
    flags: { 'commas.gl': rnd() < 0.7, 'weave.gl': rnd() < 0.7, 'commas.glRest': rnd() < 0.5 },
    collarGL: rnd() < 0.6, pass: pick(rnd, PASSES), outline: rnd() < 0.5, effMotion: pick(rnd, EFF),
    travelE: pick(rnd, [1.49, 1.5, 3]), travelPsu: pick(rnd, [0.0149, 0.015, 0.03, 0.0299, 0.03]), isUhp,
    foldingDraws: rnd() < 0.6, strandsDraws: rnd() < 0.6,
  };
}
/** The plane's facts, as drawPlane makes them (src/disc.js); G.S 100 and Rpx 50 px a unit, so the chart's scale tells the charts apart. */
function planeViewOf(c) {
  const o = c.o;
  return {
    kind: c.kind, isFluid: c.isFluid, chainReady: !!(c.chainGL && c.chainGL.isReady()), over: c.over, useDomainGL: o.useDomainGL,
    hasAnyWeave: !!(o.weave && o.weave.length), hasAnyCommas: !!(o.commas && o.commas.polys && o.commas.polys.some(Boolean)),
    commasGl: !!c.flags['commas.gl'], hasAnyCollar: !!(o.collar && o.collar.length),
    marksOff: false, chosen: false, hasNames: false, tags: 0, hasRingOrder: false, showRungs: false, hasSelOverlay: false,
    underPaint: false, underMesh: false, funnels: false, preview: false, motionOpen: false,
    woven: o.woven, weaveGl: !!c.flags['weave.gl'], commasGlRest: !!c.flags['commas.glRest'], effMotion: c.effMotion,
    chartScale: c.isUhp ? 100 : 50,
  };
}

test('the plane\'s GL rows in turn: planPlane and planStrands against the old GL tries, over a seeded walk of their facts, the collar\'s answers, the pass, the travel and the tries, the questions in order', () => {
  const rnd = seeded(20261215);
  const seen = new Set(), args = new Set();
  for (let i = 0; i < PLANE_CELLS; i++) {
    const c = planeCell(rnd);
    const ev = [];
    const old = legacy.planeGLOld({
      isFluid: c.isFluid, chainGL: c.chainGL, o: { kind: c.kind, ...c.o }, over: c.over, flag: (k) => c.flags[k],
      canUseChainGL: () => { ev.push('collarGL'); return c.collarGL; }, makePass: () => { ev.push('folding.pass'); return c.pass; },
      isOutlineOnlyCollar: () => { ev.push('outlineOnly'); return c.outline; }, effMotion: c.effMotion,
      eMaxTravelPx: () => { ev.push('effTravelE'); return c.travelE; }, psuMaxTravel: () => { ev.push('effTravelPsu'); return c.travelPsu; },
      W: 900, H: 700, cx: 450, cy: 350, D: { scaleE: 1 }, isUhp: c.isUhp, G: { S: 100 }, Rpx: 50, forgetDomain: () => {},
      foldingDraws: () => { ev.push('try folding'); return c.foldingDraws; }, strandsDraws: () => { ev.push('try strands-gl'); return c.strandsDraws; },
    });
    // the plan, and the walk drawPlane makes of it (src/disc.js)
    const v = planeViewOf(c), heard = [];
    const answers = { 'folding.pass': undefined, collarGL: c.collarGL, 'folding.ready': passOf(c.pass), outlineOnly: c.outline, effTravelE: c.travelE, effTravelPsu: c.travelPsu };
    const hear = (q) => { if (q !== 'folding.ready') heard.push(q); };
    const plan = plan_.settle(plan_.planPlane(v), answers, hear);
    let usedGL = false, glWeave = false, glCommas = false, strandsArgs = null;
    const tries = [];
    if (plan.glRows) {
      if (plan.folding) { tries.push('folding'); heard.push('try folding'); usedGL = c.foldingDraws; if (usedGL) glCommas = v.hasAnyCommas; }
      if (!usedGL) {
        const s = plan_.settle(plan_.planStrands(v), answers, hear);
        glWeave = s.glWeave;
        glCommas = s.glCommas;
        if (s.strands) { tries.push('strands-gl'); heard.push('try strands-gl'); strandsArgs = { glChain: s.glChain, glWeave, glKagome: s.glKagome, glCommas }; usedGL = c.strandsDraws; }
      }
    }
    const got = { tries, usedGL, glWeave, glCommas, strandsArgs };
    assert.ok(sameValue(got, old), `${show(c)}:\n  plan ${show(got)}\n  old  ${show(old)}`);
    // (and the plan's own words: the folding pass is planned only where the old lines tried it)
    assert.equal(plan.folding, old.tries.includes('folding'), `${show(c)}: folding`);
    assert.deepEqual(heard, ev, `${show(c)}: the questions and the tries in order`);
    seen.add(tries.join('>') + ' ' + usedGL);
    if (strandsArgs) args.add(['glChain', 'glWeave', 'glKagome', 'glCommas'].filter((k) => strandsArgs[k]).join('+'));
  }
  assert.deepEqual([...seen].sort(), [' false', 'folding false', 'folding true', 'folding>strands-gl false', 'folding>strands-gl true', 'strands-gl false', 'strands-gl true']);
  for (const k of ['glChain', 'glWeave+glKagome', 'glCommas', 'glWeave', 'glChain+glCommas']) assert.ok(args.has(k), `the strands handed ${k}`);
});

test('a picture that waits for the folding pass is none of the strands\', whatever is in it, and the 2D canvas has it: their bands, marks and rim would stand between the two', () => {
  const rnd = seeded(20261231), answers = { collarGL: true, outlineOnly: true, effTravelE: 3, effTravelPsu: 0.03 };
  let drew = 0;
  for (let i = 0; i < 2000; i++) {
    const v = planeViewOf(planeCell(rnd)), now = plan_.settle(plan_.planStrands(v), answers), waits = plan_.settle(plan_.planStrands({ ...v, waits: true }), answers);
    assert.deepEqual({ ...waits, strands: now.strands }, now, show(v)); assert.equal(waits.strands, false); drew += now.strands;
    assert.equal(plan_.settle(plan_.planShutter({ ...v, usedGL: false, motion: null }), { shutterOpens: false }).twoD, true);
  }
  assert.ok(drew > 1000, `${drew} that they would have drawn`);
});

test('only exposed fluid marks without extra overlays use the transparent mesh', () => {
  for (const kind of ['H', 'E']) {
    const mesh = extra => plan_.settle(plan_.planPlane({
      kind, isFluid: true, motionOpen: true, exposeGenerators: true, chainReady: true, ...extra,
    }), {}).mesh;
    assert.equal(mesh({}), true);
    for (const key of ['over', 'marksOff', 'preview', 'funnels', 'showRungs', 'hasSelOverlay', 'hasRingOrder', 'underPaint', 'underMesh']) {
      assert.equal(mesh({ [key]: true }), false, key);
    }
    for (const key of ['motionOpen', 'chainReady', 'exposeGenerators']) assert.equal(mesh({ [key]: false }), false, key);
  }
});

test('the plane\'s mesh: planPlane against the old condition, over a seeded walk of the marks, the names, the choice, the print under the pane, the motion and chain-gl', () => {
  const rnd = seeded(20261216);
  const seen = new Set();
  for (let i = 0; i < PLANE_CELLS; i++) {
    const c = {
      kind: pick(rnd, ['H', 'E', 'S']), marksOff: rnd() < 0.5, chosen: rnd() < 0.3, names: pick(rnd, [null, [], [null], ['P₂']]),
      tags: pick(rnd, [0, 0, 2]), orders: pick(rnd, [null, [3], [12], [3, 12]]), cones: pick(rnd, [0, 1]), showRungs: rnd() < 0.3,
      selC: pick(rnd, [0, 0, 1]), selK: pick(rnd, [0, 0, 1]), mark: pick(rnd, [null, new Set(), new Set([0])]),
      underPaint: rnd() < 0.7, underMesh: rnd() < 0.7, over: rnd() < 0.15, funnels: pick(rnd, [null, [{}]]), preview: pick(rnd, [null, null, {}]),
      motion: pick(rnd, [null, undefined, { open: 0 }, { open: 1 / 30 }]), chainGL: pick(rnd, [null, { isReady: () => false }, { isReady: () => true }]),
    };
    const o = { kind: c.kind, names: c.names, orders: c.orders, mark: c.mark, underMesh: c.underMesh ? () => true : null, preview: c.preview, motion: c.motion };
    const conesShown = Array.from({ length: c.cones }, () => ({})), selC = new Set(c.selC ? [0] : []), selK = new Set(c.selK ? [0] : []);
    // (an open funnel no longer keeps such a print off the card since Tue 22 Dec 2026: his note of Mon 14 Dec, 16:45, of `of` in the Clocks on
    // the iPad, "scrolling in Chrome, and it's quite laggy", Hub #533. Its cuff is a line among the marks: chain-gl-lines.js)
    const old = legacy.planeMeshOld({
      o, conesShown, selC, selK, marksOff: c.marksOff, chosen: c.chosen, tags: { list: Array.from({ length: c.tags }) }, showRungs: c.showRungs,
      underPaint: c.underPaint ? () => {} : null, over: c.over, funnels: null, chainGL: c.chainGL, isRingOrder,
    });
    // (the facts as drawPlane makes them: hasRingOrder and hasSelOverlay are its lines, moved there word for word)
    const v = {
      kind: c.kind, isFluid: true, chainReady: !!(c.chainGL && c.chainGL.isReady()), over: c.over, marksOff: c.marksOff, chosen: c.chosen,
      hasNames: !!o.names?.some(Boolean), tags: c.tags, hasRingOrder: !!(o.orders && o.orders.some(isRingOrder)) && conesShown.length > 0,
      showRungs: c.showRungs, hasSelOverlay: selC.size > 0 || selK.size > 0 || !!(o.mark && o.mark.size > 0), underPaint: c.underPaint,
      underMesh: !!o.underMesh, funnels: !!c.funnels, preview: !!o.preview, motionOpen: o.motion?.open > 0,
    };
    const plan = plan_.settle(plan_.planPlane(v), {});
    assert.equal(plan.mesh, !!old, show(c));
    assert.equal(plan.glRows, false, 'a fluid\'s frame: no GL of chain-gl\'s own');
    seen.add(plan.mesh);
  }
  assert.deepEqual([...seen].sort(), [false, true]);
});

test('what #c2 keeps over the plane the GL drew: planOverlay against the old conditions, over a seeded walk of what it drew and what #c2 would lay over it', () => {
  const rnd = seeded(20261217);
  const LINES = [null, [], [{}], [{ mirror: true }], [{ cross: true }], [{ arc: true }], [{ open: true }], [{}, { arc: true }]];
  const seen = new Set();
  for (let i = 0; i < PLANE_CELLS; i++) {
    const c = {
      usedGL: rnd() < 0.8, glDrewCones: rnd() < 0.5, glDrewLines: rnd() < 0.5, glDrewSegs: rnd() < 0.5,
      marksOff: rnd() < 0.5, cones: pick(rnd, [0, 0, 1]), glInfo: pick(rnd, [null, {}, { blurActive: true }, { blurActive: false }]),
      captureSharp: pick(rnd, [undefined, false, true]), kind: pick(rnd, ['H', 'E']), over: rnd() < 0.2,
      linesShown: pick(rnd, LINES), glidesShown: pick(rnd, [null, [], [{}]]), showRungs: rnd() < 0.2, segsShown: pick(rnd, [null, [], [{}]]),
      preview: pick(rnd, [null, {}, { a: 1 }]), rest: pick(rnd, [undefined, true, false]),
      names: pick(rnd, [null, [], [null], ['P₂']]), tags: pick(rnd, [0, 0, 0, 1]), tagsFresh: rnd() < 0.15, tagsForce: rnd() < 0.15,
      selC: pick(rnd, [0, 0, 0, 1]), selK: pick(rnd, [0, 0, 0, 1]), mark: pick(rnd, [null, null, new Set(), new Set([0])]), hasRingOrder: rnd() < 0.2,
    };
    const o = { kind: c.kind, captureSharp: c.captureSharp, preview: c.preview, rest: c.rest, names: c.names, mark: c.mark };
    const conesShown = Array.from({ length: c.cones }, () => ({})), selC = new Set(c.selC ? [0] : []), selK = new Set(c.selK ? [0] : []);
    const tags = { list: Array.from({ length: c.tags }), fresh: c.tagsFresh, force: c.tagsForce };
    const old = legacy.planeKeepsOld({
      usedGL: c.usedGL, glDrewCones: c.glDrewCones, marksOff: c.marksOff, conesShown, glInfo: c.glInfo, o, glDrewLines: c.glDrewLines, over: c.over,
      linesShown: c.linesShown, glidesShown: c.glidesShown, showRungs: c.showRungs, glDrewSegs: c.glDrewSegs, segsShown: c.segsShown,
      tags, selC, selK, hasRingOrder: c.hasRingOrder,
    });
    // (the record as planeRimOnly fills it: rest and hasSelOverlay are its lines, moved there word for word)
    const d = {
      usedGL: c.usedGL, glDrewCones: c.glDrewCones, glDrewLines: c.glDrewLines, glDrewSegs: c.glDrewSegs, glInfo: c.glInfo,
      marksOff: c.marksOff, conesShown, linesShown: c.linesShown, glidesShown: c.glidesShown, segsShown: c.segsShown,
      captureSharp: o.captureSharp, kind: o.kind, over: c.over, showRungs: c.showRungs, preview: o.preview, rest: o.rest === undefined ? true : !!o.rest,
      names: o.names, tags: tags.list.length, tagsFresh: tags.fresh, tagsForce: tags.force, hasRingOrder: c.hasRingOrder,
      hasSelOverlay: selC.size > 0 || selK.size > 0 || !!(o.mark && o.mark.size > 0),
    };
    assert.equal(plan_.planOverlay('plane', d), old, show(c));
    seen.add(old);
  }
  assert.deepEqual([...seen].sort(), ['full', 'rim']);
});

// (as in the ring: the old condition with its own measure of the travel for the shutter's answer, and then a shutter that stays shut whatever
// the travel. Until Thu 24 Dec 2026 such a picture was painted for it all the same, 1.1 pixels to the CSS pixel, and shown soft)
test('the plane\'s 2D shutter: planShutter against the old condition, over the fluid, the print under the pane, the generators, the GL, the motion, chain-gl and the shutter', () => {
  const cells = grid({ isFluid: [false, true], underPaint: [false, true], exposeGenerators: [undefined, false, true], usedGL: [false, true],
    over: [false, true], motion: [null, { open: 0, X: {} }, { open: 1 / 30, X: {} }], chainGL: [null, { isReady: () => false }, { isReady: () => true }],
    kind: ['E', 'H'], travelE: [1.49, 1.5, 3], travelPsu: [0.0149, 0.015, 0.03], isUhp: [false, true] });
  const seen = new Set();
  for (const c of cells) {
    let asked = 0;
    const o = { kind: c.kind, exposeGenerators: c.exposeGenerators, motion: c.motion };
    const old = legacy.planeShutterOld({
      isUhp: c.isUhp, G: { S: 100 }, Rpx: 50, isFluid: c.isFluid, underPaint: c.underPaint ? () => {} : null, o, usedGL: c.usedGL, over: c.over,
      chainGL: c.chainGL, eMaxTravelPx: () => { asked++; return c.travelE; }, psuMaxTravel: () => { asked++; return c.travelPsu; },
      W: 900, H: 700, cx: 450, cy: 350, D: { scaleE: 1 },
    });
    const v = { isFluid: c.isFluid, underPaint: c.underPaint, exposeGenerators: o.exposeGenerators, usedGL: c.usedGL, over: c.over, motion: o.motion,
      chainReady: !!(c.chainGL && c.chainGL.isReady()) };
    const heard = [];
    const p = plan_.settle(plan_.planShutter(v), { shutterOpens: !!old.wants2DBlur }, (q) => heard.push(q));
    assert.ok(Object.is(p.wants2DBlur, old.wants2DBlur), `${show(c)}: ${show(p.wants2DBlur)} against ${show(old.wants2DBlur)}`);
    assert.equal(p.twoD, old.twoD, `${show(c)}: the row 2d`);
    assert.deepEqual(heard, asked ? ['shutterOpens'] : [], `${show(c)}: the shutter asked where the old lines read the travel`);
    const shut = plan_.settle(plan_.planShutter(v), { shutterOpens: false });
    assert.deepEqual([!!shut.wants2DBlur, shut.twoD], [false, !c.usedGL], `${show(c)}: a shutter that stays shut`);
    seen.add(`${old.wants2DBlur} ${old.twoD}`);
  }
  assert.deepEqual([...seen].sort(), ['false false', 'false true', 'true false', 'undefined false', 'undefined true']);
});

// (src/chain-gl.js goes by G.chartId where it draws)
test('strandsShutter: the flat plane has a shutter of its own and the disc one, and every other hyperbolic chart has the one that goes by the chart\'s own law', () => {
  for (const chart of ['disc', 'uhp', 'klein', 'band', ...RADIAL_CHARTS]) {
    assert.equal(plan_.strandsShutter('H', chart), chartGeomAt(chart, 900, 700, 0, 450, 350, 330).chartId === DISC_ID ? 'flowDiscFast' : 'flowChart', chart);
  }
  assert.deepEqual([plan_.strandsShutter('E', 'plane'), plan_.strandsShutter('')], ['flowPlaneFast', ''], 'and a picture that has nothing of it none');
});

// (src/chain-gl-programs.js makes them one at a time while the page rests. The Jets draw none of these, and what stands there is a surface all the same)
test('likelyNext: what the picture at hand is drawn with, and moves through, comes first; then the short list of its plane, the marks and the other charts', () => {
  const from = (told) => [...new Set(plan_.likelyNext(told))];
  assert.deepEqual(from({ on: 'H', kind: 'H', chart: 'uhp', names: new Set(['ground', 'cone']) }).slice(0, 6), ['ground', 'cone', 'flowChart', 'meshCopy', 'gather', 'weave']);
  assert.deepEqual(from({ on: 'E' }), ['ground', 'weave', 'kagomePoly', 'flatSheet', 'comma', 'ribbon', 'cone', 'line', 'meshCopy', 'gather', 'flowPlaneFast']);
  assert.ok(from({ on: 'H' }).indexOf('sheetFill') < from({ on: 'H' }).indexOf('flowDiscFast') && !from({ on: 'H' }).includes('flowPlaneFast'));
  // (and what is linked where a press may be near: what the prints of the short list are drawn with, at rest and as they move)
  assert.deepEqual(plan_.linkedForPress({ kind: 'H', chart: 'klein' }), ['ground', 'weave', 'kagomePoly', 'sheetFill', 'sheetLine', 'cone', 'line', 'flowChart', 'meshCopy', 'gather']);
  for (const [kind, chart] of [['H', 'disc'], ['H', 'band'], ['E', 'plane']]) assert.ok(plan_.linkedForPress({ kind, chart }).every((name) => from({ on: kind }).includes(name)));
  assert.deepEqual(plan_.linkedForPress({ kind: 'S', chart: 'globe' }), []);
  assert.deepEqual(['flat', undefined], [plan_.linkedForPress({ kind: 'E', chart: 'plane', isStrip: true }).at(-1), plan_.linkedForPress({ kind: 'E', chart: 'plane' }).find((name) => name === 'flat')], 'a strip has the tint beyond its edges with its marks');
  assert.deepEqual([plan_.linkedForPress({ kind: 'H', chart: 'disc', hasCusps: true }).at(-1), plan_.firstOfPress({ kind: 'H', chart: 'disc', hasCusps: true }).at(-1), plan_.firstOfPress({ kind: 'H', chart: 'disc' }).some((key) => /cusp/.test(key))], ['cuspFill', 'cuspFill canvas', false], 'and the Quotient of a surface with cusps what fills them');
});

test('planPlane, planStrands and planShutter read the facts they are said to read, and no others; they write none', () => {
  const read = new Set();
  const watch = (v) => new Proxy(v, { get(t, k) { read.add(k); return t[k]; }, set() { throw new Error('the plan wrote a fact'); } });
  const rnd = seeded(7);
  for (let i = 0; i < 4000; i++) {
    const c = planeCell(rnd);
    const v = { ...planeViewOf(c), marksOff: rnd() < 0.5, underPaint: rnd() < 0.5, underMesh: true, motionOpen: true, motion: { open: 1 / 30, X: {} }, exposeGenerators: true, usedGL: rnd() < 0.5 };
    const answers = { 'folding.pass': undefined, collarGL: c.collarGL, 'folding.ready': passOf(c.pass), outlineOnly: c.outline, effTravelE: 3, effTravelPsu: 0.03, shutterOpens: true };
    plan_.settle(plan_.planPlane(watch(v)), answers);
    plan_.settle(plan_.planStrands(watch(v)), answers);
    plan_.settle(plan_.planShutter(watch(v)), answers);
  }
  assert.deepEqual([...read].sort(), ['chainReady', 'chartScale', 'chosen', 'commasGl', 'commasGlRest', 'effMotion', 'exposeGenerators', 'funnels', 'hasAnyCollar',
    'hasAnyCommas', 'hasAnyWeave', 'hasNames', 'hasRingOrder', 'hasSelOverlay', 'isFluid', 'kind', 'marksOff', 'motion', 'motionOpen', 'over', 'preview',
    'showRungs', 'tags', 'underMesh', 'underPaint', 'useDomainGL', 'usedGL', 'waits', 'weaveGl', 'woven']);
  assert.deepEqual([...plan_.planPlane.asks], ['folding.pass', 'collarGL', 'folding.ready']);
  assert.deepEqual([...plan_.planStrands.asks], ['collarGL', 'outlineOnly', 'effTravelE', 'effTravelPsu']);
  assert.deepEqual([...plan_.planShutter.asks], ['shutterOpens']);
});
