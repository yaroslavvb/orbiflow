// fidelity.test.js — unit & mock-WebGL2 tests for src/fidelity.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FIDELITY_SHADERS,
  CADENCE_FS,
  CADENCE_BURST_LEN,
  decodeCadenceBurstBytes,
  summarizeCadenceSamples,
  createFidelityTracker,
  fidelityMark,
  fidelityTitle,
  computeCameraFidelityMotion,
  computePerceptualGhosting,
  analyzePixelGrid,
  transportChartPoints,
  decodeSrgbLuma,
  extractBackbufferSurveyHits,
  measureBackbufferStarPatches,
} from '../src/fidelity.js';
import { chartGeom, unproject, projectInto, toUhp, uhpBorelMotion } from '../src/chart.js';
import { apply } from '../src/hyp.js';
import { psuToSO21Mat } from '../src/fidelity-math.js';
import { so21StepToPSU } from '../src/vendor/motion/motion-60hz.js';
import { createChainGpuTimer } from '../src/gpu-monitor.js';
import { bandBytes } from '../src/jet-bands.js';
import { PICTURE_BYTES, PICTURE_COUNT } from '../src/jet-motion.js';
import { createFidelityGL } from '../src/fidelity-gl.js';
import { computeMeshSanity } from '../src/gl3.js';
import { checkBalanced as _checkBalanced } from './_gl-mock.js';
import { withPage } from './support/page-of.js';
import { pageSrc, loopSrc } from './support/page-src.js';
const checkBalanced = (src, name) => _checkBalanced(src, name, assert);

test('regional pitch keeps independent episode peaks and skips unsampled regions', () => {
  const tracker = createFidelityTracker();
  const sample = regionPpt => tracker.sampleMetrics({ source: 'fluid-e', regionPpt });
  const report = () => tracker.get({ episode: true });
  sample({ top: 1, bottom: 4, center: 0 });
  const first = report();
  sample({ top: 3, bottom: 2, left: 1.5, right: NaN });
  assert.deepEqual(first.peakRegionPpt, { top: 1, bottom: 4 });
  assert.deepEqual(tracker.get().regionPpt, { top: 3, bottom: 2, left: 1.5 });
  assert.deepEqual(report().peakRegionPpt, { top: 3, bottom: 4, left: 1.5 });
  tracker.resetReportWindow();
  assert.equal(report().regionPpt, undefined);
  assert.equal(report().peakRegionPpt, undefined);
  sample({ top: 0, center: 0.125 });
  assert.deepEqual(report().peakRegionPpt, { center: 0.125 });
  tracker.resetMetrics();
  assert.equal(tracker.get().regionPpt, undefined);
  assert.equal(report().peakRegionPpt, undefined);
});

function makeFakePboBytes({ l = 0, hf = 0, c = 0, w = 255 } = {}) {
  const arr = new Uint8Array(64);
  for (let i = 0; i < 16; i++) {
    const off = i * 4;
    arr[off] = l;
    arr[off + 1] = hf;
    arr[off + 2] = c;
    arr[off + 3] = w;
  }
  return arr;
}

/** `rows`: what each comparison made stays in the rows it was drawn in, as on a card, and is read from there; else a read is the next payload. */
function createMockWebGL2({ rows = false } = {}) {
  let nextId = 1;
  let boundFbo = null;
  let boundPbo = null;
  let boundProg = null;
  let boundVao = null;
  let activeTex = 0x84c0;
  let blendEnabled = false;
  let view = [0, 0, 0, 0], lastPayload = null;
  const strips = new Map(), stripOf = (fbo) => { if (!strips.has(fbo)) strips.set(fbo, new Uint8Array(16 * 9 * 32)); return strips.get(fbo); };   // (thirty-two pictures: five rows each of what they changed, and four of how they look)
  const boundTex2D = new Map();
  const nextReadQueue = [];
  let syncStatus = 0x911c; // ALREADY_SIGNALED

  const stats = {
    programsCreated: 0,
    programsDeleted: 0,
    fbosCreated: 0,
    fbosDeleted: 0,
    texturesCreated: 0,
    texturesDeleted: 0,
    buffersCreated: 0,
    buffersDeleted: 0,
    syncsCreated: 0,
    syncsDeleted: 0,
    vaosCreated: 0,
    vaosDeleted: 0,
    draws: 0,
    readPixelsCalls: [],
    waitCalls: [],
    getBufferSubDataCalls: 0,
    reduceUniforms: [],
  };

  const gl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    TEXTURE_2D: 0x0de1,
    TEXTURE0: 0x84c0,
    TEXTURE1: 0x84c1,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    LINEAR: 0x2601,
    CLAMP_TO_EDGE: 0x812f,
    FRAMEBUFFER: 0x8d40,
    COLOR_ATTACHMENT0: 0x8ce0,
    FRAMEBUFFER_COMPLETE: 0x8cd5,
    RGBA8: 0x8058,
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    PIXEL_PACK_BUFFER: 0x88eb,
    PIXEL_PACK_BUFFER_BINDING: 0x88ed,
    STREAM_READ: 0x88e1,
    SYNC_GPU_COMMANDS_COMPLETE: 0x9117,
    ALREADY_SIGNALED: 0x911a,
    TIMEOUT_EXPIRED: 0x911b,
    CONDITION_SATISFIED: 0x911c,
    WAIT_FAILED: 0x911d,
    CURRENT_PROGRAM: 0x8b8d,
    FRAMEBUFFER_BINDING: 0x8ca6,
    VERTEX_ARRAY_BINDING: 0x85b5,
    TEXTURE_BINDING_2D: 0x8069,
    VIEWPORT: 0x0ba2,
    ACTIVE_TEXTURE: 0x84e0,
    SCISSOR_TEST: 0x0c11,
    BLEND: 0x0be2,
    DEPTH_TEST: 0x0b71,
    CULL_FACE: 0x0b44,
    TRIANGLES: 0x0004,

    isContextLost: () => false,
    createVertexArray: () => { stats.vaosCreated++; return { id: nextId++ }; },
    deleteVertexArray: () => { stats.vaosDeleted++; },
    bindVertexArray: (v) => { boundVao = v; },
    createShader: (type) => ({ id: nextId++, type, src: '' }),
    deleteShader: () => {},
    shaderSource: (s, src) => { s.src = src; },
    compileShader: () => {},
    getShaderParameter: () => true,
    createProgram: () => { stats.programsCreated++; return { id: nextId++, isReduce: false }; },
    deleteProgram: () => { stats.programsDeleted++; },
    attachShader: (p, s) => { if (s.src.includes('uZoomRatio')) p.isReduce = true; if (s.src.includes('uDyeScale')) p.isLook = true; },
    linkProgram: () => {},
    getProgramParameter: () => true,
    getUniformLocation: (p, name) => ({ prog: p, name }),
    useProgram: (p) => { boundProg = p; },
    uniform1i: () => {},
    uniform1f: (loc, v) => {
      if (loc && loc.prog && loc.prog.isReduce && loc.name === 'uZoomRatio') {
        const last = stats.reduceUniforms[stats.reduceUniforms.length - 1];
        if (last) last.zoomRatio = v;
      }
    },
    uniform2f: (loc, x, y) => {
      if (loc && loc.prog && loc.prog.isReduce && loc.name === 'uShiftUv') {
        stats.reduceUniforms.push({ shiftUv: [x, y], zoomRatio: 1 });
      }
    },
    uniform3f: () => {},
    uniform4f: () => {},
    createTexture: () => { stats.texturesCreated++; return { id: nextId++ }; },
    deleteTexture: () => { stats.texturesDeleted++; },
    bindTexture: (_t, tex) => { boundTex2D.set(activeTex, tex); },
    activeTexture: (u) => { activeTex = u; },
    texParameteri: () => {},
    texImage2D: () => {},
    createFramebuffer: () => { stats.fbosCreated++; return { id: nextId++ }; },
    deleteFramebuffer: () => { stats.fbosDeleted++; },
    bindFramebuffer: (_t, f) => { boundFbo = f; },
    framebufferTexture2D: () => {},
    checkFramebufferStatus: () => 0x8cd5,
    createBuffer: () => { stats.buffersCreated++; return { id: nextId++, data: new Uint8Array(64) }; },
    deleteBuffer: () => { stats.buffersDeleted++; },
    bindBuffer: (_t, b) => { boundPbo = b; },
    bufferData: (_t, size) => {
      if (boundPbo) boundPbo.data = new Uint8Array(size);
    },
    viewport: (...v) => { view = v; },
    isEnabled: (cap) => (cap === 0x0be2 ? blendEnabled : false),
    enable: (cap) => { if (cap === 0x0be2) blendEnabled = true; },
    disable: (cap) => { if (cap === 0x0be2) blendEnabled = false; },
    scissor: () => {},
    drawArrays: () => {
      stats.draws++;
      if (!rows || !boundProg) return;
      if (boundProg.isReduce) lastPayload = nextReadQueue.length ? nextReadQueue.shift() : makeFakePboBytes();
      if ((boundProg.isReduce || boundProg.isLook) && lastPayload) stripOf(boundFbo).set(lastPayload.subarray(0, 64), 16 * view[1]);
    },
    readPixels: (x, y, w, h, fmt, type, dst) => {
      stats.readPixelsCalls.push({ x, y, w, h, pboBound: !!boundPbo, dstType: typeof dst });
      assert.ok(boundPbo, 'readPixels MUST have PIXEL_PACK_BUFFER bound (no sync readback)');
      assert.equal(typeof dst, 'number', 'readPixels MUST pass byte offset, never a TypedArray');
      if (rows) {
        boundPbo.data.set(stripOf(boundFbo).subarray(16 * y, 16 * (y + h)), dst);
      } else {
        const payload = nextReadQueue.length ? nextReadQueue.shift() : makeFakePboBytes();
        boundPbo.data.set(payload.subarray(0, w * h * 4), dst);
      }
    },
    fenceSync: () => { stats.syncsCreated++; return { id: nextId++ }; },
    deleteSync: () => { stats.syncsDeleted++; },
    clientWaitSync: (_sync, flags, timeout) => {
      stats.waitCalls.push({ flags, timeout });
      assert.equal(timeout, 0, 'clientWaitSync timeout MUST be 0 (never blocking)');
      return syncStatus;
    },
    getBufferSubData: (_target, offset, out) => {
      stats.getBufferSubDataCalls++;
      assert.ok(boundPbo, 'getBufferSubData requires bound PIXEL_PACK_BUFFER');
      out.set(boundPbo.data.subarray(offset, offset + out.byteLength));
    },
    getParameter: (p) => {
      if (p === 0x8ca6) return boundFbo;
      if (p === 0x88ed) return boundPbo;
      if (p === 0x8b8d) return boundProg;
      if (p === 0x85b5) return boundVao;
      if (p === 0x84e0) return activeTex;
      if (p === 0x8069) return boundTex2D.get(activeTex) || null;
      if (p === 0x0ba2) return new Int32Array([0, 0, 800, 600]);
      return null;
    },
    pushPboPayload(bytes) { nextReadQueue.push(bytes); },
    setSyncStatus(s) { syncStatus = s; },
    stats,
  };
  return gl;
}

test('FIDELITY_SHADERS are valid GLSL ES 3.00 with balanced delimiters and no WebGL1 tokens', () => {
  const entries = Object.entries(FIDELITY_SHADERS);
  assert.equal(entries.length, 4);
  for (const [name, src] of entries) {
    assert.ok(src.startsWith('#version 300 es\n'), `${name}: must start with #version 300 es`);
    assert.ok(src.includes('precision highp float;'), `${name}: missing precision highp float`);
    assert.ok(/\bvoid\s+main\s*\(\s*\)/.test(src), `${name}: missing void main()`);
    assert.ok(!/\btexture2D\b/.test(src), `${name}: legacy texture2D`);
    assert.ok(!/\bgl_FragColor\b/.test(src), `${name}: legacy gl_FragColor`);
    assert.ok(!/\bvarying\b/.test(src), `${name}: legacy varying`);
    assert.ok(!/\battribute\b/.test(src), `${name}: legacy attribute`);
    if (name.endsWith('_FS')) assert.ok(src.includes('out vec4 o;'), `${name}: missing out vec4 o`);
    checkBalanced(src, name);
  }
});

test('per-frame fidelity readings match full reports across pops and metric resets', () => {
  const tracker = createFidelityTracker();
  function check() {
    const report = tracker.get();
    assert.equal(tracker.grade(), report.grade);
    assert.equal(tracker.pops(), report.pops);
    assert.equal(tracker.ppt(), report.ppt);
    assert.equal(tracker.drsScale(), report.drsScale);
    assert.equal(tracker.hasValidSpatial(), report.spatial.valid);
  }
  check();
  tracker.sampleMetrics({ ppt: 2.9, drsScale: 0.72 });
  tracker.injectPop();
  check();
  tracker.reset();
  check();
  tracker.resetMetrics();
  check();
});

test('sampleMetrics tracks EMA, worstPpt, sharpness grades, 0.15 hysteresis, and null/vector reset', () => {
  const t = createFidelityTracker();

  // First valid sample grades directly against base thresholds
  t.sampleMetrics({ ppt: 1.5, source: 'fluid', simRes: 256, dyeRes: 512 });
  let st = t.get();
  assert.equal(st.grade, 'sharp');
  assert.equal(st.ppt, 1.5);
  assert.equal(st.pptEma, 1.5);
  assert.equal(st.worstPpt, 1.5);
  assert.equal(st.simRes, 256);
  assert.equal(st.dyeRes, 512);

  // Hysteresis 0.15 around 1.65: 1.72 stays 'sharp' (<= 1.80)
  t.sampleMetrics({ ppt: 1.72 });
  st = t.get();
  assert.equal(st.grade, 'sharp');
  assert.ok(st.pptEma > 1.5 && st.pptEma < 1.72);
  assert.equal(st.worstPpt, 1.72);

  // Crosses 1.65 + 0.15 = 1.80 -> 'soft'
  t.sampleMetrics({ ppt: 1.85 });
  assert.equal(t.get().grade, 'soft');

  // Hysteresis 0.15 downward: 1.60 stays 'soft' (> 1.50)
  t.sampleMetrics({ ppt: 1.60 });
  assert.equal(t.get().grade, 'soft');

  // Drops below 1.65 - 0.15 = 1.50 -> back to 'sharp'
  t.sampleMetrics({ ppt: 1.48 });
  assert.equal(t.get().grade, 'sharp');

  // Jump into 'soft' then test 2.60 boundary hysteresis
  t.sampleMetrics({ ppt: 2.20 });
  assert.equal(t.get().grade, 'soft');
  t.sampleMetrics({ ppt: 2.70 }); // <= 2.75 stays 'soft'
  assert.equal(t.get().grade, 'soft');
  t.sampleMetrics({ ppt: 2.80 }); // > 2.75 -> 'blurry'
  assert.equal(t.get().grade, 'blurry');
  assert.equal(t.get().worstPpt, 2.80);

  t.sampleMetrics({ ppt: 2.50 }); // > 2.45 stays 'blurry'
  assert.equal(t.get().grade, 'blurry');
  t.sampleMetrics({ ppt: 2.40 }); // <= 2.45 -> 'soft'
  assert.equal(t.get().grade, 'soft');

  // Vector / chain / atlas modes (ppt == null or <= 0) keep grade at 'sharp'
  t.sampleMetrics({ ppt: 3.1 });
  assert.equal(t.get().grade, 'blurry');
  t.sampleMetrics({ ppt: null, source: 'chain' });
  assert.equal(t.get().grade, 'sharp');
  assert.equal(t.get().ppt, null);
  t.sampleMetrics({ ppt: 0, source: 'atlas' });
  assert.equal(t.get().grade, 'sharp');

  // Honest worstPpt: blurry UHP top overrides crisp center ppt
  t.sampleMetrics({ ppt: 0.35, worstPpt: 2.95, source: 'fluid-h' });
  assert.equal(t.get().grade, 'blurry');
  assert.ok(t.get().worstPpt >= 2.95);
});

test('attachGL handles missing WebGL2 / PBO gracefully and disposes cleanly', () => {
  const t = createFidelityTracker();
  assert.equal(t.attachGL(null, null), false);
  assert.equal(t.get().gpuReady, false);

  assert.equal(t.attachGL({ createProgram: () => ({}) }, null), false);
  assert.equal(t.get().gpuReady, false);

  // Sample frame safely no-ops without GL
  t.sampleFrame({ id: 1 }, 512, 512, {});
  assert.equal(t.get().pops, 0);

  // Full mock GL attaches and disposes all created resources
  const gl = createMockWebGL2();
  const vao = { id: 999 };
  assert.equal(t.attachGL(gl, vao), true);
  assert.equal(t.get().gpuReady, true);
  assert.equal(gl.stats.programsCreated, 2);
  assert.equal(gl.stats.texturesCreated, 11, 'ten small pictures and the strip');
  assert.equal(gl.stats.fbosCreated, 11);
  assert.equal(gl.stats.buffersCreated, 3, 'two ordinary comparisons plus a boundary reserve');

  t.dispose();
  assert.equal(t.get().gpuReady, false);
  assert.equal(gl.stats.programsDeleted, 2);
  assert.equal(gl.stats.texturesDeleted, 11);
  assert.equal(gl.stats.fbosDeleted, 11);
  assert.equal(gl.stats.buffersDeleted, 3);
});

test('the first picture submits all meter shaders before waiting for a link', () => {
  for (const useSpatialStats of [false, true]) {
    const gl = createMockWebGL2(), param = gl.getProgramParameter;
    const pipe = createFidelityGL({ useSpatialStats });
    const waits = [];
    let links = 0;
    gl.linkProgram = () => { links++; };
    gl.getProgramParameter = (p, key) => {
      if (key === gl.LINK_STATUS) waits.push(links);
      return param(p, key);
    };
    assert.equal(pipe.attachGL(gl, {}), true);
    assert.deepEqual(waits, useSpatialStats ? [3, 3, 3] : [2, 2]);
    pipe.disposeGL();
    assert.equal(gl.stats.programsDeleted, links);
  }
});

// (his ask of Wed 23 Dec 2026, 12:40, "drops in frames, hitches": attached in the Jets' first picture, the meter linked its programs
// there and waited for them, up to 180 ms)
/** The page's meter has its programs made between the pictures: here they are there. */
const meterMade = async () => (await import('../src/shader-compile.js')).shaderCompile.whenIdle();

test('where the browser says when a program is done, the picture that attaches the meter links nothing and waits for nothing', async () => {
  const { shaderCompile } = await import('../src/shader-compile.js');
  const gl = Object.assign(createMockWebGL2(), { blendFunc() {}, blendEquation() {} }), param = gl.getProgramParameter, ext = gl.getExtension, DONE = 0x91B1;
  // (a card that links in its line: nobody waits for these, and it is given them one after another, src/card-programs.js. done: so many are through)
  const begun = [], until = async (n) => { for (let i = 0; i < 60 && begun.length < n; i++) await new Promise((r) => setTimeout(r, 5)); return begun.length; };
  let done = 0, early = 0;
  gl.getExtension = (name) => (name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: DONE } : ext?.(name) ?? null);
  gl.linkProgram = (p) => { begun.push(p); };
  gl.getProgramParameter = (p, key) => { if (key === DONE) return begun.indexOf(p) < done; if (begun.length > done) early++; return param(p, key); };
  const pipe = createFidelityGL({ useSpatialStats: true });
  assert.deepEqual([pipe.attachGL(gl, {}), pipe.attachGL(gl, {}), begun.length, early], [false, false, 0, 0], 'two pictures of the flow');
  for (const n of [1, 2, 3]) {
    assert.ok((await until(n)) >= n, `${n} of them linked between the pictures`);
    assert.deepEqual([early, pipe.attachGL(gl, {})], [0, false], 'and not asked whether they are done');
    done = n;
  }
  await shaderCompile.whenIdle();
  assert.deepEqual([pipe.attachGL(gl, {}), pipe.isGpuReady(), begun.length], [true, true, 3]);
  pipe.disposeGL();
  assert.equal(gl.stats.programsDeleted, 3);
});

// (random walks through the built page, Thu 24 Dec 2026: after a loss the meter went on with programs of the lost life, or, lost while they
// were being linked, read nothing until a reload. What it made is let go of while the context is lost: one that is back says INVALID_OPERATION to a
// delete of it, and the page's own look for such errors, page-meter.js glErrorCheckTask, reports that as a fault of the picture)
test('a context that was taken away and given back is taken hold of anew, one too that went while the programs were being linked', async () => {
  const { shaderCompile } = await import('../src/shader-compile.js');
  const { createPageMeter } = await import('../src/page-meter.js');
  for (const linking of [false, true]) {
    const gl = createMockWebGL2({ rows: true }), param = gl.getProgramParameter, DONE = 0x91B1;
    let done = !linking, lost = false, emptyVao = { life: 1 };
    if (linking) gl.getExtension = (name) => (name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: DONE } : null);
    gl.getProgramParameter = (p, key) => (key === DONE ? done : param(p, key));
    gl.isContextLost = () => lost; gl.canvas = new EventTarget();
    let first = 0; const refused = [];           // (first: the last thing that was made in the first life. A fence is not the meter's, but of those who draw there)
    for (const what of Object.keys(gl).filter((k) => k.startsWith('delete') && k !== 'deleteSync')) { const free = gl[what]; gl[what] = (it) => { if (it?.id <= first) refused.push(what); free(it); }; }
    const meter = createPageMeter({ getMotionPacer: () => ({ snapshot: () => ({ hz: 60, div: 1 }), hz: () => 60, div: () => 1, drawHz: () => 60 }), isDark: () => false, getSkipLog: () => null, getTimes: () => null });
    const picture = () => meter.ensureFidelityGlAttached({ getGlContext: () => ({ gl, emptyVao }) }), begun = async (n) => { for (let i = 0; i < 60 && gl.stats.programsCreated < n; i++) await new Promise((r) => setTimeout(r, 5)); return gl.stats.programsCreated; };
    picture();
    const programs = await begun(3);
    if (!linking) await shaderCompile.whenIdle();
    picture(); picture();
    assert.equal(gl.stats.programsCreated, programs, 'once for one life of the context');
    assert.equal(meter.fidelity.get().gpuReady, !linking);
    lost = true; gl.canvas.dispatchEvent(new Event('webglcontextlost'));
    await shaderCompile.whenIdle();
    lost = false; emptyVao = { life: 2 }; first = gl.createBuffer().id;
    picture();
    assert.equal(await begun(2 * programs), 2 * programs, 'and once more for the next');
    assert.deepEqual(refused, [], 'and nothing of the first is deleted in the second');
    done = true;
    await shaderCompile.whenIdle();
    picture();
    assert.equal(meter.fidelity.get().gpuReady, true);
    meter.fidelity.dispose();
  }
});

test('on the page no picture links the meter\'s programs or draws with one first, in a browser that says nothing of them either: each in a turn of its own', async () => {
  const { shaderCompile } = await import('../src/shader-compile.js');
  const gl = createMockWebGL2({ rows: true }), draw = gl.drawArrays, link = gl.linkProgram;
  let turn = 0, asked = 0, on = true;
  const made = [], count = (what) => made.push(`${what} ${asked === turn ? 'in the picture' : turn}`), clock = () => { turn++; if (on) setImmediate(clock); };
  gl.linkProgram = (p) => { count('link'); link?.(p); };
  gl.drawArrays = (...a) => { count('draw'); draw(...a); };
  const pipe = createFidelityGL({ useSpatialStats: true, asyncCompile: true });
  clock();
  asked = turn;
  assert.equal(pipe.attachGL(gl, {}), false, 'the first picture of a flow');
  assert.deepEqual(made, []);
  asked = -1;
  await shaderCompile.whenIdle();
  on = false;
  const draws = made.filter((x) => x.startsWith('draw')), before = made.length;
  assert.deepEqual([made.filter((x) => x.startsWith('link')).length, draws.length], [3, 3], 'each once');
  assert.equal(new Set(draws).size, 3, 'one to a turn');
  assert.deepEqual([pipe.attachGL(gl, {}), pipe.isGpuReady(), made.length], [true, true, before]);
  pipe.disposeGL();
});

test('an allocation failure midway through meter setup releases earlier programs', () => {
  const gl = createMockWebGL2(), create = gl.createProgram;
  gl.createProgram = () => gl.stats.programsCreated === 1 ? null : create();
  const pipe = createFidelityGL({ useSpatialStats: true });
  assert.equal(pipe.attachGL(gl, {}), false);
  assert.equal(gl.stats.programsCreated, 1);
  assert.equal(gl.stats.programsDeleted, 1);
});

test('async PBO pipeline: zero sync readPixels, motion-dampened pop scoring, refractory debounce, and causeHint', () => {
  let now = 1000;
  const t = createFidelityTracker({ nowFn: () => now });
  const gl = createMockWebGL2();
  t.attachGL(gl, { id: 1 });
  t.sampleMetrics({ ppt: 1.25 });

  const tex = { id: 10 };

  // Frame 1: initializes curr slot (no PBO read yet because prev not valid)
  t.sampleFrame(tex, 512, 512, { speedPx: 0 });
  assert.equal(gl.stats.readPixelsCalls.length, 0);

  // Frame 2: steady frame -> PBO reads 0 delta -> 0 pops
  gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0 }));
  now += 16;
  t.sampleFrame(tex, 512, 512, { shiftUv: [0.02, -0.01], zoomRatio: 1.02 });
  assert.equal(gl.stats.readPixelsCalls.length, 1);
  assert.deepEqual(gl.stats.reduceUniforms[0], { shiftUv: [0.02, -0.01], zoomRatio: 1.02 });

  // Frame 3 polls Frame 2 (0 delta -> 0 pops) and submits Frame 3 with a zoom-octave hint and jump payload
  t.noteTransition('zoom-octave');
  gl.pushPboPayload(makeFakePboBytes({ l: 30, hf: 10 })); // dL ≈ 30/255 = 0.1176 -> score ≈ 0.259 > 0.14
  now += 16;
  t.sampleFrame(tex, 512, 512, { speedPx: 0, moving: false });
  assert.equal(t.get().pops, 0);

  // While PBO is TIMEOUT_EXPIRED, polling never stalls and emits nothing
  gl.setSyncStatus(gl.TIMEOUT_EXPIRED);
  now += 16;
  t.sampleFrame(tex, 512, 512, { speedPx: 0 });
  assert.equal(t.get().pops, 0);

  // Once signaled on next frame, pop is recorded with the zoom-octave hint!
  gl.setSyncStatus(gl.CONDITION_SATISFIED);
  gl.pushPboPayload(makeFakePboBytes({ l: 30, hf: 10 })); // another large jump right after
  now += 16;
  t.sampleFrame(tex, 512, 512, { speedPx: 0 });
  let st = t.get();
  assert.equal(st.pops, 1);
  assert.equal(st.events[0].kind, 'zoom-octave');
  assert.equal(st.events[0].ppt, 1.25);
  assert.ok(st.events[0].score > 0.14);

  // Frame submitted within 250ms refractory debounce is suppressed even if score > threshold
  now += 50;
  t.sampleFrame(tex, 512, 512, { speedPx: 0 });
  assert.equal(t.get().pops, 1);

  // After 250ms refractory window, fast motion dampens the same delta below moving threshold (0.18)
  // dL = 30/255 = 0.1176 -> 2.2 * dL = 0.2588; at speedPx = 80 -> 0.2588 / (1 + 1.2) = 0.1176 < 0.18
  now += 300;
  gl.pushPboPayload(makeFakePboBytes({ l: 30, hf: 10 }));
  t.sampleFrame(tex, 512, 512, { speedPx: 80, moving: true });
  now += 16;
  t.sampleFrame(tex, 512, 512, { speedPx: 80, moving: true });
  assert.equal(t.get().pops, 1);

  // Stationary jump after hint expired (after > 2 frames) falls back to 'visual-jump', once the picture stands
  now += 284;
  gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0 }));
  t.sampleFrame(tex, 512, 512, { speedPx: 0, moving: false });
  now += 16;
  gl.pushPboPayload(makeFakePboBytes({ l: 40, hf: 10 })); // dL ≈ 0.157 -> score ≈ 0.345 > 0.14
  t.sampleFrame(tex, 512, 512, { speedPx: 0, moving: false });
  now += 16;
  t.sampleFrame(tex, 512, 512, { speedPx: 0, moving: false });
  st = t.get();
  assert.equal(st.pops, 2);
  assert.equal(st.events[1].kind, 'visual-jump');

  // Quiet frames after the jump add no pop: the total stays 2
  gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0 }));
  gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0 }));
  for (let i = 0; i < 6; i++) {
    now += 16;
    gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0 }));
    t.sampleFrame(tex, 512, 512, {});
  }
  assert.equal(t.get().pops, 2);
});

// (Thu 24 Dec 2026: a wheel over the Jets of a sphere with cusps, 45 px a picture, was counted twice as a jump, where each picture was as
// unlike the one before it as the last)
test('comparisons of the fluid as strong as those beside them are its motion, and one that stands out of them is a step', () => {
  for (const [row, pops, what, pace = () => 4] of [
    [[30, 30, 30, 30, 30, 30, 30, 30], 0, 'an even motion'],
    [[24, 26, 28, 30, 32, 34, 36, 38], 0, 'one that grows faster'],
    [[2, 2, 2, 60, 2, 2, 2, 2], 1, 'one step'],
    [[2, 2, 2, 2, 2, 2, 2, 60], 1, 'a step that nothing comes after'],
    // (by the limit of a moving picture, which was divided by its pace, even one gone black was none at 134 px)
    [[10, 11, 10, 90, 10, 11, 10, 11], 1, 'a step under a fast wheel', () => 134],
    [[10, 11, 10, 36, 80, 80, 80, 80], 1, 'a step, and then a pace five times as fast, which explains nothing of it', (i) => (i > 3 ? 100 : 20)],
    [[10, 10, 10, 80, 80, 80, 80, 80], 0, 'a pace five times as fast', (i) => (i > 2 ? 100 : 20)],
    // (Thu 24 Dec 2026: 16 of the 22 pops of an evening on his phone were fingers that caught a flick, by the pace of the picture that stood)
    [[45, 45, 45, 45, 60, 2, 2, 2], 0, 'a finger that catches a flick', (i) => (i < 4 ? 120 : 4)],
    [[45, 45, 45, 60, 2, 2, 60, 2], 1, 'a step of the picture that was caught', (i) => (i < 3 ? 120 : 4)],
    [[2, 2, 2, 60, 45, 45, 45, 45], 0, 'a flick that sets out', (i) => (i > 2 ? 120 : 4)],
    [[2, 2, 2, 200, 45, 45, 45, 45], 1, 'one that sets out with another picture', (i) => (i > 2 ? 120 : 4)],
  ]) {
    let now = 1000;
    const t = createFidelityTracker({ nowFn: () => now }), gl = createMockWebGL2(), tex = { id: 10 };
    t.attachGL(gl, { id: 1 });
    t.sampleFrame(tex, 512, 512, { speedPx: pace(0), moving: true });
    row.forEach((l, i) => { gl.pushPboPayload(makeFakePboBytes({ l, hf: 10 })); now += 17; t.sampleFrame(tex, 512, 512, { speedPx: pace(i), moving: true }); });
    now += 17; t.pollReadback(now); now += 500;
    assert.equal(t.get().pops, pops, what);
  }
});

test('a switch of the fluid that the page knows of is a pop where its picture steps out of the motion round it, and not because the motion is fast', () => {
  // (a rosette spun fast had two "octave" pops while its light went evenly: the stricter limit of a switch was asked of the motion too)
  for (const [at, pops, what] of [[45, 0, 'as strong as its neighbours'], [120, 1, 'a step at the switch']]) {
    let now = 1000;
    const t = createFidelityTracker({ nowFn: () => now }), gl = createMockWebGL2(), tex = { id: 10 };
    t.attachGL(gl, { id: 1 });
    t.sampleFrame(tex, 512, 512, { speedPx: 60, moving: true });
    for (let i = 0; i < 8; i++) {
      gl.pushPboPayload(makeFakePboBytes({ l: i === 4 ? at : 45 })); now += 17;
      if (i === 4) t.noteTransition('octave');
      t.sampleFrame(tex, 512, 512, { speedPx: 60, moving: true });
    }
    now += 17; t.pollReadback(now); now += 500;
    assert.deepEqual([t.get().pops, ...t.get().events.map((e) => e.kind)], pops ? [1, 'octave'] : [0], what);
  }
});

test('a pop of the fluid is told of the very picture that stepped, though four of them are read together', () => {
  let now = 1000;
  const t = createFidelityTracker({ nowFn: () => now }), gl = createMockWebGL2({ rows: true }), tex = { id: 10 };
  t.attachGL(gl, { id: 1 });
  for (const l of [0, 0, 60, 0, 0]) { gl.pushPboPayload(makeFakePboBytes({ l, hf: 0 })); t.sampleFrame(tex, 800, 600, { deferReadback: true, maxBatchFrames: 4, speedPx: 0 }); now += 17; }
  t.pollReadback(now);
  assert.deepEqual(t.get().events.map((e) => [e.kind, e.t, Math.round(e.dtMs)]), [['visual-jump', 1000 + 3 * 17, 17]]);
});

test('on a phone twenty-four pictures of the fluid go together, and such a comparison waits for the ones after it all the same', () => {
  for (const [at, pops, what] of [[() => 30, 0, 'an even motion'], [(i) => (i === 60 ? 90 : 30), 1, 'one step in it']]) {
    let now = 1000;
    const t = createFidelityTracker({ nowFn: () => now }), gl = createMockWebGL2({ rows: true }), tex = { id: 10 };
    t.attachGL(gl, { id: 1 });
    for (let i = 0; i < 145; i++, now += 1000 / 60) {
      gl.pushPboPayload(makeFakePboBytes({ l: at(i), hf: 0 }));
      t.sampleFrame(tex, 800, 600, { deferReadback: true, maxBatchFrames: 24, speedPx: 4, moving: true });
      t.pollReadback(now); t.get();
    }
    t.pollReadback(now); now += 1000;
    assert.equal(t.get().pops, pops, what);
  }
});

test('suppress ignores pops, resets prevValid, and drops pre-suppress PBO epochs', () => {
  let now = 2000;
  const t = createFidelityTracker({ nowFn: () => now });
  const gl = createMockWebGL2();
  t.attachGL(gl, { id: 1 });
  const tex = { id: 1 };

  t.sampleFrame(tex, 256, 256);
  gl.pushPboPayload(makeFakePboBytes({ l: 120, hf: 120 }));
  now += 16;
  t.sampleFrame(tex, 256, 256); // submits PBO in epoch 0

  // Orbifold switch calls suppress(350): increments epoch & resets prevValid
  t.suppress(350);
  t.noteTransition('drs-snap', { abrupt: true });
  assert.equal(t.get().pops, 1 - 1); // suppressed!

  // Even after suppress expires, the stale pre-suppress PBO from epoch 0 must NOT trigger
  now += 500;
  t.sampleFrame(tex, 256, 256);
  assert.equal(t.get().pops, 0);

  // After suppress resets prevValid, the first post-suppress frame drains prior PBOs without
  // triggering a new readPixels compare until a fresh prev frame is established
  const readsBefore = gl.stats.readPixelsCalls.length;
  now += 16;
  gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0 }));
  t.sampleFrame(tex, 256, 256);
  assert.equal(gl.stats.readPixelsCalls.length, readsBefore + 1);
  assert.equal(t.get().pops, 0);
});

test('one transfer per comparison preserves the half-plane edge row and optional spatial stats', () => {
  for (const useSpatialStats of [false, true]) {
    const gl = createMockWebGL2(), got = [], expected = [];
    const pipe = createFidelityGL({
      useSpatialStats,
      onRedBytes: (bytes, meta, t) => got.push(['red', t, meta.count, bytes.slice(0, meta.isUhPlane ? 80 : 64)]),
      onStatsBytes: (bytes, t, meta) => got.push(['stats', t, meta.count, bytes.slice(0, 64)]),
    });
    assert.ok(pipe.attachGL(gl, {}));
    pipe.sampleFrame({}, 512, 512, {}, 0);
    let t = 0;
    for (const [isUhPlane, skipStats] of [[true, false], [false, true], [false, false], [true, true]]) {
      t++;
      const red = Uint8Array.from({ length: isUhPlane ? 80 : 64 }, (_, i) => t + i);
      gl.pushPboPayload(red);
      expected.push(['red', t, 1, red]);
      if (useSpatialStats && !skipStats) {
        const stats = Uint8Array.from({ length: 64 }, (_, i) => 255 - t - i);
        gl.pushPboPayload(stats);
        expected.push(['stats', t, 1, stats]);
      }
      pipe.sampleFrame({}, 512, 512, { isUhPlane, skipStats }, t);
      pipe.pollReadback(t + 1);
      assert.equal(gl.stats.readPixelsCalls.length, expected.length);
      assert.equal(gl.stats.getBufferSubDataCalls, t);
      assert.deepEqual(got, expected);
    }
    assert.equal(pipe.getKickCount(), t);
    pipe.disposeGL();
    assert.equal(gl.stats.buffersCreated, gl.stats.buffersDeleted);
  }
});

test('pollReadback drains a signaled stale-epoch PBO once while discarding its pop score', () => {
  let now = 3000;
  const t = createFidelityTracker({ nowFn: () => now, spatialStats: true });
  const gl = createMockWebGL2();
  t.attachGL(gl, { id: 1 });
  const tex = { id: 1 };

  t.sampleFrame(tex, 256, 256);
  gl.pushPboPayload(makeFakePboBytes({ l: 120, hf: 120 }));
  gl.pushPboPayload(makeFakePboBytes({ l: 120, hf: 120 }));
  now += 16;
  t.sampleFrame(tex, 256, 256); // submits reduction and spatial stats together in epoch 0
  assert.equal(t.hasPendingPbo(), true);

  t.suppress(350); // bumps epoch -> 1 while the epoch-0 PBO is still in flight
  const drainsBefore = gl.stats.getBufferSubDataCalls;
  now += 500;
  t.pollReadback(now);
  assert.equal(gl.stats.getBufferSubDataCalls, drainsBefore + 1);
  assert.equal(t.hasPendingPbo(), false);
  assert.equal(t.get().pops, 0);
});

test('ingestSpatialStatsBytes weights discMask [rx, ry, exp] smoothly across zoom 1->4 without pops while catching real sharpness jumps', () => {
  let now = 2000;
  const t = createFidelityTracker({
    nowFn: () => now,
    spatialStats: true,
  });
  const gl = createMockWebGL2();
  assert.equal(t.attachGL(gl, { id: 1 }), true);
  const tex = { id: 91 };
  const tex2 = { id: 92 };

  // Sparse light ground with white bottom-right quadrant and textured upper-left quadrants;
  // at z = 1.0 the 4 corner blocks lie outside discMask = [0.45, 0.45, 1.0] (q >= 1.04).
  function makeSparseZoomStats({ fineTex = 28 } = {}) {
    const arr = new Uint8Array(64);
    for (let i = 0; i < 16; i++) {
      const bx = i & 3;
      const by = i >> 2;
      const isOuterCorner = (bx === 0 || bx === 3) && (by === 0 || by === 3);
      const isWhiteQuad = bx >= 2 && by >= 2;
      const off = i * 4;
      if (isOuterCorner || isWhiteQuad) {
        arr[off] = 250; arr[off + 1] = 2; arr[off + 2] = 2; arr[off + 3] = 250;
      } else {
        arr[off] = 175; arr[off + 1] = 44; arr[off + 2] = fineTex; arr[off + 3] = 20;
      }
    }
    return arr;
  }

  // Establish initial baseline + verify 4 white corners outside z=1 discMask are excluded
  t.sampleFrame(tex, 800, 800, { speedPx: 0, discMask: [0.45, 0.45, 1.0], aspect: 1.0 });
  for (let k = 0; k < 2; k++) {
    now += 16;
    gl.pushPboPayload(makeFakePboBytes({ l: 1, hf: 1, c: 1 }));
    gl.pushPboPayload(makeSparseZoomStats({ fineTex: 28 }));
    t.sampleFrame(k & 1 ? tex : tex2, 800, 800, {
      discMask: [0.45, 0.45, 1.0],
      aspect: 1.0,
      speedPx: 0,
    });
    now += 16;
    t.pollReadback(now);
  }
  let st = t.get();
  assert.equal(st.anomalies.some((a) => a.kind === 'white-swath'), false, 'outer disc corners must stay excluded at z=1');

  // Ramp zoom smoothly 1.0 -> 4.0 across 40 frames (passing z=1.26 and z=2.87): 0 zoom pops!
  for (let i = 1; i <= 40; i++) {
    const z = 1 + (3 * i) / 40;
    const r = 0.45 * z;
    now += 16;
    gl.pushPboPayload(makeFakePboBytes({ l: 2, hf: 2, c: 2 }));
    gl.pushPboPayload(makeSparseZoomStats({ fineTex: 28 }));
    t.sampleFrame(i & 1 ? tex : tex2, 800, 800, {
      zooming: true,
      zoomRatio: 1.035,
      speedPx: 60,
      flowPx: 2,
      discMask: [r, r, 1.0],
      aspect: 1.0,
    });
    now += 16;
    t.pollReadback(now);
  }
  st = t.get();
  assert.equal(
    st.events.filter((e) => e.kind === 'zoom-sharpen-pop' || e.kind === 'zoom-blur-pop').length,
    0,
    'smoothly zooming discMask 1->4 must not trigger discontinuity pops',
  );

  // Real sudden meanFine jump while zoomed at z=2.8 still triggers zoom-sharpen-pop
  for (const fineVal of [28, 28, 110]) {
    now += 16;
    gl.pushPboPayload(makeFakePboBytes({ l: 2, hf: 2, c: 2 }));
    gl.pushPboPayload(makeSparseZoomStats({ fineTex: fineVal }));
    t.sampleFrame(tex, 800, 800, {
      zooming: true,
      zoomRatio: 1.12,
      speedPx: 75,
      flowPx: 3,
      discMask: [0.45 * 2.8, 0.45 * 2.8, 1.0],
      aspect: 1.0,
    });
    now += 16;
    t.pollReadback(now);
  }
  now += 400;     // (a look at a moving picture is judged with the looks after it, or 400 ms later)
  st = t.get();
  assert.ok(st.events.some((e) => e.kind === 'zoom-sharpen-pop'), 'real sharpness jump at z=2.8 must still trigger zoom-sharpen-pop');
});

test('noteTransition abrupt, injectPop, log cap, and reset preserve live metrics and GL', () => {
  let now = 500;
  const t = createFidelityTracker({ log: 3, nowFn: () => now });
  const gl = createMockWebGL2();
  t.attachGL(gl, { id: 1 });
  t.sampleMetrics({ ppt: 2.0, simRes: 128, dyeRes: 256, childActive: true, childSpan: 0.5, filamentSharpness: 0.85, source: 'fluid' });

  t.noteTransition('drs-snap', { abrupt: true, from: 256, to: 128 });
  now += 10;
  t.injectPop({ kind: 'synthetic-1' });
  now += 10;
  t.injectPop({ kind: 'synthetic-2' });
  now += 10;
  t.injectPop({ kind: 'synthetic-3' });

  let st = t.get();
  assert.equal(st.pops, 4);
  assert.equal(st.events.length, 3); // capped at log=3
  assert.deepEqual(st.events.map((e) => e.kind), ['synthetic-1', 'synthetic-2', 'synthetic-3']);
  assert.equal(st.lastPopAt, 530);

  t.reset();
  st = t.get();
  assert.equal(st.pops, 0);
  assert.equal(st.lastPopAt, -Infinity);
  assert.deepEqual(st.events, []);
  // Preserves live metrics & GL
  assert.equal(st.ppt, 2.0);
  assert.equal(st.grade, 'soft');
  assert.equal(st.simRes, 128);
  assert.equal(st.dyeRes, 256);
  assert.equal(st.childActive, true);
  assert.equal(st.childSpan, 0.5);
  assert.equal(st.filamentSharpness, 0.85);
  assert.equal(st.gpuReady, true);
});

test('fidelityMark and fidelityTitle produce expected tones, singular/plural labels, and tooltips', () => {
  assert.deepEqual(
    fidelityMark({ pops: 0, lastPopAt: -Infinity, grade: 'sharp' }, 5000),
    {
      popsText: '0 pops',
      popTone: 'muted',
      grade: 'sharp',
      gradeTone: 'muted',
      ghostFrames: 0,
      ghostText: '',
      ghostTone: 'muted',
      ghostGrade: 'none',
      ghostScore: 0,
      ghostMax: 0,
      lastGhostAt: -Infinity,
    }
  );
  assert.deepEqual(
    fidelityMark({ pops: 1, lastPopAt: 4000, grade: 'soft' }, 5000),
    {
      popsText: '1 pop',
      popTone: 'bad',
      grade: 'soft',
      gradeTone: 'warn',
      ghostFrames: 0,
      ghostText: '',
      ghostTone: 'muted',
      ghostGrade: 'none',
      ghostScore: 0,
      ghostMax: 0,
      lastGhostAt: -Infinity,
    }
  );
  assert.deepEqual(
    fidelityMark({ pops: 3, lastPopAt: 1000, grade: 'blurry' }, 5000),
    {
      popsText: '3 pops',
      popTone: 'warn',
      grade: 'blurry',
      gradeTone: 'bad',
      ghostFrames: 0,
      ghostText: '',
      ghostTone: 'muted',
      ghostGrade: 'none',
      ghostScore: 0,
      ghostMax: 0,
      lastGhostAt: -Infinity,
    }
  );
  assert.deepEqual(
    fidelityMark({ pops: 0, lastPopAt: -Infinity, grade: 'sharp', ghost: { score: 0.45, maxScore: 0.55, grade: 'moderate', ghostFrames: 1, lastGhostAt: 4800 } }, 5000),
    {
      popsText: '0 pops',
      popTone: 'muted',
      grade: 'sharp',
      gradeTone: 'muted',
      ghostFrames: 1,
      ghostText: '1 ghost',
      ghostTone: 'warn',
      ghostGrade: 'moderate',
      ghostScore: 0.45,
      ghostMax: 0.55,
      lastGhostAt: 4800,
    }
  );
  assert.deepEqual(
    fidelityMark({ pops: 0, lastPopAt: -Infinity, grade: 'sharp', ghost: { score: 0.88, maxScore: 0.92, grade: 'severe', ghostFrames: 5, lastGhostAt: 4900 } }, 5000),
    {
      popsText: '0 pops',
      popTone: 'muted',
      grade: 'sharp',
      gradeTone: 'muted',
      ghostFrames: 5,
      ghostText: '5 ghosts',
      ghostTone: 'bad',
      ghostGrade: 'severe',
      ghostScore: 0.88,
      ghostMax: 0.92,
      lastGhostAt: 4900,
    }
  );

  const title = fidelityTitle({
    pops: 2,
    events: [{ kind: 'zoom-octave' }, { kind: 'drs-snap' }],
    grade: 'soft',
    ppt: 2.1,
    worstPpt: 2.45,
    simRes: 256,
    dyeRes: 512,
    childActive: true,
    childSpan: 0.5,
    ghost: { grade: 'severe', maxScore: 0.92, stepPx: 14.2, ghostFrames: 5 },
  });
  assert.match(title, /2 pops/);
  assert.match(title, /drs-snap/);
  assert.match(title, /zoom-octave/);
  assert.match(title, /soft/);
  assert.match(title, /2\.10 px\/texel/);
  assert.match(title, /sim 256 \/ dye 512/);
  assert.match(title, /child \(span 0\.50\)/);
  assert.match(title, /ghost: 5 ghosts, severe \(0\.92, 14\.2px\)/);
});

test('deferReadback decouples getBufferSubData from sampleFrame, reads the changes of four pictures together, and detects pops in pollReadback()', () => {
  let now = 5000;
  const t = createFidelityTracker({ nowFn: () => now });
  const gl = createMockWebGL2({ rows: true });
  t.attachGL(gl, { id: 1 });
  const tex = { id: 42 };

  // Frame 1 establishes prev
  t.sampleFrame(tex, 800, 600, { deferReadback: true, speedPx: 0 });
  assert.equal(gl.stats.getBufferSubDataCalls, 0);

  // Frame 2: pop residual on frame 2 of 4; frames 3 & 4 are quiet, and each has rows of its own
  gl.pushPboPayload(makeFakePboBytes({ l: 42, hf: 12 })); // score > 0.14
  now += 16;
  t.sampleFrame(tex, 800, 600, { deferReadback: true, shiftUv: [0.01, -0.02], speedPx: 0, moving: false });
  assert.equal(gl.stats.readPixelsCalls.length, 0);
  assert.equal(gl.stats.getBufferSubDataCalls, 0);

  gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0 }));
  now += 16;
  t.sampleFrame(tex, 800, 600, { deferReadback: true, speedPx: 0, moving: false });
  gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0 }));
  now += 16;
  t.sampleFrame(tex, 800, 600, { deferReadback: true, speedPx: 0, moving: false });
  assert.equal(gl.stats.readPixelsCalls.length, 0);
  assert.equal(gl.stats.getBufferSubDataCalls, 0);

  // Frame 5 completes the 4-frame batch -> kicks PBO readPixels (still 0 getBufferSubData inside sampleFrame!)
  gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0 }));
  now += 16;
  t.sampleFrame(tex, 800, 600, { deferReadback: true, speedPx: 0, moving: false });
  assert.equal(gl.stats.readPixelsCalls.length, 1);
  assert.equal(gl.stats.getBufferSubDataCalls, 0);
  assert.equal(t.hasPendingReadback(), true);
  assert.equal(t.hasPendingPbo(), true);
  assert.equal(t.get().pops, 0);

  // Outside draw task, pollReadback() reads PBO once and detects the accumulated genuine pop!
  now += 8;
  const res = t.pollReadback(now);
  assert.equal(gl.stats.getBufferSubDataCalls, 1);
  assert.equal(res.popsDelta, 1);
  assert.equal(res.pops, 1);
  assert.equal(t.get().events[0].t, 5016);
  assert.equal(t.hasPendingReadback(), false);

  // Transition / causeHint kicks PBO immediately without waiting 4 frames
  now += 300;
  t.noteTransition('zoom-octave');
  gl.pushPboPayload(makeFakePboBytes({ l: 38, hf: 10 }));
  t.sampleFrame(tex, 800, 600, { deferReadback: true, speedPx: 0, moving: false });
  assert.equal(gl.stats.readPixelsCalls.length, 2);
  assert.equal(gl.stats.getBufferSubDataCalls, 1);
  now += 8;
  const res2 = t.pollReadback(now);
  assert.equal(gl.stats.getBufferSubDataCalls, 2);
  assert.equal(res2.popsDelta, 1);
  assert.equal(t.get().events[1].kind, 'zoom-octave');

  // Consume the second frame of HINT_TTL_FRAMES=2 cleanly before testing a hint-free partial batch
  now += 16;
  gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0 }));
  t.sampleFrame(tex, 800, 600, { deferReadback: true, speedPx: 0, moving: false });
  now += 8;
  t.pollReadback(now);

  // Partial batch (<4 frames) flushes cleanly once idle >= 32 ms via pollReadback({ flushStale: true })
  now += 300;
  const readsBeforeFlush = gl.stats.readPixelsCalls.length;
  gl.pushPboPayload(makeFakePboBytes({ l: 45, hf: 15 }));
  t.sampleFrame(tex, 800, 600, { deferReadback: true, speedPx: 0, moving: false });
  assert.equal(gl.stats.readPixelsCalls.length, readsBeforeFlush);
  now += 40;
  const flushRes = t.pollReadback(now, { flushStale: true });
  assert.equal(gl.stats.readPixelsCalls.length, readsBeforeFlush + 1);
  assert.equal(flushRes.pboPending, true);
  now += 8;
  const finalRes = t.pollReadback(now);
  assert.equal(finalRes.popsDelta, 1);
  assert.equal(t.get().pops, 3);
});

// A short gesture, slow fence or change of render state can separate the
// time a sample was taken from the time the page can read its bytes.
function delayedReadbacks() {
  const gl = createMockWebGL2({ rows: true }), samples = [];
  gl.stats.flushes = 0;
  gl.flush = () => gl.stats.flushes++;
  const pipe = createFidelityGL({
    useSpatialStats: true,
    onRedBytes: (bytes, meta, t) => { samples.push(['red', t, bytes[0], meta.count]); pipe.told?.(meta); },
    onStatsBytes: (_, t) => samples.push(['stats', t]),
  });
  assert.ok(pipe.attachGL(gl, {}));
  const frame = (t, value = 0, opts = {}) => {
    if (t && !opts.skipCompare) gl.pushPboPayload(makeFakePboBytes({ l: value }));
    pipe.sampleFrame({}, 512, 512, { deferReadback: true, maxBatchFrames: 1, flushPbo: false, ...opts }, t, opts.causeHint);
  };
  frame(0);
  return { gl, pipe, samples, frame };
}

test('Jets reads at most two asynchronous looks and drops stale and detached results', () => {
  const gl = createMockWebGL2(), got = [];
  let epoch = 1;
  const pipe = createFidelityGL({ useSpatialStats: true, getEpoch: () => epoch });
  assert.ok(pipe.attachGL(gl, {}));
  const look = i => pipe.sampleDye({}, 640, 960, {
    w: 320, h: 480, pitch: 2, receive: bytes => got.push([i, bytes.length]),
  });
  gl.setSyncStatus(gl.TIMEOUT_EXPIRED);
  assert.ok(look(1));
  epoch++;
  assert.ok(look(2));
  assert.equal(look(3), false);
  assert.equal(gl.stats.readPixelsCalls.length, 2);
  pipe.pollReadback(200);
  assert.equal(gl.stats.getBufferSubDataCalls, 0);
  gl.setSyncStatus(gl.CONDITION_SATISFIED);
  pipe.pollReadback(240);
  assert.deepEqual(got, [[2, 4096]]);
  assert.ok(look(4));
  pipe.detachGL();
  assert.equal(pipe.hasPendingReadback(), false);
  assert.equal(gl.stats.buffersCreated, gl.stats.buffersDeleted);
  assert.equal(gl.stats.syncsCreated, gl.stats.syncsDeleted);
});

test('a wide contour sample shares one asynchronous read and cannot leak into later pictures', () => {
  const gl = createMockWebGL2(), lengths = [];
  let epoch = 1;
  const pipe = createFidelityGL({ useSpatialStats: true, getEpoch: () => epoch });
  assert.ok(pipe.attachGL(gl, {}));
  gl.setSyncStatus(gl.CONDITION_SATISFIED);
  for (const length of [1024, 0, 337, 0]) {
    const sequence = {}, before = lengths.length, count = gl.stats.readPixelsCalls.length;
    for (let index = 0; index < PICTURE_COUNT; index++) {
      assert.equal(gl.stats.readPixelsCalls.length, count);
      assert.equal(pipe.sampleDye({}, length || 512, 1400, {
        index, sequence, bandLength: index === PICTURE_COUNT - 1 ? length : 0,
        receive: bytes => lengths.push(bytes.length),
      }), index === PICTURE_COUNT - 1);
    }
    assert.equal(gl.stats.readPixelsCalls.length, count + 1);
    const { x, y, w, h } = gl.stats.readPixelsCalls.at(-1);
    assert.equal(x, 0);
    assert.equal(y + h <= 2048, true);
    const expected = PICTURE_BYTES * PICTURE_COUNT + bandBytes(length);
    assert.equal(w * h * 4, expected);
    if (length === 337) epoch++;
    pipe.pollReadback(240);
    assert.equal(lengths.length, before + (length === 337 ? 0 : 1));
    if (length !== 337) assert.equal(lengths.at(-1), expected);
  }
  pipe.detachGL();
});

test('fixed dye and delayed colour samples cannot starve the completed Jets burst, or vice versa', () => {
  for (const order of ['dts', 'dst', 'tds', 'tsd', 'sdt', 'std']) {
    const gl = createMockWebGL2(), got = [], expected = [];
    gl.uniform4fv = () => {};
    const pipe = createFidelityGL({ useSpatialStats: true });
    assert.ok(pipe.attachGL(gl, {}));
    gl.setSyncStatus(gl.TIMEOUT_EXPIRED);
    function submit(kind) {
      const receive = bytes => got.push([kind, bytes.length]);
      const run = request => pipe.sampleDye({}, 640, 960, { ...request, receive });
      if (kind === 'd') return run({ w: 320, h: 480, pitch: 2 });
      if (kind === 't') return run({ tcPoints: new Float32Array(256) });
      const sequence = {};
      for (let i = 0; i < PICTURE_COUNT - 1; i++) run({ sequence, index: i });
      return run({ sequence, index: PICTURE_COUNT - 1, bandLength: 640 });
    }
    assert.equal(submit('t'), false, 'first request starts the shader link');
    const sizes = { s: PICTURE_COUNT * PICTURE_BYTES + bandBytes(640), d: 4096, t: 512 };
    for (let round = 0; round < 2; round++) {
      for (const kind of order) {
        for (let n = 0; n < (kind === 's' ? 1 : 2); ++n) {
          assert.ok(submit(kind), order + ' starved ' + kind);
          expected.push([kind, sizes[kind]]);
        }
        assert.equal(submit(kind), false);
      }
      pipe.pollReadback(20);
      assert.equal(got.length, round * 5);
      gl.setSyncStatus(gl.CONDITION_SATISFIED);
      pipe.pollReadback(40);
      assert.deepEqual(got, expected);
      gl.setSyncStatus(gl.TIMEOUT_EXPIRED);
    }
    pipe.detachGL();
    assert.equal(gl.stats.buffersCreated, gl.stats.buffersDeleted);
    assert.equal(gl.stats.syncsCreated, gl.stats.syncsDeleted);
  }
});

test('the oldest fence controls delivery, with each spatial reading next to its own comparison', () => {
  const { gl, pipe, samples, frame } = delayedReadbacks();
  frame(20, 31);
  frame(360, 51);
  const wait = gl.clientWaitSync;
  let blocked;
  gl.clientWaitSync = (sync, ...args) => {
    blocked ||= sync;
    return sync === blocked ? gl.TIMEOUT_EXPIRED : wait(sync, ...args);
  };
  pipe.pollReadback(800);
  assert.equal(gl.stats.getBufferSubDataCalls, 0);
  assert.deepEqual(samples, []);
  gl.clientWaitSync = wait;
  pipe.pollReadback(850);
  assert.deepEqual(samples, [['red', 20, 31, 1], ['stats', 20], ['red', 360, 51, 1], ['stats', 360]]);
});

test('capture times govern pop suppression even when two fences drain in one poll', () => {
  for (const [second, expected] of [[90, [20]], [360, [20, 360]]]) {
    const gl = createMockWebGL2({ rows: true });
    const tracker = createFidelityTracker();
    tracker.attachGL(gl, {});
    for (const t of [0, 20, second]) {
      if (t) gl.pushPboPayload(makeFakePboBytes({ l: 40 }));
      tracker.sampleFrame({}, 512, 512, { t, deferReadback: true, maxBatchFrames: 1 });
    }
    tracker.pollReadback(900);
    assert.deepEqual(tracker.get().events.map(ev => ev.t), expected);
  }
});

test('a newer CPU event suppresses only nearby delayed GPU measurements', () => {
  for (const [cpuTime, expected] of [[80, 1], [550, 2]]) {
    const gl = createMockWebGL2({ rows: true });
    const tracker = createFidelityTracker();
    tracker.attachGL(gl, {});
    tracker.sampleFrame({}, 512, 512, { t: 0, deferReadback: true });
    gl.pushPboPayload(makeFakePboBytes({ l: 40 }));
    tracker.sampleFrame({}, 512, 512, { t: 20, deferReadback: true, maxBatchFrames: 1 });
    tracker.injectPop({ t: cpuTime, kind: 'local-figure-pop' });
    tracker.pollReadback(900);
    const result = tracker.get();
    assert.equal(result.pops, expected);
    assert.equal(result.lastPopAt, cpuTime);
    if (expected === 2) assert.equal(result.events.at(-1).t, 20);
  }
});

test('one extra slot protects a comparison only at a boundary, with bounded loss beyond it', () => {
  // (a picture under another kind of motion goes with the ones before it, and is told with its own)
  for (const change of [{ moving: true }, { zooming: true }, { sliding: true }, { shuttering: true }, { isUhPlane: true }]) {
    const { pipe, frame, samples: all } = delayedReadbacks(), metas = [];
    pipe.told = (meta) => metas.push(meta);
    frame(10, 1); frame(20, 2); frame(30, 82); frame(40, 3); frame(50, 4, { ...change, skipStats: true });
    assert.equal(pipe.getKickCount(), 2, JSON.stringify(change));
    pipe.pollReadback(70);
    pipe.pollReadback(80);
    const samples = all.filter(([what]) => what === 'red');
    assert.deepEqual(samples.slice(-3), [['red', 30, 82, 3], ['red', 40, 3, 3], ['red', 50, 4, 3]], JSON.stringify(change));
    assert.deepEqual(metas.slice(-3).map((m) => m[Object.keys(change)[0]]), [false, false, true]);
    assert.equal(pipe.getDroppedComparisons(), 0);
  }
  for (const change of [{ causeHint: 'tier-change' }, { skipCompare: true }]) {
    const { gl, pipe, frame, samples } = delayedReadbacks();
    frame(10, 1);
    frame(20, 2);
    frame(30, 82);
    frame(40, 3);
    assert.equal(pipe.getKickCount(), 2, 'they stay together while both slots are taken');
    frame(50, 4, { ...change, skipStats: true });
    assert.equal(pipe.getKickCount(), 3);
    assert.equal(pipe.getDroppedComparisons(), 0);
    assert.equal(gl.stats.flushes, 0);
    assert.equal(gl.stats.getBufferSubDataCalls, 0);
    assert.equal(gl.stats.waitCalls.length, 0);
    gl.setSyncStatus(gl.TIMEOUT_EXPIRED);
    pipe.pollReadback(60);
    assert.equal(gl.stats.getBufferSubDataCalls, 0);
    gl.setSyncStatus(gl.ALREADY_SIGNALED);
    pipe.pollReadback(70);
    assert.deepEqual(samples.slice(-3), [['red', 30, 82, 2], ['red', 40, 3, 2], ['stats', 40]], JSON.stringify(change));
    pipe.pollReadback(80);
    // (at a change of the quality both pictures are looked at, however seldom the page asks for a look)
    assert.equal(samples.length, change.skipCompare ? 7 : 9);
    assert.equal(gl.stats.flushes, 0);
    if (!change.skipCompare) assert.deepEqual(samples.slice(-2), [['red', 50, 4, 1], ['stats', 50]]);
    assert.equal(pipe.hasPendingReadback(), false);
  }
  const { pipe, frame } = delayedReadbacks();
  frame(10); frame(20); frame(30);
  frame(40, 0, { causeHint: 'tier-change' });
  frame(50);
  frame(60, 0, { causeHint: 'tier-change' });
  assert.equal(pipe.getKickCount(), 3);
  assert.equal(pipe.getDroppedComparisons(), 2, 'two contributing samples in the unretained batch');
  // (and no more than thirty-two wait for a slot)
  const late = delayedReadbacks();
  for (let i = 1; i <= 40; i++) late.frame(10 * i, i);
  assert.equal(late.pipe.getKickCount(), 2);
  assert.equal(late.pipe.getDroppedComparisons(), 6);
  for (let i = 0; i < 3; i++) late.pipe.pollReadback(500 + i);
  assert.deepEqual(late.samples.filter(([what]) => what === 'red').map(([, , value]) => value), Array.from({ length: 34 }, (_, i) => i + 1));
});

test('a short mobile gesture survives idle, without comparing across an idle gap', () => {
  for (const mode of ['wake', 'quiet', 'stopped']) {
    const { gl, pipe, samples, frame } = delayedReadbacks();
    frame(10, 57, { maxBatchFrames: 24 });
    pipe.pollReadback(41, { flushStale: true });
    assert.equal(pipe.getKickCount(), 0);
    if (mode === 'wake') frame(1210, 0, { skipCompare: true });
    else if (mode === 'stopped') pipe.pollReadback(41, { flush: true });
    else pipe.pollReadback(42, { flushStale: true });
    assert.equal(gl.stats.flushes, mode === 'stopped' ? 1 : 0);
    assert.equal(gl.stats.getBufferSubDataCalls, 0);
    pipe.pollReadback(1250);
    assert.deepEqual(samples, [['red', 10, 57, 1], ['stats', 10]]);
    assert.equal(pipe.getDroppedComparisons(), 0);
  }
});

test('failed fences release their slots and count lost comparisons without reading unready bytes', () => {
  const { gl, pipe, samples, frame } = delayedReadbacks();
  const fence = gl.fenceSync;
  gl.fenceSync = () => null;
  frame(10);
  gl.fenceSync = fence;
  frame(20);
  gl.setSyncStatus(gl.WAIT_FAILED);
  pipe.pollReadback(40);
  assert.equal(pipe.getDroppedComparisons(), 2);
  assert.equal(pipe.hasPendingReadback(), false);
  assert.equal(gl.stats.getBufferSubDataCalls, 0);
  gl.setSyncStatus(gl.CONDITION_SATISFIED);
  frame(50, 31);
  pipe.pollReadback(60);
  assert.deepEqual(samples, [['red', 50, 31, 1], ['stats', 50]]);
});

test('suppression and both resets invalidate old GPU results, only a counter reset retains the same picture', () => {
  for (const boundary of ['suppress', 'reset', 'resetMetrics']) {
    const gl = createMockWebGL2({ rows: true }), tracker = createFidelityTracker({ nowFn: () => 100 });
    tracker.attachGL(gl, {});
    const frame = (t, maxBatchFrames = 1) => tracker.sampleFrame({}, 512, 512, { t, maxBatchFrames, deferReadback: true });
    frame(1);
    gl.pushPboPayload(makeFakePboBytes({ l: 99 }));
    frame(10);
    frame(30, 24);
    tracker[boundary]();
    tracker.pollReadback(600, { flush: true });
    assert.equal(tracker.hasPendingReadback(), false, boundary);
    assert.equal(tracker.pops(), 0);
    // A counter reset has no visual transition. Its first new frame can
    // still measure the existing picture, as in the spherical blur check.
    if (boundary === 'reset') gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0, c: 0 }));
    frame(700);
    assert.equal(tracker.hasPendingReadback(), boundary === 'reset');
    tracker.pollReadback(710);
    assert.equal(tracker.pops(), 0);
    gl.pushPboPayload(makeFakePboBytes({ l: 60 }));
    frame(720);
    tracker.pollReadback(800);
    assert.deepEqual(tracker.get().events.map(ev => ev.t), [720]);
  }
});

test('a spinning conformal ring reports travel at the visible edge of its translated strip', async () => {
  const { pick } = await import('../tools/lib/devices.mjs');
  const { euclidChartGeom, projectEuclidInto } = await import('../src/euclid-chart.js');
  for (const { viewport } of pick('all')) {
    const W = viewport.width, H = viewport.height;
    for (const zoom of [0.5, 1, 3]) for (const ringY of [-0.45, 0, 0.45]) for (const sign of [-1, 1]) {
      const G = euclidChartGeom('ring', W, H, { subtype: 'frieze', zoom });
      const tip = projectEuclidInto(G, [0, ringY + 1.5, 1], []);
      const radius = Math.min(Math.hypot(G.cx, G.cy), G.cy - tip[1]);
      const turn = sign * 26 / radius;
      const res = computeCameraFidelityMotion({
        kind: 'E', chart: 'ring', euclidSubtype: 'frieze', W, H, ringY, zoom, prevZoom: zoom,
        frameAccE: [1, 0, turn * G.ringKappa, 0],
      });
      assert.ok(Math.abs(res.flowPx - 26) < 1e-8, `outer arc = ${res.flowPx}px`);
      assert.ok(Math.abs(res.rotRad + turn) < 1e-10 && Math.hypot(...res.shiftUv) === 0);
      // At default zoom the middle travels only 14 px. Twelve moments clear the middle yet leave gaps at the rim.
      const ghost = (blurTaps) => computePerceptualGhosting({ stepPx: res.flowPx, blurActive: true, blurPasses: 2, blurTaps });
      assert.equal(ghost(12).grade, 'severe');
      assert.equal(ghost(24).grade, 'mild');
    }
  }
});

test('computeCameraFidelityMotion computes accurate shiftUv and speedPx across E, H, S, and sliders', () => {
  // Euclidean plane: +20 world dx -> +dx/W, -dy/H
  const eRes = computeCameraFidelityMotion({
    kind: 'E',
    chart: 'plane',
    W: 800,
    H: 600,
    scaleE: 100,
    frameAccE: [1, 0, 0.24, -0.18], // +24px right, +18px up (+y in chart = -dy in CSS)
    dtSec: 1 / 60,
  });
  assert.ok(Math.abs(eRes.shiftUv[0] - 24 / 800) < 1e-6);
  assert.ok(Math.abs(eRes.shiftUv[1] - (-18 / 600)) < 1e-6);
  assert.ok(eRes.speedPx >= 29);
  assert.deepEqual(eRes.discMask, [0, 0, 0]);

  // Euclidean rotation adds ang * Rpx flow even with zero center shift
  const eRot = computeCameraFidelityMotion({
    kind: 'E',
    chart: 'plane',
    W: 800,
    H: 600,
    Rpx: 280,
    scaleE: 100,
    frameAccE: [Math.cos(0.1), Math.sin(0.1), 0, 0],
    dtSec: 1 / 60,
  });
  assert.ok(eRot.speedPx >= 27.9);

  // Euclidean ring rotation (+txE rotates CW -> negative rotRad; -txE rotates CCW -> positive rotRad)
  const ringCw = computeCameraFidelityMotion({
    kind: 'E',
    chart: 'ring',
    W: 800,
    H: 600,
    frameAccE: [1, 0, 0.4, 0],
  });
  const ringCcw = computeCameraFidelityMotion({
    kind: 'E',
    chart: 'ring',
    W: 800,
    H: 600,
    frameAccE: [1, 0, -0.4, 0],
  });
  assert.ok(ringCw.rotRad < 0, `ring +txE CW rotation rotRad=${ringCw.rotRad} < 0`);
  assert.ok(ringCw.speedPx > 0);
  assert.ok(ringCcw.rotRad > 0, `ring -txE CCW rotation rotRad=${ringCcw.rotRad} > 0`);

  // Euclidean Riemann sphere drag
  const thR = 0.06;
  const riemannRes = computeCameraFidelityMotion({
    kind: 'E',
    chart: 'riemann',
    W: 800,
    H: 600,
    Rpx: 280,
    prevRiemannView: [1, 0, 0, 0, 1, 0, 0, 0, 1],
    riemannView: [Math.cos(thR), 0, Math.sin(thR), 0, 1, 0, -Math.sin(thR), 0, Math.cos(thR)],
  });
  assert.ok(Math.abs(riemannRes.shiftUv[0] - (Math.sin(thR) * 282 / 800)) < 0.02);
  assert.ok(riemannRes.speedPx >= 16);

  // Hyperbolic disc pan (sinh(x/2) = b -> disc radius shift tanh(x/2) * Rpx / W)
  const b = Math.tanh(0.05);
  const a = Math.sqrt(1 + b * b);
  const expectedDiscShiftU = ((b / a) * 282) / 800;
  const hRes = computeCameraFidelityMotion({
    kind: 'H',
    chart: 'disc',
    W: 800,
    H: 600,
    Rpx: 282,
    frameAccH: [a, 0, b, 0],
    dtSec: 1 / 60,
  });
  assert.ok(Math.abs(hRes.shiftUv[0] - expectedDiscShiftU) < 1e-4);
  assert.ok(hRes.speedPx > 14);
  assert.ok(hRes.discMask[0] > 0.3 && hRes.discMask[2] === 1.0);

  // Spherical globe rotation + Peirce pan
  const sRes = computeCameraFidelityMotion({
    kind: 'S',
    chart: 'globe',
    W: 800,
    H: 600,
    Rpx: 282,
    prevSphereView: [1, 0, 0, 0, 1, 0, 0, 0, 1],
    sphereView: [Math.cos(0.05), 0, Math.sin(0.05), 0, 1, 0, -Math.sin(0.05), 0, Math.cos(0.05)],
  });
  assert.ok(sRes.shiftUv[0] > 0.01);
  assert.ok(sRes.speedPx >= 14);

  const peirceRes = computeCameraFidelityMotion({
    kind: 'S',
    chart: 'peirce',
    W: 800,
    H: 600,
    peircePan: [0.12, -0.06],
    prevPeircePan: [0.02, -0.06],
  });
  assert.ok(peirceRes.shiftUv[0] > 0);
  assert.ok(peirceRes.speedPx > 10);

  // Slider parameter speed when hadSlide is true
  const slideRes = computeCameraFidelityMotion({
    kind: 'H',
    chart: 'disc',
    W: 800,
    H: 600,
    Rpx: 282,
    hadSlide: true,
    slideDelta: 0.08,
  });
  assert.ok(slideRes.speedPx >= 20);
});

test('REDUCE_FS does not redeclare p and failed attachGL short-circuits repeat compile', () => {
  const red = FIDELITY_SHADERS.REDUCE_FS;
  const pDeclMatches = red.match(/\b(vec[234]|float|int)\s+p\b/g) || [];
  assert.equal(pDeclMatches.length, 1, 'p declared only once in REDUCE_FS scope');

  let compileCalls = 0;
  const failGl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    PIXEL_PACK_BUFFER: 0x88eb,
    SYNC_GPU_COMMANDS_COMPLETE: 0x9117,
    createProgram: () => ({}),
    createShader: () => ({}),
    shaderSource: () => {},
    compileShader: () => { compileCalls += 1; },
    getShaderParameter: () => false,
    deleteShader: () => {},
    createFramebuffer: () => ({}),
    createTexture: () => ({}),
    createBuffer: () => ({}),
    fenceSync: () => ({}),
    clientWaitSync: () => 0,
    getBufferSubData: () => {},
  };
  const tr = createFidelityTracker();
  assert.equal(tr.attachGL(failGl), false);
  const firstCount = compileCalls;
  assert.ok(firstCount > 0);
  assert.equal(tr.attachGL(failGl), false);
  assert.equal(compileCalls, firstCount, 'second attachGL on failed gl does not recompile shaders');
});

test('dFine channel, QUALITY_HINT_RE calibration, readbacks, nearMisses, and onPop callback', () => {
  let now = 2000;
  const popCalls = [];
  const t = createFidelityTracker({ nowFn: () => now, onPop: (ev) => popCalls.push(ev) });
  const gl = createMockWebGL2();
  t.attachGL(gl, { id: 1 });
  t.sampleMetrics({
    ppt: 1.4,
    simRes: 160,
    dyeRes: 512,
    drsScale: 0.75,
    canvasW: 900,
    canvasH: 600,
    displayFilter: 'bilinear',
    bloomLevels: 2,
    childActive: false,
    childBlend: 0,
    source: 'fluid-h',
  });

  const tex = { id: 77 };
  t.sampleFrame(tex, 900, 600, { speedPx: 0 });

  // Near-miss under normal motion (dFine = 40/255 = 0.1568 -> score ≈ 0.165 / 1.56 = 0.106, >= 0.55 * 0.18 = 0.099)
  now += 16;
  gl.pushPboPayload(makeFakePboBytes({ l: 5, hf: 5, c: 40 }));
  t.sampleFrame(tex, 900, 600, { speedPx: 20, moving: true });
  now += 16;
  gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0, c: 0 }));
  t.sampleFrame(tex, 900, 600, { speedPx: 20, moving: true });
  now += 400;     // (a moving picture is judged with the two comparisons after it, or 400 ms later)

  let st = t.get();
  assert.equal(st.pops, 0);
  assert.ok(st.readbacks >= 1);
  assert.ok(st.nearMisses.length >= 1);
  assert.equal(st.nearMisses[0].reason, 'below-threshold');
  assert.equal(st.drsScale, 0.75);
  assert.equal(st.canvasW, 900);
  assert.equal(st.canvasH, 600);
  assert.equal(st.displayFilter, 'bilinear');
  assert.equal(st.bloomLevels, 2);

  // Quality-transition hint ('tier-change') with fine edge jump detects pop cleanly during motion!
  now += 300;
  t.noteTransition('tier-change', { fromTier: 0, toTier: 1 });
  // Ensure generic 'init' hint does not overwrite quality hint within TTL
  t.noteTransition('init');
  gl.pushPboPayload(makeFakePboBytes({ l: 10, hf: 12, c: 45 })); // dFine ≈ 0.176 * 1.25 = 0.221 -> score > 0.14
  t.sampleFrame(tex, 900, 600, { speedPx: 18, moving: true });
  now += 16;
  t.pollReadback(now);
  now += 400;     // (a switch that the page knows of too)

  st = t.get();
  assert.equal(st.pops, 1);
  assert.equal(popCalls.length, 1);
  assert.equal(st.events[0].kind, 'tier-change');
  assert.ok(st.events[0].dFine > 0.15);
  assert.ok(st.maxScore > 0.14);
});

test('computePerceptualGhosting implements Watson Window of Visibility and shutter attenuation', () => {
  const fastNoBlur = computePerceptualGhosting({
    stepPx: 12,
    dtMs: 16.67,
    drawHz: 60,
    screenHz: 60,
    edgeContrast: 0.9,
    blurActive: false,
    blurTaps: 0,
  });
  assert.equal(fastNoBlur.grade, 'severe');
  assert.ok(fastNoBlur.score >= 0.70);
  assert.ok(fastNoBlur.copies >= 3);
  assert.equal(fastNoBlur.shutterAtten, 1);

  const fastWithBlur = computePerceptualGhosting({
    stepPx: 12,
    dtMs: 16.67,
    drawHz: 60,
    screenHz: 60,
    edgeContrast: 0.9,
    blurActive: true,
    blurTaps: 8,
  });
  assert.ok(fastWithBlur.score < fastNoBlur.score * 0.4, 'motion blur shutter must strongly attenuate ghosting when tapGap <= 1.5px');
  assert.ok(fastWithBlur.shutterAtten < 0.35);

  const coarseTapGap = computePerceptualGhosting({
    stepPx: 24,
    dtMs: 16.67,
    drawHz: 60,
    screenHz: 60,
    edgeContrast: 0.9,
    blurActive: true,
    blurTaps: 8,
  });
  assert.equal(coarseTapGap.grade, 'severe', '24px/8taps (3px tap gap) must expose discrete stroboscopic copies');
  assert.equal(coarseTapGap.shutterAtten, 1);

  const slow = computePerceptualGhosting({ stepPx: 0.8, dtMs: 16.67, drawHz: 60 });
  assert.equal(slow.grade, 'none');
  assert.equal(slow.score, 0);
  assert.equal(slow.copies, 1);
});

test('analyzePixelGrid detects blank, white-swath, center-pixelated, and center-seam frames', () => {
  const w = 32, h = 32;
  const blank = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) blank[i * 4 + 3] = 255;
  const rBlank = analyzePixelGrid(blank, w, h);
  assert.ok(rBlank.blackFrac >= 0.99);
  assert.ok(rBlank.lumaStd < 0.01);

  const whiteSwath = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    whiteSwath[i * 4] = 250; whiteSwath[i * 4 + 1] = 250; whiteSwath[i * 4 + 2] = 250; whiteSwath[i * 4 + 3] = 255;
  }
  const rWhite = analyzePixelGrid(whiteSwath, w, h);
  assert.ok(rWhite.whiteFrac >= 0.95);
  assert.ok(rWhite.flatFrac >= 0.95);

  // Sharp chessboard outer region + blurred flat center
  const centerBlur = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const inCenter = x >= 8 && x < 24 && y >= 8 && y < 24;
      const v = inCenter ? 140 : (((Math.floor(x / 2) + Math.floor(y / 2)) & 1) ? 235 : 25);
      centerBlur[o] = v; centerBlur[o + 1] = v; centerBlur[o + 2] = v; centerBlur[o + 3] = 255;
    }
  }
  const rCenter = analyzePixelGrid(centerBlur, w, h);
  assert.ok(rCenter.edgeSharpness > 0.15);
  assert.ok(rCenter.centerBlurRatio < 0.25);

  // Full vertical bright center seam on mid-gray background
  const seam = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const v = (x === 15 || x === 16) ? 245 : 70;
      seam[o] = v; seam[o + 1] = v; seam[o + 2] = v; seam[o + 3] = 255;
    }
  }
  const rSeam = analyzePixelGrid(seam, w, h);
  assert.ok(rSeam.seamScore >= 0.15, `expected seamScore >= 0.15, got ${rSeam.seamScore}`);

  // Single localized bright dot on center line must not trigger seamScore
  const dot = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    dot[i * 4] = 70; dot[i * 4 + 1] = 70; dot[i * 4 + 2] = 70; dot[i * 4 + 3] = 255;
  }
  dot[(16 * w + 16) * 4] = 245; dot[(16 * w + 16) * 4 + 1] = 245; dot[(16 * w + 16) * 4 + 2] = 245;
  const rDot = analyzePixelGrid(dot, w, h);
  assert.equal(rDot.seamScore, 0);
});

test('spatialStats PBO pipeline, discMask corner exclusion, d2 zoom pops, and ghostWindowMax isolation', () => {
  let now = 5000;
  const anoms = [];
  const t = createFidelityTracker({
    nowFn: () => now,
    spatialStats: true,
    onAnomaly: (ev) => anoms.push(ev),
  });
  const gl = createMockWebGL2();
  assert.equal(t.attachGL(gl, { id: 1 }), true);
  assert.equal(gl.stats.programsCreated, 3, 'DS + REDUCE + STATS programs compiled');
  assert.equal(gl.stats.buffersCreated, 3, 'two ordinary slots and one boundary reserve, each sharing a PBO for pop and stats');

  const tex = { id: 88 };
  const tex2 = { id: 89 };
  // Frame 1 establishes prevValid
  t.sampleFrame(tex, 800, 800, { speedPx: 0 });

  // Build 4x4 stats buffer where ONLY corner blocks outside a centered circle of radius 0.35 are white+flat,
  // while inner 4 center blocks are textured mid-luma -> discMask should exclude corners!
  function makeDiscMaskStats({ innerFine = 24, cornerWhite = true } = {}) {
    const arr = new Uint8Array(64);
    for (let i = 0; i < 16; i++) {
      const bx = i & 3;
      const by = i >> 2;
      const inMid = (bx === 1 || bx === 2) && (by === 1 || by === 2);
      const off = i * 4;
      if (inMid) {
        arr[off] = 128; arr[off + 1] = 45; arr[off + 2] = innerFine; arr[off + 3] = 20;
      } else if (cornerWhite) {
        arr[off] = 252; arr[off + 1] = 2; arr[off + 2] = 2; arr[off + 3] = 250;
      } else {
        arr[off] = 120; arr[off + 1] = 45; arr[off + 2] = innerFine; arr[off + 3] = 20;
      }
    }
    return arr;
  }

  for (let k = 0; k < 2; k++) {
    now += 16;
    gl.pushPboPayload(makeFakePboBytes({ l: 1, hf: 1, c: 1 }));
    gl.pushPboPayload(makeDiscMaskStats({ innerFine: 24, cornerWhite: true }));
    t.sampleFrame(k & 1 ? tex : tex2, 800, 800, {
      discMask: [0.35, 0.35, 1.0],
      aspect: 1.0,
      speedPx: 0,
    });
    now += 16;
    t.pollReadback(now);
  }
  let st = t.get();
  assert.equal(st.anomalies.some((a) => a.kind === 'white-swath'), false, 'light-mode disc corners must not trigger white-swath');

  // Now feed 3 zoom frames where meanFine jumps abruptly on frame 3 (d2 sharpness pop)
  for (const fineVal of [24, 24, 90]) {
    now += 20;
    gl.pushPboPayload(makeFakePboBytes({ l: 2, hf: 2, c: 2 }));
    gl.pushPboPayload(makeDiscMaskStats({ innerFine: fineVal, cornerWhite: false }));
    t.sampleFrame(tex, 800, 800, { zooming: true, zoomRatio: 1.15, speedPx: 80, flowPx: 4, discMask: [0.35, 0.35, 1.0], aspect: 1.0 });
    now += 16;
    t.pollReadback(now);
  }
  now += 400;     // (judged with the looks after it, or 400 ms later)
  st = t.get();
  assert.ok(st.events.some((e) => e.kind === 'zoom-sharpen-pop'), 'd2 sharpness jump during zoom triggers zoom-sharpen-pop');

  // Blank canvas after textured frames triggers content-vanished (requires >= 2 blank samples; more of one tone below)
  const w = 32, h = 32;
  const blank = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) blank[i * 4 + 3] = 255;
  now += 20;
  t.sampleCanvasPixels(blank, w, h, { t: now, source: 'chain', picture: 1 });
  now += 17;
  t.sampleCanvasPixels(blank, w, h, { t: now, source: 'chain', picture: 2 });
  assert.ok(!t.get().anomalies.some((a) => a.kind === 'content-vanished'), 'two pictures that come one after the other are one look at what lasts');
  now += 83;
  t.sampleCanvasPixels(blank, w, h, { t: now, source: 'chain', picture: 7 });
  st = t.get();
  assert.ok(st.anomalies.some((a) => a.kind === 'content-vanished'));

  // ghostWindowMax serial isolation across episodes (sustained >= 2 moving samples; single-frame jump suppressed)
  t.sampleGhosting({ stepPx: 14, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, t: now });
  const wSingle = t.ghostWindowMax(-1);
  assert.equal(wSingle.grade, 'none', 'single-frame jump must not spike ghostMax');
  assert.equal(wSingle.ghostFrames, 0);
  now += 17;
  t.sampleGhosting({ stepPx: 14, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, t: now });
  const w1 = t.ghostWindowMax(wSingle.serial);
  assert.equal(w1.grade, 'severe');
  assert.equal(w1.ghostFrames, 1);
  assert.ok(w1.stepPx >= 14);
  now += 20;
  t.sampleGhosting({ stepPx: 0.2, dtMs: 16.67, drawHz: 60, t: now });
  const w2 = t.ghostWindowMax(w1.serial);
  assert.equal(w2.grade, 'none');
  assert.equal(w2.ghostFrames, 0);
  assert.equal(w2.samples, 1);
  assert.ok(anoms.length >= 1);
});

test('computeCameraFidelityMotion tracks exact UHP Borel warpZoom without false horizontal rotation', () => {
  const W = 390;
  const H = 500;
  for (const [uhpAngle, zoom] of [[0, 1], [1.23, 1], [0.7, 2.5]]) {
    const G = chartGeom('uhp', W, H, uhpAngle, zoom);
    const uvV0 = toUhp(G, unproject(G, W * 0.50, H * 0.78).p);
    const uvV1 = toUhp(G, unproject(G, W * 0.52, H * 0.22).p);
    const motV = uhpBorelMotion(uhpAngle, uvV0, uvV1);
    const stepV = motV.part(0.15);
    const trueLam = Math.exp(motV.logLam * 0.15);
    const cmV = computeCameraFidelityMotion({
      kind: 'H',
      chart: 'uhp',
      W,
      H,
      zoom,
      prevZoom: zoom,
      uhpAngle,
      frameAccH: so21StepToPSU(stepV),
      dtSec: 1 / 60,
    });
    assert.equal(cmV.zoomRatio, 1, `zoomRatio stays 1 without pattern zoom (ang=${uhpAngle}, zoom=${zoom})`);
    assert.ok(Math.abs(cmV.warpZoom - trueLam) < 1e-4, `warpZoom=${cmV.warpZoom} vs lam=${trueLam}`);
    assert.ok(Math.abs(cmV.rotRad) < 1e-5, `rotRad=${cmV.rotRad} must be zero under UHP Borel vertical swipe`);

    // Verify REDUCE_FS inverse mapping recovers pre-image UV across the canvas
    for (const u of [0.2, 0.5, 0.8]) {
      for (const v of [0.2, 0.5, 0.8]) {
        const pPrev = unproject(G, u * W, (1 - v) * H).p;
        const qCurr = projectInto(G, apply(stepV, pPrev), [0, 0, 0]);
        const uCurr = qCurr[0] / W;
        const vCurr = 1 - qCurr[1] / H;
        const predU = 0.5 + ((uCurr - 0.5) - cmV.shiftUv[0]) / cmV.warpZoom;
        const predV = 0.5 + ((vCurr - 0.5) - cmV.shiftUv[1]) / cmV.warpZoom;
        const errPx = Math.hypot((predU - u) * W, (predV - v) * H);
        assert.ok(errPx < 1e-3, `UHP inverse error too large (${errPx} px) at ang=${uhpAngle}, zoom=${zoom}`);
      }
    }

    // Pure horizontal parabolic translation must not inject bogus Xv.k rotation
    const uvH0 = toUhp(G, unproject(G, W * 0.22, H * 0.50).p);
    const uvH1 = toUhp(G, unproject(G, W * 0.78, H * 0.50).p);
    const stepH = uhpBorelMotion(uhpAngle, uvH0, uvH1).part(0.15);
    const cmH = computeCameraFidelityMotion({
      kind: 'H',
      chart: 'uhp',
      W,
      H,
      zoom,
      prevZoom: zoom,
      uhpAngle,
      frameAccH: so21StepToPSU(stepH),
      dtSec: 1 / 60,
    });
    assert.ok(Math.abs(cmH.warpZoom - 1) < 1e-4, `horizontal UHP translation warpZoom=${cmH.warpZoom}`);
    assert.ok(Math.abs(cmH.rotRad) < 1e-5, `horizontal UHP translation rotRad=${cmH.rotRad}`);
  }

  // sampleFrame honors opts.warpZoom for uZoomRatio while falling back to opts.zoomRatio
  const gl = createMockWebGL2();
  const tracker = createFidelityTracker({ now: () => 100 });
  tracker.attachGL(gl, { id: 1 });
  const tex = { id: 12 };
  tracker.sampleFrame(tex, 512, 512, { speedPx: 0 });
  gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0 }));
  tracker.sampleFrame(tex, 512, 512, { shiftUv: [0.01, 0.08], zoomRatio: 1, warpZoom: 1.22 });
  gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0 }));
  tracker.sampleFrame(tex, 512, 512, { shiftUv: [0.02, -0.01], zoomRatio: 1.05 });
  assert.deepEqual(gl.stats.reduceUniforms[0], { shiftUv: [0.01, 0.08], zoomRatio: 1.22 });
  assert.deepEqual(gl.stats.reduceUniforms[1], { shiftUv: [0.02, -0.01], zoomRatio: 1.05 });
});

test('sampleDragCadence distinguishes steady held drags from 0/20/0/20 beat-aliased jerks and resets on release or pause', () => {
  let now = 1000;
  const t = createFidelityTracker({ nowFn: () => now });

  // 1. Steady held drag (10 px/frame) -> 0 jerks
  for (let i = 0; i < 24; i++) {
    now += 16.67;
    const res = t.sampleDragCadence({ holding: true, moving: true, stepPx: 10, dtMs: 16.67, t: now });
    assert.equal(res.jerk, false);
  }
  assert.equal(t.get().dragCadence.jerks, 0);
  assert.equal(t.get().anomalies.some((a) => a.kind === 'drag-cadence-jerk'), false);

  // 2. Release resets cleanly; oscillating 0 / 20 / 0 / 20 held drag triggers drag-cadence-jerk
  t.sampleDragCadence({ holding: false, moving: false, stepPx: 0, dtMs: 16.67, t: now });
  for (let i = 0; i < 24; i++) {
    now += 16.67;
    const stepPx = i % 2 === 0 ? 0 : 20;
    t.sampleDragCadence({ holding: true, moving: stepPx > 0, stepPx, dtMs: 16.67, t: now });
  }
  let st = t.get();
  assert.ok(st.dragCadence.jerks >= 1, `expected >= 1 jerk, got ${st.dragCadence.jerks}`);
  assert.ok(st.dragCadence.worstCv >= 0.75);
  assert.ok(st.dragCadence.worstZeroFrac >= 0.22);
  const anom = st.anomalies.find((a) => a.kind === 'drag-cadence-jerk');
  assert.ok(anom);
  assert.ok(anom.cv >= 0.75 && anom.zeroFrac >= 0.22 && anom.maxStepPx >= 20 && anom.streak >= 10);

  // 3. Pause > 180 ms resets streak cleanly without carrying over into a fresh steady drag
  now += 220;
  for (let i = 0; i < 16; i++) {
    now += 16.67;
    const res = t.sampleDragCadence({ holding: true, moving: true, stepPx: 12, dtMs: 16.67, t: now });
    assert.equal(res.streak, 0);
  }

  t.reset();
  assert.deepEqual(t.get().dragCadence, { jerks: 0, worstCv: 0, worstZeroFrac: 0 });
});

test('evaluateVisualAnomalies flags blurry Peirce/UHP grade mismatches without false positives on sparse light scenes', () => {
  const w = 32, h = 32;

  // 1. Sparse light scene: white background (#f3faf8) with thin dark outer ring and empty white center
  const sparseLight = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const onRim = x === 3 || x === w - 4 || y === 3 || y === h - 4;
      if (onRim) {
        sparseLight[o] = 35; sparseLight[o + 1] = 40; sparseLight[o + 2] = 48;
      } else {
        sparseLight[o] = 243; sparseLight[o + 1] = 250; sparseLight[o + 2] = 248;
      }
      sparseLight[o + 3] = 255;
    }
  }
  let now = 5000;
  const tSparse = createFidelityTracker({ nowFn: () => now });
  tSparse.sampleMetrics({ ppt: 1.0, source: 'chain' });
  for (let i = 0; i < 5; i++) {
    now += 500;
    tSparse.sampleCanvasPixels(sparseLight, w, h, { t: now, source: 'chain' });
  }
  assert.equal(tSparse.get().anomalies.some((a) => a.kind === 'center-pixelated'), false, 'sparse light scene must not emit center-pixelated');

  // 2. Blurry Peirce/UHP view where reported grade is sharp while empirical imgSharpness is blurry (wide soft ramps)
  const blurryGrad = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      // 16px-period triangle wave (broad 8px blur ramp -> high meanEdge, low imgSharpness < 0.45)
      const phase = Math.abs(((x + y) % 16) - 8) / 8;
      const v = Math.round(30 + 180 * phase);
      blurryGrad[o] = v; blurryGrad[o + 1] = v; blurryGrad[o + 2] = v; blurryGrad[o + 3] = 255;
    }
  }
  now = 5000;
  const tPeirce = createFidelityTracker({ nowFn: () => now });
  tPeirce.sampleMetrics({ ppt: 1.1, simPpt: 3.4, source: 'fluid-s' });
  assert.equal(tPeirce.get().grade, 'sharp');
  for (let i = 0; i < 4; i++) {
    now += 500;
    tPeirce.sampleCanvasPixels(blurryGrad, w, h, { t: now, source: 'fluid-s', isHyperbolicDisc: false });
  }
  const mismatch = tPeirce.get().anomalies.find((a) => a.kind === 'center-pixelated');
  assert.ok(mismatch, 'blurry Peirce/UHP view with sharp reportedGrade must emit center-pixelated');
  assert.equal(mismatch.reportedGrade, 'sharp');
});

test('sampleFrame skipCompare refreshes stale baseline without recording a false visual-jump pop', () => {
  let now = 1000;
  const t = createFidelityTracker({ nowFn: () => now });
  const gl = createMockWebGL2();
  t.attachGL(gl, { id: 1 });
  const tex = { id: 7 };

  // Capture initial idle frame
  t.sampleFrame(tex, 512, 512, { speedPx: 0 });
  assert.equal(gl.stats.readPixelsCalls.length, 0);

  // Simulate 900ms mobile idle skip followed by a wakeup frame (no readPixels/PBO compare emitted)
  now += 900;
  t.sampleFrame(tex, 512, 512, { speedPx: 4, moving: true, skipCompare: true });
  assert.equal(gl.stats.readPixelsCalls.length, 0, 'skipCompare must refresh baseline without PBO compare');

  // Subsequent frame compares cleanly against the refreshed baseline
  now += 16;
  gl.pushPboPayload(makeFakePboBytes({ l: 1, hf: 1 }));
  t.sampleFrame(tex, 512, 512, { speedPx: 4, moving: true });
  assert.equal(gl.stats.readPixelsCalls.length, 1);
  now += 16;
  t.pollReadback(now);
  assert.equal(t.get().pops, 0);
});

test('effectiveGrade downgrades on sustained empirical blur and cold-start blank-screen waits for 6 blank frames', () => {
  const w = 32, h = 32;
  const blank = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) blank[i * 4 + 3] = 255;

  let now = 10000;
  const tc = createFidelityTracker({ nowFn: () => now });
  for (let i = 0; i < 5; i++) {
    now += 200;
    tc.sampleCanvasPixels(blank, w, h, { t: now, source: 'fluid-h' });
  }
  assert.equal(tc.get().anomalies.some((a) => a.kind === 'blank-screen'), false, 'first 5 blank frames before first valid frame must not trigger blank-screen');
  now += 200;
  tc.sampleCanvasPixels(blank, w, h, { t: now, source: 'fluid-h' });
  assert.equal(tc.get().anomalies.some((a) => a.kind === 'blank-screen'), true, '6th sustained blank frame triggers blank-screen');

  // Empirical blur downgrades sharp geometric grade after 3 samples and recovers on sharp frames
  const blurryGrad = new Uint8Array(w * h * 4);
  const sharpChecker = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const phase = Math.abs(((x + y) % 16) - 8) / 8;
      const vb = Math.round(30 + 180 * phase);
      blurryGrad[o] = vb; blurryGrad[o + 1] = vb; blurryGrad[o + 2] = vb; blurryGrad[o + 3] = 255;
      const vs = ((x + y) & 1) ? 235 : 25;
      sharpChecker[o] = vs; sharpChecker[o + 1] = vs; sharpChecker[o + 2] = vs; sharpChecker[o + 3] = 255;
    }
  }
  now = 20000;
  const tb = createFidelityTracker({ nowFn: () => now });
  tb.sampleMetrics({ ppt: 1.0, simPpt: 3.6, source: 'fluid-s' });
  assert.equal(tb.get().grade, 'sharp');
  for (let i = 0; i < 3; i++) {
    now += 300;
    tb.sampleCanvasPixels(blurryGrad, w, h, { t: now, source: 'fluid-s', isHyperbolicDisc: false });
  }
  assert.ok(tb.get().grade === 'soft' || tb.get().grade === 'blurry', `expected empirical blur downgrade, got ${tb.get().grade}`);
  now += 300;
  tb.sampleCanvasPixels(sharpChecker, w, h, { t: now, source: 'fluid-s', isHyperbolicDisc: false });
  assert.equal(tb.get().grade, 'sharp', 'recovers back to sharp when scene is crisp');

  // Unzoomed smooth fluid (ppt=1.0, simPpt=1.0, childActive=false) must NOT falsely downgrade grade to blurry/soft
  tb.reset();
  tb.sampleMetrics({ ppt: 1.0, simPpt: 1.0, childActive: false, source: 'fluid-s' });
  for (let i = 0; i < 4; i++) {
    now += 300;
    tb.sampleCanvasPixels(blurryGrad, w, h, { t: now, source: 'fluid-s', isHyperbolicDisc: false });
  }
  assert.equal(tb.get().grade, 'sharp', 'unzoomed smooth fluid stays sharp without simMismatch/physMismatch/childActive');
});

test('shutter attenuation dampens normal moving Play while catching slow Play jerks and fast swipes', () => {
  let now = 30000;
  const t = createFidelityTracker({ nowFn: () => now });
  const gl = createMockWebGL2();
  assert.equal(t.attachGL(gl, { id: 1 }), true);
  t.sampleMetrics({ ppt: 1.2, source: 'fluid-h' });

  const tex = { id: 55 };
  t.sampleFrame(tex, 800, 600, { speedPx: 4, moving: true, shuttering: true });

  // Normal moving Play (hf=50, dHF ≈ 0.196, speedPx=4, shuttering=true):
  // baseline shutterMix=0.65 keeps steady motion below 0.18 (0 false pops).
  now += 16;
  gl.pushPboPayload(makeFakePboBytes({ l: 14, hf: 50, c: 28 }));
  t.sampleFrame(tex, 800, 600, { speedPx: 4, moving: true, shuttering: true });
  now += 16;
  t.pollReadback(now);
  let st = t.get();
  assert.equal(st.pops, 0, 'normal moving Play dHF=0.196 at speedPx=4 with shuttering=true must stay 0 pops');
  assert.ok(st.lastScore < 0.18, `expected smooth Play score < 0.18, got ${st.lastScore}`);

  // Genuine slow Play jerk (hf=76, dHF ≈ 0.298, speedPx=4, shuttering=true):
  // catches real jerks even under shuttering (score > 0.18 -> pop!).
  now += 450;     // (beside a picture of the same motion half a second ago it is no more than half as strong again: that is motion)
  gl.pushPboPayload(makeFakePboBytes({ l: 20, hf: 76, c: 42 }));
  t.sampleFrame(tex, 800, 600, { speedPx: 4, moving: true, shuttering: true });
  now += 16;
  t.pollReadback(now);
  assert.equal(t.get().pops, 0, 'the pictures after it are waited for');
  now += 400;
  st = t.get();
  assert.equal(st.pops, 1, 'dHF=0.298 jerk at speedPx=4 with shuttering=true must trigger a pop');
  assert.ok(st.events[0].score > 0.18, `expected jerk score > 0.18, got ${st.events[0].score}`);

  // Same dHF ≈ 0.298 during fast swipe (speedPx=28, shuttering=true):
  // full shutter attenuation + speed denominator keeps fast swipes dampened below threshold.
  now += 350;
  gl.pushPboPayload(makeFakePboBytes({ l: 20, hf: 76, c: 42 }));
  t.sampleFrame(tex, 800, 600, { speedPx: 28, moving: true, shuttering: true });
  now += 16;
  t.pollReadback(now);
  st = t.get();
  assert.equal(st.pops, 1, 'dHF=0.298 at speedPx=28 with shuttering=true must remain below threshold');
  assert.ok(st.lastScore < 0.18, `expected fast-swipe score < 0.18, got ${st.lastScore}`);
});

test('spherical fluid empirical blur detection upgrades *432 and 2*2 views promptly without false positives on crisp patterns', async () => {
  let now = 40000;
  const t = createFidelityTracker({ nowFn: () => now, spatialStats: true });
  const gl = Object.assign(createMockWebGL2(), { blendFunc() {}, blendEquation() {} });
  assert.equal(t.attachGL(gl, { id: 1 }), true);
  const tex = { id: 66 };

  function makeGlobeStats({ lLo = 95, lHi = 175, e = 26, f = 4, fl = 180 } = {}) {
    const arr = new Uint8Array(64);
    for (let i = 0; i < 16; i++) {
      const bx = i & 3;
      const by = i >> 2;
      const off = i * 4;
      arr[off] = ((bx + by) & 1) ? lHi : lLo;
      arr[off + 1] = e;
      arr[off + 2] = f;
      arr[off + 3] = fl;
    }
    return arr;
  }

  // *432 globe: ppt=1.38 (sharp geometrically), simPpt=5.52 (coarse sim grid), centerBlurRatio=1.0, imgSharpness~0.20
  t.sampleMetrics({ ppt: 1.38, worstPpt: 1.38, simPpt: 5.52, source: 'fluid-s' });
  assert.equal(t.get().grade, 'sharp');

  t.sampleFrame(tex, 800, 800, { discMask: [0.42, 0.42, 0.5], aspect: 1.0, speedPx: 0 });
  // 2 consecutive blurry PBO stats (low-contrast meanEdge ~ 0.039, imgSharpness ~ 0.20) upgrade within 2 samples
  for (let i = 0; i < 2; i++) {
    now += 120;
    gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0, c: 0 }));
    gl.pushPboPayload(makeGlobeStats({ lLo: 95, lHi: 175, e: 10, f: 2, fl: 190 }));
    t.sampleFrame(tex, 800, 800, { discMask: [0.42, 0.42, 0.5], aspect: 1.0, speedPx: 0 });
    now += 16;
    t.pollReadback(now);
  }
  assert.equal(t.hasValidSpatial(), true);
  assert.equal(t.grade(), 'blurry', 'the per-frame grade includes empirical blur');
  assert.equal(t.get().grade, 'blurry', 'blurry *432/2*2 globe with simPpt=5.52 must upgrade to blurry within 2 samples');
  assert.deepEqual(fidelityMark(t.get(), now), {
    popsText: '0 pops',
    popTone: 'muted',
    grade: 'blurry',
    gradeTone: 'bad',
    ghostFrames: 0,
    ghostText: '',
    ghostTone: 'muted',
    ghostGrade: 'none',
    ghostScore: 0,
    ghostMax: 0,
    lastGhostAt: -Infinity,
  });

  // Quantized-zero meanFine (f=0) with real meanEdge still detects severe blur
  t.reset();
  t.sampleMetrics({ ppt: 1.38, worstPpt: 1.38, simPpt: 5.52, source: 'fluid-s' });
  for (let i = 0; i < 2; i++) {
    now += 120;
    gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0, c: 0 }));
    gl.pushPboPayload(makeGlobeStats({ lLo: 100, lHi: 180, e: 20, f: 0, fl: 220 }));
    t.sampleFrame(tex, 800, 800, { discMask: [0.42, 0.42, 0.5], aspect: 1.0, speedPx: 0 });
    now += 16;
    t.pollReadback(now);
  }
  assert.equal(t.get().grade, 'blurry', 'quantized-zero fineEdge with active edges still grades as blurry');

  // Crisp spherical pattern (imgSharpness ~ 0.78) stays sharp with zero false positives and recovers grade
  for (let i = 0; i < 2; i++) {
    now += 120;
    gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0, c: 0 }));
    gl.pushPboPayload(makeGlobeStats({ lLo: 85, lHi: 185, e: 45, f: 35, fl: 40 }));
    t.sampleFrame(tex, 800, 800, { discMask: [0.42, 0.42, 0.5], aspect: 1.0, speedPx: 0 });
    now += 16;
    t.pollReadback(now);
  }
  assert.equal(t.get().grade, 'sharp', 'crisp spherical pattern must stay/recover to sharp even with simPpt=5.52');

  // Verify page-meter reflects effectiveGrade() and updates paint when runFidelityReadback changes grade (even with 0 pops)
  const { createPageMeter } = await import('../src/page-meter.js');
  let paintCalls = 0;
  const mockCtx = {
    setTransform() {},
    clearRect() {},
    measureText: (s) => ({ width: String(s).length * 6 }),
    beginPath() {},
    arc() {},
    fill() {},
    stroke() {},
    fillText() { paintCalls += 1; },
  };
  const meter = createPageMeter({
    rootEl: { classList: { toggle() {}, add() {} } },
    fpsBtn: null,
    fpsCanvas: { clientWidth: 412, width: 412, height: 16, getContext: () => mockCtx },
    getSkipLog: () => null,
    getModel: () => ({ kind: 'S' }),
    getDisc: () => ({ isGlActive: () => false }),
    getPrint: () => ({ kind: 'jets' }),
    getFluid: () => ({ getGlContext: () => ({ gl, emptyVao: { id: 1 } }), hasDomain: () => true, isActive: () => true }),
    getChainGl: () => null,
    getC2El: () => null,
    getMotionPacer: () => ({ snapshot: () => ({ hz: 60, div: 1 }), hz: () => 60, div: () => 1, drawHz: () => 60 }),
    getGovernor: () => null,
    getTimes: () => null,
    getFrameDrawCount: () => 1,
    isInTick: () => false,
    isDark: () => false,
    isShown2: () => true,
    fluidy: () => true,
    activeChart: () => 'globe',
    fitMain: () => {},
    onEndPatternStreak: () => {},
  });
  const emptyVao = { id: 1 }, engine = { getGlContext: () => ({ gl, emptyVao }) };   // (the same one each time, as the fluid gives it)
  meter.ensureFidelityGlAttached(engine);
  await meterMade();
  meter.ensureFidelityGlAttached(engine);
  // (the line is up: put away, as a visitor has it, it is not painted)
  meter.setTopline(true, false);
  await new Promise((r) => setTimeout(r, 30)); paintCalls = 0;
  meter.fidelity.sampleMetrics({ ppt: 1.38, worstPpt: 1.38, simPpt: 5.52, source: 'fluid-s' });
  meter.fidelity.sampleFrame(tex, 800, 800, { discMask: [0.42, 0.42, 0.5], aspect: 1.0, speedPx: 0 });
  for (let i = 0; i < 2; i++) {
    gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0, c: 0 }));
    gl.pushPboPayload(makeGlobeStats({ lLo: 95, lHi: 175, e: 12, f: 2, fl: 190 }));
    meter.fidelity.sampleFrame(tex, 800, 800, { discMask: [0.42, 0.42, 0.5], aspect: 1.0, speedPx: 0 });
    meter.runFidelityReadback(false);
  }
  assert.equal(meter.meterFace().grade, 'blurry');
  assert.equal(meter.fidelityApi().get().grade, 'blurry');
  for (let w = 0; w < 25 && paintCalls === 0; w++) {
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.ok(paintCalls > 0, 'page-meter schedules repaint when effectiveGrade changes with 0 pops');
  meter.clearFidelityReadbackTimer();
  meter.fidelity.dispose();
});

test('full blur stays quiet across zoom, pan and drag even when the model predicts separated samples', () => {
  // 432 globe Jets, Quotient, and fast pans like 15764. The raw score
  // remains useful to compare exposure methods outside the live meter.
  for (const [stepPx, blurTaps, blurSteps] of [
    [58.66, 43, 1.4587], [244, 32, 2], [99.44, 8, 1],
    ...[360, 400, 482].flatMap(step => [8, 182, 420].map(taps => [step, taps, 1])),
  ]) {
    let t = 1000;
    const alerts = [];
    const f = createFidelityTracker({ nowFn: () => t, onAnomaly: ev => alerts.push(ev) });
    const full = { stepPx, blurTaps, blurPasses: blurTaps < 100 ? 1 : 2, blurSteps,
      dtMs: 1000 / 60, drawHz: 60, edgeContrast: 1, blurActive: true };
    if (blurTaps !== 420) assert.ok(computePerceptualGhosting(full).score >= 0.40);
    for (const pause of [0, 2200]) {
      t += pause;
      const before = f.ghostWindowMax(Infinity);
      for (let i = 0; i < 3; i++) {
        const sample = f.sampleGhosting({ ...full, t: t += 17 });
        assert.equal(sample.counted, false);
        assert.equal(sample.score, 0);
      }
      for (const g of [f.ghostWindowMax(before), f.ghostWindowMax(-1), f.get().ghost]) {
        assert.equal(g.ghostFrames, 0);
        assert.equal(g.maxScore, 0);
        assert.equal(g.grade, 'none');
        assert.ok(Math.abs(g.stepPx - stepPx) < 1e-4);
        assert.equal(g.shutterCoveredPct, 100);
      }
    }
    assert.equal(alerts.length, 0);
    const before = f.ghostWindowMax(Infinity);
    const sharp = f.sampleGhosting({ ...full, blurActive: false, t: t += 17 });
    assert.equal(sharp.counted, true);
    assert.equal(f.ghostWindowMax(before).ghostFrames, 1);
    assert.ok(alerts.some(a => a.kind === 'severe-ghosting'));
    const recovered = f.ghostWindowMax(Infinity);
    f.sampleGhosting({ ...full, t: t += 17 });
    assert.equal(f.ghostWindowMax(recovered).maxScore, 0);
    assert.equal(f.get().ghost.ghostFrames, 1);
    f.reset();
    f.suppress(500);
    assert.equal(f.sampleGhosting({ ...full, blurActive: false, t: t += 10 }).counted, false);
    assert.equal(f.ghostWindowMax(-1).stepPx, 0);
    f.dispose();
  }
});

test('a blur flag cannot conceal a missing exposure, a single pose or an incomplete step', () => {
  const f = createFidelityTracker({ nowFn: () => 1000 });
  let t = 1000;
  const sample = (opts) => f.sampleGhosting({ stepPx: 42, t: t += 17, blurTaps: 96, blurSteps: 1, blurActive: true, ...opts });
  for (const broken of [{ blurTaps: 1 }, { blurTaps: 0 }, { blurSteps: 0 }, { blurSteps: NaN }]) {
    const result = sample(broken);
    assert.equal(result.counted, true);
    assert.equal(result.shutterActive, false);
  }
  assert.equal(f.get().ghost.shutterCoveredFrames, 0);
  assert.equal(sample({ blurSteps: 0.5 }).counted, true);
  assert.equal(sample({ blurSteps: 0.999 }).counted, false);
  assert.equal(sample({ unblurredMarks: true }).counted, true);
  assert.equal(f.get().ghost.shutterCoveredFrames, 3);
  f.dispose();
});

test('a target resize preserves motion history and respects existing view-change suppression', () => {
  let t = 1000;
  const f = createFidelityTracker({ nowFn: () => t });
  const drag = () => f.sampleGhosting({ t: t += 17, stepPx: 7, blurActive: false });
  assert.equal(drag().counted, false);
  f.suppress(350, { keepGhostMotion: true });
  assert.equal(drag().counted, true);
  f.suppress(100);
  f.suppress(350, { keepGhostMotion: true });
  assert.equal(drag().counted, false);
  t += 100;
  assert.equal(drag().counted, true);
  f.dispose();
});

test('zoom/wheel ghosting: 180ms gap reset, unblurred single-step >= 18px jump, cooldown anomalies, and page-meter surface/reset', async () => {
  let now = 2000;
  const anoms = [];
  const t = createFidelityTracker({
    nowFn: () => now,
    onAnomaly: (ev) => anoms.push(ev),
  });

  // 0. Suppressed frames (view-switch / load) never increment ghostFrames or leak into ghostMax
  t.suppress(500);
  now += 50;
  const rSup1 = t.sampleGhosting({ stepPx: 22, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: now });
  now += 17;
  const rSup2 = t.sampleGhosting({ stepPx: 22, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: now });
  assert.equal(rSup1.counted, false);
  assert.equal(rSup2.counted, false);
  assert.equal(t.get().ghost.ghostFrames, 0);
  assert.equal(t.get().ghost.maxScore, 0);
  assert.equal(t.get().ghost.lastGhostAt, -Infinity);
  now += 500; // past suppressUntil

  // 1. Sub-18px jump (< 18) suppressed on 1st tick, but consecutive discrete wheel ticks (80ms apart <= 180ms) sustain
  const r1 = t.sampleGhosting({ stepPx: 5.5, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: now });
  assert.ok(r1.score <= 0.25, 'first sub-18px jump capped at 0.25');
  assert.equal(r1.counted, false);
  assert.equal(t.get().ghost.ghostFrames, 0);
  assert.equal(t.get().ghost.lastGhostAt, -Infinity);

  now += 80; // within 180ms window
  const r2 = t.sampleGhosting({ stepPx: 5.5, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: now });
  assert.ok(r2.score >= 0.40 && r2.score < 0.70, `discrete wheel ticks 80ms apart sustain moderate ghosting (got ${r2.score})`);
  assert.equal(r2.counted, true);
  assert.equal(t.get().ghost.ghostFrames, 1);
  assert.equal(t.get().ghost.lastGhostAt, now);
  assert.equal(anoms.filter((a) => a.kind === 'moderate-ghosting').length, 1);

  // 2. Gap > 180ms resets prevGhostStep (no stale carry across minutes)
  now += 300;
  const rGap = t.sampleGhosting({ stepPx: 5.5, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: now });
  assert.ok(rGap.score <= 0.25, 'gap > 180ms must reset prevGhostStep');
  assert.equal(rGap.counted, false);
  assert.equal(t.get().ghost.ghostFrames, 1);

  // 3. Unblurred large single-step jump (>= 18px) registers immediately as severe-ghosting
  now += 500;
  const sBeforeJump = t.ghostWindowMax(-1).serial;
  const rJump = t.sampleGhosting({ stepPx: 22, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: now });
  assert.ok(rJump.score >= 0.70, 'unblurred >= 18px jump registers immediately without 0.25 cap');
  assert.equal(rJump.counted, true);
  assert.equal(t.get().ghost.ghostFrames, 2);
  assert.equal(t.ghostWindowMax(sBeforeJump).ghostFrames, 1);
  assert.equal(t.get().ghost.grade, 'severe');
  assert.equal(t.get().ghost.lastGhostAt, now);
  assert.equal(anoms.filter((a) => a.kind === 'severe-ghosting').length, 1);

  // Cooldown suppresses duplicate severe-ghosting within ANOMALY_COOLDOWN_MS (1500ms), then emits again after cooldown
  now += 200;
  t.sampleGhosting({ stepPx: 24, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: now });
  assert.equal(t.get().ghost.ghostFrames, 3);
  assert.equal(anoms.filter((a) => a.kind === 'severe-ghosting').length, 1);
  now += 1600;
  t.sampleGhosting({ stepPx: 24, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: now });
  assert.equal(t.get().ghost.ghostFrames, 4);
  assert.equal(anoms.filter((a) => a.kind === 'severe-ghosting').length, 2);

  // 4. resetMetrics() clears ghost state & lastGhostAt
  t.resetMetrics();
  assert.equal(t.get().ghost.ghostFrames, 0);
  assert.equal(t.get().ghost.maxScore, 0);
  assert.equal(t.get().ghost.grade, 'none');
  assert.equal(t.get().ghost.lastGhostAt, -Infinity);

  // 5. page-meter meterFace + paintLatency surface ghost/ghost! and fit on 360px phone width, while none/mild preserves exact format
  const { createPageMeter } = await import('../src/page-meter.js');
  const drawnTexts = [];
  const mockCtx = {
    font: '',
    setTransform() {},
    clearRect() {},
    measureText: (s) => ({ width: String(s).length * 5.8 }),
    beginPath() {},
    arc() {},
    fill() {},
    stroke() {},
    fillText(txt) { drawnTexts.push(String(txt)); },
  };
  let resetHandler = null;
  const mockBtn = {
    title: '',
    style: { setProperty() {} },
    setAttribute() {},
    addEventListener(ev, fn) { if (ev === 'click') resetHandler = fn; },
  };
  const meter = createPageMeter({
    rootEl: { classList: { toggle() {}, add() {} } },
    fpsBtn: mockBtn,
    fpsCanvas: { clientWidth: 348, width: 348, height: 16, getContext: () => mockCtx },
    getSkipLog: () => null,
    getModel: () => ({ kind: 'E' }),
    getDisc: () => ({ isGlActive: () => false }),
    getPrint: () => ({ kind: 'jets' }),
    getFluid: () => ({ getGlContext: () => null, hasDomain: () => false, isActive: () => false }),
    getChainGl: () => null,
    getC2El: () => null,
    getMotionPacer: () => ({ snapshot: () => ({ hz: 60, div: 1 }), hz: () => 60, div: () => 1, drawHz: () => 60 }),
    getGovernor: () => null,
    getTimes: () => null,
    getFrameDrawCount: () => 1,
    isInTick: () => false,
    isDark: () => false,
    isShown2: () => true,
    fluidy: () => false,
    activeChart: () => 'plane',
    fitMain: () => {},
    onEndPatternStreak: () => {},
  });
  meter.setQualityNow({ tier: 0, mode: 'auto' });

  const tBase = Math.ceil(performance.now()) + 1200;

  // Mild ghosting (< 0.40): meterFace().text must stay 100% identical (no ghost segment, no "(page)")
  meter.fidelity.sampleGhosting({ stepPx: 3.2, dtMs: 16.67, drawHz: 60, edgeContrast: 0.7, blurActive: false, t: tBase });
  const mildFace = meter.meterFace(tBase);
  assert.match(mildFace.text, /^\S+ fps · 0 hitches · 0 pops$/);
  assert.doesNotMatch(mildFace.text, /\(page\)/);
  assert.equal(mildFace.ghost, '');
  assert.equal(mildFace.ghostFrames, 0);

  // 1 moderate ghosting frame (after >180ms gap from mild sample) -> '1 ghost' (warn)
  meter.fidelity.sampleGhosting({ stepPx: 5.2, dtMs: 16.67, drawHz: 60, edgeContrast: 0.85, blurActive: false, t: tBase + 250 });
  meter.fidelity.sampleGhosting({ stepPx: 5.2, dtMs: 16.67, drawHz: 60, edgeContrast: 0.85, blurActive: false, t: tBase + 280 });
  const modFace = meter.meterFace(tBase + 280);
  assert.equal(modFace.ghost, '1 ghost');
  assert.equal(modFace.ghostFrames, 1);
  assert.equal(modFace.ghostTone, 'warn');
  assert.match(modFace.text, / · 0 pops · 1 ghost$/);

  // Subsequent severe ghosting frame -> '2 ghosts' (bad) and fits cleanly at 348px canvas width
  meter.fidelity.sampleGhosting({ stepPx: 22, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, blurActive: false, t: tBase + 320 });
  const sevFace = meter.meterFace(tBase + 320);
  assert.equal(sevFace.ghost, '2 ghosts');
  assert.equal(sevFace.ghostFrames, 2);
  assert.equal(sevFace.ghostTone, 'bad');
  assert.match(sevFace.text, / · 0 pops · 2 ghosts$/);
  drawnTexts.length = 0;
  meter.paintLatency(true, tBase + 320);
  assert.ok(drawnTexts.includes('2') && drawnTexts.includes(' ghosts'), 'paintLatency must draw counted ghost segment');
  const fit = meter.getMeterFit();
  assert.ok(fit.px >= 7 && fit.px <= 11, `phone font size stays readable (got ${fit.px})`);

  // Clicking #fps-meter resets ghostFrames/ghostMax/ghostScore/ghostGrade/lastGhostAt and restores baseline meterFace
  assert.ok(resetHandler);
  resetHandler();
  const afterReset = meter.meterFace(tBase + 400);
  assert.equal(afterReset.ghost, '');
  assert.equal(afterReset.ghostFrames, 0);
  assert.equal(afterReset.ghostMax, 0);
  assert.equal(afterReset.ghostScore, 0);
  assert.equal(afterReset.ghostGrade, 'none');
  assert.equal(afterReset.lastGhostAt, -Infinity);
  assert.match(afterReset.text, /^\S+ fps · 0 hitches · 0 pops$/);
  assert.doesNotMatch(afterReset.text, /\(page\)/);
  meter.clearFidelityReadbackTimer();
  meter.fidelity.dispose();
});

test('the ground sample follows the fitted disc and still sees a brightness change inside it', () => {
  const w = 64, h = 64;
  for (const [kind, chart] of [['H', 'disc'], ['H', 'klein'], ['E', 'riemann'], ['E', 'proj'], ['S', 'globe']]) {
    for (const fitW of [1376, 1016]) {
      const { discMask } = computeCameraFidelityMotion({ kind, chart, W: 1376, H: 894, fitW, Rpx: 420 });
      assert.equal(discMask[3], fitW / (2 * 1376), chart);
      const ground = (value, outside) => {
        const bytes = new Uint8Array(w * h * 4);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const d = Math.hypot((x + 0.5) * 1376 / w - fitW / 2, (y + 0.5) * 894 / h - 447);
          const l = d < 420 ? value : outside;
          bytes.set([l, l, l, 255], (y * w + x) * 4);
        }
        return analyzePixelGrid(bytes, w, h, { discMask }).bgLuma;
      };
      assert.equal(ground(19, 19), ground(19, 0), chart);
      assert.ok(ground(65, 0) - ground(19, 0) > 0.17, chart);
    }
  }
});

test('analyzePixelGrid computes motion-invariant descriptors, flipY, discMask, anisotropy, and tightened center-seam', () => {
  const w = 32;
  const h = 32;

  // 1. flipY reverses rows for top/bottom band metrics & partial black detection
  const bottomBlack = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const isBottomBand = y >= 20;
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const v = isBottomBand ? 0 : ((((x >> 1) + (y >> 1)) & 1) ? 210 : 70);
      bottomBlack[o] = v;
      bottomBlack[o + 1] = v;
      bottomBlack[o + 2] = v;
      bottomBlack[o + 3] = 255;
    }
  }
  const topDownRes = analyzePixelGrid(bottomBlack, w, h, { flipY: false });
  assert.ok(topDownRes.botBlackFrac >= 0.99);
  assert.equal(topDownRes.topBlackFrac, 0);
  assert.ok(topDownRes.topSharpness > 0.15);
  assert.ok(topDownRes.botSharpness < 0.01);

  const flippedRes = analyzePixelGrid(bottomBlack, w, h, { flipY: true });
  assert.ok(flippedRes.topBlackFrac >= 0.99);
  assert.equal(flippedRes.botBlackFrac, 0);
  assert.ok(flippedRes.botSharpness > 0.15);
  assert.ok(flippedRes.topSharpness < 0.01);

  // 2. discMask restricts valid/bgLuma/fgCov/rim metrics to inside q <= 0.98
  const discImg = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const vUv = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const uUv = (x + 0.5) / w;
      const q = Math.hypot((uUv - 0.5) / 0.45, (vUv - 0.5) / 0.45);
      const o = (y * w + x) * 4;
      if (q > 0.98) {
        // Outside disc: bright white background
        discImg[o] = 255; discImg[o + 1] = 255; discImg[o + 2] = 255;
      } else if (q >= 0.70) {
        // Rim annulus: saturated orange ring
        discImg[o] = 230; discImg[o + 1] = 120; discImg[o + 2] = 20;
      } else {
        // Core: dark charcoal
        discImg[o] = 20; discImg[o + 1] = 20; discImg[o + 2] = 20;
      }
      discImg[o + 3] = 255;
    }
  }
  const discStats = analyzePixelGrid(discImg, w, h, { discMask: [0.45, 0.45] });
  assert.ok(discStats.bgLuma < 0.15, `dark disc bgLuma expected < 0.15, got ${discStats.bgLuma}`);
  assert.ok(discStats.rimSat > 0.6, `orange rimSat expected > 0.6, got ${discStats.rimSat}`);
  assert.ok(discStats.coreSat < 0.05, `charcoal coreSat expected < 0.05, got ${discStats.coreSat}`);
  assert.ok(discStats.rimContrast > 0.35);
  assert.ok(discStats.whiteFrac < 0.05, 'white corners outside discMask must be excluded');

  // 3. Orientation anisotropy (hvAniso vs diagAniso)
  const hStripes = new Uint8Array(w * h * 4);
  const dStripes = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const vh = ((y >> 1) & 1) ? 220 : 30;
      hStripes[o] = vh; hStripes[o + 1] = vh; hStripes[o + 2] = vh; hStripes[o + 3] = 255;
      const vd = (((x + y) >> 2) & 1) ? 220 : 30;
      dStripes[o] = vd; dStripes[o + 1] = vd; dStripes[o + 2] = vd; dStripes[o + 3] = 255;
    }
  }
  const rH = analyzePixelGrid(hStripes, w, h);
  assert.ok(rH.hvAniso > 0.9, `horizontal stripes hvAniso expected > 0.9, got ${rH.hvAniso}`);
  const rD = analyzePixelGrid(dStripes, w, h);
  assert.ok(rD.hvAniso < 0.15);
  assert.ok(rD.diagAniso > 0.85, `diagonal stripes diagAniso expected > 0.85, got ${rD.diagAniso}`);

  // 4. Center-seam tightening: saturated 442 chain ribbon with moderate luma excess does not false-trigger,
  // while bright neutral white/grey seam or huge excess (> 0.28) still triggers.
  const satChain = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (x === 15 || x === 16) {
        // Saturated orange ribbon: luma ~ 0.58, sat ~ 0.80, flank luma ~ 0.38 -> ex ~ 0.20 (<= 0.28)
        satChain[o] = 225; satChain[o + 1] = 125; satChain[o + 2] = 20;
      } else {
        satChain[o] = 97; satChain[o + 1] = 97; satChain[o + 2] = 97;
      }
      satChain[o + 3] = 255;
    }
  }
  const rSatChain = analyzePixelGrid(satChain, w, h);
  assert.equal(rSatChain.seamScore, 0, 'saturated ribbon with moderate excess must not trigger center-seam');

  const brightNeutralSeam = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const v = (x === 15 || x === 16) ? 185 : 95; // luma 0.725 vs 0.373, sat = 0 -> ex ~ 0.35
      brightNeutralSeam[o] = v; brightNeutralSeam[o + 1] = v; brightNeutralSeam[o + 2] = v; brightNeutralSeam[o + 3] = 255;
    }
  }
  const rBrightNeutral = analyzePixelGrid(brightNeutralSeam, w, h);
  assert.ok(rBrightNeutral.seamScore >= 0.15, `neutral bright seam must still score >= 0.15, got ${rBrightNeutral.seamScore}`);
});

test('evaluateAppearancePop catches thickness/chroma/rim/luma/sharpness/structure/flicker/blank pops and guards fluid warmup', () => {
  const w = 32;
  const h = 32;

  function makePattern({
    bg = [245, 245, 245],
    fg = [25, 25, 25],
    stripeWidth = 2,
    period = 8,
    horizontal = false,
    rimColor = null,
    discMask = null,
    botBlack = false,
    blank = false,
  } = {}) {
    const buf = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      const vUv = (y + 0.5) / h;
      for (let x = 0; x < w; x++) {
        const uUv = (x + 0.5) / w;
        const o = (y * w + x) * 4;
        if (blank) {
          buf[o] = 0; buf[o + 1] = 0; buf[o + 2] = 0; buf[o + 3] = 255;
          continue;
        }
        if (botBlack && y >= Math.floor((2 * h) / 3)) {
          buf[o] = 0; buf[o + 1] = 0; buf[o + 2] = 0; buf[o + 3] = 255;
          continue;
        }
        if (discMask && rimColor) {
          const q = Math.hypot((uUv - 0.5) / discMask[0], (vUv - 0.5) / discMask[1]);
          if (q >= 0.70 && q <= 0.98) {
            buf[o] = rimColor[0]; buf[o + 1] = rimColor[1]; buf[o + 2] = rimColor[2]; buf[o + 3] = 255;
            continue;
          }
        }
        const coord = horizontal ? y : x;
        const isFg = (coord % period) < stripeWidth;
        const c = isFg ? fg : bg;
        buf[o] = c[0]; buf[o + 1] = c[1]; buf[o + 2] = c[2]; buf[o + 3] = 255;
      }
    }
    return buf;
  }

  // 1. thickness-pop: pan-start (thick->thin) AND pan-stop (thin->thick) within 80ms via 40ms opposite-polarity refractory
  let now = 1000;
  const tThick = createFidelityTracker({ nowFn: () => now });
  const thick = makePattern({ bg: [240, 240, 240], fg: [30, 30, 30], stripeWidth: 4, period: 8 });
  const thin = makePattern({ bg: [240, 240, 240], fg: [30, 30, 30], stripeWidth: 1, period: 8 });

  tThick.sampleCanvasPixels(thick, w, h, { t: now, source: 'chain', renderPath: 'hq' });
  assert.equal(tThick.get().readbacks, 1);
  assert.ok(tThick.get().spatial.fgCov > 0.4);

  now += 16; // pan-start
  tThick.sampleCanvasPixels(thin, w, h, { t: now, source: 'chain', moving: true, renderPath: 'fast', stepPx: 12 });
  now += 80; // pan-stop (80ms >= 40ms opposite-polarity refractory, < 250ms same-polarity refractory!)
  tThick.sampleCanvasPixels(thick, w, h, { t: now, source: 'chain', restSnap: true, moving: false, renderPath: 'hq' });

  let st = tThick.get();
  assert.equal(st.pops, 2, 'both pan-start drop and pan-stop restore must register');
  assert.equal(st.events[0].direction, 'drop');
  assert.equal(st.events[0].renderPathFrom, 'hq');
  assert.equal(st.events[0].renderPathTo, 'fast');
  assert.equal(st.events[0].speedPx, 12);
  assert.equal(st.events[1].direction, 'restore');
  assert.equal(st.events[1].flicker, false, 'restSnap on pan-stop must not tag as flicker');

  // 2. flicker-pop: rapid opposite-polarity reversal within 320ms mid-motion without restSnap
  now = 2000;
  const tFlick = createFidelityTracker({ nowFn: () => now });
  tFlick.sampleCanvasPixels(thick, w, h, { t: now, source: 'chain', moving: true });
  now += 60;
  tFlick.sampleCanvasPixels(thin, w, h, { t: now, source: 'chain', moving: true, stepPx: 6 });
  now += 60;
  tFlick.sampleCanvasPixels(thick, w, h, { t: now, source: 'chain', moving: true, stepPx: 6 });
  now += 400;     // (judged with the looks after them, or 400 ms later)
  st = tFlick.get();
  assert.equal(st.pops, 2);
  assert.equal(st.events[1].kind, 'flicker-pop');
  assert.equal(st.events[1].flicker, true);

  // 3. chroma-pop (saturation jump at similar luma)
  now = 3000;
  const tChroma = createFidelityTracker({ nowFn: () => now });
  const grayPat = makePattern({ bg: [130, 130, 130], fg: [130, 130, 130], stripeWidth: 4, period: 8 });
  const satPat = makePattern({ bg: [130, 130, 130], fg: [220, 110, 40], stripeWidth: 4, period: 8 });
  tChroma.sampleCanvasPixels(grayPat, w, h, { t: now, source: 'chain' });
  now += 100;
  tChroma.sampleCanvasPixels(satPat, w, h, { t: now, source: 'chain' });
  assert.equal(tChroma.get().events[0].kind, 'chroma-pop');

  // 4. rim-intensity-pop (disc rim changes while core stays constant)
  now = 4000;
  const tRim = createFidelityTracker({ nowFn: () => now });
  const dm = [0.45, 0.45];
  const rimDim = makePattern({ bg: [25, 25, 25], fg: [25, 25, 25], discMask: dm, rimColor: [40, 40, 40] });
  const rimBright = makePattern({ bg: [25, 25, 25], fg: [25, 25, 25], discMask: dm, rimColor: [240, 140, 20] });
  tRim.sampleCanvasPixels(rimDim, w, h, { t: now, source: 'chain', discMask: dm });
  now += 100;
  tRim.sampleCanvasPixels(rimBright, w, h, { t: now, source: 'chain', discMask: dm });
  assert.equal(tRim.get().events[0].kind, 'rim-intensity-pop');
  assert.ok(tRim.get().events[0].dRimSat > 0.5);

  // 5. structure-pop (orientation flip: axis-aligned -> diagonal stripes, same lumaMean/fgCov/satMean)
  now = 5000;
  const tStruct = createFidelityTracker({ nowFn: () => now });
  const hStripes = makePattern({ bg: [220, 220, 220], fg: [40, 40, 40], stripeWidth: 4, period: 8, horizontal: true });
  const diagPat = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const v = (((x + y) >> 2) & 1) ? 220 : 40;
      diagPat[o] = v; diagPat[o + 1] = v; diagPat[o + 2] = v; diagPat[o + 3] = 255;
    }
  }
  tStruct.sampleCanvasPixels(hStripes, w, h, { t: now, source: 'chain' });
  now += 100;
  tStruct.sampleCanvasPixels(diagPat, w, h, { t: now, source: 'chain' });
  assert.equal(tStruct.get().events[0].kind, 'structure-pop');

  // 5b. sharpness-pop (sharpness step with pathOrSnap while lumaMean/fgCov/satMean stay constant)
  now = 5500;
  const tSharp = createFidelityTracker({ nowFn: () => now });
  const crispGrid = new Uint8Array(w * h * 4);
  const softGrid = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const vc = (((x >> 1) + (y >> 1)) & 1) ? 200 : 60;
      crispGrid[o] = vc; crispGrid[o + 1] = vc; crispGrid[o + 2] = vc; crispGrid[o + 3] = 255;
      const phaseX = Math.abs((x % 16) - 8) / 8;
      const phaseY = Math.abs((y % 16) - 8) / 8;
      const vs = Math.round(60 + 140 * 0.5 * (phaseX + phaseY));
      softGrid[o] = vs; softGrid[o + 1] = vs; softGrid[o + 2] = vs; softGrid[o + 3] = 255;
    }
  }
  // (a switch that the page knows of is judged closely where the two looks are of pictures that come one after the other)
  tSharp.sampleCanvasPixels(crispGrid, w, h, { t: now, source: 'chain', renderPath: 'hq', picture: 1 });
  now += 100;
  tSharp.sampleCanvasPixels(softGrid, w, h, { t: now, source: 'chain', renderPath: 'fast', picture: 2 });
  assert.equal(tSharp.get().events[0].kind, 'sharpness-pop');

  // 6. blank-pop and partial-blank-pop
  now = 6000;
  const tBlank = createFidelityTracker({ nowFn: () => now });
  tBlank.sampleCanvasPixels(thick, w, h, { t: now, source: 'chain' });
  now += 100;
  tBlank.sampleCanvasPixels(makePattern({ blank: true }), w, h, { t: now, source: 'chain' });
  assert.equal(tBlank.get().events[0].kind, 'blank-pop');

  now = 7000;
  const tPartial = createFidelityTracker({ nowFn: () => now });
  tPartial.sampleCanvasPixels(thick, w, h, { t: now, source: 'chain' });
  now += 100;
  tPartial.sampleCanvasPixels(makePattern({ bg: [240, 240, 240], fg: [30, 30, 30], botBlack: true }), w, h, { t: now, source: 'chain' });
  assert.equal(tPartial.get().events[0].kind, 'partial-blank-pop');

  // 7. Fluid monotonic dye warmup must NOT false-pop, while abrupt disc rim drop or severe flash DOES pop
  now = 8000;
  const tFluid = createFidelityTracker({ nowFn: () => now });
  for (let i = 0; i < 4; i++) {
    now += 100;
    const width = 1 + i; // smooth monotonic increase 1 -> 2 -> 3 -> 4 (constant dFg step)
    const buf = makePattern({ bg: [20, 20, 20], fg: [200, 120, 40], stripeWidth: width, period: 8 });
    tFluid.sampleCanvasPixels(buf, w, h, { t: now, source: 'fluid-s' });
  }
  assert.equal(tFluid.get().pops, 0, 'smooth monotonic fluid dye warmup must not false-pop');

  // Abrupt severe global luminance flash (dL >= 0.12) on fluid DOES pop
  now += 100;
  tFluid.sampleCanvasPixels(
    makePattern({ bg: [180, 180, 180], fg: [240, 240, 240], stripeWidth: 2, period: 8 }),
    w,
    h,
    { t: now, source: 'fluid-s' },
  );
  now += 400;     // (judged with the looks after it, or 400 ms later)
  assert.equal(tFluid.get().pops, 1, 'severe non-zoom luminance flash on fluid must pop');

  // 8. prevApp seeded during suppressUntil catches first pan-start pop, survives idle gap, and planar view skips rim-intensity-pop
  now = 9000;
  const tSeed = createFidelityTracker({ nowFn: () => now });
  tSeed.suppress(500);
  now += 100; // inside suppress window
  tSeed.sampleCanvasPixels(thick, w, h, { t: now, source: 'chain', discMask: [0.45, 0.45, 1] });
  now += 3500; // long idle rest (> 900ms, past suppressUntil)
  tSeed.sampleCanvasPixels(thin, w, h, { t: now, source: 'chain', discMask: [0.45, 0.45, 1] });
  assert.equal(tSeed.get().pops, 1, 'suppress-seeded non-fluid baseline must catch pan-start after idle rest');

  now = 14000;
  const tPlanar = createFidelityTracker({ nowFn: () => now });
  const rimBrightPlanar = makePattern({ bg: [20, 20, 20], fg: [200, 60, 40], stripeWidth: 1, period: 16 });
  tPlanar.sampleCanvasPixels(rimBrightPlanar, w, h, { t: now, source: 'pebbles', discMask: null });
  now += 100;
  const rimDimPlanar = new Uint8Array(rimBrightPlanar);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const r = Math.hypot((x + 0.5 - 16) / 16, (y + 0.5 - 16) / 16);
      if (r >= 0.70) {
        const o = (y * w + x) * 4;
        rimDimPlanar[o] = 20; rimDimPlanar[o + 1] = 20; rimDimPlanar[o + 2] = 20;
      }
    }
  }
  tPlanar.sampleCanvasPixels(rimDimPlanar, w, h, { t: now, source: 'pebbles', discMask: null });
  assert.equal(tPlanar.get().events.some((e) => e.kind === 'rim-intensity-pop'), false, 'planar view must never emit rim-intensity-pop');

  // Source change resets prevApp cleanly without popping across modes
  now += 100;
  tFluid.sampleCanvasPixels(thick, w, h, { t: now, source: 'chain' });
  assert.equal(tFluid.get().pops, 1);
});

test('evaluateVisualAnomalies detects partial-blank, uhp-top-blur, and empirical fluid blur without simMismatch', () => {
  const w = 32;
  const h = 32;

  // 1. partial-blank anomaly after 3 non-disc probes with botBlackFrac >= 0.90
  const botBlank = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const inBot = y >= Math.floor((2 * h) / 3);
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const v = inBot ? 0 : (((x + y) & 1) ? 220 : 60);
      botBlank[o] = v; botBlank[o + 1] = v; botBlank[o + 2] = v; botBlank[o + 3] = 255;
    }
  }
  let now = 1000;
  const tp = createFidelityTracker({ nowFn: () => now });
  for (let i = 0; i < 3; i++) {
    now += 1200; // > 900ms gap so appearance pop doesn't interfere
    tp.sampleCanvasPixels(botBlank, w, h, { t: now, source: 'chain' });
  }
  assert.equal(tp.get().anomalies.some((a) => a.kind === 'partial-blank'), true);

  // 2. uhp-top-blur anomaly & 'soft' grade after 3 probes with isUhPlane: true
  const uhpBlur = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const inTop = y < h / 3;
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const v = inTop ? 128 : ((((x >> 1) + (y >> 1)) & 1) ? 230 : 25);
      uhpBlur[o] = v; uhpBlur[o + 1] = v; uhpBlur[o + 2] = v; uhpBlur[o + 3] = 255;
    }
  }
  now = 1000;
  const tu = createFidelityTracker({ nowFn: () => now });
  tu.sampleMetrics({ ppt: 1.0, source: 'fluid-h' });
  for (let i = 0; i < 3; i++) {
    now += 1200;
    tu.sampleCanvasPixels(uhpBlur, w, h, { t: now, source: 'fluid-h', isUhPlane: true });
  }
  assert.equal(tu.get().anomalies.some((a) => a.kind === 'uhp-top-blur'), true);
  assert.equal(tu.get().grade, 'soft');

  // 3. Fluid empirical blur without simMismatch/physMismatch when centerBlurRatio < 0.40 or imgSharpness < 0.34
  const blurryCenter = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const inCenter = x >= 8 && x < 24 && y >= 8 && y < 24;
      const v = inCenter ? 140 : ((((x >> 1) + (y >> 1)) & 1) ? 235 : 25);
      blurryCenter[o] = v; blurryCenter[o + 1] = v; blurryCenter[o + 2] = v; blurryCenter[o + 3] = 255;
    }
  }
  now = 1000;
  const tf = createFidelityTracker({ nowFn: () => now });
  tf.sampleMetrics({ ppt: 1.0, simPpt: 1.0, childActive: false, source: 'fluid-s' });
  for (let i = 0; i < 3; i++) {
    now += 1200;
    tf.sampleCanvasPixels(blurryCenter, w, h, { t: now, source: 'fluid-s', isHyperbolicDisc: false });
  }
  assert.equal(tf.get().grade, 'blurry', 'fluid with severely pixelated center must downgrade even without simMismatch');
});

test('a pane is blank where it has one tone and that a ground\'s: not a small picture that is nearly nothing in the look, nor one figure that fills the pane', () => {
  // (Sun 27 Dec 2026, by the walk over every view, tools/meter-net.mjs: the Jets on a ring at half its size at the pane's side, and a strand of the Weave forty times in)
  const w = 32, h = 32, picture = (v) => { const p = new Uint8Array(4 * w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) p.set([v(x, y), v(x, y), v(x, y), 255], 4 * (y * w + x)); return p; };
  const ring = picture((x, y) => (Math.abs(Math.hypot(x - 21, y - 16) - 3) < 0.6 && (x + y) % 2 ? 26 : 0)), black = picture(() => 0), ground = picture(() => 19), white = picture(() => 249), strand = picture(() => 94);
  const told = (...pictures) => { let now = 1000; const t = createFidelityTracker({ nowFn: () => now }); for (const p of pictures) { now += 480; t.sampleCanvasPixels(p, w, h, { t: now, source: 'jets' }); } return t.get().anomalies.map((a) => a.kind); };
  const s = analyzePixelGrid(ring, w, h, {});
  assert.ok(s.lumaStd > 0.008 && s.lumaStd < 0.015 && s.flatFrac > 0.9, `the ring in the look: ${s.lumaStd}, ${s.flatFrac}`);
  assert.deepEqual(told(ring, ring, ring, ring, ring, ring, ring), []);
  for (const gone of [black, ground, white]) assert.deepEqual(told(ring, ring, gone, gone), ['blank-screen'], 'and as it goes, that is told');
  assert.deepEqual(told(ring, strand, strand, strand, strand, strand, strand, strand).filter((k) => /blank|vanish/.test(k)), []);
});

test('a print with a texel to a pixel is not called blurred where its figures are large, in the middle of a disc or at the top of the half-plane; one that is stretched is, and a flow', () => {
  // (Sun 27 Dec 2026, by the walk over every view, tools/meter-net.mjs: the Quotient on the soft disc under a zoom, the Clocks in the half-plane under a slide. His own Clocks of ∗442 far in on Riemann's sphere were told so the evening before)
  const w = 32, h = 32, fine = (x, y) => (((x >> 1) + (y >> 1)) & 1 ? 230 : 25), picture = (v) => { const p = new Uint8Array(4 * w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) p.set([v(x, y), v(x, y), v(x, y), 255], 4 * (y * w + x)); return p; };
  const middle = picture((x, y) => (x >= 8 && x < 24 && y >= 8 && y < 24 ? (x >> 3 & 1 ? 150 : 140) : fine(x, y))), top = picture((x, y) => (y < h / 3 ? (x >> 3 & 1 ? 132 : 128) : fine(x, y)));
  const told = (pixels, source, ppt, meta = {}) => {
    let now = 1000; const t = createFidelityTracker({ nowFn: () => now });
    if (ppt) t.sampleMetrics({ ppt, simPpt: ppt, source });
    for (let i = 0; i < 4; i++) { now += 1200; t.sampleCanvasPixels(pixels, w, h, { t: now, source, ...meta }); }
    return t.get().anomalies.map((a) => a.kind);
  };
  for (const source of ['quotient', 'clocks', 'chain', 'weave']) {
    assert.deepEqual(told(middle, source, 1), [], source);
    for (const ppt of [1, null]) assert.deepEqual(told(top, source, ppt, { isUhPlane: true }), [], `${source}, ${ppt}`);
    assert.ok(told(middle, source, 1.4).includes('center-pixelated'), `${source}, 1.4 pixels to a texel`);
    assert.ok(told(top, source, 1.4, { isUhPlane: true }).includes('uhp-top-blur'), `${source}, 1.4 pixels to a texel`);
  }
  assert.ok(told(top, 'fluid-h', 1, { isUhPlane: true }).includes('uhp-top-blur'), 'a flow has cells of its own, and is soft where they are large');
});

test('sampleDragCadence generalizes to wheeling, playing, coasting, and sliding while guarding Play start/stop, and an uneven step is no pop', () => {
  let now = 1000;
  const t = createFidelityTracker({ nowFn: () => now });

  // 1. Held drag stutter records drag-cadence-jerk anomaly (not visual pop, to avoid beat-aliasing false pops on synthetic input)
  for (let i = 0; i < 20; i++) {
    now += 16.67;
    t.sampleDragCadence({ holding: true, moving: i % 2 === 1, stepPx: i % 2 === 0 ? 0 : 20, dtMs: 16.67, t: now });
  }
  assert.ok(t.get().anomalies.some((a) => a.kind === 'drag-cadence-jerk'));
  assert.equal(t.get().events.some((e) => e.kind === 'drag-cadence-jerk'), false);

  // 2. Smooth wheeling does not trigger; stuttery wheeling emits wheel-cadence-jerk
  t.reset();
  now = 2000;
  for (let i = 0; i < 10; i++) {
    now += 16.67;
    const res = t.sampleDragCadence({ wheeling: true, moving: true, stepPx: 8, dtMs: 16.67, t: now });
    assert.equal(res.jerk, false);
  }
  assert.equal(t.get().anomalies.some((a) => a.kind === 'wheel-cadence-jerk'), false);

  now += 250; // > 180ms gap resets cleanly
  for (let i = 0; i < 10; i++) {
    now += 16.67;
    const stepPx = i % 2 === 0 ? 0 : 18;
    t.sampleDragCadence({ wheeling: true, moving: stepPx > 0, stepPx, dtMs: 16.67, t: now });
  }
  assert.equal(t.get().anomalies.some((a) => a.kind === 'wheel-cadence-jerk'), true);
  assert.equal(t.get().pops, 0, 'no picture was read');

  // 3. Steady Play, Play start, and Play stop NEVER trigger motion-cadence-jerk
  t.reset();
  now = 3000;
  for (let i = 0; i < 20; i++) {
    now += 16.67;
    const stepPx = i < 2 ? 0 : (i > 16 ? 0 : 6);
    const res = t.sampleDragCadence({ playing: true, moving: stepPx > 0, stepPx, dtMs: 16.67, t: now });
    assert.equal(res.jerk, false);
  }
  assert.equal(t.get().anomalies.some((a) => a.kind === 'motion-cadence-jerk'), false);

  // 4. Freeze-then-jump mid-Play emits motion-cadence-jerk
  now += 250;
  for (let i = 0; i < 10; i++) {
    now += 16.67;
    t.sampleDragCadence({ playing: true, moving: true, stepPx: 5, dtMs: 16.67, t: now });
  }
  // 2 frozen frames then catch-up jump >= max(8, 2.2 * 5) = 11
  for (let i = 0; i < 2; i++) {
    now += 16.67;
    t.sampleDragCadence({ playing: true, moving: false, stepPx: 0, dtMs: 16.67, t: now });
  }
  now += 16.67;
  const freezeRes = t.sampleDragCadence({ playing: true, moving: true, stepPx: 14, dtMs: 16.67, t: now });
  assert.equal(freezeRes.jerk, true);
  assert.equal(t.get().anomalies.some((a) => a.kind === 'motion-cadence-jerk'), true);
  assert.equal(t.get().pops, 0);

  // 5. Single-frame velocity impulse during coasting emits motion-cadence-jerk
  t.reset();
  now = 5000;
  for (let i = 0; i < 10; i++) {
    now += 16.67;
    t.sampleDragCadence({ coasting: true, moving: true, stepPx: 4, dtMs: 16.67, t: now });
  }
  now += 16.67;
  const impRes = t.sampleDragCadence({ coasting: true, moving: true, stepPx: 18, dtMs: 16.67, t: now });
  assert.equal(impRes.jerk, true);
  assert.equal(t.get().anomalies.some((a) => a.kind === 'motion-cadence-jerk'), true);

  // 6. Zooming during Play resets kinematic window and never triggers a false motion-cadence-jerk
  t.reset();
  now = 6000;
  for (let i = 0; i < 12; i++) {
    now += 16.67;
    t.sampleDragCadence({ playing: true, moving: true, zooming: i >= 8, stepPx: i >= 8 ? 24 : 4, dtMs: 16.67, t: now });
  }
  assert.equal(t.get().anomalies.some((a) => a.kind === 'motion-cadence-jerk'), false);
});

test('ghostWindowMax preserves earlier ghostFrames on >1024-frame episodes and ingestSpatialStatsBytes exposes rim/top/bot stats', () => {
  let now = 1000;
  const t = createFidelityTracker({ nowFn: () => now, spatialStats: true });
  const gl = createMockWebGL2();
  t.attachGL(gl, { id: 1 });

  const startSerial = t.ghostWindowMax(-1).serial;
  // Early burst of ghosting (frames 1..5)
  for (let i = 0; i < 5; i++) {
    now += 16.67;
    t.sampleGhosting({ stepPx: 14, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9, t: now });
  }
  // Followed by 1200 calm frames (> GHOST_RING = 1024)
  for (let i = 0; i < 1200; i++) {
    now += 16.67;
    t.sampleGhosting({ stepPx: 0.1, dtMs: 16.67, drawHz: 60, t: now });
  }
  const win = t.ghostWindowMax(startSerial);
  assert.equal(win.ghostFrames, 4, 'cumulative ghostFrames must not drop earlier ghosting past 1024 frames');
  assert.equal(win.grade, 'severe');
  assert.equal(t.ghostWindowMax(-1).ghostFrames, 4);

  // Verify ingestSpatialStatsBytes exposes rimLuma, rimEdge, rimFine, coreLuma, topSharpness, botSharpness, topBlurRatio
  const tex = { id: 33 };
  t.sampleFrame(tex, 800, 800, { speedPx: 0 });
  const statsBuf = new Uint8Array(64);
  for (let i = 0; i < 16; i++) {
    const by = i >> 2;
    const o = i * 4;
    statsBuf[o] = by === 0 ? 200 : 100;
    statsBuf[o + 1] = 50;
    // Row three is at the top of the WebGL image. Keep the upper edge softer.
    statsBuf[o + 2] = by === 3 ? 10 : (by === 0 ? 60 : 30);
    statsBuf[o + 3] = 20;
  }
  now += 16;
  gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0, c: 0 }));
  gl.pushPboPayload(statsBuf);
  t.sampleFrame(tex, 800, 800, { speedPx: 0 });
  now += 16;
  t.pollReadback(now);
  const sp = t.get().spatial;
  assert.equal(t.get({ episode: true }).imageSamples, 1);
  assert.equal(t.get({ episode: true }).imageSource, 'gpu');
  t.resetReportWindow();
  assert.equal(t.get({ episode: true }).imageSamples, 0);
  assert.equal(t.hasValidSpatial(), true);
  assert.ok(sp.rimLuma > 0);
  assert.ok(sp.coreLuma > 0);
  assert.ok(sp.rimEdge > 0);
  assert.ok(sp.rimFine > 0);
  assert.ok(sp.botSharpness > sp.topSharpness);
  assert.ok(sp.topBlurRatio < 0.25);
  assert.ok(Number.isFinite(sp.rimContrast) && sp.rimContrast >= 0, 'Fluid ingestSpatialStatsBytes exposes rimContrast');
});

test('T1.3: motionOnset forwarding, opponent chroma + 4x4 block delta, inkMass, outerRimContrast, and periodic center-seam guard', () => {
  const w = 32, h = 32;
  const makeSolid = (r, g, b) => {
    const a = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      a[i * 4] = r; a[i * 4 + 1] = g; a[i * 4 + 2] = b; a[i * 4 + 3] = 255;
    }
    return a;
  };

  // 1. Localized oof-style hue flip at IDENTICAL saturation and luma -> caught by opponent chroma & 4x4 blkColorDelta + motionOnset
  const imgA = makeSolid(220, 220, 220);
  const imgB = makeSolid(220, 220, 220);
  for (let y = 0; y < 12; y++) {
    for (let x = 0; x < 12; x++) {
      const o = (y * w + x) * 4;
      // Same luma (~132) & same saturation ((200-90)/255), opposite opponent hue (red-orange vs cyan-blue)
      imgA[o] = 200; imgA[o + 1] = 120; imgA[o + 2] = 90;
      imgB[o] = 90;  imgB[o + 1] = 140; imgB[o + 2] = 200;
    }
  }
  let now = 1000;
  const tc = createFidelityTracker({ nowFn: () => now });
  tc.sampleCanvasPixels(imgA, w, h, { t: now, source: 'voronoi', moving: false });
  now += 200;
  tc.sampleCanvasPixels(imgB, w, h, { t: now, source: 'voronoi', moving: true, motionOnset: true });
  now += 400;
  assert.ok(tc.get().pops >= 1, 'localized hue shift on motionOnset must fire chroma/color pop');

  // 2. Thin 442 Voronoi line thickening where every cell delta is < 0.08 (fgCov === 0) -> caught by continuous inkMass!
  const thinA = makeSolid(240, 240, 240);
  const thinB = makeSolid(240, 240, 240);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x % 4 === 0 || y % 4 === 0) {
        const o = (y * w + x) * 4;
        // 240 - 235 = 5 (~0.02 < 0.08), thickened to 240 - 222 = 18 (~0.071 < 0.08): fgCov stays 0 on both!
        thinA[o] = 235; thinA[o + 1] = 235; thinA[o + 2] = 235;
        thinB[o] = 222; thinB[o + 1] = 222; thinB[o + 2] = 222;
      }
    }
  }
  const gA = analyzePixelGrid(thinA, w, h);
  const gB = analyzePixelGrid(thinB, w, h);
  assert.equal(gA.fgCov, 0);
  assert.equal(gB.fgCov, 0);
  assert.ok(gB.inkMass > gA.inkMass * 2.5, `inkMass must grow cleanly (${gA.inkMass} -> ${gB.inkMass})`);
  now = 2000;
  const ti = createFidelityTracker({ nowFn: () => now });
  ti.sampleCanvasPixels(thinA, w, h, { t: now, source: 'voronoi', moving: true });
  now += 150;
  ti.sampleCanvasPixels(thinB, w, h, { t: now, source: 'voronoi', moving: false, restSnap: true });
  assert.ok(ti.get().events.some((e) => e.kind === 'thickness-pop'), 'thin-line inkMass jump on restSnap must emit thickness-pop');

  // 3. 238 outer hyperbolic rim ring q in [0.82, 0.98] intensity drop -> caught by outerRimContrast!
  const makeDiscRim = (rimVal) => {
    const a = makeSolid(242, 242, 242);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = (x + 0.5 - 16) / 14;
        const dy = (y + 0.5 - 16) / 14;
        const q = Math.hypot(dx, dy);
        const o = (y * w + x) * 4;
        if (q < 0.78) {
          const v = (((x + y) & 1) ? 200 : 120);
          a[o] = v; a[o + 1] = v; a[o + 2] = v;
        } else if (q >= 0.82 && q <= 0.98) {
          a[o] = rimVal; a[o + 1] = rimVal; a[o + 2] = rimVal;
        }
      }
    }
    return a;
  };
  const rimStrong = makeDiscRim(110);
  const rimFaded = makeDiscRim(232);
  const discMask = [14 / 32, 14 / 32, 1.0];
  const gr1 = analyzePixelGrid(rimStrong, w, h, { isHyperbolicDisc: true, discMask });
  const gr2 = analyzePixelGrid(rimFaded, w, h, { isHyperbolicDisc: true, discMask });
  assert.ok(gr1.outerRimContrast > 0.35 && gr2.outerRimContrast < 0.12);
  now = 3000;
  const tr = createFidelityTracker({ nowFn: () => now });
  tr.sampleCanvasPixels(rimStrong, w, h, { t: now, source: 'voronoi', isHyperbolicDisc: true, discMask, moving: true, picture: 1 });
  now += 150;
  tr.sampleCanvasPixels(rimFaded, w, h, { t: now, source: 'voronoi', isHyperbolicDisc: true, discMask, moving: false, restSnap: true, picture: 2 });
  assert.ok(tr.get().events.some((e) => e.kind === 'rim-intensity-pop'), 'outer rim drop must emit rim-intensity-pop');

  // 4. Periodic 442 symmetric vertical lines at W/4, W/2, 3W/4 suppress false center-seam, while isolated W/2 seam still scores high
  const periodicGrid = makeSolid(230, 230, 230);
  const trueSeam = makeSolid(230, 230, 230);
  for (let y = 0; y < h; y++) {
    for (const cx of [7, 8, 15, 16, 23, 24]) {
      const o = (y * w + cx) * 4;
      periodicGrid[o] = 30; periodicGrid[o + 1] = 30; periodicGrid[o + 2] = 30;
    }
    // Isolated split right at x = 15..16 (left side bright, right side dark)
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const v = x < 16 ? 220 : 60;
      trueSeam[o] = v; trueSeam[o + 1] = v; trueSeam[o + 2] = v;
    }
  }
  const gp = analyzePixelGrid(periodicGrid, w, h);
  const gs = analyzePixelGrid(trueSeam, w, h);
  assert.ok(gp.seamScore < 0.08, `periodic grid must not false-fire center-seam, got ${gp.seamScore}`);
  assert.ok(gs.seamScore > 0.25, `true center-seam must score high, got ${gs.seamScore}`);
});

test('T1.4: 1-pass jittered blur floor >= 0.55, 60 Hz stroboscopic combTerm on fast 442 drags, and drs-flicker anomaly', () => {
  // 1. 1-pass jittered blur cannot claim shutterAtten < 0.55
  const jitterRes = computePerceptualGhosting({
    stepPx: 14, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9,
    blurActive: true, blurTaps: 8, blurPasses: 1, blurJitter: true,
  });
  assert.ok(jitterRes.shutterAtten >= 0.55, `1-pass jitter shutterAtten must be >= 0.55, got ${jitterRes.shutterAtten}`);
  assert.ok(jitterRes.score >= 0.45, `1-pass jitter ghost score must be >= 0.45, got ${jitterRes.score}`);

  // 2. Fast 442 drag at 60 Hz with 2-pass blur still gets stroboscopic comb flicker penalty (out of 0.265 mild floor!)
  const fast442 = computePerceptualGhosting({
    stepPx: 22, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9,
    blurActive: true, blurTaps: 12, blurPasses: 2, blurJitter: false,
  });
  assert.ok(fast442.score >= 0.50, `fast 60 Hz high-contrast drag must exceed mild 0.265 floor, got ${fast442.score}`);
  assert.ok(fast442.grade === 'moderate' || fast442.grade === 'severe');

  // 3. The live warning has a shorter window than the episode's six seconds.
  const down = [1, 0.75], up = [0.75, 1];
  const snaps = (changes, times = changes.map((_, i) => 1000 + i * 400)) => {
    const meter = createFidelityTracker();
    changes.forEach(([fromScale, toScale], i) => meter.noteTransition('drs-snap', { fromScale, toScale, t: times[i] }));
    assert.equal(meter.pops(), 0, 'scale changes alone do not establish a visible pop');
    return meter.get().anomalies.filter(a => a.kind === 'drs-flicker');
  };
  const [flicker] = snaps([down, up, down, up, down], [1000, 2000, 2900, 3900, 4500]);
  assert.equal(flicker.t, 4500);
  assert.equal(flicker.snapCount, 4);
  assert.equal(flicker.windowMs, 2500);
  assert.deepEqual(snaps([up, down, up, down], [1000, 2000, 3000, 3501]), []);
  for (const changes of [
    [down, down, down, down], [down, [0.75, 0.55], [0.55, 0.35], [0.35, 0.15]],
    [down, up, down, [0.75, 0.75]], [down, up, down, [undefined, 1]], [down, up, down, [0.75, 0.5]],
  ]) assert.deepEqual(snaps(changes), []);
});

test('drs-flicker cannot borrow changes across a reset or a suppressed view switch', () => {
  for (const reset of ['reset', 'resetMetrics', 'suppress']) {
    let now = 1000;
    const meter = createFidelityTracker({ nowFn: () => now });
    for (let i = 0; i < 4; i++) {
      if (i === 2) meter[reset]();
      now += 400;
      meter.noteTransition('drs-snap', { fromScale: i % 2 ? 0.75 : 1, toScale: i % 2 ? 1 : 0.75 });
    }
    assert.equal(meter.get().anomalies.some(a => a.kind === 'drs-flicker'), false, reset);
  }
});

test('wheel and zoom impulses report the step before the spike, even when confirmed one frame later', () => {
  for (const zooming of [false, true]) for (const [spike, delayed] of [[24, true], [40, false]]) {
    let now = 1000;
    const meter = createFidelityTracker({ nowFn: () => now });
    const sample = stepPx => meter.sampleDragCadence({
      wheeling: true, wheelKind: 'pad', moving: true, zooming, stepPx, dtMs: 16, t: now += 16,
    });
    // Keep an older, larger peak in the cadence window. The preceding
    // step, the average, the spike and the confirming step are distinct.
    for (const step of [26, ...Array(11).fill(8), 6]) assert.equal(sample(step).jerk, false);
    assert.equal(sample(spike).jerk, !delayed);
    if (delayed) assert.equal(sample(8).jerk, true);
    const { pops, anomalies: [alert] } = meter.get();
    assert.equal(pops, 0);
    assert.equal(alert.kind, zooming ? 'zoom-cadence-jerk' : 'wheel-cadence-jerk');
    assert.equal(alert.t, now);
    assert.equal(alert.impulseJump, true);
    assert.equal(alert.prevStepPx, 6);
    assert.ok(Math.abs(alert.emaPx - 8.07) < .01);
    assert.equal(alert.stepPx, spike);
    assert.equal(alert.maxStepPx, Math.max(26, spike));
  }
});

test('T1.5: wheel impulse jump and non-zero sawtooth surges fire wheel-cadence-jerk without zero frames', () => {
  // 1. Impulse jump during wheeling (0 zero frames)
  let now = 1000;
  const t1 = createFidelityTracker({ nowFn: () => now });
  for (let i = 0; i < 6; i++) {
    now += 16.67;
    assert.equal(t1.sampleDragCadence({ wheeling: true, moving: true, stepPx: 4, dtMs: 16.67, t: now }).jerk, false);
  }
  now += 16.67;
  const imp = t1.sampleDragCadence({ wheeling: true, moving: true, stepPx: 20, dtMs: 16.67, t: now });
  assert.equal(imp.jerk, true);
  assert.ok(t1.get().anomalies.some((a) => a.kind === 'wheel-cadence-jerk'));

  // 2. Non-zero sawtooth wheel surges (3, 18, 3, 18... -> kZeroFrac === 0)
  now = 5000;
  const t2 = createFidelityTracker({ nowFn: () => now });
  for (let i = 0; i < 10; i++) {
    now += 16.67;
    t2.sampleDragCadence({ wheeling: true, moving: true, stepPx: i % 2 === 0 ? 3 : 18, dtMs: 16.67, t: now });
  }
  assert.ok(t2.get().anomalies.some((a) => a.kind === 'wheel-cadence-jerk'), 'non-zero sawtooth wheeling must fire wheel-cadence-jerk');
});

test('T1.6: createChainGpuTimer samples 1-in-4 moving frames via 2-slot non-blocking timer ring and tracks compiles/FBO allocs', () => {
  const queries = [];
  const begun = [];
  let disjoint = false;
  let nextResultNs = 7_500_000; // 7.5 ms
  const ext = {
    TIME_ELAPSED_EXT: 0x88BF,
    GPU_DISJOINT_EXT: 0x8FBB,
  };
  const gl = {
    QUERY_RESULT_AVAILABLE: 0x8867,
    QUERY_RESULT: 0x8866,
    getExtension: (name) => (name === 'EXT_disjoint_timer_query_webgl2' ? ext : null),
    createQuery: () => { const q = { id: queries.length + 1, ready: false, ns: 0 }; queries.push(q); return q; },
    beginQuery: (_t, q) => { q.begun = true; begun.push(q); },
    endQuery: () => {},
    getParameter: (p) => (p === ext.GPU_DISJOINT_EXT ? disjoint : 0),
    getQueryParameter: (q, p) => (p === 0x8867 ? q.ready : q.ns),
    linkProgram: () => {},
    createFramebuffer: () => ({}),
    drawArrays: () => {},
    drawElements: () => {},
  };
  const timer = createChainGpuTimer(gl, { getRenderSize: () => ({ w: 800, h: 600 }) });

  gl.linkProgram({});
  gl.createFramebuffer();
  gl.createFramebuffer();

  // Idle frames never issue GPU timer queries
  timer.beginFrame(false);
  gl.drawArrays(4, 0, 3);
  timer.endFrame();
  assert.equal(begun.length, 0);
  assert.equal(timer.getMetrics().totalCompiles, 1);
  assert.equal(timer.getMetrics().totalFboAllocs, 2);

  // Moving frames issue 1 query every 4th moving frame
  for (let f = 0; f < 4; f++) {
    timer.beginFrame(true);
    gl.drawArrays(4, 0, 6);
    timer.endFrame();
  }
  assert.equal(begun.length, 1, '1 query issued on 4th moving frame');
  assert.equal(timer.getMetrics().gpuSampleSeq, 0, 'non-blocking before query ready');

  // Mark query ready -> next frame polls without blocking
  begun[0].ready = true;
  begun[0].ns = nextResultNs;
  timer.beginFrame(true);
  timer.endFrame();
  const gm = timer.getMetrics();
  assert.equal(gm.gpuSampleSeq, 1);
  assert.ok(Math.abs(gm.gpuMs - 7.5) < 0.01);
  assert.equal(gm.source, 'chain-gl');

  // Disjoint GPU event discards corrupt query cleanly
  for (let f = 0; f < 3; f++) { timer.beginFrame(true); timer.endFrame(); }
  assert.equal(begun.length, 2);
  disjoint = true;
  begun[1].ready = true;
  begun[1].ns = 999_000_000;
  timer.beginFrame(true);
  timer.endFrame();
  assert.equal(timer.getMetrics().gpuSampleSeq, 1, 'disjoint result must be discarded');
});

test('T1.8 + T1.9c + T1.9d: suppress keepBlankWatch, border-stray-ink on circular/rosette, and computeMeshSanity', () => {
  const w = 32, h = 32;
  const goodGrid = new Uint8Array(w * h * 4);
  const blankGrid = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const v = (((x >> 1) + (y >> 1)) & 1) ? 230 : 40;
      goodGrid[o] = v; goodGrid[o + 1] = v; goodGrid[o + 2] = v; goodGrid[o + 3] = 255;
      blankGrid[o] = 245; blankGrid[o + 1] = 245; blankGrid[o + 2] = 245; blankGrid[o + 3] = 255;
    }
  }

  // T1.8: suppress(ms, { keepBlankWatch: true }) keeps blank-screen / content-vanished armed across tab switches
  let now = 1000;
  const tb = createFidelityTracker({ nowFn: () => now });
  tb.sampleCanvasPixels(goodGrid, w, h, { t: now, source: 'voronoi' });
  now += 50;
  tb.suppress(500, { keepBlankWatch: true });
  now += 100; // Still inside 500 ms suppress window!
  tb.sampleCanvasPixels(blankGrid, w, h, { t: now, source: 'surface' });
  now += 100;
  tb.sampleCanvasPixels(blankGrid, w, h, { t: now, source: 'surface' });
  assert.ok(
    tb.get().anomalies.some((a) => a.kind === 'content-vanished' || a.kind === 'blank-screen'),
    'keepBlankWatch must still detect blank canvas during tab-switch suppression',
  );
  // Default suppress(ms) without keepBlankWatch resets blank history and stays silent during window
  now = 1000;
  const tbDef = createFidelityTracker({ nowFn: () => now });
  tbDef.sampleCanvasPixels(goodGrid, w, h, { t: now, source: 'voronoi' });
  now += 50;
  tbDef.suppress(500);
  now += 100;
  tbDef.sampleCanvasPixels(blankGrid, w, h, { t: now, source: 'surface' });
  now += 100;
  tbDef.sampleCanvasPixels(blankGrid, w, h, { t: now, source: 'surface' });
  assert.equal(tbDef.get().anomalies.some((a) => a.kind === 'content-vanished' || a.kind === 'blank-screen'), false);

  // T1.9c: border-stray-ink on circular/rosette view when borderFgFrac > 0.08 && flatFrac > 0.65
  const strayGrid = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const onBorder = x === 0 || x === w - 1 || y === 0 || y === h - 1;
      const stray = onBorder && (x === 0 || x === w - 1) && y < 12; // 24 / 124 border px (~19% > 8%)
      const inCenter = Math.hypot(x - 15.5, y - 15.5) < 5;
      const v = (stray || inCenter) ? 20 : 242;
      strayGrid[o] = v; strayGrid[o + 1] = v; strayGrid[o + 2] = v; strayGrid[o + 3] = 255;
    }
  }
  now = 2000;
  const ts = createFidelityTracker({ nowFn: () => now });
  ts.sampleCanvasPixels(strayGrid, w, h, { t: now, source: 'commas', isCircularOrRosette: true });
  const strayAnom = ts.get().anomalies.find((a) => a.kind === 'border-stray-ink');
  assert.ok(strayAnom, 'stray edge ink on circular/rosette must emit border-stray-ink');
  assert.ok(strayAnom.borderFgFrac > 0.08);

  // Non-circular rectangular view must NOT fire border-stray-ink
  const tsRect = createFidelityTracker({ nowFn: () => now });
  tsRect.sampleCanvasPixels(strayGrid, w, h, { t: now, source: 'commas', isCircularOrRosette: false });
  assert.equal(tsRect.get().anomalies.some((a) => a.kind === 'border-stray-ink'), false);

  // T1.9d: computeMeshSanity checks finite verts, zero-area triangles, and cuff attachment gaps
  const verts = new Float32Array(6 * 12);
  // Healthy tri (0, 1, 2)
  verts.set([0, 0, 0, 0, 0, 1], 0);
  verts.set([1, 0, 0, 0, 0, 1], 12);
  verts.set([0, 1, 0, 0, 0, 1], 24);
  // Degenerate collinear tri (3, 4, 5) with one NaN normal
  verts.set([0, 0, 0, NaN, 0, 1], 36);
  verts.set([1, 0, 0, 0, 0, 1], 48);
  verts.set([2, 0, 0, 0, 0, 1], 60);
  const idx = new Uint32Array([0, 1, 2, 3, 4, 5]);
  const cleanPose = { tubes: [{ path: [[0, 0, 0], [1, 0, 0]], rho: 0.2, a: { rimC: [0, 0, 0], rimR: 0.2 }, b: { rimC: [1, 0, 0], rimR: 0.2 } }], pieces: [] };
  const cleanRes = computeMeshSanity(verts, 3, idx, 3, cleanPose);
  assert.deepEqual(cleanRes, { nonFiniteVerts: 0, zeroAreaTris: 0, maxCuffGap: 0 });

  const brokenPose = { tubes: [{ path: [[0.42, 0, 0], [1, 0, 0]], rho: 0.2, a: { rimC: [0, 0, 0], rimR: 0.2 }, b: { rimC: [1, 0, 0], rimR: 0.2 } }], pieces: [] };
  const brokenRes = computeMeshSanity(verts, 6, idx, 6, brokenPose);
  assert.equal(brokenRes.nonFiniteVerts, 1);
  assert.equal(brokenRes.zeroAreaTris, 1);
  assert.equal(brokenRes.maxCuffGap, 0.42);
});

test('R2 fixes: clean monotonic wheel flick onset, steady-Play chroma-pop, native fluid lapSharpness, 2-pass tent ghosting, Surface probe gating, and tiler epoch sync', async () => {
  // 1. Clean monotonic trackpad flick onset from coasting kinEma=5..15 (stepPx 18.7..54.9) does NOT fire wheel-cadence-jerk,
  // while a moderate coalescing spike that drops back down (8->22->8) DOES fire!
  {
    let now = 1000;
    const t = createFidelityTracker({ nowFn: () => now });
    // Coasting slow wheel frames (kinEma ~ 5..7)
    for (const s of [6, 5, 5, 5, 10, 18.7, 29.5, 42.1, 54.9]) {
      now += 16.67;
      const res = t.sampleDragCadence({ wheeling: true, moving: true, stepPx: s, dtMs: 16.67, t: now });
      assert.equal(res.jerk, false, `monotonic flick stepPx=${s} must not fire wheel-cadence-jerk`);
    }
    assert.equal(t.get().anomalies.some((a) => a.kind === 'wheel-cadence-jerk'), false);

    // Also test direct step from coasting kinEma=5 -> 18.7 -> 32 -> 45 -> 54.9
    t.reset();
    now = 3000;
    for (const s of [5, 5, 5, 5, 18.7, 32, 45, 54.9]) {
      now += 16.67;
      const res = t.sampleDragCadence({ wheeling: true, moving: true, stepPx: s, dtMs: 16.67, t: now });
      assert.equal(res.jerk, false, `direct flick onset stepPx=${s} must not fire wheel-cadence-jerk`);
    }
    assert.equal(t.get().anomalies.some((a) => a.kind === 'wheel-cadence-jerk'), false);

    // Real coalescing spike (8, 8, 8, 8, 24, 8) must still be caught on the drop-back frame
    t.reset();
    now = 6000;
    for (const s of [8, 8, 8, 8, 24, 8]) {
      now += 16.67;
      t.sampleDragCadence({ wheeling: true, moving: true, stepPx: s, dtMs: 16.67, t: now });
    }
    assert.equal(t.get().anomalies.some((a) => a.kind === 'wheel-cadence-jerk'), true, 'coalescing spike must fire wheel-cadence-jerk');
  }

  // 2. Steady-Play colored tile traversal with dL~0, dHF~0, dFine~0 must NOT spam chroma-pop,
  // while discrete palette switches still trigger.
  {
    const w = 32, h = 32;
    const makeBandedFrame = (shiftX, c1, c2) => {
      const a = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const o = (y * w + x) * 4;
          // Alternating colored tiles with matched luma so dL=0, dHF=0, dFine=0 as band shifts across window
          const u = (x + shiftX) % 32;
          const col = u < 18 ? c1 : c2;
          a[o] = col[0]; a[o + 1] = col[1]; a[o + 2] = col[2]; a[o + 3] = 255;
        }
      }
      return a;
    };
    let now = 2000;
    const tPlay = createFidelityTracker({ nowFn: () => now });
    // Red-ish vs blue-ish equiluminant tiles sliding during steady Play
    const frames = [0, 3, 6, 9, 12, 15].map((sx) => makeBandedFrame(sx, [180, 110, 110], [110, 130, 180]));
    for (const buf of frames) {
      now += 90;
      tPlay.sampleCanvasPixels(buf, w, h, { t: now, source: 'kagome', moving: true, stepPx: 1.4 });
    }
    assert.equal(tPlay.get().events.some((e) => e.kind === 'chroma-pop'), false, 'steady Play tile traversal must not spam chroma-pop');

    // Discrete palette switch (gray -> saturated) at rest still triggers chroma-pop
    now += 200;
    const grayTile = makeBandedFrame(0, [135, 135, 135], [135, 135, 135]);
    const satTile = makeBandedFrame(0, [230, 100, 40], [40, 150, 220]);
    tPlay.sampleCanvasPixels(grayTile, w, h, { t: now, source: 'kagome', moving: false });
    now += 100;
    tPlay.sampleCanvasPixels(satTile, w, h, { t: now, source: 'kagome', moving: false });
    assert.equal(tPlay.get().events.some((e) => e.kind === 'chroma-pop'), true, 'discrete palette switch must still emit chroma-pop');
  }

  // 3. Smooth native-res curved fluid (ppt=0.88, centerBlurRatio>=0.75, low lapSharpness but imgSharpness>=0.34)
  // must NOT misflag center-pixelated, while true upscaled/blurry fluid still flags!
  {
    const w = 32, h = 32;
    const smoothStreamlines = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4;
        // Smooth curved sine wave (~10px wavelength): sharp gradient, lower 2nd-derivative Laplacian (< 0.28), imgSharpness >= 0.34
        const v = Math.round(128 + 90 * Math.sin((x + 0.5 * y) * (2 * Math.PI / 10)));
        smoothStreamlines[o] = v; smoothStreamlines[o + 1] = v; smoothStreamlines[o + 2] = v; smoothStreamlines[o + 3] = 255;
      }
    }
    const gSmooth = analyzePixelGrid(smoothStreamlines, w, h);
    assert.ok(gSmooth.lapSharpness < 0.28, `expected smooth wave lapSharpness < 0.28, got ${gSmooth.lapSharpness}`);
    assert.ok(gSmooth.imgSharpness >= 0.34, `expected smooth wave imgSharpness >= 0.34, got ${gSmooth.imgSharpness}`);
    assert.ok(gSmooth.centerBlurRatio >= 0.75, `expected smooth wave centerBlurRatio >= 0.75, got ${gSmooth.centerBlurRatio}`);

    let now = 4000;
    const tj = createFidelityTracker({ nowFn: () => now });
    tj.sampleMetrics({ ppt: 0.88, simPpt: 0.88, source: 'fluid-e' });
    for (let i = 0; i < 5; i++) {
      now += 200;
      tj.sampleCanvasPixels(smoothStreamlines, w, h, { t: now, source: 'fluid-e' });
    }
    assert.equal(tj.get().anomalies.some((a) => a.kind === 'center-pixelated'), false, 'native sharp smooth Jets must not emit center-pixelated');

    // Upscaled fluid (simMismatch: simPpt=3.6) with same low-lap image DOES emit center-pixelated
    now = 4000;
    const tjUp = createFidelityTracker({ nowFn: () => now });
    tjUp.sampleMetrics({ ppt: 0.88, simPpt: 3.6, source: 'fluid-e' });
    for (let i = 0; i < 4; i++) {
      now += 200;
      tjUp.sampleCanvasPixels(smoothStreamlines, w, h, { t: now, source: 'fluid-e' });
    }
    assert.equal(tjUp.get().anomalies.some((a) => a.kind === 'center-pixelated'), true, 'upscaled simMismatch fluid must still emit center-pixelated');
  }

  // 4. computePerceptualGhosting: 2-pass tent blur with sub-pixel tapGap <= 1.0 scores mild/none (< 0.40)
  {
    const tent2Pass = computePerceptualGhosting({
      stepPx: 19, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9,
      blurActive: true, blurTaps: 36, blurPasses: 2, blurJitter: false,
    });
    assert.ok(tent2Pass.score < 0.40, `2-pass sub-pixel tent blur must score < 0.40, got ${tent2Pass.score}`);
    assert.ok(tent2Pass.grade === 'mild' || tent2Pass.grade === 'none', `expected mild/none, got ${tent2Pass.grade}`);

    const underTapped = computePerceptualGhosting({
      stepPx: 22, dtMs: 16.67, drawHz: 60, edgeContrast: 0.9,
      blurActive: true, blurTaps: 12, blurPasses: 2, blurJitter: false,
    });
    assert.ok(underTapped.score >= 0.50, `under-tapped (tapGap=1.83) must still score >= 0.50, got ${underTapped.score}`);
    assert.ok(underTapped.grade === 'moderate' || underTapped.grade === 'severe');
  }

  // 5. page-meter Surface probe gating & page.js source contracts
  {
    const { createPageMeter } = await import('../src/page-meter.js');
    let redrawCount = 0;
    const meter = createPageMeter({
      rootEl: { classList: { toggle() {}, add() {} } },
      fpsBtn: null,
      fpsCanvas: null,
      getSkipLog: () => null,
      getModel: () => ({ kind: 'H' }),
      getDisc: () => ({ isGlActive: () => false }),
      getPrint: () => ({ kind: 'pebbles' }),
      getFluid: () => ({ getGlContext: () => null, hasDomain: () => false, isActive: () => false }),
      getChainGl: () => null,
      getC2El: () => null,
      getC3El: () => ({ width: 200, height: 200 }),
      getFrameDrawCount: () => 1,
      isInTick: () => false,
      isDark: () => true,
      isShown2: () => false,
      isShown3: () => true,
      fluidy: () => false,
      activeChart: () => 'disc',
      fitMain: () => {},
      onEndPatternStreak: () => {},
      requestSurfaceRedraw: () => { redrawCount += 1; },
    });
    assert.equal(meter.maybeScheduleSurfaceProbe({ moving: true, t: 1000 }), false, 'Surface probe must ignore frames without drawn=true');
    assert.equal(meter.maybeScheduleNonFluidProbe({ moving: true, t: 1000 }), false, 'Non-fluid #c2 probe must not schedule when Pattern pane is hidden');
    assert.equal(meter.runNonFluidProbe(), false, 'runNonFluidProbe must not sample hidden #c2/#c2gl when Pattern pane is hidden');
    meter.triggerImmediateProbe();
    assert.equal(redrawCount, 1, 'triggerImmediateProbe on Surface must request Surface redraw instead of reading cleared canvas');

    const fs = await import('node:fs');
    const src = pageSrc() + '\n' + loopSrc() + '\n' + ['../src/page-fidelity.js']
      .map((f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n');
    // (Until Sun 13 Dec 2026 a line here read draw2's text for the order of two of its lines: `cones`, what is chosen,
    // before `needMarkUnitsNow`, which is decided from their count. The second is the plan's now (src/plan-pattern.js,
    // planScene), and what the order stood for is tested as what draw2 does: test/plan-pattern.test.js runs the real
    // draw2 with features chosen and the marks off, and holds that the painter is handed the mark units they need.)
    assert.ok(src.includes('fstate.drewSurface3'), 'page.js tracks freshly drawn #c3 surface frames');
    assert.ok(src.includes('bInfo?.effectiveTaps ?? bInfo?.blurTaps ?? 0'), 'page.js passes effectiveTaps to sampleGhosting');
    assert.ok(src.includes('tiler.epochSync'), 'page.js keeps tiler epoch synced across skipped domain-gl scenes');
    assert.ok(src.includes("document.addEventListener('visibilitychange'"), 'page.js forces surface redraw on visibilitychange');
  }

  // 6. Tiler epoch + stepDist sync prevents "the view was set anew" / "the view jumped" fullRebuild after multi-epoch drag on domain-gl
  {
    const { makeModel, parseSignature, shift, settle } = await import('../src/model.js');
    const { createIncrementalTiler } = await import('../src/tiler.js');
    const { apply, tx } = await import('../src/hyp.js');
    const m = makeModel(parseSignature('3333'));
    const tiler = createIncrementalTiler();
    const laterQ = [];
    const defer = (fn) => laterQ.push(fn);
    const first = tiler.update(m.geo, 4.5, null, null, { defer });
    assert.equal(first.rebuilt, true);
    let syncedEpoch = m.geo.camEpoch || 0;
    let syncedCam = m.geo.cam.slice();
    const coshThresh = Math.cosh(0.12);
    const step = tx(0.15);
    for (let i = 0; i < 70; i++) {
      shift(m, step);
      const rc = apply(m.geo.M[m.st.root], m.geo.hex[m.st.root].centre);
      if (rc[2] >= Math.cosh(2.2)) settle(m);
      const c = m.geo.cam;
      const movedFar = (syncedCam[8] * c[8] - syncedCam[6] * c[6] - syncedCam[7] * c[7]) > coshThresh;
      // Simulate domain-gl skipping scene() except for slack sync when epoch rolls over or travel > 0.20
      if ((m.geo.camEpoch || 0) !== syncedEpoch || movedFar) {
        const syncRes = tiler.update(m.geo, 4.5, null, null, { needM: true, defer });
        assert.equal(syncRes.rebuilt, false, `epoch sync at step ${i} must not fullRebuild (${syncRes.why})`);
        syncedEpoch = m.geo.camEpoch || 0;
        syncedCam = m.geo.cam.slice();
      }
      while (laterQ.length) {
        const fn = laterQ.shift();
        if (fn(4.0) === true) laterQ.push(fn);
      }
    }
    assert.ok(syncedEpoch >= 2, `expected >= 2 camera epochs traversed, got ${syncedEpoch}`);
    const restRes = tiler.update(m.geo, 4.5, null, null, { defer });
    assert.equal(restRes.rebuilt, false, `rest scene after multi-epoch drag must not fullRebuild (${restRes.why})`);
  }
});

test('Phase 4 telemetry: unblurredMarks ghosting on sphere and zoom-quality-pop anomaly', () => {
  const blurredAll = computePerceptualGhosting({
    stepPx: 14,
    dtMs: 16.67,
    drawHz: 60,
    blurActive: true,
    unblurredMarks: false,
    blurTaps: 16,
    blurPasses: 2,
    blurJitter: false,
  });
  const unblurredGen = computePerceptualGhosting({
    stepPx: 14,
    dtMs: 16.67,
    drawHz: 60,
    blurActive: true,
    unblurredMarks: true,
    blurTaps: 16,
    blurPasses: 2,
    blurJitter: false,
  });
  assert.ok(blurredAll.shutterAtten < 0.35, `expected strong shutter attenuation when marks are blurred, got ${blurredAll.shutterAtten}`);
  assert.equal(unblurredGen.shutterAtten, 1.0, 'unblurred 2D marks over blurred sphere must not receive shutter attenuation');
  assert.ok(unblurredGen.score >= 0.40, `expected unblurred fast sphere marks to score moderate/severe (>= 0.40), got ${unblurredGen.score}`);

  let now = 1000;
  const fid = createFidelityTracker({ now: () => now });
  const tr = createFidelityTracker({ now: () => now });
  for (let i = 0; i < 4; i++) {
    now += 17;
    tr.sampleGhosting({
      stepPx: 20,
      dtMs: 16.67,
      drawHz: 60,
      blurActive: true,
      unblurredMarks: true,
      blurTaps: 16,
      blurPasses: 2,
      t: now,
    });
  }
  assert.ok(tr.get().ghost.ghostFrames >= 3, 'unblurred spherical marks must increment ghostFrames even when background blurActive=true');

  fid.recordAnomaly('zoom-quality-pop', { fromPath: 'domain-gl', toPath: 'chain-gl', atlasPpt: 0.42, severity: 'high' });
  const snap = fid.get();
  assert.equal(snap.anomalies.length, 1);
  assert.equal(snap.anomalies[0].kind, 'zoom-quality-pop');
  assert.equal(snap.anomalies[0].atlasPpt, 0.42);
  assert.equal(snap.anomalies[0].severity, 'high');
});

test('fidelity-gl flushPbo=false skips gl.flush(), skipStats=true halves readPixels, and <=64px speed drift keeps accumulating batch', () => {
  let now = 8000;
  const t = createFidelityTracker({ nowFn: () => now });
  const gl = createMockWebGL2({ rows: true });
  let flushes = 0;
  gl.flush = () => { flushes += 1; };
  t.attachGL(gl, { id: 1 });
  const tex = { id: 9 };

  // Warm prev frame
  t.sampleFrame(tex, 800, 600, { deferReadback: true, maxBatchFrames: 8, speedPx: 100, moving: true, flushPbo: false, skipStats: true });
  // Smooth flick deceleration (15 px/frame drops) stays accumulated without premature batch split
  for (let i = 1; i <= 5; i++) {
    now += 17;
    t.sampleFrame(tex, 800, 600, { deferReadback: true, maxBatchFrames: 8, speedPx: 100 - i * 15, moving: true, flushPbo: false, skipStats: true });
  }
  assert.equal(gl.stats.readPixelsCalls.length, 0, 'speed delta <= 64 px/frame must accumulate without splitting batch');
  assert.equal(flushes, 0);

  // Reach maxBatchFrames=6 -> kicks red PBO only (skipStats=true), and skips mid-frame gl.flush() (flushPbo=false)
  for (let i = 0; i < 3; i++) {
    now += 17;
    t.sampleFrame(tex, 800, 600, { deferReadback: true, maxBatchFrames: 6, speedPx: 30, moving: true, flushPbo: false, skipStats: true });
  }
  assert.equal(gl.stats.readPixelsCalls.length, 1, 'skipStats=true issues 1 PBO readPixels instead of 2');
  assert.equal(flushes, 0, 'flushPbo=false suppresses mid-frame gl.flush()');
});

test('733 Jets needs repeated central loss of detail and coarse flow at that same location', () => {
  const gl = createMockWebGL2();
  let now = 40000;
  const t = createFidelityTracker({ nowFn: () => now, spatialStats: true });
  assert.equal(t.attachGL(gl, { id: 1 }), true);
  const texture = { id: 66 };
  const metrics = {
    source: 'fluid-h', ppt: 1.251, simPpt: 10.01, centerSimPpt: 10.01,
    simRes: 160, dyeRes: 1024, displayFilter: 'catmull', childActive: true, childBlend: 1,
    canvasW: 3230, canvasH: 1926,
  };
  const view = { isHyperbolicDisc: true, discMask: [0.323, 0.542, 1], moving: true, speedPx: 4, flowPx: 0 };
  const sample = (change, opts, center = 9.5) => {
    t.sampleMetrics({ ...metrics, ...change });
    // 4×4 pre-bloom summary, matching the reported image. Luma deviation
    // includes the gradient term. No screenshot or location is required.
    const stats = new Uint8Array(64);
    for (let i = 0; i < 16; ++i) {
      const inner = [5, 6, 9, 10].includes(i);
      stats.set([i % 2 ? 96 : 80, 77, Math.floor((inner ? center : 16.5) + i % 2 * 0.5), 100], i * 4);
    }
    now += 120;
    gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0, c: 0 }));
    gl.pushPboPayload(stats);
    t.sampleFrame(texture, 3230, 1926, { ...view, ...opts });
    now += 16;
    t.pollReadback(now);
  };
  t.sampleMetrics(metrics);
  assert.equal(t.grade(), 'sharp');
  t.sampleFrame(texture, 3230, 1926, view);
  for (let i = 0; i < 3; ++i) sample({ centerSimPpt: 8.01 });
  assert.equal(t.grade(), 'sharp', 'coarse rim alone cannot downgrade the disc');
  for (let i = 0; i < 3; ++i) sample({}, { shuttering: true });
  assert.equal(t.grade(), 'sharp');
  sample(); sample();
  assert.equal(t.grade(), 'sharp');
  sample();
  const { spatial, anomalies, grade } = t.get();
  assert.ok(Math.abs(spatial.centerSharpness - 0.037) < 0.002);
  assert.ok(Math.abs(spatial.edgeSharpness - 0.065) < 0.002);
  assert.ok(Math.abs(spatial.centerBlurRatio - 0.576) < 0.01);
  assert.ok(Math.abs(spatial.imgSharpness - 0.164) < 0.01);
  assert.ok(Math.abs(spatial.lumaStd - 0.154) < 0.01);
  assert.equal(grade, 'blurry');
  assert.equal(anomalies.filter(a => a.kind === 'center-pixelated').length, 1);
  sample({}, {}, 17);
  assert.equal(t.grade(), 'sharp', 'good measured detail clears the warning despite coarse flow');
  for (let i = 0; i < 3; ++i) sample({ centerSimPpt: 3.75, simPpt: 5.5 });
  assert.equal(t.grade(), 'sharp', 'smooth dye on a fine grid is allowed');
  // The same picture where the flow has nothing finer in it than its cells carry: broad plumes with sharp sides on much ground, as 333* has
  // them (its middle .035 and its sides .063, in the laptop's window, Sun 27 Dec 2026). It is no soft one.
  for (let i = 0; i < 6; ++i) sample({ flowFits: true });
  assert.equal(t.grade(), 'sharp', 'few steps in the middle are no blur where the flow carries every jet');
  for (let i = 0; i < 3; ++i) sample();
  assert.equal(t.grade(), 'blurry', 'and with a nozzle too narrow for them the same picture is told again');
});

test('fidGrade vs fidPpt reconciliation: Catmull dye ppt<=1.25 stays sharp without center-pixelated spam while deep unrefined zoom still flags blur', () => {
  const w = 32, h = 32;
  const smoothDye = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const phase = Math.abs(((x + y) % 16) - 8) / 8;
      const v = Math.round(35 + 165 * phase);
      smoothDye[o] = v; smoothDye[o + 1] = Math.round(v * 0.9); smoothDye[o + 2] = Math.round(v * 0.8); smoothDye[o + 3] = 255;
    }
  }

  // 1. #8782-#8786 (2*2 jets globe: ppt=0.88, simPpt=4.24, displayFilter='catmull') -> grade stays 'sharp', 0 center-pixelated
  let now = 10_000;
  const tGlobe = createFidelityTracker({ nowFn: () => now });
  tGlobe.sampleMetrics({ ppt: 0.88, worstPpt: 0.88, simPpt: 4.24, displayFilter: 'catmull', source: 'fluid-s' });
  for (let i = 0; i < 5; i++) {
    now += 400;
    tGlobe.sampleCanvasPixels(smoothDye, w, h, { t: now, source: 'fluid-s', isHyperbolicDisc: false });
  }
  assert.equal(tGlobe.get().grade, 'sharp', '2*2 jets globe at ppt=0.88 with Catmull dye must stay sharp');
  assert.equal(tGlobe.get().anomalies.filter((a) => a.kind === 'center-pixelated').length, 0);

  // 2. #8945 (3*3 jets plane: ppt=0.66, simPpt=3.02, displayFilter='catmull') -> grade stays 'sharp', 0 center-pixelated
  now = 20_000;
  const tPlane = createFidelityTracker({ nowFn: () => now });
  tPlane.sampleMetrics({ ppt: 0.66, worstPpt: 0.66, simPpt: 3.02, displayFilter: 'catmull', source: 'fluid-e' });
  for (let i = 0; i < 6; i++) {
    now += 400;
    tPlane.sampleCanvasPixels(smoothDye, w, h, { t: now, source: 'fluid-e', isHyperbolicDisc: false });
  }
  assert.equal(tPlane.get().grade, 'sharp');
  assert.equal(tPlane.get().anomalies.filter((a) => a.kind === 'center-pixelated').length, 0, 'crisp ppt=0.66 plane must not spam center-pixelated');

  // 3. Deeply zoomed multi=0 without child zoom (simPpt=31.3 > 8.5) -> genuinely unrefined, upgrades to blurry & emits center-pixelated
  now = 30_000;
  const tDeepZoom = createFidelityTracker({ nowFn: () => now });
  tDeepZoom.sampleMetrics({ ppt: 0.71, worstPpt: 0.71, simPpt: 31.3, displayFilter: 'catmull', childActive: false, source: 'fluid-h' });
  for (let i = 0; i < 4; i++) {
    now += 400;
    tDeepZoom.sampleCanvasPixels(smoothDye, w, h, { t: now, source: 'fluid-h', isHyperbolicDisc: false });
  }
  assert.ok(tDeepZoom.get().grade === 'blurry' || tDeepZoom.get().grade === 'soft');
  assert.equal(tDeepZoom.get().anomalies.some((a) => a.kind === 'center-pixelated'), true);
});

test('a globe of the Jets drawn larger is the same picture to the meter: the limit on how fine its finest steps are goes by its height', () => {
  // (the laptop's picture was 1596 device px high and is 2164 over the whole of a wide window, his notes of Fri 11 Dec
  // 2026, 16:38 and 18:24. The finest steps are read a pixel apart: 532 read 0.150 of the coarse ones there and 0.106
  // here, under the limit of 0.11, and the top line said "blurry" at 1.32 px to a texel)
  const stats = (f) => { const a = new Uint8Array(64); for (let i = 0; i < 16; i++) { const o = i * 4; a[o] = ((i & 3) + (i >> 2)) & 1 ? 175 : 95; a[o + 1] = 100; a[o + 2] = f; a[o + 3] = 120; } return a; };
  const gradeOf = ({ ppt = 1.32, simPpt = 4.9, W, H, f, flowFits = false, source = 'fluid-s' }) => {
    let now = 50_000;
    const t = createFidelityTracker({ nowFn: () => now, spatialStats: true }), gl = createMockWebGL2(), tex = { id: 71 };
    assert.equal(t.attachGL(gl, { id: 1 }), true);
    for (let i = 0; i < 5; i++) {
      t.sampleMetrics({ ppt, worstPpt: ppt, simPpt, flowFits, displayFilter: 'catmull', source, canvasW: W, canvasH: H });
      now += 120;
      gl.pushPboPayload(makeFakePboBytes({ l: 0, hf: 0, c: 0 }));
      gl.pushPboPayload(stats(f));
      t.sampleFrame(tex, W, H, { aspect: W / H, speedPx: 0 });
      now += 16;
      t.pollReadback(now);
    }
    assert.equal(t.hasValidSpatial(), true);
    return { grade: t.get().grade, fine: t.get().spatial.imgSharpness };
  };
  const before = gradeOf({ ppt: 0.98, simPpt: 3.6, W: 1596, H: 1596, f: 15 }), now = gradeOf({ W: 3410, H: 2164, f: 11 });
  assert.ok(before.fine > 0.12 && now.fine > 0.08 && now.fine < 0.11, `the two readings: ${before.fine.toFixed(3)} and ${now.fine.toFixed(3)}`);
  assert.equal(before.grade, 'sharp');
  assert.equal(now.grade, 'sharp', 'the same picture, 1.36 times as large');
  // (what is soft is still called so: that reading on the picture it was set for; a reading far under it on the large
  //  one; and an ink of two pixels to a texel at any size)
  assert.equal(gradeOf({ W: 1596, H: 1596, f: 11 }).grade, 'blurry');
  assert.equal(gradeOf({ W: 3410, H: 2164, f: 6 }).grade, 'blurry');
  assert.notEqual(gradeOf({ ppt: 2.11, W: 3410, H: 2164, f: 15 }).grade, 'sharp');
  // (1 and 22 in that window have a flow of 10.6 px to a cell, for their jets are wide and need no finer one, and fine steps .05 to .10 of the coarse ones: blurry
  //  at 29 and at 30 of 30 looks until Sun 27 Dec 2026, with ink at 1.32 px to a texel. Where the flow fits its cells the ink decides alone)
  for (const f of [5, 7, 9]) {
    // (with .09 the picture has the fine steps that one of its size has to have, and there a coarse flow alone is no fault of any view since the same day)
    assert.equal(gradeOf({ simPpt: 10.6, W: 3410, H: 2164, f }).grade, f < 9 ? 'blurry' : 'sharp', `the flow too coarse for it, fine steps ${(f / 100).toFixed(2)}`);
    assert.equal(gradeOf({ simPpt: 10.6, W: 3410, H: 2164, f, flowFits: true }).grade, 'sharp', `fine steps ${(f / 100).toFixed(2)} of the coarse ones`);
  }
  assert.notEqual(gradeOf({ ppt: 2.11, simPpt: 10.6, W: 3410, H: 2164, f: 9, flowFits: true }).grade, 'sharp', 'and by the ink a coarse one is told all the same');
  // (and a flat piece is told by the same rule. ∗•, a rosette with one mirror and six jets on black ground, was "blurry" at 1.18 px to a texel for as long as he looked at it on Sun 27 Dec 2026, 19:18 to 19:20:
  //  fine steps .09 of the coarse ones, 7.1 px to a cell of its flow)
  const his = { ppt: 1.18, simPpt: 7.09, W: 3434, H: 1816, f: 9, source: 'fluid-e' };
  assert.equal(gradeOf({ ...his, flowFits: true }).grade, 'sharp', 'one mirror, few jets');
  assert.equal(gradeOf(his).grade, 'blurry', 'and where a nozzle is too narrow for the flow\'s cells it is told');
  assert.notEqual(gradeOf({ ...his, ppt: 2.4, flowFits: true }).grade, 'sharp', 'as an ink too coarse for the screen is');
});

test('non-fluid LOD-switch / quality-switch pop detection, generator-mark ghosting source, and tablet_high 24-frame PBO throttling', async (t) => {
  const w = 32, h = 32;
  const sharpVoronoi = new Uint8Array(w * h * 4);
  const coarseVoronoi = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const fineEdge = ((x % 8 === 0) || (y % 8 === 0)) ? 25 : 235;
      sharpVoronoi[o] = fineEdge; sharpVoronoi[o + 1] = fineEdge; sharpVoronoi[o + 2] = fineEdge; sharpVoronoi[o + 3] = 255;
      const nearBorder = Math.min(x % 8, 8 - (x % 8), y % 8, 8 - (y % 8));
      const blurVal = nearBorder <= 2 ? Math.round(70 + nearBorder * 55) : 235;
      coarseVoronoi[o] = blurVal; coarseVoronoi[o + 1] = blurVal; coarseVoronoi[o + 2] = blurVal; coarseVoronoi[o + 3] = 255;
    }
  }

  // The resolution switch belongs to the picture that changed scale.
  // A pixel read can arrive late or after the next request was issued.
  for (const [tag, probeT, changeT, causeHint, expected] of [
    ['explicit same frame', null, 5100, 'drs-snap', true],
    ['older readback before switch', 5080, 5100, '', true],
    ['already consumed', 5100, 5150, '', false],
    ['regular sample after gap', null, 5232, '', false],
    ['unrelated earlier frame', null, 5080, '', false],
  ]) {
    const meter = createFidelityTracker({ nowFn: () => 5700 });
    const sample = (bytes, t, causeHint = '') => meter.sampleCanvasPixels(bytes, w, h,
      { source: 'draw', renderPath: '2d-blur', t, causeHint, lodChanged: !!causeHint });
    // Two stable looks distinguish a jump from Draw's own animation.
    sample(sharpVoronoi, 4900);
    sample(sharpVoronoi, 5000);
    meter.noteTransition('drs-snap', { fromScale: 1, toScale: 0.55, t: 5100 });
    if (probeT) sample(sharpVoronoi, probeT, probeT === 5100 ? 'drs-snap' : '');
    sample(coarseVoronoi, changeT, causeHint);
    const events = meter.get().events;
    assert.ok(events.length, tag + ' still reports the visible change');
    assert.equal(events.some(e => e.kind === 'drs-snap'), expected, tag);
  }

  // 1. Non-fluid regular -> reduced LOD transition records kind: 'lod-switch' pop
  let now = 5_000;
  const fidLod = createFidelityTracker({ nowFn: () => now });
  fidLod.sampleMetrics({ ppt: 1.0, simPpt: 1.0, drsScale: 1.0, source: 'chain' });
  fidLod.sampleCanvasPixels(sharpVoronoi, w, h, { t: now, source: 'chain', renderPath: 'domain-gl' });
  now += 80;
  fidLod.noteTransition('lod-switch', { fromReduced: false, toReduced: true, fromScale: 1.0, toScale: 0.72 });
  fidLod.sampleMetrics({ ppt: 1.39, simPpt: 1.39, drsScale: 0.72, source: 'chain' });
  fidLod.sampleCanvasPixels(coarseVoronoi, w, h, { t: now, source: 'chain', renderPath: 'domain-gl', lodChanged: true, causeHint: 'lod-switch' });
  assert.equal(fidLod.get().pops, 1, 'perceptible regular->reduced Voronoi change must record a pop');
  assert.equal(fidLod.get().events[0].kind, 'lod-switch');

  // Zoom settle LQ -> HQ transition records kind: 'quality-switch' pop
  now += 400;
  fidLod.sampleMetrics({ ppt: 1.0, simPpt: 1.0, drsScale: 1.0, source: 'chain' });
  fidLod.sampleCanvasPixels(sharpVoronoi, w, h, { t: now, source: 'chain', renderPath: 'chain-gl', zoomSettled: true, causeHint: 'quality-switch' });
  assert.equal(fidLod.get().pops, 2, 'zoom LQ->HQ settle must record a pop');
  assert.equal(fidLod.get().events[1].kind, 'quality-switch');

  // 2. Generator-mark ghosting emits 'generator-ghosting' with source: 'generators' and increments ghostFrames / ghostMax
  const fidGen = createFidelityTracker({ nowFn: () => now });
  for (let i = 0; i < 4; i++) {
    now += 17;
    fidGen.sampleGhosting({
      stepPx: 22, dtMs: 16.67, drawHz: 60,
      blurActive: true, unblurredMarks: true, ghostSource: 'generators',
      blurTaps: 16, blurPasses: 2, t: now,
    });
  }
  const gSnap = fidGen.get();
  assert.ok(gSnap.ghost.ghostFrames >= 3);
  assert.ok(gSnap.ghost.maxScore >= 0.40);
  const genAnom = gSnap.anomalies.find((a) => a.kind === 'generator-ghosting');
  assert.ok(genAnom, 'expected generator-ghosting anomaly');
  assert.equal(genAnom.source, 'generators');

  // 3. createPageFidelity: tablet_high (iPad desktop-UA Safari) batches 24 frames during steady Play,
  //    captures spatial stats on first batch (imgSharpness > 0), populates non-fluid simPpt via disc.lodState(),
  //    and forces immediate unbatched readback on hadQualityTransition
  const { createPageFidelity } = await import('../src/page-fidelity.js');
  const { createCameraAccumulator } = await import('../src/camera-accumulator.js');
  const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    value: {
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15',
      maxTouchPoints: 5,
    },
    configurable: true,
    writable: true,
  });
  try {
    const gl = createMockWebGL2({ rows: true }); const emptyVao = { id: 1 };
    let flushes = 0;
    gl.flush = () => { flushes += 1; };
    gl.MAX_TEXTURE_SIZE = 0x0D33;
    // Mock renderer as iPad Safari 'Apple GPU' + 16384 max texture size -> governor classifies as tablet_high even when initStats.isMobile=false
    const origGetParam = gl.getParameter.bind(gl);
    gl.getExtension = (name) => (name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 0x9246 } : null);
    gl.getParameter = (p) => (p === 0x9246 ? 'Apple GPU' : (p === 0x0D33 ? 16384 : origGetParam(p)));

    let fluidMode = true, isDrawn = false;
    let bloomLevels = 2, sceneReads = 0, drsTier = 0;
    let pendingTransitions = [];
    let curSphereView = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    let lodStateNow = { reduced: false, scale: 1.0, ppt: 1.0, source: 'full', renderPath: 'sphere-gl' };
    const fstate = {
      generatorDraw: 'sharp',
      didMove: true, zoomChanged: false, hadSlide: false, hadPhase: false,
      restSnap: false, fluidRunning: true, fluidShutNow: true, drewNonFluid2: false, drewSurface3: false,
      fastCollar: false, inLodStill: false,
    };
    const camAcc = createCameraAccumulator();
    const pf = createPageFidelity(withPage({
      rootEl: { classList: { toggle() {}, add() {} } },
      fpsBtn: null,
      fpsCanvas: null,
      c2El: { width: 1024, height: 768 },
      c3El: { width: 1024, height: 768 },
      isDark: () => false,
      getModel: () => ({ kind: 'S', st: { view: curSphereView } }),
      getPrint: () => ({ kind: fluidMode ? 'jets' : 'chain' }),
      getDisc: () => ({
        rect: () => ({ width: 800, height: 600 }),
        Rpx: () => 280,
        scaleE: 100,
        cellScale: 1,
        moving: () => true,
        holding: () => false,
        renderPath: () => lodStateNow.renderPath,
        lodState: () => lodStateNow,
        lodInfo: () => ({ drsScale: lodStateNow.scale, patScale: 1 }),
        blurInfo: () => ({ blurActive: true, sphereFaceSize: 1536, effectiveTaps: 16, blurPasses: 2 }),
        marksShown: () => ({ off: false, cones: 12, lines: 0, segs: 0, glides: 0, ideal: 0 }),
        names: () => [],
        isGlActive: () => false,
      }),
      getFluid: () => ({
        hasDomain: () => true,
        isActive: () => true,
        standsIn: () => false,
        isPainting: () => false,
        isRunning: () => true,
        getGlContext: () => ({ gl, emptyVao }),
        getSceneTex: () => { sceneReads++; return { id: 42 }; },
        getFidelityMetrics: () => (isDrawn ? { ppt: 0.88, worstPpt: 0.88, simPpt: 4.1, wPx: 1024, hPx: 768, bloomLevels, displayFilter: 'catmull', source: 'fluid-s' } : null),
        getGpuMetrics: () => ({ source: 'fluid-gl', gpuMs: 0, fboPasses: 27, drawCalls: 30, timerSupported: false, renderW: 1024, renderH: 768 }),
        consumeTransitions: () => pendingTransitions.splice(0, pendingTransitions.length),
        stats: () => ({ flowTaps: { effective: 16, passes: 2, jitter: false } }),
      }),
      getChainGl: () => gl,
      getMotionPacer: () => ({ snapshot: () => ({ hz: 60, div: 1, drawHz: 60 }), hz: () => 60, div: () => 1, drawHz: () => 60 }),
      getStage: () => null,
      getPaneBridge: () => ({ on: false, getGl: () => gl }),
      getPane: () => null,
      getPlayCtrl: () => ({ getPlay: () => ({ kind: 'go' }) }),
      getFluidInitStats: () => ({ isMobile: false, isPhone: false, pressureIters: 14 }),
      getFstate: () => fstate,
      getLodGov: () => ({ drsTier, velEma: 0.4, lod: 0, justRestored: false }),
      getGlide: () => null,
      getPendingSlide: () => null,
      getSlideUntil: () => 0,
      getSlideSettleFrames: () => 0,
      decSlideSettleFrames: () => {},
      getFrameDrawCount: () => 10,
      getLastFrameBlurred: () => true,
      getLastWheelAt: () => -1e9,
      isInTick: () => false,
      isShown2: () => true,
      isShown3: () => false,
      fluidy: () => fluidMode,
      activeChart: () => 'globe',
      isRosette: () => false,
      getPatZoom: () => 1,
      getUhpAngle: () => 0,
      getRiemannView: () => null,
      getTimes: () => ({ scene: 0, paint: 0, weave: 0, collars: 0 }),
      fitMain: () => {},
      request: () => {},
    }));

    pf.syncLateGlDevice(gl);
    assert.equal(pf.governor.snapshot().gpuClass, 'tablet_high');
    assert.equal(pf.isMobileFidelityDevice(), true, 'tablet_high iPad must enable mobileFid 24-frame batching');
    // (the meter's own programs would be made before the flow's: a first visit's picture came 25 to 96 ms later for them)
    pf.afterFrameFidelity({ t: performance.now(), dtSec: 1 / 60, pace: { hz: 60, div: 1 } }, { blurNow: false, activeDraw: true, camAcc, cameraSnap: { sphereView: curSphereView } });
    await meterMade();
    assert.equal(gl.stats.programsCreated, 0, 'a flow that has no picture yet: nothing is made to measure it with');
    isDrawn = true;
    pf.fidelity.attachGL(gl, { id: 1 });
    await meterMade();
    flushes = 0;

    const fullFidelity = t.mock.method(pf.fidelity, 'get');
    const fullSync = t.mock.method(pf.syncMon, 'stats');
    // Run 49 frames of steady Play on tablet_high (frame 0 warms prevTarget; frames 1..24 = batch 1 of 24; frames 25..48 = batch 2 of 24)
    let tFrame = performance.now() + 2000;
    camAcc.resetFidelity({ sphereView: curSphereView });
    for (let i = 0; i < 49; i++) {
      if (i) {
        const statsBytes = new Uint8Array(64);
        for (let b = 0; b < 16; b++) {
          statsBytes[b * 4] = 8; statsBytes[b * 4 + 1] = 12; statsBytes[b * 4 + 2] = 10; statsBytes[b * 4 + 3] = 30;
        }
        gl.pushPboPayload(statsBytes);
      }
      tFrame += 16.67;
      const ang = (i + 1) * 0.08;
      const c = Math.cos(ang), s = Math.sin(ang);
      curSphereView = [c, -s, 0, s, c, 0, 0, 0, 1];
      pf.afterFrameFidelity(
        { t: tFrame, dtSec: 1 / 60, pace: { hz: 60, div: 1 } },
        { blurNow: false, activeDraw: true, camAcc, cameraSnap: { sphereView: curSphereView } },
      );
      if (i === 24) {
        assert.equal(fullFidelity.mock.callCount(), 0, 'per-frame probes must not copy the fidelity histories');
        assert.ok(fullSync.mock.callCount() <= 1, 'only the governor needs a full sync report in the first 400 ms');
        // First 24-frame batch includes both reduction and stats in the same PBO.
        assert.equal(gl.stats.readPixelsCalls.length, 2, 'first 24-frame tablet_high batch must include spatial stats readback');
        assert.equal(flushes, 0, 'steady Play on tablet_high must omit mid-frame gl.flush()');
        pf.fidelity.pollReadback(tFrame + 4);
        assert.equal(pf.fidelity.get().spatial.valid, true);
        assert.ok(pf.fidelity.get().spatial.imgSharpness > 0, 'first readback must populate non-zero imgSharpness');
      }
    }
    // Second 24-frame batch skipped stats (1 readPixels instead of 2 -> total 3 across 49 frames instead of 12!)
    assert.equal(gl.stats.readPixelsCalls.length, 3, 'second 24-frame tablet_high batch must skip the stats read');
    assert.ok(pf.fidelity.get().ghost.ghostFrames > 0, '532 sphere Play with visible marks over fluid shutter must count generator ghosting');

    // Quality transition forces immediate unbatched readback (maxBatchFrames=1, flushPbo=true)
    drsTier = 1;
    pendingTransitions.push({ kind: 'tier-change', fromTier: 0, toTier: 1 });
    tFrame += 16.67;
    pf.afterFrameFidelity(
      { t: tFrame, dtSec: 1 / 60, pace: { hz: 60, div: 1 } },
      { blurNow: false, activeDraw: true, camAcc, cameraSnap: { sphereView: [1, 0, 0, 0, 1, 0, 0, 0, 1] } },
    );
    assert.ok(flushes >= 1, 'quality transition on tablet_high must flush PBO immediately');
    assert.equal(pf.getFrameResChanged(), false, 'a requested tier is not a measured resize');

    // A direct-to-screen frame can leave the previous texture attached.
    // The previous scene must not enter the next batch as a repeated frame.
    assert.ok(sceneReads > 0);
    const beforeDirect = sceneReads;
    pendingTransitions.push({ kind: 'render-res', fromPx: '1024x768', toPx: '768x576' });
    bloomLevels = 0;
    tFrame += 16.67;
    pf.afterFrameFidelity(
      { t: tFrame, dtSec: 1 / 60, pace: { hz: 60, div: 1 } },
      { blurNow: false, activeDraw: true, camAcc, cameraSnap: { sphereView: curSphereView } },
    );
    assert.equal(sceneReads, beforeDirect, 'a frame without bloom has no fresh scene texture');
    assert.equal(pf.getFrameResChanged(), true, 'a measured pixel size change survives');

    // Keep a measured scale jump distinct from a tier-only change.
    fluidMode = false;
    lodStateNow = { reduced: false, scale: 1.0, ppt: 1.15, source: 'full', renderPath: 'sphere-gl' };
    pf.sampleNonFluidFidelity({ slidingNow: false });
    assert.equal(pf.fidelity.get().ppt, 1.15);
    assert.equal(pf.fidelity.get().simPpt, 1.15);
    lodStateNow = { reduced: true, scale: 0.72, ppt: 1.65, source: 'drs', renderPath: 'sphere-gl' };
    const trInfo = pf.sampleNonFluidFidelity({ slidingNow: true });
    assert.equal(trInfo.transitionKind, 'drs-snap');
    assert.equal(pf.fidelity.get().simPpt, 1.65);
    lodStateNow = { ...lodStateNow, reduced: false };
    assert.equal(pf.sampleNonFluidFidelity({ slidingNow: true }).transitionKind, 'lod-switch');

    pf.meter.clearFidelityReadbackTimer();
  } finally {
    if (prevNavDesc) Object.defineProperty(globalThis, 'navigator', prevNavDesc);
    else delete globalThis.navigator;
  }
});

test('Unfold/Zip guest canvas detection prevents false content-vanished anomalies when #c3 is veiled (#9562/#9568)', async () => {
  const { isSurfaceGuestActive, resolveActiveSurfaceCanvas } = await import('../src/surface-guest.js');
  const { createPageFidelity } = await import('../src/page-fidelity.js');
  const { createCameraAccumulator } = await import('../src/camera-accumulator.js');

  const unfc = { id: 'unfc', width: 640, height: 640 };
  const zipc = { id: 'zipc', width: 640, height: 640 };
  const unfview = { hidden: true };
  const zipview = { hidden: true };
  const stage3 = {
    dataset: {},
    querySelector: (sel) => {
      if (sel === '#unfview') return unfview;
      if (sel === '#zipview') return zipview;
      if (sel.includes('#unfc')) return unfc;
      if (sel.includes('#zipc')) return zipc;
      return null;
    },
  };
  const c3El = { width: 640, height: 640, parentElement: stage3 };
  const rootClasses = new Set();
  const rootEl = { classList: { contains: (c) => rootClasses.has(c), toggle: (c, on) => { if (on) rootClasses.add(c); else rootClasses.delete(c); } } };

  // Normal Surface tab (#c3 owns #stage3)
  assert.equal(isSurfaceGuestActive({ rootEl, c3El }), false);
  assert.deepEqual(resolveActiveSurfaceCanvas({ rootEl, c3El }), { canvas: c3El, guest: null });

  // Unfold via stage3.dataset.guest='unf' (live DOM path)
  stage3.dataset.guest = 'unf';
  assert.equal(isSurfaceGuestActive({ rootEl, c3El }), true);
  assert.deepEqual(resolveActiveSurfaceCanvas({ rootEl, c3El }), { canvas: unfc, guest: 'unf' });
  delete stage3.dataset.guest;

  // The same transport on the donut leaves the actual stage visible.
  const donut = { rootEl, c3El, unfView: { isOpen: () => true, onTorus: () => true }, uiFlags: { unfoldOpen: true } };
  stage3.dataset.guest = 'unf';
  assert.equal(isSurfaceGuestActive(donut), false);
  assert.deepEqual(resolveActiveSurfaceCanvas(donut), { canvas: c3El, guest: null });
  delete stage3.dataset.guest;

  // Unfold via html.unf-open
  rootClasses.add('unf-open');
  assert.equal(isSurfaceGuestActive({ rootEl, c3El }), true);
  assert.deepEqual(resolveActiveSurfaceCanvas({ rootEl, c3El }), { canvas: unfc, guest: 'unf' });
  rootClasses.delete('unf-open');

  // Zip via html.zip-open or dataset.guest='zip'
  rootClasses.add('zip-open');
  assert.equal(isSurfaceGuestActive({ rootEl, c3El }), true);
  assert.deepEqual(resolveActiveSurfaceCanvas({ rootEl, c3El }), { canvas: zipc, guest: 'zip' });
  rootClasses.delete('zip-open');

  // Veiled stage or isGuestOpaque3()
  assert.equal(isSurfaceGuestActive({ rootEl, c3El, isGuestOpaque3: () => true }), true);
  assert.equal(isSurfaceGuestActive({ rootEl, c3El, stage: { veiled: () => ({ on: true, frames: 3 }) } }), true);
  assert.equal(isSurfaceGuestActive({ rootEl, c3El, uiFlags: { unfoldOpen: true } }), true);
  assert.equal(isSurfaceGuestActive({ rootEl, c3El, uiFlags: { zipOpen: true } }), true);

  // End-to-end check through createPageFidelity: textured surface -> open Unfold (veiled blank #c3) -> 0 content-vanished!
  let guestOpaque = false;
  let unfOpen = false;
  let drawImageCalls = 0;
  const blankPixels = new Uint8ClampedArray(32 * 32 * 4).fill(245);
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement: () => ({
      width: 32,
      height: 32,
      getContext: () => ({
        fillStyle: '',
        fillRect: () => {},
        drawImage: () => { drawImageCalls++; },
        getImageData: () => ({ data: blankPixels }),
      }),
    }),
  };
  try {
    const camAcc = createCameraAccumulator();
    const fstate = { didMove: false, zoomChanged: false, hadSlide: false, hadPhase: false, restSnap: false, drewNonFluid2: false, drewSurface3: false };
    const pf = createPageFidelity(withPage({
      rootEl,
      fpsBtn: null,
      fpsCanvas: null,
      c2El: { width: 0, height: 0 },
      c3El,
      isDark: () => false,
      getModel: () => ({ kind: 'S', st: { view: [1, 0, 0, 0, 1, 0, 0, 0, 1] } }),
      getPrint: () => ({ kind: 'jets' }),
      getDisc: () => ({ moving: () => false, holding: () => false, rect: () => ({ width: 640, height: 640 }) }),
      getFluid: () => ({ hasDomain: () => false, isActive: () => false }),
      getChainGl: () => null,
      getMotionPacer: () => ({ snapshot: () => ({ hz: 60, div: 1 }), hz: () => 60, div: () => 1 }),
      getStage: () => ({ loopState: () => ({ animating: false }), veiled: () => ({ on: guestOpaque, frames: 0 }) }),
      getPaneBridge: () => ({ on: false, getGl: () => null }),
      getPane: () => null,
      getPlayCtrl: () => ({ getPlay: () => null }),
      getFluidInitStats: () => null,
      getFstate: () => fstate,
      getLodGov: () => ({ drsTier: 0, justRestored: false }),
      getGlide: () => null,
      getPendingSlide: () => null,
      getSlideUntil: () => 0,
      getSlideSettleFrames: () => 0,
      decSlideSettleFrames: () => {},
      getFrameDrawCount: () => 10,
      getLastFrameBlurred: () => false,
      getLastWheelAt: () => -1e9,
      isInTick: () => false,
      isShown2: () => false,
      isShown3: () => true,
      isGuestOpaque3: () => guestOpaque,
      getUnfView: () => ({ isOpen: () => unfOpen }),
      getZipView: () => ({ isOpen: () => false }),
      fluidy: () => false,
      activeChart: () => 'globe',
      isRosette: () => false,
      getPatZoom: () => 1,
      getUhpAngle: () => 0,
      getRiemannView: () => null,
      getTimes: () => ({ scene: 0, paint: 0, weave: 0, collars: 0 }),
      fitMain: () => {},
      request: () => {},
    }));

    // Seed a prior valid textured surface sample so blank #c3 reads would otherwise trigger content-vanished
    const textured = new Uint8ClampedArray(32 * 32 * 4);
    for (let i = 0; i < 32 * 32; i++) {
      const v = ((i % 2) ^ ((i >> 5) % 2)) ? 220 : 30;
      textured[i * 4] = v; textured[i * 4 + 1] = v; textured[i * 4 + 2] = v; textured[i * 4 + 3] = 255;
    }
    const t0 = performance.now() + 2000;
    pf.fidelity.sampleCanvasPixels(textured, 32, 32, { source: 'surface', t: t0 });

    // Open Unfold (guest owns #stage3 and veils #c3): repeated surface ticks must NEVER probe blank #c3
    unfOpen = true;
    guestOpaque = true;
    stage3.dataset.guest = 'unf';
    for (let k = 1; k <= 5; k++) {
      fstate.drewSurface3 = true;
      pf.afterFrameFidelity(
        { t: t0 + k * 600, dtSec: 1 / 60, pace: { hz: 60, div: 1 } },
        { blurNow: false, activeDraw: false, camAcc, cameraSnap: {} },
      );
      pf.meter.runNonFluidProbe();
    }
    assert.equal(drawImageCalls, 0, 'veiled #c3 must never be probed while Unfold owns #stage3');
    assert.equal(pf.fidelity.get().anomalies.some((a) => a.kind === 'content-vanished'), false, 'zero false content-vanished during Unfold');
    assert.equal(pf.activeGpuMetrics()?.source, 'gl3-unf', 'activeGpuMetrics reports active guest canvas source');

    // Close Unfold -> normal #c3 surface probing resumes
    unfOpen = false;
    guestOpaque = false;
    delete stage3.dataset.guest;
    pf.markViewSwitch();
    fstate.drewSurface3 = true;
    pf.afterFrameFidelity(
      { t: t0 + 4000, dtSec: 1 / 60, pace: { hz: 60, div: 1 } },
      { blurNow: false, activeDraw: false, camAcc, cameraSnap: {} },
    );
    assert.ok(drawImageCalls > 0, 'normal #c3 surface probing resumes once Unfold closes');
    pf.meter.clearSurfaceProbe();
    pf.meter.clearFidelityReadbackTimer();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('3D ghosting across all 3D panes (#c3, #unfc, #zipc), zoom cadence jerks vs discrete wheel, and Peirce Play status-bar reporting', async () => {
  const { createPageFidelity } = await import('../src/page-fidelity.js');
  const { compute3dGhostStep } = await import('../src/surface-ghost.js');
  const { createCameraAccumulator } = await import('../src/camera-accumulator.js');

  // 1. Pure compute3dGhostStep measures quaternion angular motion and zoom delta
  assert.equal(compute3dGhostStep(null, { q: [0, 0, 0, 1], w: 600, h: 600 }).stepPx, 0);
  assert.equal(
    compute3dGhostStep(
      { q: [0, 0, 0, 1], zoom: 1, w: 600, h: 600 },
      { q: [0, 0, 0, 1], zoom: 1, w: 600, h: 600 },
    ).stepPx,
    0,
  );
  // Quaternion rotated by ~0.1 rad around Y -> visRadiusPx = 0.5 * 600 / 1.02 ≈ 294.1 px -> stepPx ≈ 29.4 px
  const sinHalf = Math.sin(0.05), cosHalf = Math.cos(0.05);
  const qStep = compute3dGhostStep(
    { q: [0, 0, 0, 1], zoom: 1, w: 600, h: 600 },
    { q: [0, sinHalf, 0, cosHalf], zoom: 1, w: 600, h: 600 },
  );
  assert.ok(qStep.dAngle > 0.095 && qStep.dAngle < 0.105, `expected ~0.1 rad, got ${qStep.dAngle}`);
  assert.ok(qStep.stepPx > 27 && qStep.stepPx < 31, `expected ~29.4px, got ${qStep.stepPx}`);

  // 2. sampleDragCadence catches zoomed iPad-Safari stutter (zoom-cadence-jerk) while staying silent on discrete mouse wheel & Play->zoom transition
  {
    let now = 2000;
    const tZoom = createFidelityTracker({ nowFn: () => now });
    // Discrete mouse wheel notches with pauses -> 0 false jerks
    for (const s of [0, 42, 0, 0, 38, 0, 40]) {
      now += 16.67;
      const r = tZoom.sampleDragCadence({ zooming: s > 0, wheeling: true, wheelKind: 'mouse', moving: s > 0, stepPx: s, dtMs: 16.67, t: now });
      assert.equal(r.jerk, false, `discrete mouse wheel stepPx=${s} must not false-alarm`);
    }
    assert.equal(tZoom.get().anomalies.some((a) => a.kind === 'zoom-cadence-jerk'), false);

    // Smooth Play -> zoom transition -> 0 false jerks
    tZoom.reset();
    now = 4000;
    for (let i = 0; i < 6; i++) {
      now += 16.67;
      assert.equal(tZoom.sampleDragCadence({ playing: true, moving: true, stepPx: 14, dtMs: 16.67, t: now }).jerk, false);
    }
    for (let i = 0; i < 4; i++) {
      now += 16.67;
      assert.equal(tZoom.sampleDragCadence({ holding: true, zooming: true, moving: true, stepPx: 6, dtMs: 16.67, t: now }).jerk, false);
    }

    // Zoomed-in Safari trackpad/gesture pinch stutter (0/24/0/24 beat-aliasing) -> fires zoom-cadence-jerk!
    tZoom.reset();
    now = 8000;
    for (const s of [10, 10, 10, 10, 0, 24, 0, 24]) {
      now += 16.67;
      tZoom.sampleDragCadence({ holding: false, zooming: true, moving: s > 0, stepPx: s, dtMs: 16.67, t: now });
    }
    assert.equal(tZoom.get().anomalies.some((a) => a.kind === 'zoom-cadence-jerk'), true, 'zoom stutter must emit zoom-cadence-jerk');

    // Touch pinch/drag zoom while holding pointer (20 frames of 0/24 beat-aliasing, exceeding CADENCE_STREAK_REQ=10) -> fires drag-cadence-jerk
    tZoom.reset();
    now = 12000;
    for (let k = 0; k < 20; k++) {
      now += 16.67;
      const s = (k % 2 === 0) ? 0 : 24;
      tZoom.sampleDragCadence({ holding: true, zooming: true, moving: s > 0, stepPx: s, dtMs: 16.67, t: now });
    }
    assert.equal(tZoom.get().anomalies.some((a) => a.kind === 'drag-cadence-jerk'), true, 'held zoom/pinch stutter must emit drag-cadence-jerk');
  }

  // 3. createPageFidelity samples ghosting on ALL 3D panes (#c3, #unfc, #zipc) AND updates Peirce Play sideways motion
  let ghostRecCalls = 0;
  let shown2 = false;
  let shown3 = true;
  let unfOpen = false;
  let zipOpen = false;
  let guestOpaque = false;
  let gl3BlurActive = false;
  let gl3Q = [0, 0, 0, 1];
  let unfQ = [0, 0, 0, 1];
  let zipQ = [0, 0, 0, 1];
  let peircePan = [0, 0];
  let sphereModel = { kind: 'S', st: { view: [1, 0, 0, 0, 1, 0, 0, 0, 1], peircePan } };

  const rootClasses = new Set();
  const rootEl = { classList: { toggle: (c, o) => { if (o) rootClasses.add(c); else rootClasses.delete(c); }, contains: (c) => rootClasses.has(c) } };
  const unfc = { width: 640, height: 640, clientWidth: 640, clientHeight: 640 };
  const zipc = { width: 640, height: 640, clientWidth: 640, clientHeight: 640 };
  const guestHost = {
    dataset: {},
    querySelector: (sel) => {
      if (sel === '#unfc, #unf' || sel === '#unfc' || sel === '#unf') return unfc;
      if (sel === '#zipc') return zipc;
      return null;
    },
  };
  const c3El = { width: 640, height: 640, clientWidth: 640, clientHeight: 640, parentElement: guestHost };

  const camAcc = createCameraAccumulator();
  const fstate = { didMove: false, zoomChanged: false, hadSlide: false, hadPhase: false, restSnap: false, drewNonFluid2: false, drewSurface3: false };
  const pf = createPageFidelity(withPage({
    rootEl,
    fpsBtn: null,
    fpsCanvas: null,
    c2El: { width: 640, height: 640 },
    c3El,
    isDark: () => false,
    getModel: () => sphereModel,
    getPrint: () => ({ kind: 'chain' }),
    getDisc: () => ({
      moving: () => false,
      holding: () => false,
      Rpx: () => 280,
      rect: () => ({ width: 640, height: 640 }),
      blurInfo: () => ({ blurActive: false, sphereFaceSize: 512, ppt: 2.0 }),
      lodInfo: () => ({ drsScale: 1, patScale: 1, ppt: 2.0 }),
      lodState: () => ({ scale: 1, ppt: 2.0, simPpt: 2.0, renderPath: 'sphere-gl', reduced: true, source: 'sphere-tex' }),
      renderPath: () => 'sphere-gl',
      marksShown: () => ({ off: false, cones: 4, lines: 0, segs: 2, glides: 0, ideal: 0 }),
    }),
    getFluid: () => ({ hasDomain: () => false, isActive: () => false }),
    getChainGl: () => null,
    getMotionPacer: () => ({ snapshot: () => ({ hz: 60, div: 1 }), hz: () => 60, div: () => 1 }),
    getStage: () => ({
      loopState: () => ({ animating: true }),
      veiled: () => ({ on: guestOpaque, frames: 0 }),
      camera: () => ({ q: gl3Q, zoom: 1, margin: 1.02 }),
      rect: () => ({ width: 640, height: 640 }),
      blurInfo: () => ({ blurActive: gl3BlurActive, taps: gl3BlurActive ? 8 : 0 }),
    }),
    getPaneBridge: () => ({ on: false, getGl: () => null }),
    getPane: () => null,
    getPlayCtrl: () => ({ getPlay: () => (shown2 ? { kind: 'go' } : null) }),
    getFluidInitStats: () => null,
    getFstate: () => fstate,
    getLodGov: () => ({ drsTier: 0, justRestored: false }),
    getGlide: () => null,
    getPendingSlide: () => null,
    getSlideUntil: () => 0,
    getSlideSettleFrames: () => 0,
    decSlideSettleFrames: () => {},
    getFrameDrawCount: () => 20,
    getLastFrameBlurred: () => false,
    getLastWheelAt: () => -1e9,
    isInTick: () => false,
    isShown2: () => shown2,
    isShown3: () => shown3,
    isGuestOpaque3: () => guestOpaque,
    getUnfView: () => ({
      isOpen: () => unfOpen,
      canvas: () => unfc,
      state: () => ({ open: unfOpen, view: { q: unfQ, zoom: 1 } }),
    }),
    getZipView: () => ({
      isOpen: () => zipOpen,
      canvas: () => zipc,
      state: () => ({ open: zipOpen, q: zipQ, zoom: 1 }),
    }),
    fluidy: () => false,
    activeChart: () => 'peirce',
    isRosette: () => false,
    getPatZoom: () => 1,
    getUhpAngle: () => 0,
    getRiemannView: () => null,
    getTimes: () => ({ scene: 0, paint: 0, weave: 0, collars: 0 }),
    fitMain: () => {},
    request: () => {},
  }));

  pf.initTelemetry({
    app: 'orbiflow',
    search: '?skiplog=https://collector.example/ingest',
    hash: '',
    perf: { summary: () => ({ stages: {} }) },
    loop: { setIdleCallback: () => {} },
    cardsEl: null,
    getCatalogOpenSnap: () => null,
    getUiFlags: () => ({ unfoldOpen: unfOpen, zipOpen: zipOpen }),
    onSleep: () => {},
    onWake: () => {},
  });
  // (ahead of the process's own clock, which the page's pauses after a change of view are told by: on a busy machine
  // this file's first five seconds were over before this test began, and every frame below fell in such a pause)
  let t = performance.now() + 5000;
  // Unfold guest spin (#unfc) with guestOpaque=false (independent unf camera)
  unfOpen = true;
  guestOpaque = false;
  c3El.parentElement.dataset.guest = 'unf';
  for (let i = 0; i < 6; i++) {
    t += 16.67;
    const a = 0.08 * (i + 1);
    unfQ = [0, Math.sin(a), 0, Math.cos(a)]; // ~45 px/frame at 640px canvas
    pf.recordFrame('surface', t, { hz: 60, div: 1 });
  }
  const unfGhostFrames = pf.fidelity.get().ghost.ghostFrames;
  assert.ok(unfGhostFrames > 0, `unfoldview 3D spin must sample ghosting; got ${unfGhostFrames}`);

  // Zip guest spin (#zipc)
  unfOpen = false;
  zipOpen = true;
  c3El.parentElement.dataset.guest = 'zip';
  for (let i = 0; i < 6; i++) {
    t += 16.67;
    const a = 0.08 * (i + 1);
    zipQ = [0, Math.sin(a), 0, Math.cos(a)];
    pf.recordFrame('surface', t, { hz: 60, div: 1 });
  }
  assert.ok(pf.fidelity.get().ghost.ghostFrames > unfGhostFrames, 'zipview 3D spin must also sample ghosting');

  // gl3 (#c3) spin without blur
  zipOpen = false;
  guestOpaque = false;
  delete c3El.parentElement.dataset.guest;
  const beforeGl3 = pf.fidelity.get().ghost.ghostFrames;
  for (let i = 0; i < 6; i++) {
    t += 16.67;
    const a = 0.08 * (i + 1);
    gl3Q = [0, Math.sin(a), 0, Math.cos(a)];
    pf.recordFrame('surface', t, { hz: 60, div: 1 });
  }
  assert.ok(pf.fidelity.get().ghost.ghostFrames > beforeGl3, 'unblurred gl3 surface spin must sample ghosting');

  // Peirce Play sideways pan updates non-fluid quality & ghosting & status-bar meter
  shown2 = true;
  shown3 = false;
  camAcc.resetFidelity({ sphereView: sphereModel.st.view, peircePan: [0, 0] });
  for (let i = 0; i < 6; i++) {
    t += 16.67;
    fstate.didMove = true;
    fstate.drewNonFluid2 = true;
    peircePan[0] += 0.18;
    pf.afterFrameFidelity(
      { t, dtSec: 1 / 60, pace: { hz: 60, div: 1 } },
      { blurNow: false, activeDraw: true, camAcc, cameraSnap: { sphereView: sphereModel.st.view, peircePan: [...peircePan] } },
    );
  }
  assert.equal(pf.meter.meterFace().grade, 'soft', 'Peirce Play non-fluid ppt=2.0 updates status-bar grade to soft');
  assert.ok(pf.fidelity.get().ghost.maxScore > 0, 'Peirce Play sideways pan feeds perceptual ghosting');
  assert.ok((pf.getSkipLog().flush('manual')?.fidelity?.ghostFrames || 0) > 0, '3D + Peirce ghosting recorded on skipLog episode');
  pf.getSkipLog().close();

  // 4. what a print with a renderer of its own says of its last frame (fluid-loop.js, getOwnGL), where that one has no count of its own: the Ripples
  const wavesFstate = { didMove: true, fluidShutNow: true, zoomChanged: false, hadSlide: false, hadPhase: false, restSnap: false, drewNonFluid2: false, drewSurface3: false };
  const wavesCamAcc = createCameraAccumulator();
  const wavesPan = [0, 0];
  const wavesModel = { kind: 'S', st: { view: [1, 0, 0, 0, 1, 0, 0, 0, 1], peircePan: wavesPan } };
  wavesCamAcc.resetFidelity({ sphereView: wavesModel.st.view, peircePan: [0, 0] });
  const pfWaves = createPageFidelity(withPage({
    rootEl, fpsBtn: null, fpsCanvas: null, c2El: { width: 800, height: 600 }, c3El,
    isDark: () => false, getModel: () => wavesModel, getPrint: () => ({ kind: 'waves' }),
    getDisc: () => ({ moving: () => false, holding: () => false, Rpx: () => 280, rect: () => ({ width: 800, height: 600 }), blurInfo: () => ({ blurActive: false }), marksShown: () => ({ off: true }) }),
    getFluid: () => ({
      hasDomain: () => true, isActive: () => true, standsIn: () => true, isRunning: () => true, consumeTransitions: () => [],
      // Real fluid-loop.js exposes fluidGL.stats() (without flowTaps) while the engine rests
      stats: () => ({ shut: null }),
      getOwnGL: () => ({
        canvas: { className: 'waves-gl', width: 800, height: 600 },
        stats: () => ({
          ms: 1.5, w: 800, h: 600, frames: 12,
          shutTaps: 90, blurActive: true, blurTaps: 90, effectiveTaps: 90, blurPasses: 2, blurJitter: false,
          fboPasses: 3, compiles: 0, totalCompiles: 4, fboAllocs: 0, totalFboAllocs: 2,
        }),
      }),
    }),
    getChainGl: () => null, getMotionPacer: () => ({ snapshot: () => ({ hz: 60, div: 1 }), hz: () => 60, div: () => 1 }),
    getStage: () => ({ loopState: () => ({ animating: false }), veiled: () => ({ on: false, frames: 0 }) }),
    getPaneBridge: () => ({ on: false, getGl: () => null }), getPane: () => null,
    getPlayCtrl: () => ({ getPlay: () => ({ kind: 'go' }) }), getFluidInitStats: () => null,
    getFstate: () => wavesFstate, getLodGov: () => ({ drsTier: 0, justRestored: false }),
    getGlide: () => null, getPendingSlide: () => null, getSlideUntil: () => 0,
    getSlideSettleFrames: () => 0, decSlideSettleFrames: () => {}, getFrameDrawCount: () => 12,
    getLastFrameBlurred: () => false, getLastWheelAt: () => -1e9, isInTick: () => false,
    isShown2: () => true, isShown3: () => false, fluidy: () => true, activeChart: () => 'peirce',
    isRosette: () => false, getPatZoom: () => 1, getUhpAngle: () => 0, getRiemannView: () => null,
    getTimes: () => ({}), fitMain: () => {}, request: () => {},
  }));
  const wGm = pfWaves.activeGpuMetrics();
  assert.equal(wGm.source, 'waves-gl');
  assert.equal(wGm.shutTaps, 90);
  assert.equal(wGm.fboPasses, 3);
  assert.equal(wGm.totalCompiles, 4);
  assert.equal(wGm.totalFboAllocs, 2);

  // Feed 8x Play motion through afterFrameFidelity even with fluidShutNow=true:
  // the 2-pass 90-tap non-jittered shutter of its own renderer overrides fluidGL fallback and attenuates ghosting (< 0.40)
  const wavesT0 = performance.now() + 5000;
  for (let i = 0; i < 6; i++) {
    wavesPan[0] += 0.14;
    pfWaves.afterFrameFidelity(
      { t: wavesT0 + i * 16.67, dtSec: 1 / 60, pace: { hz: 60, div: 1 } },
      { blurNow: false, activeDraw: true, camAcc: wavesCamAcc, cameraSnap: { sphereView: wavesModel.st.view, peircePan: [...wavesPan] } },
    );
  }
  assert.equal(pfWaves.fidelity.get().ghost.ghostFrames, 0, '2-pass 90-tap waves shutter in the stats of its own renderer attenuates Play ghosting even with fluidShutNow=true');
  assert.ok(pfWaves.fidelity.get().ghost.maxScore < 0.40, `expected attenuated waves ghostMax < 0.40, got ${pfWaves.fidelity.get().ghost.maxScore}`);

  pf.meter.clearSurfaceProbe();
  pf.meter.clearFidelityReadbackTimer();
  pfWaves.meter.clearSurfaceProbe();
  pfWaves.meter.clearFidelityReadbackTimer();
});

for (const [source, renderPath] of [['waves', 'waves-gl'], ['fields', 'fields-gl']]) test(`the ${source === 'waves' ? 'Ripples' : 'Waves'}' own drift suppresses steady rim/luma/thickness pops while catching abrupt jumps and blanks`, () => {
  const w = 32, h = 32;
  const makeFrame = (bright) => {
    const rgba = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const rim = (y < 4 || y >= h - 4 || x < 4 || x >= w - 4);
        const val = rim ? bright : ((x ^ y) & 1 ? 80 : 40);
        rgba[i] = val; rgba[i + 1] = val; rgba[i + 2] = val; rgba[i + 3] = 255;
      }
    }
    return rgba;
  };
  let now = 1000;
  const pops = [];
  const tracker = createFidelityTracker({ nowFn: () => now, onPop: (p) => pops.push(p) });
  // Steady monotone brightening of rings across 4 probes (|d1 - dPrev| < 0.75 * |d1|) must NOT fire pops
  const steadyLevels = [100, 130, 160, 190];
  for (const b of steadyLevels) {
    now += 300;
    tracker.sampleCanvasPixels(makeFrame(b), w, h, { t: now, source, renderPath, moving: false });
  }
  assert.equal(tracker.get().pops, 0, `expected 0 pops on steady drift, got ${JSON.stringify(pops)}`);

  // Abrupt brightness drop/jump (d1 flips sharply vs dPrev) MUST still fire a pop
  now += 300;
  tracker.sampleCanvasPixels(makeFrame(20), w, h, { t: now, source, renderPath, moving: false });
  now += 400;
  assert.ok(tracker.get().pops >= 1, 'abrupt non-steady jump must still emit a pop');

  // Abrupt blank screen MUST still emit blank-pop even on drifting source
  const blank = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) blank[i * 4 + 3] = 255;
  now += 300;
  tracker.sampleCanvasPixels(blank, w, h, { t: now, source, renderPath, moving: false });
  now += 400;
  assert.equal(tracker.pops(), pops.length);
  assert.ok(pops.some((p) => p.kind === 'blank-pop'), 'blank frame must still emit blank-pop');
});

test('a steady dye pair prepares the optional Time + Color program before the first offset', () => {
  const gl = createMockWebGL2(), pipe = createFidelityGL({ useSpatialStats: true });
  gl.uniform4fv = () => {};
  assert.ok(pipe.attachGL(gl, {}));
  const before = gl.stats.programsCreated;
  const patch = { w: 640, h: 960, pitch: 4, receive() {} };
  assert.ok(pipe.sampleDye({}, 640, 960, patch));
  assert.ok(pipe.sampleDye({}, 640, 960, patch));
  pipe.pollReadback(100);
  assert.equal(gl.stats.programsCreated, before + 1);
  assert.ok(pipe.sampleDye({}, 640, 960, { tcPoints: new Float32Array(256), receive() {} }));
  assert.equal(gl.stats.programsCreated, before + 1);
  pipe.disposeGL();
  assert.equal(gl.stats.programsDeleted, before + 1);
});

test('Time + Color sparsely samples after link, uses two slots, and retains independent bytes', () => {
  const gl = createMockWebGL2(), got = [];
  gl.uniform4fv = (_, data) => assert.equal(data.length, 256);
  const pipe = createFidelityGL({ useSpatialStats: true });
  assert.ok(pipe.attachGL(gl, {}));
  const look = (n = 256) => pipe.sampleDye({}, 640, 960, {
    tcPoints: new Float32Array(n), receive: b => got.push(b),
  });
  const before = gl.stats.programsCreated;
  assert.equal(look(255), false);
  assert.equal(gl.stats.programsCreated, before);
  assert.equal(look(), false);
  assert.equal(gl.stats.programsCreated, before + 1);
  gl.setSyncStatus(gl.TIMEOUT_EXPIRED);
  assert.ok(look());
  assert.ok(look());
  assert.equal(look(), false);
  pipe.pollReadback(0);
  assert.equal(got.length, 0);
  gl.setSyncStatus(gl.CONDITION_SATISFIED);
  pipe.pollReadback(200);
  assert.deepEqual(got.map(b => b.length), [512, 512]);
  assert.notEqual(got[0].buffer, got[1].buffer);
  pipe.detachGL();
  assert.equal(gl.stats.programsCreated, gl.stats.programsDeleted);
});

test('Clocks spaced 2d-blur coast deceleration uses trapezoidal interval speed while preserving ground/snap/slow/adjacent pops', () => {
  const w = 32, h = 32;
  const makeScrolls = (fgFrac, bg = 0, fg = 220) => {
    const rgba = new Uint8Array(w * h * 4);
    const cut = Math.round(w * h * fgFrac);
    for (let i = 0; i < w * h; i++) {
      const v = i < cut ? fg : bg;
      rgba[i * 4] = v; rgba[i * 4 + 1] = v; rgba[i * 4 + 2] = v; rgba[i * 4 + 3] = 255;
    }
    return rgba;
  };
  const hi = makeScrolls(0.18), lo = makeScrolls(0.05), bgJump = makeScrolls(0.18, 45);

  const runCase = (opts) => {
    let now = 1000;
    const tracker = createFidelityTracker({ nowFn: () => now });
    const sample = (bytes, dt, extra = {}) => {
      now += dt;
      tracker.sampleCanvasPixels(bytes, w, h, { t: now, source: 'clocks', renderPath: '2d-blur', ...extra });
    };
    sample(hi, 0, { stepPx: opts.prevStep, moving: true });
    sample(hi, 150, { stepPx: opts.prevStep, moving: true });
    sample(opts.nextFrame || lo, opts.dt, { stepPx: opts.curStep, moving: true, ...opts.extra });
    now += 400;     // (judged with the looks after it, or 400 ms later)
    return tracker.get().events;
  };

  // Spaced 150ms Clocks 2d-blur coast from fast motion (50px -> 3px) traveled >200px: no false luma-pop.
  assert.deepEqual(runCase({ prevStep: 50, curStep: 3, dt: 150 }), []);
  // Ground luma shift, slow speed, and adjacent frames, a known switch among them, must still fire luma-pop. (A look before a
  // known switch is the picture before it since Thu 24 Dec 2026, and not one from 150 ms and 240 px ago.)
  assert.ok(runCase({ prevStep: 50, curStep: 3, dt: 150, nextFrame: bgJump }).some((e) => e.kind === 'luma-pop'));
  assert.ok(runCase({ prevStep: 50, curStep: 3, dt: 17, extra: { restSnap: true } }).some((e) => e.kind === 'luma-pop'));
  assert.ok(runCase({ prevStep: 4, curStep: 3, dt: 150 }).some((e) => e.kind === 'luma-pop'));
  assert.ok(runCase({ prevStep: 50, curStep: 3, dt: 17 }).some((e) => e.kind === 'luma-pop'));
});

test('analyzePixelGrid tracks rimPeakLuma and outerRimPeakLuma and flags paused fluid rim brightness flicker', () => {
  const w = 64, h = 64;
  const makeRimStarsFrame = (starByte) => {
    const rgba = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const r = Math.hypot(x - 31.5, y - 31.5) / 28;
        const isStar = r >= 0.80 && r <= 0.96 && (x % 7 === 0) && (y % 7 === 0);
        const v = isStar ? starByte : (r <= 1.0 ? 22 : 16);
        rgba[idx] = v; rgba[idx + 1] = v; rgba[idx + 2] = v; rgba[idx + 3] = 255;
      }
    }
    return rgba;
  };
  const lo = makeRimStarsFrame(125), hi = makeRimStarsFrame(235);
  const gLo = analyzePixelGrid(lo, w, h, { discMask: [28 / w, 28 / h, 1, 0.5] });
  const gHi = analyzePixelGrid(hi, w, h, { discMask: [28 / w, 28 / h, 1, 0.5] });
  assert.ok(gHi.rimPeakLuma > gLo.rimPeakLuma + 0.12);
  assert.ok(gHi.outerRimPeakLuma > gLo.outerRimPeakLuma + 0.12);

  // Paused fluid (source: 'fluid-h', paused: true) does not drift like live fluid and must catch rim peak flicker.
  let now = 2000;
  const pausedTracker = createFidelityTracker({ nowFn: () => now });
  const runSeq = (tracker, paused) => {
    const frames = [lo, lo, hi, lo, hi];
    for (const f of frames) {
      now += 17;
      tracker.sampleCanvasPixels(f, w, h, {
        t: now, source: 'fluid-h', moving: true, paused, speedPx: 3, discMask: [28 / w, 28 / h, 1, 0.5],
      });
    }
    now += 400;
    return tracker.get().events;
  };
  const pausedEvents = runSeq(pausedTracker, true);
  assert.ok(pausedEvents.some((e) => e.channel === 'rim-intensity-pop' || e.kind === 'luma-pop'));

  // Steady paused fluid produces zero pops; unpaused live fluid is free to advect luminance naturally.
  now = 4000;
  const steadyPaused = createFidelityTracker({ nowFn: () => now });
  for (let i = 0; i < 5; i++) {
    now += 17;
    steadyPaused.sampleCanvasPixels(lo, w, h, {
      t: now, source: 'fluid-h', moving: true, paused: true, speedPx: 3, discMask: [28 / w, 28 / h, 1, 0.5],
    });
  }
  assert.deepEqual(steadyPaused.get().events, []);

  now = 6000;
  const liveTracker = createFidelityTracker({ nowFn: () => now });
  assert.deepEqual(runSeq(liveTracker, false), []);
});

test('decodeSrgbLuma, extractBackbufferSurveyHits, measureBackbufferStarPatches, and transportChartPoints handle rim stars across charts', () => {
  // 1. sRGB linearization & alpha skip
  const px = new Uint8Array([0, 0, 0, 0, 186, 186, 186, 255, 255, 255, 255, 255]);
  assert.equal(decodeSrgbLuma(px, 0), 0);
  const midL = decodeSrgbLuma(px, 1);
  assert.ok(midL > 0.48 && midL < 0.51);
  assert.ok(Math.abs(decodeSrgbLuma(px, 2) - 1) < 1e-6);

  // 2. Backbuffer survey prioritizes unsaturated [0.32, 0.62] hits over bright saturation or dark ground
  const surveyBytes = new Uint8Array(512);
  const surveyUvs = [];
  const setPx = (slot, byte) => {
    surveyBytes[slot * 4] = byte; surveyBytes[slot * 4 + 1] = byte; surveyBytes[slot * 4 + 2] = byte; surveyBytes[slot * 4 + 3] = 255;
  };
  for (let i = 0; i < 128; i++) surveyUvs.push({ u: 0.1 + (i % 16) * 0.05, v: 0.1 + Math.floor(i / 16) * 0.1 });
  setPx(0, 60);   // dark ground (l < 0.05) -> skipped
  setPx(1, 245);  // saturated (> 0.74) -> skipped
  setPx(2, 182);  // clean star in [0.32, 0.62] -> picked first
  setPx(15, 210); // brighter secondary band [0.62, 0.74] -> picked after band 0
  const hits = extractBackbufferSurveyHits(surveyBytes, surveyUvs, { maxOut: 4, minLuma: 0.28, maxLuma: 0.74, minDistUv: 0.025 });
  assert.equal(hits.length, 2);
  assert.deepEqual({ u: hits[0].u, v: hits[0].v }, surveyUvs[2]);

  // 3. 32 x 4 packed patch measurement reports min/max/contrast/grid offset
  const patchBytes = new Uint8Array(32 * 4 * 4);
  for (let py = 0; py < 4; py++) {
    for (let px0 = 0; px0 < 4; px0++) {
      const idx = py * 32 + 4 + px0; // star index 1 (xBase = 4)
      const val = (px0 === 2 && py === 1) ? 186 : 90;
      patchBytes[idx * 4] = val; patchBytes[idx * 4 + 1] = val; patchBytes[idx * 4 + 2] = val; patchBytes[idx * 4 + 3] = 255;
    }
  }
  const meas = measureBackbufferStarPatches(patchBytes, 2, 32, 4);
  assert.equal(meas.length, 2);
  assert.equal(meas[0].valid, false);
  assert.equal(meas[1].valid, true);
  assert.ok(meas[1].contrast > 0.35);
  assert.equal(meas[1].dxGrid, 0.5);
  assert.equal(meas[1].dyGrid, -0.5);

  // 4. Camera point transport preserves rigid hyperbolic/spherical/euclidean positions
  const W = 800, H = 600;
  const gH = chartGeom('disc', W, H, 0, 1, W);
  const pH = unproject(gH, gH.cx + 0.8 * gH.Rpx, gH.cy).p;
  const gHstep = [Math.cos(0.05), 0, 0, Math.sin(0.05)]; // pure rotation PSU(1,1)
  const qHNext = projectInto(gH, apply(psuToSO21Mat(gHstep), pH), [0, 0, 0]);
  const [movedH, offH] = transportChartPoints({
    kind: 'H', chart: 'disc', W, H, fitW: W, zoom: 1, prevZoom: 1,
    frameAccH: gHstep, points: [{ u: (gH.cx + 0.8 * gH.Rpx) / W, v: 0.5 }, { u: -0.2, v: 0.5 }],
  });
  assert.ok(movedH && Math.abs(movedH.u * W - qHNext[0]) < 1e-6);
  assert.equal(offH, null);

  const angS = 0.08;
  const prevS = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const currS = [Math.cos(angS), -Math.sin(angS), 0, Math.sin(angS), Math.cos(angS), 0, 0, 0, 1];
  const [movedS] = transportChartPoints({
    kind: 'S', chart: 'globe', W, H, fitW: W, zoom: 1, prevZoom: 1,
    sphereView: currS, prevSphereView: prevS, points: [{ u: 0.5 + (0.4 * Math.min(W, H) * 0.47) / W, v: 0.5 }],
  });
  assert.ok(movedS && movedS.v > 0.5);

  const [movedE] = transportChartPoints({
    kind: 'E', chart: 'wallpaper', W, H, fitW: W, zoom: 1, prevZoom: 1, scaleE: 100,
    frameAccE: [1, 0, 0.2, -0.1], points: [{ u: 0.5, v: 0.5 }],
  });
  assert.ok(movedE && Math.abs((movedE.u - 0.5) * W - 20) < 1e-6);
});

test('observePausedStarSamples catches multi-star brightness flicker and ignores steady, single-star, zooming, or unpaused baselines', () => {
  let now = 1000;
  const mk = () => createFidelityTracker({ nowFn: () => now });
  const stepObs = (tr, seq, opts = {}) => {
    const pops = [];
    for (const pair of seq) {
      now += 17;
      const ev = tr.observePausedStarSamples([
        { id: 1, valid: true, peakLuma: pair[0] },
        { id: 2, valid: pair[1] !== null, peakLuma: pair[1] ?? 0 },
      ], { t: now, source: 'fluid-h', moving: true, zooming: false, speedPx: 3, paused: true, ...opts });
      if (ev) pops.push(ev);
    }
    return pops;
  };

  // Multi-star paused flicker sequence (~10% oscillations on 2 stars after 1 settling sample): triggers flicker-pop + anomaly.
  const trHit = mk();
  const hitPops = stepObs(trHit, [
    [0.44, 0.50], [0.44, 0.50], // sample 0 creates hist, sample 1 settles
    [0.50, 0.44], [0.44, 0.50], [0.50, 0.44],
  ]);
  assert.equal(hitPops.length, 1);
  assert.equal(hitPops[0].kind, 'flicker-pop');
  assert.equal(hitPops[0].subchannel, 'rim-star-luma');
  assert.equal(hitPops[0].paused, true);
  assert.ok(trHit.get().anomalies.some((a) => a.kind === 'rim-star-flicker'));

  // Laptop-magnitude (<5.5%) oscillations: zero pops.
  now = 2000;
  const trSteady = mk();
  assert.deepEqual(stepObs(trSteady, [
    [0.50, 0.52], [0.50, 0.52], [0.515, 0.505], [0.50, 0.52], [0.515, 0.505],
  ]), []);

  // Single-star edge artifact (second star steady): zero pops.
  now = 3000;
  const trOne = mk();
  assert.deepEqual(stepObs(trOne, [
    [0.44, 0.52], [0.44, 0.52], [0.52, 0.52], [0.44, 0.52], [0.52, 0.52],
  ]), []);

  // Unpaused, zooming, or non-fluid source (clocks): zero pops.
  now = 4000;
  assert.deepEqual(stepObs(mk(), [[0.44, 0.50], [0.44, 0.50], [0.50, 0.44], [0.44, 0.50]], { paused: false }), []);
  now = 5000;
  assert.deepEqual(stepObs(mk(), [[0.44, 0.50], [0.44, 0.50], [0.50, 0.44], [0.44, 0.50]], { zooming: true }), []);
  now = 6000;
  assert.deepEqual(stepObs(mk(), [[0.44, 0.50], [0.44, 0.50], [0.50, 0.44], [0.44, 0.50]], { source: 'clocks' }), []);
});

test('fidelity-gl sampleBackbuffer uses 4 async slots without mutating DRAW_FRAMEBUFFER and keeps a paused picture apart from a live one', () => {
  const gl = createMockWebGL2({ rows: true });
  const copies = [];
  const origBind = gl.bindFramebuffer;
  const readFbos = [], drawFbos = [];
  gl.READ_FRAMEBUFFER = 0x8ca8;
  gl.DRAW_FRAMEBUFFER = 0x8ca9;
  gl.READ_FRAMEBUFFER_BINDING = 0x8caa;
  gl.DRAW_FRAMEBUFFER_BINDING = 0x8cab;
  gl.drawingBufferWidth = 640;
  gl.drawingBufferHeight = 480;
  let curRead = null, curDraw = { sentinel: true };
  gl.bindFramebuffer = (target, fbo) => {
    if (target === gl.READ_FRAMEBUFFER) { curRead = fbo; readFbos.push(fbo); }
    else if (target === gl.DRAW_FRAMEBUFFER) { curDraw = fbo; drawFbos.push(fbo); }
    else { curRead = curDraw = fbo; origBind(target, fbo); }
  };
  const origGetParam = gl.getParameter;
  gl.getParameter = (p) => (p === gl.READ_FRAMEBUFFER_BINDING ? curRead : p === gl.DRAW_FRAMEBUFFER_BINDING ? curDraw : origGetParam(p));
  gl.copyTexSubImage2D = (target, lvl, dx, dy, sx, sy, w, h) => copies.push({ dx, dy, sx, sy, w, h });

  const batches = [];
  const pipe = createFidelityGL({ onRedBytes: (_b, meta) => batches.push(meta) });
  assert.ok(pipe.attachGL(gl, {}));

  // Toggle paused across deferred sampleFrame calls -> the two go together, and each is told with its own.
  curDraw = { sentinel: true };
  pipe.sampleFrame({}, 640, 480, { deferReadback: true, moving: true, paused: false, speedPx: 3 }, 0); // sets prevValid
  pipe.sampleFrame({}, 640, 480, { deferReadback: true, moving: true, paused: false, speedPx: 3 }, 16);
  pipe.sampleFrame({}, 640, 480, { deferReadback: true, moving: true, paused: true, speedPx: 3 }, 33);
  pipe.pollReadback(40, { flush: true });
  pipe.pollReadback(45);
  assert.equal(batches.length, 2);
  assert.equal(batches[0].paused, false);
  assert.equal(batches[1].paused, true);

  // Backbuffer probe packs up to 4 concurrent frames, preserves caller's DRAW_FRAMEBUFFER, and cleans up on detach.
  const got = [];
  gl.setSyncStatus(gl.TIMEOUT_EXPIRED);
  curDraw = { sentinel: 'caller' };
  const boxes = [{ sx: 10, sy: 12, dx: 0, dy: 0, w: 4, h: 4 }];
  for (let i = 0; i < 4; i++) assert.equal(pipe.sampleBackbuffer(640, 480, { boxes, receive: (b) => got.push(b) }), true);
  assert.equal(pipe.sampleBackbuffer(640, 480, { boxes, receive: () => {} }), false);
  assert.equal(curDraw?.sentinel, 'caller');
  assert.equal(copies.length, 4);
  gl.setSyncStatus(gl.CONDITION_SATISFIED);
  pipe.pollReadback(50);
  assert.equal(got.length, 4);
  pipe.detachGL();
  assert.equal(gl.stats.fbosCreated, gl.stats.fbosDeleted);
  assert.equal(gl.stats.texturesCreated, gl.stats.texturesDeleted);
});

test('the program of the cadence bursts is begun by the first of them and taken once it is linked: no picture waits for it', () => {
  const COMPLETION = 0x91b1;
  for (const linkedInTime of [true, false]) {
    const gl = createMockWebGL2({ rows: true }), param = gl.getProgramParameter, create = gl.createProgram;
    const programs = [], linked = new Set();
    let waits = 0, t = 1000, tells = false;
    gl.getExtension = (name) => (tells && name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: COMPLETION } : null);
    gl.createProgram = () => { programs.push(create()); return programs.at(-1); };
    gl.getProgramParameter = (p, key) => {
      if (key === COMPLETION) return linked.has(p);
      if (!linked.has(p)) waits++;
      return param(p, key);
    };
    const tracker = createFidelityTracker({ now: () => t });
    const picture = (more) => { t += 16.67; tracker.sampleFrame({}, 800, 600, { t, dtMs: 16.67, deferReadback: true, ...more }); };
    const burst = () => {
      for (let slot = 0; slot < CADENCE_BURST_LEN; slot++) {
        picture({ maxBatchFrames: 16, cadenceSlot: slot, cadenceFlush: slot === CADENCE_BURST_LEN - 1, steps: 1, source: 'fluid-s' });
      }
      tracker.pollReadback(t + 5, { flush: true });
      return tracker.get({ episode: true }).cadence?.pixelBursts || 0;
    };
    assert.ok(tracker.attachGL(gl, {}), 'the meter\'s other programs are made at once here');
    tells = true;                                // (and from now on the browser says when a program is linked)
    picture({ skipCompare: true });
    const before = programs.length;
    waits = 0;
    assert.equal(burst(), 0, 'a burst is not read while the program is being linked');
    assert.equal(programs.length, before + 1);
    if (linkedInTime) {
      linked.add(programs[before]);
      assert.equal(burst(), 1, 'and the next one is');
      assert.equal(programs.length, before + 1, 'by the program that was begun');
    }
    assert.equal(waits, 0, 'nothing was asked of a program that is being linked');
    tracker.dispose();
    assert.equal(gl.stats.programsCreated, gl.stats.programsDeleted);
    assert.equal(gl.stats.texturesCreated, gl.stats.texturesDeleted);
  }
});

test('CADENCE_FS and zoom cadence meter distinguish 60 Hz baselines from 30/15 Hz repeated frames', () => {
  checkBalanced(CADENCE_FS, 'CADENCE_FS');
  assert.ok(CADENCE_FS.includes('#version 300 es'));
  assert.ok(!/\btexture2D\b/.test(CADENCE_FS));
  assert.ok(!/\bgl_FragColor\b/.test(CADENCE_FS));
  assert.equal(Object.keys(FIDELITY_SHADERS).length, 4);

  // 1) Healthy 60 Hz full-rate stream: a plane under a child that lies over all of the picture (a phone's fast swipe holds the parent, here at 10 Hz, with the child at 60 Hz)
  let nowT = 1000;
  const tracker = createFidelityTracker({ now: () => nowT });
  for (let i = 0; i < 24; i++) {
    nowT += 16.67;
    tracker.samplePictureCadence({
      t: nowT, dtMs: 16.67,
      steps: (i % 6) === 0 ? 1 : 0,
      childSteps: 1,
      childActive: true,
      childBlend: 1,
      moving: i >= 12,
      speedPx: i >= 12 ? 4 : 0,
      source: 'fluid-h',
    });
  }
  const healthy = tracker.get();
  assert.equal(healthy.cadence.cadenceDrop, false, '60 Hz zoomed child must not trigger cadenceDrop when parent runs at 10 Hz');
  assert.equal(healthy.cadence.subRate, 'full');
  assert.ok(healthy.cadence.effectiveFps >= 58, `expected ~60 effectiveFps, got ${healthy.cadence.effectiveFps}`);
  assert.ok(healthy.cadence.parentEffectiveFps <= 15, `expected throttled parentEffectiveFps <= 15, got ${healthy.cadence.parentEffectiveFps}`);
  assert.equal(healthy.anomalies.filter(a => a.kind === 'sampled-scene-repeat').length, 0);
  // fidelityMark omits cadence badge fields when cadence is healthy
  assert.equal('cadenceText' in fidelityMark(healthy, nowT), false);

  // 1b) A ball's child leaves much of the picture to the ball's own ink. On his laptop, Mon 28 Dec 2026, 15:36, that went on in every fifth picture beside a child that went on in each, and this said "full"
  for (const [every, says, fps] of [[1, 'full', 60], [2, 'half', 30], [5, 'quarter', 12]]) {
    tracker.reset();
    for (let i = 0; i < 40; i++) { nowT += 16.67; tracker.samplePictureCadence({ t: nowT, dtMs: 16.67, steps: i % every ? 0 : 1, childSteps: 1, childActive: true, childBlend: 1, source: 'fluid-s' }); }
    const ball = tracker.get({ episode: true });
    assert.equal(ball.cadence.subRate, says, `the ball in every ${every}`);
    assert.ok(Math.abs(ball.cadence.effectiveFps - fps) < 1, `${ball.cadence.effectiveFps} pictures a second for ${fps}`);
    assert.equal(ball.anomalies.some((a) => a.kind === 'sampled-scene-repeat'), every > 1);
  }
  tracker.reset();

  // 2) Still / unmoving and paused baselines must never false-alarm
  const stillSamples = Array.from({ length: 12 }, (_, i) => ({ t: i * 16.67, dtMs: 16.67, wholeDiff: 0, centerDiff: 0 }));
  const stillSum = summarizeCadenceSamples(stillSamples);
  assert.equal(stillSum.subRate, 'still');
  assert.equal(stillSum.cadenceDrop, false);
  const pausedSum = summarizeCadenceSamples([{ dtMs: 16.67, steps: 0, paused: true }]);
  assert.equal(pausedSum.frames, 0);

  // 3) 30 Hz half-rate zoomed Jets (both rest and pan/zoom) drops effectiveFps to ~30 and raises sampled-scene-repeat
  tracker.reset();
  for (let i = 0; i < 12; i++) {
    nowT += 16.67;
    tracker.samplePictureCadence({
      t: nowT, dtMs: 16.67,
      steps: (i % 6) === 0 ? 1 : 0,
      childSteps: (i % 2) === 0 ? 1 : 0,
      childActive: true,
      childBlend: 1,
      moving: i >= 6,
      zooming: i >= 6,
      speedPx: i >= 6 ? 6 : 0,
      source: 'fluid-h',
    });
  }
  const half = tracker.get({ episode: true });
  assert.equal(half.cadence.cadenceDrop, true);
  assert.equal(half.cadence.subRate, 'half');
  assert.equal(half.cadence.staleFrames, 6);
  assert.ok(half.cadence.effectiveFps >= 28 && half.cadence.effectiveFps <= 32, `expected ~30 fps, got ${half.cadence.effectiveFps}`);
  assert.ok(half.anomalies.some(a => a.kind === 'sampled-scene-repeat'));
  const markHalf = fidelityMark(half, nowT);
  assert.equal(markHalf.cadenceText, '30 fps');
  assert.equal(markHalf.cadenceTone, 'warn');
  assert.match(fidelityTitle(half), /picture: 30\.0\/60 fps, 6\/12 held/);

  // 4) 15 Hz quarter-rate zoomed Jets raises cadenceTone='bad' and subRate='quarter'
  tracker.reset();
  for (let i = 0; i < 12; i++) {
    nowT += 16.67;
    tracker.samplePictureCadence({
      t: nowT, dtMs: 16.67,
      steps: (i % 4) === 0 ? 1 : 0,
      childSteps: (i % 4) === 0 ? 1 : 0,
      childActive: true,
      childBlend: 1,
      source: 'fluid-s',
    });
  }
  const quarter = tracker.get();
  assert.equal(quarter.cadence.cadenceDrop, true);
  assert.equal(quarter.cadence.subRate, 'quarter');
  assert.equal(quarter.cadence.staleFrames, 9);
  assert.equal(fidelityMark(quarter, nowT).cadenceTone, 'bad');

  // 5) GPU async PBO cadence burst catches repeated pixel frames even if stepClock reports 60 Hz steps
  const gl = createMockWebGL2({ rows: true });
  const glTracker = createFidelityTracker({ now: () => nowT });
  assert.ok(glTracker.attachGL(gl, {}));
  // Override readPixels so cadence 12x1 bursts receive alternating live/frozen pixel diffs while each comparison's own rows still work
  const origReadPixels = gl.readPixels;
  const cadenceBytes = new Uint8Array(CADENCE_BURST_LEN * 4);
  for (let i = 0; i < CADENCE_BURST_LEN; i++) {
    const fresh = (i % 2) === 0;
    cadenceBytes[i * 4] = fresh ? 96 : 0;      // wholeDiff: ~0.0235 vs 0
    cadenceBytes[i * 4 + 1] = fresh ? 104 : 0; // centerDiff
    cadenceBytes[i * 4 + 2] = 0;               // outerDiff
    cadenceBytes[i * 4 + 3] = 255;             // validFrac = 1
  }
  let boundPboRef = null;
  const origBindBuf = gl.bindBuffer;
  gl.bindBuffer = (target, buf) => {
    if (target === gl.PIXEL_PACK_BUFFER) boundPboRef = buf;
    return origBindBuf(target, buf);
  };
  gl.readPixels = (x, y, w, h, fmt, type, dst) => {
    if (h === 1 && w === CADENCE_BURST_LEN) {
      boundPboRef.data.set(cadenceBytes, dst);
      gl.stats.readPixelsCalls.push({ x, y, w, h, pboBound: !!boundPboRef, dstType: typeof dst });
      return;
    }
    return origReadPixels(x, y, w, h, fmt, type, dst);
  };
  // Prime downsample baseline first, then send 12-frame burst with optimistic 60 Hz steps
  nowT += 16.67;
  glTracker.sampleFrame({}, 800, 600, { t: nowT, dtMs: 16.67, deferReadback: true, skipCompare: true });
  for (let slot = 0; slot < CADENCE_BURST_LEN; slot++) {
    nowT += 16.67;
    glTracker.sampleFrame({}, 800, 600, {
      t: nowT, dtMs: 16.67, deferReadback: true, maxBatchFrames: 16,
      cadenceSlot: slot, cadenceFlush: slot === CADENCE_BURST_LEN - 1,
      childActive: true, childBlend: 1, steps: 1, childSteps: 1, source: 'fluid-s',
    });
  }
  glTracker.pollReadback(nowT + 5, { flush: true });
  const burstReport = glTracker.get({ episode: true });
  assert.equal(burstReport.cadence.pixelBursts, 1);
  assert.equal(burstReport.cadence.pixelFrames, CADENCE_BURST_LEN);
  assert.equal(burstReport.cadence.pixelStaleFrames, 6);
  assert.equal(burstReport.cadence.cadenceDrop, true, 'GPU pixel burst must flag repeated frames even if steps reported 1');
  assert.ok(burstReport.cadence.effectiveFps <= 32, `expected pixel-verified <= 32 fps, got ${burstReport.cadence.effectiveFps}`);
  assert.ok(burstReport.anomalies.some(a => a.kind === 'sampled-scene-repeat'));
  // decodeCadenceBurstBytes sanity + detach cleanup
  const decoded = decodeCadenceBurstBytes(cadenceBytes, Array.from({ length: CADENCE_BURST_LEN }, () => ({ dtMs: 16.67 })));
  assert.equal(decoded.length, CADENCE_BURST_LEN);
  assert.ok(decoded[0].wholeDiff > 0.02 && decoded[1].wholeDiff === 0);
  glTracker.dispose();
  assert.equal(gl.stats.fbosCreated, gl.stats.fbosDeleted);
  assert.equal(gl.stats.texturesCreated, gl.stats.texturesDeleted);
  assert.equal(gl.stats.programsCreated, gl.stats.programsDeleted);
  assert.equal(gl.stats.buffersCreated, gl.stats.buffersDeleted);
});

// (Found in the pass over the full app of 24 to 26 Dec 2026, Hub #570: the Scrolls of 3333, twenty times in, had a pop of a rim as Play stopped. Such a view lies far inside of its disc.)
test('a view past 16 times has no rim that brightens, no corners beside a disc, and is no broken picture where a third of it is black', () => {
  let now = 1000;
  const look = (px) => { const b = new Uint8Array(32 * 32 * 4); for (let i = 0; i < 1024; i++) b.set([...px(i % 32, i >> 5), 255], 4 * i); return b; };
  // figures on a black ground: more of them come in at the sides, and the lowest third of the window is empty
  const far = (x, y) => Math.hypot(x - 15.5, y - 15.5), inkAt = (more) => (x, y) => (y > 20 ? [0, 0, 0] : (x + y) % 6 < 2 || (more && far(x, y) > 11.5) ? [150, 110, 60] : [0, 0, 0]);
  const told = (isDeep, at = inkAt) => {
    const meter = createFidelityTracker({ nowFn: () => now });
    for (let i = 0; i < 40; i++, now += 1000 / 60) meter.sampleCanvasPixels(look(at(i > 20)), 32, 32, { source: 'scrolls', t: now, picture: i + 1, moving: true, stepPx: 20, isHyperbolicDisc: true, isCircularOrRosette: true, isDeep });
    now += 1000;
    return [meter.get().events.map((e) => e.channel), meter.get().anomalies.map((a) => a.kind)].map((l) => [...new Set(l)].filter((k) => /rim|blank|stray/.test(k)));
  };
  assert.deepEqual(told(true), [[], []]);
  assert.deepEqual(told(false)[0], ['rim-intensity-pop'], 'at home the same is a rim that brightens');
  // (and ink along the window's edges, with a ground between that has nothing on it, is no ink that has run out of a disc)
  const frame = () => (x, y) => (Math.min(x, y, 31 - x, 31 - y) < 1 ? [150, 110, 60] : [0, 0, 0]);
  assert.deepEqual([told(true, frame)[1], told(false, frame)[1]], [[], ['border-stray-ink']]);
  // (nor has a picture lost its foot, where the last figure goes out of the window below. In a chart that has no disc at home that is a picture half gone)
  const foot = (gone) => (x, y) => (gone && y > 15 ? [0, 0, 0] : (x + y) % 6 < 2 ? [150, 110, 60] : [40, 40, 40]), half = (isDeep) => {
    const meter = createFidelityTracker({ nowFn: () => now }); for (let i = 0; i < 40; i++, now += 1000 / 60) meter.sampleCanvasPixels(look(foot(i > 20)), 32, 32, { source: 'scrolls', t: now, picture: i + 1, moving: true, stepPx: 20, isUhPlane: true, isDeep }); now += 1000;
    return meter.get().events.some((e) => /partial-blank/.test(e.kind + e.channel));
  };
  assert.deepEqual([half(true), half(false)], [false, true]);
});

test('where the page takes the camera of the depth the picture is looked at still: a disc that is larger than the pane is as good as none', () => {
  // figures that stand, a third lighter from the picture on in which the disc of 16 times goes for none, or comes back
  const look = (by) => { const b = new Uint8Array(4096); for (let i = 0; i < 1024; i++) { const on = ((i % 32 >> 2) + (i >> 7)) % 3 === 0; b.set([on ? 150 : 22, on ? 95 : 24, on ? 60 : 30].map((v) => v * by), 4 * i); b[4 * i + 3] = 255; } return b; };
  const wide = [4.39, 7.3, 1, 0.5], home = [0.28, 0.47, 1, 0.5], none = [0, 0, 0];
  for (const [from, to, by, pops] of [[wide, none, 1.35, 1], [none, wide, 1.35, 1], [wide, none, 0.7, 1], [none, wide, 0.7, 1], [wide, none, 1, 0], [home, none, 1.35, 0]]) {
    let now = 1000; const meter = createFidelityTracker({ nowFn: () => now });
    for (let i = 0; i < 40; i++, now += 1000 / 60) meter.sampleCanvasPixels(look(i < 20 ? 1 : by), 32, 32, { source: 'weave', t: now, picture: i + 1, moving: true, zooming: true, stepPx: 70, isHyperbolicDisc: true, isDeep: (i < 20 ? from : to) === none, discMask: i < 20 ? from : to });
    now += 1000;
    assert.equal(meter.get().pops, pops, `${from} to ${to}, ${by} times as light`);
  }
});

test('a phone looks at one picture in many, and at both of two that no pair beside them is like; a computer at each', () => {
  const looked = (more, each = {}) => {
    const { pipe, frame, samples } = delayedReadbacks();
    for (let i = 1; i <= 12; i++) frame(10 * i, i, { maxBatchFrames: 12, skipStats: true, ...each, ...(i === 6 && more) });
    pipe.pollReadback(200, { flush: true }); pipe.pollReadback(210);
    assert.equal(pipe.getKickCount(), more?.causeHint ? 3 : 1, 'in as many transfers as without the looks');
    return samples.filter(([what]) => what === 'stats').map(([, t]) => t);
  };
  assert.deepEqual(looked(null), []);
  // (it is exposed for one picture: the one before, the one itself, and the one after it, which is sharp again)
  assert.deepEqual(looked({ shuttering: true, wayPx: 14, speedPx: 14 }), [50, 60, 70]);
  assert.deepEqual(looked({ causeHint: 'tier-change' }), [50, 60]);
  assert.deepEqual(looked({ shuttering: true, wayPx: 14, speedPx: 14 }, { lookEach: true, skipStats: false }), Array.from({ length: 12 }, (_, i) => 10 * (i + 1)));
});

test('the picture before is taken on to where the newer one stands: by half of the first step and of the last, by the whole of one that goes on, and back over a held exposure', () => {
  const gl = createMockWebGL2({ rows: true }), pipe = createFidelityGL({}), taken = []; let told = {};
  gl.getUniformLocation = (p, name) => name; gl.uniform1f = (name, v) => { told[name] = v; }; gl.uniform2f = (name, x, y) => { told[name] = [x, y]; }; const draw = gl.drawArrays; gl.drawArrays = (...a) => { if (told.uShiftUv) taken.push([told.uShiftUv[0], told.uRotRad, Math.log(told.uZoomRatio)]); told = {}; draw?.(...a); };
  assert.ok(pipe.attachGL(gl, {}));
  let t = 0; const frame = (part, exposed, wayPx = 30 * part) => pipe.sampleFrame({}, 512, 512, { deferReadback: true, maxBatchFrames: 32, moving: true, speedPx: 30, wayPx, shiftUv: [0.06 * part, 0], rotRad: 0.2 * part, warpZoom: Math.exp(0.1 * part), shuttering: exposed > 0, exposed }, t += 16);
  // it stands; sets out, exposed over its step; goes on, the second time over two steps; stops, and holds on to that; and is sharp
  frame(0, 0); frame(1, 1); frame(1, 1); frame(1, 2); frame(1, 2); frame(0, 1.7); frame(0, 0); frame(0, 0);
  pipe.pollReadback(t, { flush: true });   // (they are held against each other together, as the batch goes)
  const parts = [0.5, 1, 0.5, 1, 0.15, 0.85, 0];
  assert.equal(taken.length, parts.length);
  parts.forEach((part, i) => [0.06, 0.2, 0.1].forEach((whole, k) => assert.ok(Math.abs(taken[i][k] - part * whole) < 1e-9, `picture ${i + 1}: ${taken[i][k]} of ${whole}, not ${part}`)));
});

test('how a pair of pictures went is said by the one that went further, whatever pace the flow is told with; and the dye is looked at from the strip\'s first row', () => {
  const pairs = [], pipe = createFidelityGL({ useSpatialStats: true, onRedBytes: (_, meta) => pairs.push(meta.pair) }), gl = createMockWebGL2({ rows: true });
  let program = null, view = [], drawn = []; const rows = new Map(), use = gl.useProgram, draw = gl.drawArrays, port = gl.viewport;
  gl.getUniformLocation = (p, name) => ({ p, name }); gl.uniform1f = (at, v) => { if (at?.name === 'uRow') rows.set(at.p, v); };
  gl.useProgram = (p) => { program = p; use?.(p); }; gl.viewport = (...v) => { view = v; port?.(...v); }; gl.drawArrays = (...a) => { drawn.push([view[1], rows.get(program)]); draw?.(...a); };
  assert.ok(pipe.attachGL(gl, {}));
  const frame = (t, more) => pipe.sampleFrame({}, 512, 512, { deferReadback: true, maxBatchFrames: 8, lookEach: true, moving: true, ...more }, t);
  frame(0, { speedPx: 60, wayPx: 60 }); frame(16, { speedPx: 48, wayPx: 0 }); frame(33, { speedPx: 38, wayPx: 0 }); frame(50, { speedPx: 34, wayPx: 34 });
  drawn = [];
  assert.ok(pipe.sampleDye({}, 640, 960, { w: 320, h: 480, pitch: 2, receive() {} }));
  assert.deepEqual(drawn, [[4, 0]], 'after a look at the fourth picture');
  pipe.pollReadback(60, { flush: true }); pipe.pollReadback(70);
  assert.deepEqual(pairs.map((p) => [p.speedPx, p.uneven]), [[60, true], [38, false], [34, true]]);
  // (and two that are smeared over 24 and 40 px are alike, as two that stand sharp and go so far are)
  pairs.length = 0; frame(100, { wayPx: 12, shuttering: true, exposed: 2, shiftUv: [12 / 512, 0] }); frame(116, { wayPx: 20, shuttering: true, exposed: 2, shiftUv: [20 / 512, 0] }); pipe.pollReadback(120, { flush: true }); pipe.pollReadback(130);
  assert.deepEqual(pairs.map((p) => p.uneven), [true, false]);
  // (and pictures that come together are one read)
  const meter = createFidelityTracker(), card = createMockWebGL2({ rows: true }); assert.ok(meter.attachGL(card, {}));
  for (let i = 0; i <= 16; i++) { meter.sampleFrame({}, 512, 512, { t: 16 * i, deferReadback: true, maxBatchFrames: 8, moving: true }); meter.pollReadback(16 * i); }
  assert.equal(meter.get().readbacks, 2);
});
