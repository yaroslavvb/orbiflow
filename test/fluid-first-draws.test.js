// fluid-first-draws.test.js: in the page the Jets' programs are drawn with before the picture that needs them, and under a running
// picture one at a time. His ask of Wed 23 Dec 2026: "Look at the fn-telemetry to see problems with rendering speed, drops in frames,
// hitches". Half of the visits that opened the Jets had one step of 0.2 to 2.6 s in their first seconds: some twenty programs were
// linked, and drawn with for the first time, in one frame of a picture that ran.
//
// The stand-in card (_gl-mock.js) says at once that a program is linked, as a card with KHR_parallel_shader_compile does between
// two frames; and it is through with what it was given in a frame by the next. (tools/lib/first-draws.mjs counts the draws at which a
// real one has something to build.)

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createFluidLoop } from '../src/fluid-loop.js';
import { FLUID_SHADERS } from '../src/fluid-gl.js';
import { TURN_PROGRAMS } from '../src/fluid-turn-shaders.js';
import { FAR_PROGRAMS } from '../src/fluid-far-shaders.js';
import { CHART_PROGRAMS } from '../src/fluid-shaders-chart-shut.js';
import { SLIDE_PROGRAMS } from '../src/fluid-slide-shaders.js';
import { FLOW_PLANE_FAST_FS } from '../src/chain-gl-shaders.js';
import { buildSphereMrtShader } from '../src/fluid-sphere-shaders.js';
import { LUT_SPECS } from '../src/sphere-chart.js';
import { PEIRCE_ID, LEE_ID } from '../src/chart-ids.js';
import { shaderCompile } from '../src/shader-compile.js';
import { firstDrawsOf } from '../src/fluid-gl-warm.js';
import { cutsOf, doCut, makeModel, parseSignature, refresh, setLen, setTw } from '../src/model.js';
import { chartGeom } from '../src/chart.js';
import { tcSigOf } from '../src/fluid-domain.js';
import { tcParse, tcSet, tcClear } from '../src/tc-store.js';
import { resetFlags } from '../src/flags.js';
import { setKnobs } from '../src/knobs.js';
import { cancelFrame, onClock, requestFrame } from '../src/ahead.js';
import { tierPreset } from '../src/plan-governor.js';
import { createMockGl, mountCanvas, wholeText } from './_gl-mock.js';
import './_links-beside.js';
import { wordOf, COARSE } from '../tools/films.mjs';
import { SHIPPED } from '../src/film-list.js';
import { TURN_WALKS, TURN_WARM } from '../src/tc-turn.js';
import { watchFirstDraws } from '../tools/lib/first-draws.mjs';

const W = 1180, H = 860;
const mul3 = (A, B) => { const C = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]; return C; };
/** The step of a hand, by the geometry: a turn of the ball, a shift of the plane or of the hyperbolic one. */
const STEP = {
  S: [Math.cos(0.05), 0, Math.sin(0.05), 0, 1, 0, -Math.sin(0.05), 0, Math.cos(0.05)],
  E: [1, 0, 0.06, 0, 1, 0, 0, 0, 1],
  H: [Math.cosh(0.06), 0, Math.sinh(0.06), 0, 1, 0, Math.sinh(0.06), 0, Math.cosh(0.06)],
};

/** The passes drawn through a viewport that is not their picture's size, as they are drawn. (A first draw is made in a corner, and asks nothing of it.) */
function watchViewports(gl) {
  const sizes = new Map(), laid = new Map(), astray = [];
  let prog = null, tex = null, fbo = null, view = '', clipped = false;
  const over = (name, told) => { const was = gl[name]; gl[name] = (...a) => { told(...a); return was(...a); }; };
  over('useProgram', (p) => { prog = p; });
  over('bindTexture', (_target, t) => { tex = t; });
  over('texImage2D', (_target, _level, _internal, w, h) => { sizes.set(tex, `${w} by ${h}`); });
  over('bindFramebuffer', (_target, f) => { fbo = f; });
  over('framebufferTexture2D', (_target, at, _kind, t) => { if (at === gl.COLOR_ATTACHMENT0) laid.set(fbo, t); });
  over('viewport', (_x, _y, w, h) => { view = `${w} by ${h}`; });
  over('enable', (what) => { if (what === gl.SCISSOR_TEST) clipped = true; });
  over('disable', (what) => { if (what === gl.SCISSOR_TEST) clipped = false; });
  over('drawArrays', () => { const own = sizes.get(laid.get(fbo)); if (own && own !== view && !clipped) astray.push(`${prog.tag}: ${own} through ${view}`); });
  return astray;
}

const CHARTS = Object.fromEntries(Object.entries(CHART_PROGRAMS).map(([name, [, fs]]) => ['chart ' + name, fs]));
const SLIDE = Object.fromEntries(Object.entries(SLIDE_PROGRAMS).map(([name, [, fs]]) => ['slide ' + name, fs]));
const FILM = Object.fromEntries(Object.entries(TURN_PROGRAMS).map(([name, [, fs]]) => ['film ' + name, fs])), FAR = Object.fromEntries(Object.entries(FAR_PROGRAMS).map(([name, [, fs]]) => ['far ' + name, fs])), BALL = { 'the ball\'s GRAD_SUB': buildSphereMrtShader('GRAD_SUB_FS', 6), 'Peirce\'s table': LUT_SPECS[PEIRCE_ID][1], 'Lee\'s table': LUT_SPECS[LEE_ID][1] };

/**
 * The page's loop on a stand-in card, in the page's way (asyncCompile). khr: whether the card says when a program is linked; card: its name; refuses: it links
 * none, or none whose name this matches; floats: it draws into pictures of 32-bit floats; phone: it is a phone's. While `at.slow` it is at each program that is begun, and is through with none.
 */
function visit({ khr = true, card = 'Apple M4', refuses = false, floats = true, phone = false } = {}) {
  if (phone) globalThis.screen = { width: 412, height: 915 };
  let frame = 0, inFrame = false, onto = null, corners = null, painted = 0;
  // (what the page has up: its print, whether the pattern is in sight, or a figure of the Surface waits for it, and what the loop has told it of the picture that stood before)
  const at = { model: null, chart: 'disc', zoom: 1, riemann: null, print: 'jets', shown: true, stopped: false, slow: false, figure: false, near: '', told: [], asked: [], programme: 'jets' }, stage2 = { dataset: {} };
  const { gl, events } = createMockGl({
    shaders: [FLUID_SHADERS, FILM, FAR, BALL, CHARTS, SLIDE, { FLOW_PLANE_FAST_FS }],
    own: () => ({
      SRGB8_ALPHA8: 0x8c43, RG8: 0x822b, TEXTURE_2D_ARRAY: 0x8c1a, FRAMEBUFFER_UNSUPPORTED: 0x8cdd, MAX: 0x8008, FUNC_ADD: 0x8006, SRC_ALPHA: 0x0302, MAX_DRAW_BUFFERS: 0x8824, MAX_COLOR_ATTACHMENTS: 0x8cdf, MAX_TEXTURE_SIZE: 0x0d33, FRAMEBUFFER_BINDING: 0x8ca6, VERTEX_ARRAY_BINDING: 0x85b5,
      getParameter: (name) => (name === 0x8ca6 ? onto : name === 0x85b5 ? corners : name === 0x0d33 ? 16384 : name === 0x8824 || name === 0x8cdf ? 8 : name === 0x9246 ? card : 0),
      bindFramebuffer: (_, fbo) => { onto = fbo; }, bindVertexArray: (vao) => { corners = vao; },
      getExtension: (name) => (name === 'KHR_parallel_shader_compile' ? (khr ? { COMPLETION_STATUS_KHR: 0x91B1 } : null) : name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 0x9246 } : {}),
      texImage3D() {}, framebufferTextureLayer() {}, drawBuffers() {}, scissor() {}, blendEquation() {}, clearBufferfv() {}, generateMipmap() {},
      SYNC_GPU_COMMANDS_COMPLETE: 1, TIMEOUT_EXPIRED: 2, ALREADY_SIGNALED: 3,
      fenceSync: () => ({ frame }), clientWaitSync: (sync) => (!inFrame || sync.frame < frame ? 3 : 2), deleteSync() {},
    }),
  });
  const query = gl.getProgramParameter, asked = { links: 0, targets: 0, made: 0 }, status = gl.checkFramebufferStatus, make = gl.createFramebuffer;
  gl.getProgramParameter = (p, key) => { if (key === 0x91B1) return !p.isSlow || !at.slow; if (key === gl.LINK_STATUS) { asked.links++; if (refuses === true || (refuses && refuses.test(p.tag))) return false; } return query(p, key); };
  gl.checkFramebufferStatus = (...a) => { asked.targets++; return floats || ![gl.RG32F, gl.RGBA32F].includes(kinds.get(laidOn.get(onto))) ? status(...a) : gl.FRAMEBUFFER_UNSUPPORTED; };
  const kinds = new Map(), laidOn = new Map(), bind = gl.bindTexture, fill = gl.texImage2D, lay = gl.framebufferTexture2D;
  let filled = null;
  gl.bindTexture = (target, tex) => { filled = tex; bind(target, tex); };
  gl.texImage2D = (...a) => { kinds.set(filled, a[2]); fill(...a); };
  gl.framebufferTexture2D = (...a) => { if (a[1] === gl.COLOR_ATTACHMENT0) laidOn.set(onto, a[3]); lay(...a); };
  gl.createFramebuffer = (...a) => { asked.made++; return make(...a); };
  const link = gl.linkProgram, linked = [];
  gl.linkProgram = (p) => { p.isSlow = at.slow; linked.push(p.tag); return link(p); };
  // (how much of the pressure's far part each step of the flow is given)
  const far = [], use = gl.useProgram;
  let prog = null, gain = 0;
  gl.useProgram = (p) => { prog = p; use(p); };
  const setFloat = gl.uniform1f;
  gl.uniform1f = (at_, x) => { if (at_?.name === 'uFarGain') gain = x; setFloat(at_, x); };
  const draw = gl.drawArrays;
  gl.drawArrays = (...a) => { if (!onto) painted++; if (/GRAD_SUB/.test(prog?.tag)) far.push(gain); draw(...a); };
  // (whether a sheet of the ball is read by its table, or worked out at each pixel)
  const setInt = gl.uniform1i;
  let byTable = 0;
  gl.uniform1i = (at_, x) => { if (at_?.name === 'uUsePeirceLut') byTable = x; setInt(at_, x); };
  const canvas = mountCanvas(gl), watch = watchFirstDraws(gl), astray = watchViewports(gl);
  canvas.overlayCanvas.setAttribute = () => {};
  // (two engines listen for the card's context, the fluid's and the Ripples', and here their canvases are one)
  const heard = {};
  document.createElement('canvas').addEventListener = (type, fn) => { (heard[type] ||= []).push(fn); };
  // (the page is larger than the picture's budget: what is made before the first picture, at the page's size, is not what a drag draws in)
  canvas.overlayCanvas.width = 4 * W; canvas.overlayCanvas.height = 4 * H;
  const disc = {
    get zoom() { return at.zoom; }, get scaleE() { return 200 * at.zoom; }, Rpx: () => chartGeom(at.chart, W, H, 0, at.zoom)?.Rpx ?? 0.47 * H * at.zoom,
    rect: () => ({ width: W, height: H }), stop() {}, paintView: () => ({ W, H, targetPx: 20, originScale: 200 }),
  };
  const loop = createFluidLoop({
    canvas: canvas.overlayCanvas, stage2, asyncCompile: true, getModel: () => at.model, getPrintKind: () => at.print, getProgramme: () => at.programme, getChartKind: () => at.chart, isPrintPaused: () => at.stopped,
    getUhpAngle: () => 0, isDark: () => true, isShown2: () => at.shown || (at.figure && loop.isAwaited()), isToBeWorn: () => at.figure, isDecomposing: () => true, handNear: (what) => what === at.near, getDisc: () => disc, getRiemannView: () => at.riemann,
    getMotionShutter: () => 1, request(why) { at.asked.push(why); }, later() {}, cancelLater() {},
    onPaneOff() { if (!loop.isAwaited?.()) at.told.push('the pane is put away'); }, onArrive() { at.told.push('the picture is there'); },
  });
  const stand = (sig, chart) => {
    at.model = makeModel(parseSignature(sig)); at.chart = chart; at.zoom = 1;
    at.riemann = chart === 'riemann' ? [1, 0, 0, 0, 1, 0, 0, 0, 1] : null;
  };
  const pace = { openSec: 1 / 60, stepSec: 1 / 60 };
  return {
    at, loop, events, gl, far, stage: stage2.dataset,
    /** The surface, in its chart, with a law of colours where `tc` names one; and the pictures that are drawn before it, until the page says that it is ready. */
    async open(sig, chart, { tc = '', load = false, zoom = 1 } = {}) {
      stand(sig, chart);
      at.zoom = zoom;
      tcClear();
      if (tc) tcSet({ ...tcParse(tc), sig: tcSigOf(at.model) });
      if (load) loop.applyOnLoad(); else loop.ensureDomain(false);
      await shaderCompile.whenIdle();
    },
    /** Another surface, or another print on the same one, as the page puts it on; nothing is waited for. */
    put({ sig, chart, print = at.print }) {
      const was = at.print;
      at.print = print;
      if (!sig) { loop.applyOnPrintChange(print, was === 'jets'); return; }
      loop.resetOnLoad();
      stand(sig, chart);
      if (print === 'jets') loop.setJetsLook('glow', true);                   // (as an address does that names the print: page-load.js, takeFluid)
      loop.applyOnLoad();
    },
    /** The same piece in another chart. */
    turnTo(chart) { at.chart = chart; at.riemann = chart === 'riemann' ? [1, 0, 0, 0, 1, 0, 0, 0, 1] : null; },
    /** n frames, and what each asked of the card: draws on the canvas, programs begun, links and targets asked after, targets made, first draws, and passes astray (watchViewports). `move`: the hand's step in each. */
    frames(n, { move = false, playing = false, painting = false, zoom = null } = {}) {
      const out = [];
      watch.take();
      for (let i = 0; i < n; i++) {
        const was = events.programsCompiled;
        asked.links = asked.targets = asked.made = painted = linked.length = 0;
        frame++; inFrame = true;
        if (zoom) at.zoom = zoom;
        if (move) {
          if (at.riemann) at.riemann = mul3(STEP.S, at.riemann);
          else { at.model.st.view = mul3(STEP[at.model.kind], at.model.st.view); refresh(at.model); }
        }
        const drew = loop.stepAndRender(1 / 60, pace, move ? { movingTouch: !playing, playing } : painting ? { painting } : null);
        inFrame = false;
        out.push({ drew, painted, begun: events.programsCompiled - was, links: asked.links, targets: asked.targets, made: asked.made, byTable, linked: linked.splice(0), first: watch.take(), astray: astray.splice(0) });
      }
      return out;
    },
    ahead: () => watch.take(),
    /** The card's context is taken away, and another given. */
    lose() { for (const type of ['webglcontextlost', 'webglcontextrestored']) for (const fn of heard[type]) fn({ preventDefault() {} }); },
    shut: () => loop.wasShut(),
    restore() { tcClear(); resetFlags(); setKnobs(Object.fromEntries(Object.keys(tierPreset(0)).map((name) => [name, null]))); canvas.restore(); if (phone) delete globalThis.screen; },
  };
}
/**
 * No frame of a running picture draws with anything for the first time, begins two programs or asks after more than `links` links;
 * and it asks a target's status only as the picture stands, or as `targets` allows. `window`: the picture is drawn with a window of finer ink, whose
 * programs are made beside the frames: each is drawn with first in a corner of a small picture, one in a frame. As the picture stands (`still`) so is
 * what a slider will draw with. And each pass goes through a viewport of its own picture's size.
 */
function holds(name, frames, { window = false, still = false, links: mostLinks = 1, targets: mostTargets = 0 } = {}) {
  frames.forEach(({ drew, painted, begun, links, targets, first, astray }, i) => {
    const at = `${name}, frame ${i}: `, told = first.map(({ prog, into }) => `${prog.tag} into ${into}`).join(', ');
    assert.ok(drew, at + 'is drawn');
    assert.deepEqual(astray, [], at + 'a pass goes through the viewport of another picture');
    assert.equal(painted, 1, at + `lays ${painted} pictures on the canvas`);     // (the painted scene, with its glow)
    assert.ok(begun <= 1, at + `begins ${begun} programs`);
    assert.ok(links <= mostLinks, at + `asks after ${links} links`);
    assert.ok(still || targets <= mostTargets, at + `asks after ${targets} targets`);
    if (!window && !still) assert.equal(first.length, 0, at + `draws for the first time with ${first.length}: ${told}`);
    assert.ok(first.length <= 1 && first.every(({ clipped }) => clipped), at + `draws for the first time with ${first.length}, in the picture: ${told}`);
  });
}

/** One of each kind of picture that the page draws the Jets in. (`window`: it has the window of finer ink at zoom 1 already.) */
const PICTURES = [
  ['*642', 'disc'], ['3333', 'disc'], ['*642', 'disc', { tc: 'c2.0.0.1_t2.0.0.1' }], ['2223', 'uhp', { window: true }], ['732', 'klein'], ['3333', 'band', { window: true }],
  ['*23∞', 'disc'], ['23∞', 'uhp', { window: true }],
  ['*632', 'plane'], ['632', 'plane'], ['442', 'plane', { tc: 'c4.1.2.3' }], ['*442', 'riemann', { window: true }], ['2222', 'proj'], ['∞×', 'ring'],
  ['*532', 'globe'], ['532', 'stereo'], ['332', 'stereo', { tc: 'c3.1.1' }], ['1', 'lambert'],
];

for (const khr of [true, false]) {
  test(`the first picture of the Jets has what the frames after it draw with${khr ? '' : ', also where the card does not say when a program is linked'}`, async () => {
    for (const [sig, chart, opts] of PICTURES) {
      const v = visit({ khr }), name = `${sig} in ${chart} ${opts?.tc || ''}`, how = { window: !!opts?.window };
      try {
        await v.open(sig, chart, { ...opts, load: true });
        const early = v.ahead().filter(({ clipped }) => !clipped).map(({ prog, into }) => `${prog.tag} into ${into}`);
        assert.deepEqual(early, [], name + ': before the first picture too, a program is drawn with first in a corner of a small one');
        holds(name + ' at rest', v.frames(6), { ...how, still: true });
        holds(name + ' under Play', v.frames(6, { move: true, playing: true }), how);
        assert.ok(v.shut(), name + ' is exposed under Play');
        holds(name + ' under a hand', v.frames(6, { move: true }), how);
        assert.ok(v.shut(), name + ' is exposed under a hand');
        holds(name + ' at rest again', v.frames(3), { ...how, still: true });
        // (Firefox links in the thread that shows the picture. Until Wed 23 Dec 2026 the programs of a zoom window were linked in one
        //  frame a tenth of a second after the first picture, 0.7 to 2.6 s on a desk, for a zoom that might never come)
        if (chart === 'riemann') v.frames(20);              // (the sheet of a sphere, for it has turned)
        if (!khr && !(how.window && chart === 'uhp')) assert.equal(v.frames(30).reduce((n, { begun }) => n + begun, 0), 0, name + ': nothing is made for later');
      } finally { v.restore(); }
    }
  });
}

/** What the pictures are drawn with from here on, each program with the kind of picture it paints; but not what is drawn ahead of them, in a corner of one pixel. */
function watchUse(gl) {
  const used = new Set(), formats = new Map(), targets = new Map(), over = (name, tell) => { const was = gl[name]; gl[name] = (...a) => { tell(...a); return was(...a); }; };
  let prog = null, tex = null, fbo = null, clipped = false, isOne = false;
  over('useProgram', (p) => { prog = p; }); over('bindTexture', (_target, t) => { tex = t; }); over('texImage2D', (_target, _level, internal) => { formats.set(tex, internal); });
  over('bindFramebuffer', (_target, f) => { fbo = f; }); over('framebufferTexture2D', (_target, at, _kind, t) => { if (at === gl.COLOR_ATTACHMENT0) targets.set(fbo, t); });
  over('scissor', (_x, _y, w, h) => { isOne = w === 1 && h === 1; });
  over('enable', (what) => { if (what === gl.SCISSOR_TEST) clipped = true; }); over('disable', (what) => { if (what === gl.SCISSOR_TEST) clipped = false; });
  over('drawArrays', () => { if (!(clipped && isOne)) used.add(whatOf(prog, fbo ? formats.get(targets.get(fbo)) : 'canvas')); });
  return used;
}
/** A program and a kind of picture in words: by its text's name, or by what it is told first. */
const whatOf = (prog, into) => `${prog.tag === 'unknown' ? prog.uniforms.slice(0, 4).join(' ') : prog.tag} into ${into}`;

// (Wed 30 Dec 2026: ten first visits from iPhones in seven days, each with a second and more before its first picture. The list went by the kind of the piece alone. Before that day this said, of the Jets of ∗642 with an offset: CURL_FS, SYNC_VEL_FS, the hand's table in two kinds of picture and its pull;
//  of 23∞ the places of a surface without cusps; of ∗238c, which keeps no places, the two dearest programs of all)
test('the first picture waits for nothing that it is not drawn with: what is drawn with ahead of it is at work in that very picture, or within the second after it, in the Jets and in the Fluid, on every kind of piece and chart, whatever the assignment', async () => {
  const views = [...PICTURES.filter(([sig]) => makeModel(parseSignature(sig)).kind !== 'S'), ['*642', 'disc', { tc: 't2.0.0.1' }], ['3333', 'disc', { tc: 't3.1.0.0' }], ['3333', 'disc', { tc: 'c3.1.1.1' }], ['632', 'plane', { tc: 't6.1.2' }], ['*238c', 'disc'], ['222f', 'disc'], ['ff', 'ring'], ['*642', 'disc', { tc: 't2.r0.r0.r0' }], ['*442', 'plane', { tc: 'c2.1.0.0_t2.r0.0.0' }]], said = [];
  for (const print of ['jets', 'fluid']) for (const [sig, chart, opts] of views) {
    const v = visit(), used = watchUse(v.gl), isTurned = /r0/.test(opts?.tc) && print === 'jets';
    v.gl.LINEAR_MIPMAP_LINEAR = 0x2703;                                             // (the light of the ink has coarser copies: fluid-display-mip.js)
    try {
      v.at.print = print;
      await v.open(sig, chart, { ...opts, load: true });
      const ahead = v.ahead().map(({ prog, into }) => whatOf(prog, into));
      v.frames(1);
      const now = ahead.filter((what) => !used.has(what));
      v.frames(40);
      // (what only a motion is drawn with, or what brings the fluid over to another piece or grid, is ahead of it on a card like this one, that is known to link beside its line: ofMotion. Of a time reversal the first step asks for the whole film, and the solve waits for it. And a cusp's own fluid is pushed by jets alone, and in the Fluid the sparks fly from under a finger, which may be down as the picture comes)
      const never = ahead.filter((what) => !used.has(what) && !/^(FLOW_|chart |REMAP_FS|SYNC_DYE_FS|DISPLAY_(E|H_FAST)_FS into 35907)/.test(what) && !(isTurned && /^film |uFoldSim uHasFoldSim/.test(what)) && !(print === 'fluid' && /uYRange|^uState |uSpark| $/.test(what.split(' into ')[0] + (/^ into/.test(what) ? ' ' : ''))));
      said.push([`${sig} in ${chart} ${opts?.tc || ''}, ${print}`, never, ahead.length > 15 && now.length < ahead.length && v.loop.stats().sparks.on]);
    } finally { v.restore(); }
  }
  assert.deepEqual(said, said.map(([name]) => [name, [], true]));
});

/**
 * Which of the display's programs the pictures are drawn with from here on, and which are drawn with ahead of them, in a corner of one pixel: `short`, whose text is told what there is not in a plain picture (src/fluid-display-plain.js), or `whole`.
 */
function watchDisplay(gl) {
  const NAMES = { BAKE_DISPLAY_UV_FS: 'places', DISPLAY_CACHED_H_FS: 'at rest', DISPLAY_H_FAST_FS: 'for the shutter', DISPLAY_E_FS: 'flat' }, used = new Set(), ahead = [];
  const over = (name, tell) => { const was = gl[name]; gl[name] = (...a) => { tell(...a); return was(...a); }; };
  let prog = null, clipped = false, isOne = false;
  over('useProgram', (p) => { prog = p; }); over('scissor', (_x, _y, w, h) => { isOne = w === 1 && h === 1; });
  over('enable', (what) => { if (what === gl.SCISSOR_TEST) clipped = true; }); over('disable', (what) => { if (what === gl.SCISSOR_TEST) clipped = false; });
  over('drawArrays', () => {
    if (!NAMES[prog.tag] || !(prog.facts?.has('uTaps') || !/FAST|_E_/.test(prog.tag))) return;                              // (not the one that takes several moments)
    const what = `${NAMES[prog.tag]}, ${prog.facts?.has('uCuspCount') || prog.facts?.has('uChildDyeRes') ? 'short' : 'whole'}`;
    if (clipped && isOne) ahead.push(what); else used.add(what);
  });
  return { sofar: () => ahead, take() { const now = { used: [...used].sort(), ahead: ahead.splice(0) }; used.clear(); return now; } };
}
const isWhole = (what) => what.endsWith('whole');

// (until Wed 30 Dec 2026 the first picture of every surface waited for the whole texts: 0.21 s of first draws on an M4 for the opening's, and 0.17 s more in the picture after a second)
test('a visitor\'s first pictures of a surface without cusps, funnels and inks that go over its walls, not zoomed into, are drawn by the display\'s short texts, at rest, under a hand and under Play; the whole ones are linked, and nobody draws with them. A surface or a view that asks for more has the whole ones, and no short one is made for it', async () => {
  const PLAIN = [['*642', 'disc'], ['3333', 'disc'], ['732', 'klein'], ['*832', 'uhp'], ['*642', 'equi'], ['*642', 'disc', { tc: 'c2.0.0.1' }], ['*642', 'disc', { tc: 't2.0.0.1' }], ['3333', 'disc', { tc: 'c3.1.1.1' }], ['632', 'plane'], ['*442', 'plane'], ['442', 'plane', { tc: 'c4.1.2.3' }], ['22∞', 'plane'], ['5•', 'plane']];
  // (3333 has a window of finer ink there as it opens: opensWithWindow, src/fluid-display-hyp-child.js. So has Riemann's sphere, and a flat surface that opens in another chart than the plane is given the whole text)
  const MORE = [['23∞', 'disc'], ['*23∞', 'uhp'], ['222f', 'disc'], ['ff', 'ring'], ['*238c', 'disc'], ['ooo', 'disc', { tc: 'c2.1.0.0.0.0' }], ['*642', 'disc', { tc: 't2.r0.r0.r0' }], ['*642', 'disc', { zoom: 1.5 }], ['3333', 'uhp'], ['3333', 'band'], ['*442', 'riemann'], ['2222', 'proj'], ['∞×', 'ring'], ['632', 'plane', { zoom: 1.5 }]];
  for (const [views, isShort] of [[PLAIN, true], [MORE, false]]) for (const print of ['jets', 'fluid']) for (const [sig, chart, opts = {}] of views) {
    if (print === 'fluid' && /r0/.test(opts.tc)) continue;                                                                 // (the Jets alone run backwards)
    const v = visit(), seen = watchDisplay(v.gl), name = `${sig} in ${chart} ${opts.tc || ''} ${opts.zoom || ''}, ${print}`;
    try {
      v.at.print = print;
      await v.open(sig, chart, { ...opts, load: true });
      v.frames(90); v.frames(8, { move: true }); v.frames(4); v.frames(8, { move: true, playing: true }); v.frames(40);
      const { used, ahead } = seen.take(), odd = (what) => isWhole(what) === isShort;
      assert.deepEqual([used.filter(odd), ahead.filter(odd), used.length > 0, v.events.refused], [[], [], true, []], `${name}: ${used.join('; ')} | ahead: ${ahead.join('; ')}`);
    } finally { v.restore(); }
  }
});

test('who zooms into a plain picture has the whole texts drawn with once the hand is off it, one in a picture, and the window and the slope of the ink with them; until then the picture goes on by the short ones. In the Fluid too, and under Play', async () => {
  const H = ['at rest, whole', 'for the shutter, whole'], E = ['flat, whole', 'flat, whole'];
  for (const [sig, chart, kinds, { print = 'jets', playing = false } = {}] of [['*642', 'disc', H], ['732', 'klein', H], ['632', 'plane', E], ['*642', 'disc', H, { playing: true }], ['632', 'plane', E, { playing: true }], ['*642', 'disc', H, { print: 'fluid' }], ['632', 'plane', E, { print: 'fluid' }]]) {
    const v = visit(), seen = watchDisplay(v.gl), name = `${sig} in ${chart}, ${print}${playing ? ' under Play' : ''}`, how = playing ? { move: true, playing: true } : {};
    try {
      v.at.print = print;
      await v.open(sig, chart, { load: true });
      v.frames(90); seen.take();
      for (let i = 1; i <= 30; i++) holds(`${name}, picture ${i} of a zoom`, v.frames(1, { move: true, zoom: 1.12 ** i }), { window: true });
      const under = seen.take();
      assert.deepEqual([under.used.filter(isWhole), under.ahead.filter(isWhole)], [[], []], `${name}: nothing of it comes under the hand`);
      // (for a moment after its last picture the loop goes on calling it a zoom, by the clock)
      await new Promise((ok) => setTimeout(ok, 500));
      const then = v.frames(80, how);
      holds(`${name}, the hand off it`, then, { still: true, window: true });
      const after = seen.take();
      assert.deepEqual(after.ahead.filter(isWhole).sort(), kinds, `${name}: each is drawn with ahead of its picture, once in each of its ways`);
      const { hypZoomActive, zoomActive } = v.loop.stats();
      assert.ok(hypZoomActive || zoomActive, `${name}: the window is open`);
      v.frames(6, { move: true });
      const { used } = seen.take();
      assert.ok(used.some((what) => /^(for the shutter|flat), whole$/.test(what)) && !used.some((what) => /^(for the shutter|flat), short$/.test(what)), `${name}, zoomed in under a hand: ${used.join('; ')}`);
      v.frames(4, { zoom: 1 }); await new Promise((ok) => setTimeout(ok, 500)); v.frames(80); seen.take();
      v.frames(6, { move: true }); v.frames(4);
      assert.deepEqual([seen.take().used.filter(isWhole), v.events.refused], [[], []], `${name}, zoomed out again: a plain picture once more`);
    } finally { v.restore(); }
  }
});

/** Another surface is put on, and how many pictures pass until it has its own: the one before stands meanwhile. (Its programs are made between two pictures.) */
async function pictureOf(v, put) {
  v.put(put);
  for (let n = 0; n < 60; n++) { if (v.frames(1)[0].drew) return n; await new Promise((ok) => setTimeout(ok, 0)); }
  return 60;
}
// (found by a reader before it went out, Thu 31 Dec 2026: a surface with cusps waited for the three whole texts and for the twenty links of its cusps' solver, behind which those stood, and the picture before stood for 1.6 to 2.3 s on a busy M4 in WebKit. Before there were short texts it stood for nothing)
test('the first surface with cusps after a plain one is there at once, drawn by the short texts without the inks of its cusps, until their solver and the whole texts are there, one first draw in a picture. One with funnels waits for the whole ones, unless the list of the surfaces was open before', async () => {
  const ALL = ['at rest, whole', 'for the shutter, whole', 'places, whole'];
  for (const print of ['jets', 'fluid']) for (const [sig, listed] of [['23∞', false], ['23∞', true], ['∗∞∞∞', false], ['ff', false], ['ff', true]]) {
    const v = visit(), seen = watchDisplay(v.gl), name = `${sig} in the ${print}${listed ? ', out of the list' : ''}`, isCusped = sig !== 'ff';
    try {
      v.at.print = print;
      await v.open('*642', 'disc', { load: true });
      v.frames(90); seen.take();
      if (listed) { v.at.near = 'surfaces'; holds(`${name}, a hand at it`, v.frames(40), { still: true, window: true }); v.at.near = ''; }
      const atList = seen.take().ahead.filter(isWhole).sort();
      assert.deepEqual(atList, listed ? ALL : [], name);
      const n = await pictureOf(v, { sig, chart: 'disc', print }), first = seen.take();
      assert.ok(isCusped || listed ? n === 0 : n > 0 && n < 30, `${name}: there after ${n} pictures`);
      assert.deepEqual([first.used.filter((what) => isWhole(what) === isCusped), first.ahead.filter(isWhole).sort()], [[], isCusped ? first.ahead.filter(isWhole).sort() : listed ? [] : ALL], `${name}, its first picture: ${first.used.join('; ')}`);
      await shaderCompile.whenIdle();
      holds(`${name}, then`, v.frames(20), { still: true, window: true });
      await shaderCompile.whenIdle();
      v.frames(20); v.frames(6, { move: true }); v.frames(40);
      const later = [...(isCusped ? first.ahead : []), ...seen.take().ahead].filter(isWhole).sort();
      if (isCusped && !listed) assert.deepEqual([...new Set(later)], ALL, `${name}: they come under it`);
      v.frames(6, { move: true }); v.frames(6);
      assert.deepEqual([seen.take().used, v.events.refused], [ALL, []], `${name}: and it is drawn by them then`);
    } finally { v.restore(); }
  }
});

// (found by a reader before it went out, Thu 31 Dec 2026: neither was begun until the hand was off the picture. Past 16 times there is none without them, and on the played card one that went there in a visit's first second stood for 24 pictures and a stand of 0.36 s with the hand on it)
test('a zoom in the first second of a visit has the whole texts linked while it goes on, one in a picture, and nothing is drawn with them under the hand', async () => {
  for (const [sig, chart, texts] of [['*642', 'disc', ['DISPLAY_CACHED_H_FS', 'DISPLAY_H_FAST_FS']], ['632', 'plane', ['DISPLAY_E_FS']]]) {
    const v = visit(), seen = watchDisplay(v.gl);
    try {
      await v.open(sig, chart, { load: true });
      v.frames(6); seen.take();
      const zoomed = Array.from({ length: 24 }, (_, i) => v.frames(1, { move: true, zoom: 1.12 ** (i + 1) })[0]), linked = zoomed.flatMap((one) => one.linked).filter((tag) => texts.includes(tag)), { ahead } = seen.take();
      assert.deepEqual([linked.sort(), zoomed.every(({ begun }) => begun <= 1), ahead.filter(isWhole)], [texts, true, []], sig);
    } finally { v.restore(); }
  }
});

test('a context that is given back under a picture that is zoomed into has the whole texts at once, and no short ones first', async () => {
  for (const [sig, chart] of [['*642', 'disc'], ['632', 'plane']]) {
    const v = visit(), seen = watchDisplay(v.gl), isShortOne = (what) => !isWhole(what);
    try {
      await v.open(sig, chart, { load: true });
      v.frames(70); v.frames(8, { move: true, zoom: 2 }); v.frames(4);
      v.lose(); seen.take();
      await shaderCompile.whenIdle();
      v.frames(90); v.frames(6, { move: true });
      const { used, ahead } = seen.take();
      assert.deepEqual([used.filter(isShortOne), ahead.filter(isShortOne), used.length > 0], [[], [], true], sig);
    } finally { v.restore(); }
  }
});

test('another chart of a flat surface that is up is drawn at once, by the short text, and nothing waits, nor is anything of the display made for a hand at the list of the charts. Riemann\'s sphere has a window of finer ink from the start: that comes some pictures on, with the whole text, one first draw in a picture. In the Jets and in the Fluid, whose brush is always at hand', async () => {
  for (const print of ['jets', 'fluid']) {
    const v = visit(), seen = watchDisplay(v.gl), window = () => v.loop.stats().zoomActive;
    try {
      v.at.print = print;
      await v.open('632', 'plane', { load: true });
      v.frames(90); seen.take();
      v.at.near = 'views';
      holds(`${print}, a hand at the list`, v.frames(40), { still: true, window: true });
      v.turnTo('proj');
      holds(`${print}, in the disc`, v.frames(6), { still: true, window: true });
      assert.deepEqual(seen.take(), { used: ['flat, short'], ahead: [] }, `${print}: a hand at the list, and in the disc`);
      v.turnTo('riemann');
      let n = 0;
      for (; n < 60 && !window(); n++) holds(`${print}, picture ${n} on Riemann's sphere`, v.frames(1), { still: true, window: true });
      assert.deepEqual([n < 20, seen.take().ahead.filter(isWhole), v.events.refused], [true, ['flat, whole', 'flat, whole'], []], `${print}: the window is open after ${n} pictures`);
      v.frames(4);
      assert.deepEqual(seen.take().used, ['flat, whole'], print);
    } finally { v.restore(); }
  }
});

// (the Waves came with main as this branch was read, Thu 31 Dec 2026, and have a renderer of their own as the Ripples have: whoever went to them out of Jets that were zoomed into had their stopped picture drawn on for ever)
test('a print with a renderer of its own is not drawn on for a text that the Jets before it had asked for', async () => {
  const v = visit();
  try {
    await v.open('*642', 'disc', { load: true });
    v.frames(6); v.frames(3, { move: true, zoom: 1.6 });
    const said = ['jets', 'waves', 'fields'].map((programme) => { v.at.programme = programme; v.loop.setNeedsRender(false); return v.loop.getNeedsRender(); });
    assert.deepEqual(said, [true, false, false]);
  } finally { v.restore(); }
});

test('a print that is stopped, and zoomed into, is drawn on until the display\'s whole text is there, and rests on a picture that is drawn by that. It never says that it runs, for a figure that wears it would throw its sharp pictures away. A flat one rests on the picture that it had: no window opens over a print that is stopped', async () => {
  for (const [sig, chart, by, nearer] of [['*642', 'disc', 'at rest, whole', 1.05], ['632', 'plane', 'flat, short', 1.2]]) {
    const v = visit(), seen = watchDisplay(v.gl);
    try {
      await v.open(sig, chart, { load: true });
      v.frames(90);
      v.at.stopped = true; v.frames(4);
      await new Promise((ok) => setTimeout(ok, 700));
      assert.ok(!v.loop.isRunning(), `${sig} rests`);
      for (let i = 1; i <= 12; i++) v.frames(1, { move: true, zoom: nearer ** i });
      await new Promise((ok) => setTimeout(ok, 500));
      seen.take(); v.at.asked = []; v.frames(1);
      let n = 0, runs = 0;
      for (; n < 200 && v.at.asked.includes('whole-text'); n++) { assert.ok(v.loop.getNeedsRender(), `${sig}, picture ${n}: the page draws the one that is asked for`); v.at.asked = []; v.frames(1); if (v.loop.isRunning()) runs++; }
      const last = seen.take();
      assert.ok(n > 0 && n < 200 && !runs, `${sig} is drawn for ${n} pictures more, and runs in ${runs}`);
      assert.ok(last.used.includes(by), `${sig}: ${last.used.join('; ')}`);
      v.frames(1);
      assert.deepEqual([seen.take().used, v.at.asked, v.loop.getNeedsRender()], [[by], [], false], `${sig} rests again`);
    } finally { v.restore(); }
  }
});

// (a fact that does not hold paints a wrong picture, and nothing else tells of it: a uniform that is written into a text is told to nobody. This card lists it all the same, and refuses the draw: _gl-mock.js)
test('no program of the display is ever told another value than its text has: over the surfaces, the charts, the assignments and both prints, zoomed in and out, from one surface to the next, and as a figure wears the ink', async () => {
  const walks = [
    [['*642', 'disc'], ['23∞', 'disc'], ['3333', 'klein'], ['222f', 'disc'], ['*238c', 'disc'], ['732', 'disc']], [['3333', 'uhp'], ['ff', 'ring'], ['*642', 'band'], ['*23∞', 'uhp'], ['o2', 'disc']],
    [['632', 'plane'], ['*442', 'riemann'], ['3333', 'disc'], ['442', 'plane'], ['2222', 'proj']], [['*442', 'plane'], ['5•', 'plane'], ['∞×', 'ring'], ['22∞', 'plane'], ['23∞', 'disc'], ['632', 'plane']], [['*532', 'globe'], ['*642', 'disc'], ['*442', 'plane']],
  ];
  for (const print of ['jets', 'fluid']) for (const [i, walk] of walks.entries()) for (const isWorn of [false, true]) {
    const v = visit(), name = `${print}, walk ${i}${isWorn ? ', worn' : ''}`;
    try {
      v.at.print = print;
      let isFirst = true;
      for (const [sig, chart] of walk) {
        await v.open(sig, chart, { load: isFirst }); isFirst = false;
        v.at.figure = isWorn;
        for (const zoom of [1, 1.3, 2.2, 7, 1]) { v.frames(3, { move: true, zoom }); v.frames(14); await shaderCompile.whenIdle(); v.frames(3, { move: true, playing: true }); }
        assert.deepEqual(v.events.refused, [], `${name}, ${sig} in ${chart}`);
      }
    } finally { v.restore(); }
  }
});

test('the hand on the flow has its programs behind the first picture, keeps the flow from the first step on all the same, and pulls when the part of the period has gone by, no later', async () => {
  for (const [sig, chart, tc] of [['*642', 'disc', 't2.0.0.1'], ['3333', 'disc', 't3.1.0.0'], ['*642', 'disc', 'c2.0.0.1_t2.0.0.1'], ['632', 'plane', 't6.1.2'], ['3333', 'disc', 'c3.1.1.1']]) {
    const v = visit(), name = `${sig} under ${tc}`, hand = () => v.loop.holdStats();
    try {
      await v.open(sig, chart, { tc, load: true });
      const isTime = /t\d/.test(tc), early = v.ahead().map(({ prog, into }) => whatOf(prog, into)).filter((what) => /^(SYNC_VEL_FS|uFoldSim uHasFoldSim|uVelocity uFoldSim uLut0)/.test(what));
      if (isTime) assert.deepEqual(early, [], `${name}: nothing of it is waited for`);
      // (with a hand at a list nothing comes unasked: each is asked for by a step)
      v.at.near = 'else';
      const { list, part } = v.loop.getDomain().tc.hold, soonest = part * Math.min(...list.map(({ parts }) => parts));
      v.frames(1);
      assert.equal(hand().kept, isTime ? 1 : 0, `${name}: a picture of the flow is kept in the first step`);
      for (let i = 0; i < 600 && !hand().pulls; i++) holds(`${name}, picture ${i}`, v.frames(1), { still: true, window: true });
      // (a step, and what a picture may be behind its beat)
      assert.ok(hand().pulls > 0 && hand().clock <= soonest + (isTime ? 0.06 : 0.2), `${name}: it pulls at ${hand().clock.toFixed(3)} s, and may at ${soonest.toFixed(3)}`);
    } finally { v.restore(); }
  }
});

// (each such picture was folded by displayHFastP straight into the one that is shown until Wed 30 Dec 2026, for which alone an M4 that was new to it built that program a second time, in 0.14 s)
test('a sharp picture of the hyperbolic plane is drawn from its places, also where it goes: at a step too short to be seen, and as it comes to rest; and the meter is told of one moment. A piece whose places are not kept is folded straight', async () => {
  const straight = 'DISPLAY_H_FAST_FS into 32856', shutter = 'DISPLAY_H_FAST_FS into 35907', places = /^BAKE_DISPLAY_UV_FS into /;
  for (const [sig, chart, opts] of [['*642', 'disc'], ['732', 'klein'], ['3333', 'band'], ['23∞', 'uhp'], ['*23∞', 'disc'], ['222f', 'disc'], ['ff', 'ring'], ['*642', 'disc', { tc: 'c2.0.0.1_t2.0.0.1' }], ['*238c', 'disc']]) {
    const isStraight = sig === '*238c', name = `${sig} in ${chart} ${opts?.tc || ''}`, is = STEP.H;
    const v = visit(), used = watchUse(v.gl), taps = () => v.loop.stats().flowTaps;
    try {
      await v.open(sig, chart, { ...opts, load: true });
      v.frames(3);
      STEP.H = [Math.cosh(1e-4), 0, Math.sinh(1e-4), 0, 1, 0, Math.sinh(1e-4), 0, Math.cosh(1e-4)];
      used.clear(); v.frames(4, { move: true });
      assert.deepEqual([[...used].some((what) => places.test(what)), used.has(straight), used.has(shutter), taps()?.effective ?? 1], [!isStraight, isStraight, false, 1], `${name}, a step of a tenth of a pixel`);
      STEP.H = is;
      used.clear(); v.frames(4, { move: true });
      assert.deepEqual([used.has(shutter), used.has(straight), taps().effective > 1], [true, false, true], `${name}: under a hand it is exposed`);
      used.clear(); v.frames(2);
      assert.deepEqual([used.has(straight), taps() ?? null], [isStraight, null], `${name}, as it comes to rest`);
    } finally { STEP.H = is; v.restore(); }
  }
});

test('a card that cannot draw into pictures of 32-bit floats keeps no places: there a sharp picture is folded straight, as it was, and has its program before it comes', async () => {
  for (const [sig, chart, opts] of [['*642', 'disc'], ['23∞', 'uhp'], ['*642', 'disc', { tc: 't2.0.0.1' }]]) {
    const v = visit({ floats: false }), used = watchUse(v.gl), name = `${sig} in ${chart} ${opts?.tc || ''}`, straight = 'DISPLAY_H_FAST_FS into 32856', places = /^(BAKE_DISPLAY_UV_FS|DISPLAY_CACHED_H_FS) into /;
    try {
      await v.open(sig, chart, { ...opts, load: true });
      const ahead = v.ahead().map(({ prog, into }) => whatOf(prog, into));
      holds(name, v.frames(6), { still: true, window: true });
      holds(name + ' under a hand', v.frames(6, { move: true }), { window: true });
      holds(name + ' at rest again', v.frames(6), { still: true, window: true });
      assert.deepEqual([ahead.includes(straight), used.has(straight), [...ahead, ...used].filter((what) => places.test(what))], [true, true, []], name);
    } finally { v.restore(); }
  }
});

test('another surface, or another print, that has a use for what no first picture before it had finds that made, and drawn with: ∗238c after ∗642, a surface without cusps after one with, the Fluid\'s swirl after the Jets', async () => {
  for (const [first, ...then] of [[['*642', 'disc'], ['*238c', 'disc'], ['3333', 'disc']], [['*238c', 'disc'], ['*642', 'disc'], ['23∞', 'disc']], [['23∞', 'disc'], ['3333', 'disc'], ['*238c', 'disc']], [['632', 'plane'], ['*238c', 'disc'], ['*642', 'disc']], [['23∞', 'uhp'], ['632', 'plane'], ['3333', 'disc']]]) {
    const v = visit();
    try {
      await v.open(...first, { load: true });
      holds(`${first[0]} first`, v.frames(3), { still: true });
      for (const [sig, chart] of then) {
        await v.open(sig, chart);
        holds(`${sig} after ${first[0]}`, v.frames(6), { still: true, window: true });
        holds(`${sig} after ${first[0]} under a hand`, v.frames(6, { move: true }), { window: true });
      }
    } finally { v.restore(); }
  }
  for (const [sig, chart] of [['*642', 'disc'], ['442', 'plane']]) for (const [from, to] of [['jets', 'fluid'], ['fluid', 'jets']]) {
    const v = visit(), used = watchUse(v.gl), name = `${sig}, ${from} to ${to}`;
    try {
      v.at.print = from;
      await v.open(sig, chart, { load: true });
      v.frames(4);
      v.put({ print: to });
      holds(name + ', at once', v.frames(2), { still: true, window: true });
      await shaderCompile.whenIdle();
      const after = []; for (let i = 0; i < 12; i++) { after.push(...v.frames(4)); await shaderCompile.whenIdle(); }
      holds(name, after, { still: true, window: true });
      assert.equal([...used].some((what) => what.startsWith('CURL_FS')), true, `${name}: its swirl`);
    } finally { v.restore(); }
  }
});

// (Wed 30 Dec 2026, found by a reader before it went out. The programs were all there, so the engine called itself ready, and stepped the piece on the walls and the grids of the one before: what the far part of the pressure keeps of its piece was wrong for as long as that was up)
test('a piece that waits for first draws alone is not stepped before it is laid out, and what stood before stands until then: ∗238c after another', async () => {
  for (const [first, then] of [['*642', '*238c'], ['23∞', '*238c'], ['3333', '*238c']]) {
    const v = visit(), name = `${then} after ${first}`, steps = () => v.loop.stats().stepCount;
    try {
      await v.open(first, 'disc', { load: true });
      v.frames(3);
      const was = steps();
      v.put({ sig: then, chart: 'disc' });
      assert.deepEqual([v.frames(4).map(({ drew, painted }) => [drew, painted]), steps() - was], [Array(4).fill([false, 0]), 0], `${name}: no step and no picture`);
      assert.equal(v.loop.gl.isShadersReady(), false, `${name}: it is not ready`);
      await shaderCompile.whenIdle();
      holds(name, v.frames(6), { still: true, window: true });
      assert.ok(steps() > was, `${name}: it runs then`);
    } finally { v.restore(); }
  }
});

// (for an evening, Wed 30 Dec 2026, the Jets stood until the swirl was made, and the splats that the Fluid begins with were let go of when it was laid out then: another picture than at a later press, half as bright again)
test('the Fluid pressed out of the Jets is there in the next picture, with all the ink that it begins with, and has its swirl some pictures on', async () => {
  for (const [sig, chart] of [['*642', 'disc'], ['23∞', 'uhp'], ['442', 'plane']]) {
    const v = visit(), used = watchUse(v.gl), name = `${sig} in ${chart}`, isTurned = () => [...used].some((what) => what.startsWith('CURL_FS')), laid = [];
    try {
      await v.open(sig, chart, { load: true });
      v.frames(3);
      const early = v.ahead().some(({ prog }) => prog.tag === 'CURL_FS');
      for (const at of ['at once', 'a second time']) {
        used.clear();
        v.put({ print: 'fluid' });
        const [one] = v.frames(1);
        holds(`${name}, ${at}`, [one], { still: true, window: true });
        assert.ok(!one.linked.includes('CURL_FS'), `${name}, ${at}: that picture does not stand behind its link`);
        laid.push([isTurned(), v.loop.stats().ink.listed]);
        for (let i = 0; i < 12; i++) { v.frames(6); await shaderCompile.whenIdle(); }
        assert.ok(isTurned(), `${name}, ${at}: its swirl`);
        v.put({ print: 'jets' });
        v.frames(6);
      }
      const [, [, ink]] = laid;
      assert.ok(ink > 0, name);
      assert.deepEqual([early, laid], [false, [[false, ink], [true, ink]]], name);
    } finally { v.restore(); }
  }
});

test('a surface without cusps after one with is there in the next picture: its places go where the others went, until the program that finds them has been drawn with into a picture of their own kind', async () => {
  for (const [sig, chart] of [['23∞', 'disc'], ['*23∞', 'uhp']]) {
    const v = visit(), used = watchUse(v.gl), name = `3333 after ${sig} in ${chart}`, into = () => ['RGBA32F', 'RG32F'].filter((kind) => used.has(`BAKE_DISPLAY_UV_FS into ${v.gl[kind]}`));
    try {
      await v.open(sig, chart, { load: true });
      v.frames(3);
      used.clear();
      v.put({ sig: '3333', chart });
      const [one] = v.frames(1);
      holds(name, [one], { still: true, window: true });
      assert.deepEqual([into(), one.first.filter(({ prog }) => prog.tag === 'BAKE_DISPLAY_UV_FS')], [['RGBA32F'], []], name);
      for (let i = 0; i < 30; i++) { holds(name, v.frames(4), { still: true, window: true }); await shaderCompile.whenIdle(); }
      used.clear();
      v.frames(1, { move: true }); v.frames(2);
      assert.deepEqual(into(), ['RG32F'], `${name}, later`);
    } finally { v.restore(); }
  }
});

test('on a card in its line, where all that comes behind the first picture would hold the ones after it, the places of a piece with cusps have both their kinds with it', () => {
  const draws = (sparesFirst, piece) => firstDrawsOf({ gl: {}, displayUvFmt: 'plain', displayUvCuspFmt: 'wide', sparesFirst: () => sparesFirst }, [['', '', { into: 'uv uvCusps' }]], { piece })(0, null).length;
  assert.deepEqual([[true, { cusps: [1] }], [false, { cusps: [1] }], [true, { cusps: [] }], [false, null]].map((of) => draws(...of)), [1, 2, 1, 1]);
});

// (its brush is at hand all the time, so it has none of the steps by which the others get what is left: fluid-gl-render.js, finishTwoDRender)
test('the Fluid has what gives a flow its symmetries again after a slider once the scissors are on, and not before', async () => {
  for (const [sig, chart] of [['*642', 'disc'], ['23∞', 'uhp'], ['632', 'plane']]) {
    const v = visit(), name = `${sig} in ${chart}`, isOfIt = ({ prog }) => prog.tag === 'SYNC_VEL_FS';
    try {
      v.at.print = 'fluid';
      await v.open(sig, chart, { load: true });
      const early = v.ahead().some(isOfIt) || v.frames(90, { painting: true }).some(({ first }) => first.some(isOfIt));
      v.at.near = 'sliders';
      const rows = v.frames(60, { painting: true });
      assert.deepEqual([early, rows.some(({ first }) => first.some(isOfIt))], [false, true], name);
      holds(name, rows, { still: true, window: true });
    } finally { v.restore(); }
  }
});

// (Mon 28 Dec 2026, QUEUE.md, item 50. A first draw takes as long as what the card has to build for it. Of the 1.6 s of the four programs that a visit opens with on the hyperbolic plane, on an M4 that had never
// seen them, one second went into the moments of an exposure that another program makes, the eddies of a second scale that the page does not have, and a way to read light of which the card has no need)
test('the display\'s programs are given to the card without what no picture of the page asks of them, and none that takes several moments in its one pass is made', async () => {
  const display = new Set(['DISPLAY_H_FS', 'DISPLAY_H_FAST_FS', 'DISPLAY_E_FS'].map((name) => FLUID_SHADERS[name])), eddies = /uniform float (uMsCascade|uCascadeAmp);/, given = [];
  for (const [sig, chart, opts] of PICTURES) {
    const v = visit(), name = `${sig} in ${chart} ${opts?.tc || ''}`, { shaderSource } = v.gl;
    given.length = 0;
    v.gl.shaderSource = (shader, text) => { given.push(text); shaderSource(shader, text); };
    try {
      await v.open(sig, chart, { ...opts, load: true });
      v.frames(6); v.frames(12, { move: true, playing: true }); v.frames(12, { move: true }); v.frames(40);
      v.frames(12, { zoom: 6, move: true }); v.frames(12);
      const shown = given.filter((text) => display.has(wholeText(text)));
      assert.ok(given.length > 20, name);
      assert.deepEqual(given.filter((text) => eddies.test(text)).map((text) => text.length), [], `${name}: none has the eddies`);
      assert.deepEqual(shown.filter((text) => !/const int uTaps = 0;/.test(text)).length, 0, `${name}: the display shows one place to a pixel`);
      assert.ok(given.every((text) => !/uniform float uSrcLinear;/.test(text) || !text.includes('uTapsMat')), `${name}: and the shutter's passes read light as the card keeps it`);
    } finally { v.restore(); }
  }
});

test('a step that no passes of a shutter can take, for the card refuses their program, is exposed by the display all the same; until that is there it is drawn sharp, and at no moment two programs are begun for it', async () => {
  for (const [sig, chart, refuses] of [['2222', 'proj', /^chart shut/], ['632', 'plane', /FLOW_PLANE_FAST_FS/]]) {
    const v = visit({ refuses }), name = `${sig} in ${chart}`, moments = () => v.loop.stats().flowTaps?.effective;
    try {
      await v.open(sig, chart, { load: true });
      v.frames(3);
      const seen = [], most = [];
      for (let i = 0; i < 24; i++) { const [{ begun }] = v.frames(1, { move: true }); seen.push(moments()); most.push(begun); }
      assert.ok(seen[0] === 1 && seen.at(-1) > 1 && seen.every((n, i) => !i || n >= seen[i - 1]), `${name}: ${seen}`);
      assert.ok(Math.max(...most) <= 1, `${name}: ${most}`);
    } finally { v.restore(); }
  }
});

test('the first step of the Jets has the far part of the pressure: its programs are made with those of the first picture', async () => {
  // (made later, the flow would run without it for some steps, and it would come in by degrees after them)
  for (const [sig, chart] of [['442', 'plane'], ['22i', 'plane'], ['*642', 'disc'], ['23i', 'uhp'], ['532', 'globe']]) {
    const v = visit();
    try {
      await v.open(sig, chart, { load: true });
      v.frames(6);
      const draws = (which) => [...v.events.drawsByTag].reduce((n, [tag, k]) => n + (which.test(tag) ? k : 0), 0), far = draws(/^far (farE|farH|ballFar)/), steps = draws(/GRAD_SUB/);
      assert.ok(steps > 3, `${sig}: ${steps} steps`);
      assert.equal(far, steps, `${sig} in ${chart}: the far part was laid in ${far} of ${steps} steps`);
    } finally { v.restore(); }
  }
});

test('a print that is stopped, put on after the Fluid, waits for the far part of the pressure: each step of its first picture has all of it', async () => {
  // Read in the code on Sat 26 Dec 2026: such a print runs its 72 steps and then stands for good. The programs were begun by the first of them, so 8 to 64 of
  // the 72 had a far part, and the same view opened by its address was another picture.
  for (const slow of [0, 12]) for (const [sig, chart] of [['*442', 'plane'], ['*642', 'disc'], ['432', 'globe']]) {
    const v = visit(), name = `${sig}, on a card that takes ${slow} pictures to make them`;
    try {
      v.at.print = 'fluid'; v.at.stopped = true;
      await v.open(sig, chart, { load: true });
      v.frames(8);
      v.far.length = 0;
      v.at.slow = slow > 0;
      v.put({ print: 'jets' });
      if (slow) { v.frames(slow); assert.equal(v.far.length, 0, `${name}: it waits`); v.at.slow = false; }
      v.frames(120);
      const steps = v.far.length, all = Math.max(...v.far);
      assert.ok(steps >= 72 && all > 0, `${name}: ${steps} steps`);
      assert.equal(v.far.filter((x) => x === all).length, steps, `${name}: so many of its steps have all of it`);
      assert.equal(v.loop.isRunning(), false, `${name} is done`);
      // (one that runs waits for nothing: the far part comes in by degrees)
    } finally { v.restore(); }
  }
});

test('a change between the plane and the hyperbolic plane under Play begins two programs in its own frame at most, and the far part of the pressure comes after it', async () => {
  for (const [[a, inA], [b, inB]] of [[['632', 'plane'], ['3333', 'disc']], [['3333', 'disc'], ['632', 'plane']]]) {
    const v = visit(), name = `${a} to ${b}`;
    try {
      await v.open(a, inA, { load: true });
      v.frames(150, { move: true, playing: true });
      const was = v.events.programsCompiled;
      v.put({ sig: b, chart: inB });
      const begun = v.events.programsCompiled - was;
      assert.ok(begun <= 2, `${name}: ${begun} programs`);
      await shaderCompile.whenIdle();
      v.far.length = 0;
      for (const { begun: more } of v.frames(80, { move: true, playing: true })) assert.ok(more <= 1, `${name}: ${more} programs in a frame of the running picture`);
      const all = Math.max(...v.far);
      assert.ok(all > 0 && v.far.slice(-20).every((x) => x === all), `${name}: at the end each step has all of the far part`);
      assert.ok(v.far.every((x, i) => !i || x >= v.far[i - 1]), `${name}: it comes in by degrees`);
    } finally { v.restore(); }
  }
});

test('the first drag makes no target, and a step of the quality, down or up, draws with nothing that has not been drawn with', async () => {
  for (const [sig, chart, opts] of [['*642', 'disc'], ['*23∞', 'disc'], ['732', 'klein'], ['632', 'plane'], ['*442', 'riemann', { window: true }], ['*532', 'globe']]) {
    const v = visit(), how = { window: !!opts?.window };
    try {
      await v.open(sig, chart, { load: true });
      v.frames(8);
      const drag = v.frames(4, { move: true }).reduce((n, { made }) => n + made, 0);
      if (!how.window) assert.equal(drag, 0, `${sig} in ${chart}: the first drag makes ${drag} targets`);
      v.frames(20);                                        // (the sheet of a sphere that has turned comes as it rests: ofMotion, fluid-gl-compile.js)
      for (const tier of [1, 2, 0]) {
        setKnobs(tierPreset(tier));
        const name = `${sig} in ${chart} at level ${tier}`;
        holds(name + ' at rest', v.frames(5), { ...how, still: true });
        holds(name + ' under a hand', v.frames(5, { move: true }), how);
      }
    } finally { v.restore(); }
  }
});

test('another surface, in another geometry too, has it as well when it is shown; and one with cusps', async () => {
  const v = visit();
  try {
    await v.open('*642', 'disc', { load: true });
    holds('*642', v.frames(8), { still: true });
    for (const [sig, chart] of [['23∞', 'disc'], ['632', 'plane'], ['*532', 'globe'], ['*442', 'plane'], ['*832', 'klein'], ['*23∞', 'disc']]) {
      await v.open(sig, chart);
      // (the first with cusps has the display's whole texts made under it, beside the programs of the finer window)
      holds(sig + ' at rest', v.frames(6), { still: true, links: sig === '23∞' ? 2 : 1 });
      holds(sig + ' under Play', v.frames(6, { move: true, playing: true }));
      holds(sig + ' under a hand', v.frames(6, { move: true }));
    }
  } finally { v.restore(); }
});

test('a flat surface that has stood for a moment has begun all that the first hyperbolic one after it waits for', async () => {
  // (the light of the ink was on no list: from 2222 to oo the Jets waited for that one program, 0.3 s and more on a card that never saw
  //  it, however long the pillow had stood)
  for (const [sig, chart] of [['2222', 'plane'], ['*442', 'riemann'], ['∞×', 'ring']]) {
    const v = visit();
    try {
      await v.open(sig, chart, { load: true });
      v.frames(24);
      const was = v.events.programsCompiled;
      await v.open('oo', 'disc');
      assert.equal(v.events.programsCompiled - was, 0, `from ${sig} in ${chart} to oo: programs that are begun by the letter`);
      holds(`oo after ${sig}`, v.frames(6), { still: true });
    } finally { v.restore(); }
  }
});

// (it came unasked until Wed 30 Dec 2026, one in thirty pictures: each first draw of the program that carries the fluid over stood for 0.05 to 0.1 s on an M4 that was new to it, in visits that touched no slider)
test('what only a slider or a cut draws with is not made for a visit that touches neither; once a hand is at the scissors it is drawn with, one in a picture, and both find it there', async () => {
  const v = visit(), names = (list) => list.map(({ prog, into }) => `${prog.tag} into ${into}`);
  try {
    // (the fields are carried over to the piece as it now is, the pressure and the specks among them, and the ink is made whole again)
    const slid = /^(REMAP_FS|SYNC_DYE_FS)/, isOfIt = (tag) => slid.test(tag);
    await v.open('2345', 'disc', { load: true });
    const opened = names(v.ahead()).filter(isOfIt), stood = v.frames(270);
    assert.deepEqual([opened, names(stood.flatMap(({ first }) => first)).filter(isOfIt)], [[], []], 'neither before the first picture nor after it');
    assert.deepEqual(stood.flatMap(({ linked }) => linked).filter(isOfIt), ['REMAP_FS', 'SYNC_DYE_FS'], 'though they are linked, beside the card\'s line');
    holds('2345 at rest', stood, { still: true });
    assert.equal(v.loop.stats().owed ?? 0, 0, 'and whoever waits until all is there that a motion needs waits for none of it');
    v.at.near = 'piece';
    const near = v.frames(40), at = near.flatMap(({ first }, i) => (names(first).some(isOfIt) ? [i] : []));
    holds('2345, with a hand at the scissors', near, { still: true });
    assert.deepEqual(names(near.flatMap(({ first }) => first)).filter(isOfIt).sort(), ['REMAP_FS into 33325', 'REMAP_FS into 33327', 'REMAP_FS into 34836', 'REMAP_FS into 34842', 'SYNC_DYE_FS into 34842'].sort(), `each once, at the pictures ${at}`);
    assert.ok(at.at(-1) < 30, `within half a second: at the pictures ${at}`);
    v.at.near = '';
    const { model } = v.at;
    for (const [what, move] of [['cut', () => doCut(model, { f: 0 }, { f: 1 })], ['twisted', () => setTw(model, cutsOf(model)[0].id, 0.1)], ['twisted on', () => setTw(model, cutsOf(model)[0].id, 0.2)]]) {
      const before = v.loop.captureOldPicToDom();
      move();
      v.loop.ensureDomain(true, before);
      await new Promise((done) => setTimeout(done, 30));                      // (the piece under a slider is built between two frames)
      const first = names(v.frames(3).flatMap(({ first }) => first)), ofSliders = first.filter((name) => /^slide /.test(name));
      assert.deepEqual(first.filter((name) => !ofSliders.includes(name)), [], `2345 as it is ${what}`);
      // (with a cut come its sliders, and what a slider shows the surface with is made now, one draw in a picture; till then a piece goes over by one motion: fluid-slide-gl.js)
      if (what === 'cut') { const made = [...ofSliders, ...names(v.frames(40).flatMap(({ first }) => first))]; assert.deepEqual([...new Set(made.map((name) => name.split(' into')[0]))], ['slide over', 'slide window']); assert.equal(made.length, 3); } else assert.deepEqual(ofSliders, [], what);
    }
  } finally { v.restore(); }
});

test('what stood before another print, or a surface of another geometry, stands until the first picture is drawn', async () => {
  // (an address changes both at once. For as long as the programs were made, 0.3 to 3 s on a card that never saw them, the Jets stood
  //  there as a bare ground; main had them linked in half of that and stood still for the rest)
  const v = visit();
  try {
    v.at.print = 'weave';
    v.put({ sig: '3333', chart: 'disc' });
    assert.deepEqual([v.stage.print, v.loop.isAwaited()], ['weave', false]);
    for (const [what, put] of [['the Jets for the Weave', { print: 'jets' }], ['a flat surface', { sig: '632', chart: 'plane' }], ['a ball', { sig: '*532', chart: 'globe' }]]) {
      const stood = v.stage.print;
      v.at.told.length = 0; v.ahead();
      v.put(put);
      assert.deepEqual([v.loop.isAwaited(), v.stage.held], [true, '1'], what + ' has programs to be made');
      assert.deepEqual(v.frames(2).map(({ drew, painted }) => [drew, painted]), [[false, 0], [false, 0]], what);
      await shaderCompile.whenIdle();
      assert.deepEqual([v.stage.print, v.at.told], [stood, []], what + ': the programs are there, and no picture yet');
      if (stood === 'jets') assert.deepEqual(v.ahead().filter(({ into }) => into === 'canvas'), [], what + ': none is drawn with on the canvas that holds the picture');
      const [{ drew, painted }] = v.frames(1);
      assert.deepEqual([drew, painted, v.loop.isAwaited(), v.stage.held, v.stage.print], [true, 1, false, '0', 'jets'], what);
      assert.deepEqual(v.at.told, ['the pane is put away', 'the picture is there'], what + ': what stood before goes in the frame of the picture');
    }
    v.put({ sig: '2345', chart: 'disc' });
    assert.deepEqual([v.loop.isAwaited(), v.frames(1)[0].drew], [false, true], 'a surface whose programs are there is drawn at once');
  } finally { v.restore(); }
});

test('a print that is taken back before its picture, or that the card will not have, or that is put on out of sight, leaves nothing standing', async () => {
  for (const [sig, chart, refuses] of [['3333', 'disc', false], ['3333', 'disc', true], ['23∞', 'disc', true], ['632', 'plane', true], ['*532', 'globe', true]]) {
    const v = visit({ refuses });
    try {
      v.at.print = 'weave';
      v.put({ sig, chart });
      v.put({ print: 'jets' });
      assert.deepEqual([v.stage.print, v.loop.isAwaited()], ['weave', true], sig);
      if (refuses) { await shaderCompile.whenIdle(); assert.equal(v.frames(1)[0].drew, false, sig); } else v.put({ print: 'pebbles' });
      assert.deepEqual([v.stage.print, v.loop.isAwaited(), v.stage.held, v.loop.isActive()], [refuses ? 'jets' : 'pebbles', false, '0', refuses], sig);
      await shaderCompile.whenIdle();
    } finally { v.restore(); }
  }
  const v = visit();
  try {
    v.at.print = 'weave';
    v.put({ sig: '3333', chart: 'disc' });
    v.at.shown = false;
    v.put({ print: 'jets' });
    assert.deepEqual([v.stage.print, v.loop.isAwaited(), v.loop.apiSlice().fluid().awaited], ['jets', false, false], 'behind the Surface');
    v.at.shown = true;
    assert.equal(v.loop.apiSlice().fluid().awaited, true, 'in sight its picture is still to come');
    await shaderCompile.whenIdle();
    for (let i = 0; i < 200 && v.loop.state().compiling; i++) await new Promise((done) => setTimeout(done, 10));
    assert.deepEqual([v.frames(1)[0].drew, v.loop.apiSlice().fluid().awaited], [true, false]);
  } finally { v.at.shown = true; v.restore(); }
});

test('a figure that is still to come and will wear the print waits for the first picture too', async () => {
  // (it is made in steps, and until it stands the pattern is neither in sight nor worn: page-print.js, takeUp. A letter that came in those steps put a figure up
  //  without a picture, 24 Dec 2026)
  const v = visit();
  try {
    v.at.print = 'weave';
    v.put({ sig: '3333', chart: 'disc' });
    Object.assign(v.at, { shown: false, figure: true });
    for (const [what, put] of [['the Jets for the Weave', { print: 'jets' }], ['a flat surface', { sig: '632', chart: 'plane' }], ['a ball', { sig: '*532', chart: 'globe' }]]) {
      const stood = v.stage.print;
      v.put(put);
      assert.deepEqual([v.loop.isAwaited(), v.frames(1)[0].drew, v.stage.print], [true, false, stood], what);
      await shaderCompile.whenIdle();
      assert.deepEqual([v.frames(1)[0].drew, v.loop.isAwaited(), v.stage.print], [true, false, 'jets'], what + ': its picture is drawn, out of sight as it is');
    }
  } finally { v.at.shown = true; v.restore(); }
});

test('behind the Surface the programs are drawn with while the page stands still, or as soon as the pattern is painted', async () => {
  // (the Unfold and Zip play there, and until Wed 23 Dec 2026 nothing was drawn with first behind them: one that takes the card a
  //  second is a picture of theirs a second long)
  const wait = (ms) => new Promise((done) => setTimeout(done, ms)), frames = [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame];
  globalThis.requestAnimationFrame = () => 1; globalThis.cancelAnimationFrame = () => {};
  onClock(() => {});
  for (const rests of [true, false]) {
    const v = visit();
    try {
      v.at.shown = false;
      const plays = requestFrame(() => {});
      v.put({ sig: '632', chart: 'plane' });
      await wait(250);
      assert.deepEqual([v.events.programsCompiled > 15, v.loop.state().compiling, v.ahead().length], [true, true, 0], 'they are linked, and none is drawn with');
      assert.ok(!shaderCompile.getState().active, 'and the page does not say that it is at them for as long as it plays');
      if (rests) {
        cancelFrame(plays);
        await wait(250);
        assert.equal(v.ahead().length, 0, 'a quarter of a second is no rest: a hand comes back');
      } else v.at.shown = true;
      for (let i = 0; i < 200 && v.loop.state().compiling; i++) await wait(10);
      assert.ok(v.ahead().length > 15, 'they are drawn with');
      v.at.shown = true;
      cancelFrame(plays);
      holds(`632 after ${rests ? 'a rest' : 'a play'} of the Surface`, v.frames(4), { still: true });
    } finally { v.at.shown = true; v.restore(); }
  }
  onClock(null);
  [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame] = frames;
});

test('another chart of the same piece has what it draws with made beside the frames, and shows without it until then', async () => {
  for (const khr of [true, false]) {
    for (const [sig, ...charts] of [['632', 'plane', 'riemann', 'proj', 'plane', 'riemann'], ['*642', 'disc', 'klein', 'uhp', 'band', 'disc'], ['*532', 'globe', 'stereo', 'lambert', 'peirce', 'lee', 'mercator', 'globe']]) {
      const v = visit({ khr });
      try {
        await v.open(sig, charts[0], { load: true });
        v.frames(4);
        for (const [i, chart] of charts.slice(1).entries()) {
          v.turnTo(chart);
          const name = `${sig} from ${charts[i]} to ${chart}${khr ? '' : ', where the card does not say when a program is linked'}`, how = { window: true, links: 2 };
          holds(name + ' at rest', v.frames(12), { ...how, still: true });
          // (Riemann's sphere is still at them. The sheets of a turn, two, are made then, and asked after in the frame after that)
          const played = v.frames(40, { move: true, playing: true });
          holds(name + ' under Play', played, { ...how, targets: chart === 'riemann' ? 2 : 0 });
          assert.ok(played.filter(({ targets }) => targets).length <= 1, name + ' asks after its targets once');
          holds(name + ' under a hand', v.frames(6, { move: true }), how);
        }
      } finally { v.restore(); }
    }
  }
});

test('the table of Peirce\'s square, or of Lee\'s triangle, is made between two pictures, and none of the chart\'s frames waits for it: until it is there they work the map out', async () => {
  // (∗332 from Mercator's strip to Peirce's square lost 22 pictures on his iPad on Thu 24 Dec 2026: the chart's first frame linked the program, asked after the link and after the picture it draws into, and drew it)
  for (const khr of [true, false]) {
    for (const [chart, table] of [['peirce', 'Peirce\'s table'], ['lee', 'Lee\'s table']]) {
      const v = visit({ khr }), name = `*332 from Mercator's strip to ${chart}${khr ? '' : ', where the card does not say when a program is linked'}`, how = { window: true, links: 2 };
      try {
        await v.open('*332', 'mercator', { load: true });
        v.frames(4);
        v.turnTo(chart);
        v.ahead();
        const before = v.frames(6, { move: true });
        holds(name, before, how);
        assert.deepEqual([before.some((f) => f.byTable), before.some((f) => f.first.some(({ prog }) => prog.tag === table))], [false, false], name + ': its first frames have no table, and make none');
        await shaderCompile.whenIdle();
        assert.deepEqual(v.ahead().map(({ prog }) => prog.tag), [table], name + ': it is made after them');
        const then = v.frames(6, { move: true });
        holds(name + ' with its table', then, how);
        assert.ok(then.every((f) => f.byTable), name + ': and read from then on');
      } finally { v.restore(); }
    }
  }
});

test('what another view is drawn with is made whole while a hand is at the list of the views, or it is open: one program in a frame, one first draw at a time, and the press finds it there', async () => {
  // (∗642's list has no view that wants a program of its own. On a card that links in its line only what it has made before: test/card-programs.test.js, mayBeAhead)
  for (const [sig, from, ...charts] of [['632', 'plane', 'riemann', 'proj'], ['*442', 'proj', 'riemann', 'plane'], ['∞×', 'plane', 'ring', 'riemann'], ['*532', 'globe', 'peirce', 'lee', 'mercator']]) {
    const v = visit();
    try {
      await v.open(sig, from, { load: true });
      const idle = async (n) => { const all = []; for (let i = 0; i < n; i++) { all.push(...v.frames(2)); await shaderCompile.whenIdle(); } return all; };
      await idle(40);                                                                   // (what any piece has made at idle)
      const before = v.events.programsCompiled;
      holds(`${sig}, with no hand near`, await idle(20), { still: true, window: true });
      assert.equal(v.events.programsCompiled, before, `${sig}: nothing more is made for later`);
      v.at.near = 'views';
      v.ahead();
      holds(`${sig}, with a hand at the views`, await idle(40), { still: true, window: true });
      const made = v.events.programsCompiled - before;
      assert.ok(made > 0, `${sig}: something is made`);
      for (const chart of charts) {
        v.turnTo(chart);
        const pressed = v.frames(12), own = (tags) => tags.filter((tag) => /^chart |table$/.test(tag));   // (Riemann's sphere has a window of finer ink besides)
        holds(`${sig}, pressed into ${chart}`, pressed, { still: true, window: true });
        assert.deepEqual(own(pressed.flatMap((f) => [...f.linked, ...f.first.map(({ prog }) => prog.tag)])), [], `${sig} in ${chart}: what is begun there, or drawn with for the first time`);
        if (chart === 'peirce' || chart === 'lee') assert.ok(pressed.every((f) => f.byTable), `${chart}: read by its table from the first picture on`);
        await shaderCompile.whenIdle();
      }
    } finally { v.restore(); }
  }
});

test('an offset in time finds its programs made at idle; and where the card does not say when one is linked, has them made then, one in a frame', async () => {
  for (const khr of [true, false]) {
    for (const [sig, chart, tc] of [['3333', 'disc', 't3.1.0.0'], ['632', 'plane', 't6.1.2'], ['332', 'globe', 't3.1.2']]) {
      const v = visit({ khr }), name = `${sig} in ${chart}, ${tc} put on it${khr ? '' : ', where the card does not say when a program is linked'}`;
      try {
        await v.open(sig, chart, { load: true });
        v.frames(40);
        await v.open(sig, chart, { tc });
        const put = v.frames(40), begun = put.reduce((n, f) => n + f.begun, 0);
        holds(name, put, { window: true, still: true });
        assert.ok(khr ? begun === 0 : begun >= 1, name + ` begins ${begun} programs`);
      } finally { v.restore(); }
    }
  }
});

test('a zoom has its window made beside the frames, one program or one of its pictures in each', async () => {
  for (const khr of [true, false]) {
    for (const [sig, chart] of [['*642', 'disc'], ['632', 'plane'], ['*532', 'globe']]) {
      const v = visit({ khr }), name = `${sig} at zoom 4${khr ? '' : ', where the card does not say when a program is linked'}`;
      try {
        await v.open(sig, chart, { load: true });
        v.frames(3);
        const zooming = v.frames(4, { zoom: 4 });
        await new Promise((done) => setTimeout(done, 200));                   // (a zoom has come to rest when it has stood 160 ms)
        const zoomed = v.frames(60);
        // (one of the window's own programs, and one that the ball's engine makes at idle: both are linked by then, and nobody waits)
        holds(name + ' as it is zoomed', zooming, { window: true, links: 2 });
        holds(name, zoomed, { window: true, still: true, links: 2 });
        if (!khr) assert.ok(zooming.every(({ begun }) => !begun), name + ': nothing is made under the hand');
        assert.ok([...zooming, ...zoomed].reduce((n, { first }) => n + first.length, 0) >= 4, name + ' has a window of finer ink');
      } finally { v.restore(); }
    }
  }
});

test('the film of a time reversal is drawn whole in the frames that make a window\'s pictures', async () => {
  // (a picture is emptied as it is made, through a viewport of its own size, and a pass of the piece sets the viewport only where the last
  //  that it knows of was another. Until Thu 24 Dec 2026 nobody told it of these, and the film went into a sixteenth of its picture: in the
  //  half-plane on a phone half of the ink was gone from the screen for one picture, a tenth of a second after the chart was opened)
  for (const [phone, sig, chart, tc, look] of [
    [true, '*642', 'disc', 'c2.0.0.1_t2.r0.0.1', (v) => { v.turnTo('uhp'); return v.frames(60); }],
    // (in the plane a window opens over a film where one of its texels is two and a half pixels wide)
    [false, '442', 'plane', 't2.0.r0', async (v) => { v.frames(4, { zoom: 16 }); await new Promise((done) => setTimeout(done, 200)); return v.frames(60); }],
  ]) {
    const v = visit({ phone }), name = `${sig} with ${tc}`, films = () => v.events.drawsByTag.get('film show') || 0;
    try {
      await v.open(sig, chart, { tc, load: true });
      await solveOut(v);
      while (films() < 2) v.frames(1);                                          // (one is its first draw, in a corner)
      const was = films(), frames = await look(v);
      const shown = films() - was, windows = frames.filter(({ made }) => made).length;
      assert.ok(shown >= 60 && windows, `${name} shows its film (${shown} times in ${frames.length} pictures) while it makes a window (in ${windows} of them)`);
      assert.deepEqual(frames.flatMap(({ astray }, i) => astray.map((what) => `picture ${i}, ${what}`)), [], name);
    } finally { v.restore(); }
  }
});

/** The solve of the piece that is up is over. */
const solved = (v) => { const { solve } = v.loop.jetsTurn(); return solve.total > 0 && !solve.left; };
/** Frames until that, and a wait before them: a solve begins when its piece has stood for a third of a second. (It is some 1,600 steps, one to a frame where the machine is busy.) */
async function solveOut(v) {
  v.frames(1);
  await new Promise((done) => setTimeout(done, 400));
  for (let i = 0; i < 2400 && !solved(v); i++) v.frames(1);
}

test('a solve begins when the card has made what the film is drawn with, and at its end the film is whole; a print that stands has its first picture before it', async () => {
  // (until Fri 25 Dec 2026 it began a third of a second after its piece came, or at once on a print that stands: on a phone that had never seen the film's programs the
  //  bar went to its end while they were made, and half of the plumes were missing for some seconds after it)
  for (const stopped of [false, true]) {
    for (const [sig, chart, tc] of [['*642', 'disc', 't2.r0.r0.r0'], ['442', 'plane', 't2.0.r0'], ['432', 'globe', 'c2.1.0_t2.r0.0']]) {
      const v = visit(), name = `${sig} with ${tc}, ${stopped ? 'stopped' : 'running'}`, passes = () => [...v.events.drawsByTag].reduce((n, [tag, k]) => n + (/^film /.test(tag) ? 0 : k), 0);
      try {
        await v.open(sig, chart, { load: true });
        v.frames(4);
        Object.assign(v.at, { stopped, slow: true });
        const was = passes();
        await v.open(sig, chart, { tc });
        v.frames(80);
        await new Promise((done) => setTimeout(done, 400));
        v.frames(20);
        assert.deepEqual([v.loop.jetsTurn().solve.total, v.loop.jetsTurn().kept], [0, 0], name + ': it waits for the card');
        // (and the bar says from the first that there is something to come)
        const { active, label, done } = v.loop.turnSolveProgress.getState();
        assert.deepEqual([active, label, done], [true, 'Solving the time reversal', 0], name + ': under the bar');
        assert.ok(passes() - was >= 72 * 8, name + ' has a picture meanwhile');
        v.at.slow = false;
        await solveOut(v);
        const { ready, misses } = v.loop.jetsTurn();
        assert.deepEqual([ready, misses], [true, 0], name + ': the film is whole at the end of the bar');
      } finally { v.restore(); }
    }
  }
});

// (his ask of Mon 28 Dec 2026: "is it possible to add some caching so that commonly opened examples take less time?" The page's parts put together: the solve of this loop, the word that the piece goes by, and the film beside the page)
test('the loop looks for the film of the piece that is up, a film that comes cuts its solve short, and one that comes when the view is another is not taken', async () => {
  const was = globalThis.fetch, view = 'k=*442&tc=c2.1.0.0_t2.r0.0.0', word = wordOf(view), pause = (ms) => new Promise((done) => setTimeout(done, ms));
  assert.ok(SHIPPED.has(word));
  try {
    for (const leaves of [false, true]) {
      const asked = [], v = visit();
      let send;
      v.gl.blitFramebuffer = () => {};
      (globalThis.document ||= {}).baseURI = 'https://films.test/page/';
      globalThis.fetch = (at) => { asked.push(at); return new Promise((done) => { send = () => done({ ok: true, arrayBuffer: async () => new Uint8Array(fs.readFileSync(new URL(`../docs/films/${word}.bin`, import.meta.url))).buffer }); }); };
      try {
        await v.open('*442', 'plane', { tc: 'c2.1.0.0_t2.r0.0.0', load: true });
        assert.equal(v.loop.apiSlice().jetsFilm.key(), word, 'the word is the one that the tool gives it');
        await pause(50);
        assert.deepEqual(asked, [`https://films.test/page/films/${word}.bin`]);
        const begin = async () => { v.frames(1); await pause(400); for (let i = 0; i < 40 && !v.loop.jetsTurn().solve.left; i++) v.frames(1); v.frames(4); };
        await begin();
        if (leaves) { await v.open('*442', 'plane', { tc: 'c2.0.1.0_t2.0.r0.0' }); await begin(); }
        const { left, total } = v.loop.jetsTurn().solve, short = TURN_WALKS + TURN_WARM;
        assert.ok(left > short && left < total, `the solve is under way: ${left} of ${total}`);
        send();
        for (let i = 0; i < 100; i++) { await pause(20); if (i % 20 === 19) v.frames(1); if (v.loop.jetsTurn().solve.left <= short) break; }
        assert.equal(v.loop.jetsTurn().solve.left <= short, !leaves, leaves ? 'the other view goes on by itself' : 'what is known is left out');
        assert.equal(asked.length, 1);
        if (!leaves) { await solveOut(v); const { ready, misses } = v.loop.jetsTurn(); assert.deepEqual([ready, misses], [true, 0]); }
      } finally { v.restore(); }
    }
  } finally { globalThis.fetch = was; }
});

test('a phone looks for the film of its own coarser grid, in the plane and in the inverted chart', async () => {
  // (its flow is another than a laptop's: src/film-key.js, COARSE. With the laptop's film his link opened 16 of 255 from the picture that it went over to; Mon 28 Dec 2026)
  const word = wordOf(`k=*442&tc=c2.1.0.0_t2.r0.0.0${COARSE}`);
  assert.ok(SHIPPED.has(word) && word !== wordOf('k=*442&tc=c2.1.0.0_t2.r0.0.0'));
  for (const chart of ['plane', 'inverted']) {
    const v = visit({ phone: true });
    try { await v.open('*442', chart, { tc: 'c2.1.0.0_t2.r0.0.0', load: true }); assert.equal(v.loop.apiSlice().jetsFilm.key(), word, chart); } finally { v.restore(); }
  }
});

test('where the card refuses one of the film\'s programs, a print that stands has its first picture all the same, and no solve', async () => {
  for (const [sig, chart, tc] of [['*642', 'disc', 't2.r0.r0.r0'], ['432', 'globe', 'c2.1.0_t2.r0.0']]) {
    const v = visit({ refuses: /^film (wind|ballWind)/ }), name = `${sig} with ${tc}`;
    try {
      v.at.stopped = true;
      await v.open(sig, chart, { tc, load: true });
      v.frames(90);
      const { solve, stuck, clock } = v.loop.jetsTurn();
      assert.deepEqual([solve.total, stuck, +clock.toFixed(3)], [0, true, 1.2], name + ': its 72 steps, and no more');
      assert.equal(v.loop.isRunning(), false, name + ' is done');
    } finally { v.restore(); }
  }
});

test('where the card has no room for the film\'s own ink, the film is given back and nothing of it is drawn with again', async () => {
  // Read in the code on Sat 26 Dec 2026: the ink is grown at the end of a step, and the sparks, the cusps and the zoom's window of that step were
  // carried by the film's wind, which had just been given back.
  for (const [sig, chart, tc] of [['*442', 'plane', 't4.r1.0.r2'], ['*642', 'disc', 't2.r0.r0.r0'], ['432', 'globe', 'c2.1.0_t2.r0.0']]) {
    const v = visit(), { gl } = v, astray = [], make = gl.createTexture, drop = gl.deleteTexture, bind = gl.bindTexture;
    let room = true;
    gl.createTexture = () => { if (!room) throw new Error('no room'); return make(); };
    gl.deleteTexture = (t) => { if (t) t.gone = true; drop(t); };
    gl.bindTexture = (target, t) => { if (t?.gone) astray.push(t.id); bind(target, t); };
    try {
      await v.open(sig, chart, { tc, load: true });
      v.frames(1);
      await new Promise((done) => setTimeout(done, 400));
      // (until the film has a picture for each of its places and the solve is past its middle: the ink stands still yet)
      let i = 0;
      for (; i < 3000; i++) { v.frames(1, { playing: true }); const { solve, kept, slots } = v.loop.jetsTurn(); if (solve.total && kept === slots && solve.left < solve.total / 2) break; }
      assert.ok(i < 3000 && v.loop.jetsTurn().bytes > 0, `${sig}: the film is there, and the solve is past its middle`);
      room = false;
      // (and on into the solve's last part, in which the ink moves again and the film begins to have one of its own. A frame takes as many of the solve's steps as
      //  this machine has time for: a dozen frames, which were counted here until Sun 27 Dec 2026, came that far on a quiet one, and on a busy one they did not)
      for (; i < 3000 && v.loop.jetsTurn().solve.left; i++) v.frames(1, { playing: true });
      v.frames(12, { playing: true });
      const { stuck, bytes } = v.loop.jetsTurn();
      assert.deepEqual([stuck, bytes], [true, 0], `${sig}: the film is given back`);
      assert.deepEqual(astray, [], `${sig}: nothing that is gone is bound`);
    } finally { v.restore(); }
  }
});

test('where time turns round, what the film shows goes over with the ink as the piece does, under a slider and at a cut, in a print that stands and in one that runs', async () => {
  // (the film is of the piece that goes. Half of the picture was dark from a slider's first step on, and in a print that stands until it ran again)
  const LENGTH = (m) => { const [{ id, len }] = cutsOf(m); setLen(m, id, 1.1 * len); refresh(m); }, TWIST = (m) => { const [{ id, tw }] = cutsOf(m); setTw(m, id, (tw || 0) + 0.07); refresh(m); }, CUT = (m) => { doCut(m, { f: 1 }, { f: 2 }); };
  for (const [sig, chart, tc, act, stopped] of [['o', 'plane', 't2.r0.r1', LENGTH, true], ['o2', 'disc', 't2.r0', LENGTH, true], ['o2', 'disc', 't2.r0', TWIST, false], ['2222', 'plane', 'c2.1.0.0_t2.r0.0.0', CUT, true], ['22222', 'disc', 'c2.1.0.1.0_t2.r0.0.r0.0', CUT, true], ['22222', 'disc', 'c2.1.0.1.0_t2.r0.0.r0.0', CUT, false]]) {
    const v = visit(), { gl, at, loop } = v, name = `${sig} under ${tc}, ${act === CUT ? 'a cut' : act === TWIST ? 'a Twist' : 'a Length'}, ${stopped ? 'stopped' : 'running'}`;
    try {
      await v.open(sig, chart, { tc, load: true }); await solveOut(v); v.frames(60);
      assert.deepEqual([loop.jetsTurn().ready, loop.jetsTurn().shown], [true, 1], `${name}: the film is shown`);
      at.stopped = stopped; v.frames(2);
      const passes = [], told = {}, { useProgram: use, drawArrays: draw } = gl, was = loop.getDomain(), sets = ['uniform1i', 'uniform3f', 'uniform4f'].map((k) => [k, gl[k]]); let prog = null;
      gl.useProgram = (p) => { prog = p; use(p); }; for (const [k, set] of sets) gl[k] = (to, ...x) => { if (to) told[to.name] = x.length > 1 ? x : x[0]; set(to, ...x); };
      gl.drawArrays = (...a) => { passes.push(prog.tag === 'REMAP_FS' ? (told.uIsVel ? 'the flow over' : told.uMode === 1 && String([told.uEuclidU, told.uEuclidT ?? [0, 0, 0]]) === '1,0,0,1,0,0,0' ? 'a copy' : 'the ink over') : prog.uniforms.includes('uShown') ? 'the sparks on it' : prog.tag); draw(...a); };
      const clock = loop.jetsTurn().clock; act(at.model); loop.ensureDomain(true, null, { force: true });
      assert.notEqual(loop.getDomain(), was, `${name}: another piece`);
      // (a torus that a Length has reshaped has its fields as they lay, stretched with it. Every other piece has them laid over anew)
      const first = passes.findIndex((x) => /over$|BAKE/.test(x)), shows = passes.indexOf('film show');
      assert.ok(shows >= 0 && shows < first, `${name}: the picture with the film in it is made while the piece is still there: ${passes}`);
      assert.equal(passes[shows + 1], 'a copy', `${name}: and is the ink from there on`); if (sig !== 'o') assert.ok(passes.indexOf('the ink over') > shows, `${name}: which goes over`);
      // (on a flat piece the eye is given a picture of its own, the ink with the sparks on it, and no step makes that while the print stands: by the ink alone half of 2222 was dark all the same)
      if (chart === 'plane') { const last = passes.reduce((k, x, i) => (x === 'a copy' || /over$/.test(x) ? i : k), -1); assert.ok(passes.indexOf('the sparks on it', last) > last, `${name}: and is shown: ${passes}`); }
      // (and a print that stands is left at that: none of its steps is taken again)
      if (stopped) { v.frames(30); assert.equal(loop.jetsTurn().clock, clock, `${name}: it stands`); assert.equal(loop.jetsTurn().solve.left, 0); }
      if (act === CUT) continue;
      passes.length = 0; act(at.model); loop.ensureDomain(true, null, { force: true }); assert.ok(passes.length && !passes.includes('film show'), `${name}: at the next step there is no film any more`);
    } finally { v.restore(); }
  }
});

/** Every pass from here on: { reads: the picture behind each of its samplers, into: its own picture }. */
function watchPasses(gl) {
  const units = {}, told = new Map(), pictures = new Map(), passes = [];
  let prog = null, unit = 0, fbo = null;
  const over = (name, tell) => { const was = gl[name]; gl[name] = (...a) => { tell(...a); return was(...a); }; };
  over('useProgram', (p) => { prog = p; if (!told.has(p)) told.set(p, {}); });
  over('activeTexture', (u) => { unit = u - gl.TEXTURE0; });
  over('bindTexture', (_target, tex) => { units[unit] = tex; });
  over('uniform1i', (to, x) => { if (to) told.get(prog)[to.name] = x; });
  over('bindFramebuffer', (_target, f) => { fbo = f; });
  over('framebufferTexture2D', (_target, _at, _kind, tex) => { pictures.set(fbo, tex); });
  const samplers = (p) => p.uniforms.filter((_, i) => gl.getActiveUniform(p, i).type === gl.SAMPLER_2D);
  over('drawArrays', () => passes.push({ reads: Object.fromEntries(samplers(prog).map((name) => [name, units[told.get(prog)[name] ?? 0]])), into: pictures.get(fbo) }));
  return passes;
}

test('at a zoom the window of finer ink keeps what the film showed in it too, when its piece goes', async () => {
  // (Mon 28 Dec 2026. Its ink is a picture of its own, over which the film is laid for each frame. On a desk one lies over the middle of 22222 at a zoom of 1: at a slider's
  //  first step the running Jets lost half of their backward plumes there, though the piece's own ink had taken the film)
  for (const [sig, chart, tc, zoom] of [['o', 'plane', 't2.r0.r1', 16], ['o2', 'disc', 't2.r0', 4]]) {
    const v = visit(), { gl, at, loop } = v, name = `${sig} under ${tc} at a zoom of ${zoom}`;
    try {
      const passes = watchPasses(gl), ofWindow = ({ reads }) => reads.uInk && reads.uBlown && reads.uCaught;
      await v.open(sig, chart, { tc, load: true }); await solveOut(v);
      v.frames(4, { zoom });
      await new Promise((done) => setTimeout(done, 200));                       // (a zoom has come to rest when it has stood 160 ms)
      v.frames(90);
      passes.length = 0; v.frames(1);
      assert.equal(passes.filter(ofWindow).length, 1, `${name}: the window shows the film`);
      passes.length = 0;
      const [{ id, len }] = cutsOf(at.model); setLen(at.model, id, 1.02 * len); refresh(at.model); loop.ensureDomain(true, null, { force: true });
      const k = passes.findIndex(ofWindow);
      assert.ok(k >= 0, `${name}: it is laid once more as the piece goes`);
      const { reads: { uInk: was }, into: now } = passes[k];
      v.frames(2);
      const next = passes.slice(k + 1).flatMap(({ reads }) => Object.values(reads)).find((tex) => tex === was || tex === now);
      assert.ok(now && next === now, `${name}: and that picture is the window's ink from there on`);
    } finally { v.restore(); }
  }
});

test('a context that is lost and comes back has its reversal solved again', async () => {
  for (const stopped of [false, true]) {
    const v = visit(), name = stopped ? 'a print that stands' : 'one that runs';
    try {
      v.at.stopped = stopped;
      await v.open('*642', 'disc', { tc: 't2.r0.r0.r0', load: true });
      await solveOut(v);
      assert.ok(v.loop.jetsTurn().ready, name);
      v.lose();
      await shaderCompile.whenIdle();
      for (let i = 0; i < 400 && !(v.loop.jetsTurn().solve.left > 0); i++) { v.frames(1); await new Promise((done) => setTimeout(done, 5)); }
      assert.ok(v.loop.jetsTurn().solve.left > 0, name + ' is solved again');
      await solveOut(v);
      assert.ok(v.loop.jetsTurn().ready, name + ' has its film again');
    } finally { v.restore(); }
  }
});

test('a ball whose fluid runs backwards has the programs of its film with its own, or has them made beside the frames where the reversal comes later', async () => {
  // (the last has offsets beside its reversal, and the hand's program is asked for in the same steps)
  const HIS = ['432', 'c2.1.0_t2.r0.0'], BOTH = ['*22', 't2.1.r0'];
  for (const khr of [true, false]) {
    for (const [[sig, tc], chart, phone, later] of [
      [HIS, 'globe', false, false], [HIS, 'globe', false, true], [HIS, 'stereo', false, false], [HIS, 'stereo', false, true], [HIS, 'globe', true, false], [HIS, 'stereo', true, true], [BOTH, 'globe', false, false], [BOTH, 'globe', false, true],
    ]) {
      const v = visit({ khr, phone }), window = chart === 'stereo';
      const name = `${sig} in ${chart}${phone ? ' on a phone' : ''}, ${later ? 'given a reversal' : 'opened with one'}${khr ? '' : ', where the card does not say when a program is linked'}`;
      const films = (which = /^film /) => [...v.events.drawsByTag].reduce((n, [tag, draws]) => n + (which.test(tag) ? draws : 0), 0);
      try {
        await v.open(sig, chart, { tc: later ? '' : tc, load: true });
        holds(name + ' at first', v.frames(6), { window, still: true });
        if (later) {
          assert.equal(films(), 0, name + ': a ball without a reversal has no program of the film');
          await v.open(sig, chart, { tc });
        }
        // (until the film is shown: the solve begins when the piece has stood a while, and runs under a picture that moves. The zoom window's
        //  programs and the hand's are made in those frames too: a link of each may be asked after, and each is linked by then)
        const solved = v.frames(1);
        await new Promise((done) => setTimeout(done, 400));
        for (let i = 0; i < 2400 && films(/^film ballShow/) < 8; i++) solved.push(...v.frames(1));
        assert.ok(films(/^film ballShow/) >= 8, name + ' comes to show its film');
        holds(name + ' solving', solved, { window: true, still: true, links: 3 });
        const late = solved.flatMap(({ first }) => first.map(({ prog }) => prog.tag.replace(/\d$/, ''))).filter((tag) => /^film /.test(tag)).sort();
        assert.deepEqual(late, later ? ['film ballShow', 'film ballWind', 'film grow', 'film keep', 'film layer', 'film near', 'film pageHome', 'film pageShot', 'film pageShot'] : [], name + ': the film\'s programs that are drawn with first beside the frames');
        holds(name + ' at rest', v.frames(6), { window: true, still: true });
        holds(name + ' under Play', v.frames(6, { move: true, playing: true }), { window: true });
        holds(name + ' under a hand', v.frames(6, { move: true }), { window: true });
      } finally { v.restore(); }
    }
  }
});

test('where the card does not say when a program is linked, a zoom at which the window would be no finer than the piece\'s own ink makes none', async () => {
  // (on an integrated card and on a tablet the window has as many texels as the piece's ink is given when a zoom comes to rest)
  const v = visit({ khr: false, card: 'Intel(R) UHD Graphics 630' });
  try {
    await v.open('442', 'plane', { load: true });
    v.frames(8);
    v.frames(2, { zoom: 2.5 });
    await new Promise((done) => setTimeout(done, 200));
    const rested = v.frames(40);
    holds('442 at zoom 2.5', rested, { still: true });
    // (but the one that brings the ink over to the grid of such a zoom: REMAP_FS)
    assert.deepEqual(rested.flatMap(({ linked }) => linked).filter((tag) => tag !== 'REMAP_FS'), [], '442 at zoom 2.5: no program is begun');
    v.frames(2, { zoom: 6 });
    await new Promise((done) => setTimeout(done, 200));
    v.frames(60);
    assert.ok(v.loop.stats().zoomActive, '442 at zoom 6 has a window');
  } finally { v.restore(); }
});

// (Found by the browser's checks on Mon 28 Dec 2026, before it went live: since that day a display has another text at one scale than at two. As the fluid was told of the other number through the page's API its display went, nobody asked
// for the new one, and the picture stood from there on)
test('told through the page\'s API to be of several scales, and of one again, the fluid goes on, and has its window where a zoom has one', async () => {
  for (const [sig, chart, zoom] of [['442', 'plane', 8], ['442', 'plane', 1], ['*442', 'riemann', 4], ['∞×', 'ring', 1], ['3333', 'disc', 8], ['23∞', 'uhp', 3], ['24∞', 'disc', 1], ['532', 'globe', 6]]) {
    const v = visit(), name = `${sig} in ${chart} at ${zoom}`, window = () => { const s = v.loop.stats(); return !!(s.zoomActive || s.hypZoomActive || s.sphereZoomActive); };
    try {
      await v.open(sig, chart, { load: true });
      v.frames(60, { zoom });
      const had = window();
      if (zoom > 6) assert.ok(had, `${name}: there is a window`);
      for (const many of [true, false]) {
        v.loop.setMultiscale(many);
        await shaderCompile.whenIdle();
        assert.equal(v.loop.isAwaited(), false, `${name}: with ${many ? 'several scales' : 'one'} its programs are there`);
        const seen = v.frames(60, { zoom });
        assert.ok(seen.every(({ drew }) => drew), `${name}: with ${many ? 'several scales' : 'one'} ${seen.filter(({ drew }) => !drew).length} of 60 frames are not drawn`);
        assert.equal(window(), had, `${name}: with ${many ? 'several scales' : 'one'} the window`);
      }
    } finally { v.restore(); }
  }
});
