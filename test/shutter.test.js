// The guard on late frames of the 3D figure's shutter (src/blur3.js): frames first, moments second,
// plus exact group-motion shutter transport (src/fluid-domain.js & src/fluid-loop.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBlur3, createGuard, tooSwift, MAX_TAPS, MOST } from '../src/blur3.js';
import { makeModel, parseSignature, shift, pan, settle } from '../src/model.js';
import { buildFluidDomain, picToDomMatrix, picToDomBefore, picToDomBeforeExact, foldPoint } from '../src/fluid-domain.js';
import { createFluidLoop } from '../src/fluid-loop.js';
import { createFluidGL } from '../src/fluid-gl.js';
import { euclidChartGeom, defaultRiemannView } from '../src/euclid-chart.js';
import { mul, tx, rot, apply, dist, fromDisc } from '../src/hyp.js';
import { stepSphere, panPeirce } from '../src/sphere.js';
import { resetFlags } from '../src/flags.js';
import { so21StepToPSU, eMul, eI } from '../src/vendor/motion/motion-60hz.js';
import { psuMul } from '../src/vendor/psu.js';
import { fakeCanvas, swapGlobals } from './_dom.js';

test('the moments of an exposure are added up, whatever blend was used to draw one of them', () => {
  // (a stand-in for the card that keeps the blend it is told: at each moment the figure is drawn with a blend of its own,
  // as the fading ends of ∗∞∞∞ are: gl3.js, paint)
  const state = { on: false, by: null }, sums = [];
  const gl = new Proxy({ BLEND: 'blend', ONE: 1, ONE_MINUS_SRC_ALPHA: 'over', FRAMEBUFFER_COMPLETE: 7 }, { get: (t, key) => {
    if (key in t) return t[key];
    if (key === 'enable' || key === 'disable') return (what) => { if (what === 'blend') state.on = key === 'enable'; };
    if (key === 'blendFunc') return (a, b) => { state.by = `${a} ${b}`; };
    if (key === 'drawArrays') return () => sums.push(state.on ? state.by : 'laid down');
    if (key === 'checkFramebufferStatus') return () => 7;
    if (key === 'getParameter') return () => 4;
    return /^[A-Z0-9_]+$/.test(String(key)) ? String(key) : () => ({});
  } });
  const B = createBlur3(gl, () => ({ p: {}, u: {} }));
  B.size(800, 600, 400, 300);
  assert.ok(B.many, 'moments can be added up here');
  for (let k = 0; k < MOST; k++) { B.begin(); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.BLEND); gl.disable(gl.BLEND); B.end(k, MOST); }
  assert.deepEqual(sums, ['laid down', ...new Array(MOST - 1).fill('1 1')]);
});

test('the guard: nothing is taken away while frames come on time, or late only now and then', () => {
  const G = createGuard();
  assert.equal(G.most, MOST); assert.equal(G.fine, true);
  for (let i = 0; i < 600; i++) G.heed({ K: MOST, small: true }, false);
  // (one late frame in fifteen, for a long while: the machine was busy, the card is not too slow)
  for (let i = 0; i < 1500; i++) { G.heed({ K: MOST, small: true }, i % 15 === 0); G.heed({ K: 1, small: false }, i % 15 === 7); }
  assert.equal(G.most, MOST); assert.equal(G.fine, true);
});

test('a moment drawn small has two pictures to be drawn in on a card of the first class, and goes from the one to the other with nothing made anew', () => {
  let made = 0;
  const gl = new Proxy({ FRAMEBUFFER_COMPLETE: 7 }, { get: (t, key) => {
    if (key in t) return t[key];
    if (key === 'createTexture' || key === 'createRenderbuffer') return () => ({ n: ++made });
    if (key === 'checkFramebufferStatus') return () => 7;
    if (key === 'getParameter') return () => 4;
    return /^[A-Z0-9_]+$/.test(String(key)) ? String(key) : () => ({});
  } });
  const compile = () => ({ p: {}, u: {} }), B = createBlur3(gl, compile, { card: 'desktop_high' });
  B.size(3164, 1770, 1582, 885);
  const all = made;
  assert.deepEqual([B.mw, B.mh, B.large, B.widest, B.many, B.perMoment], [1582, 885, true, 1582, true, true]);
  B.pick(false);
  assert.deepEqual([B.mw, B.mh, B.large, B.many, B.perMoment], [800, 448, false, true, true]);
  B.pick(true);
  assert.deepEqual([B.mw, B.large, made], [1582, true, all]);
  // (any other card has the one)
  const C = createBlur3(gl, compile, { card: 'tablet_high' });
  C.size(2752, 1788, 1376, 894);
  assert.deepEqual([C.mw, C.large, C.widest], [800, false, 800]);
  C.pick(true);
  assert.deepEqual([C.mw, C.large], [800, false]);
});

test('a turn too fast for the larger picture is drawn in the smaller: a tap to a pixel of a moment\'s own way, and no more taps than there are', () => {
  const w = 3164, most = (srcW) => { let far = 1; while (!tooSwift(far, MOST, srcW, w)) far++; return far - 1; };
  assert.equal(most(1582), Math.floor(MAX_TAPS / 1.25 * MOST * 2), 'at a pixel to a CSS pixel: 307 px of the canvas in one exposure');
  assert.ok(tooSwift(367, 6, 1582, w) && !tooSwift(126, 6, 1582, w) && !tooSwift(23, 3, 1582, w));
  assert.ok(tooSwift(80, 1, 1582, w), 'with one moment left its way is all of the turn');
});

// (his note of Tue 22 Dec 2026, 12:04: "when I'm rotating, the surface gets pixelated a little bit … Maybe the quality could be
// improved on my laptop": on a card of the first class a moment is drawn larger than every card had it, plan-surface.js)
test('the guard: a moment drawn large is drawn as small as it was before any moment is taken away, and is given back last', () => {
  const G = createGuard(), small = { K: MOST, small: true }, large = { ...small, large: true };
  assert.equal(G.large, true);
  for (let i = 0; i < 4; i++) G.heed(large, true);
  assert.equal(G.large, true, 'four late frames are no card that cannot keep up');
  G.heed(large, true);
  assert.deepEqual([G.large, G.most, G.fine], [false, MOST, true], 'the fifth: the picture goes back to what it was, and no moment is lost');
  for (let i = 0; i < 5; i++) G.heed(small, true);
  assert.deepEqual([G.large, G.most], [false, MOST - 1], 'late as small as that: now a moment goes');
  for (let i = 0; i < 300; i++) G.heed({ ...small, K: MOST - 1 }, false);
  assert.deepEqual([G.large, G.most], [false, MOST], 'on time for a while: the moment is back, and the picture not yet');
  let n = 0;
  while (!G.large && n < 2000) { G.heed(small, false); n++; }
  assert.ok(G.large && n >= 299 && n <= 301, `the large picture is tried again after as long a while (${n} frames)`);
  // (the try fails: the next one is twice as far off)
  for (let i = 0; i < 5; i++) G.heed(large, true);
  assert.equal(G.large, false);
  n = 0;
  while (!G.large && n < 5000) { G.heed(small, false); n++; }
  assert.ok(n >= 599 && n <= 601, `${n} frames`);
  G.heed(large, true); G.reset();
  assert.deepEqual([G.large, G.most], [true, MOST], 'another size of the canvas gives all of it back');
});

test('the guard: frames that are late whatever is drawn take neither the moments nor the large picture for good', () => {
  const G = createGuard(), most = MOST;
  // (a page held to half its rate: every frame comes two after the one before, whatever is drawn)
  let away = false;
  for (let i = 0; i < 400 && !away; i++) { G.heed({ K: G.most, small: true, large: G.large }, true, 2); away = G.away > 0; }
  assert.ok(away, 'it looks away');
  assert.deepEqual([G.large, G.most, G.fine], [true, most, true], 'and gives back what it took');
});

test('the guard: a card that cannot keep up loses a moment at a time, down to one, and never the frame', () => {
  const G = createGuard();
  // (a card on which every moment costs: six of them take three frames of the grid, one takes a frame and a third.
  // Every frame late: one moment fewer after five frames, and so on for as long as they stay late)
  const apart = (K) => 1 + K / 3;
  const seen = [];
  let frames = 0;
  for (let i = 0; i < 200 && G.most > 1; i++) { if (seen[seen.length - 1] !== G.most) seen.push(G.most); G.heed({ K: G.most, small: true }, true, apart(G.most)); frames++; }
  assert.deepEqual(seen, [MOST, MOST - 1, MOST - 2, MOST - 3, MOST - 4].filter((k) => k > 1));
  assert.equal(frames, 5 * (MOST - 1), 'five late frames for each moment given up');
  // (with one moment the frames are late still, but less than half as far apart as with six: the moments were what
  // made them late, and it stays at one)
  for (let i = 0; i < 500; i++) G.heed({ K: 1, small: true }, true, apart(1));
  assert.equal(G.most, 1);
  assert.equal(G.away, 0);
  assert.equal(G.fine, true, 'a fast turn that is late says nothing of a slow one');
});

test('the guard: a steady one late frame in ten is too many (five of sixty)', () => {
  const G = createGuard();
  for (let i = 0; i < 60 && G.most === MOST; i++) G.heed({ K: MOST, small: true }, i % 10 === 0);
  assert.equal(G.most, MOST - 1);
});

test('the guard: it stops where the frames are on time again', () => {
  const G = createGuard();
  // (a card that makes four moments in a frame and no more)
  for (let i = 0; i < 200; i++) G.heed({ K: G.most, small: true }, G.most > 4);
  assert.equal(G.most, 4);
  // (late frames of three moments while six are allowed: at most two from then on)
  const H = createGuard();
  for (let i = 0; i < 5; i++) H.heed({ K: 3, small: true }, true);
  assert.equal(H.most, 2);
});

test('the guard: what was taken away is tried again, and ever more rarely on a card that cannot keep up', () => {
  // (a card that makes four moments in a frame and no more, turned fast for half an hour: 108000 frames)
  const G = createGuard();
  let late = 0, was = G.most;
  const tries = [];
  for (let i = 0; i < 108000; i++) {
    const K = G.most, isLate = K > 4;
    if (isLate) late++;
    G.heed({ K, small: true }, isLate);
    assert.ok(G.most >= 4 && G.most <= MOST);
    if (G.most > was) tries.push(i);                                       // (a fifth moment is tried)
    was = G.most;
  }
  // (the first ten late frames take it from six to four. The first try comes 300 frames on. It fails, as every one
  // after it does, and each failure puts the next try twice as far off, 19200 frames at the most; a try costs five
  // late frames)
  assert.equal(tries[0], 309);
  assert.deepEqual(tries.slice(1).map((t, i) => t - tries[i] - 5), [600, 1200, 2400, 4800, 9600, 19200, 19200, 19200, 19200]);
  assert.equal(late, 10 + 5 * tries.length);
  assert.ok(late / 108000 < 0.001, 'one frame in a thousand at the most');
});

test('the guard: a card that was only busy for a while gets all of it back, a step every 300 frames', () => {
  const G = createGuard();
  for (let i = 0; i < 5; i++) G.heed({ K: MOST, small: true }, true);
  assert.equal(G.most, MOST - 1);
  // (slow turns in between say nothing of what a fast one costs)
  for (let i = 0; i < 5000; i++) G.heed({ K: 2, small: true }, false);
  assert.equal(G.most, MOST - 1);
  for (let i = 0; i < 299; i++) G.heed({ K: MOST - 1, small: true }, false);
  assert.equal(G.most, MOST - 1);
  G.heed({ K: MOST - 1, small: true }, false);
  assert.equal(G.most, MOST, 'after 300 frames on time with all the moments allowed');
  for (let i = 0; i < 5000; i++) G.heed({ K: MOST, small: true }, i % 40 === 0);
  assert.equal(G.most, MOST);
  // (a longer busy spell, fifteen frames in a row: three moments gone. No try has failed, so each comes back after
  // 300 frames on time, not after 300, 600 and 1200)
  const H = createGuard();
  for (let i = 0; i < 15; i++) H.heed({ K: H.most, small: true }, true, 2 + H.most / 6);
  assert.equal(H.most, MOST - 3);
  let n = 0;
  while (H.most < MOST && n < 5000) { H.heed({ K: H.most, small: true }, false); n++; }
  assert.equal(n, 900);
});

test('the guard: frames that come late whatever is drawn are not blamed on the moments', () => {
  // (a page held to half its rate: every frame comes a frame late, with six moments or with one)
  const G = createGuard();
  let frames = 0;
  while (G.most > 1) { G.heed({ K: G.most, small: true }, true, 2); frames++; }
  assert.equal(frames, 5 * (MOST - 1));
  for (let i = 0; i < 4; i++) G.heed({ K: 1, small: true }, true, 2);
  assert.equal(G.most, 1);
  G.heed({ K: 1, small: true }, true, 2);
  assert.equal(G.most, MOST, 'one moment came no nearer to its time than six had: all of them are back');
  assert.equal(G.away, 300, 'and the guard looks away');
  // (late frames change nothing while it looks away)
  for (let i = 0; i < 299; i++) G.heed({ K: MOST, small: true }, true, 2);
  assert.equal(G.most, MOST); assert.equal(G.away, 1);
  G.heed({ K: MOST, small: true }, true, 2);
  assert.equal(G.away, 0);
  // (it looks again, finds the same in thirty frames, and looks away for twice as long)
  for (let i = 0; i < 5 * MOST; i++) G.heed({ K: G.most, small: true }, true, 2);
  assert.equal(G.most, MOST); assert.equal(G.away, 600);
  // (the page is tapped and the frames come on time: after sixty of them the guard looks again, and a card that is
  // too slow for six moments is found as before)
  for (let i = 0; i < 59; i++) G.heed({ K: MOST, small: true }, false, 1);
  assert.equal(G.away, 600 - 59);
  G.heed({ K: MOST, small: true }, false, 1);
  assert.equal(G.away, 0);
  for (let i = 0; i < 200; i++) G.heed({ K: G.most, small: true }, G.most > 4, G.most > 4 ? 2 : 1);
  assert.equal(G.most, 4);
});

test('the guard: so with a slow turn: fine frames late whatever is drawn are given back fine', () => {
  const G = createGuard();
  for (let i = 0; i < 5; i++) G.heed({ K: 1, small: false }, true, 2);
  assert.equal(G.fine, false); assert.equal(G.most, MOST);
  // (drawn small now, and late all the same)
  for (let i = 0; i < 5; i++) G.heed({ K: 1, small: true }, true, 2);
  assert.equal(G.most, 1, 'one small moment late: no more than one from then on');
  for (let i = 0; i < 5; i++) G.heed({ K: 1, small: true }, true, 2);
  assert.equal(G.fine, true); assert.equal(G.most, MOST); assert.equal(G.away, 300);
  // (but a card on which the fine drawing is what costs: drawn small the frames come on time, and it stays small)
  const H = createGuard();
  for (let i = 0; i < 5; i++) H.heed({ K: 1, small: false }, true, 2);
  for (let i = 0; i < 200; i++) H.heed({ K: 1, small: true }, false, 1);
  assert.equal(H.fine, false); assert.equal(H.most, MOST); assert.equal(H.away, 0);
});

test('the guard: a slow turn that is late is drawn small from then on, and fine again after a calm while; reset gives all of it back', () => {
  const G = createGuard();
  for (let i = 0; i < 4; i++) G.heed({ K: 1, small: false }, true);
  assert.equal(G.fine, true);
  G.heed({ K: 1, small: false }, true);
  assert.equal(G.fine, false); assert.equal(G.most, MOST);
  // (slow turns are drawn small now; 300 of them on time, and the fine drawing is tried again)
  for (let i = 0; i < 299; i++) G.heed({ K: 1, small: true }, false);
  assert.equal(G.fine, false);
  G.heed({ K: 1, small: true }, false);
  assert.equal(G.fine, true);
  // (late again: the try has failed. Small again, and twice as long until the next try)
  for (let i = 0; i < 5; i++) G.heed({ K: 1, small: false }, true);
  assert.equal(G.fine, false);
  for (let i = 0; i < 599; i++) G.heed({ K: 1, small: true }, false);
  assert.equal(G.fine, false);
  G.heed({ K: 1, small: true }, false);
  assert.equal(G.fine, true);
  for (let i = 0; i < 5; i++) G.heed({ K: 1, small: false }, true);
  assert.equal(G.fine, false);
  G.reset();
  assert.equal(G.fine, true);
  G.reset(3);
  assert.equal(G.most, 3); assert.equal(G.cap, 3);
  for (let i = 0; i < 5; i++) G.heed({ K: 3, small: true }, true);
  assert.equal(G.most, 2);
  G.reset();
  assert.equal(G.most, 3, 'what the page set stays set');
  G.reset(99); assert.equal(G.most, MOST);
  G.reset(0); assert.equal(G.most, 1);
});

function createShutterMockEnv() {
  let nextId = 1;
  const uniformNames = new Map();
  const gl = {
    VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82,
    ACTIVE_UNIFORMS: 0x8b86, TEXTURE_2D: 0x0de1, TEXTURE_CUBE_MAP: 0x8513, TEXTURE_CUBE_MAP_POSITIVE_X: 0x8515,
    TEXTURE0: 0x84c0, TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800, TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803, TEXTURE_WRAP_R: 0x8072, LINEAR: 0x2601, NEAREST: 0x2600,
    CLAMP_TO_EDGE: 0x812f, REPEAT: 0x2901, FRAMEBUFFER: 0x8d40, COLOR_ATTACHMENT0: 0x8ce0,
    FRAMEBUFFER_COMPLETE: 0x8cd5, RGBA16F: 0x881a, RG16F: 0x822f, R16F: 0x822d, RGBA32F: 0x8814,
    RG32F: 0x8230, RGBA8: 0x8058, SRGB8_ALPHA8: 0x8c43, RGBA: 0x1908, RG: 0x8227, RED: 0x1903,
    HALF_FLOAT: 0x140b, FLOAT: 0x1406, UNSIGNED_BYTE: 0x1401, UNIFORM_BUFFER: 0x8a11, DYNAMIC_DRAW: 0x88e8,
    COLOR_BUFFER_BIT: 0x4000, SCISSOR_TEST: 0x0c11, BLEND: 0x0be2, DEPTH_TEST: 0x0b71,
    CULL_FACE: 0x0b44, TRIANGLES: 0x0004, INVALID_INDEX: 0xffffffff,
    POINTS: 0x0000, ZERO: 0, ONE: 1, CONSTANT_COLOR: 0x8001,
    getExtension: () => ({}),
    createProgram: () => ({ id: nextId++, uniforms: [] }),
    deleteProgram: () => {},
    createShader: (type) => ({ id: nextId++, type, src: '' }),
    deleteShader: () => {},
    shaderSource: (s, src) => { s.src = src; },
    compileShader: (s) => {
      s.uniforms = [...s.src.matchAll(/uniform\s+\w+\s+(\w+)(?:\[\d+\])?\s*;/g)].map((m) => m[1]);
    },
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    attachShader: (p, s) => { if (s.uniforms) p.uniforms.push(...s.uniforms); },
    linkProgram: (p) => { p.uniforms = [...new Set(p.uniforms)]; uniformNames.set(p, p.uniforms); },
    getProgramParameter: (p, pname) => (pname === 0x8b82 ? true : pname === 0x8b86 ? (uniformNames.get(p) || []).length : 0),
    getProgramInfoLog: () => '',
    getActiveUniform: (p, i) => ({ name: (uniformNames.get(p) || [])[i] }),
    getUniformLocation: (p, name) => ({ p, name }),
    getUniformBlockIndex: () => 0,
    uniformBlockBinding: () => {},
    useProgram: () => {},
    createVertexArray: () => ({ id: nextId++ }),
    bindVertexArray: () => {},
    createBuffer: () => ({ id: nextId++ }),
    bindBuffer: () => {},
    bufferData: () => {},
    bufferSubData: () => {},
    bindBufferBase: () => {},
    createTexture: () => ({ id: nextId++ }),
    deleteTexture: () => {},
    activeTexture: () => {},
    bindTexture: () => {},
    texParameteri: () => {},
    texImage2D: () => {},
    texSubImage2D: () => {},
    enable: () => {},
    blendFunc: () => {},
    blendColor: () => {},
    createFramebuffer: () => ({ id: nextId++ }),
    deleteFramebuffer: () => {},
    bindFramebuffer: () => {},
    framebufferTexture2D: () => {},
    checkFramebufferStatus: () => 0x8cd5,
    viewport: () => {},
    scissor: () => {},
    disable: () => {},
    clearColor: () => {},
    clear: () => {},
    drawArrays: () => {},
    uniform1i: () => {}, uniform1f: () => {}, uniform2f: () => {}, uniform3f: () => {}, uniform4f: () => {},
    uniform1fv: () => {}, uniform2fv: () => {}, uniform3fv: () => {}, uniform4fv: () => {}, uniformMatrix3fv: () => {},
  };
  const canvas = fakeCanvas({ gl, className: 'fluid-gl', without: ['remove'] });
  const overlayCanvas = fakeCanvas({ parentElement: canvas.parentElement, without: ['width', 'height', 'style', 'remove'] });
  const swap = swapGlobals({
    document: { createElement: () => canvas },
    window: { devicePixelRatio: 2, innerWidth: 1024, innerHeight: 1366, matchMedia: () => ({ matches: true }) },
  });
  return { overlayCanvas, restore: swap.restore };
}

test('picToDomBeforeExact matches picToDomBefore (< 1e-10) on small steps across H, E, and S', () => {
  // 1. Hyperbolic (*238, *288, 237, 3333) including reflection walls and PSU(1,1) vs 3x3 SO+(2,1) steps
  for (const sig of ['*238', '*288', '237', '3333']) {
    const m = makeModel(parseSignature(sig));
    const dom = buildFluidDomain(m);
    let was = picToDomMatrix(m, dom);
    for (let k = 0; k < 20; k++) {
      const s1 = mul(rot(0.03), mul(rot(0.25 * k), mul(tx(0.055), rot(-0.25 * k))));
      const s2 = mul(rot(-0.015), tx(0.04));
      const S = mul(s2, s1);
      const accH = psuMul(so21StepToPSU(s2), so21StepToPSU(s1));
      shift(m, s1);
      shift(m, s2);
      const now = picToDomMatrix(m, dom);

      const bfs = picToDomBefore(now, was, dom);
      assert.ok(bfs && bfs.kind === 'H', `${sig} step ${k}: BFS must succeed on small step`);

      const exactMat = picToDomBeforeExact(now, was, S, dom);
      const exactPsu = picToDomBeforeExact(now, was, accH, dom);
      const fallback = picToDomBeforeExact(now, was, null, dom);
      assert.ok(exactMat && exactPsu && fallback);
      for (let i = 0; i < 9; i++) {
        assert.ok(Math.abs(exactMat.M[i] - bfs.M[i]) < 1e-10, `${sig} step ${k} mat[${i}]: diff=${Math.abs(exactMat.M[i] - bfs.M[i])}`);
        assert.ok(Math.abs(exactPsu.M[i] - bfs.M[i]) < 1e-10, `${sig} step ${k} psu[${i}]: diff=${Math.abs(exactPsu.M[i] - bfs.M[i])}`);
        assert.ok(Math.abs(fallback.M[i] - bfs.M[i]) < 1e-12);
      }
      assert.ok(Math.abs(exactMat.travel - bfs.travel) < 1e-10);
      assert.ok(Math.abs(exactPsu.travel - bfs.travel) < 1e-10);
      was = now;
    }
  }

  // 2. Euclidean (2222 and *442) with translation + rotation frameAccE
  for (const sig of ['2222', '*442']) {
    const mE = makeModel(parseSignature(sig));
    const domE = buildFluidDomain(mE);
    const e0 = picToDomMatrix(mE, domE);
    const dx = 0.14, dy = -0.09, ang = 0.08;
    const c = Math.cos(ang), s = Math.sin(ang);
    pan(mE, [0, 0], [dx, dy]);
    const R = [c, -s, 0, s, c, 0, 0, 0, 1];
    mE.st.view = mul(R, mE.st.view);
    const accE = eMul([c, s, 0, 0], eMul([1, 0, dx, dy], eI()));
    const e1 = picToDomMatrix(mE, domE);

    const bfsE = picToDomBefore(e1, e0, domE);
    const exactE = picToDomBeforeExact(e1, e0, accE, domE);
    assert.ok(bfsE && exactE);
    for (let i = 0; i < 9; i++) {
      assert.ok(Math.abs(exactE.Vi[i] - bfsE.Vi[i]) < 1e-10, `${sig} E Vi[${i}] parity`);
    }
    assert.ok(Math.abs(exactE.travel - bfsE.travel) < 1e-10);
  }

  // 3. Spherical (532, including Peirce pan)
  const mS = makeModel(parseSignature('532'));
  const domS = buildFluidDomain(mS);
  const s0 = picToDomMatrix(mS, domS);
  stepSphere(mS.st, 0.08, -0.06, 0.03);
  panPeirce(mS.st, 0.25, -0.15);
  const s1 = picToDomMatrix(mS, domS);
  const bfsS = picToDomBefore(s1, s0, domS);
  const exactS = picToDomBeforeExact(s1, s0, { prevView: s0.view, prevPeircePan: s0.peircePan }, domS);
  assert.ok(bfsS && exactS);
  for (let i = 0; i < 9; i++) {
    assert.ok(Math.abs(exactS.view[i] - bfsS.view[i]) < 1e-10, `S view[${i}] parity`);
  }
  assert.ok(Math.abs(exactS.peircePan[0] - bfsS.peircePan[0]) < 1e-10);
  assert.ok(Math.abs(exactS.peircePan[1] - bfsS.peircePan[1]) < 1e-10);
  assert.ok(Math.abs(exactS.travel - bfsS.travel) < 1e-10);
});

test('picToDomBeforeExact keeps exact fold parity and valid travel at extreme speed (0.8 and 1.5 disc radii/frame)', () => {
  // tx(2.15) -> travel ~ 0.90; tx(4.33) -> travel ~ 1.50 across ring(0.6)
  for (const sig of ['*238', '*288', '237']) {
    for (const stepDist of [2.15, 4.33]) {
      const m = makeModel(parseSignature(sig));
      const dom = buildFluidDomain(m);
      const was = picToDomMatrix(m, dom);
      const S = mul(rot(0.18), tx(stepDist));
      const accH = so21StepToPSU(S);
      shift(m, S);
      const now = picToDomMatrix(m, dom);

      const exact = picToDomBeforeExact(now, was, accH, dom);
      assert.ok(exact && exact.kind === 'H', `${sig} d=${stepDist}: must return non-null before`);
      assert.ok(exact.travel >= (stepDist > 3 ? 1.45 : 0.78), `${sig} d=${stepDist}: expected large travel, got ${exact.travel}`);

      // Exact fold parity: every point in the disc carried by exact.M folds to the exact same fundamental point as was.M!
      for (const z of [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) {
        const q = fromDisc(z[0], z[1]);
        const f0 = foldPoint(dom, apply(was.M, q)).q;
        const f1 = foldPoint(dom, apply(exact.M, q)).q;
        assert.ok(dist(f0, f1) < 1e-8, `${sig} d=${stepDist}: fold parity mismatch ${dist(f0, f1)}`);
      }
    }
  }

  // Euclidean extreme travel (> 1.2 limit of BFS)
  const mE = makeModel(parseSignature('2222'));
  const domE = buildFluidDomain(mE);
  const e0 = picToDomMatrix(mE, domE);
  pan(mE, [0, 0], [2.4, -0.7]);
  const e1 = picToDomMatrix(mE, domE);
  assert.equal(picToDomBefore(e1, e0, domE), null, 'BFS drops > 1.2 E slide');
  const exactE = picToDomBeforeExact(e1, e0, [1, 0, 2.4, -0.7], domE);
  assert.ok(exactE && exactE.kind === 'E' && Math.abs(exactE.travel - 2.5) < 1e-9);

  // Spherical extreme travel (> 0.72 limit of BFS)
  const mS = makeModel(parseSignature('532'));
  const domS = buildFluidDomain(mS);
  const s0 = picToDomMatrix(mS, domS);
  stepSphere(mS.st, 0, 1.3, 0);
  const s1 = picToDomMatrix(mS, domS);
  assert.equal(picToDomBefore(s1, s0, domS), null, 'BFS drops > 0.72 S rotation');
  const exactS = picToDomBeforeExact(s1, s0, { prevView: s0.view }, domS);
  assert.ok(exactS && exactS.kind === 'S' && exactS.travel > 0.8);
});

test('fluid-loop stepAndRender(stepSec, pace, frameMotion) eliminates apart drops on 1.5 disc-radii/frame flicks', () => {
  const env = createShutterMockEnv();
  try {
    resetFlags();
    for (const sig of ['*238', '*288', '237']) {
      const m = makeModel(parseSignature(sig));
      const discMock = {
        zoom: 1,
        scaleE: 120,
        Rpx: () => 400,
        rect: () => ({ width: 1024, height: 1366 }),
        stop: () => {},
        paintView: () => ({ W: 1024, H: 1366, targetPx: 16, originScale: 200 }),
      };
      const fl = createFluidLoop({
        canvas: env.overlayCanvas,
        getModel: () => m,
        getPrintKind: () => 'jets',
        getChartKind: () => 'disc',
        getUhpAngle: () => 0,
        isDark: () => true,
        isShown2: () => true,
        isDecomposing: () => false,
        getMotionShutter: () => 2,
        getDisc: () => discMock,
        request: () => {},
      });
      fl.applyOnLoad();

      // Frame 0 baseline
      const pace = { stepSec: 1 / 60, openSec: 1 / 30, div: 1, gap: 1, fresh: false };
      assert.equal(fl.stepAndRender(1 / 60, pace), true);
      assert.equal(fl.state().apart, 0);

      // 8 extreme flick frames (~0.9 to ~1.5 disc radii/frame) with exact deltaH and movingTouch
      for (let k = 0; k < 8; k++) {
        const S = mul(rot(0.12), tx(k % 2 === 0 ? 2.3 : 4.33));
        const deltaH = so21StepToPSU(S);
        shift(m, S);
        settle(m);
        assert.equal(fl.stepAndRender(1 / 60, pace, { deltaH, movingTouch: true }), true);
        assert.equal(fl.wasShut(), true, `${sig} frame ${k}: shutter must stay active on extreme flick`);
        assert.equal(fl.state().apart, 0, `${sig} frame ${k}: apart must stay 0`);
      }

      const st = fl.state();
      assert.equal(st.apart, 0);
      assert.equal(st.shutCount, 8);
      assert.equal(fl.fluidShutter().apart, 0);
      assert.equal(fl.fluidShutter().shut, 8);
      assert.equal(st.movingTouch, true);
      assert.equal(st.shutScale, 1.0);
      assert.equal(st.cuspCadence, 'half');

      // Backward-compatible 2-arg call restores rest state cleanly
      assert.equal(fl.stepAndRender(1 / 60, pace), true);
      assert.equal(fl.state().movingTouch, false);
      assert.equal(fl.state().shutScale, 1.0);
      assert.equal(fl.state().cuspCadence, 'auto');
    }
  } finally {
    resetFlags();
    env.restore();
  }
});

test('fluid-loop engages fluidShutter from frame 1 and across >200 ms warmup gaps when exact deltaH is supplied', () => {
  const env = createShutterMockEnv();
  let fakeNow = 100;
  const perf = swapGlobals({ performance: { now: () => fakeNow } });
  try {
    resetFlags();
    const m = makeModel(parseSignature('o33'));
    const discMock = {
      zoom: 1,
      scaleE: 120,
      Rpx: () => 450,
      rect: () => ({ width: 1280, height: 960 }),
      stop: () => {},
      paintView: () => ({ W: 1280, H: 960, targetPx: 16, originScale: 200 }),
    };
    const fl = createFluidLoop({
      canvas: env.overlayCanvas,
      getModel: () => m,
      getPrintKind: () => 'jets',
      getChartKind: () => 'disc',
      getUhpAngle: () => 0,
      isDark: () => true,
      isShown2: () => true,
      isDecomposing: () => false,
      getMotionShutter: () => 2,
      getDisc: () => discMock,
      request: () => {},
    });
    fl.applyOnLoad();

    const pace = { stepSec: 1 / 60, openSec: 1 / 30, div: 1, gap: 1, fresh: false };
    // Frame 1 (fluidWas === null) with exact deltaH must engage shutter immediately
    const S1 = tx(0.035);
    const deltaH1 = so21StepToPSU(S1);
    shift(m, S1);
    settle(m);
    assert.equal(fl.stepAndRender(1 / 60, pace, { deltaH: deltaH1 }), true);
    assert.equal(fl.wasShut(), true, 'frame 1 with exact deltaH must engage fluidShutter');
    assert.equal(fl.fluidShutter().shut, 1);

    // Frame 2 after a 260 ms shader-warmup gap must STILL stay blurred
    fakeNow += 260;
    const S2 = tx(0.035);
    const deltaH2 = so21StepToPSU(S2);
    shift(m, S2);
    settle(m);
    assert.equal(fl.stepAndRender(1 / 60, pace, { deltaH: deltaH2 }), true);
    assert.equal(fl.wasShut(), true, 'frame 2 after >200ms warmup gap must stay blurred with exact deltaH');
    assert.equal(fl.fluidShutter().shut, 2);
  } finally {
    perf.restore();
    resetFlags();
    env.restore();
  }
});

// The exposure is the step the picture made, whole (Sat 12 Dec 2026). A frame one tick late on a 120 Hz screen has a
// step of a frame and a half under a shutter of two frames: `open` is 1.33 of the step, and read as "half of open" the
// frame was exposed over two thirds of its way, the last third left bare between its smear and the frame before's.
for (const [distance, passes] of [[0.025, 2], [0.16, 3]]) test(`fluidShutter: a frame a tick late is exposed over its whole step, as one on time is (${passes} passes)`, () => {
  const env = createShutterMockEnv();
  let fakeNow = 500;
  const perf = swapGlobals({ performance: { now: () => fakeNow } });
  try {
    resetFlags();
    const m = makeModel(parseSignature('3333'));
    const discMock = {
      zoom: 1, scaleE: 120, Rpx: () => 450, rect: () => ({ width: 886, height: 886 }), stop: () => {},
      paintView: () => ({ W: 886, H: 886, targetPx: 16, originScale: 200 }),
    };
    const fl = createFluidLoop({
      canvas: env.overlayCanvas, getModel: () => m, getPrintKind: () => 'jets', getChartKind: () => 'disc',
      getUhpAngle: () => 0, isDark: () => true, isShown2: () => true, isDecomposing: () => false,
      getMotionShutter: () => 2, getDisc: () => discMock, request: () => {},
    });
    fl.applyOnLoad();
    const S1 = tx(distance);
    const wayOf = () => { const ft = fl.gl.stats().flowTaps; return ft && ft.passes === passes ? ft.tentTravel : NaN; };
    const frame = (stepSec, openSec) => {
      shift(m, S1);
      settle(m);
      fakeNow += 1000 * stepSec;
      assert.equal(fl.stepAndRender(stepSec, { stepSec, openSec, div: 1, gap: 1, fresh: false }, { deltaH: so21StepToPSU(S1), movingTouch: true }), true);
      assert.equal(fl.wasShut(), true);
      return wayOf();
    };
    const onTime = frame(1 / 60, 2 / 60);
    const late = frame(1.5 / 60, 2 / 60);       // the same way, made over three ticks of 120 Hz
    const veryLate = frame(2 / 60, 2 / 60);
    assert.ok(onTime > 4, `the frame on time is exposed over its step (${onTime} px)`);
    assert.ok(Math.abs(late / onTime - 1) < 0.03, `a tick late: ${(late / onTime).toFixed(3)} of the step's way, not two thirds`);
    assert.ok(Math.abs(veryLate / onTime - 1) < 0.03, `a frame late: ${(veryLate / onTime).toFixed(3)} of the step's way`);
  } finally {
    perf.restore();
    resetFlags();
    env.restore();
  }
});

for (const [distance, passes] of [[0.025, 2], [0.16, 3]]) test(`fluidShutter carries forward decayed shutter blur across <=2 empty polling beats while holding (${passes} passes)`, () => {
  const env = createShutterMockEnv();
  let fakeNow = 500;
  const perf = swapGlobals({ performance: { now: () => fakeNow } });
  try {
    resetFlags();
    const m = makeModel(parseSignature('3333'));
    const discMock = {
      zoom: 1,
      scaleE: 120,
      Rpx: () => 450,
      rect: () => ({ width: 886, height: 886 }),
      stop: () => {},
      paintView: () => ({ W: 886, H: 886, targetPx: 16, originScale: 200 }),
    };
    const fl = createFluidLoop({
      canvas: env.overlayCanvas,
      getModel: () => m,
      getPrintKind: () => 'jets',
      getChartKind: () => 'disc',
      getUhpAngle: () => 0,
      isDark: () => true,
      isShown2: () => true,
      isDecomposing: () => false,
      getMotionShutter: () => 2,
      getDisc: () => discMock,
      request: () => {},
    });
    fl.applyOnLoad();

    const pace = { stepSec: 1 / 60, openSec: 1 / 30, div: 1, gap: 1, fresh: false };
    const idDelta = [1, 0, 0, 0, 1, 0, 0, 0, 1];

    // Frame 1: real fast drag step while holding=true -> shut active
    const S1 = tx(distance);
    shift(m, S1);
    settle(m);
    assert.equal(fl.stepAndRender(1 / 60, pace, { deltaH: so21StepToPSU(S1), movingTouch: true, holding: true }), true);
    assert.equal(fl.wasShut(), true);
    const open0 = fl.gl.stats().shut.open;
    // (what the frame was exposed over: the picture's way along the step, as the engine reports it)
    const wayOf = () => { const ft = fl.gl.stats().flowTaps; return ft && ft.passes === passes ? ft.tentTravel : NaN; };
    const way0 = wayOf();
    assert.ok(way0 > 4, `the moving frame is exposed over its step (${way0} px)`);

    // Empty poll beat 1 (+16 ms, zero delta, holding=true): carries forward 0.85x open blur (no sharp strobe)
    fakeNow += 16;
    assert.equal(fl.stepAndRender(1 / 60, pace, { deltaH: idDelta, movingTouch: true, holding: true }), true);
    assert.equal(fl.wasShut(), true, 'empty beat 1 while holding keeps shutter active');
    assert.ok(Math.abs(fl.gl.stats().shut.open - open0 * 0.85) < 1e-6);
    assert.ok(Math.abs(wayOf() / way0 - 0.85) < 0.02, `the held blur is 0.85 of the step's (${(wayOf() / way0).toFixed(3)})`);

    // Empty poll beat 2 (+32 ms, zero delta, holding=true): carries forward 0.60x open blur
    fakeNow += 16;
    assert.equal(fl.stepAndRender(1 / 60, pace, { deltaH: idDelta, movingTouch: true, holding: true }), true);
    assert.equal(fl.wasShut(), true, 'empty beat 2 while holding keeps shutter active');
    assert.ok(Math.abs(fl.gl.stats().shut.open - open0 * 0.60) < 1e-6);
    // (read from `open` alone, 1.2 of a step, this beat was longer than the one before it and than the step itself)
    assert.ok(Math.abs(wayOf() / way0 - 0.60) < 0.02, `then 0.60 of it, never more than the beat before (${(wayOf() / way0).toFixed(3)})`);

    // Empty poll beat 3 (+48 ms, holding=true): exceeds 2-beat hold cap -> snaps crisp sharp
    fakeNow += 16;
    assert.equal(fl.stepAndRender(1 / 60, pace, { deltaH: idDelta, movingTouch: true, holding: true }), true);
    assert.equal(fl.wasShut(), false, '3rd empty beat stops carry-forward and settles sharp');

    // Fresh drag step followed by pointer release (holding=false) -> immediately stops carry-forward
    fakeNow += 16;
    shift(m, S1);
    settle(m);
    assert.equal(fl.stepAndRender(1 / 60, pace, { deltaH: so21StepToPSU(S1), movingTouch: true, holding: true }), true);
    assert.equal(fl.wasShut(), true);
    fakeNow += 16;
    assert.equal(fl.stepAndRender(1 / 60, pace, { deltaH: idDelta, movingTouch: false, holding: false }), true);
    assert.equal(fl.wasShut(), false, 'lifting finger/mouse immediately ends heldGrace carry-forward');

    // Play and Paint flags suppress movingTouch/swipeSurrogate in fluid-loop and forward getGpuMetrics()
    shift(m, S1);
    settle(m);
    assert.equal(fl.stepAndRender(1 / 60, pace, { deltaH: so21StepToPSU(S1), movingTouch: true, swiping: true, playing: true }), true);
    assert.equal(fl.gl.stats().movingTouch, false, 'playing suppresses movingTouch');
    assert.equal(fl.gl.stats().swipeSurrogateActive, false, 'playing suppresses swipeSurrogateActive');
    assert.equal(fl.stepAndRender(1 / 60, pace, { deltaH: so21StepToPSU(S1), movingTouch: true, swiping: true, painting: true }), true);
    assert.equal(fl.gl.stats().movingTouch, false, 'painting suppresses movingTouch');
    assert.equal(fl.gl.stats().swipeSurrogateActive, false, 'painting suppresses swipeSurrogateActive');
    const gm = fl.getGpuMetrics();
    assert.ok(gm && gm.fboPasses > 0 && gm.drawCalls >= gm.fboPasses, 'fluidLoop.getGpuMetrics forwards fluidGL metrics');
  } finally {
    perf.restore();
    resetFlags();
    env.restore();
  }
});

test('Euclidean phone 2-pass shutter scales moments cleanly and 1-pass charts (riemann, proj) adapt taps', () => {
  const env = createShutterMockEnv();
  try {
    resetFlags();
    // 1. Phone 2-pass Euclidean plane shutter scales up from 12 moments to >= 30..56 with <= 15 reads
    globalThis.window.innerWidth = 443;
    globalThis.window.innerHeight = 771;
    const fPhone = createFluidGL(env.overlayCanvas, { gpuClass: 'mobile_mid' });
    fPhone.setVisible(true);
    const d2222 = buildFluidDomain(makeModel(parseSignature('2222')));
    fPhone.setDomain(d2222, { preserve: false, burst: false });
    const nowE = { kind: 'E', Vi: [1, 0, 0.85, 0, 1, 0] };
    const beforeE = { kind: 'E', Vi: [1, 0, 0, 0, 1, 0] };
    fPhone.render({ W: 443, H: 771, dpr: 2, chart: 'plane', zoom: 1, scaleE: 100, picToDom: nowE, before: beforeE, open: 2.0, taps: 8, tier: 0 });
    const ftPhone = fPhone.stats().flowTaps;
    assert.ok(ftPhone && ftPhone.passes === 2 && ftPhone.effective >= 42 && ftPhone.total <= 15, `phone 85px E shutter uses >= 42 moments in <= 15 reads (${JSON.stringify(ftPhone)})`);

    // 2. Desktop 1-pass charts (riemann, proj) adapt taps and report accurate flowTaps
    globalThis.window.innerWidth = 1440;
    globalThis.window.innerHeight = 900;
    globalThis.window.matchMedia = () => ({ matches: false });
    const fDesk = createFluidGL(env.overlayCanvas, { gpuClass: 'desktop_high' });
    fDesk.setVisible(true);
    fDesk.setDomain(d2222, { preserve: false, burst: false });

    const ang = 0.25, c = Math.cos(ang), s = Math.sin(ang);
    const rView0 = defaultRiemannView('wallpaper');
    const rRot = [
      rView0[0] * c - rView0[2] * s, rView0[1], rView0[0] * s + rView0[2] * c,
      rView0[3] * c - rView0[5] * s, rView0[4], rView0[3] * s + rView0[5] * c,
      rView0[6] * c - rView0[8] * s, rView0[7], rView0[6] * s + rView0[8] * c,
    ];
    const GeRiem = euclidChartGeom('riemann', 1376, 894, { subtype: 'wallpaper', zoom: 1, riemannView: rRot });
    fDesk.render({
      W: 1376, H: 894, dpr: 2, chart: 'riemann', subtype: 'wallpaper', zoom: 1, scaleE: 100, riemannView: rRot, Ge: GeRiem,
      picToDom: { kind: 'E', Vi: [1, 0, 0, 0, 1, 0] }, before: { kind: 'E', Vi: [1, 0, 0, 0, 1, 0], riemannView: rView0 },
      open: 2.0, taps: 8, tier: 0,
    });
    const ftRiem = fDesk.stats().flowTaps;
    assert.ok(ftRiem && ftRiem.passes === 1 && ftRiem.effective >= 40 && ftRiem.tentTravel > 80, `Riemann ~100px turn adapts >= 40 taps (${JSON.stringify(ftRiem)})`);

    const GeProj = euclidChartGeom('proj', 1200, 900, { subtype: 'wallpaper', zoom: 1 });
    fDesk.render({
      W: 1200, H: 900, dpr: 2, chart: 'proj', subtypeE: 'wallpaper', zoom: 1, scaleE: 100, Ge: GeProj,
      picToDom: { kind: 'E', Vi: [1, 0, 0.55, 0, 1, 0] }, before: { kind: 'E', Vi: [1, 0, 0, 0, 1, 0] },
      open: 2.0, taps: 8, tier: 0,
    });
    const ftProj = fDesk.stats().flowTaps;
    assert.ok(ftProj && ftProj.passes === 1 && ftProj.effective > 8 && ftProj.tentTravel > 20, `Projective disc adapts > 8 taps (${JSON.stringify(ftProj)})`);
  } finally {
    resetFlags();
    env.restore();
  }
});
