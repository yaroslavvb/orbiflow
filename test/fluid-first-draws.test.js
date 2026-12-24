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
import { createFluidLoop } from '../src/fluid-loop.js';
import { FLUID_SHADERS } from '../src/fluid-gl.js';
import { shaderCompile } from '../src/shader-compile.js';
import { makeModel, parseSignature, refresh } from '../src/model.js';
import { chartGeom } from '../src/chart.js';
import { tcSigOf } from '../src/fluid-domain.js';
import { tcParse, tcSet, tcClear } from '../src/tc-store.js';
import { resetFlags } from '../src/flags.js';
import { setKnobs } from '../src/knobs.js';
import { tierPreset } from '../src/plan-governor.js';
import { createMockGl, mountCanvas } from './_gl-mock.js';
import { watchFirstDraws } from '../tools/lib/first-draws.mjs';

const W = 1180, H = 860;
const mul3 = (A, B) => { const C = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]; return C; };
/** The step of a hand, by the geometry: a turn of the ball, a shift of the plane or of the hyperbolic one. */
const STEP = {
  S: [Math.cos(0.05), 0, Math.sin(0.05), 0, 1, 0, -Math.sin(0.05), 0, Math.cos(0.05)],
  E: [1, 0, 0.06, 0, 1, 0, 0, 0, 1],
  H: [Math.cosh(0.06), 0, Math.sinh(0.06), 0, 1, 0, Math.sinh(0.06), 0, Math.cosh(0.06)],
};

/** The page's loop on a stand-in card, in the page's way (asyncCompile). khr: whether the card says when a program is linked; card: its name. */
function visit({ khr = true, card = 'Apple M4' } = {}) {
  let frame = 0, inFrame = false, onto = null, corners = null, painted = 0;
  const at = { model: null, chart: 'disc', zoom: 1, riemann: null };
  const { gl, events } = createMockGl({
    shaders: [FLUID_SHADERS],
    own: () => ({
      SRGB8_ALPHA8: 0x8c43, RG8: 0x822b, MAX: 0x8008, FUNC_ADD: 0x8006, SRC_ALPHA: 0x0302, MAX_DRAW_BUFFERS: 0x8824, MAX_COLOR_ATTACHMENTS: 0x8cdf, MAX_TEXTURE_SIZE: 0x0d33, FRAMEBUFFER_BINDING: 0x8ca6, VERTEX_ARRAY_BINDING: 0x85b5,
      getParameter: (name) => (name === 0x8ca6 ? onto : name === 0x85b5 ? corners : name === 0x0d33 ? 16384 : name === 0x8824 || name === 0x8cdf ? 8 : name === 0x9246 ? card : 0),
      bindFramebuffer: (_, fbo) => { onto = fbo; }, bindVertexArray: (vao) => { corners = vao; },
      getExtension: (name) => (name === 'KHR_parallel_shader_compile' ? (khr ? { COMPLETION_STATUS_KHR: 0x91B1 } : null) : name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 0x9246 } : {}),
      texImage3D() {}, framebufferTextureLayer() {}, drawBuffers() {}, scissor() {}, blendEquation() {}, clearBufferfv() {}, generateMipmap() {},
      SYNC_GPU_COMMANDS_COMPLETE: 1, TIMEOUT_EXPIRED: 2, ALREADY_SIGNALED: 3,
      fenceSync: () => ({ frame }), clientWaitSync: (sync) => (!inFrame || sync.frame < frame ? 3 : 2), deleteSync() {},
    }),
  });
  const query = gl.getProgramParameter, asked = { links: 0, targets: 0, made: 0 }, status = gl.checkFramebufferStatus, make = gl.createFramebuffer;
  gl.getProgramParameter = (p, key) => { if (key === 0x91B1) return true; if (key === gl.LINK_STATUS) asked.links++; return query(p, key); };
  gl.checkFramebufferStatus = (...a) => { asked.targets++; return status(...a); };
  gl.createFramebuffer = (...a) => { asked.made++; return make(...a); };
  const draw = gl.drawArrays;
  gl.drawArrays = (...a) => { if (!onto) painted++; draw(...a); };
  const canvas = mountCanvas(gl), watch = watchFirstDraws(gl);
  canvas.overlayCanvas.setAttribute = () => {};
  // (the page is larger than the picture's budget: what is made before the first picture, at the page's size, is not what a drag draws in)
  canvas.overlayCanvas.width = 4 * W; canvas.overlayCanvas.height = 4 * H;
  const disc = {
    get zoom() { return at.zoom; }, get scaleE() { return 200 * at.zoom; }, Rpx: () => chartGeom(at.chart, W, H, 0, at.zoom)?.Rpx ?? 0.47 * H * at.zoom,
    rect: () => ({ width: W, height: H }), stop() {}, paintView: () => ({ W, H, targetPx: 20, originScale: 200 }),
  };
  const loop = createFluidLoop({
    canvas: canvas.overlayCanvas, asyncCompile: true, getModel: () => at.model, getPrintKind: () => 'jets', getChartKind: () => at.chart,
    getUhpAngle: () => 0, isDark: () => true, isShown2: () => true, isDecomposing: () => true, getDisc: () => disc, getRiemannView: () => at.riemann,
    getMotionShutter: () => 1, request() {}, later() {}, cancelLater() {},
  });
  const pace = { openSec: 1 / 60, stepSec: 1 / 60 };
  return {
    at, loop, events,
    /** The surface, in its chart, with a law of colours where `tc` names one; and the pictures that are drawn before it, until the page says that it is ready. */
    async open(sig, chart, { tc = '', load = false } = {}) {
      at.model = makeModel(parseSignature(sig)); at.chart = chart; at.zoom = 1;
      at.riemann = chart === 'riemann' ? [1, 0, 0, 0, 1, 0, 0, 0, 1] : null;
      tcClear();
      if (tc) tcSet({ ...tcParse(tc), sig: tcSigOf(at.model) });
      if (load) loop.applyOnLoad(); else loop.ensureDomain(false);
      await shaderCompile.whenIdle();
    },
    /** The same piece in another chart. */
    turnTo(chart) { at.chart = chart; at.riemann = chart === 'riemann' ? [1, 0, 0, 0, 1, 0, 0, 0, 1] : null; },
    /** n frames, and what each asked of the card: draws on the canvas, programs begun, links and targets asked after, targets made, and first draws. `move`: the hand's step in each. */
    frames(n, { move = false, playing = false, zoom = null } = {}) {
      const out = [];
      watch.take();
      for (let i = 0; i < n; i++) {
        const was = events.programsCompiled;
        asked.links = asked.targets = asked.made = painted = 0;
        frame++; inFrame = true;
        if (zoom) at.zoom = zoom;
        if (move) {
          if (at.riemann) at.riemann = mul3(STEP.S, at.riemann);
          else { at.model.st.view = mul3(STEP[at.model.kind], at.model.st.view); refresh(at.model); }
        }
        const drew = loop.stepAndRender(1 / 60, pace, move ? { movingTouch: !playing, playing } : null);
        inFrame = false;
        out.push({ drew, painted, begun: events.programsCompiled - was, links: asked.links, targets: asked.targets, made: asked.made, first: watch.take() });
      }
      return out;
    },
    ahead: () => watch.take(),
    shut: () => loop.wasShut(),
    restore() { tcClear(); resetFlags(); setKnobs(Object.fromEntries(Object.keys(tierPreset(0)).map((name) => [name, null]))); canvas.restore(); },
  };
}
/**
 * No frame of a running picture draws with anything for the first time, begins two programs or asks after more than `links` links;
 * and it asks a target's status only as the picture stands, or as `targets` allows. `window`: the picture is drawn with a window of finer ink, whose
 * programs are made beside the frames: each is drawn with first in a corner of a small picture, one in a frame.
 */
function holds(name, frames, { window = false, still = false, links: mostLinks = 1, targets: mostTargets = 0 } = {}) {
  frames.forEach(({ drew, painted, begun, links, targets, first }, i) => {
    const at = `${name}, frame ${i}: `, told = first.map(({ prog, into }) => `${prog.tag} into ${into}`).join(', ');
    assert.ok(drew, at + 'is drawn');
    assert.equal(painted, 1, at + `lays ${painted} pictures on the canvas`);     // (the painted scene, with its glow)
    assert.ok(begun <= 1, at + `begins ${begun} programs`);
    assert.ok(links <= mostLinks, at + `asks after ${links} links`);
    assert.ok(still || targets <= mostTargets, at + `asks after ${targets} targets`);
    if (!window) assert.equal(first.length, 0, at + `draws for the first time with ${first.length}: ${told}`);
    assert.ok(first.length <= 1 && first.every(({ clipped }) => clipped), at + `draws for the first time with ${first.length}, in the picture: ${told}`);
  });
}

/** One of each kind of picture that the page draws the Jets in. (`window`: it has the window of finer ink at zoom 1 already.) */
const PICTURES = [
  ['*642', 'disc'], ['3333', 'disc'], ['*642', 'disc', { tc: 'c2.0.0.1_t2.0.0.1' }], ['2223', 'uhp', { window: true }], ['732', 'klein'], ['3333', 'band'],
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
        if (!khr && !(how.window && chart === 'uhp')) assert.equal(v.frames(30).reduce((n, { begun }) => n + begun, 0), 0, name + ': nothing is made for later');
      } finally { v.restore(); }
    }
  });
}

test('the first drag makes no target, and a step of the quality, down or up, draws with nothing that has not been drawn with', async () => {
  for (const [sig, chart, opts] of [['*642', 'disc'], ['*23∞', 'disc'], ['732', 'klein'], ['632', 'plane'], ['*442', 'riemann', { window: true }], ['*532', 'globe']]) {
    const v = visit(), how = { window: !!opts?.window };
    try {
      await v.open(sig, chart, { load: true });
      v.frames(8);
      const drag = v.frames(4, { move: true }).reduce((n, { made }) => n + made, 0);
      if (!how.window) assert.equal(drag, 0, `${sig} in ${chart}: the first drag makes ${drag} targets`);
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
      holds(sig + ' at rest', v.frames(6), { still: true });
      holds(sig + ' under Play', v.frames(6, { move: true, playing: true }));
      holds(sig + ' under a hand', v.frames(6, { move: true }));
    }
  } finally { v.restore(); }
});

test('another chart of the same piece has what it draws with made beside the frames, and shows without it until then', async () => {
  for (const khr of [true, false]) {
    for (const [sig, ...charts] of [['632', 'plane', 'riemann', 'proj', 'plane', 'riemann'], ['*642', 'disc', 'klein', 'uhp', 'band', 'disc'], ['*532', 'globe', 'stereo', 'lambert', 'globe']]) {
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
    assert.equal(rested.reduce((n, { begun }) => n + begun, 0), 0, '442 at zoom 2.5: no program is begun');
    v.frames(2, { zoom: 6 });
    await new Promise((done) => setTimeout(done, 200));
    v.frames(60);
    assert.ok(v.loop.stats().zoomActive, '442 at zoom 6 has a window');
  } finally { v.restore(); }
});
