// fields-meters.test.js — what the page's meters see of the Waves (`fields`: src/fields-gl.js), which have a renderer and a canvas of their own while the fluid's engine rests under them. A meter that goes by the engine there is
// wrong and says nothing of it: it reads the ink of the print before as if it were the picture. So the faults are planted first, a black picture and a leap, on the canvas that is in front, through the whole of the page's meters
// (src/page-fidelity.js); and then the film as it goes by itself has to have none. The Ripples (`waves`) have the same seat and are held to the same.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';
import { createPageFidelity } from '../src/page-fidelity.js';
import { createCameraAccumulator } from '../src/camera-accumulator.js';
import { createCanvasProbes } from '../src/meter-probes.js';
import { createFidelityTracker } from '../src/fidelity.js';
import { createRiemannPoleMeter } from '../src/riemann-pole-meter.js';
import { createPageFluidStep } from '../src/page-fluid-step.js';
import { perf } from '../src/perf.js';
import { computePerceptualGhosting } from '../src/fidelity-math.js';
import { PRINT_EDGES } from '../src/ghost-model.js';
import { softEnd } from '../src/exposure.js';
import { laid, shrink } from '../src/canvas-probe.js';
import { makeModel, parseSignature } from '../src/model.js';
import { TC_PERIOD } from '../src/tc-store.js';
import { EQUATION_IDS, FIELD_LOOK } from '../src/fields.js';
import { withPage } from './support/page-of.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SIDE = 64, FRAME = 1000 / 60, TAU = 2 * Math.PI, OWN = [['fields', 'fields-gl'], ['waves', 'waves-gl']];
const yes = () => true, no = () => false, none = () => null, noop = () => {};
/** Whoever asks the engine that rests for its picture gets this. */
const engine = (what) => () => assert.fail(`the engine that rests is asked for ${what}`);

/** A canvas in plain Node. `px()`: the picture on it, RGBA from its top row on. One with no such picture is a 2D canvas, and has what was drawn onto it, 32 by 32. */
function canvasOf(className = '', width = 32, height = 32, px = null) {
  const el = { className, width, height, style: {}, classList: { toggle: noop, add: noop, contains: no }, addEventListener: noop, removeEventListener: noop, getAttribute: none, setAttribute: noop, reads: 0 };
  let own = new Uint8ClampedArray(4096);
  const g = {
    canvas: el, clearRect() { own.fill(0); }, getImageData: () => ({ data: own.slice() }),
    drawImage(from) { from.reads++; own = laid(shrink(from.px(), from.width, from.height, { straight: true }), own); },
  };
  el.px = px ?? (() => own);
  el.getContext = (kind) => (kind === '2d' && !px ? g : null);
  return el;
}

/**
 * The page's meters over a print that has a renderer of its own, on a clock of the test's own. show(picture, of): the next frame, with that picture, a function of the place (u, v from 0 to 1, from the top left) that gives [r, g, b]
 * from 0 to 255; `of` says more of the renderer. `resting`: the engine's canvas, which has the print before on it.
 */
async function metersOver(t, print, css, { sig = '3333', chart = 'disc', forming = null, goesOn = true, wave = 0.3, more = {} } = {}) {
  const clock = { now: performance.now() + 60_000 }, was = globalThis.document, fstate = { fluidRunning: true, didMove: false, zoomChanged: false, fluidShutNow: false };
  // (not by t.mock: of two in one test the second is put back to the first)
  Object.defineProperty(performance, 'now', { configurable: true, value: () => clock.now }); t.after(() => { delete performance.now; });
  globalThis.document = { hidden: false, visibilityState: 'visible', hasFocus: yes, addEventListener: noop, removeEventListener: noop, createElement: () => canvasOf() };
  t.after(() => { if (was) globalThis.document = was; else delete globalThis.document; });
  let picture = () => [0, 0, 0], frames = 0, set = { [print]: true, goesOn, wave }, blur = { blurActive: false, blurTaps: 0, effectiveTaps: 0, blurPasses: 0, blurJitter: false };
  const drawn = () => { const out = new Uint8ClampedArray(4 * SIDE * SIDE); for (let i = 0; i < SIDE * SIDE; i++) out.set([...picture(((i % SIDE) + 0.5) / SIDE, (Math.floor(i / SIDE) + 0.5) / SIDE), 255], 4 * i); return out; };
  const canvas = canvasOf(css, SIDE, SIDE, drawn), resting = canvasOf('fluid-gl', SIDE, SIDE, engine('its canvas'));
  const c2El = canvasOf('', SIDE, SIDE, () => new Uint8ClampedArray(4 * SIDE * SIDE)), m = makeModel(parseSignature(sig)), camAcc = createCameraAccumulator();
  c2El.parentElement = { querySelector: (s) => (s === 'canvas.fluid-gl' ? resting : s === `canvas.${css}` ? canvas : null) };
  const renderer = {
    canvas, isForming: () => !!forming?.(), blurInfo: () => blur, getGpuMetrics: none,
    // (the numbers of the Waves' grid stand beside those of the picture, and are no size of it)
    stats: () => ({ frames, scale: 1, ppt: 1, ready: true, active: true, fboPasses: 1, w: 180, h: 170, steps: 700, left: 0, ...blur }),
  };
  const fluid = {
    hasDomain: yes, isActive: yes, isRunning: yes, isPainting: no, standsIn: yes, isFields: () => print === 'fields', isWaves: () => print === 'waves', getOwnGL: () => renderer, getOwnMetrics: none, getJetSet: () => set,
    consumeTransitions: () => leftOver.splice(0), getMode: () => 'pan', getJetsLook: () => 'glow', stats: () => ({ simRes: 256, dyeRes: 1024, pxPerTexel: 2.9, viscosity: 0.05, tc: 'c2.1.1.1.1' }),
    getFidelityMetrics: engine('its measures'), getSceneTex: engine('its scene'), getStepClock: engine('its steps'), getTcDye: engine('its ink'), getGpuMetrics: engine('its card\'s time'), getGlContext: none, isJetsOn: yes,
  }, leftOver = [];
  // (a unit of the surface is as wide as the pane here, and `wave` is told in panes)
  const disc = { rect: () => ({ width: 640, height: 640 }), paintView: () => ({ W: 640, H: 640, originScale: 640 }), Rpx: () => 300, scaleE: 100, cellScale: 1, moving: no, holding: no, renderPath: () => '', marksShown: () => ({ off: true }), names: () => [], isGlActive: no, blurInfo: engine('the pane\'s shutter'), fitW: () => 640 };
  const pf = createPageFidelity(withPage({
    rootEl: canvasOf(), fpsBtn: null, fpsCanvas: null, c2El, c3El: canvasOf('', 0, 0), isDark: yes, getModel: () => m, getPrint: () => ({ kind: print }), getDisc: () => disc, getFluid: () => fluid,
    getChainGl: none, getMotionPacer: () => ({ snapshot: () => ({ hz: 60, div: 1, drawHz: 60 }), hz: () => 60, div: () => 1, drawHz: () => 60 }), getStage: none, getPaneBridge: () => ({ on: false, getGl: none }), getPane: none,
    getPlayCtrl: () => ({ getPlay: none, isPrintPaused: no, playSummary: none }), getFluidInitStats: () => ({}), getFstate: () => fstate, getLodGov: () => ({ velEma: 0 }), getSlideSettleFrames: () => 0, decSlideSettleFrames: noop,
    getFrameDrawCount: () => frames, getLastFrameBlurred: no, isInTick: no, isShown2: yes, isShown3: no, fluidy: yes, activeChart: () => chart, isRosette: no, getPatZoom: () => 1, getTimes: () => ({}), fitMain: noop, request: noop, ...more,
  }));
  t.after(() => { pf.getSkipLog()?.close(); pf.meter.clearSurfaceProbe(); pf.meter.clearFidelityReadbackTimer(); });
  clock.now += 2000;                                        // (past what the meters let be as the page opens)
  /** Was it looked at? */
  const show = async (next, of = {}) => {
    const { reads } = canvas; picture = next; frames++; clock.now += FRAME;
    Object.assign(blur, of.blur); Object.assign(fstate, { didMove: false, drewPattern2: true }, of.fstate);
    of.camera?.(camAcc);
    pf.afterFrameFidelity({ t: clock.now, dtSec: FRAME / 1000, pace: { hz: 60, div: 1 } }, { blurNow: false, activeDraw: true, camAcc, cameraSnap: { view: m.st.view } });
    await new Promise((r) => { setImmediate(r); });         // (a look that nobody can wait for is read after the frame)
    return canvas.reads > reads;
  };
  const counted = () => { clock.now += 1000; const { pops, events, anomalies, ...rest } = pf.fidelity.get(); return { pops, kinds: events.map((e) => e.channel || e.kind), anomalies: anomalies.map((a) => a.kind), ...rest }; };
  return { pf, show, counted, canvas, resting, leftOver, begin: (goesOn) => { set = { [print]: true, goesOn, wave }; } };
}

// ---- films of the kinds that a differential equation gives, each a function of the time that gives the picture of that moment, and named by what it shows: what the meters are to bear and to see whichever equations the print has.
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), clamp = (v) => Math.max(0, Math.min(1, v)), smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const to8 = (c) => c.map((v) => 255 * clamp(v)), turned = (x) => x - Math.round(x), INKS = [[[0.95, 0.35, 0.2], [1, 0.72, 0.4]], [[0.15, 0.45, 0.95], [0.5, 0.8, 1]], [[0.2, 0.75, 0.45], [0.65, 0.95, 0.7]]];
const FILMS = {
  rings: (s) => (u, v) => {
    const left = u < 0.5, x = u - (left ? 0.25 : 0.75), y = v - 0.5, p = Math.abs(turned(s + Math.atan2(y, x) / TAU - 5 * Math.hypot(x, y))), [a, b] = INKS[left ? 0 : 1], step = (w) => clamp((w - p) / 0.05 + 0.5);
    let c = a.map((k) => 0.2 * k); c = mix(c, a.map((k) => 0.52 * k), step(0.39)); c = mix(c, a, step(0.3)); c = mix(c, b, step(0.19)); return to8(mix(c, mix(b, [1, 1, 1], 0.8), step(0.055)));
  },
  gems: (s) => (u, v) => {
    const of = (k) => Math.cos(TAU * (s + k / 3)) * (Math.cos(TAU * (3 * u + 0.2 * k)) + Math.cos(TAU * (3 * v + 0.3 * k)) + Math.cos(TAU * (2 * u - 2 * v + 0.1 * k))) / 2, all = [0, 1, 2].map(of), x = Math.max(...all), k = all.indexOf(x), lit = smooth(-0.05, 0.05, x);
    return to8(mix([0.55, 0.4, 0.15], INKS[k][0].map((c) => c * (0.38 + 0.62 * clamp(Math.abs(x)))), lit));
  },
  jigsaw: (s) => (u, v) => {
    const i = (Math.floor(3 * u + 0.3 * Math.sin(5 * v)) + 2 * Math.floor(3 * v + 0.3 * Math.sin(6 * u)) + 9) % 3, l = smooth(-0.9, 0.9, Math.cos(TAU * (s - 1.5 * Math.hypot(u - 0.4, v - 0.6)))), hi = 0.5 * smooth(0.45, 1, 2 * l - 1);
    return to8(INKS[i][0].map((k) => k * (0.34 + 0.66 * l) * (1 - hi) + hi * (0.35 * k + 0.65)));
  },
  weather: (s) => (u, v) => {
    const a = 0.5 * (Math.cos(TAU * (s + 2 * u + 0.4 * Math.sin(TAU * (v + 0.15 * s)))) + Math.cos(TAU * (s - 1.6 * v + 0.5 * Math.cos(TAU * (u - 0.1 * s))))), f = smooth(0.02, 0.75, Math.abs(a)), h = smooth(0.55, 1.05, Math.abs(a));
    return to8((a > 0 ? mix([1, 0.78, 0.36], [1, 0.97, 0.88], h) : mix([0.1, 0.3, 0.78], [0.55, 0.82, 1], h)).map((k) => 0.02 + 0.975 * f * k));
  },
  clouds: (s) => (u, v) => {
    const r2 = 1.4 * (0.4 + Math.cos(TAU * 1.5 * u) * Math.cos(TAU * v)) ** 2, ph = TAU * (s + 0.3 * Math.sin(TAU * u)), l = 1 - Math.exp(-r2);
    return to8([0.55 + 0.4 * Math.cos(ph), 0.45 + 0.35 * Math.cos(ph - 2.1), 0.6 + 0.35 * Math.cos(ph + 2.1)].map((k) => k * l));
  },
  // (thin lines of light that swim over an even ground, as on the floor of a pool)
  net: (s) => (u, v) => {
    const f = Math.sin(TAU * 1.5 * u + 1.2 * Math.sin(TAU * (v + s))) + Math.sin(TAU * 1.5 * v + 1.2 * Math.sin(TAU * (u - s)));
    return to8(mix([0.05, 0.3, 0.45], [0.85, 1, 0.98], smooth(0.4, 0.05, Math.abs(f))));
  },
};
/** The film at the n-th picture of a visit. */
const at = (film, n) => film((n * FRAME) / 1000 / TC_PERIOD);
/** Of a print that goes on by itself three pictures in a row are looked at, and then none for eight (meter-probes.js, RUN): the first of a visit, the 12th, the 23rd, the 34th … with the two after each. What happens in one picture is
 * seen where that one and the one before it are looked at: here it is. */
const SEEN = 34;

test('the picture of the Waves and of the Ripples is their own canvas to the meters, and the engine that rests under them is asked for nothing', async (t) => {
  for (const [print, css] of OWN) {
    const { pf, show, counted, canvas, resting } = await metersOver(t, print, css);
    for (let n = 0; n < 60; n++) await show(at(FILMS.rings, n));
    const now = counted();
    assert.ok(canvas.reads >= 12, `${print}: looked at ${canvas.reads} times`);
    assert.equal(resting.reads, 0);
    assert.deepEqual([now.source, now.ppt, now.simPpt, now.grade, now.canvasW, now.canvasH, now.simRes, now.dyeRes], [print, 1, 1, 'sharp', SIDE, SIDE, 0, 0], print);
    assert.ok(now.spatial.valid && now.spatial.lumaStd > 0.08, `${print}: a picture is there: ${now.spatial.lumaStd}`);
    const counts = pf.activeGpuMetrics();
    assert.deepEqual([counts.source, counts.renderW, counts.renderH, counts.fboPasses], [css, SIDE, SIDE, 1], `${print}: and the card's numbers are of that canvas`);
  }
});

test('a black picture that is planted on that canvas is told: one alone as a step of the picture, and one that stays as a picture that is gone', async (t) => {
  for (const [print, css] of OWN) for (const film of ['rings', 'jigsaw', 'net']) {
    const one = await metersOver(t, print, css), looked = [];
    for (let n = 0; n < 50; n++) if (await one.show(n === SEEN ? () => [0, 0, 0] : at(FILMS[film], n))) looked.push(n);
    assert.deepEqual(looked.filter((n) => Math.abs(n - SEEN) < 9), [SEEN - 1, SEEN, SEEN + 1], 'the pictures that are looked at');
    assert.ok(one.counted().kinds.includes('blank-pop'), `${print}, ${film}: ${one.counted().kinds}`);
    const { show, counted } = await metersOver(t, print, css);
    for (let n = 0; n < 40; n++) await show(at(FILMS[film], n));
    for (let n = 0; n < 60; n++) await show(() => [0, 0, 0]);
    const now = counted();
    assert.ok(now.kinds.includes('blank-pop') && now.anomalies.includes('content-vanished') && now.blankFrames >= 4, `${print}, ${film}: ${now.kinds} | ${now.anomalies} | ${now.blankFrames}`);
  }
});

test('so near that a part of one wave fills the pane it is of one tone for a moment, and is no blank screen; a picture that is gone is one there as well, and one of one tone where there are waves to be seen', async (t) => {
  // (between two lines of light on the floor of a pool: the net goes out to an even tone and comes again)
  const film = (n) => { const lit = smooth(12, 40, Math.abs(n - 60)); return (u, v) => mix([15, 14, 19], at(FILMS.net, n)(u, v), lit); };
  for (const [wave, isGone, says] of [[5, false, false], [5, true, true], [0.3, false, true]]) {
    const { show, counted } = await metersOver(t, 'fields', 'fields-gl', { wave });
    for (let n = 0; n < 130; n++) await show(isGone && n > 55 && n < 85 ? () => [0, 0, 0] : film(n));
    const now = counted();
    assert.equal(now.anomalies.some((kind) => /^(?:content-vanished|blank-screen)$/.test(kind)), says, `a wave of ${wave} panes${isGone ? ', and nothing there' : ''}: ${now.anomalies} | ${now.blankFrames}`);
    if (!says) assert.deepEqual([now.kinds, now.anomalies, now.blankFrames], [[], [], 0]);
  }
});

// (rings that run on by a third of a round at once are as light, as full and as coloured as they were. Until that day the meter went by such measures of the whole picture, and of the leaps of a train of waves it told none:
// src/fidelity.js, filmLeap)
test('a leap that is planted in any of the films is a pop: another moment of it, the picture beside itself, other colors, a step of the light', async (t) => {
  const FAULTS = {
    'a third of a round on': (film, n) => at(film, n + 120), 'half a round on': (film, n) => at(film, n + 180), 'a fifth of the pane aside': (film, n) => (u, v) => at(film, n)(u + 0.2, v),
    'reds and blues changed over': (film, n) => (u, v) => at(film, n)(u, v).reverse(), 'a sixth darker': (film, n) => (u, v) => at(film, n)(u, v).map((c) => 0.83 * c),
  };
  for (const [name, film] of Object.entries(FILMS)) for (const [what, leap] of Object.entries(FAULTS)) {
    const { show, counted } = await metersOver(t, 'fields', 'fields-gl');
    for (let n = 0; n < 50; n++) await show(n < SEEN ? at(film, n) : leap(film, n));
    assert.ok(counted().pops, `${name}, ${what}`);
  }
});

test('its own film, looked at for two rounds of it, has no pop, whichever it is, and is no blank picture', async (t) => {
  for (const [name, film] of Object.entries(FILMS)) {
    const { show, counted } = await metersOver(t, 'fields', 'fields-gl');
    for (let n = 0; n < 720; n++) await show(at(film, n));
    const now = counted();
    assert.deepEqual([now.pops, now.kinds, now.anomalies], [0, [], []], name);
    assert.ok(now.readbacks > 150, `${name}: ${now.readbacks} looks`);
  }
});

test('a field that has just begun forms in a second or two, many of its steps to a picture: that is no pop, and from then on a leap is one again; a slider that carries the field on is watched all the while', async (t) => {
  // (the film of one equation; another is chosen at the picture SEEN, and grows out of a dim seed by a third as much again in every picture, for half a second: from one to the next that is more than any film goes by itself)
  const run = async (goesOn, leaps = false) => {
    let n = 0; const { show, counted, begin } = await metersOver(t, 'fields', 'fields-gl', { forming: () => n >= SEEN && n < SEEN + 30 }), grown = (n) => (u, v) => at(FILMS.weather, n)(u, v).map((c) => c * Math.min(1, 0.08 * 1.35 ** (n - SEEN)));
    for (; n < 110; n++) { if (n === SEEN) begin(goesOn); await show(n < SEEN ? at(FILMS.rings, n) : leaps && n >= SEEN + 55 ? at(FILMS.clouds, n) : grown(n)); }
    return counted().kinds;
  };
  assert.deepEqual(await run(false), [], 'as it forms');
  assert.ok((await run(false, true)).length > 0, 'and once it has formed a leap is seen');
  assert.ok((await run(true)).length > 0, 'one that goes on from what stood there is no new picture: a leap under a slider is his to see');
  // (one that is there at once, because it had been worked out before, is another picture all the same)
  const { show, counted, begin } = await metersOver(t, 'fields', 'fields-gl');
  for (let n = 0; n < 60; n++) { if (n === SEEN) begin(false); await show(at(n < SEEN ? FILMS.rings : FILMS.clouds, n)); }
  assert.deepEqual(counted().kinds, []);
  // (and a pool begins as still water, one even tone, which is no screen that went blank; the page says that another picture comes: print-settings.js, setFieldLook)
  let k = 0; const water = await metersOver(t, 'fields', 'fields-gl', { forming: () => k >= SEEN && k < SEEN + 40 }), still = [14, 13, 16];
  for (; k < 110; k++) {
    if (k === SEEN) { water.begin(false); water.pf.fidelity.suppress(450); }
    const lit = Math.max(0, Math.min(1, (k - SEEN - 12) / 25));
    await water.show(k < SEEN ? at(FILMS.rings, k) : (u, v) => mix(still, at(FILMS.net, k)(u, v), lit));
  }
  const now = water.counted();
  assert.deepEqual([now.kinds, now.anomalies], [[], []]);
});

test('what the engine switched as it was put aside is no switch of this picture\'s', async (t) => {
  const { pf, show, leftOver } = await metersOver(t, 'fields', 'fields-gl');
  pf.initTelemetry({ app: 'orbiflow', search: '', hash: '#k=3333&print=fields', perf: { summary: () => ({ stages: {} }) }, loop: {}, cardsEl: null, getCatalogOpenSnap: none, getUiFlags: () => ({}) });
  leftOver.push({ kind: 'dye-res', fromRes: 1024, toRes: 512, fromPx: 100, toPx: 50 });
  for (let n = 0; n < 30; n++) await show(at(FILMS.jigsaw, n));
  assert.equal(leftOver.length, 0, 'it was taken');
  const entry = pf.getSkipLog().flush('manual');
  assert.deepEqual([entry.tierEvents, entry.pops], [[], 0]);
});

test('an episode says the print, whose picture it was and how fine that is, and nothing of the grid, the ink and the thickness of the engine that rests', async (t) => {
  for (const [print, css] of OWN) {
    const { pf, show } = await metersOver(t, print, css), ui = { mainTab: 'pattern', marksOn: true, visc: 0.05, multiscale: true };
    pf.initTelemetry({ app: 'orbiflow', search: '', hash: `#k=3333&print=${print}`, perf: { summary: () => ({ stages: { [`${print}.render`]: { mean: 1.2, p95: 2, max: 3 } } }) }, loop: {}, cardsEl: null, getCatalogOpenSnap: none, getUiFlags: () => ui, addressNow: () => `k=3333&print=${print}&tc=c2.1.1.1.1` });
    for (let n = 0; n < 60; n++) await show(at(FILMS.clouds, n));
    const entry = pf.getSkipLog().flush('manual');
    assert.deepEqual([entry.print, entry.fidelity.source, entry.fidelity.simRes, entry.fidelity.dyeRes, entry.gpuMetrics.source], [print, print, 0, 0, css]);
    const { simRes, dyeRes, pxPerTexel, visc, tc } = entry.solver;
    assert.deepEqual({ simRes, dyeRes, pxPerTexel, visc, tc }, { simRes: null, dyeRes: null, pxPerTexel: 1, visc: null, tc: 'c2.1.1.1.1' });
    assert.ok(!('visc' in entry.diagnostics.ui) && !('multiscale' in entry.diagnostics.ui) && entry.diagnostics.ui.marksOn === true, JSON.stringify(entry.diagnostics.ui));
    assert.equal(entry.primaryAction, 'ambient', `${print}: at rest it goes on by itself`);
    assert.equal(entry.topStages[0]?.name, `${print}.render`);
  }
});

test('its frame has a name of its own among the page\'s stages, the Ripples\' theirs, and the engine\'s none, for that one tells of its own', () => {
  let up = '';
  const seen = [], stages = () => perf.ring(1)[0]?.stages ?? {}, fluid = { hasDomain: yes, isActive: yes, wasShut: no, isAwaited: no, isFields: () => up === 'fields', isWaves: () => up === 'waves', stepAndRender() { for (const from = performance.now(); performance.now() - from < 0.5;); } };
  const { stepFluid } = createPageFluidStep({
    page: { view: { m: {} }, hand: { glide: null, lastGestureTouch: false } }, disc: { moving: no, holding: no, pinched: no }, fluid, playCtrl: { getPlay: none }, camAcc: { frame: { H: null, E: null } }, fstate: {}, fluidy: yes, shown2: yes, getActiveTouchPtrs: () => new Set(),
    pageFidelity: { getLastGlRendererSeen: () => 'a card' },
  });
  for (up of ['fields', 'waves', 'jets']) { perf.beginFrame(); stepFluid({ dtSec: 1 / 60, pace: null }); perf.endFrame(); seen.push(Object.keys(stages()).filter((name) => /render$/.test(name) && stages()[name] > 0)); }
  assert.deepEqual(seen, [['fields.render'], ['waves.render'], []]);
});

test('a hand that throws it by 44 px a picture leaves no ghost where its shutter ran, and one in every picture where it did not', async (t) => {
  const spin = (camAcc) => { camAcc.resetFidelity(); camAcc.addE([1, 0, 0.44, 0], true); };
  for (const [print, css] of OWN) for (const [shut, ghosts] of [[true, 0], [false, 8]]) {
    const { show, counted } = await metersOver(t, print, css, { sig: '442', chart: 'plane' }), blur = { blurActive: shut, blurTaps: shut ? 90 : 0, effectiveTaps: shut ? 45 : 0, blurPasses: shut ? 2 : 0, blurSteps: shut ? 2 : 0 };
    for (let n = 0; n < 8; n++) await show(at(FILMS.rings, n), { blur, fstate: { didMove: true, fluidShutNow: true }, camera: spin });
    const { ghost } = counted();
    assert.equal(ghost.ghostFrames, ghosts, `${print}, the shutter ${shut ? 'open' : 'shut'}: ${ghost.maxScore} at ${ghost.stepPx} px`);
  }
});

test('its thin lines leave the most of a ghost, evenly exposed; behind the soft end that its shutter has nothing is counted, at any speed of a hand', () => {
  const of = (stepPx, steps, edges = PRINT_EDGES.fields, spanPx = 864) => computePerceptualGhosting({ stepPx, dtMs: FRAME, drawHz: 60, screenHz: 60, dpr: 2, blurActive: true, blurTaps: 4 * stepPx, blurPasses: 2, blurSteps: steps, spanPx, edges }).score;
  // (Play at 16 times on the ball at the iPad's size, 48.7 px a picture: his Voronoi counted, src/ghost-model.js)
  assert.ok(of(48.7, 1) > of(48.7, 1, PRINT_EDGES.chain) && of(48.7, 1, PRINT_EDGES.chain) >= 0.4 && of(48.7, 1, PRINT_EDGES.waves) < 0.4, `${of(48.7, 1)}, and the Voronoi ${of(48.7, 1, PRINT_EDGES.chain)}`);
  for (const span of [864, 963, 443]) for (const px of [3, 6, 9, 12, 14, 16, 18, 21, 24, 32, 48, 64, 100, 200]) { const score = of(px, 1 + softEnd(px, 2, px, span), PRINT_EDGES.fields, span); assert.ok(score < 0.4, `${px} px a picture in a pane of ${span}: ${score}`); }
});

test('before a frame of its own has been measured the page\'s other look finds it on its own canvas too, and never on the engine\'s', () => {
  for (const [print, css] of OWN) {
    const asked = [], own = canvasOf(css, SIDE, SIDE, noop), c2El = canvasOf('', SIDE, SIDE, noop), was = globalThis.document;
    c2El.parentElement = { querySelector: engine('a canvas by its name') };
    globalThis.document = {};
    try {
      const probes = createCanvasProbes({
        looker: { lookAt: (el) => asked.push(el) > 0, look: assert.fail }, getC2El: () => c2El, isShown2: yes, isInTick: no, fluidy: yes, getPrint: () => ({ kind: print }), getModel: () => ({ kind: 'H' }), activeChart: () => 'disc',
        getDisc: () => ({ isGlActive: no, hasGlProbePending: no }), getFluid: () => ({ hasDomain: yes, isActive: yes, standsIn: yes, getOwnGL: () => ({ canvas: own }) }),
      }, { fidelity: createFidelityTracker(), sample: noop, readBack: noop, printKind: () => print, isMobile: no, isIdleMobile: no });
      probes.maybeScheduleNonFluidProbe({ force: true, source: print });
      assert.equal(probes.runNonFluidProbe(), true);
      assert.deepEqual(asked, [own], print);
      probes.reset();
    } finally { if (was) globalThis.document = was; else delete globalThis.document; }
  }
});

test('the hole that a print may leave at the plane\'s infinity is looked for on the canvas in front; while there is none nothing is looked at, the engine\'s least of all', () => {
  const G = { chart: 'riemann', subtype: 'wallpaper', riemannView: [1, 0, 0, 0, 1, 0, 0, 0, -1], Rpx: 200, W: 400, H: 400, cx: 200, cy: 200 }, own = canvasOf('fields-gl', 400, 400), resting = canvasOf('fluid-gl', 400, 400);
  const canvas = { parentElement: { querySelector: (s) => (s === 'canvas.fluid-gl' ? resting : assert.fail(s)) } }, looks = (from) => { const seen = []; createRiemannPoleMeter().frame({ t: 1000, geom: () => G, canvas, fluid: true, looker: { look: (paint) => paint({ clearRect: noop, drawImage: (src) => seen.push(src) }) }, ...from }); return seen; };
  assert.deepEqual(looks({ own }), [own]);
  assert.deepEqual(looks({ own: null }), []);
  assert.deepEqual(looks({}), [resting], 'the Jets\' is the engine\'s');
});

// ---- the whole page, built, in plain Node (tools/lib/page-twin/): that its loop hands the meters the renderer that is in front
test('on the whole page the Jets give way to the Waves, each of their equations is chosen, and the Ripples come: each episode is of the print that it names, looked at on its own canvas, and says nothing of the engine that rests', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fields-meters-')), env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), run = (js) => ({ act: 'run', js }), OTHERS = EQUATION_IDS.filter((id) => id !== FIELD_LOOK.equation);
  const says = (what, own = 'fields') => run(`const e = o.skipLog.flush('manual'), f = o.fidelity.get(), c = document.querySelector('canvas.${own}-gl'), { simRes, dyeRes, visc } = e.solver; return JSON.stringify({ what: ${JSON.stringify(what)}, own: '${own}', print: e.print, source: e.fidelity.source,
    card: e.gpuMetrics.source, solver: [simRes, dyeRes, visc, 'visc' in e.diagnostics.ui], px: [e.fidelity.canvasPx, c.width + 'x' + c.height], did: e.primaryAction, pops: e.pops, frames: e.frames, looks: f.readbacks, eq: o.fields().equation, awaited: o.fluid().awaited })`);
  const { lines, fell } = await playApart({ file: path.join(dir, 'index.html'), walk: { id: 'the meters over the Waves', device: 'laptop', address: '#k=3333&print=jets', theme: 'dark', brief: true, person: true, steps: [
    ...rest(120), run(`o.setPrint('fields')`), ...rest(200), says(FIELD_LOOK.equation), ...OTHERS.flatMap((id) => [run(`o.fieldLook({ equation: ${JSON.stringify(id)} })`), ...rest(120), says(id)]), run(`o.setPrint('waves')`), ...rest(120), says('the Ripples', 'waves'),
  ] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), []);
  const said = lines.filter((l) => l.startsWith('  gives "{')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
  assert.deepEqual(said.map((s) => s.what), [FIELD_LOOK.equation, ...OTHERS, 'the Ripples']);
  let looks = 0;
  for (const { what, own, print, source, card, solver, px, did, pops, frames, looks: n, eq, awaited } of said) {
    assert.deepEqual([print, source, card, did, pops, awaited], [own, own, `${own}-gl`, 'ambient', 0, false], what);
    assert.deepEqual(solver, [null, null, null, false], `${what}: the grid, the ink and the thickness`); assert.equal(px[0], px[1], `${what}: the size of its picture`);
    assert.ok(frames > 60 && n > looks, `${what}: ${frames} pictures, and ${n - looks} looks at them`); looks = n;
    if (own === 'fields') assert.equal(eq, what);
  }
});
