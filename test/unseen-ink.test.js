// Where time runs backwards ("Time + Color" with a time reversal) and all of the film has come in, both inks on show are the film's: nobody sees the ink that the fluid carries by itself, neither the piece's own nor that of a zoom's window. So it is
// neither laid nor carried then, nor moved along with the window; and the step or the frame that sees it again has it made new before anything reads it, of what was shown last (src/fluid-gl-film.js, readUnseen and renewInks). Until Thu 31 Dec 2026 it
// was carried all the time: a quarter of all that ∗442 seen from beyond asked of his phone's card, at 1.75 times, and two fifths on his laptop.
//
// The page's whole engine is led here, on the card that keeps what it is told (_fluid-card.js). Of every picture on that card it is known which program drew it last, and in which step or frame.
import test from 'node:test';
import assert from 'node:assert/strict';
import { recordingGL } from './_fluid-card.js';
import { uniformNamesOf, wholeText } from './_gl-mock.js';
import { streams } from './_film.js';
import { createFluidGL, FLUID_SHADERS } from '../src/fluid-gl.js';
import { createFluidZoomGL } from '../src/fluid-zoom-gl.js';
import { createFluidHypZoomGL } from '../src/fluid-hyp-zoom-gl.js';
import { createFluidSphereZoomGL } from '../src/fluid-sphere-zoom-gl.js';
import { createFbo } from '../src/gl-utils.js';
import { INK_E_FS, INK_H_FS } from '../src/fluid-gl-ink.js';
import { SPARK_LIT_FS } from '../src/fluid-shaders-sparks.js';
import { TURN_PROGRAMS } from '../src/fluid-turn-shaders.js';
import { buildSphereMrtShader, SPHERE_FLUID_SHADERS } from '../src/fluid-sphere-shaders.js';
import { zoomPasses } from '../src/fluid-zoom-step.js';
import { ZOOM_INK, ZOOM_PASSES, ZOOM_TURN_SHOW_FS } from '../src/fluid-flat-zoom-shaders.js';
import { HYP_ZOOM_INK, HYP_ZOOM_PASSES, HYP_ZOOM_TURN_SHOW_FS } from '../src/fluid-hyp-zoom-shaders.js';
import { SPHERE_ZOOM_PASSES, SPHERE_ZOOM_SPLAT_DYE_FS, SPHERE_ZOOM_TURN_SHOW_FS } from '../src/fluid-sphere-zoom-shaders.js';
import { makeModel, refresh, setLen } from '../src/model.js';
import { buildFluidDomain, picToDomMatrix, strokeSplats, tcSigOf } from '../src/fluid-domain.js';
import { buildJets, jetPackets, JET_ENGINE } from '../src/jets.js';
import { tcSet, tcClear, tcParse } from '../src/tc-store.js';
import { turnFor, turnSolveSteps, TURN_SOLVE, TURN_WALKS } from '../src/tc-turn.js';
import { resetFlags } from '../src/flags.js';
import { mul3 } from '../src/gl-math.js';

const LAPTOP = { W: 1717, H: 908, dpr: 2, name: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Max, Unspecified Version)' };
const TABLET = { W: 1376, H: 894, dpr: 2, coarse: true, name: 'Apple GPU' }, PHONE = { W: 448, H: 875, dpr: 2.25, coarse: true, name: 'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)' };

// ---- what a pass does, by the text of its program

const NAMES = new Map(), name = (head, texts) => { for (const [k, fs] of texts) if (typeof fs === 'string') NAMES.set(wholeText(fs), head + k); };
const windowOf = (sources, ink) => [...zoomPasses(sources, false).map((p) => [{ shiftInitP: 'filled', advectDyeP: 'carried', macCormackDyeP: 'corrected' }[p.name], p.fs]), ['laid', ink]];
name('film ', Object.entries(TURN_PROGRAMS).map(([k, [, fs]]) => [k, fs])); name('film ', [ZOOM_TURN_SHOW_FS, HYP_ZOOM_TURN_SHOW_FS, SPHERE_ZOOM_TURN_SHOW_FS].map((fs) => ['window', fs]));
name('', Object.entries(FLUID_SHADERS));
const BALL_INK = { SPLAT_DYE_FS: 'own laid', ADVECT_DYE_FS: 'own carried', MACCORMACK_DYE_FS: 'own corrected' };
for (const [k, fs] of Object.entries(SPHERE_FLUID_SHADERS)) for (const text of [fs, ...(/_FS$/.test(k) ? [3, 6].map((w) => buildSphereMrtShader(k, w)) : [])]) name('', [[BALL_INK[k] || `ball ${k}`, text]]);
name('own ', [['laid', INK_E_FS], ['laid', INK_H_FS], ['carried', FLUID_SHADERS.ADVECT_DYE_FS], ['corrected', FLUID_SHADERS.MACCORMACK_DYE_FS], ['lit', SPARK_LIT_FS]]);
for (const its of [[ZOOM_PASSES, ZOOM_INK.fs], [HYP_ZOOM_PASSES, HYP_ZOOM_INK.fs], [SPHERE_ZOOM_PASSES, SPHERE_ZOOM_SPLAT_DYE_FS]]) name('window ', windowOf(...its));
const samplersOf = new Map(), samplers = (src) => { if (!samplersOf.has(src)) samplersOf.set(src, [...src.matchAll(/uniform\s+(?:(?:highp|mediump|lowp)\s+)?sampler\w+\s+([^;]+);/g)].flatMap((m) => m[1].split(',').map((x) => x.trim().replace(/\[.*/, '')))); return samplersOf.get(src); };

/**
 * The passes since the last take(), each { name, told, reads: { a sampler: { tex, by, at, under } }, into }: which program drew last into the picture that it reads there, and in which step or frame of the engine, `card.at`. `under`: the same of what it was laid over.
 */
function passesOn(gl, draws) {
  const drew = new Map(), wrap = (key, more) => { const was = gl[key]; gl[key] = (...a) => { const r = was?.(...a); more(...a); return r; }; }, card = { at: 0 };
  let prog = null, onto = null, blends = false, list = [];
  wrap('shaderSource', (s) => { s.names = uniformNamesOf(s.src); }); wrap('attachShader', (p, s) => { if (s.type === gl.FRAGMENT_SHADER) p.fs = s.src; }); wrap('useProgram', (p) => { prog = p; });
  wrap('enable', (k) => { if (k === gl.BLEND) blends = true; }); wrap('disable', (k) => { if (k === gl.BLEND) blends = false; });
  wrap('bindFramebuffer', (_t, f) => { onto = f; }); wrap('clear', () => { for (const tex of Object.values(onto?.all || {})) drew.set(tex, { by: 'cleared', at: card.at }); });
  wrap('drawArrays', () => {
    const { u, units, all } = draws.at(-1), reads = Object.fromEntries(samplers(prog.fs).map((k) => { const tex = units[[u[k] ?? 0].flat()[0]] || null; return [k, { tex, ...(drew.get(tex) || { by: 'nobody', at: -1 }) }]; }));
    // (the hyperbolic window has the film's two layers brought over to its own frame, by the program that fills it)
    const its = NAMES.get(wholeText(prog.fs)) || 'other', name = its === 'window filled' && reads.uParent?.by === 'film layer' ? 'film brought' : its;
    for (const tex of all) if (tex) drew.set(tex, { by: name, at: card.at, under: blends ? drew.get(tex) : reads.uTarget || null });
    list.push({ name, told: u, reads, into: all[0] || null });
    draws.length = 0;
  });
  card.take = () => { const all = list; list = []; return all; };
  return card;
}
/** The passes that fill, lay or carry an ink which the fluid carries by itself, or a flow that it is carried by in a window; and how many there are of each name. */
const isOwn = ({ name }) => /^(own|window) /.test(name), namesOf = (passes) => passes.map((x) => x.name), tally = (passes) => { const n = {}; for (const k of namesOf(passes)) n[k] = (n[k] || 0) + 1; return n; };

/** The engine with the Jets of `view`, [signature, assignment, chart, zoom], led as the page's loop leads it (fluid-step.js, fluid-turn-solve.js). `refuses`: the text of a program that the card will not have. */
function open([sig, text, chart, zoom], device = LAPTOP, { refuses = null } = {}) {
  resetFlags();
  let now = 1000; Object.defineProperty(performance, 'now', { value: () => now, configurable: true, writable: true });                 // (the time is the test's own: on a busy machine a pause between two frames is a rest)
  const { gl, draws } = recordingGL(), was = Object.fromEntries(['document', 'window', 'screen'].map((k) => [k, globalThis[k]])), card = passesOn(gl, draws);
  if (refuses) { const status = gl.getProgramParameter; gl.getProgramParameter = (p, k) => (k === gl.LINK_STATUS && p.fs === refuses ? false : status(p, k)); }
  const heard = {}, canvas = { width: 0, height: 0, style: {}, setAttribute() {}, getAttribute: () => null, addEventListener(what, fn) { (heard[what] ??= []).push(fn); }, getContext: () => gl, parentElement: { insertBefore() {} } };
  globalThis.document = { createElement: () => canvas }; globalThis.screen = { width: device.W, height: device.H };
  globalThis.window = { innerWidth: device.W, innerHeight: device.H, devicePixelRatio: device.dpr, matchMedia: (q) => ({ matches: /coarse/.test(q) && !!device.coarse }), addEventListener() {}, removeEventListener() {} };
  const param = gl.getParameter, own = new Map([[gl.RENDERER, device.name], [gl.MAX_DRAW_BUFFERS, 8], [gl.MAX_COLOR_ATTACHMENTS, 8]]); gl.getParameter = (k) => own.get(k) ?? param(k);
  const f = createFluidGL(canvas, {});
  f.setVisible(true); f.setTuning({ ...JET_ENGINE, multiscale: false });
  // (stars are afloat, as in the page: on a flat and on a hyperbolic piece the eye is given a picture of its own, the ink with them over it, and that is an ink which nobody sees as well)
  f.setSpecks({ n: 12 });
  const e = {
    f, gl, card, sig, text, chart, zoom, tier: 0, W: device.W, H: device.H, on: true, films: false, clock: 0, gain: 0, most: 1, shift: [0, 0], count: { ms: 0, steps: 0, childMs: 0, childSteps: 0 },
    /** Another piece, as an address or a press on a chip puts one on (`of`: of that surface), or a slider, which takes the ink there is along (`kept`). */
    put(text, change = null, kept = true, of = e.sig) {
      const m = makeModel(e.sig = of); if (change) { change(m); refresh(m); } tcClear(); if (text) tcSet({ ...tcParse(text), sig: tcSigOf(m) });
      const d = buildFluidDomain(m), set = buildJets(m, d); Object.assign(e, { m, d, set, turn: turnFor(d), back: set.jets.map((j) => !!(d.tc && d.tc.vals[j.tcv].r)) });
      card.at++; f.setDomain(d, { preserve: kept, burst: false, chart: e.chart });
      return card.take();
    },
    tell() { f.setHoldClock(e.clock); f.setTurn({ on: e.on, films: e.films, clock: e.clock, gain: e.gain, nozzle: e.set.radius, jets: e.set }); },
    /** A step of the running print, `dt` seconds on the jets' clock. (`most`: so much of the film comes in, and no more) */
    step(dt = 1 / 60) {
      e.clock += dt; card.at++;
      jetPackets(e.set, e.clock, dt, undefined, e.films).forEach((p, i) => { if (!(e.films && e.back[i])) f.queueSplat(p); });
      e.gain = e.on && f.turnStats().ready ? Math.min(e.most, e.gain + dt / TURN_SOLVE.ramp) : 0;
      e.tell(); f.step(dt, { tier: e.tier, stepClock: e.count });
      return card.take();
    },
    frame() {
      now += 1000 / 60; card.at++;
      f.render({ W: e.W, H: e.H, dpr: device.dpr, chart: e.chart, zoom: e.zoom, picToDom: moved(e.d, picToDomMatrix(e.m, e.d), ...e.shift), dark: true, jets: true, tier: e.tier, kind: e.d.kind, subtype: e.d.frieze ? 'frieze' : e.d.rosette ? 'rosette' : 'wallpaper' });
      return card.take();
    },
    /** All of the film: on a flat or a hyperbolic piece by a flow that is given and the walks over it, on a ball by a solve. And so many pictures of it, in which a zoom's window comes. */
    solve(pictures = 40) {
      e.films = true;
      for (let k = 0; k < 3; k++) { e.step(); e.frame(); }
      if (e.d.kind === 'S') for (let k = 0; k < turnSolveSteps(e.turn.period) + 60 * TURN_SOLVE.ramp + 2; k++) { e.step(); if (k % 30 === 29) e.frame(); }
      else {
        assert.ok(f.giveTurnFilm({ ...streams(16, 16, 36), start: e.clock }), 'the film takes the flow');
        for (let k = 0; k < TURN_WALKS; k++) assert.ok(f.walkTurn(k, TURN_WALKS), `the walk ${k}`);
        e.gain = e.most; e.tell();
      }
      for (let k = 0; k < pictures; k++) { e.step(); e.frame(); }
      assert.deepEqual([f.turnStats().ready, f.turnStats().gain, f.turnStats().misses], [true, e.most, 0], 'the film is whole, and so much of it is shown');
      return e;
    },
    /** One dab of a hand. */
    dab(x = 0.1) { const at = (s) => (e.d.kind === 'S' ? { p: [Math.sin(s), 0.3, Math.cos(s)] } : e.d.kind === 'E' ? { p: [s, 0.1, 1] } : { p: [s, 0.1, Math.hypot(1, s, 0.1)] }); for (const p of strokeSplats(e.m, e.d, at(x), at(x + 0.02), [0.5, 0.25, 0.125], { chart: e.chart, zoom: e.zoom, maxSteps: 1 })) f.queueSplat(p); },
    /** The browser takes the drawing context away. */
    lose() { for (const fn of heard.webglcontextlost) fn({ preventDefault() {} }); },
    isWindowed: () => !!f.getFidelityMetrics().childActive,
    end() { f.dispose?.(); delete performance.now; tcClear(); resetFlags(); for (const [k, v] of Object.entries(was)) if (v === undefined) delete globalThis[k]; else globalThis[k] = v; },
  };
  e.put(text, null, false); e.frame(); e.put(text, null, false);
  return e;
}
/** The picture dragged by (x, y): a flat piece slides under it, and the others turn. */
function moved(d, at, x, y) {
  if (d.kind === 'E') { const Vi = at.Vi.slice(); Vi[2] += x; Vi[5] += y; return { ...at, Vi }; }
  const isBall = d.kind === 'S', key = isBall ? 'view' : 'M', c = isBall ? Math.cos(x) : Math.cosh(x), s = isBall ? Math.sin(x) : Math.sinh(x), R = [c, 0, s, 0, 1, 0, isBall ? -s : s, 0, c], M = at[key];
  return { ...at, [key]: isBall ? mul3(R, M) : mul3(M, R) };
}
const nameOf = ([sig, text, chart, zoom], device) => `${sig} ${text}, ${chart} at ${zoom}, ${device === PHONE ? 'the phone' : device === TABLET ? 'the iPad' : 'the laptop'}`;

/** Every kind of piece, in the charts that have a zoom's window and in some without one: [signature, assignment, chart, zoom]. (A ball's film is found by a solve, which takes as long as six of the others: each of its views on one device) */
const ALL = [LAPTOP, TABLET, PHONE], VIEWS = [
  [['*442', 'c2.1.0.0_t2.r0.0.0', 'inverted', 1.75], ALL], [['*442', 't4.r1.r0.r0', 'plane', 1], ALL], [['*442', 'c2.1.0.0_t2.r0.0.0', 'riemann', 1], ALL], [['2222', 'c2.0.0.1_t2.0.0.r0', 'plane', 9], ALL],
  [['*∞∞', 't2.r0.r0', 'plane', 9], ALL], [['*∞∞', 't2.r0.r0', 'ring', 3], ALL], [['*.', 'c2.1_t2.r0', 'plane', 9], ALL],
  [['*642', 'c2.0.0.1_t2.0.0.r1', 'disc', 1], ALL], [['*642', 'c2.0.0.1_t2.0.0.r1', 'disc', 3], ALL], [['*642', 'c2.0.0.1_t2.0.0.r1', 'uhp', 3], ALL], [['*642', 'c2.0.0.1_t2.0.0.r1', 'klein', 3], ALL], [['22222', 'c2.1.0.1.0_t2.r0.0.r0.0', 'band', 1], ALL], [['iii', 'c2.1.1_t2.r0.0', 'uhp', 1], ALL],
  [['432', 't2.r0.0', 'globe', 3], [LAPTOP]], [['432', 't2.r0.0', 'stereo', 2], [TABLET]], [['432', 'c2.1.0_t2.r0.0', 'peirce', 4], [PHONE]], [['226', 't2.r0.r0', 'globe', 1], [LAPTOP]],
];
/** So many steps and frames, and their passes. */
function plays(e, n) { const all = []; for (let k = 0; k < n; k++) all.push(...e.step(), ...e.frame()); return all; }
/** What a visitor does while the film goes on, in fifty pictures: his hand moves the picture and zooms it, the card gets another level, the pane is made narrower, and the piece goes to another chart and back. */
function visit(e, each) {
  const { chart, zoom, W } = e, go = (n, at = () => {}) => { for (let k = 0; k < n; k++) { at(k); each(e.step()); each(e.frame()); } };
  go(6); go(8, (k) => { e.shift = [0.004 * k, 0.002 * k]; }); go(10, (k) => { e.zoom = zoom * 1.05 ** k; }); e.zoom = zoom; go(3);
  e.tier = 1; go(5); e.tier = 0; go(4); e.W = Math.round(0.8 * W); go(5); e.W = W;
  e.chart = { E: e.d.frieze ? 'ring' : e.d.rosette ? 'plane' : 'riemann', H: 'uhp', S: 'mercator' }[e.d.kind]; go(6); e.chart = chart; go(3);
}

test('while all of the film is there no pass fills, lays or carries an ink that the fluid carries by itself, on any kind of piece, in any chart, with a zoom\'s window and without; and all other passes are the very ones that they are while nine tenths of it are shown', () => {
  let windowed = 0, spared = 0;
  for (const [view, devices] of VIEWS) for (const device of devices) {
    const at = nameOf(view, device), [whole, most] = [1, 0.9].map((most) => {
      // (nine tenths of it first, in both: a window that comes with all of a film is there at once, and has another weight for a while)
      const e = open(view, device); e.most = 0.9; e.solve(); e.most = most; for (let k = 0; k < 8; k++) { e.step(); e.frame(); }
      assert.equal(e.gain, most);
      try { const all = []; let open = 0; visit(e, (passes) => { all.push(...passes); open += e.isWindowed(); }); return { own: all.filter(isOwn), others: all.filter((x) => !isOwn(x)), count: e.count, open }; } finally { e.end(); }
    });
    // (as it is while some of the fluid's own ink is seen: it is laid and carried in each of the 50 steps, and that of the window in each that this stands in)
    assert.ok(tally(most.own)['own laid'] >= 50 && tally(most.own)['own carried'] >= 50 && (view[0] === '432' || view[0] === '226' || tally(most.own)['own lit'] >= 50) && (!most.open || tally(most.own)['window carried'] > 0), `${at}, nine tenths of the film: ${JSON.stringify(tally(most.own))}`);
    assert.deepEqual(tally(whole.own), {}, `${at}: nobody sees these`);
    // (the flow, whose pressure and whose way of carrying the ink go by the window; the film; and what is drawn on the screen. With the same numbers, but for how much there is of the film)
    assert.deepEqual([namesOf(whole.others), whole.open], [namesOf(most.others), most.open], `${at}: the other passes`);
    const say = ({ name, told: { uGain, ...told } }) => JSON.stringify([name, told]), i = whole.others.findIndex((x, i) => say(x) !== say(most.others[i]));
    assert.ok(i < 0, `${at}: the pass ${i} of the others is told ${i < 0 || say(whole.others[i])} for ${i < 0 || say(most.others[i])}`);
    // (fluid-gl-child-step.js, recordZoomStep: the meters go by it, and the page's picture of how the Jets move)
    assert.deepEqual(whole.count, most.count, `${at}: the steps of the piece and of its window`);
    windowed += whole.open > 0; spared += most.own.length;
  }
  assert.ok(windowed > 30 && spared > 6000, `${windowed} views had a window, and ${spared} passes were spared`);
});

// ---- the ways out of a whole film

/** From the code (fluid-gl-film.js, fluid-turn-gl.js, fluid-turn-solve.js, fluid-gl-domain.js): what is done, before the next step or the next frame, and the kinds of piece that have it. */
const WAYS = [
  ['another assignment, with a reversal', 'EHS', (e) => e.put(OTHER[e.sig][0])], ['another assignment, without one', 'EHS', (e) => e.put(OTHER[e.sig][1])], ['no assignment', 'EHS', (e) => e.put('')],
  ['a Length', 'H', (e) => { const { key } = e.d, put = e.put(e.text, (m) => { const [[id, { len }]] = Object.entries(m.st.cuts); setLen(m, +id, 1.04 * len); }); assert.notEqual(e.d.key, key, 'the piece is another'); return put; }],
  ['its print makes way for another', 'EHS', (e) => { e.on = e.films = false; e.gain = 0; e.tell(); return e.card.take(); }],
  ['a solve begins', 'EHS', (e) => { e.films = false; }], ['the clock of a stopped print goes back', 'EHS', (e) => { e.clock -= 1; }], ['a hole in the clock', 'EHS', (e) => { e.clock += 1.2; }],
  // (and the page asks something of the film before the next step, by which the film is told so)
  ['less than all of it', 'EHS', (e) => { e.most = e.gain = 0.5; e.tell(); e.f.turnAwaited(); }], ['nozzles of another size', 'S', (e) => { e.set = { ...e.set, radius: 1.2 * e.set.radius }; }],
];
const OTHER = { '*442': ['t2.0.r0.0', 't2.1.0.0'], '*∞∞': ['t2.0.r0', 't2.1.0'], '*.': ['t2.r0', 't2.1'], '*642': ['t2.r0.0.0', 't2.1.0.0'], 22222: ['t2.r0.0.0.0', 't2.1.1.0.0'], 432: ['t2.0.r0', 't2.1.0'] };
/** From each kind of piece by all of them; and from the others, with a window and without, by one of each sort: the piece goes, the film goes, and some of it does. */
const FROM = [
  [['*442', 'c2.1.0.0_t2.r0.0.0', 'inverted', 1.75], LAPTOP, WAYS], [['22222', 'c2.1.0.1.0_t2.r0.0.r0.0', 'band', 1], TABLET, WAYS], [['432', 't2.r0.0', 'globe', 3], LAPTOP, WAYS],
  ...[[['*442', 'c2.1.0.0_t2.r0.0.0', 'inverted', 1.75], PHONE], [['*442', 't4.r1.r0.r0', 'plane', 1], LAPTOP], [['*∞∞', 't2.r0.r0', 'plane', 9], TABLET], [['*.', 'c2.1_t2.r0', 'plane', 9], LAPTOP], [['*642', 'c2.0.0.1_t2.0.0.r1', 'disc', 3], LAPTOP], [['*642', 'c2.0.0.1_t2.0.0.r1', 'disc', 1], PHONE], [['432', 't2.r0.0', 'globe', 1], PHONE]]
    .map((from) => [...from, WAYS.filter(([way]) => /^(another assignment, with a|a solve|less)/.test(way))]),
];
/** What an ink is drawn by. (The tables have names of their own, and so have the pictures of the flow's pressure) */
const INK = /^(own|window|film (show|ballShow|window))|^REMAP/;
/** What a pass is handed and does not read, by what it is told: the fluid's own ink where all is the film's, a layer of stars that there is none of, and what a window held that is filled anew. */
const isLeft = ({ name, told }, k) => (/^film (show|ballShow|window)/.test(name) ? (told.uGain >= 1 && /^u(Own|Ink)$/.test(k)) || (k === 'uStars' && !(told.uShine > 0)) : /^(window filled|film brought)$/.test(name) && ((k === 'uSelf' && !!told.uForceInit) || (k === 'uPrevTex' && !told.uHasPrevChild)));
/** The inks that these passes read though nobody has drawn them since the call `since`. */
const staleIn = (passes, since) => passes.flatMap((x) => Object.entries(x.reads).filter(([k, { by, at }]) => INK.test(by) && at < since && !isLeft(x, k)).map(([k, { by, at }]) => `${x.name} reads by ${k} what was ${by} ${since - at} calls before`));
/** What an ink was made of before anything was laid over it. */
const groundOf = (picture) => { let p = picture; while (p.under) p = p.under; return p; };

test('the first step or frame that sees the fluid\'s own ink again has it new before anything reads it, of what was shown last: by every way out of a whole film, on every kind of piece', () => {
  let ways = 0, windows = 0;
  for (const [view, device, its] of FROM) for (const [way, kinds, go] of its) for (const first of ['step', 'frame']) {
    if (!kinds.includes({ '*442': 'E', 432: 'S' }[view[0]] || 'H') && its === WAYS) continue;
    const at = `${nameOf(view, device)}: ${way}, seen by a ${first}`, e = open(view, device).solve(8);
    try {
      // (a window comes under a film that is there, with nothing of its own; or it had its own ink, which has rested since it stood still)
      if (view[0] !== '432') { e.most = e.gain = 0.9; for (let k = 0; k < 3; k++) { e.step(); e.frame(); } e.most = 1; for (let k = 0; k < 8; k++) { e.step(); e.frame(); } }
      const rest = [...e.step(), ...e.frame()], isWindowed = e.isWindowed(), shown = e.card.at, since = shown - 1;
      assert.deepEqual(tally(rest.filter(isOwn)), {}, `${at}: it has rested`);
      const put = go(e) || [];
      if (first === 'frame') e.tell();
      const calls = first === 'step' ? [e.step(), e.frame(), e.step(), e.frame()] : [e.frame(), e.frame(), e.step(), e.frame()], all = [put, ...calls];
      assert.deepEqual(all.flatMap((passes) => staleIn(passes, since)), [], `${at}: old ink`);
      // (the film's two inks as the last frame had them, all of them and nothing of the fluid's own)
      const made = [...put, ...calls[0]].filter((x) => /^film (show|ballShow)/.test(x.name))[0];
      assert.deepEqual([made?.told.uGain, made?.reads.uBlown.by, made?.reads.uBlown.at, made?.reads.uCaught.at], [1, 'film layer', shown, shown], `${at}: it is what was shown last`);
      const step = calls[first === 'step' ? 0 : 2], has = tally(step);
      assert.ok(has['own laid'] > 0 && has['own carried'] > 0, `${at}: from its first step on it is laid and carried, ${JSON.stringify(has)}`);
      if (isWindowed && has['window carried']) {
        windows++;
        // (what the window showed itself, as fine as it was; or where that lies elsewhere by now, or was a finer picture than its ink has, what the piece has there)
        const ground = groundOf(step.find((x) => x.name === 'window carried').reads.uDye);
        assert.ok(/^(film window|window filled)$/.test(ground.by) && ground.at >= shown, `${at}: the window's ink is made of ${ground.by}, ${ground.at - shown} calls after the last frame`);
        if (first === 'step' && view[0] !== '432') assert.equal(ground.by, 'film window', `${at}: and of what it showed itself`);
      }
      ways++;
    } finally { e.end(); }
  }
  assert.ok(ways > 90 && windows > 45, `${ways} ways, ${windows} with a window`);
});

test('it goes on where somebody has a use for it: under a window that cannot show the film, on a piece that feeds the picture of a cusp, and in the first steps after a clean ground; and rests again as all of a film is there once more', () => {
  const near = ['*442', 'c2.1.0.0_t2.r0.0.0', 'inverted', 1.75], two = (e) => tally([...e.step(), ...e.frame(), ...e.step(), ...e.frame()].filter(isOwn));
  // (the card refuses the window the program of the film's two inks: what is seen there is the window's own ink, which is fed from the piece's)
  const none = open(near, LAPTOP, { refuses: ZOOM_TURN_SHOW_FS }).solve();
  try {
    assert.ok(none.isWindowed());
    const has = two(none);
    for (const name of ['own laid', 'own carried', 'window laid', 'window carried']) assert.equal(has[name], 2, `${name}: ${JSON.stringify(has)}`);
  } finally { none.end(); }
  const e = open(near).solve();
  try {
    assert.deepEqual(two(e), {});
    // (no piece with a reversal has such a cusp: fluid-domain-kernel.js gives none its own picture. One that had would show the fluid's own ink up there)
    e.d.cusps = [{}];
    const [before, first, second] = [e.card.at, tally(e.step().filter(isOwn)), two(e)];
    assert.ok(before > 0 && first['own laid'] === 1 && first['own carried'] === 1 && second['own carried'] === 2 && !second['window carried'], JSON.stringify([first, second]));
    e.d.cusps = undefined;
    assert.deepEqual(two(e), {});
    // (made empty, as a stopped print is before it is made anew: the ink is the fluid's own from its first step on, until a frame has shown the film)
    e.f.clear(); e.card.take();
    assert.equal(tally(e.step().filter(isOwn))['own carried'], 1);
    e.frame();
    assert.deepEqual(two(e), {});
    // (and as much of the film as nine tenths, and all of it again)
    e.most = e.gain = 0.9; assert.equal(two(e)['own carried'], 2);
    e.most = 1; while (e.gain < 1) { e.step(); e.frame(); }
    assert.deepEqual(two(e), {});
  } finally { e.end(); }
});

test('another surface that comes on a clean ground, with a zoom\'s window open, has the ink that the fluid carries by itself in both from its first picture on, as if nothing had rested; and so has the one that was there before', () => {
  for (const [from, to, back] of [[['*442', 'c2.1.0.0_t2.r0.0.0', 'inverted', 1.75], '2222', '*442'], [['2222', 'c2.0.0.1_t2.0.0.r0', 'plane', 9], '2222', '2222'], [['*642', 'c2.0.0.1_t2.0.0.r1', 'disc', 3], '22222', '*642'], [['432', 't2.r0.0', 'globe', 3], '532', '432']]) {
    const e = open(from).solve();
    try {
      assert.deepEqual(tally([...e.step(), ...e.frame()].filter(isOwn)), {}, from.join(' '));
      for (const sig of [to, back]) {
        const since = e.card.at, all = [];
        e.films = false; all.push(...e.put('', null, false, sig));
        for (let k = 0; k < 40; k++) all.push(...e.step(), ...e.frame());
        const has = tally(all.filter(isOwn));
        // (nothing of the film that was shown before it comes into its ink)
        assert.deepEqual([namesOf(all.filter((x) => /^film/.test(x.name))), staleIn(all, since)], [[], []], `${from.join(' ')}, and then ${sig}`);
        assert.ok(e.isWindowed() && has['own laid'] >= 40 && has['own carried'] >= 40 && has['window filled'] > 0 && has['window laid'] >= 20 && has['window carried'] >= 20, `${from.join(' ')}, and then ${sig}: ${JSON.stringify(has)}`);
      }
    } finally { e.end(); }
  }
});

test('a hand that draws while the fluid\'s own ink rests finds its strokes in that ink as the film goes, and in the window\'s: they were shown', () => {
  for (const view of [['*442', 'c2.1.0.0_t2.r0.0.0', 'inverted', 1.75], ['*642', 'c2.0.0.1_t2.0.0.r1', 'disc', 3], ['432', 't2.r0.0', 'globe', 1]]) {
    const e = open(view).solve();
    try {
      for (let k = 0; k < 5; k++) { e.dab(0.02 * k); e.step(); e.frame(); }
      e.films = false;
      const step = e.step(), made = step.find((x) => /^film (show|ballShow)/.test(x.name));
      // (the layer of the ink that was blown is the last frame's, which had what the hand drew: test/fluid-strokes.test.js)
      assert.ok(made?.told.uGain === 1 && made.reads.uBlown.by === 'film layer' && made.reads.uBlown.at === e.card.at - 1, nameOf(view, LAPTOP));
      assert.equal(e.f.turnStats().ready, false);
    } finally { e.end(); }
  }
});

test('the meter of the law of "Time + Color" reads an ink that is shown: under a whole film the one of its two that lies where the fluid\'s own does', () => {
  const e = open(['*442', 't4.r1.r0.r0', 'plane', 1]).solve();
  try {
    const passes = [...e.step(), ...e.frame()], blown = passes.filter((x) => x.name === 'film layer' && !x.told.uTurned).at(-1).into;
    assert.equal(e.f.getTcDye().tex, blown);
    e.films = false; e.step(); e.frame();
    assert.notEqual(e.f.getTcDye().tex, blown);
  } finally { e.end(); }
});

test('where the card has no room for the finer pictures of a film that it is to have again, what the last frame had is not lost with it: the piece\'s ink is that, and the window, which has moved, is filled from it in that same frame; and so is one that has no room for the film\'s two in a frame of its own', () => {
  // (a card that was late and has cooled down goes from the level 1 back to the full one, whose pictures are of that size. `fits`: what the window itself asks for it gets. The first two views have none)
  for (const [view, ...size] of [[['*442', 't4.r1.r0.r0', 'plane', 1], 1600, 1600], [['*642', 'c2.0.0.1_t2.0.0.r1', 'disc', 1], 640, 640], [['2222', 'c2.0.0.1_t2.0.0.r0', 'plane', 9], 1024, 2048], [['*442', 'c2.1.0.0_t2.r0.0.0', 'inverted', 1.75], 1024, 1024], [['*642', 'c2.0.0.1_t2.0.0.r1', 'disc', 3], 1600, 1600]]) {
    const e = open(view), at = nameOf(view, LAPTOP);
    try {
      e.tier = 1; e.solve(); e.step(); e.frame();
      const shown = e.card.at, fits = e.gl.texImage2D;
      e.gl.texImage2D = (...a) => { if (a[3] === size[0] && a[4] === size[1]) throw new Error('no room'); return fits(...a); };
      e.tier = 0; if (view[3] > 1) e.zoom *= 1.5; e.shift = [0.05, 0.02];
      const frame = e.frame(), made = frame.find((x) => x.name === 'film show'), into = frame.filter((x) => x.name === 'window filled');
      e.gl.texImage2D = fits;
      assert.ok(e.f.turnStats().stuck, `${at}: ${e.f.turnStats().shownSides?.join()}`);
      assert.deepEqual([made?.told.uGain, made?.reads.uBlown.by, made?.reads.uBlown.at], [1, 'film layer', shown], `${at}: what was shown is the piece's ink`);
      // (the ink that rests goes over to the finer grid as it is, and is made new there)
      assert.deepEqual(staleIn(frame.filter((x) => x.name !== 'REMAP_FS'), shown - 1), [], at);
      const isWindowed = e.isWindowed();
      assert.deepEqual([isWindowed, into.length > 0], [view[3] > 1, view[3] > 1], at);
      if (isWindowed) assert.ok(into.length >= 2 && into.every((x) => x.told.uForceInit === 1) && into.some((x) => x.reads.uParent.by === 'film show'), `${at}: the window is filled from it, ${JSON.stringify(tally(frame))}`);
      const after = tally([...e.step(), ...e.frame()]);
      assert.ok(after['own carried'] > 0 && (!isWindowed || after['window carried'] > 0), `${at}: and both go on, ${JSON.stringify(after)}`);
    } finally { e.end(); }
  }
  // (the disc's window has the film's two inks brought over to its own frame, on two pictures more: 1536 a side here. It has its own ink on show for want of them, and the piece the film)
  const e = open(['*642', 'c2.0.0.1_t2.0.0.r1', 'disc', 3]);
  try {
    plays(e, 30); assert.ok(e.isWindowed());
    const fits = e.gl.texImage2D, since = e.card.at;
    e.gl.texImage2D = (...a) => { if (a[3] === 1536 && a[4] === 1536) throw new Error('no room'); return fits(...a); };
    e.solve(8); const all = plays(e, 4); e.gl.texImage2D = fits;
    assert.ok(e.isWindowed() && all.some((x) => x.name === 'film show') && !all.some((x) => x.name === 'film window'), JSON.stringify(tally(all)));
    assert.ok(since < e.card.at - 20 && !staleIn(all, e.card.at - 9).length, staleIn(all, e.card.at - 9).join('; '));
  } finally { e.end(); }
});

test('a window that was shut while its ink rested has nothing old in it as it opens again after the film has gone, in the octave that it had or in another', () => {
  for (const [view, back] of [[['2222', 'c2.0.0.1_t2.0.0.r0', 'plane', 9], 1], [['2222', 'c2.0.0.1_t2.0.0.r0', 'plane', 9], 2.2], [['*642', 'c2.0.0.1_t2.0.0.r1', 'disc', 3], 1], [['432', 't2.r0.0', 'globe', 3], 2.2]]) {
    const e = open(view).solve(8), at = `${nameOf(view, LAPTOP)}, and back at ${back} times that`;
    try {
      if (view[0] !== '432') { e.most = e.gain = 0.9; plays(e, 3); e.most = 1; plays(e, 8); }
      assert.ok(e.isWindowed(), at);
      e.zoom = 0.5; plays(e, 130);
      assert.ok(!e.isWindowed(), `${at}: it is shut`);
      const since = e.card.at; e.films = false; const all = plays(e, 2); e.zoom = back * view[3]; all.push(...plays(e, 20));
      assert.ok(e.isWindowed() && tally(all)['window carried'] > 0, `${at}: it is open again`);
      assert.deepEqual([...new Set(staleIn(all, since))], [], at);
    } finally { e.end(); }
  }
});

test('where the clock skips so far that a film has no picture of its ink to go on from, and goes on all the same, it goes on from what was shown last, and not from the ink that rests', () => {
  for (const view of [['*442', 'c2.1.0.0_t2.r0.0.0', 'inverted', 1.75], ['*642', 'c2.0.0.1_t2.0.0.r1', 'disc', 3], ['432', 't2.r0.0', 'globe', 3]]) {
    const e = open(view).solve(12), at = nameOf(view, LAPTOP);
    try {
      const since = e.card.at - 1, all = [...e.step(0.4), ...e.frame(), ...plays(e, 23)], begins = all.filter((x) => /^film grow/.test(x.name) && Object.values(x.reads).some(({ by }) => by === 'film layer'));
      assert.deepEqual([e.f.turnStats().ready, tally(all.filter(isOwn)), staleIn(all, since)], [true, {}, []], at);
      assert.ok(begins.length > 0, `${at}: ${JSON.stringify(tally(all.filter((x) => /^film (grow|keep)/.test(x.name))))}`);
    } finally { e.end(); }
  }
});

test('a drawing context that the browser takes away takes the ink with it, and all that had rested: whatever is asked for before it comes back finds nothing there to make new', () => {
  // (a ball has no cube any more by then. Until this was so, another surface that was typed meanwhile threw, and never came; and so did the print itself, put on again after it had made way for one under which the context went. Found by the second reader, Thu 31 Dec 2026)
  for (const view of [['432', 't2.r0.0', 'globe', 3], ['*442', 'c2.1.0.0_t2.r0.0.0', 'inverted', 1.75], ['*642', 'c2.0.0.1_t2.0.0.r1', 'disc', 3]]) for (const [then, go] of [['its print makes way for another', (e) => { e.on = e.films = false; e.gain = 0; e.tell(); }], ['another surface', (e) => { e.films = false; e.put('', null, false, '2222'); e.tell(); }], ['another assignment', (e) => { e.films = false; e.put(''); e.tell(); }]]) {
    const e = open(view).solve(), at = `${nameOf(view, LAPTOP)}: ${then}`;
    try {
      assert.deepEqual(tally([...e.step(), ...e.frame()].filter(isOwn)), {}, `${at}: it has rested`);
      e.lose();
      assert.doesNotThrow(() => go(e), at);
      assert.deepEqual(e.card.take(), [], `${at}: and nothing is drawn on a context that is gone`);
    } finally { e.end(); }
  }
});

test('a window is there at once in the very picture in which all of a film comes at once, for that whole picture is another; one that is asked for under a film that is there comes in by and by, and so does what a film that comes in so has', () => {
  // (the film of a flow that is known comes at once, after its walks: fluid-turn-solve.js, walk. Until Thu 31 Dec 2026 its window came in for half a second behind it, from a softer picture to a sharp one)
  for (const [view, weight] of [[['2222', 'c2.0.0.1_t2.0.0.r0', 'plane', 9], 'uChildRect'], [['*642', 'c2.0.0.1_t2.0.0.r1', 'disc', 3], 'uHypChildParams'], [['432', 't2.r0.0', 'globe', 3], 'uBlendWeight']]) {
    const e = open([...view.slice(0, 3), 0.5]).solve(8), near = view[3], shows = (passes) => Math.max(...passes.flatMap(({ told }) => (told[weight] === undefined ? [] : [[told[weight]].flat().at(-1)])));
    /** The film is there, and shown as much as `gain`; so near is the view. */
    const picture = (gain, zoom) => { e.most = e.gain = gain; e.zoom = zoom; e.step(); return e.frame(); };
    try {
      assert.ok(!e.isWindowed(), view.join(' '));
      const said = {}, far = (gain) => { for (let k = 0; k < 90; k++) picture(gain, 0.5); };
      said['under a film that is there'] = shows(picture(1, near));
      far(1); far(0); picture(0.5, 0.5); said['as the rest of a film comes'] = shows(picture(1, near));
      far(1); far(0);
      const first = shows(picture(1, near)), next = shows(picture(1, near));
      far(1); said['and once more'] = shows(picture(1, near));
      assert.ok(Object.values(said).every((x) => x > 0 && x < 0.4) && first > 0.7 && Math.abs(next - first) < 0.01, `${view.join(' ')}: ${JSON.stringify(said)}, and with a film that comes at once ${first}, and then ${next}`);
    } finally { e.end(); }
  }
});

test('each of the three windows, made for a film alone, shows it with what it has and lays nothing; as the film goes it is shut, for it has nothing to lay its own ink with, and once that is made it opens as any other does', () => {
  const at = { dt: 0.1, simTime: 1 }, middle = [1, 0, 0, 0, 1, 0, 0, 0, 1], packet = { E: { kind: 'E', uv: [0.5, 0.5], v: [1, 0], radius: 0.04 }, H: { kind: 'H', copies: [{ q: [0, 0, 1], v: [1, 0, 0] }], radius: 0.04 }, S: { kind: 'S', splats: [{ p: [0, 0, 1], v: [1, 0, 0] }], radius: 0.04 } };
  for (const [make, sig, where] of [
    [createFluidZoomGL, '442', { camX: 0, camY: 0, wantSpan: 0.3, zoom: 9 }], [createFluidHypZoomGL, '*642', { M: middle, C: middle, Cinv: middle, wantHalfR: 0.2, zoom: 6, parentPpt: 9, unitPx: 900, wantRes: 1024 }], [createFluidSphereZoomGL, '432', { B: middle, wantHalfR: 0.3, zoom: 4, parentPpt: 4 }],
  ]) {
    const { gl, draws } = recordingGL(), card = passesOn(gl, draws), format = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR }, picture = () => createFbo(gl, 64, 64, format.internal, format.format, format.type), d = buildFluidDomain(makeModel(sig));
    // (a card that links in its line, and nothing of the window is made ahead of any need)
    const z = make(gl, { velFmt: format, dyeFmt: format, scalarFmt: format, multiscale: false, staggered: true, mayComeAhead: () => false }), piece = { parentVelTex: picture(), parentDyeTex: picture(), parentDyeRes: 64, simTime: 1 }, frame = () => z.syncWindow(d, { ...where, ...at, ...piece }), until = (done, step) => { let n = 0; while (!done() && n < 60) { step(); n++; } assert.ok(done(), `${sig}: after ${n} steps`); return n; };
    z.setTuning({ multiscale: false });
    let isMade = false; until(() => isMade, () => { isMade = !z.warmForFilm(); });
    assert.deepEqual([z.isReady(), z.isWhole(), z.takesFilm()], [false, false, true], `${sig}: it is no window for an ink of its own`);
    z.setUnseen(true); until(() => z.isActive() && z.blendWeight() > 0.99, frame); card.take();
    const layers = { blown: picture(), caught: picture(), sides: [64, 64], cells: [64, 64], gain: 1, much: [1, 1], page: { cols: new Float32Array(9), half: [0.6, 0.5] }, tellPartner() {} }; card.take();
    assert.deepEqual([z.applySplatBatch([packet[d.kind]]), z.step({ dt: 1 / 60, ...piece, velFade: 1, dyeFade: 1, curlStrength: 0, viscosity: 0, jetRadius: 0.04 })], [false, true], `${sig}: it counts its step, and lays nothing`);
    assert.equal(z.showFilm(layers, 1), true, `${sig}: and shows the film`);
    // (into the frame of the hyperbolic one its two inks are brought by the program that fills it)
    const passes = card.take(), brings = passes.filter((x) => [layers.blown.tex, layers.caught.tex].includes(x.reads.uParent?.tex));
    assert.deepEqual([namesOf(passes.filter((x) => !brings.includes(x))), brings.length], [['film window'], d.kind === 'H' ? 2 : 0], sig);
    // (the piece goes, which a ball never does, and then the film)
    z.filmIntoInk?.(piece); z.setUnseen(false); z.renewInk(piece);
    assert.deepEqual([z.isReady(), z.isActive(), z.isUnseen(), namesOf(card.take())], [false, false, false, []], `${sig}: it is shut`);
    until(z.isWhole, () => z.warmStep(1, true)); card.take();
    z.syncWindow(d, { ...where, ...piece, dt: 1 / 60, simTime: 1 });
    const opens = card.take().filter((x) => x.name === 'window filled');
    assert.ok(z.isActive() && z.blendWeight() < 0.5 && opens.length === 2 && opens.every((x) => x.told.uForceInit === 1), `${sig}: it opens anew, ${z.blendWeight()} of it, ${opens.length} fillings`);
    z.step({ dt: 1 / 60, ...piece, velFade: 1, dyeFade: 1, curlStrength: 0, viscosity: 0, jetRadius: 0.04 });
    assert.ok(card.take().some((x) => x.name === 'window carried'), `${sig}: and carries its own ink`);
  }
});
