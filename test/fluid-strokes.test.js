// What a hand draws on the Jets where time runs backwards ("Time + Color" with a time reversal; src/fluid-turn-gl.js, strokesOf). Both inks on show are a film's there, which has a picture of
// them four times a second. So a stroke lies on a picture of its own, over the ink that was blown, until the film's next picture has it. For some hours of Mon 28 Dec 2026 it was wiped as the film took it, and the readers of that
// port found (Hub #597): while the print ran it went out for one frame in fifteen; on a print that had stopped in the very step of a picture the last dab alone was left of it; and on a stopped ball there was nothing of it to see.
//
// The page's whole engine is led here, on the card that keeps what it is told (_fluid-card.js). Each dab of the hand has a colour of its own, so of every picture on the card it is known which dabs it holds:
// a pass that lays ink brings those whose colour it is told, and any other pass takes along what the pictures that it reads hold.
import test from 'node:test';
import assert from 'node:assert/strict';
import { recordingGL } from './_fluid-card.js';
import { uniformNamesOf, wholeText } from './_gl-mock.js';
import { createFluidGL, FLUID_SHADERS } from '../src/fluid-gl.js';
import { INK_COPIES, INK_E_FS, INK_H_FS } from '../src/fluid-gl-ink.js';
import { TURN_PROGRAMS } from '../src/fluid-turn-shaders.js';
import { ADVECT_DYE_FS, MACCORMACK_DYE_FS, SPLAT_DYE_FS } from '../src/fluid-sphere-shaders.js';
import { SPHERE_ZOOM_TURN_SHOW_FS } from '../src/fluid-sphere-zoom-shaders.js';
import { cutsOf, makeModel, refresh, setLen } from '../src/model.js';
import { goesOver } from '../src/fluid-loop-domain.js';
import { buildFluidDomain, picToDomMatrix, strokeSplats, tcSigOf } from '../src/fluid-domain.js';
import { buildJets, jetPackets, JET_ENGINE } from '../src/jets.js';
import { tcSet, tcClear, tcParse } from '../src/tc-store.js';
import { turnFor, turnEvery, turnSolveSteps, TURN_SOLVE } from '../src/tc-turn.js';
import { resetFlags } from '../src/flags.js';
import { inkPitchH } from '../src/fluid-ppt.js';

const LAPTOP = { W: 1717, H: 908, dpr: 2, name: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Max, Unspecified Version)' };
const PHONE = { W: 448, H: 875, dpr: 2.25, coarse: true, name: 'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)' };
/** A piece of each kind: his strip, a wallpaper, a piece of the hyperbolic plane, and a ball on the globe and in Peirce's map. */
const PIECES = [['*∞∞', 't2.r0.r0', 'plane'], ['442', 't2.r0.0', 'plane'], ['*642', 't2.r0.0.0', 'disc'], ['432', 't2.r0.0', 'globe'], ['432', 't2.r0.0', 'peirce']];
/** And that map as he had it: a zoom's window lies over the ball there. */
const ZOOMED = ['432', 't2.r0.0', 'peirce', 4.625];
const BALL = ['432', 't2.r0.0', 'globe'], nameOf = ([sig, text, chart, zoom = 1]) => `${sig} ${text}, ${chart}${zoom > 1 ? ` at ${zoom}` : ''}`;

const TAG = new Map(Object.entries(TURN_PROGRAMS).map(([name, [, fs]]) => [wholeText(fs), 'film ' + name]));
/** The samplers by which a pass reads an ink, and which of them say something in the film's own two: a stroke that the next picture alone has is seen whole at the moment of that picture and not before (fluid-turn-shaders.js, stroked). */
const INKS = /^u(IA|IA2|IB|Ink|Was|Src|Dye|DyeHat|Target|Own|Blown|Caught)$/;
// (a picture of the walk is made in two goes, by two programs that read the same)
const asks = (its, u, name, tag = its.replace(/Free$/, '')) => (tag === 'film layer' ? name === 'uIA' || (name === 'uIA2' && u.uW2 > 0) || (name === 'uIB' && (u.uDrawn === 2 || (u.uDrawn === 1 && u.uT1[1] > 0.999 * u.uT1[0]))) : tag === 'film grow' ? name === (u.uDt > 0 ? 'uWas' : 'uInk') || (name === 'uInk' && u.uDrawn === 1) : INKS.test(name));
const samplersOf = new Map(), samplers = (src) => { if (!samplersOf.has(src)) samplersOf.set(src, [...src.matchAll(/uniform\s+(?:(?:highp|mediump|lowp)\s+)?sampler\w+\s+([^;]+);/g)].flatMap((m) => m[1].split(',').map((x) => x.trim().replace(/\[.*/, '')))); return samplersOf.get(src); };
/** The colour of the k-th dab, which no jet has, and the dab that has a colour. */
const colourOf = (k) => [0.5, 0.25 + k / 1024, 0.125], dabOf = (r, g, b) => (r === 0.5 && b === 0.125 && g >= 0.25 && g < 1 ? Math.round(1024 * (g - 0.25)) : -1);

/** Which dabs every picture on the card holds; and the passes since the last take(), each { tag, src, told, reads (the pictures that it reads, by its samplers), into, lays (the dabs that it lays, if it lays ink), others (it lays other ink too) }. */
function dabsOn(gl, draws) {
  const cubes = new Set(), holds = new Map(), of = (tex) => holds.get(tex) || new Set(), wrap = (name, more) => { const was = gl[name]; gl[name] = (...a) => { const r = was?.(...a); more(...a); return r; }; };
  let onto = null, blends = false, block = null, prog = null, passes = [];
  // (a cube is drawn into face by face: it is made anew with the first)
  const first = () => !onto?.face || onto.face === gl.TEXTURE_CUBE_MAP_POSITIVE_X;
  // (every name of a list of uniforms, `uniform vec3 uT1, uT2;` too)
  wrap('shaderSource', (s) => { s.names = uniformNamesOf(s.src); });
  wrap('attachShader', (p, s) => { if (s.type === gl.FRAGMENT_SHADER) p.fs = s.src; }); wrap('useProgram', (p) => { prog = p; });
  wrap('bindFramebuffer', (_t, f) => { onto = f; }); wrap('framebufferTexture2D', (_t, _a, target, tex) => { if (onto) { onto.of = tex; onto.face = target === gl.TEXTURE_2D ? 0 : target; } if (target !== gl.TEXTURE_2D) cubes.add(tex); });
  wrap('enable', (k) => { if (k === gl.BLEND) blends = true; }); wrap('disable', (k) => { if (k === gl.BLEND) blends = false; });
  wrap('bufferSubData', (_t, _o, data) => { block = data; }); wrap('clear', () => { if (onto?.of && first()) holds.set(onto.of, new Set()); });
  function laid(src, u) {
    const colours = [];
    if (src === SPLAT_DYE_FS) for (let i = 0; i < u.uPktCount; i++) colours.push(u.uPktColor.slice(3 * i, 3 * i + 3));
    else if (src === INK_E_FS || src === INK_H_FS) for (const k of new Set(Array.from({ length: u.uInkCount }, (_, i) => block[4 * i + 3]))) colours.push(block.slice(4 * (INK_COPIES + k), 4 * (INK_COPIES + k) + 3));
    else return null;
    return colours.map(([r, g, b]) => dabOf(r, g, b));
  }
  wrap('drawArrays', () => {
    const { u, units } = draws.at(-1), src = prog.fs, tag = TAG.get(src) || '', reads = Object.fromEntries(samplers(src).map((name) => [name, units[u[name] || 0]])), into = onto?.of || null, lays = laid(src, u);
    const now = new Set([...(blends || !first() ? of(into) : []), ...Object.entries(reads).flatMap(([name, t]) => (t && asks(tag, u, name) ? [...of(t)] : [])), ...(lays || []).filter((k) => k >= 0)]);
    if (into) holds.set(into, now);
    passes.push({ tag, src, told: u, reads, into, lays: lays && lays.filter((k) => k >= 0), others: !!lays && lays.some((k) => k < 0) });
    draws.length = 0;
  });
  return { of: (tex) => [...of(tex)].sort((a, b) => a - b), isCube: (tex) => cubes.has(tex), take() { const all = passes; passes = []; return all; } };
}

/** The engine with the Jets of a piece, led as the page's loop leads it (fluid-step.js, fluid-turn-solve.js): the jets of the copies that run backwards lay nothing, and on a stopped print a step is taken for a hand alone. */
function open(piece, device = LAPTOP, { refuses = null } = {}) {
  resetFlags();
  let now = 1000; Object.defineProperty(performance, 'now', { value: () => now, configurable: true, writable: true });                 // (the time is the test's own: on a busy machine a pause between two frames is a rest)
  const { gl, draws } = recordingGL(), was = Object.fromEntries(['document', 'window', 'screen'].map((k) => [k, globalThis[k]]));
  if (refuses) { const status = gl.getProgramParameter; gl.getProgramParameter = (p, k) => (k === gl.LINK_STATUS && p.fs === refuses ? false : status(p, k)); }
  const textures = new Set(), make = gl.createTexture;                                          // (those that are on the card now)
  gl.createTexture = () => { const t = make(); textures.add(t); return t; }; gl.deleteTexture = (t) => { textures.delete(t); };
  const card = dabsOn(gl, draws), canvas = { width: 0, height: 0, style: {}, setAttribute() {}, getAttribute: () => null, addEventListener() {}, getContext: () => gl, parentElement: { insertBefore() {} } };
  globalThis.document = { createElement: () => canvas };
  globalThis.screen = { width: device.W, height: device.H };
  globalThis.window = { innerWidth: device.W, innerHeight: device.H, devicePixelRatio: device.dpr, matchMedia: (q) => ({ matches: /coarse/.test(q) && !!device.coarse }), addEventListener() {}, removeEventListener() {} };
  const param = gl.getParameter; gl.getParameter = (k) => (k === gl.RENDERER ? device.name : k === gl.MAX_TEXTURE_SIZE && device.most ? device.most : param(k));
  const f = createFluidGL(canvas, {});
  f.setVisible(true); f.setTuning({ ...JET_ENGINE, multiscale: false });
  const e = {
    f, gl, card, tier: 0, clock: 0, gain: 0, most: 1, films: false, dabs: 0, laid: 0, paints: false, textures,
    /** One dab of the hand, at the k-th place of a way over the piece. (`laid`: how many of them the steps have taken. On a phone at a lower level a ball sits out every second frame) */
    dab(k = e.dabs) {
      const { m, d, chart } = e, at = (x) => (d.kind === 'S' ? { p: [Math.sin(x), 0.3, Math.cos(x)] } : d.kind === 'E' ? { p: [x, 0.1, 1] } : { p: [x, 0.1, Math.hypot(1, x, 0.1)] }), x = 0.4 * Math.sin(0.13 * k);
      for (const p of strokeSplats(m, d, at(x), at(x + 0.02), colourOf(e.dabs), { chart, zoom: e.zoom, maxSteps: 1 })) f.queueSplat(p);
      e.dabs++; e.paints = true;
    },
    /** A step of the running print, `dt` seconds on the jets' clock. (`most`: so much of the film comes in, and no more) */
    step(dt = 1 / 60, opts = {}) {
      e.clock += dt;
      jetPackets(e.set, e.clock, dt, undefined, e.films).forEach((p, i) => { if (!(e.films && e.back[i])) f.queueSplat({ ...p, sparks: 0 }); });
      e.gain = f.turnStats().ready ? Math.min(e.most, e.gain + dt / TURN_SOLVE.ramp) : 0;
      return e.stand(dt, opts);
    },
    /** One that is taken for a hand while the print stands: the clock stays where it is, and no jet lays anything. */
    stand(dt = 1 / 60, opts = {}) {
      f.setHoldClock(e.clock); f.setTurn({ on: true, films: e.films, clock: e.clock, gain: e.gain, nozzle: e.set.radius, jets: e.set });
      f.step(dt, { tier: e.tier, painting: e.paints, ...opts }); e.paints = false;
      const step = card.take(); if (carriesIn(step).length) e.laid = e.dabs; return step;
    },
    frame(opts = {}) { now += 1000 / 60; f.render({ W: device.W, H: device.H, dpr: device.dpr, chart: e.chart, zoom: e.zoom, picToDom: picToDomMatrix(e.m, e.d), dark: true, jets: true, tier: e.tier, kind: e.d.kind, subtype: e.d.frieze ? 'frieze' : 'wallpaper', ...opts }); return card.take(); },
    /** Steps and frames until a whole film is shown in full, and then on to the step after which `past` steps have gone by since a picture of the film. */
    solve(past = 1) {
      e.films = true;
      for (let k = 0; k < turnSolveSteps(e.turn.period); k++) { e.step(); if (k % 30 === 29) e.frame(); }
      let since = -1;
      for (let k = 0; k < 90 || since !== past; k++) { const grew = e.step().some((x) => x.tag === 'film keep'); since = grew ? 0 : since < 0 ? -1 : since + 1; e.frame(); }
      return e;
    },
    end() { f.dispose?.(); delete performance.now; tcClear(); resetFlags(); for (const [k, v] of Object.entries(was)) if (v === undefined) delete globalThis[k]; else globalThis[k] = v; },
  };
  /** Another piece, as an address or a press on a chip puts one on. */
  e.put = ([sig, text, chart, zoom = 1]) => {
    const m = makeModel(sig); tcClear(); tcSet({ ...tcParse(text), sig: tcSigOf(m) });
    const d = buildFluidDomain(m), set = buildJets(m, d); Object.assign(e, { m, d, set, chart, zoom, turn: turnFor(d), back: set.jets.map((j) => !!d.tc.vals[j.tcv].r) });
    f.setDomain(d, { preserve: false, burst: false, chart });
  };
  e.put(piece); e.frame(); e.put(piece); card.take();
  return e;
}
/** The dabs in the ink that was blown as this frame shows it, or null where it shows the picture that there was. */
function shownIn(e, frame) {
  // (a layer is a picture of the film's page: a flat sampler that is handed the ball's cube reads whatever stands there, or black)
  for (const { tag, told, reads } of frame) if (tag === 'film layer' && told.uDrawn) assert.ok(!e.card.isCube(reads.uIB), 'the hand\'s cube is brought to the page before a layer has it');
  // (and none twice: what lies on the hand's own picture is not laid over a picture of the film that has it)
  for (const { tag, told, reads } of frame) if (tag === 'film layer' && told.uDrawn === 2) { const has = e.card.of(reads.uIA), twice = e.card.of(reads.uIB).filter((k) => has.includes(k)); assert.deepEqual(twice, [], `the dabs ${twice} are laid over a picture that has them`); }
  const show = frame.find((x) => /^film (show|ballShow)/.test(x.tag)); return show ? e.card.of(show.reads.uBlown) : null;
}
const upTo = (n) => Array.from({ length: n }, (_, k) => k), EVERY = Math.round(60 * turnEvery(6));
/** The passes of a step that lay the hand's dabs alone; and those that carry an ink, each { how, of (the picture that it carries), into }. */
const handsIn = (step) => step.filter((x) => x.lays?.length && !x.others), CARRY = new Map([[ADVECT_DYE_FS, 'the ball\'s ink'], [MACCORMACK_DYE_FS, 'and what was lost'], [FLUID_SHADERS.ADVECT_DYE_FS, 'the ink'], [FLUID_SHADERS.MACCORMACK_DYE_FS, 'and what was lost']]);
const carriesIn = (step) => step.filter((x) => CARRY.has(x.src)).map(({ src, told, reads, into }) => ({ how: `${CARRY.get(src)}, ${told.uDt} s, ${told.uDissip} left`, of: reads.uDye, into }));

test('while the print runs every frame shows all that a hand has drawn: also the frame of the very step in which the film has it, and those after, with a step or without', () => {
  for (const piece of [...PIECES, ZOOMED]) {
    const e = open(piece).solve(), name = nameOf(piece);
    try {
      let grew = 0;
      // (two rounds of the film's rhythm with the hand on the print, and two more after it)
      for (let k = 0; k < 4 * EVERY; k++) {
        if (k < 2 * EVERY) e.dab();
        const step = e.step(), shown = shownIn(e, e.frame());
        grew += step.some((x) => x.tag === 'film keep');
        assert.deepEqual(shown, upTo(e.laid), `${name}: the frame ${k} after the hand came down, ${step.some((x) => x.tag === 'film keep') ? 'whose step made' : 'whose step did not make'} a picture of the film`);
      }
      assert.ok(grew >= 3 && e.laid === e.dabs, `${name}: ${grew} pictures of the film, and ${e.laid} dabs of ${e.dabs}`);
    } finally { e.end(); }
  }
});

test('a hand that draws on a stopped print is seen in every frame, and so is a tap, wherever in the film\'s rhythm it stopped, and all of it is there when the print goes on', () => {
  for (const [piece, device, tier] of [...[...PIECES, ZOOMED].map((x) => [x, LAPTOP, 0]), [BALL, PHONE, 1]]) {
    const e = open(piece, device), name = `${nameOf(piece)}${tier ? ', a phone at level 1' : ''}`; e.tier = tier; e.solve(0);
    try {
      for (let stop = 0; stop < EVERY + 1; stop++) {
        // (some of it is drawn while the print runs still, and some of that is in the film)
        // (a tap is no hand that moves, for which a ball is stepped in every frame: on a phone at a lower level every second step of it is put off to the next. On a print that stands there may be none)
        for (let k = 0; k < 2; k++) {
          e.dab(); if (k) e.paints = false; const step = e.stand();
          assert.deepEqual(shownIn(e, e.frame()), upTo(e.dabs), `${name}: stopped at the step ${stop}, the dab ${k}`);
          // (every plume stands, and so does the line. It alone flowed for some hours of that day, and had curled into an S by the time it was drawn)
          // (nor is the fluid's own carried, which nobody sees: until Thu 31 Dec 2026 it was)
          assert.equal(carriesIn(step).length, 0, `${name}: the line lies where it was drawn, and no ink is carried`);
        }
        assert.ok(!e.frame().some((x) => x.tag === 'film layer'), `${name}: and a frame with no step before it makes no layer`);
        e.dab(); e.step();
        assert.deepEqual(shownIn(e, e.frame()), upTo(e.dabs), `${name}: it goes on from the step ${stop}`);
      }
      // (and once a picture of the film has it nothing is laid over that any more. Where the ball takes its steps by twos those are seventeen frames apart, for fifteen)
      for (let k = 0; k < 2 * EVERY; k++) { e.step(); const blown = e.frame().find((x) => x.tag === 'film layer' && !x.told.uTurned); if (k > 20) assert.equal(blown.told.uDrawn, 0, `${name}: the film has all of it, ${k} frames on`); }
    } finally { e.end(); }
  }
});

test('a stroke is laid on the hand\'s own picture as on the fluid\'s ink, and no jet\'s ink with it; and it is carried there in every step by the passes that carry the ink, for as long; and once all of the film is there on the hand\'s alone', () => {
  const ink = new Map();
  for (const piece of PIECES) for (const most of [0.5, 1]) {
    const e = open(piece).solve(), name = `${nameOf(piece)}, ${most} of the film`, both = most < 1;
    e.most = most;
    try {
      const own = new Set(); let waits = false, carried = 0;
      for (let k = 0; k < 12; k++) {
        if (k < 6) e.dab();
        const were = e.laid, step = e.step(), hands = handsIn(step), all = step.filter((x) => x.lays?.length && x.others), now = new Set(upTo(e.laid).slice(were));
        e.frame();
        if (!carriesIn(step).length) continue;
        if (k < 6) {
          assert.deepEqual([new Set(hands.flatMap((x) => x.lays)), new Set(all.flatMap((x) => x.lays))], [now, both ? now : new Set()], `${name}: the dab ${k} alone, and beside the jets' ink`);
          for (const { into } of hands) own.add(into);
          waits = true;
        } else assert.equal(hands.length, 0);
        // (each pass that carries the ink has its like over the hand's own picture: for as long, and the same part of the ink is left)
        const passes = carriesIn(step), mine = passes.filter((x) => own.has(x.of)), fluid = passes.filter((x) => !own.has(x.of));
        assert.equal(mine.length > 0, waits, `${name}: carried in the step ${k}, until the film has it`);
        if (step.some((x) => x.tag === 'film keep')) waits = false;
        if (!mine.length) continue;
        own.add(mine.at(-1).into); carried++;
        // (a step in two parts lays its ink in the second. Once the film is whole the hand's is carried as it was while that came in)
        const ways = mine.map((x) => x.how); if (both) ink.set(`${piece} ${k}`, ways); else assert.equal(fluid.length, 0, `${name}: nobody sees the fluid's own`);
        assert.deepEqual(ways, both ? fluid.map((x) => x.how).slice(k ? 0 : -mine.length) : ink.get(`${piece} ${k}`), `${name}: as the ink is`);
      }
      assert.ok(carried > 3, `${name}: ${carried} steps`);
    } finally { e.end(); }
  }
});

test('with steps of any length up to a twelfth of a second every picture of the film but its first is made of the one before', () => {
  // (the walk goes back for two of the times between two pictures. Where they were further apart than 1.6 of these the film began again, from the fluid's soft ink: with steps of 4/60 to 5/60 s at each picture)
  for (const piece of [['442', 't2.r0.0', 'plane'], ['*642', 't2.r0.0.0', 'disc'], BALL, ZOOMED]) {
    const e = open(piece).solve(), name = nameOf(piece), { zoom } = e;
    try {
      for (const dt of [1 / 60, 1 / 30, 1 / 20, 1 / 15, 1 / 14, 1 / 13, 0.0813, 1 / 12]) {
        let grown = 0, steps = 0, late = 0;
        for (let k = 0; k < 6 / dt; k++) {
          const step = e.step(dt); e.frame();
          steps += step.some((x) => x.tag === 'film wind' || x.tag.startsWith('film ballWind'));
          for (const { told, reads } of step.filter((x) => x.tag === 'film grow')) { grown++; late = Math.max(late, told.uDt); assert.ok(told.uDt > 0 && e.card.of(reads.uInk) !== null, `${name}, steps of ${dt.toFixed(4)} s: the picture ${grown} is the fluid's own ink`); }
        }
        assert.ok(grown >= 11 && late < 2 * turnEvery(6) + 1e-6, `${name}, steps of ${dt.toFixed(4)} s: ${grown} pictures in six seconds, ${late.toFixed(3)} s apart at the most`);
        if (zoom > 1) assert.equal(steps, Math.ceil(6 / dt - 1e-9), `${name}, steps of ${dt.toFixed(4)} s: under its window the ball takes every one`);
      }
      assert.equal(e.f.turnStats().misses, 0);
    } finally { e.end(); }
  }
});

test('what a hand has drawn goes over to another grid of the ink with all else, and its picture is made once for all the strokes of some seconds', () => {
  for (const piece of PIECES) {
    // (a strong card, but none of the largest: there the film of a ball has one size at every level of these, and all that comes and goes is the hand's)
    const e = open(piece, { ...LAPTOP, name: 'Apple M4' }).solve(), name = nameOf(piece);
    try {
      const sides = new Set();
      for (let k = 0; k < 3; k++) {
        // (the governor's levels; and a ball is turned from one map to another. On a print that stands, where nothing but the film's next picture would have it again)
        for (const tier of [0, 3, 0]) {
          e.tier = tier; e.dab(); e.stand();
          const step = e.frame(); sides.add(e.d.kind === 'S' ? e.f.stats().sphereDyeFaceRes : e.f.stats().dyeRes);
          assert.deepEqual(shownIn(e, step), upTo(e.dabs), `${name}: level ${tier}`);
        }
        if (e.d.kind === 'S') for (const chart of piece[2] === 'globe' ? ['peirce', 'globe'] : ['globe', 'peirce']) { e.chart = chart; assert.deepEqual(shownIn(e, e.frame()), upTo(e.dabs), `${name}: turned to ${chart}`); e.dab(); e.stand(); assert.deepEqual(shownIn(e, e.frame()), upTo(e.dabs), `${name}: and drawn on in ${chart}`); }
        for (let i = 0; i < 20; i++) { e.step(); assert.deepEqual(shownIn(e, e.frame()), upTo(e.dabs), `${name}: it goes on`); }
      }
      assert.ok(sides.size > 1, `${name}: the ink had ${[...sides]} cells a side`);
      // (strokes a second apart: the first of them alone makes pictures)
      e.tier = 0; for (let i = 0; i < 40; i++) { e.step(); e.frame(); }
      const made = []; const make = e.gl.createTexture; e.gl.createTexture = () => { made.push(e.clock); return make(); };
      for (let s = 0; s < 3; s++) for (let i = 0; i < 60; i++) { if (i < 20) e.dab(); e.step(); e.frame(); }
      assert.equal(made.length, 0, `${name}: ${made.length} textures were made for three strokes after the first`);
      const during = e.textures.size, held = e.f.turnStats().bytes;
      for (let i = 0; i < 60 * 9; i++) { e.step(); e.frame(); }
      const n = e.d.kind === 'S' ? 6 * e.f.stats().sphereDyeFaceRes ** 2 : e.f.stats().dyeRes ** 2;
      assert.deepEqual([during - e.textures.size, held - e.f.turnStats().bytes], [2, 16 * n], `${name}: some seconds after the last the room of its two pictures is given back`);
    } finally { e.end(); }
  }
});

test('the strokes of a film that is gone are gone with it: the same one begun again and one whose clock goes back have none of them twice, and another piece nothing of the picture they lay on', () => {
  for (const [how, change] of [['begun again', (e) => { e.films = false; e.step(); e.films = true; }], ['a clock that goes back', (e) => { e.clock -= 1; }]]) {
    const e = open(['442', 't2.r0.0', 'plane']).solve();
    try {
      const hand = []; for (let k = 0; k < 4; k++) { e.dab(); hand.push(...handsIn(e.step()).map((x) => x.into)); e.frame(); }
      assert.ok(new Set(hand).size === 2, 'the two halves of the hand\'s picture'); change(e);
      // (the new film has the fluid's own ink, and all that was drawn is in that. It is on show once it is a period long)
      let grown = 0, layers = 0;
      for (let k = 0; k < 8 * 60; k++) {
        for (const { told, reads } of e.step().filter((x) => x.tag === 'film grow')) { grown++; assert.equal(told.uDrawn, 0, `${how}: nothing is laid over its picture ${grown}`); if (!(told.uDt > 0)) assert.ok(!hand.includes(reads.uInk), `${how}: it begins with all the ink there is, and not with the strokes alone`); }
        for (const { told } of e.frame().filter((x) => x.tag === 'film layer')) { layers++; assert.equal(told.uDrawn, 0, `${how}: nor over what is shown of it`); }
      }
      assert.ok(grown > 20 && layers > 60, `${how}: ${grown} pictures, ${layers} layers`);
    } finally { e.end(); }
  }
  // (from a wallpaper to a ball and to a strip, the first thing on which is a stroke: neither has a film yet, and the wallpaper's picture is no cube, nor does it end at a strip's sides)
  for (const next of [BALL, ['*∞∞', 't2.r0.r0', 'plane']]) {
    const e = open(['442', 't2.r0.0', 'plane']).solve();
    try {
      e.dab(); const own = handsIn(e.step()).map((x) => x.into); e.frame();
      assert.ok(own.length > 0 && own.every((t) => e.textures.has(t)));
      e.put(next); e.dab();
      const step = e.step();
      assert.equal(handsIn(step).length, 0, `${nameOf(next)}: a stroke is laid on the ink alone while there is no film`);
      assert.ok(own.every((t) => !e.textures.has(t)), `${nameOf(next)}: and the picture of the last piece's is given back`);
    } finally { e.end(); }
  }
});

test('where the card has no film a zoom\'s window opens as it does without one; and with one it opens at one zoom and shuts at another', () => {
  const isOn = (e) => !!e.f.getFidelityMetrics().childActive, at = (e, zoom) => { e.zoom = zoom; for (let k = 0; k < 120; k++) { e.step(); e.frame(); } return isOn(e); };                 // (one that shuts fades out for a second and more)
  const none = open(['2222', 't2.r0.0.0', 'plane'], LAPTOP, { refuses: wholeText(TURN_PROGRAMS.grow[1]) });
  try {
    none.films = true;
    assert.ok(at(none, 1) !== undefined && none.f.turnStats().stuck, 'the card refuses a program of the film');
    assert.ok(at(none, 3), 'the fluid\'s own ink is on show, and has its window');
  } finally { none.end(); }
  const e = open(['2222', 't2.r0.0.0', 'plane']).solve();
  try {
    let zoom = 1; while (!at(e, zoom) && zoom < 24) zoom *= 1.04;
    assert.ok(zoom > 1.5 && zoom < 24, `with a film it opens at ${zoom.toFixed(2)}`);
    // (a hand that rests there: to and fro by some percent)
    for (let k = 0; k < 6; k++) assert.ok(at(e, zoom * (k % 2 ? 1 : 0.94)), 'it stays open');
    assert.ok(!at(e, zoom * 0.8), 'and shuts further out');
    assert.ok(!at(e, zoom * 0.94), 'where it stays shut');
  } finally { e.end(); }
});

test('the screen\'s wish and the size of the picture that is shown keep their two sides apart, on a strip three times as long as it is wide and on one laid the other way', () => {
  for (const [sig, text, view] of [['*∞∞', 't2.r0.r0', null], ['o', 't2.r0.r1', null]]) {
    const e = open([sig, text, 'plane']).solve();
    try {
      const { e1, e2 } = e.d, long = [Math.hypot(...e1), Math.hypot(...e2)], frame = e.frame(), shows = frame.filter((x) => x.src === FLUID_SHADERS.DISPLAY_E_FS), [w, h] = e.f.turnStats().shownSides;
      assert.ok(Math.abs(w / h - long[0] / long[1]) < 0.02 * (w / h), `${sig}: a picture of ${w} by ${h} for a piece of ${long.map((x) => x.toFixed(2))}`);
      assert.ok(shows.length > 0 && shows.every((x) => x.told.uDyeSides[0] === w && x.told.uDyeSides[1] === h), `${sig}: the display is told ${shows[0]?.told.uDyeSides} of a picture of ${w} by ${h}`);
      if (sig === '*∞∞') assert.ok(w !== h);
    } finally { e.end(); }
  }
});

test('a hyperbolic piece is shown on a picture with a texel to a pixel of its middle, by the chart and the zoom, within what the card may walk; and what draws it is told the side of that', () => {
  // (until Mon 28 Dec 2026 it had the fluid's own grid whatever the view: 512 texels for the 800 pixels that *642 takes in the middle of his laptop's disc, and 512 on a phone that shows it in 300)
  for (const [device, most] of [[LAPTOP, 1600], [PHONE, 320]]) {
    const e = open(['*642', 't2.r0.0.0', 'disc'], device).solve(), seen = [];
    try {
      for (const [chart, zoom] of [['disc', 0.6], ['disc', 1], ['disc', 1.8], ['uhp', 1], ['klein', 1]]) {
        Object.assign(e, { chart, zoom }); for (let k = 0; k < 8; k++) { e.step(); e.frame(); }
        e.step(); const frame = e.frame(), px = inkPitchH(chart, device.W * device.dpr, device.H * device.dpr, zoom, Math.max(...e.d.domHalf), 1), [w, h] = e.f.turnStats().shownSides, what = `${device.W} by ${device.H}, ${chart} at ${zoom}: ${w} by ${h} for ${px.toFixed(0)} pixels`;
        assert.ok(w === h && w >= Math.min(px, most) - 1 && (w < 1.6 * px || w === 256), what);
        const { into } = frame.find((x) => x.tag === 'film show'), draws = frame.filter((x) => x.told.uDyeRes !== undefined && Object.values(x.reads).includes(into));
        assert.ok(draws.length > 0 && draws.every((x) => x.told.uDyeRes === w), `${what}; the display is told ${draws[0]?.told.uDyeRes}`);
        seen.push(w);
      }
      assert.ok(seen[0] <= seen[1] && seen[1] <= seen[2], `${seen}`);
    } finally { e.end(); }
  }
});

test('under a slider a hyperbolic piece with a film is shown in the shape of now, as any other: the film\'s picture is read over to it, as fine as it is, that of its window too, and the film goes on on the piece that it was solved for', () => {
  // (until Wed 30 Dec 2026 the fluid went over to a new piece in every ninth picture there, and the film was given up with the first: the Jets of o2 leapt by 17 levels of 255 each time, and stood between)
  for (const [piece, device, hasWindow] of [[['o2', 't2.r0', 'disc'], { ...LAPTOP, name: 'Apple M4' }, false], [['o2', 't2.r0', 'disc', 4], LAPTOP, true], [['o2', 't2.r0', 'uhp'], PHONE, true]]) {
    const e = open(piece, device).solve(), { m, d } = e, [c] = cutsOf(m), name = nameOf(piece);
    try {
      for (let k = 1; k <= 12; k++) {
        const { made, ready } = e.f.turnStats(); setLen(m, c.id, c.len * (1 + 0.004 * k)); refresh(m);
        const domain = buildFluidDomain(m), slide = { domain, over: goesOver(m, d, domain, null, true) }, { slidPictures } = e.f.stats(); e.step(); const frame = e.frame({ slide }), what = `${name}, step ${k}`;
        assert.ok(ready && e.f.turnStats().ready && e.f.turnStats().made === made && e.f.stats().slidPictures === slidPictures + 1, `${what}: the film is there still, and the picture is of the piece of now`);
        const { into } = frame.find((x) => x.tag === 'film show'), over = frame.filter((x) => x.told.uAsk === 0 && x.reads.uSrc === into && x.told.uNewSquare);
        assert.ok(over.length === 1 && over[0].told.uRes === into.w && over[0].into.w === into.w && over[0].told.uNewSquare[2] === into.w, `${what}: ${over.length} readings of the film's picture of ${into.w}, into one of ${over[0]?.into.w}`);
        const draws = frame.filter((x) => x.told.uDyeRes !== undefined && Object.values(x.reads).includes(over[0].into)); assert.ok(draws.length > 0 && draws.every((x) => x.told.uDyeRes === into.w && !Object.values(x.reads).includes(into)), `${what}: the display has that one, and is told ${draws[0]?.told.uDyeRes}`);
        // (its window of finer ink has a picture of the film of its own)
        const own = frame.find((x) => x.tag === '' && x.told.uCaught !== undefined && x.told.uGrid !== undefined), laid = frame.find((x) => x.reads.uOwn && x.told.uWinSize); assert.equal(!!own, !!laid, what); assert.equal(!!laid, hasWindow, `${what}: a window`);
        if (laid) assert.ok(laid.reads.uOwn === own.into && laid.reads.uSrc === into && draws.some((x) => Object.values(x.reads).includes(laid.into)), `${what}: and that is read over to the piece of now as well`);
      }
      assert.equal(e.frame().some((x) => x.told.uNewSquare), false, `${name}: without a slider nothing is read over`);
    } finally { e.end(); }
  }
});

test('under its window a ball is shown at a texel to a pixel where the card has the time, and the window makes a finer picture of the film than its ink is; elsewhere both stay as the frame\'s budget has them, and with no reversal the window shows its own ink', () => {
  // (his view of 432, Sun 27 Dec 2026, at 4.6 times in Peirce's square: for some hours of the day after its layers had a texel to 3.3 pixels and the window one to 2.8, and every edge had steps)
  for (const [name, sides, window] of [[LAPTOP.name, [1280, 1022], 2560], ['Apple M4', [800, 638], 1280]]) {
    const e = open(ZOOMED, { ...LAPTOP, name }).solve();
    try {
      for (let k = 0; k < 60; k++) { e.step(); e.frame(); }
      const seen = () => { e.step(); const frame = e.frame(), made = frame.find((x) => x.src === SPHERE_ZOOM_TURN_SHOW_FS), laid = frame.find((x) => x.told.uChildDyeRes !== undefined); return { made: made && [made.into.w, ...made.told.uSize], laid: [laid.told.uChildDyeRes, laid.reads.uChildDye === made?.into] }; };
      assert.deepEqual([e.f.turnStats().shownSides, seen()], [sides, { made: [window, window, window], laid: [window, true] }], name);
      // (a zoom out: the window goes, its own picture of the film with it, and the ball asks for what its cube can show)
      const held = e.textures.size; e.zoom = 1; for (let k = 0; k < 150; k++) { e.step(); e.frame(); }
      assert.ok(!e.f.getFidelityMetrics().childActive && e.f.turnStats().shownSides[0] <= 1280, `${name}: ${e.f.turnStats().shownSides} without a window`);
      assert.equal(held - e.textures.size, window > 1280 ? 1 : 0, `${name}: the window's own picture is given back`);
      // (no film: the window's own ink)
      e.zoom = 4.625; e.films = false; for (let k = 0; k < 150; k++) { e.step(); e.frame(); }
      assert.deepEqual(seen(), { made: undefined, laid: [1280, false] }, `${name}: without a film`);
    } finally { e.end(); }
  }
});

test('with a reversal the window over a ball opens where it shows the film finer than the ball does: at once on his card, whose window has a finer picture of it than its ink is, and elsewhere where its own texels are the finer', () => {
  // (until Thu 31 Dec 2026 it opened from 1.48 times on, whatever it had to show: on an iPad 432 run backwards had 5 px of the screen to a texel there, and 3 without it)
  const M4 = { ...LAPTOP, name: 'Apple M4' }, IPAD = { W: 1376, H: 894, dpr: 2, coarse: true, name: 'Apple GPU', most: 16384 }, said = [];
  for (const [who, device, zoom, side] of [['his laptop', LAPTOP, 1.6, 2560], ['an M4', M4, 1.6, 0], ['an M4', M4, 3, 1280], ['an iPad', IPAD, 1.6, 0], ['an iPad', IPAD, 3.4, 768]]) {
    const e = open(['432', 't2.r0.0', 'globe', zoom], device).solve();
    try {
      let frame = null; for (let k = 0; k < 60; k++) { e.step(); frame = e.frame(); }
      const told = frame.find((x) => x.told.uChildDyeRes !== undefined)?.told, face = 768, texel = told && (4 * told.uHalfR) / told.uChildDyeRes; said.push(`${who} at ${zoom}: ${told ? `${told.uChildDyeRes} texels, ${(1e3 * texel).toFixed(2)} thousandths of a radian for ${(1.65e3 / face).toFixed(2)}` : 'none'}`);
      assert.equal(told?.uChildDyeRes || 0, side, said.join('; ')); assert.ok(e.f.turnStats().shown > 0); if (told) assert.ok(texel < 1.65 / face, said.join('; '));
      assert.equal(e.f.stats().sphereDyeFaceRes, side && device === IPAD ? 512 : 768, said.join('; '));
    } finally { e.end(); }
  }
});

test('the engine makes a film as fine as the view that the display tells it, and the display is told how fine what it shows is: near, on a disc, before any frame, after another piece, and stopped', () => {
  // (the hand-overs between the two: a reader of Mon 28 Dec 2026 planted six faults in them, and no test said so. One of them took his own view from 1066 by 1600 texels to 682 by 1024)
  const M4 = { ...LAPTOP, name: 'Apple M4' }, TABLET = { W: 1376, H: 894, dpr: 2, coarse: true, name: 'Apple GPU' }, sizes = (e) => { const { inkSides, shownSides } = e.f.turnStats(); return [inkSides, shownSides].map((x) => x.join(' by ')); };
  const STRIP = ['*∞∞', 't2.r0.r0', 'plane', 1.548], with_ = (piece, device, look) => { const e = open(piece, device); try { look(e); } finally { e.end(); } };
  const kept = (e) => { const at = new Set(); for (let k = 0; k < 400; k++) { e.step(); for (const { tag, reads } of e.frame()) if (tag === 'film layer') at.add(reads.uIA.w); } return [...at]; };
  with_(STRIP, LAPTOP, (e) => { assert.deepEqual(sizes(e.solve()), ['1360 by 2048', '1366 by 2048']); assert.deepEqual(kept(e), [1360], 'every picture of it'); });
  with_(STRIP, M4, (e) => { assert.deepEqual(sizes(e.solve()), ['1072 by 1616', '1066 by 1600'], 'near: the film is the only bound'); assert.deepEqual(kept(e), [1072]); });
  // (and while it is solved, when no frame shows anything of it yet)
  with_(['442', 't2.r0.0', 'plane', 1], M4, (e) => { e.films = true; for (let k = 0; k < 120; k++) { e.step(); if (k % 30 === 29) e.frame(); } assert.deepEqual([e.f.turnStats().shown, e.f.turnStats().inkSides], [0, [816, 816]], 'a film that is not shown yet is told the view'); });
  // (a still is made in one go: all its steps, and then the one frame)
  with_(STRIP, M4, (e) => { e.films = true; for (let k = 0; k < turnSolveSteps(6) + 60; k++) e.step(); e.frame(); assert.deepEqual(sizes(e), ['1088 by 1632', '1066 by 1600'], 'a still made before any frame has asked: as fine as the class allows'); });
  with_(['*642', 't2.r0.0.0', 'disc'], TABLET, (e) => {
    e.solve(); e.step(); const { into } = (e.last = e.frame()).find((x) => x.tag === 'film show'), told = e.last.filter((x) => x.told.uDyeRes !== undefined && Object.values(x.reads).includes(into)).map((x) => x.told.uDyeRes);
    const side = e.f.turnStats().shownSides[0]; assert.ok(e.f.stats().dyeRes !== side && told.length > 0 && told.every((n) => n === side), `the disc is told ${told} of a picture of ${sizes(e)[1]}, and the fluid's ink has ${e.f.stats().dyeRes}`);
  });
  // (a phone's film has a texel to 2.3 pixels here: no window. Without the ink's grid the bound was no number, and one opened)
  with_(['442', 't2.r0.0', 'plane', 1.3], PHONE, (e) => { e.solve(); for (let k = 0; k < 90; k++) { e.step(); e.frame(); } assert.ok(!e.f.getFidelityMetrics().childActive, 'no window over a film that is fine enough'); });
  // (a film that is gone asks for nothing any more: the clock begins again with a surface, and until it had passed the old one a film near before stayed as large under a small picture)
  with_(['442', 't2.r0.0', 'plane', 2], M4, (e) => {
    e.solve(); assert.deepEqual(sizes(e), ['1296 by 1296', '1280 by 1280']); for (let k = 0; k < 900; k++) e.step();
    Object.assign(e, { clock: 0, gain: 0 }); e.put(['2222', 't2.r0.0.0', 'plane']); e.step(); e.frame(); e.solve(); for (let k = 0; k < 60; k++) { e.step(); e.frame(); }
    const { inkSides, shownSides } = e.f.turnStats(); assert.ok(inkSides.every((n, i) => n <= 1.03 * shownSides[i]), `${sizes(e)}`);
  });
  // (stopped at 1 and shown at 2: his card has a film for that. Another has not, and the meter is told of the film that is there: by its edges, which the window over it draws shorter than its cells. By those it was 2.2 px to a texel until Thu 31 Dec 2026, and is 1.8, for 1.4)
  const near = (e) => { e.solve(); e.zoom = 2; for (let k = 0; k < 5; k++) e.frame(); return e.f.getFidelityMetrics().worstPpt; }, from = (e) => { e.zoom = 2; e.solve(); for (let k = 0; k < 5; k++) e.frame(); return e.f.getFidelityMetrics().worstPpt; };
  const FLAT = ['442', 't2.r0.0', 'plane'], ppt = {}; for (const [who, device] of [['his', LAPTOP], ['another', M4]]) for (const [how, look] of [['zoomed', near], ['near', from]]) with_(FLAT, device, (e) => { ppt[`${who}, ${how}`] = look(e); });
  assert.ok(Math.abs(ppt['his, zoomed'] - ppt['his, near']) < 1e-9 && ppt['another, zoomed'] > 1.2 * ppt['another, near'], JSON.stringify(ppt));
});
