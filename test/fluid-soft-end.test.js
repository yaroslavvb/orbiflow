// The soft end of the fluid's shutters: the Jets and the Fluid, in every chart (src/exposure.js has the rule).
// His note of Sun 13 Dec 2026, 08:16, from the Pixel 10, the Jets of 3333 on the disc: "I just loaded it on my phone and
// I can see ghosting, and it's also reported in the telemetry". His phone had counted 0.54 in fourteen episodes, steps
// of 14 to 170 CSS px a frame. The frames were an even step, as the rule was for them; the soft end, which the pane's
// prints have had since Sat 12 Dec, was never given to the fluid.
//
// What is tested is the light: each pass's moments and the last pass's weights, as the card is handed them, together
// make the shape the rule asks for, over the path the picture took, in every chart and on every class of device.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mul3 } from '../src/gl-math.js';
import { createFluidGL } from '../src/fluid-gl.js';
import { createSphereFluidGL, softSphereTentPlan, SPHERE_FLUID_MAX_TAPS } from '../src/fluid-sphere-gl.js';
import { shutterMoments } from '../src/plan-fluid-sphere.js';
import { deviceView } from '../src/device-profile.js';
import { bandCubics, bandInnerSpan, bandOuterPairs, invO21Mul, fillFlowTapMatsH, motionInto } from '../src/fluid-gl-programs.js';
import { psuMul } from '../src/vendor/psu.js';
import { FLOW_FLUID_H_FS } from '../src/fluid-shaders-display.js';
import { FLOW_MAX_TAPS } from '../src/chain-gl-shaders.js';
import { TAP_PITCH_PX } from '../src/chain-gl-geom.js';
import { SOFT_LIGHT_GLSL } from '../src/fluid-shaders-common.js';
import { softFlowPlan } from '../src/fluid-quality.js';
import { PIVOT_PARTS_PX, exposureShare, exposureWeights, softEnd, softSizes, zoomPivotHolds, zoomPivotParts } from '../src/exposure.js';
import { EDGE_FROM, EDGE_LIGHT, GAP_SEEN_PX, GHOST_FROM, STRAY_SEEN, exposureGhost, seenWeight } from '../src/ghost-model.js';
import { computePerceptualGhosting, psuToSO21Mat } from '../src/fidelity-math.js';
import { buildFluidDomain, foldPoint, starterSplats } from '../src/fluid-domain.js';
import { makeModel, parseSignature } from '../src/model.js';
import { chartGeom } from '../src/chart.js';
import { defaultRiemannView, euclidChartGeom } from '../src/euclid-chart.js';
import { genExp, genLog, so21StepToPSU } from '../src/vendor/motion/motion-60hz.js';
import { resetFlags, setFlags } from '../src/flags.js';
import { knob } from '../src/knobs.js';
import { sheetNodes } from '../src/riemann-sheet.js';

// (The moments of the sphere's two passes as the engine takes them: the plan's even ones, by device and level
// (src/plan-fluid-sphere.js, shutterMoments: `low` is a phone, or a level under the full one), carried over the soft end
// by softSphereTentPlan. Until the refactor of Sun 13 Dec 2026 both were one function of the engine,
// chooseSphereFluidTentPlan(travel, low, soft).)
const chooseSphereFluidTentPlan = (travel, low, soft = 0) => {
  const even = shutterMoments(deviceView({ isPhone: low, isTouch: low }), { canTentChart: true, travelPx: travel, tier: 0 });
  return even ? softSphereTentPlan(even, travel, soft) : null;
};

// ---------------------------------------------------------------------------------------------------------------
// The shape
// ---------------------------------------------------------------------------------------------------------------

/** The exposure's height `x` steps back: an even step averaged once more over `e` of a step behind it. */
const height = (x, e) => (x < 0 || x > 1 + e ? 0 : !(e > 0) ? 1 : Math.min(1, x / e, (1 + e - x) / e));

test('the light of the exposure up to a place is the area under its shape', () => {
  for (const e of [0, 0.1, 0.25, 0.5, 0.8, 1]) {
    let area = 0;
    const n = 4000, dx = (1 + e) / n;
    for (let i = 0; i < n; i++) {
      area += dx * height((i + 0.5) * dx, e);
      assert.ok(Math.abs(exposureShare((i + 1) * dx, e) - area) < 2e-4, `soft end ${e}, ${((i + 1) * dx).toFixed(3)} steps back: ${exposureShare((i + 1) * dx, e)} against ${area}`);
    }
    assert.equal(exposureShare(0, e), 0);
    assert.equal(exposureShare(-1, e), 0);
    assert.equal(exposureShare(1 + e, e), 1);
    assert.equal(exposureShare(9, e), 1);
  }
});

test('the moments of the last pass weigh the exposure\'s own share of their parts, and an even count keeps its zeros', () => {
  for (const e of [0, 0.05, 0.3, 0.5, 0.77, 1]) for (const n of [2, 4, 5, 6, 7, 8, 12, 14, 21, 44]) {
    const w = exposureWeights(n, e), part = (1 + e) / n;
    let sum = 0;
    for (let j = 0; j < n; j++) {
      assert.ok(w[j] > 0, `${n} parts, soft end ${e}: every moment carries light`);
      assert.ok(Math.abs(w[j] - w[n - 1 - j]) < 3e-7, 'the same from either end');
      sum += w[j];
      assert.ok(Math.abs(sum - exposureShare((j + 1) * part, e)) < 1e-6);
    }
    assert.ok(Math.abs(sum - 1) < 1e-6);
    if (e === 0) for (const x of w) assert.ok(Math.abs(x - 1 / n) < 1e-6, 'an even step: all alike');
    // a whole soft end in an even number of parts: what a place of the picture gets from the two frames that share it is the
    // same in every part, so that a thing that jumps a step a frame leaves nothing standing
    if (e === 1 && n % 2 === 0) for (let j = 0; j < n / 2; j++) assert.ok(Math.abs(w[j] + w[j + n / 2] - 2 / n) < 1e-6, `${n} parts: ${w[j]} + ${w[j + n / 2]}`);
  }
  // the caller's own array, and another sum (the shaders divide by the count)
  const own = new Float32Array(44), got = exposureWeights(6, 1, 6, own);
  assert.equal(got, own);
  [1, 3, 5, 5, 3, 1].forEach((k, j) => assert.ok(Math.abs(own[j] - 6 * k / 18) < 1e-6));
});

test('the one-pass charts\' shader has the same shape', () => {
  // (the GLSL itself, read as JavaScript: it is arithmetic and nothing more)
  const js = SOFT_LIGHT_GLSL.replace(/uniform float uSoft;/, '').replace(/float softLight\(float part\)/, 'function softLight(part)').replace(/\bfloat /g, 'let ');
  const softLight = new Function('uSoft', 'min', 'max', 'clamp', `${js}\nreturn softLight;`);
  for (const e of [0, 0.2, 0.5, 1]) {
    const f = softLight(e, Math.min, Math.max, (v, a, b) => Math.max(a, Math.min(b, v)));
    for (let i = 0; i <= 200; i++) {
      const part = i / 200;
      assert.ok(Math.abs(f(part) - height(part * (1 + e), e)) < 1e-9, `soft end ${e}, ${part} of the exposure: ${f(part)}`);
    }
  }
});

// ---------------------------------------------------------------------------------------------------------------
// The plan
// ---------------------------------------------------------------------------------------------------------------

test('the plan: an even last pass of six or more, moments no further apart than a line\'s copies show, and few reads on a phone', () => {
  // (what a pixel of the screen costs: the last pass is drawn at the whole size, the ones before it at two thirds on a
  //  phone that moves fast)
  const reads = ({ n0, n1, n2 }) => n2 + (n1 + (n0 > 1 ? n0 : 0)) * 0.67 * 0.67;
  for (const few of [false, true]) for (const [n1, n2] of [[2, 3], [3, 4], [5, 6], [6, 7], [8, 9], [13, 14], [20, 21]]) {
    for (let reach = 1; reach <= 700; reach += 3) {
      const p = softFlowPlan({ n1, n2 }, reach, few), label = `${reach} px in ${JSON.stringify(p)}${few ? ', few' : ''} from ${n1} x ${n2}`;
      assert.ok(p.n2 >= 6 && p.n2 % 2 === 0, `${label}: an even count`);
      assert.ok(p.n0 >= 1 && p.n1 >= 2 && p.n0 <= 20 && p.n1 <= FLOW_MAX_TAPS && p.n2 <= FLOW_MAX_TAPS, label);
      assert.ok(reach / (p.n0 * p.n1 * p.n2) <= TAP_PITCH_PX + 1e-9, `${label}: ${(reach / (p.n0 * p.n1 * p.n2)).toFixed(2)} px apart`);
      if (!few) assert.ok(p.n1 >= n1 && p.n2 >= n2, `${label}: no fewer than the even step had`);
    }
  }
  // his phone: the even step's plan (two or three moments, then four) at the same speeds, beside the new one's
  for (const step of [14, 30, 50, 70, 100, 170]) {
    const n1 = Math.min(3, Math.max(2, Math.round(1.5 + Math.sqrt(step)))), was = { n0: Math.max(1, Math.min(10, Math.ceil(step / (n1 * (n1 + 1))))), n1, n2: n1 + 1 };
    const now = softFlowPlan({ n1, n2: n1 + 1 }, 2 * step, true);
    assert.ok(reads(now) <= reads(was) + 3.2, `${step} px a frame: ${reads(now).toFixed(1)} reads a pixel against ${reads(was).toFixed(1)}`);
  }
});

test('a stroke over the Jets: no plan of the fluid\'s shutters is counted at any speed, until a phone\'s 28 moments stand five px apart', () => {
  // His note of Sun 13 Dec 2026, 08:16: "I can see ghosting, and it's also reported in the telemetry". The frames were
  // mended, and the meter's old guess went on counting one or two frames of a stroke, at 18 to 20 px a frame, and every
  // frame on Riemann's sphere and the projective disc, whose shutters have one pass.
  const screens = [['his phone', 421, true, true], ['his iPad', 864, false, true], ['his laptop', 1048, false, false]];
  for (const [name, spanPx, isPhone, few] of screens) for (const way of ['two passes', 'the sphere', 'one pass']) for (let stepPx = 3; stepPx <= 140; stepPx += 0.5) {
    // (steady, and a frame that was half as fast before this one: its soft end is the shorter for it)
    for (const before of [Infinity, 0.5 * stepPx]) {
      let soft = softEnd(stepPx, 2, before, spanPx), moments;
      if (way === 'two passes') {
        const n1 = few ? 3 : 5 + Math.round(Math.sqrt(stepPx)), n2 = n1 + 1, p = soft > 0 ? softFlowPlan({ n1, n2 }, stepPx * (1 + soft), few) : { n0: Math.max(1, Math.ceil(stepPx / (n1 * n2))), n1, n2 };
        moments = p.n0 * p.n1 * p.n2;
      } else if (way === 'the sphere') { const p = chooseSphereFluidTentPlan(stepPx, isPhone, soft); moments = p.n1 * p.n2; soft = p.soft; } else moments = Math.max(4, Math.min(isPhone ? 28 : 72, Math.ceil(stepPx * (few && soft >= 0.5 ? 1 : 1 + soft) / TAP_PITCH_PX)));   // (a touch screen counts by the frame's own way from half a step of soft end on: chartShutterTaps)
      const perStep = Math.floor(moments / (1 + soft) + 1e-9), gap = stepPx / perStep;
      const g = computePerceptualGhosting({ dtMs: 1000 / 60, drawHz: 60, screenHz: 60, dpr: 2, edgeContrast: 1, blurActive: true, edges: 0.8, isPhone, spanPx, stepPx, blurTaps: perStep, blurPasses: way === 'one pass' ? 1 : 2, blurJitter: way === 'one pass' && (isPhone || stepPx * (1 + soft) / moments > 1.8), blurSteps: 1 + soft });
      const here = `${name}, ${way}, ${stepPx} px a frame after ${before === Infinity ? 'the same' : before}: ${perStep} moments a step, ${gap.toFixed(2)} px apart, over ${(1 + soft).toFixed(2)} steps: ${g.score.toFixed(2)}`;
      // (a frame twice as fast as the one before it has half a soft end at most: from 40 px a frame on a phone that leaves
      //  8 jnd by its shape alone, and is counted for what it is. The gaps between the moments add next to nothing.)
      const shape = exposureGhost({ stepPx, steps: 1 + soft, ppd: isPhone ? 38 : 45, spanPx, contrast: 1.2 * 0.8 }).score;
      if (before === Infinity && gap < 5) assert.ok(g.score < 0.40, here);
      if (before !== Infinity && gap < 3) assert.ok(g.score < 0.40 || shape > 0.36, `${here}; its shape alone ${shape.toFixed(2)}`);
      if (gap > 8) assert.ok(g.score >= 0.40, here);
    }
  }
});

test('by the page\'s own model of the eye, his phone\'s fast Jets go under the count in six moments', () => {
  // (the disc of his note: a picture 421 CSS px across, 38 px a degree, the Jets' edges)
  const { full } = softSizes(421);
  // (the sum below is the model's own: an even step, filled, reads as it does there)
  for (const step of [14, 50, 170]) {
    const n = 240, mine = ghostOf(Array.from({ length: n }, (_, j) => [(j + 0.5) / n, 1 / n]), 1 / n, step), its = 0.8 * exposureGhost({ stepPx: step, ppd: 38 }).rest;
    assert.ok(Math.abs(mine - its) < 0.01 * its, `${step} px: ${mine} jnd here, ${its} in the model`);
  }
  for (const step of [14, 20, 37, 50, 70, 100, 170]) {
    assert.ok(step > full && softEnd(step, 2, step, 421) === 1, `${step} px a frame: a whole soft end on that picture`);
    const even = ghostOf([1 / 8, 3 / 8, 5 / 8, 7 / 8].map((t) => [t, 1 / 4]), 1 / 4, step), w = exposureWeights(6, 1);
    const soft = ghostOf(Array.from(w, (x, j) => [(j + 0.5) / 3, x]), 1 / 3, step);
    assert.ok(soft < 4, `${step} px: ${soft.toFixed(1)} jnd in six moments`);
    if (step >= 30) assert.ok(even > 2 * soft + 4, `${step} px: an even step leaves ${even.toFixed(1)}`);
  }
});

/** The ghosts an eye at rest sees (jnd), of moments [steps back, weight], each filled evenly over `fill` of a step, for a step of `stepPx`. */
function ghostOf(moments, fill, stepPx, ppd = 38, hz = 60) {
  const gain = (phi) => {
    let re = 0, im = 0;
    for (const [t, w] of moments) { re += w * Math.cos(2 * Math.PI * phi * t); im += w * Math.sin(2 * Math.PI * phi * t); }
    const x = Math.PI * phi * fill;
    return Math.hypot(re, im) * (Math.abs(x) < 1e-9 ? 1 : Math.abs(Math.sin(x) / x));
  };
  const edges = (u) => Math.exp(-((Math.PI * u) ** 2)) / (EDGE_FROM * EDGE_FROM + u * u) ** 1.5, d = 1 / 16, top = Math.min(0.5, 60 / ppd) * stepPx;
  let sum = 0;
  for (let phi = GHOST_FROM + 0.5 * d; phi < top; phi += d) sum += edges(phi / stepPx) * gain(phi) ** 2 * seenWeight(phi / stepPx * ppd, phi - Math.round(phi), hz);
  return 0.8 * Math.sqrt(EDGE_LIGHT * sum * d / stepPx);
}

// ---------------------------------------------------------------------------------------------------------------
// What the card is handed, in every chart
// ---------------------------------------------------------------------------------------------------------------

/** A WebGL2 that keeps, for every draw, the program and the values its uniforms held. */
function recordingGL({ halfFloats = true } = {}) {
  let id = 1, prog = null, clip = false, lastType = null;
  const real = {
    VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82, ACTIVE_UNIFORMS: 0x8b86,
    FRAMEBUFFER_COMPLETE: 0x8cd5, INVALID_INDEX: 0xffffffff, TEXTURE_CUBE_MAP_POSITIVE_X: 0x8515, COLOR_ATTACHMENT0: 0x8ce0, TEXTURE0: 0x84c0,
    MAX_DRAW_BUFFERS: 0x8824, MAX_COLOR_ATTACHMENTS: 0x8cdf, SCISSOR_TEST: 0x0c11, NO_ERROR: 0,
  };
  const draws = [], enums = new Map();
  const base = {
    createProgram: () => ({ id: id++, names: [], src: '', values: {} }),
    createShader: (type) => ({ id: id++, type }),
    shaderSource: (s, src) => { s.src = src; s.names = [...src.matchAll(/uniform\s+(?:(?:highp|mediump|lowp)\s+)?\w+\s+(\w+)(?:\[\w+\])?\s*;/g)].map((m) => m[1]); },
    attachShader: (p, s) => { p.names.push(...(s.names || [])); p.src += s.src || ''; },
    linkProgram: (p) => { p.names = [...new Set(p.names)]; },
    getShaderParameter: () => true, getShaderInfoLog: () => '', getProgramInfoLog: () => '',
    getProgramParameter: (p, k) => (k === real.ACTIVE_UNIFORMS ? p.names.length : true),
    getActiveUniform: (p, i) => ({ name: p.names[i], size: 1, type: 0 }),
    getUniformLocation: (p, name) => (p.names.includes(name.replace(/\[0\]$/, '')) ? { p, name: name.replace(/\[0\]$/, '') } : null),
    getUniformBlockIndex: () => 0, getExtension: () => ({}), getError: () => 0,
    // (a card with no half floats: a sheet of that kind, the last one given a size, cannot be drawn into)
    texImage2D: (...a) => { lastType = a[7]; }, texImage3D: (...a) => { lastType = a[8]; },
    checkFramebufferStatus: () => (!halfFloats && lastType === gl.HALF_FLOAT ? 0 : real.FRAMEBUFFER_COMPLETE),
    getParameter: (k) => (k === real.MAX_DRAW_BUFFERS || k === real.MAX_COLOR_ATTACHMENTS ? 0 : 8192), isContextLost: () => false,
    useProgram: (p) => { prog = p; },
    enable: (k) => { if (k === real.SCISSOR_TEST) clip = true; }, disable: (k) => { if (k === real.SCISSOR_TEST) clip = false; },
    drawArrays: () => { if (prog) draws.push({ src: prog.src, clip, u: { ...prog.values } }); },
  };
  for (const name of ['createTexture', 'createFramebuffer', 'createBuffer', 'createVertexArray', 'createQuery', 'createSampler', 'fenceSync']) base[name] = () => ({ id: id++ });
  const gl = new Proxy(base, {
    get(t, key) {
      if (key in t) return t[key];
      if (key in real) return real[key];
      const name = String(key);
      if (/^uniform/.test(name)) return (loc, ...v) => { if (loc && loc.p) loc.p.values[loc.name] = name.startsWith('uniformMatrix') ? Array.from(v[1]) : /v$/.test(name) ? Array.from(v[0]) : v.length === 1 ? v[0] : v; };
      if (/^[A-Z][A-Z0-9_]*$/.test(name)) { if (!enums.has(name)) enums.set(name, 0x10000 + enums.size); return enums.get(name); }
      return () => undefined;
    },
    set(t, key, v) { t[key] = v; return true; },
  });
  return { gl, draws };
}

/**
 * The flat engine on that card, on the screen of a phone, a tablet or a desktop. The time is the test's own, and `wait`
 * moves it: the engine takes a tenth of a second without a frame for rest, and a busy machine's pause between two frames
 * here read as one (Sun 13 Dec 2026, at a load of 134).
 */
function flatEngine(device, getKnob) {
  const { gl, draws } = recordingGL();
  let clock = 1000;
  Object.defineProperty(performance, 'now', { value: () => clock, configurable: true, writable: true });
  const size = { phone: [443, 771], tablet: [1024, 1366], desktop: [1440, 900] }[device], touch = device !== 'desktop';
  const was = { document: globalThis.document, window: globalThis.window, screen: globalThis.screen };
  const canvas = { width: 0, height: 0, style: {}, className: '', setAttribute() {}, getAttribute: () => null, addEventListener() {}, getContext: (k) => (k === 'webgl2' ? gl : null) };
  canvas.parentElement = { insertBefore() {} };
  globalThis.document = { createElement: () => canvas };
  globalThis.screen = { width: size[0], height: size[1] };
  globalThis.window = { devicePixelRatio: 2, innerWidth: size[0], innerHeight: size[1], matchMedia: () => ({ matches: touch }) };
  const f = createFluidGL({ parentElement: canvas.parentElement, setAttribute() {}, addEventListener() {} }, { getKnob, gpuClass: { phone: 'mobile_mid', tablet: 'tablet_high', desktop: 'desktop_high' }[device] });
  f.setVisible(true);
  return { f, draws, size, wait(ms) { clock += ms; }, restore() { delete performance.now; for (const [k, v] of Object.entries(was)) if (v === undefined) delete globalThis[k]; else globalThis[k] = v; } };
}

const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const mul = (A, B) => { const o = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(A[3 * r] * B[c] + A[3 * r + 1] * B[3 + c] + A[3 * r + 2] * B[6 + c]); return o; };
const boost = (rho, th) => { const c = Math.cos(th), s = Math.sin(th), h = Math.cosh(rho), z = Math.sinh(rho); return [1 + (h - 1) * c * c, (h - 1) * c * s, z * c, (h - 1) * c * s, 1 + (h - 1) * s * s, z * s, z * c, z * s, h]; };
const spin = (a) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];
const yaw = (a) => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)];
const shown = (x) => JSON.stringify(x);

test('only dark Jets use a black ground in still and moving views', () => {
  const { f, draws, size: [W, H], restore } = flatEngine('desktop');
  const flat = { kind: 'E', Vi: [1, 0, 0, 0, 1, 0] };
  const V = defaultRiemannView('wallpaper');
  try {
    for (const [sig, chart, picToDom, before] of [
      ['*2223', 'disc', { kind: 'H', M: I3 }, { kind: 'H', M: spin(0.1), zoomLogDelta: 0.05 }],
      ['o', 'plane', flat, { ...flat, Vi: [1, 0, 0.2, 0, 1, 0] }],
      ['442', 'riemann', flat, { ...flat, riemannView: mul(V, yaw(0.1)) }],
      ['*532', 'globe', { kind: 'S', view: I3 }, { kind: 'S', view: yaw(0.1) }],
    ]) {
      f.setDomain(buildFluidDomain(makeModel(sig)), { burst: false });
      for (const moving of [false, true]) for (const [dark, jets, mode] of [
        [true, true, 2], [true, false, 1], [false, true, 0], [false, false, 0],
      ]) {
        draws.length = 0;
        assert.ok(f.render({ W, H, dpr: 2, chart, picToDom, dark, jets, riemannView: V,
          ...(moving ? { before, open: 2, taps: 8, exposed: 1, shutter: 2 } : {}) }));
        // The bloom filter uses uDark for contrast only and consumes the
        // finished image. All passes that colour dye must agree on its ground.
        const passes = draws.filter(d => d.src.includes('uniform float uDark;') && !d.src.includes('uShine'));
        const label = [sig, chart, moving, dark, jets].join(' ');
        assert.ok(passes.length, label);
        for (const { u, src } of passes) {
          assert.equal(u.uDark, mode, label);
          assert.match(src, /(?:uDark|dark) > 1\.5 \? vec3\(0\.0\)/, label);
          assert.ok(src.includes('> 0.5 ? vec3(0.035, 0.055, 0.062) : vec3(0.953, 0.980, 0.973)'), label);
        }
      }
    }
  } finally { restore(); }
});

test('on the light ground the glow of a moving picture goes by how far it goes in the plane\'s own unit: alike on every chart and at every size, and whole at rest, on the dark ground and on a ball', () => {
  // (as strong as at rest it made the moving Jets of the light theme 1 to 9 % lighter than those at rest. By the way of the picture's
  //  fastest place, in pixels, they were as much too dark on the half-plane, on Klein's disc and zoomed 3 times: Thu 24 Dec 2026)
  const { f, draws, size: [W, H], wait, restore } = flatEngine('tablet'), E = (x) => ({ kind: 'E', Vi: [1, 0, x, 0, 1, 0] }), V = defaultRiemannView('wallpaper');
  try {
    resetFlags();
    const glow = (o) => { draws.length = 0; wait(400); assert.ok(f.render({ W, H, dpr: 2, jets: true, dark: false, ...o })); const d = draws.filter((x) => 'uIntensity' in x.u); assert.equal(d.length, 1, 'one glow a picture'); return d[0].u.uIntensity; };
    // (one step and no soft end, so that every chart is exposed over the same way)
    const moved = { open: 1, taps: 8, exposed: 1, shutter: 1 }, rule = (way) => 0.10 / (1 + 0.85 * way / (way + 0.22)), near = (is, want, label) => assert.ok(Math.abs(is - want) < 5e-4, `${label}: ${is}, not ${want}`);
    const H0 = { kind: 'H', M: I3, flip: false }, slide = (a) => ({ kind: 'H', M: boost(a, 0.3), flip: false }), S0 = { kind: 'S', view: I3 };
    const ways = [0.05, 0.12, 0.5];
    f.setDomain(buildFluidDomain(makeModel(parseSignature('3333'))), { preserve: false, burst: false });
    for (const [chart, zoom] of [['disc', 1], ['disc', 3], ['klein', 1], ['uhp', 1], ['band', 1]]) {
      const at = { chart, zoom, picToDom: H0 }, label = `3333 ${chart} at ${zoom}`; near(glow(at), 0.10, `${label}, at rest`);
      for (const a of ways) { near(glow({ ...at, ...moved, before: slide(a) }), rule(a), `${label}, by ${a}`); near(glow({ ...at, ...moved, before: slide(a), dark: true }), 0.36, `${label}, dark`); }
    }
    // (a turn about the middle and a zoom, by as much as they are; a half-plane that goes sideways slides and turns at once, and counts once)
    near(glow({ chart: 'disc', picToDom: H0, ...moved, before: { kind: 'H', M: spin(0.2), flip: false } }), rule(0.2), 'a turn');
    near(glow({ chart: 'disc', picToDom: H0, ...moved, zooming: true, before: { ...H0, zoomLogDelta: 0.06, zoomOffsetX: 0, zoomOffsetY: 0 } }), rule(0.06), 'a zoom');
    near(glow({ chart: 'uhp', picToDom: H0, ...moved, before: { kind: 'H', M: psuToSO21Mat(genExp({ k: 0.1, br: 0, bi: 0.1 }, 1)), flip: false } }), rule(0.2), 'a half-plane sideways');
    f.setDomain(buildFluidDomain(makeModel(parseSignature('2222'))), { preserve: false, burst: false });
    for (const chart of ['plane', 'proj']) {
      const at = { chart, subtype: 'wallpaper', zoom: 1, scaleE: 100, picToDom: E(0) }; near(glow(at), 0.10, `2222 ${chart}, at rest`);
      const all = ways.map((a) => glow({ ...at, ...moved, before: E(a) })); assert.ok(all[0] < 0.0995 && all[1] < all[0] && all[2] < all[1], `2222 ${chart}: ${all}`);
      if (chart === 'plane') ways.forEach((a, i) => near(all[i], rule(a / 4), `2222 ${chart}, by ${a}`));   // (a flat pattern's unit is a quarter of the curved plane's, beside its streams)
    }
    near(glow({ chart: 'riemann', subtype: 'wallpaper', picToDom: E(0), riemannView: mul(V, yaw(0.2)), ...moved, before: { ...E(0), riemannView: V } }), 0.10, 'Riemann\'s sphere, turning');
    f.setDomain(buildFluidDomain(makeModel('*532')), { burst: false });
    near(glow({ chart: 'globe', picToDom: S0, ...moved, before: { kind: 'S', view: yaw(0.1) } }), 0.10, 'the globe, turning');
  } finally { resetFlags(); restore(); }
});

/**
 * The light of passes laid one in another: `passes` from the first to the last, each a list of moments [steps back,
 * weight], put together and held against the exposure's shape over a step `part` long with a soft end of `soft` of it.
 */
function assertExposure(passes, part, soft, label) {
  let all = [[0, 1]];
  for (const pass of passes) all = all.flatMap(([t, w]) => pass.map(([s, v]) => [t + s, w * v]));
  all.sort((a, b) => a[0] - b[0]);
  const len = part * (1 + soft), n = all.length;
  for (let i = 0; i < n; i++) assert.ok(Math.abs(all[i][0] - len * (i + 0.5) / n) < 2e-4 * len, `${label}: moment ${i} of ${n} stands ${all[i][0].toFixed(5)} steps back, not ${(len * (i + 0.5) / n).toFixed(5)}`);
  let sum = 0, at = 0;
  const last = passes.at(-1).length, each = n / last;
  for (let j = 0; j < last; j++) {
    for (let k = 0; k < each; k++) sum += all[at++][1];
    assert.ok(Math.abs(sum - exposureShare((j + 1) * (1 + soft) / last, soft)) < 1e-5, `${label}: the light up to part ${j + 1} of ${last} is ${sum.toFixed(5)}, the rule's ${exposureShare((j + 1) * (1 + soft) / last, soft).toFixed(5)}`);
  }
  assert.ok(Math.abs(sum - 1) < 1e-5, `${label}: all the light, and no more (${sum})`);
  return n;
}

/** A pass's weights as the shader uses them (uShaped, uTapW, divided by the count). */
const weightsOf = (u, n) => Array.from({ length: n }, (_, j) => (u.uShaped > 0.5 ? u.uTapW[j] : 1) / n);

test('band inner slides keep the same bilinear light across both edges and the centre', () => {
  const row = [0.8, 0, 1, 0.2, 0.7];
  function average(x, width, n) {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const u = Math.max(0, Math.min(row.length - 1, x + ((i + 0.5) / n - 0.5) * width));
      sum += row[Math.floor(u)] + (u % 1) * (row[Math.ceil(u)] - row[Math.floor(u)]);
    }
    return sum / n;
  }
  const X = { br: 1 / 16, bi: 0, k: 0 };
  for (let n = 3; n <= 24; n++) for (const width of [-1, -0.46, 0.1, 0.5, 1]) {
    const span = bandInnerSpan({ ...X, br: width / 16 }, 0.25, n, 32);
    assert.ok(span > 0);
    for (let x = 0; x < row.length; x++) {
      assert.ok(Math.abs(average(x, width, n) - average(x, width * span / 0.25, 2)) < 1e-12);
    }
  }
  assert.equal(bandInnerSpan(X, 0.251, 7, 32), 0);
  for (const other of [{ k: 0.01 }, { bi: -0.005 }]) assert.equal(bandInnerSpan({ ...X, ...other }, 0.2, 7, 32), 0);
});

test('band outer reads preserve every source texel weight in both directions', () => {
  const reads = new Float32Array(8);
  function contribute(row, x, weight) {
    const i = Math.floor(x);
    row[7 + i] += weight * (1 - (x - i));
    row[8 + i] += weight * (x - i);
  }
  for (let n = 5; n <= 24; n++) for (const dx of [-7, -6.8, -3.33, -1, 0, 0.01, 1, 2.5, 5.2, 7]) {
    const actual = new Float64Array(16), expected = new Float64Array(16);
    const pairs = bandOuterPairs(reads, dx, n);
    assert.ok(pairs >= 1 && pairs <= 4);
    for (let i = 0; i < pairs; i++) contribute(actual, reads[2 * i], reads[2 * i + 1]);
    for (let j = 0; j < n; j++) contribute(expected, dx * (j + 0.5) / n, 1 / n);
    assert.ok(actual.every((x, i) => Math.abs(x - expected[i]) < 2e-7), n + ' across ' + dx);
  }
  assert.equal(bandOuterPairs(reads, -7.01, 8), 0);
  assert.equal(bandOuterPairs(reads, 2, 4), 0);
});

test('band Play combines short horizontal reads only and uses soft weights on a fast last pass', () => {
  const band = FLOW_FLUID_H_FS.split('if (uChart == 4) {')[1].split('if (uChart == 1) {')[0];
  assert.match(band, /if \(uShaped > 0\.5\) weight \*= uTapW\[j\]/);
  for (const device of ['phone', 'tablet', 'desktop']) {
    const { f, draws, size: [W, H], restore } = flatEngine(device);
    try {
      resetFlags();
      f.setDomain(buildFluidDomain(makeModel(parseSignature('3333'))), { preserve: false, burst: false });
      const spanPx = Math.min(W, H);
      const draw = (px, angle = 0) => {
        draws.length = 0;
        const M = boost(px * Math.PI / spanPx, angle);
        assert.ok(f.render({ W, H, dpr: 2, chart: 'band', picToDom: { kind: 'H', M: I3, flip: false },
          before: { kind: 'H', M, flip: false }, open: 2, exposed: 1, taps: 8, shutter: 2 }));
        const ft = f.stats().flowTaps;
        const passes = draws.filter(d => d.u.uTapsMat).map(d => d.u);
        assert.equal(ft.total, passes.reduce((sum, u) => sum + u.uTaps, 0));
        assert.equal(passes.at(-1).uTaps, ft.n2);
        return { ft, passes };
      };
      const slow = draw(1);
      assert.ok(slow.ft.n1 > 2);
      assert.equal(slow.passes[0].uTaps, 2);
      assert.equal(slow.passes[0].uBandPairs, 0);
      const last = slow.passes.at(-1);
      if (device === 'desktop') assert.ok(last.uBandPairs > 0 && last.uBandPairs < last.uTaps);
      const diagonal = draw(1, 0.3);
      assert.equal(diagonal.passes.at(-2).uTaps, diagonal.ft.n1);
      assert.equal(diagonal.passes.at(-1).uBandPairs, 0);
      draw(50);
      const fast = draw(50);
      assert.equal(fast.passes.at(-2).uTaps, fast.ft.n1);
      assert.equal(fast.passes.at(-1).uShaped, 1);
      assert.equal(fast.passes.at(-1).uBandPairs, 0);
    } finally { restore(); }
  }
});

/** Where a pass of the band's shutter reads the picture for the pixel `p`, moment by moment (bandPlace in the shader), in CSS px. */
function bandPlaces(u, p, upright) {
  const S = u.uUhp[1], [cx, cy] = u.uRect, x = (upright ? p[1] - cy : p[0] - cx) / S, y = (upright ? cx - p[0] : p[1] - cy) / S;
  if (Math.abs(y) >= 1.5706) return null;   // (beside the strip)
  const re = -Math.exp(x) * Math.sin(y), im = Math.exp(x) * Math.cos(y);
  return Array.from({ length: u.uTaps }, (_, j) => {
    const [a, b, c, d] = u.uTapsMat.slice(4 * j, 4 * j + 4), dr = c * re + d, di = c * im, nr = a * re + b;
    const X = 0.5 * Math.log((nr * nr + a * a * im * im) / (dr * dr + di * di)) * S, Y = Math.atan2(-(nr * dr + a * im * di), im) * S;
    return upright ? [cx - Y, cy + X] : [cx + X, cy + Y];
  });
}
/** The four moments of each stretch that are placed exactly (bandOnCubics in the shader). */
const stretches = (taps, count) => Array.from({ length: count }, (_, k) => {
  const first = Math.floor(k * taps / count), last = Math.floor((k + 1) * taps / count) - 1 - first, i1 = Math.floor((last + 1) / 3);
  return [0, i1, last - i1, last].map((i) => first + i);
});
/** All the moments on the cubics through those four; null where the way may leave the picture or bends too much, and the shader places each by itself. */
function onCubics(places, four, [W, H]) {
  const out = [];
  for (const at of four) {
    const [t0, t1, t2, t3] = at, on = [];
    let bend = 0;
    for (const [c, size] of [[0, W], [1, H]]) {
      const v = at.map((j) => places[j][c]), lo = Math.min(...v), hi = Math.max(...v), room = 1 + 0.5 * (hi - lo);
      if (lo < room || hi + room > size) return null;
      const ab = (v[1] - v[0]) / (t1 - t0), bc = (v[2] - v[1]) / (t2 - t1), cd = (v[3] - v[2]) / (t3 - t2);
      const abc = (bc - ab) / (t2 - t0), abcd = ((cd - bc) / (t3 - t1) - abc) / (t3 - t0);
      bend = Math.hypot(bend, (t3 - t0) ** 3 * abcd);
      on.push((t) => v[0] + (t - t0) * (ab + (t - t1) * (abc + (t - t2) * abcd)));
    }
    if (bend > 16) return null;
    for (let t = t0; t <= t3; t++) out.push([on[0](t), on[1](t)]);
  }
  return out;
}

// A finger across the strip. On his iPad half the pictures of such a stroke came 31 ms apart and more (3333's Jets in the band,
// 177 drawn and 124 lost in five seconds): fourteen, fifteen and six moments a pixel, each placed by a logarithm and an arc tangent.
test('a stroke across the band places four moments of a stretch exactly, and the others stand where those would', () => {
  // (the shader goes through as many stretches as a pass of 24 moments may ask for)
  const most = Number(FLOW_FLUID_H_FS.match(/for \(int k = 0; k < (\d+); k\+\+\) \{.*\n\s*if \(k >= uBandCubics\)/)[1]);
  for (let taps = 1; taps <= 24; taps++) for (let travel = 0; travel < 4000; travel += 40) assert.ok(bandCubics(travel, 400, taps) <= most, `${bandCubics(travel, 400, taps)} stretches of ${taps} moments`);
  for (const device of ['phone', 'tablet', 'desktop']) {
    const { f, draws, size: [W, H], restore } = flatEngine(device);
    try {
      resetFlags();
      f.setDomain(buildFluidDomain(makeModel(parseSignature('3333'))), { preserve: false, burst: false });
      let longest = { reads: 0, exact: 0 };
      for (const angle of [Math.PI / 2, 0.9, -2.2]) for (const px of [3, 12, 40, 90, 160]) {
        const M = boost(px * Math.PI / Math.min(W, H), angle), label = `${device}, ${px} px at the middle, at ${angle.toFixed(1)}`;
        for (let i = 0; i < 2; i++) {   // (the second frame of a stroke has the soft end)
          draws.length = 0;
          assert.ok(f.render({ W, H, dpr: 2, chart: 'band', picToDom: { kind: 'H', M: I3, flip: false },
            before: { kind: 'H', M, flip: false }, open: 2, exposed: 1, taps: 8, shutter: 2 }));
        }
        const passes = draws.filter((d) => d.u.uTapsMat).map((d) => d.u);
        assert.equal(passes.at(-1).uBandCubics, 0, `${label}: the pass that paints the screen has a shape and an edge to keep`);
        let reads = 0, exact = 0;
        for (const u of passes) {
          reads += u.uTaps;
          exact += u.uBandCubics ? 4 * u.uBandCubics : u.uTaps;
          if (!u.uBandCubics) continue;
          const four = stretches(u.uTaps, u.uBandCubics);
          assert.ok(four.every(([a, b, c, d], k) => a === (k ? four[k - 1][3] + 1 : 0) && a < b && b < c && c < d) && four.at(-1)[3] === u.uTaps - 1, `${label}: ${shown(four)}`);
          let inside = 0, kept = 0;
          for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) {
            const p = [W * (i + 0.5) / 24, H * (j + 0.5) / 24], places = bandPlaces(u, p, H > W);
            if (!places) continue;
            inside++;
            const on = onCubics(places, four, [W, H]);
            if (!on) continue;
            kept++;
            for (const [m, [x, y]] of on.entries()) {
              const off = Math.hypot(x - places[m][0], y - places[m][1]);
              assert.ok(off < 0.2, `${label}: moment ${m} of ${u.uTaps} stands ${off.toFixed(3)} px from its place at ${p.map(Math.round)}`);
            }
          }
          if (px <= 90) assert.ok(kept > 0.6 * inside, `${label}: ${kept} of ${inside} places by the cubics`);
        }
        if (reads > longest.reads) longest = { reads, exact };
      }
      assert.ok(longest.reads >= 29 && longest.exact <= 0.7 * longest.reads, `${device}: ${longest.exact} exact places for the ${longest.reads} moments of the longest stroke`);
    } finally { restore(); }
  }
});

// When the one sharp picture of the last frame was taken, in steps back, as its pose tells: the picture's own path at that
// moment, brought home to the piece as every pose is.
function whenTaken(draws, piece, X) {
  const { uPicToDom } = draws.find((d) => d.u.uOpaqueRim > 0.5).u;
  const off = (t) => {
    const S = psuToSO21Mat(genExp(X, t)), pose = mul(foldPoint(piece, [S[2], S[5], S[8]]).M, S);
    return Math.max(...pose.map((v, i) => Math.abs(v - uPicToDom[3 * (i % 3) + Math.floor(i / 3)])));
  };
  let t = 0, far = off(0), by = 1 / 200;
  for (let i = 1; i <= 220; i++) { const o = off(i / 200); if (o < far) { far = o; t = i / 200; } }
  for (; by > 1e-7; by /= 2) for (const u of [t - by, t + by]) { const o = off(u); if (o < far) { far = o; t = u; } }
  assert.ok(far < 1e-4, `the sharp picture's pose is on the way (${far} from it at the nearest, ${t} steps back)`);
  return t;
}

// Measure the fraction of light from beyond the previous pose. Decode the
// uploaded matrices independently of flowTaps.steps. A pure boost or spin
// composes by adding its signed times, including the inner passes and the
// time of the sharp picture they are read from.
function lightBeyondStep(draws, chart, S, piece) {
  const X = genLog(so21StepToPSU(invO21Mul(I3, S)), 1), taken = whenTaken(draws, piece, X);
  const passes = draws.filter(d => d.u.uTapsMat && !d.clip);
  assert.ok(passes.length >= 2);
  let light = [[0, 1]];
  for (const { u } of passes) {
    const moments = weightsOf(u, u.uTaps).map((w, i) => {
      const [a, b, c, d] = u.uTapsMat.slice(4 * i, 4 * i + 4);
      const [re, im, x, y] = chart === 'uhp'
        ? [(a + d) / 2, (b - c) / 2, (b + c) / 2, (a - d) / 2]
        : [a, b, c, d];
      const v = Math.hypot(X.br, X.bi);
      const t = v > 1e-9 ? Math.asinh((x * X.br + y * X.bi) / v) / v : Math.atan2(im, re) / X.k;
      assert.ok(Number.isFinite(t));
      return [t, w];
    });
    light = light.flatMap(([t, w]) => moments.map(([dt, dw]) => [t + dt, w * dw]));
  }
  return light.reduce((sum, [t, w]) => sum + (taken + t > 1 ? w : 0), 0);
}

test('the hyperbolic charts: the passes\' moments and the last one\'s weights make the step and its soft end, on every device', () => {
  for (const device of ['phone', 'tablet', 'desktop']) for (const chart of ['disc', 'klein', 'uhp']) {
    let cap;
    const { f, draws, size: [W, H], wait, restore } = flatEngine(device,
      device === 'desktop' ? name => name === 'fluid.shutterTaps' ? cap : knob(name) : undefined);
    try {
      resetFlags();
      const piece = buildFluidDomain(makeModel(parseSignature('3333')));
      f.setDomain(piece, { preserve: false, burst: false });
      const draw = (S, o = {}) => {
        draws.length = 0;
        assert.equal(f.render({ W, H, dpr: 2, chart, picToDom: { kind: 'H', M: I3, flip: false }, before: { kind: 'H', M: S, flip: false }, open: 2, exposed: 1, taps: 8, shutter: 2, movingTouch: device !== 'desktop', motionAlpha: device === 'desktop' ? 0 : 0.7, ...o }), true);
        return f.stats().flowTaps;
      };
      const rest = () => assert.equal(f.render({ W, H, dpr: 2, chart, picToDom: { kind: 'H', M: I3, flip: false }, before: null, open: 0, taps: 0 }), true);
      const held = (S, ft, soft, label, exposed = 1, changedDirection = false, came = null) => {
        const flow = draws.filter((d) => d.src.includes('uTapsMat') && d.u.uTapsMat), counts = ft.n0 > 1 ? [ft.n0, ft.n1, ft.n2] : [ft.n1, ft.n2];
        assert.deepEqual(flow.map((d) => d.u.uTaps), counts, `${label}: a pass for each count`);
        for (const d of flow.slice(0, -1)) assert.ok(!(d.u.uShaped > 0.5), `${label}: the passes before the last are even`);
        // each pass's matrices are the picture's own path, at the moments the rule gives that pass, told from the moment of the
        // sharp picture, the middle one: none is read further from it than half of the exposure
        const X = genLog(so21StepToPSU(invO21Mul(I3, S)), 1), reach = exposed * (1 + soft), want = new Float64Array(4 * FLOW_MAX_TAPS);
        const taken = whenTaken(draws, piece, X), spans = [[-reach / 2, reach / 2]];
        // (beyond this step the picture is followed as it came, `came`, where that was another way or another pace: up to half as
        //  fast again as this step, and the passes before the last then fill as much more between two moments)
        const longer = came && soft > 0 ? Math.hypot(came.br, came.bi) / Math.hypot(X.br, X.bi) : 1, pace = Math.min(1, 1.5 / longer), more = Math.max(1, pace * longer);
        assert.ok(Math.abs(taken - reach / 2) < 1e-3, `${label}: the sharp picture stood ${taken.toFixed(4)} steps ago, the middle of ${reach.toFixed(4)}`);
        for (let k = counts.length - 1; k > 0; k--) { const p = (spans[0][1] - spans[0][0]) / counts[k]; spans.unshift([-0.5 * p, 0.5 * p]); }
        flow.forEach((d, p) => {
          const isLast = p === flow.length - 1;
          fillFlowTapMatsH(want, X, ...spans[p].map((t) => (isLast ? t : t * more)), counts[p], chart === 'uhp', 1, 0);
          if (came && isLast) for (let j = 0; j < counts[p]; j++) {
            const t = (j + 0.5) * reach / counts[p]; if (t <= 1) continue;
            const g = psuMul(genExp(X, 1 - reach / 2), genExp(came, (t - 1) * pace)); motionInto(want, 4 * j, g[0], g[1], g[2], g[3], chart === 'uhp', 1, 0);
          }
          for (let i = 0; i < 4 * counts[p]; i++) assert.ok(Math.abs(d.u.uTapsMat[i] - want[i]) < 1e-4 * (1 + Math.abs(want[i])), `${label}, pass ${p + 1} (${spans[p]}): number ${i} is ${d.u.uTapsMat[i]}, not ${want[i]}`);
        });
        const moments = counts.map((n, p) => weightsOf(flow[p].u, n).map((w, j) => [spans[p][0] + (j + 0.5) * (spans[p][1] - spans[p][0]) / n, w]));
        const all = assertExposure([[[taken, 1]], ...moments], exposed, soft, label);
        assert.equal(ft.effective, Math.floor(all / reach + 1e-9), `${label}: the meter is told the moments of one step`);
        assert.ok(Math.abs(ft.steps - reach) < 1e-9, `${label}: and how many steps long the exposure is (${ft.steps})`);
        // (the greatest step in the picture, 2500 px a frame at the edge of a tablet's half-plane in the fast drag, is more
        //  than the passes reach at that distance: there they are full)
        if (soft > 0 || changedDirection) assert.ok(ft.tentTravel * reach / all <= TAP_PITCH_PX + 1e-6 || (ft.n0 === 20 && ft.n1 === 20), `${label}: ${(ft.tentTravel * reach / all).toFixed(2)} px apart, ${shown(ft)}`);
        if (soft > 0) assert.equal(ft.n2 % 2, 0);
      };
      // (in the half-plane the step is the greatest in the picture too, and its edges go many times as far as its middle)
      const shortened = boost(0.4, 0.3);
      rest();
      held(shortened, draw(shortened, { exposed: 0.6 }), 0, 'partial step after rest', 0.6);
      const partial = draw(shortened, { exposed: 0.6 });
      held(shortened, partial, softEnd(partial.tentTravel, 2, partial.tentTravel, Math.min(W, H)), 'partial step in motion', 0.6);
      setFlags({ 'fluid.fastShutter': false });
      const fallback = draw(shortened, { exposed: 0.6 });
      assert.equal(fallback.passes, 1);
      assert.equal(fallback.steps, 0.6);
      assert.equal(fallback.effective, Math.floor(fallback.total / 0.6));
      resetFlags();
      const slowly = chart === 'uhp' ? 0.002 : 0.012;
      // 15764: a fast wheel pan starts with no soft end. Check the
      // actual passes, including their matrices and weights, on both
      // desktop budgets and all H charts in both directions.
      if (device === 'desktop') {
        for (const taps of [4, 8]) for (const direction of [-1, 1]) {
          cap = taps;
          for (const motion of [a => spin(a), a => boost(a, .3)]) {
            let lo = 0, hi = 2.5;
            for (let i = 0; i < 15; i++) {
              const a = (lo + hi) / 2;
              rest();
              if (draw(motion(direction * a), { taps }).tentTravel < 390) lo = a;
              else hi = a;
            }
            rest();
            const S = motion(direction * hi), first = draw(S, { taps });
            const label = `${chart}, ${taps} taps, direction ${direction}, after rest`;
            assert.ok(first.tentTravel >= 389 && first.tentTravel <= 400, `${label}: ${shown(first)}`);
            held(S, first, 0, label);
            assert.equal(first.n1, taps === 4 ? 13 : 20, label);
            assert.ok(first.tentTravel / first.effective <= TAP_PITCH_PX, `${label}: ${shown(first)}`);
            if (first.n1 * first.n2 * TAP_PITCH_PX >= first.tentTravel) assert.equal(first.n0, 1);
          }
        }
        cap = undefined;
      }
      // A steady fast motion has half its light in the previous step.
      // After a stop, there is no such step to sample.
      for (const S of [boost(0.3, 0), spin(0.3)]) {
        rest();
        draw(S);
        assert.equal(lightBeyondStep(draws, chart, S, piece), 0);
        draw(S);
        assert.ok(Math.abs(lightBeyondStep(draws, chart, S, piece) - 0.5) < 0.02, device + ' ' + chart);
      }
      for (const make of [a => boost(a, 0), a => boost(a, 1.1), spin]) {
        rest();
        draw(make(0.3));
        const back = make(-0.3), ft = draw(back);
        const beyond = lightBeyondStep(draws, chart, back, piece);
        assert.equal(beyond, 0, device + ' ' + chart + ' reversal');
        assert.equal(ft.prevTravel, 0);
        held(back, ft, 0, 'reversal', 1, true);
        assert.ok(draw(back).steps > 1.9, 'the return now has its own past');
      }
      for (const angle of [0, Math.PI / 3, Math.PI / 2, Math.PI]) {
        rest();
        const prior = draw(boost(0.12, 0));
        const S = boost(0.4, angle), changed = draw(S);
        const along = angle < Math.PI / 2 ? prior.tentTravel * Math.cos(angle) : 0;
        assert.ok(Math.abs(changed.prevTravel - along) < 1e-7);
        const soft = softEnd(changed.tentTravel, 2, along, Math.min(W, H));
        held(S, changed, soft, 'pan with a bend', 1, false, { k: 0, br: 0.06, bi: 0 });
      }
      // His wheel slows down by a tenth to a third a picture, and turns: the soft end lies along the step before, as fast as that
      // was. Along this step again, as it lay until Thu 24 Dec 2026, it lit 50 places of a thousand wrongly under his own scrolls.
      for (const [far, angle] of [[0.44, 0], [0.5, 0.2], [0.5, -0.9], [1.2, 0.1]]) {
        rest();
        const prior = draw(boost(far, 0)), S = boost(0.4, angle), slower = draw(S);
        const soft = softEnd(slower.tentTravel, 2, prior.tentTravel * Math.cos(angle), Math.min(W, H));
        assert.ok(soft > 0.4, `${device}, ${chart}: a soft end of ${soft.toFixed(2)}`);
        held(S, slower, soft, `${device}, ${chart}, a slide of ${far} and then 0.4, ${angle} rad aside`, 1, false, { k: 0, br: far / 2, bi: 0 });
      }
      const slide = boost(0.3, 0), reflection = [-1, 0, 0, 0, 1, 0, 0, 0, 1];
      draw(slide);
      const across = draw(slide, {
        picToDom: { kind: 'H', M: reflection, flip: true },
        before: { kind: 'H', M: mul(reflection, slide), flip: true },
      });
      assert.ok(across.steps > 1.9, 'a reflection of both endpoints preserves the trail');
      draw(slide);
      assert.equal(draw(spin(0.3)).prevTravel, 0, 'a pan cannot extend a rotation');
      draw(slide);
      assert.equal(draw(slide, { chart: chart === 'disc' ? 'klein' : 'disc' }).prevTravel, 0);
      draw(slide);
      f.setDomain(buildFluidDomain(makeModel(parseSignature('*642'))), { preserve: false, burst: false });
      assert.equal(draw(slide).prevTravel, 0, 'a new domain starts its own trail');
      f.setDomain(piece, { preserve: false, burst: false });
      // One physical step must cover the same distance at either setting.
      // A desktop used to halve a two-step chord, nearly zero at a half turn.
      for (const S of [spin(Math.PI - 1e-5), spin(1e-5 - Math.PI), boost(1.1, 2)]) {
        const label = `${device}, ${chart}, long step`;
        rest();
        const one = draw(S, { open: 1, shutter: 1 });
        rest();
        const two = draw(S);
        assert.ok(two.passes >= 2 && two.tentTravel > 0, label);
        assert.equal(two.tentTravel, one.tentTravel, label);
        held(S, two, 0, label);
        const steady = draw(S);
        held(S, steady, softEnd(steady.tentTravel, 2, two.tentTravel, Math.min(W, H)), label);
        assert.equal(steady.tentTravel, one.tentTravel, label);
      }
      // Last column is the positive projection of an earlier +x pan.
      for (const [way, S, share] of [
        ['a drag', boost(0.4, 0.3), Math.cos(0.3)], ['a drag the other way', boost(-0.4, 1.2), 0],
        ['a slow drag', boost(slowly, 0), 1], ['a fast drag', boost(1.1, 2), 0],
        ['a turn', spin(0.3), 0], ['a slow turn', spin(slowly), 0],
      ]) {
        const label = `${device}, ${chart}, ${way}`;
        rest();
        draw(S);                                                     // (the first frame after rest)
        const first = f.stats().flowTaps;
        held(S, first, 0, `${label}, after rest`);
        const ft = draw(S), soft = softEnd(ft.tentTravel, 2, first.tentTravel, Math.min(W, H));
        held(S, ft, soft, label);
        if (/fast|^a drag|^a turn/.test(way)) assert.equal(soft, 1, `${label}: ${ft.tentTravel.toFixed(0)} px a frame has the whole soft end`);
        if (/slow/.test(way)) assert.equal(soft, 0, `${label}: ${ft.tentTravel.toFixed(1)} px a frame has none`);
        // a picture that stood for longer than a few frames was at rest, though nothing drew it sharp
        wait(90); held(S, draw(S), soft, `${label}, five frames late`);
        wait(120); held(S, draw(S), 0, `${label}, after a pause`);
        // a shutter set to a frame, and a caller that names none: the even step
        for (const shutter of [1, 0, undefined]) { draw(S); held(S, draw(S, { shutter }), 0, `${label}, a shutter of ${shutter}`); }
        // and no further back than the picture really came
        draw(chart === 'uhp' ? boost(0.12, 0) : boost(0.1, 0));
        const slow = f.stats().flowTaps.tentTravel, up = draw(S);
        const along = slow * share;
        assert.ok(Math.abs(up.prevTravel - along) < 1e-7);
        const cut = softEnd(up.tentTravel, 2, along, Math.min(W, H));
        held(S, up, cut, `${label}, from a step of ${slow.toFixed(0)} px`, 1, false, { k: 0, br: chart === 'uhp' ? 0.06 : 0.05, bi: 0 });
        assert.ok(cut <= slow / up.tentTravel + 1e-9);
      }
    } finally { resetFlags(); restore(); }
  }
});

test('a slide as fast as his hand: the sharp picture stands in the middle of the exposure, and nearly all of its light is at hand', () => {
  // His note of Wed 23 Dec 2026, 23:08, of the Jets of ∞∞∞ on his laptop, 346 to 658 px a picture: "if I scroll fast with my
  // fingers, then the black areas end up being filled with some traces of liquid". The sharp picture was the last moment's:
  // a quarter of the light was not in it at 350 px, three fifths at 660, and in the half-plane more than half at 100.
  const { f, draws, restore } = flatEngine('desktop'), [W, H] = [1572, 934];
  try {
    resetFlags();
    f.setDomain(buildFluidDomain(makeModel(parseSignature('∞∞∞'))), { preserve: false, burst: false });
    for (const [chart, paces] of [['disc', [100, 350, 500, 660]], ['klein', [100, 350]], ['uhp', [30, 100, 200, 350]], ['band', [30, 100, 200]], ['log', [100, 350, 660]], ['equi', [100, 350, 660]], ['area', [100, 200, 350]]]) {
      const { cx, cy, Rpx } = chartGeom(chart, W, H, 0, 1, 1212);
      for (const px of paces) for (const way of [0, 45, 90, 180, 250]) {
        // (one exposure is read in its own coordinates: the sharp picture's box, and the window's place in it)
        const args = { W, H, dpr: 2, chart, cx, cy, Rpx, jets: true, dark: true, picToDom: { kind: 'H', M: I3, flip: false }, before: { kind: 'H', M: boost(2 * px / Rpx, way * Math.PI / 180), flip: false }, open: 2, exposed: 1, taps: 8, shutter: 2 };
        for (let i = 0; i < 2; i++) { draws.length = 0; assert.ok(f.render(args)); }
        const label = `${chart}, ${px} px a picture towards ${way} degrees`, { stray, steps } = f.stats().flowTaps;
        assert.ok(Math.abs(steps - 2) < 1e-6 && stray < STRAY_SEEN, `${label}: ${stray.toFixed(3)} of the light is not at hand`);
        const flow = draws.filter((d) => d.src.includes('uTapsMat') && d.u.uTapsMat).map((d) => d.u), [boxW, boxH] = flow[0].uCssSize;
        assert.ok(boxW >= W && boxH >= H && boxW <= 2.2 * W + 1e-6 && boxH <= 2.2 * H + 1e-6, `${label}: ${boxW} x ${boxH}`);
        for (const u of flow.slice(0, -1)) assert.deepEqual(u.uDstBox, [boxW, boxH, 0, 0], `${label}: a pass inside paints all of the box`);
        const last = flow.at(-1).uDstBox;
        assert.ok(last[0] === W && last[1] === H && last[2] >= 0 && last[3] >= 0 && last[2] + W <= boxW + 1e-6 && last[3] + H <= boxH + 1e-6, `${label}: the last paints the window, ${last} of ${boxW} x ${boxH}`);
        for (const u of flow) assert.ok(Math.abs(u.uFirstSpan - 2 / (u.uTaps - 1)) < 1e-6, `${label}: from a pass's own place to its first moment, in parts of the way between two`);
        if (chart !== 'uhp' && chart !== 'band') assert.deepEqual([boxW, boxH], [W, H], `${label}: nothing to be had past a whole disc`);
        if (chart === 'band') assert.ok(boxW >= boxH, `${label}: the strip lies as it lay`);
      }
    }
  } finally { restore(); }
});

test('the sharp picture is painted over all of its box where the plane goes on: an upright strip has no foot', () => {
  // (a strip on a screen held upright runs from top to bottom and on; the half-plane and a strip that lies end at a line)
  for (const [device, chart] of [['phone', 'band'], ['tablet', 'band'], ['desktop', 'band'], ['phone', 'uhp'], ['desktop', 'uhp']]) {
    const { f, draws, size: [W, H], restore } = flatEngine(device);
    try {
      resetFlags();
      f.setDomain(buildFluidDomain(makeModel(parseSignature('∞∞∞'))), { preserve: false, burst: false });
      const G = chartGeom(chart, W, H, 0, 1, W);
      let below = 0;
      for (const way of [90, 270]) {
        draws.length = 0;
        assert.ok(f.render({ W, H, dpr: 2, chart, cx: G.cx, cy: G.cy, Rpx: G.Rpx, picToDom: { kind: 'H', M: I3, flip: false }, before: { kind: 'H', M: boost(0.3, way * Math.PI / 180), flip: false }, open: 2, exposed: 1, taps: 8, shutter: 2 }));
        const { uMeshYMax, uSize: [, boxH], uUhp: [y0] } = draws.find((d) => d.u.uOpaqueRim > 0.5).u, label = `${device}, ${chart}, towards ${way} degrees`;
        below = Math.max(below, boxH - H);
        if (chart === 'band' && H > W) assert.equal(uMeshYMax, boxH, `${label}: down to the foot of the box`);
        else assert.ok(Math.abs(uMeshYMax - Math.min(boxH, y0 + 1.5)) < 1e-6, `${label}: down to the plane's edge at ${y0}, not ${uMeshYMax}`);
      }
      if (chart === 'band' && H > W) assert.ok(below > 20, `${device}: the box goes ${below.toFixed(0)} px past the window`);
    } finally { restore(); }
  }
});

test('the flat plane, the strip and its ring: the same, and a rosette\'s soft end shares the 1.85 rad turn cap', () => {
  const E = (a, x, y) => [Math.cos(a), -Math.sin(a), x, Math.sin(a), Math.cos(a), y];
  for (const device of ['phone', 'tablet', 'desktop']) {
    const { f, draws, size: [W, H], restore } = flatEngine(device);
    try {
      resetFlags();
      for (const [sig, chart, way, before, most] of [
        ['2222', 'plane', 'a drag', E(0, 0.5, 0.2)], ['2222', 'plane', 'a fast drag', E(0, -1.6, 0.4)], ['2222', 'plane', 'a slow drag', E(0, 0.03, 0)],
        ['*632', 'plane', 'a turn with a drag', E(0.2, 0.3, -0.2)], ['22∞', 'strip', 'a drag', E(0, 0.6, 0)], ['∞∞', 'ring', 'a drag', E(0, 0.5, 0)],
        ['6•', 'plane', 'a turn', E(0.16, 0, 0), 1.85], ['6•', 'plane', 'a fast turn', E(0.4, 0, 0), 1.85], ['6•', 'plane', 'an extreme turn', E(1.2, 0, 0), 1.85],
      ]) {
        f.setDomain(buildFluidDomain(makeModel(parseSignature(sig))), { preserve: false, burst: false });
        const subtype = /•/.test(sig) ? 'rosette' : /∞/.test(sig) ? 'frieze' : 'wallpaper', Ge = euclidChartGeom(chart, W, H, { subtype, zoom: 1 });
        const draw = (o = {}) => {
          draws.length = 0;
          assert.equal(f.render({ W, H, dpr: 2, chart, subtype, zoom: 1, scaleE: chart === 'plane' || chart === 'strip' ? 100 : Ge.scaleE, picToDom: { kind: 'E', Vi: E(0, 0, 0) }, before: { kind: 'E', Vi: before }, open: 2, exposed: 1, taps: 8, shutter: 2, movingTouch: device !== 'desktop', motionAlpha: device === 'desktop' ? 0 : 0.7, ...o }), true);
          return f.stats().flowTaps;
        };
        const label = `${device}, ${sig} ${chart}, ${way}`;
        const first = draw(), ft = draw();
        assert.ok(ft && ft.passes >= 2, `${label}: ${shown(ft)}`);
        const ang = Math.atan2(before[3], before[0]);
        const flow = draws.filter((d) => d.src.includes('uTapsMat') && d.u.uTapsMat), counts = ft.n0 > 1 ? [ft.n0, ft.n1, ft.n2] : [ft.n1, ft.n2];
        assert.deepEqual(flow.map((d) => d.u.uTaps), counts, `${label}: a pass for each count`);
        // where each moment stands, in steps back: by its turn where the picture turns, by its slide where it only slides
        const turns = flow[0].u.uPureTrans !== 1, whole = turns ? 1 : flow.at(-1).u.uTapsMat, slideOf = (m, i) => Math.hypot(m[4 * i + 2], m[4 * i + 3]);
        const back = (d, i) => (turns ? Math.atan2(d.u.uTapsMat[4 * i + 1], d.u.uTapsMat[4 * i]) : slideOf(d.u.uTapsMat, i) * Math.sign(d.u.uTapsMat[4 * i + 2] * whole[2] + d.u.uTapsMat[4 * i + 3] * whole[3] || 1));
        const way1 = Math.sign(back(flow.at(-1), 0)) || 1, span = counts.at(-1) * way1 * (back(flow.at(-1), 1) - back(flow.at(-1), 0));
        // (the whole of the last pass, in its own unit, is the exposure: its length in steps is what the engine says. A fast
        //  turn's step is cut to its cap, and never longer than the turn)
        const unit = span / ft.steps;
        if (turns && chart === 'plane') assert.ok(unit <= Math.abs(ang) * (1 + 1e-6), `${label}: a step of ${unit} of a turn of ${ang}`);
        assert.ok(unit > 0, `${label}: the last pass looks back along the step (${span})`);
        // (a rosette's fast turn: the pass that fills takes its moments at the beginnings of their parts, and each pixel moves
        //  them on by its own phase, half a part at the mean)
        const phase = (d) => (d.u.uJit && d.u.uJit[0] === 1 ? 0.5 * (back(d, 1) - back(d, 0)) : 0);
        const moments = counts.map((n, p) => weightsOf(flow[p].u, n).map((w, j) => [way1 * (back(flow[p], j) + phase(flow[p])) / unit, w]));
        const soft = ft.steps - 1, all = assertExposure(moments, 1, soft, label);
        assert.equal(ft.effective, Math.floor(all / ft.steps + 1e-9), `${label}: the moments of one step`);
        const want = softEnd(ft.tentTravel, 2, first.tentTravel, Math.min(W, H));
        if (most) {
          const swept = unit * ft.steps;
          assert.ok(swept <= most + 1e-4, `${label}: it sweeps ${swept.toFixed(3)} of a turn's angle, the cap is ${most}`);
          assert.ok(soft <= want + 1e-9, label);
        } else assert.ok(Math.abs(soft - want) < 1e-9, `${label}: a soft end of ${soft}, the rule's ${want}`);
        if (way === 'a slow drag') assert.equal(soft, 0, `${label}: ${ft.tentTravel} px`);
        if (way === 'a fast drag') assert.equal(soft, 1, `${label}: ${ft.tentTravel} px`);
        if (soft > 0) assert.ok(ft.tentTravel * ft.steps / all <= TAP_PITCH_PX + 1e-6 && ft.n2 % 2 === 0, `${label}: ${shown(ft)}`);
        for (const shutter of [1, undefined]) { draw(); assert.ok(Math.abs(draw({ shutter }).steps - 1) < 1e-12 && !(draws.at(-1).u.uShaped > 0.5), `${label}, a shutter of ${shutter}: the even step`); }
      }
    } finally { resetFlags(); restore(); }
  }
});

test('the one-pass charts (Riemann\'s sphere and the projective disc): the shader is given the longer way and the soft end', () => {
  const E = (a, x) => [Math.cos(a), -Math.sin(a), x, Math.sin(a), Math.cos(a), 0], still = E(0, 0);
  for (const device of ['phone', 'tablet', 'desktop']) {
    const { f, draws, size: [W, H], restore } = flatEngine(device);
    try {
      resetFlags();
      // (the one pass: it has Riemann's sphere where the plane moves under it, in a turn wider than the sheet reaches, and
      //  with the sheet's flag off, as here; the sheet of a sphere that only turned has the test after the next)
      setFlags({ 'fluid.riemannSheet': false });
      for (const [sig, subtype, chart] of [['2222', 'wallpaper', 'riemann'], ['2222', 'wallpaper', 'proj']]) for (const [way, a] of [['a drag', 0.25], ['a slow drag', 0.02]]) {
        f.setDomain(buildFluidDomain(makeModel(parseSignature(sig))), { preserve: false, burst: false });
        const V0 = defaultRiemannView('wallpaper'), now = chart === 'riemann' ? mul(V0, yaw(a)) : null, Ge = euclidChartGeom(chart, W, H, { subtype, zoom: 1, ...(now ? { riemannView: now } : null) });
        const Vi = chart === 'riemann' ? still : E(0, 2 * a);
        const draw = (o = {}) => {
          draws.length = 0;
          assert.equal(f.render({ W, H, dpr: 2, chart, subtype, zoom: 1, scaleE: Ge.scaleE || 100, riemannView: now, picToDom: { kind: 'E', Vi }, before: { kind: 'E', Vi: still, riemannView: V0 }, open: 2, exposed: 1, taps: 8, shutter: 2, ...o }), true);
          return f.stats().flowTaps;
        };
        const label = `${device}, ${sig} ${chart}, ${way}`, first = draw(), ft = draw(), want = softEnd(ft.tentTravel, 2, first.tentTravel, Math.min(W, H));
        assert.ok(draws.some((d) => d.src.includes('softLight(') && !d.clip), `${label}: ${shown(ft)}, ${draws.length} draws`);
        const { u } = draws.filter((d) => d.src.includes('softLight(') && !d.clip).at(-1);
        assert.equal(ft.passes, 1, label);
        // (its moments are added up as light, on a phone as on a desktop and on either ground: the rule by device and
        //  theme went on Sun 13 Dec 2026)
        assert.equal(u.uLinearLight, 1, `${label}: as light`);
        for (const dark of [true, false]) { draw({ dark }); assert.equal(draws.filter((d) => d.src.includes('softLight(') && !d.clip).at(-1).u.uLinearLight, 1, `${label}, ${dark ? 'dark' : 'light'}: as light`); }
        // (a rosette's turn shares the 1.85 rad cap so fast 6• spins keep their full soft end)
        const soft = sig === '6•' ? Math.min(want, Math.max(0, 1.85 / (0.7 * a) - 1)) : want;
        assert.ok(Math.abs(ft.steps - 1 - soft) < 1e-6 && Math.abs(u.uSoft - soft) < 1e-6 && Math.abs(u.uOpen - 1 - soft) < 1e-6, `${label}: ${shown(ft)}, uOpen ${u.uOpen}, uSoft ${u.uSoft}, the rule's ${soft}`);
        assert.equal(ft.effective, Math.floor(u.uTaps / (1 + ft.steps - 1) + 1e-9), label);
        if (way === 'a drag') assert.ok(soft > 0, `${label}: ${ft.tentTravel.toFixed(0)} px`);
        draw();
        assert.equal(draw({ shutter: undefined }).steps, 1, `${label}: a caller that names no shutter`);
        assert.ok(draws.filter((d) => d.src.includes('softLight(') && !d.clip).every((d) => !(d.u.uSoft > 0)), label);
        const short = draw({ exposed: 0.5, shutter: 1 });
        assert.equal(short.coveredSteps, 0.5, label);
        const shortU = draws.filter(d => d.src.includes('softLight(') && !d.clip).at(-1).u;
        assert.equal(short.coveredSteps, shortU.uOpen, label);
        assert.equal(short.effective, shortU.uTaps, label);
      }
    } finally { resetFlags(); restore(); }
  }
});

test('the sphere: the plan carries the soft end as far as its moments go, evenly counted', () => {
  for (const low of [false, true]) for (const travel of [0.5, 3, 7, 13, 25, 40, 60, 90, 132, 180, 260, 400]) for (const asked of [0, 0.2, 0.5, 1]) {
    const p = chooseSphereFluidTentPlan(travel, low, asked), label = `${travel} px, ${asked} asked${low ? ', a phone' : ''}: ${shown(p)}`;
    assert.ok(p.n1 <= SPHERE_FLUID_MAX_TAPS && p.n2 <= SPHERE_FLUID_MAX_TAPS, label);
    assert.ok(p.soft >= 0 && p.soft <= asked + 1e-12, label);
    assert.equal(p.effective, Math.max(1, Math.floor(p.n1 * p.n2 / (1 + p.soft) + 1e-9)), label);
    if (!(asked > 0)) { assert.deepEqual(p, chooseSphereFluidTentPlan(travel, low), label); assert.equal(p.n2, p.n1 + 1); continue; }
    assert.equal(p.n2 % 2, 0, label);
    if (p.soft > 0) assert.ok(travel * (1 + p.soft) / (p.n1 * p.n2) <= TAP_PITCH_PX + 1e-9, label);
    if (travel <= 132) assert.equal(p.soft, asked, `${label}: the whole of it up to 132 px a frame`);
  }
  assert.equal(chooseSphereFluidTentPlan(0.2, false, 1), null);
});

test('the sphere\'s charts: the two passes\' turns and weights make the step and its soft end', () => {
  const rows = (v) => [v[0], v[3], v[6], v[1], v[4], v[7], v[2], v[5], v[8]], turnOf = (M) => Math.atan2(M[2], M[0]);
  for (const phone of [false, true]) for (const dark of [true, false]) for (const chart of ['globe', 'stereo', 'peirce', 'projdisc', 'lambert']) for (const ang of [0.02, 0.12, 0.3]) {
    const { gl, draws } = recordingGL(), s = createSphereFluidGL(gl, { isPhone: phone, isTouch: phone, gpuClass: phone ? 'mobile_mid' : 'desktop_high' });
    const d = buildFluidDomain(makeModel(parseSignature('*532'))), W = phone ? 421 : 900, H = phone ? 421 : 800, R = 0.47 * Math.min(W, H);
    s.setDomain(d, { preserve: false });
    s.step({ dt: 1 / 60, splats: starterSplats(d), tier: 0 });
    for (let i = 0; i < 4; i++) s.warmStep(50);
    const V = yaw(ang + 0.2), Vt = rows(V);
    const draw = (stepBeforePx, shutter = 2, exposed = 1) => {
      draws.length = 0;
      assert.equal(s.render({ W, H, wPx: 2 * W, hPx: 2 * H, cx: W / 2, cy: H / 2, Rpx: R, chart, picToDom: { view: V, peircePan: [0, 0] }, before: { view: yaw(0.2), peircePan: [0, 0] }, nTaps: 8, open: 2, exposed, shutter, stepBeforePx, tier: 0, dark }), true);
      return s.lastBlurStats();
    };
    const label = `${phone ? 'a phone' : 'a desktop'}, ${dark ? 'dark' : 'light'}, ${chart}, a turn of ${ang}`;
    const short = draw(0, 1, 0.5);
    assert.equal(short.coveredSteps, 0.5, label);
    assert.ok(short.effective >= 2, label);
    for (const [stepBefore, shutter] of [[1e6, 2], [0, 2], [1e6, 1], [1e6, 0]]) {
      const st = draw(stepBefore, shutter), here = `${label}, the step before ${stepBefore}, a shutter of ${shutter}`;
      const soft = st.steps - 1, want = shutter > 0 ? softEnd(st.stepPx, shutter, stepBefore, Math.min(W, H)) : 0;
      if (want === 0) assert.equal(soft, 0, here); else assert.ok(soft > 0 && soft <= want + 1e-12, `${here}: ${soft} of ${want}`);
      if (st.passes !== 2) {
        assert.equal(soft, 0, `${here}: the short turn's one pass is even`);
        const shownBy = draws.filter((x) => x.src.includes('uLinearLight') && !x.src.includes('uTmp') && !x.src.includes('uStepCan')).at(-1);
        assert.equal(shownBy && shownBy.u.uLinearLight, 1, `${here}: the one pass adds up light too`);
        continue;
      }
      const one = draws.find((x) => x.u.uStartCan && x.src.includes('uStepCan')), two = draws.find((x) => x.u.uStepRot && x.src.includes('uTmp'));
      const start1 = turnOf(mul(V, rows(one.u.uStartCan))) / ang, step1 = turnOf(mul(mul(V, rows(one.u.uStepCan)), Vt)) / ang;
      const start2 = turnOf(rows(two.u.uStartRot)) / ang, step2 = turnOf(rows(two.u.uStepRot)) / ang;
      const n1 = one.u.uTaps, n2 = two.u.uTaps;
      assert.deepEqual([n1, n2], [st.n1, st.n2], here);
      assert.deepEqual([one.u.uDark, two.u.uDark, one.u.uLinearLight, two.u.uLinearLight], [dark ? 1 : 0, dark ? 1 : 0, 1, 1], `${here}: both passes add up light, on the dark ground and on the light one`);
      const all = assertExposure([Array.from({ length: n1 }, (_, k) => [start1 + k * step1, 1 / n1]), weightsOf(two.u, n2).map((w, j) => [start2 + j * step2, w])], 1, soft, here);
      assert.equal(st.effective, Math.floor(all / (1 + soft) + 1e-9), `${here}: the moments of one step`);
    }
    s.destroy();
  }
});

test('a card with no half floats: the two passes average the dye, as they did, and the one pass still adds up light', () => {
  // (the sheet between the two passes holds light, and the dark ground's is 0.003 of the whole, which eight bits cannot
  //  hold; the one pass keeps no sheet. Until Mon 14 Dec 2026 one flag served both, and a short turn of the globe, or
  //  Peirce's chart sliding, averaged the dye on such a card: the smear a fifth too dark that the light was for)
  const seen = { two: 0, one: 0 };
  for (const halfFloats of [false, true]) for (const dark of [true, false]) for (const [chart, ang, pan] of [['globe', 0.01, 0], ['globe', 0.3, 0], ['stereo', 0.3, 0], ['lambert', 0.12, 0], ['peirce', 0.12, 0], ['peirce', 0.12, 0.2]]) {
    const { gl, draws } = recordingGL({ halfFloats }), s = createSphereFluidGL(gl, { isPhone: false, isTouch: false, gpuClass: 'desktop_high' });
    const d = buildFluidDomain(makeModel(parseSignature('*532'))), W = 900, H = 800, R = 0.47 * Math.min(W, H);
    assert.equal(!!s.isFloat, halfFloats, `the engine found the card as it is (${s.format})`);
    s.setDomain(d, { preserve: false });
    s.step({ dt: 1 / 60, splats: starterSplats(d), tier: 0 });
    for (let i = 0; i < 4; i++) s.warmStep(50);
    // (after a fast step, which has a soft end and so two passes wherever they can be; and after rest, where a short
    //  turn of the globe, 6 px and less, is exposed in the one)
    for (const stepBeforePx of [1e6, 0]) {
      const label = `${halfFloats ? 'half floats' : 'no half floats'}, ${dark ? 'dark' : 'light'}, ${chart}, a turn of ${ang}${pan ? ', sliding' : ''}, the step before ${stepBeforePx}`;
      draws.length = 0;
      assert.equal(s.render({ W, H, wPx: 2 * W, hPx: 2 * H, cx: W / 2, cy: H / 2, Rpx: R, chart, picToDom: { view: yaw(ang + 0.2), peircePan: [pan, 0] }, before: { view: yaw(0.2), peircePan: [0, 0] }, nTaps: 8, open: 2, exposed: 1, shutter: 2, stepBeforePx, tier: 0, dark }), true, label);
      const st = s.lastBlurStats(), want = halfFloats ? 1 : 0;
      if (st.passes === 2) {
        seen.two++;
        const one = draws.find((x) => x.u.uStartCan && x.src.includes('uStepCan')), two = draws.find((x) => x.u.uStepRot && x.src.includes('uTmp'));
        assert.deepEqual([one.u.uLinearLight, two.u.uLinearLight], [want, want], `${label}: the two passes, by what their sheet can hold`);
      } else {
        seen.one++;
        assert.ok(st.n1 > 1, `${label}: more than one moment (${shown(st)})`);
        const shownBy = draws.filter((x) => x.src.includes('uLinearLight') && !x.src.includes('uTmp') && !x.src.includes('uStepCan')).at(-1);
        assert.equal(shownBy && shownBy.u.uLinearLight, 1, `${label}: the one pass adds up light on any card`);
      }
    }
    s.destroy();
  }
  assert.ok(seen.two >= 16 && seen.one >= 12, `both kinds of frame were met: ${shown(seen)}`);
});

test('a phone, and a tablet under a finger, take the plan of few moments in a fast frame; a desktop takes the fuller one', () => {
  // (softFlowPlan's `few`: six moments in the last pass, which is drawn at the whole size. The engines hand it what the
  //  plan decides by device (flatFlowTaps' `few`, flowShortPasses' `shortPasses`); a frame that lost it would cost a
  //  phone about two reads more a pixel in every fast frame, and no test of the light would see it)
  const E = (a, x, y) => [Math.cos(a), -Math.sin(a), x, Math.sin(a), Math.cos(a), y];
  const apart = { phone: 0, tablet: 0, desktop: 0 };
  for (const device of ['phone', 'tablet', 'desktop']) {
    const few = device !== 'desktop', { f, size: [W, H], wait, restore } = flatEngine(device);
    try {
      resetFlags();
      const hand = { open: 2, exposed: 1, taps: 8, shutter: 2, movingTouch: few, motionAlpha: few ? 0.7 : 0 };
      const frames = [];
      for (const chart of ['disc', 'klein', 'uhp']) for (const [way, S] of [['a drag', boost(0.4, 0.3)], ['a fast drag', boost(1.1, 2)], ['a turn', spin(0.3)]]) {
        frames.push([`3333 ${chart}, ${way}`, '3333', { W, H, dpr: 2, chart, picToDom: { kind: 'H', M: I3, flip: false }, before: { kind: 'H', M: S, flip: false }, ...hand }, { W, H, dpr: 2, chart, picToDom: { kind: 'H', M: I3, flip: false }, before: null, open: 0, taps: 0 }]);
      }
      for (const [sig, chart, way, before] of [['2222', 'plane', 'a drag', E(0, 0.5, 0.2)], ['2222', 'plane', 'a fast drag', E(0, -1.6, 0.4)], ['*632', 'plane', 'a turn with a drag', E(0.2, 0.3, -0.2)], ['22∞', 'strip', 'a drag', E(0, 0.6, 0)], ['∞∞', 'ring', 'a drag', E(0, 0.5, 0)]]) {
        const subtype = /∞/.test(sig) ? 'frieze' : 'wallpaper', Ge = euclidChartGeom(chart, W, H, { subtype, zoom: 1 });
        frames.push([`${sig} ${chart}, ${way}`, sig, { W, H, dpr: 2, chart, subtype, zoom: 1, scaleE: chart === 'plane' || chart === 'strip' ? 100 : Ge.scaleE, picToDom: { kind: 'E', Vi: E(0, 0, 0) }, before: { kind: 'E', Vi: before }, ...hand }, null]);
      }
      let sigNow = '';
      for (const [name, sig, moving, rest] of frames) {
        if (sig !== sigNow || !rest) f.setDomain(buildFluidDomain(makeModel(parseSignature(sigNow = sig))), { preserve: false, burst: false });
        // (at rest first: a frame of rest where the chart has one, and a tenth of a second and more without a frame)
        if (rest) assert.equal(f.render(rest), true);
        wait(250);
        assert.equal(f.render(moving), true);                        // (the first frame after rest)
        assert.equal(f.render(moving), true);
        const ft = f.stats().flowTaps, soft = ft.steps - 1;
        // (the same frame again under a shutter of one frame: the even step's plan, as the frame before had it. The
        //  first frame after rest is no measure of it: a desktop's has more moments than its frames in motion)
        assert.equal(f.render({ ...moving, shutter: 1 }), true);
        const even = f.stats().flowTaps, label = `${device}, ${name}: ${shown(ft)} from ${shown({ n1: even.n1, n2: even.n2 })}`;
        assert.ok(Math.abs(even.steps - 1) < 1e-9 && soft > 0, `${label}: an even step, then a soft end`);
        const mine = softFlowPlan({ n1: even.n1, n2: even.n2 }, ft.tentTravel * (1 + soft), few), other = softFlowPlan({ n1: even.n1, n2: even.n2 }, ft.tentTravel * (1 + soft), !few);
        assert.deepEqual({ n0: ft.n0 > 1 ? ft.n0 : 1, n1: ft.n1, n2: ft.n2 }, mine, `${label}: ${few ? 'the few moments' : 'the fuller plan'}`);
        if (few) assert.equal(ft.n2, 6, `${label}: six moments at the whole size`);
        if (shown(mine) !== shown(other)) apart[device]++;
      }
    } finally { resetFlags(); restore(); }
  }
  // (the two plans are not one: in most of these frames the other one would have been seen)
  for (const [device, n] of Object.entries(apart)) assert.ok(n >= 10, `${device}: the plans differ in ${n} of 14 frames`);
});

test('the moving globe\'s sheet reaches as far as its longer exposure, and the engine hands the sphere the rule\'s two numbers', async () => {
  const { readFileSync } = await import('node:fs');
  const sphere = readFileSync(new URL('../src/fluid-sphere-render.js', import.meta.url), 'utf8'), flat = readFileSync(new URL('../src/fluid-display-sphere.js', import.meta.url), 'utf8'), loop = readFileSync(new URL('../src/fluid-shutter.js', import.meta.url), 'utf8');
  assert.ok(sphere.includes('globeSheetRadius(th * reachT)'), 'the sheet covers the soft end too');
  assert.match(flat, /shutter: frame\.shutFrames,\s*stepBeforePx: frame\.stepBeforePx,/, 'the setting and the step of the frame before');
  // the page hands the setting on every frame it exposes: its own step's, and a held one's as it fades
  assert.equal(loop.split('shutter: shutterCfg').length - 1, 2);
});

test('the one-pass charts on a touch screen: from half a step of soft end on, as many moments as the frame\'s own way asks, over the whole exposure; a desktop counts by the exposure', () => {
  // His note of Mon 14 Dec 2026, 09:36, from the iPad: "the scrolling is quite slow. I'm looking at, Star X on my iPad".
  // Each moment of these charts is folded into the piece at every pixel. Counted by the whole exposure, a frame at
  // 36 px had 54 moments where it had had 27 before the soft end, and the 72 of the cap came at 60 px, not at 97.
  const E = (a, x) => [Math.cos(a), -Math.sin(a), x, Math.sin(a), Math.cos(a), 0], still = E(0, 0), seen = {};
  for (const device of ['phone', 'tablet', 'desktop']) {
    const { f, size: [W, H], restore } = flatEngine(device), cap = device === 'phone' ? 28 : 72;
    try {
      resetFlags();
      setFlags({ 'fluid.riemannSheet': false });       // (the one pass's own count; the sheet's is the next test)
      f.setDomain(buildFluidDomain(makeModel(parseSignature('2222'))), { preserve: false, burst: false });
      for (const chart of ['riemann', 'proj']) for (const a of [0.02, 0.05, 0.1, 0.25]) {
        const V0 = defaultRiemannView('wallpaper'), now = chart === 'riemann' ? mul(V0, yaw(a)) : null, Ge = euclidChartGeom(chart, W, H, { subtype: 'wallpaper', zoom: 1, ...(now ? { riemannView: now } : null) });
        const Vi = chart === 'riemann' ? still : E(0, 2 * a);
        const draw = () => { assert.equal(f.render({ W, H, dpr: 2, chart, subtype: 'wallpaper', zoom: 1, scaleE: Ge.scaleE || 100, riemannView: now, picToDom: { kind: 'E', Vi }, before: { kind: 'E', Vi: still, riemannView: V0 }, open: 2, exposed: 1, taps: 8, shutter: 2 }), true); return f.stats().flowTaps; };
        draw(); const ft = draw(), label = `${device}, 2222 ${chart}, ${ft.tentTravel.toFixed(1)} px a frame over ${ft.steps.toFixed(2)} steps: ${ft.total} moments`;
        assert.equal(ft.passes, 1, label);
        // (the frame's own way where a touch screen's soft end is half a step or more, else the whole exposure; and
        //  never fewer than the caller's own taps, which this frame's are at most 8 of)
        const own = Math.min(cap, Math.ceil(ft.tentTravel / TAP_PITCH_PX)), whole = Math.min(cap, Math.ceil(ft.tentTravel * ft.steps / TAP_PITCH_PX)), want = device !== 'desktop' && ft.steps >= 1.5 ? own : whole;
        assert.ok(ft.total === want || (ft.total > want && ft.total <= 8), `${label}, where the rule asks ${want}`);
        // (and they are told apart: jittered once they stand over 1.8 px from each other over the whole exposure)
        assert.equal(ft.jitter, ft.tentTravel * ft.steps / ft.total > 1.8, label);
        if (ft.steps > 1.5 && own < cap && ft.total > 8) (seen[device] ||= []).push(whole / ft.total);
      }
    } finally { resetFlags(); restore(); }
  }
  // (the list is not empty of what it is for: frames with a long soft end under the cap, where the two counts part.
  //  A touch screen has two moments there for a desktop's three or more; a desktop has the exposure's own count)
  for (const device of ['phone', 'tablet']) assert.ok((seen[device] || []).some((r) => r >= 1.5), `${device}: ${JSON.stringify(seen[device])}`);
  assert.ok((seen.desktop || []).length > 0 && seen.desktop.every((r) => r === 1), `desktop: ${JSON.stringify(seen.desktop)}`);
});

test('disc and Klein zoom passes reconstruct the exposed radii and stop at reversals', () => {
  for (const device of ['phone', 'tablet', 'desktop']) {
    const { f, draws, size: [W, H], restore } = flatEngine(device);
    try {
      resetFlags();
      f.setDomain(buildFluidDomain(makeModel(parseSignature('3333'))), { preserve: false, burst: false });
      const draw = (chart, delta, pan = I3, ox = 0, oy = 0) => {
        draws.length = 0;
        assert.ok(f.render({ W, H, dpr: 2, chart, zoom: 1.29,
          picToDom: { kind: 'H', M: I3 }, before: { kind: 'H', M: pan, zoomLogDelta: delta, zoomOffsetX: ox, zoomOffsetY: oy },
          open: 2, exposed: 1, taps: 8, shutter: 2, movingTouch: device !== 'desktop' }));
        return f.stats().flowTaps;
      };
      for (const chart of ['disc', 'klein']) {
        for (const delta of [0.15, -0.15]) {
          assert.equal(draw(chart, delta).steps, 1, 'no history after a reversal or an unrelated move');
          const ft = draw(chart, delta);
          assert.ok(ft.steps > 1.5 && ft.steps <= 2);
          const passes = draws.filter(d => d.u.uTapsMat && !d.clip).map(d => d.u);
          assert.equal(passes.length, ft.passes);
          // All combinations in the two or three passes are consecutive
          // midpoints on the log-radius interval, in either direction.
          let span = ft.steps, start = 0;
          for (const u of passes.reverse()) {
            assert.equal(u.uRect[3], delta);
            const [gain, ratio] = u.uRadiusStep;
            span /= u.uTaps;
            assert.ok(Math.abs(Math.log(gain) - delta * (start + span / 2)) < 1e-6);
            assert.ok(Math.abs(Math.log(ratio) - delta * span) < 1e-6);
            start = -span / 2;
          }
        }
        // A fixed point in the chart must be fixed in every pass. CSS
        // positions run down, normalized flow coordinates run up.
        const ox = W * 0.18, oy = -H * 0.11;
        assert.equal(draw(chart, -0.15, I3, ox, oy).steps, 1, 'no trail from the previous pivot');
        assert.ok(draw(chart, -0.15, I3, ox, oy).steps > 1);
        for (const { u } of draws.filter(d => d.u.uTapsMat && !d.clip)) {
          const [x, y] = u.uZoomOffset;
          assert.ok(Math.abs(x * u.uRect[2] - ox) < 1e-4);
          assert.ok(Math.abs(y * u.uRect[2] + oy) < 1e-4);
        }
        assert.equal(draw(chart, -0.15, I3, -ox, -oy).steps, 1, 'pivot switched sides');
        assert.equal(draw(chart, 0, boost(0.16, 0)).steps, 1);
        assert.ok(draws.filter(d => d.u.uTapsMat).every(d => !d.u.uRect[3]));
        setFlags({ 'fluid.fastShutter': false });
        assert.equal(draw(chart, -0.1, I3, ox, oy).passes, 1);
        const direct = draws.find(d => d.u.uZoomLogDelta === -0.1 && d.u.uTaps > 1);
        assert.deepEqual(direct.u.uZoomOffset, [ox, oy]);
        draw(chart, -0.1);
        assert.deepEqual(draws.find(d => d.u.uTaps > 1 && !d.clip).u.uZoomOffset, [0, 0]);
        resetFlags();
      }
    } finally { resetFlags(); restore(); }
  }
});

test('two fingers that slide the disc and pinch it at once: the sharp picture is the middle moment\'s, and the last pass counts the size from now', () => {
  // Two fingers never slide without spreading a little, and a picture with any zoom in it was averaged from its last moment,
  // as every slide was until Thu 24 Dec 2026: under two fingers on the iPad the traces in the black would have stayed.
  const { f, draws, size: [W, H], restore } = flatEngine('tablet'), piece = buildFluidDomain(makeModel(parseSignature('∞∞∞')));
  try {
    resetFlags();
    f.setDomain(piece, { preserve: false, burst: false });
    for (const chart of ['disc', 'klein']) for (const far of [0.3, 1]) for (const delta of [0.002, 0.05, -0.05]) {
      const S = boost(far, 0.6), X = genLog(so21StepToPSU(invO21Mul(I3, S)), 1);
      for (let i = 0; i < 2; i++) {
        draws.length = 0;
        assert.ok(f.render({ W, H, dpr: 2, chart, jets: true, dark: true, picToDom: { kind: 'H', M: I3 }, before: { kind: 'H', M: S, zoomLogDelta: delta, zoomOffsetX: 40, zoomOffsetY: -25 }, open: 2, exposed: 1, taps: 8, shutter: 2, movingTouch: true }));
      }
      const ft = f.stats().flowTaps, last = draws.filter((d) => d.u.uTapsMat && !d.clip).at(-1).u, part = ft.steps / last.uTaps;
      const label = `${chart}, a slide of ${far} and a zoom of ${delta}`;
      assert.ok(ft.steps > 1.5 && Math.abs(whenTaken(draws, piece, X) - ft.steps / 2) < 1e-3, `${label}: the sharp picture stood in the middle of ${ft.steps.toFixed(2)} steps`);
      assert.ok(Math.abs(Math.log(last.uRadiusStep[0]) - delta * part / 2) < 1e-6 && Math.abs(Math.log(last.uRadiusStep[1]) - delta * part) < 1e-6, `${label}: from this frame's size back`);
      assert.ok(ft.stray < STRAY_SEEN, `${label}: ${ft.stray.toFixed(3)} of the light is not at hand`);
    }
  } finally { resetFlags(); restore(); }
});

test('Riemann zoom strides compose to the previous radius and mixed turns leave the sheet', () => {
  const Vi = [1, 0, 0, 0, 1, 0], V = defaultRiemannView('wallpaper');
  for (const device of ['phone', 'tablet', 'desktop']) {
    const { f, draws, size: [W, H], restore } = flatEngine(device);
    try {
      resetFlags();
      f.setDomain(buildFluidDomain(makeModel(parseSignature('442'))), { preserve: false, burst: false });
      function draw(delta, view = V, ox = 0, oy = 0) {
        draws.length = 0;
        assert.ok(f.render({ W, H, dpr: 2, chart: 'riemann', subtype: 'wallpaper', zoom: 1.823,
          riemannView: view, picToDom: { kind: 'E', Vi },
          before: { kind: 'E', Vi, riemannView: V, zoomLogDelta: delta, zoomOffsetX: ox, zoomOffsetY: oy },
          open: 2, exposed: 1, taps: 8, shutter: 2 }));
        return f.stats().flowTaps;
      }
      for (const delta of [0.013, -0.013, 0.17, -0.17]) {
        draw(delta);
        const taps = draw(delta);
        const read = draws.find(d => !d.clip && d.u.uSheetStep);
        assert.ok(taps.sheet > 0 && read);
        assert.equal(read.u.uZoomLogDelta, delta);
        const repeat = taps.passes === 2 ? taps.effective : taps.total / taps.steps;
        const M = read.u.uSheetStep;
        assert.equal(M[0], M[4]);
        assert.ok(Math.abs(Math.log(M[0]) * repeat - delta) < 1e-4);
        if (taps.passes === 2) assert.ok(Math.abs(read.u.uSpanStride[0] - M[0] ** taps.n1) < 1e-5);
      }
      // Off-centre Riemann zoom passes Y-up normalised uZoomOffset and affine step translations.
      const ox = W * 0.18, oy = -H * 0.11, rpx = 0.47 * Math.min(W, H) * 1.823;
      assert.equal(draw(0.15, V, ox, oy).steps, 1, 'pivot change resets soft end');
      const offTaps = draw(0.15, V, ox, oy);
      assert.ok(offTaps.sheet > 0 && offTaps.steps > 1);
      const offRead = draws.find(d => !d.clip && d.u.uSheetStep);
      assert.ok(Math.abs(offRead.u.uZoomOffset[0] - ox / rpx) < 1e-6);
      assert.ok(Math.abs(offRead.u.uZoomOffset[1] + oy / rpx) < 1e-6);
      const dStep = offRead.u.uSheetStep[0] - 1;
      assert.ok(Math.abs(offRead.u.uSheetStep[6] - offRead.u.uZoomOffset[0] * dStep) < 1e-6);
      assert.ok(Math.abs(offRead.u.uSheetStep[7] - offRead.u.uZoomOffset[1] * dStep) < 1e-6);
      if (offTaps.passes === 2) {
        const dStride = offRead.u.uSpanStride[0] - 1;
        assert.ok(Math.abs(offRead.u.uSpanStride[6] - offRead.u.uZoomOffset[0] * dStride) < 1e-6);
        assert.ok(Math.abs(offRead.u.uSpanStride[7] - offRead.u.uZoomOffset[1] * dStride) < 1e-6);
      }
      assert.equal(draw(0.15, V, -ox, -oy).steps, 1, 'pivot flip resets soft end');
      const turned = mul(V, yaw(0.05));
      assert.ok(!draw(0.08, turned, ox, oy).sheet, 'rotation with off-centre zoom is evaluated directly');
      const mixed = draws.find(d => !d.clip && d.u.uZoomLogDelta === 0.08 && d.u.uTaps > 1);
      assert.ok(mixed);
      assert.ok(Math.abs(mixed.u.uZoomOffset[0] - ox / rpx) < 1e-6);
      assert.ok(Math.abs(mixed.u.uZoomOffset[1] + oy / rpx) < 1e-6);
      assert.ok(draw(0, turned).sheet > 0);
      assert.ok(draws.every(d => !d.u.uZoomLogDelta && (!d.u.uZoomOffset || (d.u.uZoomOffset[0] === 0 && d.u.uZoomOffset[1] === 0))), 'no radius or pivot leaks into the next turn');
    } finally { resetFlags(); restore(); }
  }
});

// His note of Fri 18 Dec 2026, 08:54, pinching the Jets of *642 on the iPad: "Zoom should also have motion blur". Two
// fingers carry the point between them along a little each frame. Until Sat 19 Dec 2026 any move of that point over a
// quarter of a pixel dropped the soft end, so a pinch had the plain box on every frame, where a wheel's zoom and a pan
// have the tent. The rule goes by how far the two ways part (src/exposure.js, zoomPivotHolds).
test('a pinch whose point slides a little each frame keeps the soft end; a zoom begun somewhere else has none (n-1218-085443)', () => {
  assert.equal(PIVOT_PARTS_PX, GAP_SEEN_PX, 'the two ways may part by what moments can be told apart by');
  assert.ok(Math.abs(zoomPivotParts(1.5, -1, 0.05) - Math.hypot(1.5, 1) * (1 - Math.exp(-0.05))) < 1e-12);
  assert.ok(Math.abs(zoomPivotParts(3, 4, -0.1) - 5 * (Math.exp(0.1) - 1)) < 1e-12, 'a zoom out grows the rays behind it');
  // (his pinches: 5% to 6.5% a frame; the fastest, 18% a frame with the point sliding 3.4 px)
  for (const [dx, dy, z] of [[1.5, -1, 0.05], [4, 0, 0.065], [3.4, 0, 0.18], [-3.4, 1, -0.18], [22, 0, 0.065]]) assert.ok(zoomPivotHolds(dx, dy, z), `${dx},${dy} at ${z}`);
  for (const [dx, dy, z] of [[100, 0, 0.05], [30, 0, -0.05], [0, 12, 0.15], [300, 200, 0.01]]) assert.ok(!zoomPivotHolds(dx, dy, z), `${dx},${dy} at ${z}`);
  // (nothing that held under the old rule, a quarter of a pixel each way, parts at any zoom a frame can make)
  for (const z of [-1, -0.5, -0.05, 0.05, 0.5, 1]) assert.ok(zoomPivotHolds(0.25, 0.25, z));

  const Vi = [1, 0, 0, 0, 1, 0], V = defaultRiemannView('wallpaper');
  for (const device of ['phone', 'tablet', 'desktop']) {
    // the hyperbolic disc and Klein's
    {
      const { f, draws, size: [W, H], restore } = flatEngine(device);
      try {
        resetFlags();
        f.setDomain(buildFluidDomain(makeModel(parseSignature('3333'))), { preserve: false, burst: false });
        const draw = (chart, delta, ox, oy) => {
          draws.length = 0;
          assert.ok(f.render({ W, H, dpr: 2, chart, zoom: 1.29,
            picToDom: { kind: 'H', M: I3 }, before: { kind: 'H', M: I3, zoomLogDelta: delta, zoomOffsetX: ox, zoomOffsetY: oy },
            open: 2, exposed: 1, taps: 8, shutter: 2, movingTouch: device !== 'desktop' }));
          return f.stats().flowTaps;
        };
        for (const chart of ['disc', 'klein']) for (const delta of [0.05, -0.05, 0.18]) {
          let ox = W * 0.18, oy = -H * 0.11;
          draw(chart, -delta, ox, oy);                                        // (the other way: what follows starts with no trail)
          assert.equal(draw(chart, delta, ox, oy).steps, 1, `${device} ${chart} ${delta}: the first step of a pinch has no trail`);
          for (const [dx, dy] of [[1.5, -1], [3, 2], [-2.5, 1.5], [3.4, -1]]) {
            ox -= dx; oy -= dy;                                               // (the offset is the centre less the point)
            const ft = draw(chart, delta, ox, oy);
            assert.ok(ft.steps > 1.5 && ft.steps <= 2 && ft.prevTravel > 0, `${device} ${chart} ${delta}: the point slid ${dx},${dy} and the soft end is ${ft.steps}`);
            // (and the passes are still made about this frame's point)
            for (const { u } of draws.filter((d) => d.u.uTapsMat && !d.clip)) {
              assert.ok(Math.abs(u.uZoomOffset[0] * u.uRect[2] - ox) < 1e-4 && Math.abs(u.uZoomOffset[1] * u.uRect[2] + oy) < 1e-4);
            }
          }
          assert.equal(draw(chart, delta, ox - 0.4 * W, oy).steps, 1, `${device} ${chart} ${delta}: a zoom begun far from the last has no trail`);
        }
      } finally { resetFlags(); restore(); }
    }
    // Riemann's sphere
    {
      const { f, draws, size: [W, H], restore } = flatEngine(device);
      try {
        resetFlags();
        f.setDomain(buildFluidDomain(makeModel(parseSignature('442'))), { preserve: false, burst: false });
        const draw = (delta, ox, oy) => {
          draws.length = 0;
          assert.ok(f.render({ W, H, dpr: 2, chart: 'riemann', subtype: 'wallpaper', zoom: 1.823,
            riemannView: V, picToDom: { kind: 'E', Vi },
            before: { kind: 'E', Vi, riemannView: V, zoomLogDelta: delta, zoomOffsetX: ox, zoomOffsetY: oy },
            open: 2, exposed: 1, taps: 8, shutter: 2 }));
          return f.stats().flowTaps;
        };
        for (const delta of [0.05, -0.05, 0.17]) {
          let ox = W * 0.18, oy = -H * 0.11;
          draw(-delta, ox, oy);
          assert.equal(draw(delta, ox, oy).steps, 1, `${device} riemann ${delta}: the first step of a pinch has no trail`);
          for (const [dx, dy] of [[1.5, -1], [3, 2], [-2.5, 1.5], [3.4, -1]]) {
            ox -= dx; oy -= dy;
            const ft = draw(delta, ox, oy);
            assert.ok(ft.sheet > 0 && ft.steps > 1 && ft.steps <= 2, `${device} riemann ${delta}: the point slid ${dx},${dy} and the soft end is ${ft.steps}`);
          }
          assert.equal(draw(delta, ox - 0.4 * W, oy).steps, 1, `${device} riemann ${delta}: a zoom begun far from the last has no trail`);
        }
      } finally { resetFlags(); restore(); }
    }
  }
});

// (Thu 24 Dec 2026, by a reader of the change that gave the plane, the band and the projective disc a zoom's exposure: the way between two fingers always trembles
// by half a pixel, the page makes a small zoom of it, in and out by turns, and at each turn the soft end was given up, so that the pattern pulsed)
test('two fingers that slide the Jets zoom a little too, in and out by turns: every picture keeps the soft end, on every chart; a pinch that turns round has none for a picture', () => {
  const slid = (x, f = 1) => [f, 0, x, 0, f, 0], turned = (w) => mul3(defaultRiemannView('wallpaper'), [Math.cos(w), 0, Math.sin(w), 0, 1, 0, -Math.sin(w), 0, Math.cos(w)]), V = defaultRiemannView('wallpaper');
  const { f, size: [W, H], restore } = flatEngine('tablet');
  try {
    resetFlags();
    for (const [sig, chart, step] of [['442', 'plane', { Vi: slid(0.09) }], ['442', 'proj', { Vi: slid(0.2) }], ['442', 'riemann', { Vi: slid(0), riemannView: turned(0.06) }], ['3333', 'disc', { M: boost(0.12, 0.6) }], ['3333', 'band', { M: boost(0.12, 0) }]]) {
      const kind = step.M ? 'H' : 'E', now = kind === 'H' ? { kind, M: I3 } : { kind, Vi: slid(0) };
      f.setDomain(buildFluidDomain(makeModel(parseSignature(sig))), { preserve: false, burst: false });
      // (`share`: how much of the step's way the zoom makes, as the loop says it: fluid-shutter.js. On the plane the pose before says the growth too)
      const steps = (zooms, share, x = step.Vi?.[2], aside = 0) => zooms.map((zoomLogDelta) => {
        assert.ok(f.render({ W, H, dpr: 2, chart, zoom: 1.4, ...(kind === 'E' ? { subtype: 'wallpaper', riemannView: V } : null), picToDom: now, open: 2, exposed: 1, taps: 8, shutter: 2,
          before: { kind, riemannView: V, ...step, ...(chart === 'plane' && { Vi: slid(x, Math.exp(zoomLogDelta)) }), zoomLogDelta, zoomOffsetX: zoomLogDelta ? aside : 0, zoomOffsetY: 0, zoomPx: 30 * share, wayPx: 30 } }));
        return f.stats().flowTaps.steps;
      }).slice(1);
      const even = steps([0, 0, 0], 0), hand = steps([0, 1.4e-3, -1.1e-3, 0, 9e-4, -1.6e-3, 1.2e-3], 0.05), least = Math.min(...even);
      assert.ok(least > 1.3 && hand.every((n) => n > least - 0.12), `${sig} ${chart}: ${even.map((n) => n.toFixed(2))} steps long in a slide, and with the tremble of two fingers ${hand.map((n) => n.toFixed(2))}`);
      // (fingers that are told in whole pixels: some steps have a zoom, about a place 600 px aside, and some have none)
      const whole = steps([0, 3.3e-3, 0, -3.3e-3, 0, 3.3e-3, 0], 0.1, undefined, 600);
      assert.ok(whole.every((n) => n > least - 0.12), `${sig} ${chart}: and in whole pixels ${whole.map((n) => n.toFixed(2))}`);
      const round = steps([0.06, 0.06, -0.06], 0.9, 0);
      if (kind === 'E') assert.ok(round[0] > 1.3 && round[1] < 1.05, `${sig} ${chart}: a pinch that turns round: ${round.map((n) => n.toFixed(2))} steps`);
    }
  } finally { resetFlags(); restore(); }
});

test('Riemann\'s sphere turned over a standing plane: the sheet is painted once, and its readers are handed the step, the strides and the soft end the rule asks', () => {
  // His note of Mon 14 Dec 2026, 09:36, from the iPad ("the scrolling is quite slow"): such a frame is read from one
  // sharp sheet of the sphere (src/riemann-sheet.js), a long exposure in two passes. What the card is handed must make
  // the exposure the rule asks: the turn of one step cut into the plan's moments, the soft end in strides, as light.
  const still = [1, 0, 0, 0, 1, 0], angleOf = (M) => Math.acos(Math.max(-1, Math.min(1, (M[0] + M[4] + M[8] - 1) / 2)));
  const is = { bake: 'o = sheetStored(sheetLight(pSheet, pSheet.z));', span: 'o = sheetStored(sheetSpan(mid, mid.z));', sum: 'uniform mat3 uSpanStride;', read: 'for (int j = 0; j < 96; j++)' };
  const seen = { 1: 0, 2: 0 };
  for (const device of ['phone', 'tablet', 'desktop']) {
    const { f, draws, size: [W, H], restore } = flatEngine(device);
    try {
      resetFlags();
      f.setDomain(buildFluidDomain(makeModel(parseSignature('2222'))), { preserve: false, burst: false });
      for (const a of [0.02, 0.05, 0.1, 0.25]) {
        const V0 = defaultRiemannView('wallpaper'), now = mul(V0, yaw(a)), Ge = euclidChartGeom('riemann', W, H, { subtype: 'wallpaper', zoom: 1, riemannView: now });
        const draw = () => { draws.length = 0; assert.equal(f.render({ W, H, dpr: 2, chart: 'riemann', subtype: 'wallpaper', zoom: 1, scaleE: Ge.scaleE || 100, riemannView: now, picToDom: { kind: 'E', Vi: still }, before: { kind: 'E', Vi: still, riemannView: V0 }, open: 2, exposed: 1, taps: 8, shutter: 2 }), true); return f.stats().flowTaps; };
        draw(); const first = draw(), ft = draw(), label = `${device}, a turn of ${a}: ${shown(ft)}`;
        const soft = softEnd(ft.tentTravel, 2, first.tentTravel, Math.min(W, H)), of = (k) => draws.filter((d) => d.src.includes(is[k]));
        assert.ok(ft.sheet > 0 && Math.abs(ft.steps - 1 - soft) < 1e-6, `${label}: from the sheet, over the rule's ${1 + soft} steps`);
        assert.ok(of('bake').length === 1 && of('bake')[0].clip, `${label}: the sharp picture is painted once, in its box`);
        seen[ft.passes]++;
        if (ft.passes === 2) {
          const n1 = ft.n1, nodes = ft.n2, n = ft.effective / n1, [span] = of('span'), [sum] = of('sum');
          assert.ok(of('span').length === 1 && span.clip && of('sum').length === 1 && !sum.clip && of('read').length === 0, `${label}: a pass into the second sheet, in its box, and one over the frame`);
          assert.ok(Number.isInteger(n) && nodes === sheetNodes(n, soft) && ft.total === (nodes + 1) * n1 - 1 && ft.reads === 2 * n1 - 1 + nodes, label);
          assert.ok(span.u.uSpanN === n1 && sum.u.uSpanN === n1 && sum.u.uTaps === nodes, label);
          assert.ok(Math.abs(sum.u.uSpanSteps[0] - n) < 1e-9 && Math.abs(sum.u.uSpanSteps[1] - soft * n) < 1e-6, `${label}: the strides of a step and of the soft end, ${sum.u.uSpanSteps}`);
          // (a moment's turn is the step's, cut into its moments; a stride is n1 of them)
          for (const d of [of('bake')[0], span, sum]) assert.ok(Math.abs(d.u.uSheetStepAngle * n * n1 - a) < 1e-9, `${label}: ${d.u.uSheetStepAngle} a moment`);
          assert.ok(Math.abs(angleOf(sum.u.uSpanStride) - n1 * sum.u.uSheetStepAngle) < 1e-7, `${label}: a stride of ${angleOf(sum.u.uSpanStride)}`);
          assert.ok(Math.abs(sum.u.uSoft - soft) < 1e-6 && Math.abs(sum.u.uOpen - 1 - soft) < 1e-6 && sum.u.uLinearLight === 1, label);
          assert.ok(ft.tentTravel / ft.effective <= TAP_PITCH_PX + 1e-9, `${label}: the moments of a step stand ${ft.tentTravel / ft.effective} px apart`);
          assert.equal(ft.jitter, ft.tentTravel / ft.effective > 1.8, label);
        } else {
          const [read] = of('read');
          assert.ok(of('read').length === 1 && !read.clip && of('span').length === 0 && of('sum').length === 0, `${label}: one pass over the frame`);
          assert.ok(read.u.uTaps === ft.total && ft.reads === ft.total && ft.effective === Math.floor(ft.total / (1 + soft) + 1e-9), label);
          assert.ok(Math.abs(read.u.uSheetStepAngle * ft.total - a * (1 + soft)) < 1e-9, `${label}: the whole exposure in its moments`);
          assert.ok(Math.abs(read.u.uSoft - soft) < 1e-6 && Math.abs(read.u.uOpen - 1 - soft) < 1e-6 && read.u.uLinearLight === 1, label);
          assert.equal(ft.jitter, ft.tentTravel * ft.steps / ft.total > 1.8, label);
        }
      }
    } finally { resetFlags(); restore(); }
  }
  assert.ok(seen[1] >= 3 && seen[2] >= 3, `frames read in one pass and frames laid in two: ${shown(seen)}`);
});

test('Peirce\'s chart on a touch screen: from half a step of soft end on, the slide\'s own moments over the whole exposure; a desktop counts by the exposure', () => {
  const R = 300, W = 900, H = 900, rows = {};
  for (const [device, o] of [['phone', { isPhone: true, isTouch: true, gpuClass: 'mobile_mid' }], ['tablet', { isPhone: false, isTouch: true, gpuClass: 'tablet_high' }], ['desktop', { isPhone: false, isTouch: false, gpuClass: 'desktop_high' }]]) {
    const { gl } = recordingGL(), s = createSphereFluidGL(gl, o), cap = device === 'phone' ? 24 : 64, d = buildFluidDomain(makeModel(parseSignature('*532')));
    s.setDomain(d, { preserve: false });
    s.step({ dt: 1 / 60, splats: starterSplats(d), tier: 0 });
    for (let i = 0; i < 4; i++) s.warmStep(50);
    for (const pan of [0.03, 0.06, 0.08, 0.1, 0.12, 0.2, 0.4]) {   // (5.7 to 76 px a frame: no soft end, a fifth of a step of it, a half, the whole)
      const draw = () => { assert.equal(s.render({ W, H, wPx: 2 * W, hPx: 2 * H, cx: W / 2, cy: H / 2, Rpx: R, chart: 'peirce', picToDom: { view: yaw(0.2), peircePan: [pan, 0] }, before: { view: yaw(0.2), peircePan: [0, 0] }, nTaps: 8, open: 2, exposed: 1, shutter: 2, stepBeforePx: 1e6, tier: 0, dark: true }), true); return s.lastBlurStats(); };
      draw(); const b = draw();
      if (!b || b.passes !== 1 || !(b.tentTravel > 0)) continue;
      const own = Math.min(cap, Math.ceil(b.tentTravel / TAP_PITCH_PX)), whole = Math.min(cap, Math.ceil(b.tentTravel * b.steps / TAP_PITCH_PX)), want = device !== 'desktop' && b.steps >= 1.5 ? own : whole;
      const label = `${device}, a slide of ${b.tentTravel.toFixed(1)} px over ${b.steps.toFixed(2)} steps: ${b.total} moments`;
      assert.ok(b.total === want || (b.total > want && b.total <= 8), `${label}, where the rule asks ${want}`);
      if (b.total > 8) (rows[device] ||= []).push(whole / b.total);
    }
  }
  // (a slide with a long soft end under the cap is in the list, where the two counts part: a phone's cap of 24 comes
  //  at 32 px a frame, a tablet's 64 at 86; and a fifth of a step of soft end keeps the exposure's count on any card)
  for (const [device, least] of [['phone', 1.4], ['tablet', 1.8]]) assert.ok((rows[device] || []).some((r) => r >= least) && rows[device].some((r) => r === 1), `${device}: ${JSON.stringify(rows[device])}`);
  assert.ok((rows.desktop || []).length >= 5 && rows.desktop.every((r) => r === 1), `desktop: ${JSON.stringify(rows.desktop)}`);
});
