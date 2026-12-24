import test from 'node:test';
import assert from 'node:assert/strict';

import { createShaderCompileManager, shaderCompile } from '../src/shader-compile.js';
import { createShaderProgressUI, firstBusy } from '../src/shader-progress-ui.js';
import { createDomainGLPass } from '../src/domain-gl.js';
import { createFluidCuspGL } from '../src/fluid-cusp-gl.js';

function makeFakeScheduler() {
  let nowVal = 0;
  let nextId = 1;
  const timers = new Map();
  return {
    now: () => nowVal,
    advanceTime(ms) { nowVal += ms; },
    schedule(fn, ms = 0) {
      const id = nextId++;
      timers.set(id, { id, fn, at: nowVal + Math.max(0, ms) });
      return id;
    },
    clearSchedule(id) {
      timers.delete(id);
    },
    pendingCount: () => timers.size,
    stepNext() {
      let best = null;
      for (const t of timers.values()) {
        if (!best || t.at < best.at || (t.at === best.at && t.id < best.id)) best = t;
      }
      if (!best) return false;
      timers.delete(best.id);
      if (best.at > nowVal) nowVal = best.at;
      best.fn();
      return true;
    },
    flushAll(limit = 500) {
      let n = 0;
      while (n < limit && this.stepNext()) n++;
      return n;
    },
  };
}

function makeMockGl({ parallel = true, failFragment = null, onCompileMs = 0, clock = null } = {}) {
  const COMPLETION_STATUS_KHR = 0x91B1;
  let nextProgId = 1, allComplete = false;
  let nextShaderId = 1;
  let lost = false;
  const programs = new Map();
  const deletedPrograms = [];
  const deletedShaders = [];
  const linkStatusBeforeComplete = [];

  const gl = {
    VERTEX_SHADER: 0x8B31,
    FRAGMENT_SHADER: 0x8B30,
    COMPILE_STATUS: 0x8B81,
    LINK_STATUS: 0x8B82,
    ACTIVE_UNIFORMS: 0x8B86,
    INVALID_INDEX: 0xFFFFFFFF,
    UNIFORM_BUFFER: 0x8A11,
    DYNAMIC_DRAW: 0x88E8,
    TEXTURE_2D: 0x0DE1,
    RGBA: 0x1908,
    RGBA8: 0x8058,
    RGBA16F: 0x881A,
    RG16F: 0x822F,
    R16F: 0x822D,
    RGBA32F: 0x8814,
    SRGB8_ALPHA8: 0x8C43,
    HALF_FLOAT: 0x140B,
    FLOAT: 0x1406,
    UNSIGNED_BYTE: 0x1401,
    LINEAR: 0x2601,
    NEAREST: 0x2600,
    REPEAT: 0x2901,
    CLAMP_TO_EDGE: 0x812F,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    FRAMEBUFFER: 0x8D40,
    COLOR_ATTACHMENT0: 0x8CE0,
    FRAMEBUFFER_COMPLETE: 0x8CD5,
    MAX_TEXTURE_SIZE: 0x0D33,
    SCISSOR_TEST: 0x0C11,
    BLEND: 0x0BE2,
    DEPTH_TEST: 0x0B71,
    CULL_FACE: 0x0B44,
    COLOR_BUFFER_BIT: 0x4000,
    TRIANGLES: 0x0004,
    TEXTURE0: 0x84C0,
    isContextLost: () => lost,
    setLost(v) { lost = !!v; },
    getExtension(name) {
      if (name === 'KHR_parallel_shader_compile') return parallel ? { COMPLETION_STATUS_KHR } : null;
      return null;
    },
    getParameter(p) {
      if (p === gl.MAX_TEXTURE_SIZE) return 4096;
      return 0;
    },
    createShader(type) {
      return { id: nextShaderId++, type, src: '' };
    },
    shaderSource(sh, src) { sh.src = String(src || ''); },
    compileShader(sh) {
      if (clock && onCompileMs > 0) clock.advanceTime(onCompileMs);
      sh.compiled = !(failFragment && sh.type === gl.FRAGMENT_SHADER && failFragment(sh.src));
    },
    getShaderParameter(sh, p) {
      if (p === gl.COMPILE_STATUS) return !!sh.compiled;
      return 0;
    },
    getShaderInfoLog(sh) { return sh.compiled ? '' : 'mock compile error'; },
    deleteShader(sh) { if (sh) deletedShaders.push(sh.id); },
    createProgram() {
      const p = { id: nextProgId++, vs: null, fs: null, complete: !parallel || allComplete, linked: false };
      programs.set(p.id, p);
      return p;
    },
    attachShader(p, sh) {
      if (sh.type === gl.VERTEX_SHADER) p.vs = sh;
      else p.fs = sh;
    },
    linkProgram(p) {
      p.linked = Boolean(p.vs && p.fs && p.vs.compiled && p.fs.compiled);
      if (!parallel) p.complete = true;
    },
    getProgramParameter(p, param) {
      if (deletedPrograms.includes(p.id)) return null;            // (as a browser answers of a program that was taken away)
      if (param === COMPLETION_STATUS_KHR) return !!p.complete;
      if (param === gl.LINK_STATUS) {
        if (parallel && !p.complete) linkStatusBeforeComplete.push(p.id);
        return !!p.linked;
      }
      if (param === gl.ACTIVE_UNIFORMS) return 1;
      return 0;
    },
    getProgramInfoLog(p) { return p.linked ? '' : 'mock link error'; },
    getActiveUniform() { return { name: 'uDummy' }; },
    getUniformLocation() { return {}; },
    getUniformBlockIndex() { return 0; },
    uniformBlockBinding() {},
    deleteProgram(p) { if (p) deletedPrograms.push(p.id); },
    createBuffer: () => ({}),
    bindBuffer() {},
    bufferData() {},
    createTexture: () => ({}),
    bindTexture() {},
    texParameteri() {},
    texImage2D() {},
    createFramebuffer: () => ({}),
    bindFramebuffer() {},
    framebufferTexture2D() {},
    checkFramebufferStatus: () => gl.FRAMEBUFFER_COMPLETE,
    deleteFramebuffer() {},
    deleteTexture() {},
    deleteBuffer() {},
    disable() {},
    enable() {},
    viewport() {},
    clearColor() {},
    clear() {},
    bindVertexArray() {},
    useProgram() {},
    uniform1i() {},
    uniform1f() {},
    uniform2f() {},
    uniform4fv() {},
    uniformMatrix3fv() {},
    activeTexture() {},
    drawArrays() {},
    _programs: programs,
    _deletedPrograms: deletedPrograms,
    _deletedShaders: deletedShaders,
    _linkStatusBeforeComplete: linkStatusBeforeComplete,
    markComplete(idx) {
      const list = [...programs.values()];
      if (list[idx]) list[idx].complete = true;
    },
    /** Every program is ready, and so is one begun from now on: on a slow machine a batch is begun in more than one turn, and a test on real timers would wait for the later ones for ever. */
    markAllComplete() {
      allComplete = true;
      for (const p of programs.values()) p.complete = true;
    },
  };
  return gl;
}

function makeFakeProgressDom() {
  const attrs = new Map();
  const barEl = {
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k) ?? null; },
  };
  const labelEl = { textContent: '' };
  const metaEl = { textContent: '' };
  const fillEl = { style: { transform: '' } };
  const rootEl = {
    hidden: true,
    dataset: {},
    querySelector(sel) {
      if (sel === '.shader-progress-label') return labelEl;
      if (sel === '.shader-progress-meta') return metaEl;
      if (sel === '.shader-progress-track') return barEl;
      if (sel === '.shader-progress-fill') return fillEl;
      return null;
    },
  };
  return { rootEl, labelEl, metaEl, barEl, fillEl };
}

test('compileBatchAsync with KHR_parallel_shader_compile never queries LINK_STATUS before completion and tracks monotonic progress', async () => {
  const sched = makeFakeScheduler();
  const mgr = createShaderCompileManager(sched);
  const gl = makeMockGl({ parallel: true });
  const snapshots = [];
  mgr.subscribe((s) => snapshots.push({ active: s.active, done: s.done, total: s.total, percent: s.percent, label: s.label }));

  let doneResults = null;
  const specs = [
    ['vs0', 'fs0'],
    ['vs1', 'fs1'],
    ['vs2', 'fs2'],
    ['vs3', 'fs3'],
  ];
  const job = mgr.compileBatchAsync(gl, specs, {
    label: 'Compiling fluid shaders',
    priority: 3,
    onDone(res) { doneResults = res; },
  });

  // Immediately after scheduling: all 4 staged, none finalized yet, onDone has NOT fired synchronously.
  assert.equal(doneResults, null);
  assert.equal(gl._programs.size, 4);
  assert.equal(mgr.getState().active, true);
  assert.equal(mgr.getState().done, 0);
  assert.equal(mgr.getState().total, 4);

  // Tick while nothing is complete yet -> LINK_STATUS must NOT be queried!
  sched.stepNext();
  assert.equal(gl._linkStatusBeforeComplete.length, 0);
  assert.equal(mgr.getState().done, 0);

  // Complete shaders out of order: #2, then #0 and #3, then #1.
  gl.markComplete(2);
  sched.stepNext();
  assert.equal(mgr.getState().done, 1);
  assert.equal(mgr.getState().percent, 25);
  assert.equal(gl._linkStatusBeforeComplete.length, 0);

  gl.markComplete(0);
  gl.markComplete(3);
  sched.stepNext();
  assert.equal(mgr.getState().done, 3);
  assert.equal(mgr.getState().percent, 75);
  assert.equal(doneResults, null);

  gl.markComplete(1);
  sched.stepNext();
  assert.equal(mgr.getState().active, false);
  assert.equal(mgr.getState().done, 4);
  assert.equal(mgr.getState().percent, 100);
  assert.equal(Array.isArray(doneResults), true);
  assert.equal(doneResults.length, 4);
  assert.ok(doneResults.every((p) => p && p.prog));
  assert.equal(gl._linkStatusBeforeComplete.length, 0);

  const out = await job.promise;
  assert.equal(out.cancelled, false);
  assert.equal(out.results.length, 4);

  // Verify monotonic progress across every snapshot
  for (let i = 1; i < snapshots.length; i++) {
    assert.ok(snapshots[i].done >= snapshots[i - 1].done, 'done must be monotonic within a session');
  }
});

test('compileBatchAsync without KHR_parallel_shader_compile yields across macrotasks between slow shaders', async () => {
  const sched = makeFakeScheduler();
  const mgr = createShaderCompileManager(sched);
  // Each shader takes 20 ms (> finalizeSliceMs = 6 ms), so each macrotask compiles only 1 shader!
  const gl = makeMockGl({ parallel: false, onCompileMs: 20, clock: sched });

  let completed = false;
  const job = mgr.compileBatchAsync(gl, [['v0', 'f0'], ['v1', 'f1'], ['v2', 'f2']], {
    label: 'Compiling fallback shaders',
    finalizeSliceMs: 6,
    onDone() { completed = true; },
  });

  // Must yield before compiling the first shader so the UI can paint the progress bar first.
  assert.equal(mgr.getState().done, 0);
  assert.equal(completed, false);

  sched.stepNext();
  assert.equal(mgr.getState().done, 1);
  assert.equal(completed, false);

  sched.stepNext();
  assert.equal(mgr.getState().done, 2);
  assert.equal(completed, false);

  sched.stepNext();
  assert.equal(mgr.getState().done, 3);
  assert.equal(mgr.getState().active, false);
  assert.equal(completed, true);

  const res = await job.promise;
  assert.equal(res.results.length, 3);
});

test('overlapping jobs aggregate totals monotonically, prioritize labels, and support cancellation and allowItemError', async () => {
  const sched = makeFakeScheduler();
  const mgr = createShaderCompileManager(sched);
  const gl = makeMockGl({ parallel: true, failFragment: (src) => src === 'BAD_FS' });

  const jobLow = mgr.compileBatchAsync(gl, [['v', 'f1'], ['v', 'f2']], { label: 'Compiling 3D surface shaders', priority: 0 });
  const jobHigh = mgr.compileBatchAsync(gl, [['v', 'f3'], ['v', 'BAD_FS']], {
    label: 'Compiling fluid shaders',
    priority: 3,
    allowItemError: true,
  });

  assert.equal(mgr.getState().total, 4);
  assert.equal(mgr.getState().label, 'Compiling fluid shaders');

  // Cancel the low-priority job: total shrinks by its remaining items without moving done backward.
  jobLow.cancel();
  assert.equal(jobLow.isCancelled(), true);
  assert.equal(mgr.getState().total, 2);
  assert.ok(gl._deletedPrograms.length >= 2, 'cancelled staged programs are deleted');

  // Finish the high-priority job where 1 item fails and 1 succeeds.
  gl.markAllComplete();
  sched.flushAll();

  const out = await jobHigh.promise;
  assert.equal(out.cancelled, false);
  assert.ok(out.results[0] && out.results[0].prog);
  assert.equal(out.results[1], null);
  assert.ok(out.errors[1] instanceof Error);

  const idle = await mgr.whenIdle();
  assert.equal(idle.active, false);
  assert.equal(idle.done, 2);
  assert.equal(idle.failed, 1);
});

/** Three programs made aside, on a driver of the given kind: what each step did, and what the driver was asked. */
function makeAside(glOpts) {
  const sched = makeFakeScheduler(), mgr = createShaderCompileManager(sched), gl = makeMockGl(glOpts), asked = [], told = [];
  const ask = gl.getProgramParameter;
  gl.getProgramParameter = (p, param) => { asked.push(param === 0x91B1 ? 'linked?' : param === gl.LINK_STATUS ? 'status' : 'uniforms'); return ask(p, param); };
  const aside = mgr.compileAside(gl, [['v', 'f0'], ['v', 'f1'], ['v', 'f2']], { onReady: (made, errors) => told.push([made, errors]) });
  return { sched, mgr, gl, asked, told, aside };
}

test('programs made aside: one is begun in a turn, nothing is asked but whether they are linked, and one is finished in a turn once all of them are', () => {
  const { mgr, gl, asked, told, aside } = makeAside({ parallel: true });
  for (let n = 1; n <= 3; n++) {
    assert.equal(aside.begin(), true);
    assert.equal(gl._programs.size, n, 'one is begun in a turn');
  }
  assert.equal(aside.begin(), false);
  assert.deepEqual(asked, [], 'and nothing is asked while they are');
  gl.markComplete(0); gl.markComplete(1);
  for (let i = 0; i < 3; i++) assert.equal(aside.linking(), true);
  assert.deepEqual([...new Set(asked)], ['linked?'], 'a question that would wait is not asked while one of them is being linked');
  assert.equal(told.length, 0);
  gl.markComplete(2);
  for (let n = 1; n <= 3; n++) {
    assert.equal(told.length, 0);
    assert.equal(aside.linking(), false);
    assert.equal(aside.finish(), true);
    assert.equal(asked.filter((x) => x === 'status').length, n, 'one is finished in a turn');
  }
  assert.equal(told.length, 1);
  assert.deepEqual(told[0][0].map((c) => c.prog.id), [1, 2, 3]);
  assert.deepEqual(told[0][1], [null, null, null]);
  assert.equal(aside.finish(), false);
  assert.equal(aside.want(), true);
  assert.equal(gl._linkStatusBeforeComplete.length, 0);
  assert.equal(mgr.getState().total, 0, 'the bar was told of none of it: nobody waited');
});

test('programs made aside that are wanted before they are there: the rest is made at once, told of in the bar, and none is begun twice', () => {
  for (const parallel of [true, false]) {
    const { sched, mgr, gl, asked, told, aside } = makeAside({ parallel });
    aside.begin(); aside.begin();
    assert.equal(aside.want(), false);
    assert.equal(mgr.getState().active, true);
    if (parallel) assert.equal(gl._programs.size, 3, 'the third is begun there and then');
    assert.equal(asked.filter((x) => x !== 'linked?').length, 0, 'and nothing waits for it');
    assert.deepEqual([aside.begin(), aside.linking(), aside.finish()], [false, false, false], 'spare turns have nothing left to do');
    gl.markAllComplete();
    sched.flushAll();
    assert.equal(told.length, 1);
    assert.deepEqual(told[0][0].map((c) => c.prog.id), [1, 2, 3]);
    assert.equal(gl._programs.size, 3);
    assert.equal(aside.want(), true);
    assert.equal(mgr.getState().active, false);
  }
  // (a browser that cannot say whether a program is linked: none is finished before somebody wants it, however many turns there are)
  const blind = makeAside({ parallel: false });
  let turns = 0; while (blind.aside.begin() || blind.aside.linking() || blind.aside.finish()) turns++;
  assert.equal(turns, 3);
  assert.deepEqual(blind.asked, []);
  assert.equal(blind.told.length, 0);
});

test('programs made aside: one that will not link leaves the others, in their places, and a lost context ends it', () => {
  for (const wanted of [false, true]) {
    const { sched, gl, told, aside } = makeAside({ parallel: true, failFragment: (src) => src === 'f1' });
    while (aside.begin());
    gl.markAllComplete();
    let turns = 0;
    if (wanted) { aside.want(); sched.flushAll(); } else while (turns < 9 && (aside.linking() || aside.finish())) turns++;
    assert.ok(turns < 9, 'and the spare turns come to an end');
    assert.equal(told.length, 1);
    const [made, errors] = told[0];
    assert.deepEqual(made.map((c) => c && c.prog.id), [1, null, 3]);
    assert.ok(errors[1] instanceof Error && !errors[0] && !errors[2]);
    assert.equal(aside.want(), true);
  }
  const { gl, told, aside } = makeAside({ parallel: true });
  aside.begin(); gl.setLost(true);
  assert.deepEqual([aside.begin(), aside.linking(), aside.finish()], [false, false, false]);
  assert.equal(gl._programs.size, 1);
  assert.equal(told.length, 0);
});

test('runSlicedAsync slices warmup steps across macrotasks and supports cancel', async () => {
  const sched = makeFakeScheduler();
  const mgr = createShaderCompileManager(sched);
  const ran = [];
  const job = mgr.runSlicedAsync([
    () => { ran.push(0); sched.advanceTime(10); },
    () => { ran.push(1); sched.advanceTime(10); },
    () => { ran.push(2); sched.advanceTime(10); },
  ], { sliceMs: 5 });

  assert.deepEqual(ran, []);
  sched.stepNext();
  assert.deepEqual(ran, [0]);
  sched.stepNext();
  assert.deepEqual(ran, [0, 1]);
  sched.stepNext();
  assert.deepEqual(ran, [0, 1, 2]);
  const res = await job.promise;
  assert.equal(res.cancelled, false);
});

test('createShaderProgressUI avoids flicker for fast loads and shows/updates/hides smoothly for slow compiles', () => {
  const sched = makeFakeScheduler();
  const mgr = createShaderCompileManager(sched);
  const dom = makeFakeProgressDom();
  const ui = createShaderProgressUI(dom.rootEl, mgr, {
    showDelayMs: 60,
    completeHoldMs: 200,
    fadeOutMs: 150,
    tickMs: 250,
    schedule: sched.schedule,
    clearSchedule: sched.clearSchedule,
  });

  // Fast job (< 60 ms) never flashes visible
  const fast = mgr.beginTask('Compiling quick shaders', 2);
  sched.advanceTime(20);
  fast.finish();
  sched.flushAll();
  assert.equal(dom.rootEl.hidden, true);
  assert.equal(ui.isVisible(), false);

  // Slow job reveals after 60 ms, shows progress & elapsed seconds, then completes at 100% and fades out
  const slow = mgr.beginTask('Compiling fluid shaders', 4);
  assert.equal(dom.rootEl.hidden, true);
  sched.stepNext(); // showDelayMs (60 ms)
  assert.equal(dom.rootEl.hidden, false);
  assert.equal(dom.rootEl.dataset.active, '1');
  assert.equal(dom.labelEl.textContent, 'Compiling fluid shaders…');
  assert.equal(dom.barEl.getAttribute('aria-valuenow'), '0');

  slow.advance(2);
  assert.equal(dom.barEl.getAttribute('aria-valuenow'), '50');
  assert.match(dom.metaEl.textContent, /2 \/ 4 · 50%/);

  // Advance past 2 seconds to verify live elapsed timer
  sched.advanceTime(2100);
  sched.stepNext();
  assert.match(dom.metaEl.textContent, /2s/);

  // Complete session
  slow.finish();
  assert.equal(dom.rootEl.hidden, false);
  assert.equal(dom.labelEl.textContent, 'Shaders ready');
  assert.equal(dom.barEl.getAttribute('aria-valuenow'), '100');
  assert.equal(dom.fillEl.style.transform, 'scaleX(1.0000)');

  // Hold, fade, then hide
  sched.flushAll();
  assert.equal(dom.rootEl.hidden, true);
  assert.equal(ui.isVisible(), false);
  ui.dispose();
});

test('one bar for several sources of progress: the first that is busy is shown, in its own words', () => {
  const sched = makeFakeScheduler();
  const mgr = createShaderCompileManager(sched);
  // (a source that is no compiler: the solve of a time reversal, fluid-loop.js, turnSolveProgress)
  const subs = new Set();
  let solve = { active: false, label: 'Solving the time reversal', doneLabel: 'Time reversal solved', counts: false, aria: 'Progress of the time reversal solve', total: 1150, done: 0, elapsedMs: 0 };
  const solver = { getState: () => solve, subscribe(fn, { immediate = false } = {}) { subs.add(fn); if (immediate) fn(solve); return () => subs.delete(fn); } };
  const say = (patch) => { solve = { ...solve, ...patch }; for (const fn of subs) fn(solve); };
  const both = firstBusy(mgr);
  const dom = makeFakeProgressDom();
  const ui = createShaderProgressUI(dom.rootEl, both, { showDelayMs: 0, completeHoldMs: 200, fadeOutMs: 150, tickMs: 250, schedule: sched.schedule, clearSchedule: sched.clearSchedule });
  both.add(solver);                                                   // (the page adds it once the fluid's loop is made)
  assert.equal(dom.rootEl.hidden, true);

  // the solve alone: its own words, a part of a hundred and no count of steps, its own name for a screen reader
  say({ active: true, done: 230 });
  assert.equal(dom.rootEl.hidden, false);
  assert.equal(dom.labelEl.textContent, 'Solving the time reversal…');
  assert.equal(dom.metaEl.textContent, '20%');
  assert.equal(dom.barEl.getAttribute('aria-valuenow'), '20');
  assert.equal(dom.barEl.getAttribute('aria-label'), 'Progress of the time reversal solve');
  say({ done: 1150 });
  assert.equal(dom.barEl.getAttribute('aria-valuenow'), '99', 'not a hundred until it is over');

  // the shaders' making begins meanwhile: it is the first of the two, and the bar is its own until it ends
  const job = mgr.beginTask('Compiling fluid shaders', 4);
  job.advance(1);
  assert.equal(dom.labelEl.textContent, 'Compiling fluid shaders…');
  assert.match(dom.metaEl.textContent, /1 \/ 4 · 25%/);
  assert.equal(dom.barEl.getAttribute('aria-label'), 'Shader compilation progress');
  job.finish();
  assert.equal(dom.labelEl.textContent, 'Solving the time reversal…', 'and then the solve\'s again, which is still going');
  assert.equal(dom.rootEl.dataset.active, '1');

  // the solve ends: its own last word, then the bar goes
  say({ active: false, done: 1150 });
  assert.equal(dom.labelEl.textContent, 'Time reversal solved');
  assert.equal(dom.metaEl.textContent, '100%');
  assert.equal(dom.rootEl.dataset.active, '0');
  sched.flushAll();
  assert.equal(dom.rootEl.hidden, true);

  // a solve that was given up (a new piece came while it ran) is not said to be solved: the bar goes at once
  say({ active: true, done: 300, dropped: false });
  assert.equal(dom.rootEl.hidden, false);
  assert.equal(dom.labelEl.textContent, 'Solving the time reversal…');
  say({ active: false, done: 300, dropped: true });
  assert.equal(dom.rootEl.hidden, true, 'no word of a solve that did not end');
  assert.equal(dom.labelEl.textContent, 'Solving the time reversal…', 'and "solved" was never written');
  say({ active: true, done: 10, dropped: false });
  assert.equal(dom.rootEl.hidden, false, 'the next solve is shown as any other');
  say({ active: false, done: 1150, dropped: false });
  assert.equal(dom.labelEl.textContent, 'Time reversal solved');
  sched.flushAll();
  assert.equal(dom.rootEl.hidden, true);

  // with nothing busy the state is the last busy source's, at rest; and a source that is none is not taken
  assert.equal(both.getState().active, false);
  assert.equal(both.getState().doneLabel, 'Time reversal solved');
  both.add(null); both.add({});
  assert.equal(firstBusy().getState().active, false);
  ui.dispose();
  both.dispose();
});

test('createDomainGLPass and createFluidCuspGL support asyncCompile: true without blocking construction', async () => {
  const gl = makeMockGl({ parallel: true });
  const emptyVao = {};
  let domainReady = false;
  const domPass = createDomainGLPass(gl, emptyVao, null, {
    asyncCompile: true,
    onReady: () => { domainReady = true; },
  });
  assert.equal(domPass.isReady(), false);
  assert.equal(domainReady, false);

  let cuspReady = false;
  const fmt = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR };
  const cusp = createFluidCuspGL(gl, {
    velFmt: fmt,
    dyeFmt: fmt,
    scalarFmt: fmt,
    lutFmt: fmt,
    emptyVao,
    asyncCompile: true,
    onReady: () => { cuspReady = true; },
  });
  assert.equal(cusp.isReady(), false);
  assert.equal(cusp.count(), 0);
  assert.equal(cuspReady, false);

  // None of the staged shaders have been synchronously queried for LINK_STATUS!
  assert.equal(gl._linkStatusBeforeComplete.length, 0);

  gl.markAllComplete();
  await shaderCompile.whenIdle();

  assert.equal(domPass.isReady(), true);
  assert.equal(domainReady, true);
  assert.equal(cusp.isReady(), true);
  assert.equal(cuspReady, true);
  assert.equal(gl._linkStatusBeforeComplete.length, 0);

  domPass.destroy();
  cusp.dispose();
});
