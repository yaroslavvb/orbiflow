// The rules of the plan: what every plan module keeps (it is pure, and its LEVERS are whole), and the seam through
// which the fluid's engine hands a plan function the device.
//
// His ask, Sun 13 Dec 2026: "The 706 places to decide how to draw frame is too much. It needs to be centralized, and
// the contexting needs to be reduced significantly." (request p-2aaa7589-1213-1046-r7; step 0 of the levers' wave.)
// A decision by device moves out of its engine into a pure function of src/plan-<lane>.js. Two things must hold for
// every such move, whoever makes it, and they are held here:
//
// 1. THE SEAM (src/fluid-gl.js). A plan function is handed the device as a view of src/device-profile.js. The engine
//    holds its class under three names, and step 0 put a view beside each: `ctx.dev` beside the class the engine goes
//    by, `ctx.devGl` beside the class of its GL context, `renderFrame.devNow` beside the class of one frame. The
//    levers are handed them. They must be the views of those three names at every moment: before there is a GL
//    context, once there is one, when a class is handed to the engine at its making, when a render names a class of
//    its own, and when a context is lost and comes back under another card; and each carries the detector's two
//    flags. And the views the page tells a lane to make where no field holds one (the head of
//    tools/lib/plan-proof.mjs, step 3) are the right ones: in render, `withClass(devView, args.gpuClass)`, which
//    render makes at its head (its `devNow`), is the frame's own view at every render (the frame's record holds the
//    render before's there, so render's decisions may not read it); in a step,
//    `withClass(ctx.devGl, stepOpts && stepOpts.gpuClass)` is the view of the step's class, over every name a step
//    may be given.
//    THROUGH THE VIEWS ALONE (the levers' wave 3, item 1, its second half: lane Z's finding 1). Each name is asked of
//    its view: the class of the GL context is `ctx.devGl.gpuClass`, a frame's class `frame.devNow.gpuClass`, and the
//    detector's two flags are those that `ctx.dev` and `ctx.devGl` carry; the class the engine goes by is the one
//    `stats()` says, as before. A step that names no class is held to the class of the GL context as the test counts
//    it from the card (`classOf(env.card)`), never to the class of the very view it checks. The test reads none of the
//    four old fields that stood beside the views: ctx's two flags `isPhone` and `isTouch` (the detector's answer),
//    ctx's getter `glGpuClass` (the class of the GL context) and the frame record's `gpuClassNow` (its class). No
//    module of the page reads them but the engine's own two views: `viewedAs` and the getter `devGl` make theirs of
//    ctx's two flags (`deviceView(ctx, …)`). The next lane makes those two of `devHead` (the view of the same two
//    flags, so the very same objects) and takes the four out of src/fluid-gl.js under this test as it stands: the
//    test changes first and the code after, never the two together (docs/reports/refactor/tests/spec-tests.md,
//    section 0).
//    HOW THE TEST REACHES THEM. The engine hands neither record out, and nothing was added to it for this test. `ctx`
//    is caught where the engine passes it to Object.defineProperties, which is wrapped while the engine is made: it is
//    the record given a getter `devGl`, the one such record. The frame record is caught at its first render: it has no
//    field `devNow` of its own until then, so the first assignment goes to an accessor that the test puts on
//    Object.prototype under that one name for the length of that render. Both are put back in a `finally`. If the
//    engine stops making `ctx` that way, or names the field in the record's first form, the test says that it reached
//    nothing, and the reach must be written anew.
//
// 2. THE MODULES (src/plan-*.js). Each is pure: it imports './device-profile.js' and './plan-*.js' and nothing else,
//    and names no window, document, navigator, screen, clock, random, GL, `flag(` or `knob(`. Where it has LEVERS,
//    BASE is the commit the levers are cut from, and every function it exports is a lever with its `from`, `dev`,
//    `when`, `reads` and `edges`, or a helper that a lever calls. A module with no LEVERS (src/plan-pattern.js) is
//    held to purity alone.
//    HOW IT IS CHECKED, with no parser beyond what Node has (tools/lib/plan-proof.mjs, rulesOf): the module's text is
//    walked once and every comment, string, template and regular expression is blanked; what is left is searched for
//    the import lines and the names. So a word in a comment or a string is not a name, and `glGpuClass` is no `gl`.
//    What it exports is asked of the loaded module itself. The test runs over every src/plan-*.js there is (its
//    diagnostic names them and counts their levers), passes on the fixture (test/fixtures/plan/src/plan-fixture.js),
//    and fails on copies of the fixture spoiled in each of those ways.

import test from 'node:test';
import assert from 'node:assert/strict';

import { createFluidGL } from '../src/fluid-gl.js';
import { classifyGpu } from '../src/governor.js';
import { deviceView, withClass, GPU_CLASSES } from '../src/device-profile.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resetFlags } from '../src/flags.js';
import { planFilesOf, loadPlan, rulesOf, purityFaults, LEVERS_BASE } from '../tools/lib/plan-proof.mjs';
import { buildFluidDomain } from '../src/fluid-domain.js';
import { makeModel, parseSignature } from '../src/model.js';

// ---- 1. the seam ------------------------------------------------------------------------------------------------------

const GL_NUMBERS = {
  VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82, ACTIVE_UNIFORMS: 0x8b86,
  TEXTURE_2D: 0x0de1, TEXTURE_CUBE_MAP: 0x8513, TEXTURE_CUBE_MAP_POSITIVE_X: 0x8515, TEXTURE0: 0x84c0,
  TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800, TEXTURE_WRAP_S: 0x2802, TEXTURE_WRAP_T: 0x2803, TEXTURE_WRAP_R: 0x8072,
  LINEAR: 0x2601, NEAREST: 0x2600, CLAMP_TO_EDGE: 0x812f, REPEAT: 0x2901, FRAMEBUFFER: 0x8d40, COLOR_ATTACHMENT0: 0x8ce0,
  FRAMEBUFFER_COMPLETE: 0x8cd5, RGBA16F: 0x881a, RG16F: 0x822f, R16F: 0x822d, RGBA32F: 0x8814, RG32F: 0x8230, RGBA8: 0x8058,
  RGBA: 0x1908, RG: 0x8227, RED: 0x1903, HALF_FLOAT: 0x140b, FLOAT: 0x1406, UNSIGNED_BYTE: 0x1401, UNIFORM_BUFFER: 0x8a11,
  DYNAMIC_DRAW: 0x88e8, COLOR_BUFFER_BIT: 0x4000, SCISSOR_TEST: 0x0c11, BLEND: 0x0be2, DEPTH_TEST: 0x0b71, CULL_FACE: 0x0b44,
  TRIANGLES: 0x0004, POINTS: 0x0000, ZERO: 0, ONE: 1, CONSTANT_COLOR: 0x8001, INVALID_INDEX: 0xffffffff,
  MAX_TEXTURE_SIZE: 0x0d33, RENDERER: 0x1f01,
};
const UNMASKED_RENDERER = 0x9246;
const GL_DOES_NOTHING = ['deleteProgram', 'deleteShader', 'useProgram', 'bindVertexArray', 'bindBuffer', 'bufferData', 'bufferSubData', 'bindBufferBase',
  'deleteTexture', 'bindTexture', 'activeTexture', 'texParameteri', 'texImage2D', 'texSubImage2D', 'deleteFramebuffer', 'bindFramebuffer',
  'framebufferTexture2D', 'viewport', 'scissor', 'clearColor', 'clear', 'enable', 'disable', 'blendFunc', 'blendColor', 'drawArrays', 'uniformBlockBinding',
  'uniform1i', 'uniform1iv', 'uniform1f', 'uniform1fv', 'uniform2f', 'uniform3f', 'uniform4f', 'uniform2fv', 'uniform3fv', 'uniform4fv', 'uniformMatrix3fv'];

/**
 * The smallest page and WebGL2 the fluid's engine comes up, steps and renders on: a canvas that gives one context,
 * which names a card and a texture limit (`card` may be changed between a context's loss and its return) and answers
 * every other call with nothing. `browser`: the window and the screen the fluid's detector reads, or none.
 */
function standIn({ renderer = '', limit = 0, browser = null } = {}) {
  const card = { renderer, limit };
  let id = 1;
  const gl = { ...GL_NUMBERS };
  for (const name of GL_DOES_NOTHING) gl[name] = () => {};
  Object.assign(gl, {
    getParameter: (q) => (q === GL_NUMBERS.MAX_TEXTURE_SIZE ? card.limit : (q === UNMASKED_RENDERER ? card.renderer : null)),
    getExtension: (name) => (name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: UNMASKED_RENDERER } : {}),
    createProgram: () => ({ id: id++, uniforms: [] }), createShader: (type) => ({ id: id++, type, uniforms: [] }),
    shaderSource: (s, src) => { s.uniforms = [...src.matchAll(/uniform\s+\w+\s+(\w+)(?:\[\d+\])?\s*;/g)].map((m) => m[1]); },
    compileShader: () => {}, getShaderParameter: () => true, getShaderInfoLog: () => '', getProgramInfoLog: () => '',
    attachShader: (p, s) => { p.uniforms.push(...s.uniforms); }, linkProgram: (p) => { p.uniforms = [...new Set(p.uniforms)]; },
    getProgramParameter: (p, what) => (what === GL_NUMBERS.ACTIVE_UNIFORMS ? p.uniforms.length : true),
    getActiveUniform: (p, i) => ({ name: p.uniforms[i] }), getUniformLocation: (p, name) => ({ p, name }), getUniformBlockIndex: () => 0,
    createVertexArray: () => ({ id: id++ }), createBuffer: () => ({ id: id++ }), createTexture: () => ({ id: id++ }), createFramebuffer: () => ({ id: id++ }),
    checkFramebufferStatus: () => GL_NUMBERS.FRAMEBUFFER_COMPLETE,
  });
  const listeners = new Map(), overlay = { parentElement: { insertBefore() {} }, setAttribute() {} };
  const canvas = {
    className: '', width: 0, height: 0, style: {}, setAttribute() {}, getAttribute() { return null; },
    addEventListener(type, fn) { listeners.set(type, fn); }, getContext: (kind) => (kind === 'webgl2' ? gl : null),
  };
  const names = ['document', 'window', 'screen'], was = names.map((n) => Object.getOwnPropertyDescriptor(globalThis, n));
  globalThis.document = { createElement: () => canvas };
  if (browser) {
    globalThis.window = { innerWidth: browser.w, innerHeight: browser.h, devicePixelRatio: 2, matchMedia: (q) => ({ matches: q === '(pointer: coarse)' ? browser.coarse : false }) };
    globalThis.screen = { width: browser.w, height: browser.h };
  } else { delete globalThis.window; delete globalThis.screen; }
  return {
    overlay, gl, card, listeners,
    restore() { names.forEach((n, i) => { if (was[i]) Object.defineProperty(globalThis, n, was[i]); else delete globalThis[n]; }); resetFlags(); },
  };
}

/** The engine made on a stand-in, with the record it keeps for its other modules: { f, ctx }. Nothing is added to the engine for it. */
function engineWithCtx(overlay, opts) {
  const real = Object.defineProperties;
  let ctx = null;
  Object.defineProperties = function defineProperties(target, descriptors) {
    if (descriptors && 'devGl' in descriptors) ctx = target;
    return real.call(Object, target, descriptors);
  };
  try {
    const f = opts === undefined ? createFluidGL(overlay) : createFluidGL(overlay, opts);
    assert.ok(ctx, 'the engine\'s record was not reached: it is no longer made with Object.defineProperties and a getter `devGl` (see the head of this file)');
    return { f, ctx };
  } finally { Object.defineProperties = real; }
}

/** One render, and the frame record it filled: caught at its first assignment of `devNow`. */
function renderAndCatchFrame(f, args) {
  let frame = null;
  Object.defineProperty(Object.prototype, 'devNow', {
    configurable: true,
    set(v) { frame = this; Object.defineProperty(this, 'devNow', { value: v, writable: true, enumerable: true, configurable: true }); },
  });
  try { assert.equal(f.render(args), true, 'the frame is rendered'); } finally { delete Object.prototype.devNow; }
  assert.ok(frame, 'the frame record was not reached: it has a field `devNow` before its first render, or none is set (see the head of this file)');
  return frame;
}

const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const H_DOMAIN = { kind: 'H', walls: [{ w: [0.5, 0, Math.hypot(1, 0.5)], g: I3, gInv: I3, flip: false }], rBox: 0.9, splatRadius: 0.14 };
const FRAME = { W: 400, H: 300, dpr: 2, chart: 'disc', picToDom: { M: I3 }, dark: true };
// A frame on each kind of surface: the engine takes another way through its render for each.
const SURFACES_OF_THE_SEAM = [
  { sig: '3333', kind: 'H', frame: FRAME },
  { sig: '2222', kind: 'E', frame: { W: 400, H: 300, dpr: 2, chart: 'plane', picToDom: { kind: 'E', Vi: I3 }, dark: true } },
  { sig: '*532', kind: 'S', frame: { W: 400, H: 300, dpr: 2, chart: 'globe', picToDom: { view: I3 }, dark: false } },
];

// A desk with no browser at all (as most of test/fluid-gl.test.js runs), a desk, a tablet and a phone; each with a card.
const DEVICES_OF_THE_SEAM = [
  { id: 'no browser', browser: null, isPhone: false, isTouch: false, renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Unspecified Version)', limit: 16384, otherCard: ['Intel(R) UHD Graphics 630', 16384] },
  { id: 'a desk', browser: { w: 1440, h: 900, coarse: false }, isPhone: false, isTouch: false, renderer: 'Intel(R) UHD Graphics 630', limit: 16384, otherCard: ['Apple M4', 16384] },
  { id: 'a tablet', browser: { w: 1024, h: 1366, coarse: true }, isPhone: false, isTouch: true, renderer: 'Apple GPU', limit: 16384, otherCard: ['Mali-G78', 8192] },
  { id: 'a tablet whose card names no limit', browser: { w: 1024, h: 1366, coarse: true }, isPhone: false, isTouch: true, renderer: 'Apple GPU', limit: 8192, otherCard: ['Apple GPU', 16384] },
  { id: 'a phone', browser: { w: 412, h: 915, coarse: true }, isPhone: true, isTouch: true, renderer: 'PowerVR D-Series DXT-48-1536', limit: 8192, otherCard: ['Mali-G78', 8192] },
];

test('the seam: ctx.dev, ctx.devGl and the frame\'s devNow are the views of the three names the engine holds, at every moment', (t) => {
  let cases = 0, renders = 0, stale = 0;
  for (const d of DEVICES_OF_THE_SEAM) for (const handed of [undefined, ...GPU_CLASSES, 'a name no rule knows']) {
    const env = standIn(d), what = `${d.id}${handed ? `, handed ${handed} at its making` : ''}`;
    try {
      const { f, ctx } = engineWithCtx(env.overlay, handed ? { gpuClass: handed } : undefined);
      const flags = { isPhone: d.isPhone, isTouch: d.isTouch };
      const classOf = (card) => classifyGpu(card.renderer, { ...flags, maxTextureSize: card.limit }).gpuClass;
      /**
       * The two views of `ctx` are those of the names the engine holds now: `stats()` says the first, and the second,
       * the class of its GL context, is asked of its view. Both views carry the detector's two flags.
       */
      const held = (when, first, second) => {
        assert.equal(f.stats().gpuClass, first, `${what}, ${when}: the class the engine goes by`);
        assert.equal(ctx.devGl.gpuClass, second, `${what}, ${when}: the class of the GL context`);
        assert.equal(ctx.dev, deviceView(flags, first), `${what}, ${when}: ctx.dev is ${ctx.dev && ctx.dev.formFactor}:${ctx.dev && ctx.dev.gpuClass}`);
        assert.equal(ctx.devGl, deviceView(flags, second), `${what}, ${when}: ctx.devGl is ${ctx.devGl && ctx.devGl.formFactor}:${ctx.devGl && ctx.devGl.gpuClass}`);
        assert.equal(ctx.dev, ctx.dev, 'asked again, the same object');
        assert.equal(ctx.devGl, ctx.devGl, 'asked again, the same object');
        assert.deepEqual([ctx.dev.isPhone, ctx.dev.isTouch], [!!f.stats().isPhone, !!f.stats().isMobile], `${what}, ${when}: the flags are the engine's`);
        assert.deepEqual([ctx.dev.isPhone, ctx.dev.isTouch, ctx.devGl.isPhone, ctx.devGl.isTouch], [d.isPhone, d.isTouch, d.isPhone, d.isTouch], `${what}: the detector's answer, as each view carries it`);
      };

      // Before there is a GL context: the class handed to it, or one by the touch flag alone; "of the context", a desk's.
      const before = handed || (d.isTouch ? 'mobile_mid' : 'desktop_high');
      held('before a GL context', before, 'desktop_high');

      // Once there is one: the card's class under both names, but a class that was handed to it stays the first.
      f.setVisible(true);
      assert.equal(f.isReady(), true, what);
      held('with a GL context', handed || classOf(env.card), classOf(env.card));
      // A step's class (the class the step names, and else that of the GL context: the old lines' gpuClassS and
      // gpuClassNow of src/fluid-gl-step.js) has the view the page names for it, `withClass(ctx.devGl, stepOpts &&
      // stepOpts.gpuClass)` (the head of tools/lib/plan-proof.mjs, step 3). A step that names no class is held to the
      // class of the GL context as the test counts it from the card, `classOf(env.card)`, which `held` has just held
      // ctx.devGl's to: never to the class of the very view it checks.
      for (const stepOpts of [undefined, null, {}, ...[...GPU_CLASSES, 'unknown', '', null, undefined, 0].map((gpuClass) => ({ gpuClass }))]) {
        assert.equal(withClass(ctx.devGl, stepOpts && stepOpts.gpuClass), deviceView(flags, (stepOpts && stepOpts.gpuClass) || classOf(env.card)), `${what}: a step handed ${JSON.stringify(stepOpts)}`);
      }

      // A frame: its class is the render's own where it names one, and else the engine's; asked of the frame's view.
      f.setDomain(H_DOMAIN, { preserve: false, burst: false });
      f.step(1 / 60);
      const frame = renderAndCatchFrame(f, FRAME);
      const frameIs = (when, name) => {
        assert.equal(frame.devNow.gpuClass, name, `${what}, ${when}: the frame's class`);
        assert.equal(frame.devNow, deviceView(flags, name), `${what}, ${when}: devNow is ${frame.devNow && frame.devNow.formFactor}:${frame.devNow && frame.devNow.gpuClass}`);
      };
      frameIs('a render that names no class', f.stats().gpuClass);
      assert.equal(frame.devNow, ctx.dev, `${what}: with no class of its own a frame's view is the engine's, the same object`);
      /**
       * A render, with the view a lane hands render's own decisions (the head of tools/lib/plan-proof.mjs, step 3):
       * made at the head of render as `withClass(devView, args.gpuClass)` (its `devNow`), it is the very object the
       * frame's record gets. (Nothing sets devView between a render's start and that line, so ctx.dev taken before the
       * call is that line's devView.) The record is not it at that moment: it holds the render before's view, counted
       * here.
       */
      const renderAs = (args, when) => {
        const made = withClass(ctx.dev, args.gpuClass), last = frame.devNow;
        assert.equal(f.render(args), true, `${what}: ${when}`);
        assert.equal(frame.devNow, made, `${what}, ${when}: the view render makes at its head is ${made && made.formFactor}:${made && made.gpuClass}, the frame's own ${frame.devNow && frame.devNow.formFactor}:${frame.devNow && frame.devNow.gpuClass}`);
        renders++;
        if (last !== made) stale++;
      };
      for (const own of [...GPU_CLASSES, 'another name no rule knows']) {
        renderAs({ ...FRAME, gpuClass: own }, `a render that names ${own}`);
        frameIs(`a render that names ${own}`, own);
        held(`after a render that names ${own}`, handed || classOf(env.card), classOf(env.card));
      }
      for (const none of ['', null, undefined, 0]) {
        renderAs({ ...FRAME, gpuClass: none }, `a render whose class is ${JSON.stringify(none)}`);
        frameIs(`a render whose class is ${JSON.stringify(none)}`, f.stats().gpuClass);
      }
      // On each kind of surface, which each take another way through the render.
      for (const surface of SURFACES_OF_THE_SEAM) {
        const domain = buildFluidDomain(makeModel(parseSignature(surface.sig)));
        assert.equal(domain.kind, surface.kind);
        f.setDomain(domain, { preserve: false, burst: false });
        f.step(1 / 60);
        for (const own of ['tablet_high', undefined, 'mobile_low']) {
          renderAs({ ...surface.frame, gpuClass: own }, `a frame of ${surface.sig}`);
          frameIs(`a frame of ${surface.sig} that names ${own}`, own || f.stats().gpuClass);
        }
      }
      f.setDomain(H_DOMAIN, { preserve: false, burst: false });
      renderAs(FRAME, 'a frame back on the first surface');
      // (a step names a class of its own too, for that step: the engine's two names stay as they are)
      f.step(1 / 60, { gpuClass: 'mobile_low', tier: 2 });
      held('after a step that names a class', handed || classOf(env.card), classOf(env.card));

      // The context is lost and comes back under another card: both names follow it (the first, unless it was handed).
      env.listeners.get('webglcontextlost')({ preventDefault() {} });
      held('with its context lost', handed || classOf(env.card), classOf(env.card));
      [env.card.renderer, env.card.limit] = d.otherCard;
      env.listeners.get('webglcontextrestored')();
      assert.equal(f.isReady(), true, `${what}: the context is back`);
      held('with its context back under another card', handed || classOf(env.card), classOf(env.card));
      frameIs('the frame drawn again when the context came back', f.stats().gpuClass);
      assert.equal(frame.devNow, ctx.dev, what);

      // Nothing of the seam shows outside: no field of stats(), no name of the engine's own.
      for (const name of ['dev', 'devGl', 'devNow']) {
        assert.equal(name in f.stats(), false, `stats() has no ${name}`);
        assert.equal(name in f, false, `the engine has no ${name}`);
      }
      cases++;
    } finally { env.restore(); }
  }
  assert.equal(cases, DEVICES_OF_THE_SEAM.length * (GPU_CLASSES.length + 2));
  t.diagnostic(`${renders} renders made by the test: at each, the view render made at its head was the frame's own; ${stale} of them began with the frame's record holding another view (the render before's), which is why render's own decisions may not read renderFrame.devNow`);
});

test('the seam: the cards of the stand-in reach every class, so each view was seen under a name that changed', () => {
  // (what the cases above went through, said apart so that a stand-in that names no card is seen)
  const seen = new Set();
  for (const d of DEVICES_OF_THE_SEAM) for (const [renderer, limit] of [[d.renderer, d.limit], d.otherCard]) {
    seen.add(classifyGpu(renderer, { isPhone: d.isPhone, isTouch: d.isTouch, maxTextureSize: limit }).gpuClass);
  }
  assert.deepEqual([...seen].sort(), [...GPU_CLASSES].sort());
  // With no page at all the engine is a stub that keeps no record for its modules: there is no seam to hold.
  const names = ['document', 'window', 'screen'], was = names.map((n) => Object.getOwnPropertyDescriptor(globalThis, n));
  for (const n of names) delete globalThis[n];
  try {
    const f = createFluidGL(null, { gpuClass: 'tablet_high' });
    assert.equal(f.stats().gpuClass, 'tablet_high');
    assert.equal(f.render(FRAME), false);
  } finally { names.forEach((n, i) => { if (was[i]) Object.defineProperty(globalThis, n, was[i]); }); }
});

// ---- 2. the modules ----------------------------------------------------------------------------------------------------

const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('every src/plan-*.js is pure, and where it has LEVERS they are whole and cut from the inventories\' commit', async (t) => {
  const files = planFilesOf(path.join(ROOT, 'src'));
  let levers = 0;
  for (const file of files) {
    const m = await loadPlan(file);
    const faults = rulesOf({ text: m.text, module: m.module, base: LEVERS_BASE });
    assert.equal(faults.length, 0, `${path.relative(ROOT, file)}:\n  ${faults.join('\n  ')}`);
    if (m.levers) levers += Object.keys(m.levers).length;
  }
  t.diagnostic(`${files.length} plan module${files.length === 1 ? '' : 's'} in src/ (${files.map((f) => path.basename(f)).join(', ') || 'none yet'}), ${levers} levers`);
  // A module that is found is one that is read: a name the search would miss is no plan module.
  assert.deepEqual(planFilesOf(path.join(ROOT, 'test/fixtures/plan/src')).map((f) => path.basename(f)), ['plan-fixture.js']);
  assert.deepEqual(planFilesOf(path.join(ROOT, 'no-such-folder')), []);
});

test('the rules pass on the fixture and fail on it spoiled: an impure import, a named global, a lever without edges, an export missing from LEVERS', async (t) => {
  const file = path.join(ROOT, 'test/fixtures/plan/src/plan-fixture.js'), text = fs.readFileSync(file, 'utf8');
  const whole = await loadPlan(file);
  assert.deepEqual(rulesOf({ text, module: whole.module, base: LEVERS_BASE }), []);
  assert.deepEqual(Object.keys(whole.levers), ['bloomLevels', 'gridDisplayFilter', 'movingLeastNext']);

  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'plan-rules-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'package.json'), '{ "type": "module" }\n');
  fs.writeFileSync(path.join(dir, 'device-profile.js'), `export * from ${JSON.stringify(pathToFileURL(path.join(ROOT, 'src/device-profile.js')).href)};\n`);
  let n = 0;
  /** The fixture with one thing changed, loaded where it loads: what the rules say of it. */
  const spoiledSays = async (from, to, { loads = true } = {}) => {
    assert.ok(text.includes(from), `the fixture no longer has: ${from}`);
    const now = text.replace(from, to), at = path.join(dir, `plan-spoiled-${n++}.js`);
    fs.writeFileSync(at, now);
    return rulesOf({ text: now, module: loads ? await import(pathToFileURL(at).href) : null, base: LEVERS_BASE });
  };
  const IMPORT = 'import { GPU_CLASSES } from \'./device-profile.js\';';
  // an impure import: an engine, the flags, a module of Node's, one that is fetched when the function runs
  for (const [line, re] of [
    [`${IMPORT}\nimport { createFluidGL } from './fluid-gl.js';`, /imports '\.\/fluid-gl\.js'/],
    [`${IMPORT}\nimport { flag } from './flags.js';`, /imports '\.\/flags\.js'/],
    [`${IMPORT}\nimport fs from 'node:fs';`, /imports 'node:fs'/],
    [`${IMPORT}\nexport { classifyGpu } from './governor.js';`, /imports '\.\/governor\.js'/],
    [`${IMPORT}\nexport const later = () => import('./fluid-gl.js');`, /import\(/],
  ]) {
    const faults = await spoiledSays(IMPORT, line, { loads: false });
    assert.ok(faults.some((f) => re.test(f)), `${line.split('\n')[1]} -> ${faults.join(' | ') || 'no fault'}`);
  }
  // a name of the browser, the clock or the flags inside a lever
  for (const [from, to, re] of [
    ['  return bloomLevels;\n', '  return typeof window === \'undefined\' ? bloomLevels : bloomLevels;\n', /names window/],
    ['  let { leastShutScale } = s;\n', '  let { leastShutScale } = s; const t = () => performance.now(); void t;\n', /names performance/],
    ['  return (perfGovernor === true', '  return (flag(\'perf.governor\') === true', /calls flag\(/],
    ['  const { perfGovernor, stepRate, displayFilterKnob } = s;\n', '  const { perfGovernor, stepRate, displayFilterKnob } = s; void Math.random;\n', /names Math\.random/],
  ]) {
    const faults = await spoiledSays(from, to, { loads: false });
    assert.ok(faults.some((f) => re.test(f)), `${to.trim()} -> ${faults.join(' | ') || 'no fault'}`);
  }
  // a lever without edges, and one whose edges miss a name it reads
  assert.match((await spoiledSays('    edges: { perfGovernor: [true, false, 1, undefined], stepRate: [1, 2, 3], displayFilterKnob: [\'catmull\', \'bilinear\', undefined] },\n', '')).join('\n'), /gridDisplayFilter: it has no edges/);
  assert.match((await spoiledSays('      hPx: [1000],\n      powerVrDR', '      powerVrDR')).join('\n'), /bloomLevels: it reads hPx and has no edge for it/);
  // an export missing from LEVERS, and a lever that the module does not export
  assert.match((await spoiledSays('export const CLASS_COUNT', 'export function extraLever(dev, s) { return dev.isPhone ? s.a : s.b; }\nexport const CLASS_COUNT')).join('\n'), /extraLever is exported, is no lever of LEVERS, and no lever calls it/);
  assert.match((await spoiledSays('export function bloomLevels(dev, s) {', 'function bloomLevels(dev, s) {')).join('\n'), /bloomLevels is in LEVERS and the module exports no function of that name/);
  // BASE is the inventories' commit
  assert.match((await spoiledSays('export const BASE = \'df5c945\';', 'export const BASE = \'7c72383\';')).join('\n'), /BASE is 7c72383: the levers are cut from df5c945/);
  // A word in a comment or in a string is no name: the fixture's own head says "window"-like words nowhere, so say them here.
  assert.deepEqual(await spoiledSays('export const BASE', '// window, document, navigator, performance.now(), Date, Math.random, gl, flag(\'x\'), knob(\'y\'), import(\'z\')\nconst words = \'window.gl flag( knob(\'; void words;\nexport const BASE'), []);
  assert.deepEqual(purityFaults('export function* planCanvas(f) { const useSphereGL = f.sphereGL, glGpuClass = f.c; return yield glGpuClass && useSphereGL; }\n'), []);
});

