// one-scale.test.js — the Multiscale box (his note of Tue 8 Dec 2026: "Currently it's multiscale ... get a checkbox
// next "viscosity setting" that's enabled by default ... when I uncheck the checkbox it uses a single scale, and when
// I zoom in, instead of adding more turbulence, I just get nice flowing lines"): what one scale runs on, how the page
// is wired for it, and what an address says of it. What the windows do with it is in the three fluid-*zoom-gl tests.
// His note of the same day, 22:39: "make "not multiscale" the default". The page opens at one scale.
// Thu 10 Dec 2026: "replace multiscale checkbox (shoudl be fixed to off by default) by new control": the box is gone
// from the page ("Time + Color" stands where it stood, test/tc-ui.test.js), no address says or sets the scales, and
// the fluid can still be told otherwise through the page's API, for a comparison.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ONE_SCALE, MULTISCALE_DEFAULT, computeViewportPptGrid } from '../src/fluid-quality.js';
import { buildSampleCrispGLSL, buildDyeAnchorBlock } from '../src/fluid-zoom-shaders.js';
import { createFluidGL } from '../src/fluid-gl.js';
import { createFluidZoomGL, ZOOM_SHADERS } from '../src/fluid-zoom-gl.js';
import { createFluidHypZoomGL, HYP_ZOOM_SHADERS, HYP_ZOOM_INK_SHADERS } from '../src/fluid-hyp-zoom-gl.js';
import { createFluidSphereZoomGL, SPHERE_ZOOM_SHADERS } from '../src/fluid-sphere-zoom-gl.js';
import { createFluidLoop } from '../src/fluid-loop.js';
import { JET_ENGINE } from '../src/jets.js';
import { buildFluidDomain, picToDomMatrix, starterSplats } from '../src/fluid-domain.js';
import { JET_LOOKS } from '../src/jets.js';
import { setFlags, resetFlags } from '../src/flags.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { makeModel, parseSignature, piecesOf, cutsOf } from '../src/model.js';
import { build } from '../src/figure-layout.js';
import { wholeText } from './_gl-mock.js';
import { pageSrc, uiSrc } from './support/page-src.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

/**
 * A WebGL2 that draws nothing and keeps what it is asked: each program's fragment shader (`fs`) and the uniforms it was
 * last given, and every draw in order with its program and its uniforms as they stood (`draws`). `page()` puts it behind
 * the canvas an engine makes; `restore()` takes it away.
 */
function recordingGl() {
  let id = 1;
  const draws = [], names = new Map();
  let cur = null;
  const store = (loc, v) => { if (loc && loc.p) loc.p.set[loc.name] = v; };
  const known = {
    VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, ACTIVE_UNIFORMS: 0x8b86, FRAMEBUFFER_COMPLETE: 0x8cd5,
    RGBA16F: 0x881a, RGBA: 0x1908, HALF_FLOAT: 0x140b, LINEAR: 0x2601,
    getExtension: () => ({}), getParameter: () => 16384, getError: () => 0, isContextLost: () => false,
    getShaderParameter: () => true, getShaderInfoLog: () => '', getProgramInfoLog: () => '', getUniformBlockIndex: () => 0,
    createShader: (type) => ({ id: id++, type, src: '' }),
    createProgram: () => ({ id: id++, fs: '', uniforms: [], set: {} }),
    shaderSource: (sh, src) => { sh.src = String(src); sh.uniforms = [...sh.src.matchAll(/uniform\s+\w+\s+(\w+)(?:\[[^\]]+\])?\s*;/g)].map((m) => m[1]); },
    attachShader: (p, sh) => { p.uniforms = [...new Set([...p.uniforms, ...(sh.uniforms || [])])]; if (sh.type === known.FRAGMENT_SHADER) p.fs = sh.src; },
    getProgramParameter: (p, what) => (what === known.ACTIVE_UNIFORMS ? p.uniforms.length : true),
    getActiveUniform: (p, i) => ({ name: p.uniforms[i], size: 1, type: 0 }), getUniformLocation: (p, name) => ({ p, name }),
    checkFramebufferStatus: () => known.FRAMEBUFFER_COMPLETE,
    useProgram: (p) => { cur = p; },
    drawArrays: () => { draws.push({ p: cur, u: cur ? { ...cur.set } : {} }); },
    uniform1f: store, uniform1i: store,
    uniform2f: (loc, ...v) => store(loc, v), uniform3f: (loc, ...v) => store(loc, v), uniform4f: (loc, ...v) => store(loc, v),
    uniformMatrix3fv: (loc, _t, v) => store(loc, Array.from(v)),
  };
  const gl = new Proxy(known, {
    get(t, k) {
      if (k in t || typeof k !== 'string') return t[k];
      if (/^[A-Z][A-Z0-9_]*$/.test(k)) { if (!names.has(k)) names.set(k, 0x4000 + names.size); return names.get(k); }
      return k.startsWith('create') ? () => ({ id: id++ }) : () => {};
    },
  });
  const canvas = { style: {}, width: 0, height: 0, setAttribute() {}, getAttribute() {}, addEventListener() {}, getContext: (kind) => (kind === 'webgl2' ? gl : null) };
  const before = globalThis.document;
  return {
    gl, draws,
    overlay: { width: 800, height: 600, parentElement: { insertBefore() {} }, setAttribute() {} },
    page() { globalThis.document = { createElement: () => canvas }; },
    restore() { if (before === undefined) delete globalThis.document; else globalThis.document = before; },
  };
}

// (the three windows of the eddies: how each is made, given its piece of surface and stepped, as their own tests do it)
const plane = () => ({ attach: (u) => u, w: 160, h: 160 }), planeDye = () => ({ attach: (u) => u, w: 1024, h: 1024 });
const WINDOWS = [
  { name: 'fluid-zoom-gl.js', make: createFluidZoomGL, table: ZOOM_SHADERS, sig: '4*2', par: plane, parDye: planeDye, velBox: ONE_SCALE.velBox / 160,
    sync: (w, d, vel, dye) => w.syncWindow(d, { camX: 0, camY: 0, wantSpan: 1.4, zoom: 4.0, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024 }),
    args: (vel, dye) => ({ dt: 1 / 60, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024, curlStrength: 6, viscosity: 0.5 }) },
  { name: 'fluid-hyp-zoom-gl.js', make: createFluidHypZoomGL, table: HYP_ZOOM_SHADERS, sig: '3333', par: plane, parDye: planeDye, velBox: ONE_SCALE.velBox / 160,
    sync: (w, d, vel, dye) => { w.syncWindow(d, { zoom: 4, parentPpt: 3, wantHalfR: 0.25, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024, dt: 0.1 }); return w.syncWindow(d, { zoom: 4, parentPpt: 3, wantHalfR: 0.25, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024, dt: 0.2 }); },
    args: (vel, dye) => ({ dt: 1 / 60, velFade: 0.992, curlStrength: 6, viscosity: 0.5, parentVelTex: vel, parentDyeTex: dye, parentDyeRes: 1024 }) },
  { name: 'fluid-sphere-zoom-gl.js', make: createFluidSphereZoomGL, table: SPHERE_ZOOM_SHADERS, sig: '*432', par: () => ({ tex: { id: 102 } }), parDye: () => ({ tex: { id: 101 } }), velBox: (2 * ONE_SCALE.velBox) / 208,
    sync: (w, d, vel, dye) => { w.syncWindow(d, { wantHalfR: 0.25, zoom: 3.5, parentPpt: 3.2, parentVelTex: vel, parentDyeTex: dye, dt: 0.1 }); return w.syncWindow(d, { wantHalfR: 0.25, zoom: 3.5, parentPpt: 3.2, parentVelTex: vel, parentDyeTex: dye, dt: 0.2 }); },
    args: (vel, dye) => ({ dt: 1 / 60, velFade: 0.992, curlStrength: 6, viscosity: 0.5, parentDyeTex: dye, parentVelTex: vel, parentSimRes: 208 }) },
];

test('one scale runs on a gentler pull to the parent\'s ink, the parent\'s ink read smooth, and its flow as a mean', () => {
  assert.ok(Object.isFrozen(ONE_SCALE));
  // (the eddies' windows pull at 0.85 a second on a flat and a hyperbolic surface, 2.6 on a sphere)
  assert.ok(ONE_SCALE.anchorRate > 0 && ONE_SCALE.anchorRate < 0.85, `a pull, and a gentler one: ${ONE_SCALE.anchorRate}`);
  // (some pull is needed: what the parent alone is given reaches a window only so)
  assert.ok(1 / ONE_SCALE.anchorRate <= 5, 'what the parent alone is given reaches the window within five seconds');
  assert.equal(ONE_SCALE.parentCrisp, 0, 'no sharpening of the parent\'s ink: its ripple is what a smooth flow draws into stripes');
  assert.ok(ONE_SCALE.velBox > 0 && ONE_SCALE.velBox <= 1.5, 'the flow as the mean over about one parent cell');
});

test('the three windows take all their one-scale numbers from fluid-quality.js', () => {
  resetFlags();
  for (const w of WINDOWS) {
    const f = w.name, rec = recordingGl(), gl = rec.gl, fmt = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR };
    const win = w.make(gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
    assert.equal(win.isMultiscale(), true, `${f}: a window is multiscale until told`);
    win.setTuning({ velFade: 0.992, curl: 6, viscosity: 0.5 });
    assert.equal(win.isMultiscale(), true, `${f}: a tuning that does not speak of it leaves it`);
    for (const not of [0, 1, 'false', null]) {
      win.setTuning({ multiscale: not });
      assert.equal(win.isMultiscale(), true, `${f}: setTuning takes the choice as a yes or a no only (${JSON.stringify(not)})`);
    }
    win.setTuning({ multiscale: false });
    assert.equal(win.isMultiscale(), false, `${f}: setTuning takes the choice`);
    for (const not of [0, 1, 'false', null]) {
      win.setTuning({ multiscale: not });
      assert.equal(win.isMultiscale(), false, `${f}: at one scale too, setTuning takes the choice as a yes or a no only (${JSON.stringify(not)})`);
    }
    win.setTuning({ multiscale: true });
    assert.equal(win.isMultiscale(), true, `${f}: either way`);
    const vel = w.par(), dye = w.parDye(), args = w.args(vel, dye);
    assert.equal(w.sync(win, buildFluidDomain(makeModel(parseSignature(w.sig))), vel, dye), true, `${f}: the window is on ${w.sig}`);
    assert.equal(win.step(args), true);
    const declares = (src) => /uniform\s+float\s+uAnchorRate\s*;/.test(src);
    const dyeOf = (draws) => draws.find((e) => e.p && declares(e.p.fs) && e.u.uAnchorRate !== undefined);
    const ownPull = dyeOf([...rec.draws].reverse());
    assert.ok(ownPull && ownPull.u.uAnchorRate > ONE_SCALE.anchorRate, `${f}: multiscale, its own pull (${ownPull && ownPull.u.uAnchorRate})`);
    win.setTuning({ multiscale: false });
    for (let i = 0; i < 40; i++) win.step(args);                            // (past the first half second, in which any window is held hard to the parent)
    rec.draws.length = 0;
    assert.equal(win.step(args), true);
    const pull = dyeOf(rec.draws), mean = rec.draws.find((e) => e.p && e.u.uIsVel === 1 && e.u.uVelBox !== undefined);
    assert.equal(pull && pull.u.uAnchorRate, ONE_SCALE.anchorRate, `${f}: the pull`);
    assert.ok(mean && Math.abs(mean.u.uVelBox - w.velBox) < 1e-12, `${f}: the mean (${mean && mean.u.uVelBox})`);
    // (the pull is a number handed to the shader, not written in it: every shader of the window that reads it declares
    // it, the one that pulls among them, and none has a pull of its own written into it)
    const shaders = Object.values(w.table).filter((x) => typeof x === 'string');
    assert.ok(shaders.includes(pull.p.fs), `${f}: the shader that pulls is one of the window's`);
    for (const src of shaders) {
      if (/\buAnchorRate\b/.test(src)) assert.ok(declares(src), `${f}: the pull is a number handed to the shader, not written in it`);
      assert.doesNotMatch(src, /max\(\s*(0\.85|2\.6)\s*\*\s*uDt\s*,\s*uDyeLock\s*\)/, `${f}: no pull written into a shader`);
    }
  }
  resetFlags();
});

// The dim floor under the Jets (seepCap: bare ground soaks up thin ink) was laid in the base picture alone, and reached a window by
// the pull, which at one scale is as weak as the fading: the ground of a window stood at half the base's. At zoom 2 the picture
// was 11 to 14 % darker at rest than in a drag, which takes the window off (Sun 13 Dec 2026).
test('the ground of a window has the dim floor the base picture has', () => {
  const look = JET_LOOKS.glow, dt = 1 / 60, rate = 1 - (1 - look.seep) ** (dt * 60), cap = look.seepCap;
  const settle = (soaks, pull) => { let a = 0; for (let i = 0; i < 600; i++) { a *= look.dyeFade; a += (cap - a) * pull * dt; if (soaks && cap - a > 0) a += Math.min(cap - a, rate * cap); } return a / cap; };
  assert.ok(settle(false, ONE_SCALE.anchorRate) < 0.6, `by the pull alone: ${settle(false, ONE_SCALE.anchorRate).toFixed(2)} of it`);
  assert.ok(settle(true, ONE_SCALE.anchorRate) > 0.98 && settle(true, 0) > 0.98, 'the window soaks by itself: all of it, with the pull or without');
  const glsl = buildDyeAnchorBlock({ guardAndSample: 'vec4 parentCol = texture(uParentDye, uv);', postMask: 'cur *= mask;' });
  assert.match(glsl, /float bare = uSeepCap - cur\.a;/);
  assert.match(glsl, /min\(bare, uSeepRate \* parentCol\.a\) \* vec4\(parentCol\.rgb \/ parentCol\.a, 1\.0\)/, 'the rule of the base\'s own seep, with the base\'s ink');
  assert.ok(glsl.indexOf('uSeepCap') < glsl.indexOf('cur *= mask;'), 'and a rim that has no ink soaks up none');
  for (const f of ['src/fluid-zoom-gl.js', 'src/fluid-hyp-zoom-gl.js', 'src/fluid-sphere-zoom-gl.js']) assert.match(read(f), /seepRate: st\.seepRate, seepCap: st\.seepCap/, `${f}: hands it on`);
  assert.match(read('src/fluid-gl-children.js'), /z\.setTuning\(\{[^}]*seep: ctx\.seepRate, seepCap: ctx\.seepCap,/, 'a window made later is told too');
});

test('the page has no Multiscale box: the Jets are at one scale, and the fluid can still be told otherwise through the API', () => {
  const html = read('src/page.template.html'), css = read('src/page.css'), js = pageSrc() + '\n' + uiSrc() + '\n' + ['src/page-api.js'].map(read).join('\n');
  assert.equal(MULTISCALE_DEFAULT, false, 'the page opens at one scale');
  assert.doesNotMatch(html, /print-multi|multi-check|Multiscale/, 'no box in the list of prints');
  assert.doesNotMatch(css, /\.print-multi/, 'and no styles for one');
  assert.doesNotMatch(js, /multiCheckEl|printMultiEl/, 'nor code that reads one');
  // the page: state and fluid, and the API's hook
  assert.ok(js.includes("typeof fluid.setMultiscale === 'function'"));
  assert.ok(js.includes("typeof fluid.getMultiscale === 'function'"));
  assert.ok(js.includes('let jetsMultiscale = MULTISCALE_DEFAULT;'));
  assert.ok(js.includes('multiscale: askOrSet(getMultiscale, setMultiscale),'), 'orbiflow.fluid.multiscale');
  assert.doesNotMatch(js, /look\.multi\b/, 'no address sets it');
  // the loop hands it on with every tuning it gives the fluid
  const rec = recordingGl();
  try {
    resetFlags(); rec.page();
    const sigs = { plain: '*632', rosette: '*5.', funnel: 'of' };
    let m = makeModel(sigs.plain), print = 'jets', dark = true;
    const loop = createFluidLoop({
      canvas: rec.overlay, getModel: () => m, getPrintKind: () => print, getChartKind: () => 'disc', getUhpAngle: () => 0,
      isDark: () => dark, isShown2: () => true, isDecomposing: () => false, request: () => {},
      getDisc: () => ({ rect: () => ({ width: 800, height: 600 }), stop: () => {}, paintView: () => ({ W: 800, H: 600, targetPx: 20, originScale: 200 }) }),
    });
    const told = [], fluid = loop.gl, setTuning = fluid.setTuning;
    fluid.setTuning = (t) => { told.push({ print, sig: m.sig || '', t: { ...t } }); return setTuning.call(fluid, t); };
    assert.equal(loop.getMultiscale(), MULTISCALE_DEFAULT, 'the loop opens as the page does');
    assert.equal(loop.state().multiscale, MULTISCALE_DEFAULT, 'and its state says so');
    loop.applyOnLoad();
    assert.ok(told.length >= 1 && told.every((x) => x.t.multiscale === MULTISCALE_DEFAULT), 'the fluid is told it from the first');
    for (const not of [undefined, 'yes', 1, null]) {
      loop.setMultiscale(!MULTISCALE_DEFAULT);
      assert.equal(loop.setMultiscale(not), MULTISCALE_DEFAULT, `told nothing, the loop is as the page opens (${JSON.stringify(not)})`);
      assert.equal(loop.getMultiscale(), MULTISCALE_DEFAULT);
    }
    // (every tuning the loop gives the fluid, whatever the print, the piece and the choice: a load, a change of piece, of
    // print, of viscosity, of look and of the choice itself, and a tool's)
    let fluidTuned = 0;
    for (const on of [true, false]) {
      for (const kind of ['jets', 'fluid']) {
        for (const [what, sig] of Object.entries(sigs)) {
          print = kind; m = makeModel(sig);
          told.length = 0;
          loop.setMultiscale(on);
          loop.applyOnPrintChange(print, true);
          loop.ensureDomain(true);
          loop.setViscosity(0.3); loop.setViscosity(undefined);
          loop.setJetsLook(loop.getJetsLook() === 'glow' ? 'fill' : 'glow');
          loop.jetsTune({ engine: { viscosity: 0.4 } }); loop.setViscosity(undefined);
          assert.ok(told.length >= 3, `${kind} on ${what}: the fluid was tuned (${told.length})`);
          for (const x of told) {
            assert.equal(x.t.multiscale, on, `${kind} on ${what}: every tuning carries the choice (${JSON.stringify(x.t)})`);
          }
          assert.equal(loop.state().multiscale, on, `${kind} on ${what}: the state says it`);
          const d = loop.getDomain();
          if (what === 'rosette') assert.ok(d && d.rosette, `${sig} is a rosette`);
          if (what === 'funnel') assert.ok(d && d.hasFunnel, `${sig} has a funnel`);
          if (kind === 'fluid') fluidTuned += told.length;
        }
      }
      // under the Jets all pieces share the engine's setting: rosettes and funnels override the seep alone (each piece
      // tuned once, in the same look and viscosity). The seep is the look's dim floor, and under the glow on the dark ground no piece has it:
      // his words of Wed 16 Dec 2026, "Make sure the background is black, completely black, like in Pavel, not just black tinted"
      print = 'jets';
      for (const [ground, look, floor] of [['dark', 'glow', false], ['dark', 'fill', true], ['light', 'glow', true], ['light', 'fill', true]]) {
        dark = ground === 'dark'; loop.setJetsLook(look);
        const tuned = {}, says = `${look} on the ${ground} ground`;
        for (const [what, sig] of Object.entries(sigs)) {
          m = makeModel(sig); loop.applyOnPrintChange(print, true); loop.ensureDomain(true);
          told.length = 0; loop.setViscosity(undefined);
          tuned[what] = told[told.length - 1].t;
        }
        assert.ok(JET_ENGINE.seep > 0, `${says}: the look has a floor`);
        assert.equal(tuned.plain.seep, floor ? JET_ENGINE.seep : 0, `${says}: a plain piece has ${floor ? 'the engine\'s seep' : 'none'}`);
        assert.equal(tuned.plain.multiscale, on, `${says}: all domains share the engine setting`);
        for (const what of ['rosette', 'funnel']) {
          assert.equal(tuned[what].seep, 0, `${says}, ${what}: no seep`);
          const { seep: _a, ...rest } = tuned[what], { seep: _b, ...restPlain } = tuned.plain;
          assert.deepEqual(rest, restPlain, `${says}, ${what}: only the seep is its own`);
        }
      }
      dark = true; loop.setJetsLook('glow');
    }
    assert.ok(fluidTuned > 0, 'the Fluid print was tuned too');
    loop.setMultiscale(true);
    print = 'jets'; m = makeModel(sigs.plain); loop.applyOnPrintChange(print, true); loop.ensureDomain(true);
    told.length = 0;
    loop.jetsTune({ engine: { multiscale: false } });
    assert.ok(loop.getMultiscale() === false && told.length >= 1 && told.every((x) => x.t.multiscale === false), 'a tool that tells the engine is heard as the choice');
  } finally {
    rec.restore();
    resetFlags();
  }
});

test('an address says nothing of the scales, and reads nothing of them', () => {
  const m = makeModel(parseSignature('3333'));
  const viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  const base = {
    m, viewOf, fresh: { key: '', v: '', g: '' }, L: build(viewOf()), chartKind: 'disc', sphereChart: 'globe', activeEuclidChart: 'plane',
    opensIn: () => 'plane', print: { kind: 'jets', theta: [0, 0, 0, 0] }, marksOn: false, marksDefault: false,
    jetsLook: 'glow', jetsViscosity: 0.5, jetsMultiscale: true, patZoom: 1, stageView: { az: 0, el: 0, zoom: 1, roll: 0 }, eye0: { az: 0, el: 0, zoom: 1, roll: 0 },
    sel: [], mainTab: 'pattern', defaultTabOf: () => 'pattern', decomposing: false, aboutToken: '', toyAsked: false, toy: false,
    zipPos: null, unfPos: null, playPath: null, isPlayingGo: false,
  };
  const has = (a) => /(^|&)multi=/.test(a);
  assert.equal(has(fullAddress(base)), false, 'not said, whatever the fluid was told through the API');
  assert.equal(has(fullAddress({ ...base, jetsViscosity: 0.25 })), false);
  const opts = { prints: ['jets', 'chain'], eye0: { az: 0, el: 0, zoom: 1, roll: 0 }, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' };
  // (an address of Tue 8 or Wed 9 Dec 2026 that says multi=1 or multi=0 opens at one scale, as every address does now)
  assert.equal(lookOf('#k=3333&print=jets&multi=1', m, opts).multi, undefined);
  assert.equal(lookOf('#k=3333&p=01a.a23&c=1.3_0_0&print=jets&multi=0&z=4', m, opts).multi, undefined);
});

test('one-scale deep zoom (multi=0, zoom=6 on 3333) runs 2560 child dye with 0 vorticity cascade, native splats, C^2 cubic B-spline parent dye, and sharp simPpt', () => {
  // 1. C^2 Cubic B-Spline parent dye sampling (crisp <= 1e-4) + multi-ring parent dye anchor filter
  const crispGlsl = buildSampleCrispGLSL({ fnName: 'sampleParentDye' });
  assert.ok(crispGlsl.includes('crisp <= 1e-4'), 'crisp <= 1e-4 selects smooth C^2 Cubic B-Spline branch');
  assert.ok(crispGlsl.includes('bh0') && crispGlsl.includes('bh1') && crispGlsl.includes('bs00') && crispGlsl.includes('bs11'),
    '4-tap tensor-product C^2 Cubic B-Spline samples all 4 bilinear hardware taps with zero dropped corners');

  // Verify 1D cubic B-spline basis partition of unity, positivity, and exact C^2 boundary symmetry
  const bsplineWeights = (f) => {
    const f2 = f * f, f3 = f2 * f, inv = 1 - f;
    const w0 = (inv * inv * inv) / 6;
    const w1 = (3 * f3 - 6 * f2 + 4) / 6;
    const w2 = (-3 * f3 + 3 * f2 + 3 * f + 1) / 6;
    const w3 = f3 / 6;
    return [w0, w1, w2, w3];
  };
  for (let i = 0; i <= 20; i++) {
    const f = i / 20;
    const [w0, w1, w2, w3] = bsplineWeights(f);
    assert.ok(w0 >= 0 && w1 >= 0 && w2 >= 0 && w3 >= 0, `non-negative B-spline weights at f=${f}`);
    assert.ok(Math.abs(w0 + w1 + w2 + w3 - 1) < 1e-12, `partition of unity at f=${f}`);
  }
  const b0 = bsplineWeights(0), b1 = bsplineWeights(1);
  assert.ok(Math.abs(b1[0] - 0) < 1e-12 && Math.abs(b1[1] - b0[0]) < 1e-12 && Math.abs(b1[2] - b0[1]) < 1e-12 && Math.abs(b1[3] - b0[2]) < 1e-12,
    'exact C^2 continuity across texel boundaries (no 512x512 pixel-grid ridges)');

  const anchorGlsl = buildDyeAnchorBlock({ guardAndSample: 'vec4 parentCol = texture(uParentDye, uv);' });
  assert.ok(anchorGlsl.includes('rIn = 0.45 * r') && anchorGlsl.includes('rDiag = 0.70710678 * r'), '2-ring 9-tap parent dye low-pass anchor');
  // (each window draws its anchor's rings at a radius of its own: the hyperbolic one's and the ball's are 0.0028 over the
  // window's half span, the flat one's not the anchor's default; read in the shaders the windows compile. The ball's was 0.0020 until
  // Fri 18 Dec 2026, 4d5e27bc: its Jets were to be as crisp as those of ∗642, his notes of Sat 5 Dec, 15:38, and Mon 14 Dec, 15:14 and 16:12)
  const shadersOf = (table) => Object.values(table).filter((x) => typeof x === 'string');
  const radiusOf = (table) => shadersOf(table).filter((x) => x.includes('rIn = 0.45 * r')).map((x) => /vec2 r = ([^;]+);/.exec(x)[1]);
  assert.ok(radiusOf(HYP_ZOOM_SHADERS).length && radiusOf(HYP_ZOOM_SHADERS).every((r) => /0\.0028\s*\/\s*max\(\s*(?:vec2\(\s*0\.02\s*\)\s*,\s*uWinHalf|0\.02\s*,\s*uHalfR)\s*\)/.test(r)), 'the hyperbolic window\'s rings');
  assert.ok(radiusOf(SPHERE_ZOOM_SHADERS).length && radiusOf(SPHERE_ZOOM_SHADERS).every((r) => /0\.0028\s*\/\s*max\(\s*0\.02\s*,\s*uHalfR\s*\)/.test(r)), 'the sphere window\'s rings');
  const flatRings = radiusOf(ZOOM_SHADERS), anchorDefault = /vec2 r = ([^;]+);/.exec(buildDyeAnchorBlock({ guardAndSample: '' }))[1];
  assert.ok(flatRings.length && flatRings.every((r) => r !== anchorDefault), `the flat window's rings are its own (${flatRings[0]})`);

  // 2. End-to-end mock-WebGL2 verification on 3333 at zoom=6 with multiscale=false
  let nextId = 1;
  let curTag = '';
  let lastVpW = 0, lastVpH = 0, isVel = 0, flowSides = null;
  const shaderSrc = new Map();
  const progTag = new Map();
  const drawsByTag = new Map();
  const splatViewports = [];
  const uniformNames = new Map();

  const gl = {
    VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82,
    ACTIVE_UNIFORMS: 0x8b86, TEXTURE_2D: 0x0de1, TEXTURE_CUBE_MAP: 0x8513, TEXTURE_CUBE_MAP_POSITIVE_X: 0x8515,
    TEXTURE0: 0x84c0, TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800, TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803, TEXTURE_WRAP_R: 0x8072, LINEAR: 0x2601, NEAREST: 0x2600, CLAMP_TO_EDGE: 0x812f,
    REPEAT: 0x2901, FRAMEBUFFER: 0x8d40, COLOR_ATTACHMENT0: 0x8ce0, FRAMEBUFFER_COMPLETE: 0x8cd5,
    RGBA16F: 0x881a, RG16F: 0x822f, R16F: 0x822d, RGBA32F: 0x8814, RG32F: 0x8230, RGBA8: 0x8058,
    RGBA: 0x1908, RG: 0x8227, RED: 0x1903, HALF_FLOAT: 0x140b, FLOAT: 0x1406, UNSIGNED_BYTE: 0x1401,
    UNIFORM_BUFFER: 0x8a11, DYNAMIC_DRAW: 0x88e8, COLOR_BUFFER_BIT: 0x4000, SCISSOR_TEST: 0x0c11,
    BLEND: 0x0be2, DEPTH_TEST: 0x0b71, CULL_FACE: 0x0b44, TRIANGLES: 0x0004, POINTS: 0x0000,
    ZERO: 0, ONE: 1, CONSTANT_COLOR: 0x8001, INVALID_INDEX: 0xffffffff,
    getExtension: () => ({}),
    createProgram: () => ({ id: nextId++, uniforms: [] }),
    deleteProgram: () => {},
    createShader: (type) => ({ id: nextId++, type, src: '' }),
    deleteShader: () => {},
    shaderSource: (s, src) => { s.src = String(src); shaderSrc.set(s, s.src); },
    compileShader: (s) => {
      s.uniforms = [...s.src.matchAll(/uniform\s+\w+\s+(\w+)(?:\[\d+\])?\s*;/g)].map((m) => m[1]);
    },
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    attachShader: (p, s) => {
      if (s.uniforms) p.uniforms.push(...s.uniforms);
      const src = shaderSrc.get(s) || '';
      if (wholeText(src) === HYP_ZOOM_SHADERS.HYP_ZOOM_SHIFT_INIT_FS) progTag.set(p, 'HYP_ZOOM_SHIFT_INIT_FS');
      else if (src.includes('uDyeHat') && src.includes('lamHUv')) progTag.set(p, 'HYP_ZOOM_MACCORMACK_DYE_FS');
      else if (src.includes('uAnchorParent') && src.includes('lamHUv')) progTag.set(p, 'HYP_ZOOM_ADVECT_DYE_FS');
      else if (src.includes('hSymCurlFast') && src.includes('uParentVel')) progTag.set(p, 'HYP_ZOOM_VORTICITY_CASCADE_FS');
      else if (src === HYP_ZOOM_INK_SHADERS.HYP_ZOOM_INK_FS) progTag.set(p, 'HYP_ZOOM_INK_FS');
    },
    linkProgram: (p) => { p.uniforms = [...new Set(p.uniforms)]; uniformNames.set(p, p.uniforms); },
    getProgramParameter: (p, pname) => (pname === 0x8b82 ? true : pname === 0x8b86 ? (uniformNames.get(p) || []).length : 0),
    getProgramInfoLog: () => '',
    getActiveUniform: (p, i) => ({ name: (uniformNames.get(p) || [])[i] }),
    getUniformLocation: (p, name) => ({ p, name }),
    getUniformBlockIndex: () => 0,
    uniformBlockBinding: () => {},
    useProgram: (p) => { curTag = progTag.get(p) || ''; },
    createVertexArray: () => ({ id: nextId++ }),
    bindVertexArray: () => {},
    createBuffer: () => ({ id: nextId++ }),
    bindBuffer: () => {},
    bufferData: () => {},
    bufferSubData: () => {},
    bindBufferBase: () => {},
    createTexture: () => ({ id: nextId++ }),
    deleteTexture: () => {},
    bindTexture: () => {},
    activeTexture: () => {},
    texParameteri: () => {},
    texImage2D: () => {},
    texSubImage2D: () => {},
    generateMipmap: () => {},
    createFramebuffer: () => ({ id: nextId++ }),
    deleteFramebuffer: () => {},
    bindFramebuffer: () => {},
    framebufferTexture2D: () => {},
    checkFramebufferStatus: () => 0x8cd5,
    viewport: (_x, _y, w, h) => { lastVpW = w; lastVpH = h; },
    scissor: () => {},
    clearColor: () => {},
    clear: () => {},
    enable: () => {},
    disable: () => {},
    blendFunc: () => {},
    blendColor: () => {},
    drawArrays: () => {
      if (curTag) drawsByTag.set(curTag, (drawsByTag.get(curTag) || 0) + 1);
      if (curTag === 'HYP_ZOOM_INK_FS') splatViewports.push([lastVpW, lastVpH]);
      if (curTag === 'HYP_ZOOM_SHIFT_INIT_FS' && isVel) flowSides = [lastVpW, lastVpH];
    },
    uniform1i: (at, v) => { if (at?.name === 'uIsVel') isVel = v; }, uniform1iv: () => {}, uniform1f: () => {}, uniform1fv: () => {},
    uniform2f: () => {}, uniform3f: () => {}, uniform4f: () => {},
    uniform2fv: () => {}, uniform3fv: () => {}, uniform4fv: () => {}, uniformMatrix3fv: () => {},
  };

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevScreen = globalThis.screen;
  const overlayCanvas = { width: 1920, height: 1400, parentElement: { insertBefore() {} }, setAttribute() {} };
  const createdCanvas = {
    width: 0, height: 0, style: {}, attrs: {},
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return this.attrs[k]; },
    addEventListener() {},
    getContext: (kind) => (kind === 'webgl2' ? gl : null),
  };

  try {
    globalThis.document = { createElement: () => createdCanvas };
    globalThis.screen = { width: 1728, height: 1117 };
    globalThis.window = { innerWidth: 1440, innerHeight: 900, matchMedia: () => ({ matches: false }) };
    resetFlags();
    setFlags({ 'perf.governor': true, 'fluid.hypZoom': true });

    const f = createFluidGL(overlayCanvas, { gpuClass: 'desktop_high' });
    f.setVisible(true);
    f.setTuning({ viscosity: 0.5, multiscale: false });

    const m3333 = makeModel(parseSignature('3333'));
    const d3333 = buildFluidDomain(m3333);
    f.setDomain(d3333, { preserve: false, burst: false, chart: 'disc' });
    const M = picToDomMatrix(m3333, d3333);

    // Warm up and blend in child hypZoomGL at zoom = 6 on 3333 with multiscale = false
    const seedSplats = starterSplats(d3333);
    for (let i = 0; i < 60; i++) {
      for (const sp of seedSplats) f.queueSplat(sp);
      f.step(1 / 60, { tier: 0, gpuClass: 'desktop_high', playing: true });
      assert.equal(f.render({
        W: 960, H: 700, dpr: 2, chart: 'disc', zoom: 6,
        picToDom: M, tier: 0, gpuClass: 'desktop_high', playing: true,
      }), true);
    }

    drawsByTag.clear();
    splatViewports.length = 0; flowSides = null;
    for (const sp of seedSplats) f.queueSplat(sp);
    f.step(1 / 60, { tier: 0, gpuClass: 'desktop_high', playing: true });
    f.render({
      W: 960, H: 700, dpr: 2, chart: 'disc', zoom: 6,
      picToDom: M, tier: 0, gpuClass: 'desktop_high', playing: true,
    });

    const st = f.stats();
    const fid = f.getFidelityMetrics();
    assert.equal(st.hypZoomActive, true, 'hypZoomGL child solver stays active at zoom=6 when multiscale=false');
    assert.equal(fid.childActive, true, 'fidelity reports childActive=true');
    assert.ok(fid.childBlend > 0.5, `child window blended in (blend=${fid.childBlend})`);
    assert.equal(drawsByTag.get('HYP_ZOOM_VORTICITY_CASCADE_FS') || 0, 0, 'multiscale=false suppresses child vorticity cascade');
    assert.ok((drawsByTag.get('HYP_ZOOM_ADVECT_DYE_FS') || 0) >= 1 && !drawsByTag.get('HYP_ZOOM_MACCORMACK_DYE_FS'), 'multiscale=false carries the child\'s dye in one pass at 2560');
    assert.ok(splatViewports.length >= 1 && splatViewports.every(([w]) => w >= 2048),
      `multiscale=false lays child dye splats directly at native child dyeRes instead of 512 coarse splat (got ${splatViewports.join(', ')})`);
    assert.ok(fid.ppt <= 1.0, `zoom=6 child dye ppt=${fid.ppt} stays razor-sharp (<= 1.0)`);
    // One scale transports the independent parent velocity to a window of
    // its own size. Its 2560² dye alone does not determine the velocity pitch.
    // (As many texels as 192², in the shape of the picture since Fri 18 Dec 2026, 579498be: a square window left up to half of them outside of it.
    // The ink's texels are square, and the flow's are read the way they are longer)
    const [flowW, flowH] = flowSides, [inkW, inkH] = splatViewports[0];
    assert.ok(Math.abs(flowW * flowH / 192 ** 2 - 1) < 0.06 && Math.abs(Math.log((flowW / flowH) / (960 / 700))) < 0.1, `the window's flow is ${flowW} by ${flowH}`);
    const parent = computeViewportPptGrid(d3333, 'disc', {
      W: 960, H: 700, dpr: 2, zoom: 6, dyeRes: st.simRes, M: M.M, maxFoldSteps: st.maxFoldSteps,
    }).centerPpt;
    const child = 0.94 * 700 * 6 * fid.childSpan * Math.max(1 / flowW, inkH / inkW / flowH);
    const expected = parent + (child - parent) * fid.childBlend;
    assert.ok(Math.abs(fid.centerSimPpt - expected) < 1e-6, `center flow ${fid.centerSimPpt} vs ${expected}`);
    assert.ok(fid.simPpt >= fid.centerSimPpt && fid.simPpt < 31.3, 'the child refines projected spacing');
  } finally {
    resetFlags();
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
  }
});
